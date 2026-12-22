import { tableCategories, saveTableCategory } from '../services/tableCategories';
import { contactKeys, onlineContact, paymentKeys, qrPaymentMethods, qrServices, qrServicePreferences, setQrService } from '../services/qrServices';
import { readQrMode, qrModeSchema, saveQrMode, notifyQrModeChanged } from '../services/qrMode.service';
import prisma from '../prisma';
import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Role } from '@prisma/client';
import * as tableService from '../services/table.service';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { AuthRequest } from '../types';

const router = Router();

// ======================== SCHEMAS ========================

const createTableSchema = z.object({
  sectionId: z.guid().nullable().optional(),
  table_name: z.string().min(1).max(100).optional(),
  tableName: z.string().min(1).max(100).optional(),
  tableNumber: z.string().trim().min(1).max(100).optional(),
  table_number: z.string().trim().min(1).max(100).optional(),
  is_active: z.boolean().optional(),
  isActive: z.boolean().optional()
}).refine(data => data.table_name || data.tableName, {
  message: 'Table name is required',
  path: ['table_name']
}).transform((data) => ({
  table_number: data.sectionId === undefined ? undefined : data.tableNumber ?? data.table_number,
  section_id: data.sectionId,
  table_name: (data.table_name || data.tableName)!,
  is_active: data.is_active ?? data.isActive ?? true
}));

const updateTableSchema = z.object({
  tableNumber: z.string().trim().min(1).max(100).optional(),
  sectionId: z.guid().nullable().optional(),
  table_name: z.string().min(1).max(100).optional(),
  tableName: z.string().min(1).max(100).optional(),
  is_active: z.boolean().optional(),
  isActive: z.boolean().optional()
}).transform((data) => ({
  table_number: data.sectionId === undefined ? undefined : data.tableNumber,
  section_id: data.sectionId,
  table_name: data.table_name ?? data.tableName,
  is_active: data.is_active ?? data.isActive
}));

function formatTable(table: any) {
  if (!table) return table;
  const numMatch = (table.table_name || '').match(/\d+/);
  return {
    ...table,
    tableName: table.table_name,
    qrToken: table.qr_token,
    isActive: table.is_active,
    businessId: table.business_id,
    tableNumber: table.table_number ?? (numMatch ? numMatch[0] : '1')
  };
}

router.use(authenticate, authorize([Role.ADMIN, Role.CASHIER]));

// GET /api/tables (List all tables)
router.get('/', async (req: AuthRequest, res: Response, next) => {
  try {
    const tables = await tableService.getTables(req.user!.businessId, false);
    res.status(200).json({
      success: true,
      data: tables.map(formatTable)
    });
  } catch (err) {
    next(err);
  }
});

router.get('/categories', async (req: AuthRequest, res, next) => {
  try { res.json({success:true, data:await tableCategories(req.user!.businessId)}); }
  catch (err) { next(err); }
});

router.post('/categories', authorize([Role.ADMIN]), validate({body:z.object({
  menuCategoryIds:z.array(z.guid()).nullable().optional(),
  name:z.string().trim().min(1).max(60), renameDefault:z.boolean().default(false), categoryId:z.guid().optional()
}).refine(data => !(data.categoryId && data.renameDefault), {message:"Select one category to edit."})}), async (req: AuthRequest,res,next) => {
  try {
    await saveTableCategory(req.user!.businessId,req.body.name,req.body.renameDefault,req.body.categoryId,req.body.menuCategoryIds);
    if (req.body.menuCategoryIds !== undefined) notifyQrModeChanged();
    res.status(204).end();
  } catch (err) { next(err); }
});

router.get('/qr-directory', authorize([Role.ADMIN]), async (req: AuthRequest, res: Response, next) => {
  try {
    const businessId = req.user!.businessId;
    const [tables, business] = await Promise.all([
      tableService.getTables(businessId),
      prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { max_tables: true, billing_mode: true, unified_qr_token: true, is_dine_in_enabled: true, is_takeaway_enabled: true, settings: qrServicePreferences } })
    ]);
    res.json({ success: true, data: {
      qrMode: readQrMode(business.settings),
      services: qrServices(business),
      billingMode: business.billing_mode,
      maxTables: business.max_tables,
      onlineContact: onlineContact(business.settings),
      paymentMethods: qrPaymentMethods(business.settings),
      unifiedToken: business.unified_qr_token,
      tables: tables.map(formatTable)
    } });
  } catch (err) {
    next(err);
  }
});

function prepaidQrSetting(keys: Record<string, string>) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const business_id = req.user!.businessId;
      const business = await prisma.business.findUniqueOrThrow({ where: { id: business_id }, select: { billing_mode: true } });
      if (business.billing_mode !== 'PREPAID') {
        res.status(409).json({ success: false, message: 'This setting applies to prepaid QR orders only.' });
        return;
      }
      const setting_key = keys[req.body.field];
      const setting_value = String(req.body.enabled);
      await prisma.businessSetting.upsert({
        where: { business_id_setting_key: { business_id, setting_key } },
        create: { business_id, setting_key, setting_value },
        update: { setting_value }
      });
      notifyQrModeChanged();
      res.sendStatus(204);
    } catch (err) { next(err); }
  };
}

router.patch('/online-contact', authorize([Role.ADMIN]), validate({
  body: z.object({ field: z.enum(['name', 'phone']), enabled: z.boolean() })
}), prepaidQrSetting(contactKeys));

router.patch('/qr-payment', authorize([Role.ADMIN]), validate({
  body: z.object({ field: z.enum(['online_upi', 'pay_at_counter']), enabled: z.boolean() })
}), prepaidQrSetting(paymentKeys));

router.patch('/qr-service', authorize([Role.ADMIN, Role.SUPER_ADMIN]), validate({
  body: z.object({ service: z.enum(['dineIn', 'takeaway']), enabled: z.boolean() })
}), async (req: AuthRequest, res: Response, next) => {
  try {
    await setQrService(req.user!.businessId, req.body.service, req.body.enabled);
    notifyQrModeChanged();
    res.sendStatus(204);
  } catch (err) { next(err); }
});

router.patch('/qr-mode', authorize([Role.ADMIN, Role.SUPER_ADMIN]), validate({ body: z.object({ mode: qrModeSchema }) }), async (req: AuthRequest, res: Response, next) => {
  try {
    await saveQrMode(req.user!.businessId, req.body.mode);
    notifyQrModeChanged();
    res.json({ success: true, data: { mode: req.body.mode } });
  } catch (err) { next(err); }
});

// GET /api/tables/:id (Get single table)
router.get('/:id', async (req: AuthRequest, res: Response, next) => {
  try {
    const table = await tableService.getTableById(req.params.id, req.user!.businessId);
    res.status(200).json({
      success: true,
      data: formatTable(table)
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/tables (Create new table with unique QR token)
router.post(
  '/',
  authorize([Role.ADMIN]),
  validate({ body: createTableSchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const table = await tableService.createTable(req.user!.businessId, req.body);
      res.status(201).json({
        success: true,
        message: 'Table created with unique QR token',
        data: formatTable(table)
      });
    } catch (err) {
      next(err);
    }
  }
);

// PUT /api/tables/:id (Update table)
router.put(
  '/:id',
  authorize([Role.ADMIN]),
  validate({ body: updateTableSchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const table = await tableService.updateTable(
        req.params.id,
        req.user!.businessId,
        req.body
      );
      res.status(200).json({
        success: true,
        message: 'Table updated successfully',
        data: formatTable(table)
      });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/tables/:id (Delete table)
router.delete(
  '/:id',
  authorize([Role.ADMIN]),
  async (req: AuthRequest, res: Response, next) => {
    try {
      await tableService.deleteTable(req.params.id, req.user!.businessId);
      res.status(200).json({
        success: true,
        message: 'Table deleted successfully'
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/tables/:id/regenerate-qr (Regenerate QR token)
router.post(
  '/:id/regenerate-qr',
  authorize([Role.ADMIN]),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const table = await tableService.regenerateQrToken(req.params.id, req.user!.businessId);
      res.status(200).json({
        success: true,
        message: 'QR token regenerated successfully',
        data: formatTable(table)
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/tables/:id/qrcode (Generate QR Code Data URL for print / display)
router.get('/:id/qrcode', authorize([Role.ADMIN]), async (req: AuthRequest, res: Response, next) => {
  try {
    const frontendUrl = (req.query.frontend_url as string) || process.env.FRONTEND_URL;
    const result = await tableService.getTableQRCodeDataUrl(
      req.params.id,
      req.user!.businessId,
      frontendUrl
    );
    res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    next(err);
  }
});

export default router;
