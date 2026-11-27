import { pollingAgents } from '../services/agentProtocol';
import { httpAgentCommand } from './printAgent.routes';
import { parsePrinterConfig } from '../services/printerConfig';
import { AppError } from '../middleware/errorHandler';
import { Router, Response } from 'express';
import { z } from 'zod';
import { DocumentType, PrintJobStatus, Role } from '@prisma/client';
import prisma from '../prisma';
import * as printService from '../services/print.service';
import * as orderService from '../services/order.service';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { AuthRequest } from '../types';
import { getIO } from '../socket';

const router = Router();

// ======================== SCHEMAS ========================

const createPrintJobSchema = z.object({
  order_id: z.guid('Valid order ID is required').optional(),
  orderId: z.guid('Valid order ID is required').optional(),
  document_type: z.nativeEnum(DocumentType).optional(),
  documentType: z.nativeEnum(DocumentType).optional()
}).refine(data => Boolean(data.order_id || data.orderId), {
  message: 'Valid order ID is required'
});

const reprintSchema = z.object({
  document_type: z.enum(['CUSTOMER_RECEIPT', 'KOT', 'ALL']).optional(),
  documentType: z.enum(['CUSTOMER_RECEIPT', 'KOT', 'ALL']).optional()
});

// Authenticate all print job endpoints
router.use(authenticate);

// GET /api/print-jobs/status (Printer status and pending count)
router.get('/status', async (req: AuthRequest, res: Response, next) => {
  try {
    const pendingJobsCount = await prisma.printJob.count({
      where: {
        order: { business_id: req.user!.businessId },
        status: PrintJobStatus.PENDING
      }
    });

    let connected = false;
    let agentCount = 0;
    if (pollingAgents) {
      agentCount=await prisma.printAgentSession.count({where:{branch_id:req.user!.businessId,expires_at:{gt:new Date()}}});
      connected=Boolean(agentCount);
    } else try {
      const io = getIO();
      if (io) {
        const sockets = await io.in(`printer:${req.user!.businessId}`).fetchSockets();
        agentCount = sockets.length;
        connected = agentCount > 0;
      }
    } catch {}

    res.status(200).json({
      success: true,
      data: {
        connected,
        agentCount,
        printerName: 'Thermal Receipt & KOT Printer',
        pendingJobsCount,
        status: connected ? 'ONLINE' : 'OFFLINE'
      }
    });
  } catch (err) {
    next(err);
  }
});

async function agentCommand(branch: string, event: string, data: unknown) {
  if (pollingAgents) return httpAgentCommand(branch,event,data);
  const room = getIO().in(`printer:${branch}`);
  const sockets = await room.fetchSockets();
  if (sockets.length !== 1) throw new AppError(sockets.length ? 'Disconnect extra agents before testing this branch.' : 'Branch print agent is offline.', 409);
  try {
    const [result] = await getIO().to(sockets[0].id).timeout(11000).emitWithAck(event, data);
    if (!result?.ok) throw new AppError(result?.message || 'Printer operation failed', 422);
    return result.value;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Agent did not reply. Check the device before repeating a test.', 504);
  }
}
router.post('/test-print', authorize([Role.ADMIN]), async (req: AuthRequest, res, next) => {
  try {
    const target = z.enum(['counter','kitchen','all']).parse(req.body.target || 'counter');
    const result = await agentCommand(req.user!.businessId, 'test-print', { target,
      config: req.body.config ? parsePrinterConfig(req.body.config) : undefined });
    res.json({success:true, data:{message:result}});
  } catch(err) { next(err); }
});
router.post('/probe', authorize([Role.ADMIN]), async (req: AuthRequest, res, next) => {
  try { res.json({ success:true, data:{ message:await agentCommand(req.user!.businessId, 'printer:probe', {config:parsePrinterConfig(req.body.config)}) } }); }
  catch(err) { next(err); }
});
router.get('/usb', authorize([Role.ADMIN]), async (req: AuthRequest, res, next) => {
  try { res.json({ success:true, data:await agentCommand(req.user!.businessId, 'printer:usb', {}) }); }
  catch(err) { next(err); }
});
router.get('/history', authorize([Role.ADMIN, Role.CASHIER]), async (req: AuthRequest,res,next) => {
  try {
    const branches=req.user!.branchIds || [req.user!.businessId];
    await printService.recoverInterrupted(branches);
    const data = await prisma.printJob.findMany({ where:{order:{business_id:{in:branches}}},
      select:{id:true, document_type:true,status:true,failure_reason:true,is_reprint:true,attempt_count:true,
        order:{select:{id:true,order_number:true,business:{select:{name:true}}}}}, orderBy:{updated_at:'desc'}, take:100 });
    res.json({success:true,data});
  } catch(err) { next(err); }
});

// POST /api/print-jobs (Create print jobs for an order)
router.post(
  '/',
  authorize([Role.ADMIN, Role.CASHIER]),
  validate({ body: createPrintJobSchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const order_id = (req.body.order_id || req.body.orderId) as string;
      const jobs = await printService.createPrintJobs(order_id, false, undefined, req.user!.businessId, req.body.documentType || req.body.document_type, true);
      await printService.dispatchPrintJobsForOrder(order_id, req.user!.businessId);
      res.status(201).json({
        success: true,
        message: 'Print jobs created',
        data: jobs
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/print-jobs/pending (For print agent or cashier)
router.get('/pending', authorize([Role.ADMIN, Role.CASHIER]), async (req: AuthRequest, res: Response, next) => {
  try {
    const jobs = await printService.getPendingPrintJobs(req.user!.businessId);

    // Format each pending job with receipt / KOT printable data
    const formatted = await Promise.all(
      jobs.map(async (job) => {
        const payload = await printService.jobData(job);
        return {
          ...job,
          print_payload: payload
        };
      })
    );

    res.status(200).json({
      success: true,
      data: formatted
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/confirm-paper', authorize([Role.ADMIN,Role.CASHIER]), async (req:AuthRequest,res,next)=>{
  try {
    if (req.body.checkedPaper !== true) throw new AppError('Confirm that you saw this document on paper.',400);
    await printService.confirmPaper(req.params.id,req.user!.businessId,req.user!.userId);
    res.json({success:true,data:true});
  } catch(err){next(err);}
});

// POST /api/print-jobs/:id/retry
router.post('/:id/retry', authorize([Role.ADMIN, Role.CASHIER]), async (req: AuthRequest, res: Response, next) => {
  try {
    const updated = await printService.retryPrintJob(req.params.id, req.user!.businessId, req.body.checkedPaper === true, req.user!.userId);
    res.status(200).json({
      success: true,
      message: 'Print job scheduled for retry',
      data: updated
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/print-jobs/orders/:id/reprint (Reprint slip with original token preserved)
router.post(
  '/orders/:id/reprint',
  authorize([Role.ADMIN, Role.CASHIER]),
  validate({ body: reprintSchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const docType = req.body.document_type || req.body.documentType;
      const result = await orderService.reprintOrder(
        req.params.id,
        req.user!.businessId,
        docType,
        req.user!.userId
      );
      res.status(200).json({
        success: true,
        message: result.message,
        data: result.printJobs
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
