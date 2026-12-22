// Vercel injects the environment. Only standalone servers need a local .env file.
if (!process.env.VERCEL) require('dotenv').config();

import path from 'path';
import fs from 'fs';
import http from 'http';
import express, { Express, Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';

import logger from './utils/logger';
import { isTrustedOrigin } from './utils/origins';
import prisma from './prisma';
import { photoFilename, publicPhotoUrl } from './services/menuPhoto';
import { errorHandler, ForbiddenError } from './middleware/errorHandler';
import { initSocket } from './socket';

// Route imports
import authRoutes from './routes/auth.routes';
import menuRoutes from './routes/menu.routes';
import orderRoutes from './routes/order.routes';
import pickupRoutes from './routes/pickup.routes';
import publicRoutes from './routes/public.routes';
import paymentRoutes from './routes/payment.routes';
import mobileOrderRoutes from './routes/mobileOrder.routes';
import printAgentRoutes from './routes/printAgent.routes';
import printJobRoutes from './routes/printJob.routes';
import reportRoutes from './routes/report.routes';
import tableRoutes from './routes/table.routes';
import userRoutes from './routes/user.routes';
import settingsRoutes from './routes/settings.routes';
import superAdminRoutes from './routes/superAdmin.routes';
import saasOwnerRoutes from './routes/saasOwner.routes';
import * as orderService from './services/order.service';

const app: Express = express();
const PORT = process.env.PORT || 5000;

// Vercel forwards the client address through its edge proxy.
if (process.env.VERCEL) app.set('trust proxy', 1);

// Security HTTP headers
app.use(
  helmet({
    contentSecurityPolicy: process.env.NODE_ENV === 'production' ? undefined : false,
    crossOriginEmbedderPolicy: false
  })
);

// Order, payment and account responses may be opened on a shared terminal.
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

// CORS configuration
app.use(
  cors({
    origin: (origin, callback) => {
      if (origin && !isTrustedOrigin(origin)) return callback(new ForbiddenError('Unrecognized browser origin'));
      callback(null, true);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'x-verify', 'x-branch-id', 'x-business-id']
  })
);

// Rate Limiting
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1500, // Limit each IP to 1500 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many requests from this IP, please try again after 15 minutes'
  }
});

const publicOrderLimiter = rateLimit({
  // Status polling and menu reads already pass through the general limiter.
  skip: req => ['GET', 'HEAD', 'OPTIONS'].includes(req.method),
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 100, // 100 order requests per 5 minutes per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many ordering requests from this device. Please wait a moment.'
  }
});

// Terminals, the print agent and customers often share one restaurant IP.
const pollingLimiter = rateLimit({
  windowMs: 60_000, max: 600, standardHeaders: true, legacyHeaders: false
});
app.use((req, res, next) => {
  const polling = req.method === 'GET' || req.path === '/api/print-agent/sync';
  return (process.env.VERCEL && polling ? pollingLimiter : generalLimiter)(req, res, next);
});

// Cookie & Body Parsers
app.use(cookieParser());
// Public checkout and payment callbacks do not carry uploaded images.
app.use(['/api/public', '/api/payments', '/api/auth'], express.json({ limit: '256kb' }),
  express.urlencoded({ extended: false, limit: '256kb' }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Database-backed and legacy disk uploads share the same public filename policy.
app.use('/uploads', (req, res, next) => {
  if (!photoFilename.test(req.path.slice(1))) {
    res.sendStatus(404);
    return;
  }
  next();
});

app.get('/uploads/:filename', async (req, res, next) => {
  const filename = req.params.filename;
  if (!photoFilename.test(filename)) return next();
  try {
    const photo = await prisma.menuPhoto.findUnique({
      where: { filename }, select: { storage_path: true, image_data: true, mime_type: true }
    });
    if (!photo) return next();
    res.set({
      'Cache-Control': 'public, max-age=604800, immutable',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff'
    });
    if (photo.storage_path) return res.redirect(302, publicPhotoUrl(photo.storage_path));
    if (!photo.image_data) return next();
    res.type(photo.mime_type).send(photo.image_data);
  } catch (err) { next(err); }
});

// Read files left by versions that stored uploads on disk.
const possibleUploadDirs = [
  path.join(process.cwd(), 'uploads'),
  path.join(process.cwd(), 'backend', 'uploads'),
  path.join(__dirname, '../uploads'),
  path.join(__dirname, '../../uploads')
];
const uploadsDir = possibleUploadDirs.find((dir) => fs.existsSync(dir)) || path.join(process.cwd(), 'uploads');

try {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
} catch {
  // Read-only filesystem in serverless environments like Vercel Lambda
}

app.use(
  '/uploads',
  express.static(uploadsDir, {
    dotfiles: 'ignore',
    index: false,
    fallthrough: true,
    maxAge: '7d',
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    }
  })
);

// Fallback for legacy serverless uploads
if (process.env.VERCEL) {
  const tmpUploads = path.join('/tmp', 'uploads');
  try {
    if (!fs.existsSync(tmpUploads)) {
      fs.mkdirSync(tmpUploads, { recursive: true });
    }
  } catch {}
  app.use(
    '/uploads',
    express.static(tmpUploads, {
      dotfiles: 'ignore',
      index: false,
      fallthrough: false,
      maxAge: '1d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      }
    })
  );
}

// Health Check
const healthHandler = (req: Request, res: Response) => {
  res.status(200).json({
    status: 'healthy',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
};
app.get('/health', healthHandler);
app.get('/api/health', healthHandler);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/pickup', pickupRoutes);
app.use('/api/public', publicOrderLimiter, publicRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/mobile-orders', mobileOrderRoutes);
app.use('/api/print-agent', printAgentRoutes);
app.use('/api/print-jobs', printJobRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/tables', tableRoutes);
app.use('/api/users', userRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/super-admin', superAdminRoutes);
app.use('/api/saas-owner', saasOwnerRoutes);

// 404 Route Handler
app.use('*', (req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: 'Route not found'
  });
});

// Global Error Handler
app.use(errorHandler);

// HTTP Server & Socket.IO
const httpServer = http.createServer(app);
initSocket(httpServer);

// Start server when running directly or in local development (not managed by Vercel serverless)
if (!process.env.VERCEL) {
  httpServer.listen(PORT, () => {
    logger.info(`Restaurant POS Backend server running on port ${PORT}`);
    logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);

    // Keep PostgreSQL connection pool warm (every 45s) to eliminate cold starts and idle disconnects
    const keepWarmTimer = setInterval(async () => {
      try {
        await prisma.$queryRaw`SELECT 1`;
      } catch {
        // Ignored
      }
    }, 45000);
    keepWarmTimer.unref();

    // Auto-cancel stale pending payment orders from previous days at startup
    orderService.autoCancelStalePendingPaymentOrders().catch((err) => {
      logger.error({ err }, 'Initial auto-cancel pending orders error');
    });

    // Periodically check and auto-cancel stale pending payment orders every 5 minutes
    const pendingOrdersCleanupTimer = setInterval(async () => {
      try {
        await orderService.autoCancelStalePendingPaymentOrders();
      } catch (err) {
        logger.error({ err }, 'Background auto-cancel pending orders error');
      }
    }, 5 * 60 * 1000);
    pendingOrdersCleanupTimer.unref();
  });

  // Graceful Shutdown
  function handleShutdown(signal: string) {
    logger.info(`Received ${signal}. Shutting down gracefully...`);
    httpServer.close(() => {
      logger.info('HTTP server closed.');
      process.exit(0);
    });
  }

  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('SIGINT', () => handleShutdown('SIGINT'));
}

process.on('unhandledRejection', (reason, promise) => {
  logger.error({ reason }, 'Unhandled Rejection at Promise');
});

process.on('uncaughtException', (err) => {
  logger.error({ err }, 'Uncaught Exception thrown');
});

export default app;
