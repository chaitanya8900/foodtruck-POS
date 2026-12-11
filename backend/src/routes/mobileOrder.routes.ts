import { Router, Response } from 'express';
import { z } from 'zod';
import { Role, OrderSource, PaymentMethod, OrderStatus, PaymentStatus } from '@prisma/client';
import * as orderService from '../services/order.service';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { AuthRequest } from '../types';

import { ForbiddenError } from '../middleware/errorHandler';
import { qrKotEnabled, setQrKot } from '../services/qrKot';

import { printTableBill, openTableTickets, tableBoardSummary, removeTableTickets, countPendingTableKots, tableBoard, settleTable, queueTicketKot } from '../services/tableBilling';

import {collectionMethod, receivedPaiseSchema, splitSchema} from '../services/tenders';
const router = Router();

// ======================== SCHEMAS ========================

const paymentMethodEnumField = z.preprocess(
  value => typeof value === 'string' ? value.trim().toUpperCase() : value,
  z.union([collectionMethod, z.literal('PHONEPE')])
);

const confirmPaymentSchema = z.object({
  payment_method: paymentMethodEnumField.optional(),
  paymentMethod: paymentMethodEnumField.optional(),
  split: splitSchema,
  receivedPaise: receivedPaiseSchema,
  transaction_reference: z.string().nullish(),
  transactionReference: z.string().nullish(),
  amount: z.preprocess((val) => (val === '' || val === null || val === undefined ? undefined : Number(val)), z.number().positive().optional()),
  amountReceived: z.preprocess((val) => (val === '' || val === null || val === undefined ? undefined : Number(val)), z.number().positive().optional())
}).refine(data => data.payment_method || data.paymentMethod, {
  message: 'Payment method is required',
  path: ['payment_method']
}).transform((data) => ({
  payment_method: (data.payment_method || data.paymentMethod) as PaymentMethod,
  transaction_reference: (data.transaction_reference || data.transactionReference) || undefined,
  split: data.split,
  receivedPaise: data.receivedPaise,
  amount: data.amount ?? data.amountReceived
}));

const cancelOrderSchema = z.object({
  reason: z.string().optional().default('Cancelled by staff')
});

const mobileOrderQuerySchema = z.object({
  filter: z.enum(['pending_payment', 'ready_for_token', 'confirmed']).optional(),
  order_status: z.nativeEnum(OrderStatus).optional(),
  payment_status: z.nativeEnum(PaymentStatus).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().optional(),
  refresh: z.string().optional()
});

// All mobile order management endpoints require staff authentication
router.use(authenticate);
router.use(authorize([Role.ADMIN, Role.CASHIER]));

// Only branch admins control this preference. Cashiers can still release waiting KOTs.
for (const mode of ['prepaid', 'postpaid'] as const) {
  const path = '/' + mode + '-kot-setting';
  router.use(path, (req: AuthRequest, _res, next) => {
    next(req.user?.role === Role.ADMIN ? undefined : new ForbiddenError('Branch admin access required.'));
  });
  router.get(path, async (req: AuthRequest, res, next) => {
    try {
      res.json({success:true, data:{enabled:await qrKotEnabled(req.user!.businessId, mode)}});
    } catch (err) { next(err); }
  });
  router.put(path, validate({body:z.object({enabled:z.boolean()})}), async (req: AuthRequest, res, next) => {
    try {
      await setQrKot(req.user!.businessId, mode, req.body.enabled);
      res.json({success:true, data:{enabled:req.body.enabled}});
    } catch (err) { next(err); }
  });
}

router.post('/confirmed/clear', async (req: AuthRequest, res, next) => {
  try {
    const count = await orderService.clearConfirmedMobileOrders(req.user!.businessId);
    res.json({ success: true, data: { count } });
  } catch (err) { next(err); }
});

// GET /api/mobile-orders
router.get(
  '/',
  validate({ query: mobileOrderQuerySchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      // Auto-cancel any stale pending payment orders from previous days so pending payments refresh daily
      await orderService.autoCancelStalePendingPaymentOrders(req.user!.businessId);

      // Invalidate server-side query cache if explicit refresh is requested
      if (req.query.refresh === 'true' || req.query.refresh === '1') {
        orderService.clearOrdersQueryCache();
      }

      const filters = {
        ...req.query,
        source: OrderSource.QR, billing_mode: 'PREPAID', mobileList: true
      };
      const result = await orderService.getOrders(req.user!.businessId, filters as any);
      res.status(200).json({
        success: true,
        data: result.orders,
        meta: result.meta
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/table-board/summary', async (req: AuthRequest,res,next) => {
  try { res.json({success:true,data:await tableBoardSummary(req.user!.businessId)}); } catch (err) {next(err);}
});
router.get('/table-board/:group/:id/tickets', validate({params:z.object({group:z.enum(['table','unified']),id:z.guid()})}), async (req: AuthRequest,res,next) => {
  try {
    const {group,id} = req.params;
    const filter = group === 'table' ? {table_id:id} : {table_id:null,id};
    res.json({success:true,data:await openTableTickets(req.user!.businessId,filter)});
  } catch (err) {next(err);}
});
router.get('/table-board/pending-kots', async (req: AuthRequest,res,next) => {
  try {
    const count = await countPendingTableKots(req.user!.businessId);
    res.json({success:true,data:{count}});
  } catch (err) { next(err); }
});
router.get('/table-board', async (req: AuthRequest,res,next) => {
  try { res.json({success:true,data:await tableBoard(req.user!.businessId)}); } catch (err) {next(err);}
});
router.post('/table-board/:id/kot', validate({params:z.object({id:z.guid()})}), async (req: AuthRequest,res,next) => {
  try { res.json({success:true,data:await queueTicketKot(req.user!.businessId,req.params.id)}); } catch (err) {next(err);}
});
router.post('/table-board/remove', validate({body:z.discriminatedUnion('scope', [
  z.object({scope:z.literal('ticket'),tableId:z.guid().nullable(),ticketId:z.guid()}),
  z.object({scope:z.literal('table'),tableId:z.guid(),ticketIds:z.array(z.guid()).min(1).refine(ids=>new Set(ids).size===ids.length)})
])}), async (req: AuthRequest,res,next) => {
  try {
    res.json({success:true,data:await removeTableTickets(req.user!.businessId,req.user!.userId,req.body)});
  } catch (err) {next(err);}
});
const tableReviewSchema = z.object({
  tableId:z.guid().nullable(), ticketIds:z.array(z.guid()).min(1).refine(ids=>new Set(ids).size===ids.length),
});
router.post('/table-board/print-bill', validate({body:tableReviewSchema.extend({requestId:z.guid()})}), async (req: AuthRequest,res,next) => {
  try {
    const {tableId,ticketIds,requestId} = req.body;
    res.json({success:true,data:await printTableBill(req.user!.businessId,tableId,ticketIds,requestId)});
  } catch (err) {next(err);}
});
router.post('/table-board/settle', validate({body:tableReviewSchema.extend({
  paymentMethod:collectionMethod, split:splitSchema, receivedPaise:receivedPaiseSchema, printReceipt:z.boolean().default(true)
})}), async (req: AuthRequest,res,next) => {
  try {
    const {tableId,ticketIds,paymentMethod}=req.body;
    res.json({success:true,data:await settleTable(req.user!.businessId,req.user!.userId,tableId,ticketIds,paymentMethod,req.body.printReceipt,req.body.split,req.body.receivedPaise)});
  } catch (err) {next(err);}
});

// GET /api/mobile-orders/:id
router.get('/:id', async (req: AuthRequest, res: Response, next) => {
  try {
    const order = await orderService.getOrderById(req.params.id, req.user!.businessId);
    res.status(200).json({
      success: true,
      data: order
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/mobile-orders/:id/confirm-payment (Pay-at-Counter confirmation)
router.post(
  '/:id/confirm-payment',
  validate({ body: confirmPaymentSchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const order = await orderService.confirmPayment(
        req.params.id,
        req.user!.businessId,
        req.user!.userId,
        req.body
      );
      res.status(200).json({
        success: true,
        message: 'Payment confirmed and customer token issued',
        data: order
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/mobile-orders/:id/issue-token and /:id/print-kot (Prints KOT for pre-paid QR orders)
const handlePrintKOT = async (req: AuthRequest, res: Response, next: any) => {
  try {
    const order = await orderService.issueToken(
      req.params.id,
      req.user!.businessId,
      req.user!.userId
    );
    res.status(200).json({
      success: true,
      message: `Order released for Token #${order.tokenNumber || order.orderNumber}`,
      data: order
    });
  } catch (err) {
    next(err);
  }
};

router.post('/:id/issue-token', handlePrintKOT);
router.post('/:id/print-kot', handlePrintKOT);

// POST /api/mobile-orders/:id/cancel
router.post(
  '/:id/cancel',
  validate({ body: cancelOrderSchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const order = await orderService.cancelOrder(
        req.params.id,
        req.user!.businessId,
        req.user!.userId,
        req.body.reason
      );
      res.status(200).json({
        success: true,
        message: 'Mobile order cancelled successfully',
        data: order
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
