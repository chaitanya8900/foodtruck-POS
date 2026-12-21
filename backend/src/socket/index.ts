import { activeSession } from '../services/staffSession';
import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import prisma from '../prisma';
import { isTrustedOrigin } from '../utils/origins';
import logger from '../utils/logger';
import { JwtUserPayload } from '../types';
import { validAgent, pollingAgents } from '../services/agentProtocol';
import { registerPrintAgentHandlers } from './printAgent';

let io: Server | null = null;
import { jwtSecret as JWT_SECRET, matchesAccountVersion } from '../utils/credentials';

async function staffSessionActive(user: JwtUserPayload) {
  if (!await activeSession(user)) return false;
  const account = await prisma.user.findUnique({
    where: { id: user.userId },
    select: {
      updated_at: true, is_active: true, role: true, business_id: true,
      business: { select: { is_active: true, is_saas_active: true, parent_business: { select: { is_saas_active: true } } } }
    }
  });
  if (!account?.is_active || account.business_id !== user.businessId || account.role !== user.role ||
      !matchesAccountVersion(user, account.updated_at)) return false;
  if (account.role === 'SAAS_OWNER') return true;
  return account.business.is_saas_active && account.business.parent_business?.is_saas_active !== false &&
    (account.role === 'SUPER_ADMIN' || account.business.is_active);
}

export function initSocket(server: HttpServer): Server {
  io = new Server(server, {
    allowRequest: (req, done) => done(null, !req.headers.origin || isTrustedOrigin(req.headers.origin)),
    cors: {
      origin: (origin, callback) => callback(null, !origin || isTrustedOrigin(origin)),
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      credentials: true
    }
  });

  io.use(async (socket: Socket, next) => {
    // Check if it is a print agent connection (must authenticate via agent token)
    const clientType = socket.handshake.auth?.clientType || socket.handshake.query?.clientType;
    const isPrintAgent =
      socket.handshake.auth?.isPrintAgent ||
      clientType?.toString().toLowerCase() === 'print-agent' ||
      clientType?.toString().toLowerCase() === 'print_agent';
    
    if (isPrintAgent) {
      const providedAgentToken =
        socket.handshake.auth?.token ||
        socket.handshake.query?.agentToken ||
        socket.handshake.headers?.['x-agent-token'];
      const businessId = socket.handshake.auth?.businessId || socket.handshake.query?.businessId;
      try {
        if (pollingAgents || socket.handshake.auth?.protocol !== 2 || !validAgent(businessId,providedAgentToken,socket.handshake.address))
          return next(new Error('Invalid print agent credentials or transport'));

      } catch {
        return next(new Error('Invalid print agent configuration'));
      }
      socket.data.printerBranch = businessId;
      socket.data.isPrintAgent = true;
      return next();
    }

    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace('Bearer ', '') ||
      socket.handshake.query?.token ||
      (socket.handshake.auth?.staff && socket.handshake.headers.cookie?.match(/(?:^|; *)token=([^;]+)/)?.[1]);

    if (!token) {
      const orderId = socket.handshake.query?.orderId;
      if (z.guid().safeParse(orderId).success) {
        socket.data.orderId = orderId;
      }
      return next();
    }

    try {
      const decoded = jwt.verify(token as string, JWT_SECRET, { algorithms: ['HS256'] }) as JwtUserPayload;
      if (!(await staffSessionActive(decoded))) {
        return next(new Error('Account access denied'));
      }
      socket.data.user = decoded;
      socket.data.sessionExpiresAt = (decoded as jwt.JwtPayload).exp! * 1000;
      return next();
    } catch (err) {
      logger.warn('Socket token verification failed');
      return next(new Error('Invalid staff session'));
    }
  });

  io.on('connection', (socket: Socket) => {
    logger.info({ socketId: socket.id }, 'Socket client connected');

    // Handle authenticated user
    if (socket.data.user) {
      const { businessId, role } = socket.data.user;
      let timer: NodeJS.Timeout;
      const scheduleCheck = () => {
        timer = setTimeout(async () => {
          try {
            if (Date.now() >= socket.data.sessionExpiresAt || !(await staffSessionActive(socket.data.user))) {
              socket.disconnect(true);
            } else if (socket.connected) {
              scheduleCheck();
            }
          } catch {
            socket.disconnect(true);
          }
        }, Math.max(0, Math.min(60000, socket.data.sessionExpiresAt - Date.now())));
        timer.unref();
      };
      scheduleCheck();
      socket.once('disconnect', () => clearTimeout(timer));
      socket.join(`business:${businessId}`);
      socket.join(`role:${businessId}:${role}`);
      logger.info(
        { socketId: socket.id, businessId, role },
        'Client joined business and role room'
      );
    }

    // Handle public customer tracking
    if (socket.data.orderId) {
      socket.join(`order:${socket.data.orderId}`);
      logger.info({ socketId: socket.id, orderId: socket.data.orderId }, 'Customer joined order room');
    }

    // Register print agent event handlers only for print agent sockets
    if (socket.data.isPrintAgent) {
      registerPrintAgentHandlers(io!, socket);
    }

    // Allow joining specific rooms dynamically
    socket.on('join:business', (businessId: string) => {
      if (socket.data.user?.businessId === businessId) socket.join(`business:${businessId}`);
    });

    socket.on('join:order', (orderId: unknown) => {
      if (typeof orderId !== 'string' || !z.guid().safeParse(orderId).success) return;
      if (socket.data.orderId) socket.leave(`order:${socket.data.orderId}`);
      socket.data.orderId = orderId;
      socket.join(`order:${orderId}`);
    });

    socket.on('disconnect', (reason) => {
      logger.info({ socketId: socket.id, reason }, 'Socket client disconnected');
    });
  });

  logger.info('Socket.IO initialized successfully');
  return io;
}

export function getIO(): Server {
  if (!io) {
    throw new Error('Socket.IO has not been initialized. Call initSocket(server) first.');
  }
  return io;
}

function isMobileOrder(order: any): boolean {
  if (!order) return false;
  const source = (order.source || order.order_source || '').toString().toUpperCase();
  const orderNumber = (order.orderNumber || order.order_number || '').toString().toUpperCase();
  if (source === 'POS' || orderNumber.startsWith('POS-')) {
    return false;
  }
  return (
    source === 'QR' ||
    source === 'MOBILE' ||
    orderNumber.startsWith('QR-') ||
    Boolean(order.qrToken) ||
    Boolean(order.qr_token_id)
  );
}

export function emitPostpaidTableChanged(businessId: string, summary?: unknown): void {
  io?.to(`business:${businessId}`).emit('postpaid-table-changed', summary);
}

export function emitNewOrder(businessId: string, order: any): void {
  if (!io) return;
  if (order.billing_mode === 'POSTPAID' && !order.order_number) {
    emitPostpaidTableChanged(businessId, order.tableSummary);
    if (order.source !== 'POS') return;
  }
  io.to(`business:${businessId}`).emit('new-order', order);
  io.to(`business:${businessId}`).emit('new_order', order);

  // ONLY emit new_mobile_order if this order originated from mobile QR
  if (isMobileOrder(order)) {
    io.to(`business:${businessId}`).emit('new_mobile_order', order);
  }

  // Also notify printer agent room to check for new print jobs
  io.to(`printer:${businessId}`).emit('print-agent:new-jobs-available', {
    orderId: order.id,
    businessId
  });
}

export function emitOrderPaymentReceived(businessId: string, order: any): void {
  if (!io) return;
  io.to(`business:${businessId}`).emit('order_payment_received', order);
  io.to(`business:${businessId}`).emit('order-payment-received', order);
}

export function emitOrderUpdate(businessId: string, order: any): void {
  if (!io) return;
  // Notify staff in the business room
  io.to(`business:${businessId}`).emit('order-update', order);
  io.to(`business:${businessId}`).emit('order_updated', order);
  // Only customer QR tickets have public order tracking.
  if (order.source !== 'QR' || !order.id) return;
  // Notify customer listening on specific order room
  io.to(`order:${order.id}`).emit('order-status-update', {
    orderId: order.id,
    orderStatus: order.order_status,
    paymentStatus: order.payment_status,
    tokenNumber: order.token_number
  });
}

export function emitPrintJobUpdate(businessId: string, printJob: any): void {
  if (!io) return;
  io.to(`business:${businessId}`).emit('print-job-update', printJob);
}

export function emitPrinterStatus(businessId: string, status: any): void {
  if (!io) return;
  io.to(`business:${businessId}`).emit('printer-status', status);
}
