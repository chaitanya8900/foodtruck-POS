import { BlockList, isIP } from 'node:net';
import { isDeployment } from '../utils/credentials';
import { isTrustedOrigin } from '../utils/origins';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import * as paymentService from '../services/payment.service';
import { validate } from '../middleware/validate';

const router = Router();

const initiatePaymentSchema = z
  .object({
    order_id: z.guid().optional(),
    orderId: z.guid().optional(),
    redirect_url: z.string().url().optional(),
    redirectUrl: z.string().url().optional()
  })
  .refine((data) => Boolean(data.order_id || data.orderId), {
    message: 'Valid order ID is required'
  });

const handleInitiatePayment = async (req: Request, res: Response, next: any) => {
  try {
    const orderId = (req.body.order_id || req.body.orderId) as string;
    const redirectUrl = (req.body.redirect_url || req.body.redirectUrl) as string | undefined;
    const result = await paymentService.initiatePhonePePayment(orderId, redirectUrl);
    res.status(200).json({
      success: true,
      message: 'PhonePe payment initialized',
      // Provider request material stays on the server. Only expose checkout fields.
      data: {
        paymentId: result.paymentId,
        merchantTransactionId: result.merchantTransactionId,
        amount: result.amount,
        redirectUrl: result.redirectUrl,
        payUrl: result.payUrl,
        paymentUrl: result.redirectUrl,
        status: 'PENDING',
      },
      paymentId: result.paymentId,
      merchantTransactionId: result.merchantTransactionId,
      paymentUrl: result.payUrl || result.redirectUrl,
      redirectUrl: result.redirectUrl,
      status: 'PENDING'
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/payments/phonepe/initiate and POST /api/payments/initiate
router.post('/phonepe/initiate', validate({ body: initiatePaymentSchema }), handleInitiatePayment);
router.post('/initiate', validate({ body: initiatePaymentSchema }), handleInitiatePayment);

// POST /api/payments/phonepe/webhook (No Auth Required - Gateway Callback)
router.post('/phonepe/webhook', async (req: Request, res: Response, next) => {
  try {
    const receivedChecksum = req.headers['x-verify'] as string | undefined;
    const result = await paymentService.handlePhonePeWebhook(req.body, receivedChecksum);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

const testNetwork = new BlockList();
testNetwork.addSubnet('10.0.0.0', 8);
testNetwork.addSubnet('172.16.0.0', 12);
testNetwork.addSubnet('192.168.0.0', 16);
testNetwork.addSubnet('fc00::', 7, 'ipv6');

function canSimulate(req: Request) {
  if (isDeployment || (process.env.PHONEPE_ENV || 'UAT').toUpperCase() !== 'UAT') return false;
  const origin = req.get('origin');
  if (origin && !isTrustedOrigin(origin)) return false;
  const addresses = [req.socket.remoteAddress || '', ...(req.get('x-forwarded-for')?.split(',') ?? [])];
  return addresses.every(raw => {
    const address = raw.trim().replace(/^::ffff:/i, '');
    if (address === '127.0.0.1' || address === '::1') return true;
    const family = isIP(address);
    return process.env.PHONEPE_LAN_SANDBOX === 'true' && family !== 0 &&
      testNetwork.check(address, family === 6 ? 'ipv6' : 'ipv4');
  });
}

router.post('/sandbox/simulate', async (req: Request, res: Response, next) => {
  if (!canSimulate(req)) {
    res.status(403).json({ success:false, message:'Payment simulation is available only on the authorized UAT test network.' });
    return;
  }
  if (!req.is('application/json')) {
    res.status(415).json({ success:false, message:'Payment simulation requires a JSON request.' });
    return;
  }
  try {
    res.json(await paymentService.handlePhonePeWebhook(req.body, undefined, true));
  } catch (err) { next(err); }
});

const handleStatusCheck = async (req: Request, res: Response, next: any) => {
  try {
    const result = await paymentService.checkPaymentStatus(req.params.transactionId);
    res.status(200).json({
      success: true,
      data: { ...result, simulationEnabled: canSimulate(req) },
      payment: result
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/payments/phonepe/:transactionId/status and GET /api/payments/:transactionId/status
router.get('/phonepe/:transactionId/status', handleStatusCheck);
router.get('/:transactionId/status', handleStatusCheck);

export default router;
