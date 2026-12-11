import { Router, Response } from 'express';
import { z } from 'zod';
import { Role } from '@prisma/client';
import prisma from '../prisma';
import { recordedOrders } from '../services/recordedOrders';
import * as reportService from '../services/report.service';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { AuthRequest } from '../types';

const router = Router();

const reportQuerySchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  limit: z.coerce.number().int().positive().optional(),
  branchId: z.string().optional()
});

router.use(authenticate);
router.use(authorize([Role.ADMIN]));

// Helper to determine target business/branches for reports
function getReportTargetBusiness(req: AuthRequest): string | string[] {
  const user = req.user!;
  if (user.role === Role.SAAS_OWNER && user.businessId === 'all') return 'all';
  return user.branchIds ?? [user.businessId];
}

// The dashboard only displays the ten newest order headers and their line counts.
router.get('/recent-orders', async (req: AuthRequest, res, next) => {
  try {
    const rows = await prisma.order.findMany({
      where: { business_id: req.user!.businessId, ...recordedOrders },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      take: 10,
      select: {
        id: true, token_number: true, order_number: true, order_type: true,
        order_status: true, total_amount: true, created_at: true, _count: { select: { items: true } }
      }
    });
    res.json({ success: true, data: rows.map(row => ({
      id: row.id, tokenNumber: row.token_number, orderNumber: row.order_number,
      orderType: row.order_type, orderStatus: row.order_status, grandTotal: Number(row.total_amount),
      createdAt: row.created_at, itemCount: row._count.items
    })) });
  } catch (err) { next(err); }
});

// GET /api/reports/daily-sales
router.get(
  '/daily-sales',
  validate({ query: reportQuerySchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const data = await reportService.getDailySales(getReportTargetBusiness(req), req.query as any);
      res.status(200).json({
        success: true,
        data
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/monthly-top-items', async (req: AuthRequest, res, next) => {
  try {
    const data = await reportService.getMonthlyTopItems(req.user!.businessId);
    res.json({ success: true, data });
  } catch (err) { next(err); }
});

router.get(['/monthly-collections', '/today-collections'], async (req: AuthRequest, res, next) => {
  try {
    const data = await reportService.getCollections(req.user!.businessId, req.path.startsWith('/today-') ? 'day' : 'month');
    res.json({ success: true, data });
  } catch (err) { next(err); }
});

// GET /api/reports/payment-summary
router.get(
  '/payment-summary',
  validate({ query: reportQuerySchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const data = await reportService.getPaymentSummary(getReportTargetBusiness(req), req.query as any);
      res.status(200).json({
        success: true,
        data
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/reports/order-summary
router.get(
  '/order-summary',
  validate({ query: reportQuerySchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const data = await reportService.getOrderSummary(getReportTargetBusiness(req), req.query as any);
      res.status(200).json({
        success: true,
        data
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/reports/top-items
router.get(
  '/top-items',
  validate({ query: reportQuerySchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const limit = Number(req.query.limit) || 10;
      const data = await reportService.getTopItems(getReportTargetBusiness(req), req.query as any, limit);
      res.status(200).json({
        success: true,
        data
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/reports/hourly-sales
router.get(
  '/hourly-sales',
  validate({ query: reportQuerySchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const data = await reportService.getHourlySales(getReportTargetBusiness(req), req.query as any);
      res.status(200).json({
        success: true,
        data
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/reports/category-contribution
router.get(
  '/category-contribution',
  validate({ query: reportQuerySchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const data = await reportService.getCategoryContribution(getReportTargetBusiness(req), req.query as any);
      res.status(200).json({
        success: true,
        data
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/reports/addon-analytics
router.get(
  '/addon-analytics',
  validate({ query: reportQuerySchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const data = await reportService.getAddonAnalytics(getReportTargetBusiness(req), req.query as any);
      res.status(200).json({
        success: true,
        data
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/reports/staff-performance
router.get(
  '/staff-performance',
  validate({ query: reportQuerySchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const data = await reportService.getStaffPerformance(getReportTargetBusiness(req), req.query as any);
      res.status(200).json({
        success: true,
        data
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/reports/branch-comparison
router.get(
  '/branch-comparison',
  validate({ query: reportQuerySchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      let allowedBranchIds: string[] | undefined = undefined;
      if (req.user?.role === Role.SUPER_ADMIN) {
        const user = await prisma.user.findUnique({
          where: { id: req.user.userId },
          select: { business_id: true }
        });
        const userBiz = await prisma.business.findUnique({
          where: { id: user?.business_id || req.user.businessId }
        });
        const rootBusinessId = userBiz?.parent_business_id || userBiz?.id || req.user.businessId;
        const branches = await prisma.business.findMany({
          where: {
            OR: [
              { id: rootBusinessId },
              { parent_business_id: rootBusinessId }
            ]
          },
          select: { id: true }
        });
        allowedBranchIds = branches.map((b) => b.id);
      } else {
        allowedBranchIds = [req.user!.businessId];
      }

      const data = await reportService.getBranchComparison(req.query as any, allowedBranchIds);
      res.status(200).json({
        success: true,
        data
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
