import { billPrefixSchema, saveBillPrefix, defaultBillPrefix, dailyBillKey } from '../services/billNumber';
import { invalidateBusinessTokenCache } from '../utils/token';
import { contactKeys, paymentKeys } from '../services/qrServices';
import { qrModeKey } from '../services/qrMode.service';
import { qrKotKeys } from '../services/qrKot';
import { parsePrinterConfig } from '../services/printerConfig';
import { Router, Response } from 'express';
import { z } from 'zod';
import { Prisma, Role } from '@prisma/client';
import prisma from '../prisma';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { ConflictError, NotFoundError } from '../middleware/errorHandler';
import { AuthRequest, PrinterConfig, DEFAULT_PRINTER_CONFIG } from '../types';
import { evaluateOrderingStatus, normalizeOperatingHours } from '../utils/operatingHours';
import { invalidatePublicCache } from './public.routes';
import { notifyQrModeChanged } from '../services/qrMode.service';
import { getIO } from '../socket';
import * as orderService from '../services/order.service';

const router = Router();

const updateBusinessSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  gstin: z.string().optional(),
  fssai_number: z.string().optional(),
  logo_url: z.string().url().optional().or(z.literal('')),
  timezone: z.string().optional(),
  currency: z.string().optional(),
  tax_rate: z.number().nonnegative().optional(),
  receipt_header: z.string().optional(),
  receipt_footer: z.string().optional(),
  is_dine_in_enabled: z.boolean().optional(),
  is_takeaway_enabled: z.boolean().optional(),
  operating_hours: z.any().optional(),
  token_prefix: z.string().max(10).optional(),
  token_reset_time: z.string().regex(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, 'Format must be HH:mm').optional()
});

const customSettingsSchema = z.record(z.string(), z.string()).refine(
  settings => !Object.keys(settings).some(key => key === 'bill_prefix' || key === 'bill_last' || key.startsWith(dailyBillKey)), 'Use the bill numbering fields in Settings.'
).refine(
  settings => !('printer_config' in settings) && !(qrModeKey in settings),
  'Use Printer Settings or QR availability for these settings.'
).refine(
  settings => !Object.values(qrKotKeys).some(key => key in settings), 'Update automatic QR KOT printing in Mobile Orders.'
).refine(
  settings => !['qr_dine_in_enabled', 'qr_takeaway_enabled', ...Object.values(contactKeys), ...Object.values(paymentKeys)].some(key => key in settings),
  'Update QR services from Tables & QR.'
);

router.use(authenticate);

router.get('/order-services', async (req: AuthRequest, res: Response, next) => {
  try {
    const business = await prisma.business.findUniqueOrThrow({
      where: { id: req.user!.businessId },
      select: { billing_mode:true, is_dine_in_enabled: true, is_takeaway_enabled: true }
    });
    res.json({ success: true, data: { billingMode:business.billing_mode, dineInEnabled: business.is_dine_in_enabled, takeawayEnabled: business.is_takeaway_enabled } });
  } catch (err) { next(err); }
});

// GET /api/settings (Get business profile and configuration)
router.get('/', authorize([Role.ADMIN]), async (req: AuthRequest, res: Response, next) => {
  try {
    const business = await prisma.business.findUnique({
      where: { id: req.user!.businessId },
      include: {
        settings: { where: { NOT: { setting_key: { startsWith: dailyBillKey } } } }
      }
    });

    if (!business) {
      throw new NotFoundError('Business not found.');
    }

    const settingsMap: Record<string, string> = {};
    for (const s of business.settings) {
      settingsMap[s.setting_key] = s.setting_value;
    }

    let printerConfig: PrinterConfig = DEFAULT_PRINTER_CONFIG;
    if (settingsMap['printer_config']) {
      try {
        printerConfig = { ...DEFAULT_PRINTER_CONFIG, ...JSON.parse(settingsMap['printer_config']) };
      } catch {}
    }

    const orderingStatus = evaluateOrderingStatus(business.operating_hours, business.timezone);

    res.status(200).json({
      success: true,
      data: {
        ...business,
        billPrefix: settingsMap.bill_prefix ?? defaultBillPrefix,
        taxRate: Number(business.tax_rate),
        dineInEnabled: business.is_dine_in_enabled,
        takeawayEnabled: business.is_takeaway_enabled,
        receiptHeader: business.receipt_header,
        receiptFooter: business.receipt_footer,
        fssaiNumber: business.fssai_number,
        tokenPrefix: business.token_prefix,
        tokenResetTime: business.token_reset_time,
        operatingHours: business.operating_hours,
        orderingStatus,
        printerConfig,
        customSettings: settingsMap
      }
    });
  } catch (err) {
    next(err);
  }
});

// PUT and PATCH /api/settings (Update business settings - Admin only)
const handleUpdateSettings = async (req: AuthRequest, res: Response, next: any) => {
  try {
    const b = req.body;
    const billFields = z.object({
      billPrefix: billPrefixSchema.optional(),
    }).parse(b);
    const dataToUpdate: any = {};
    if (b.name !== undefined) dataToUpdate.name = b.name;
    if (b.address !== undefined) dataToUpdate.address = b.address;
    if (b.phone !== undefined) dataToUpdate.phone = b.phone;
    if (b.gstin !== undefined) dataToUpdate.gstin = b.gstin;

    // FSSAI License Number (prioritize camelCase form field, allow clearing to empty/null)
    if (b.fssaiNumber !== undefined) {
      dataToUpdate.fssai_number = b.fssaiNumber !== null ? String(b.fssaiNumber).trim() : null;
    } else if (b.fssai_number !== undefined) {
      dataToUpdate.fssai_number = b.fssai_number !== null ? String(b.fssai_number).trim() : null;
    }

    // GST / Tax Rate (%)
    if (b.taxRate !== undefined) {
      const parsed = parseFloat(String(b.taxRate));
      dataToUpdate.tax_rate = new Prisma.Decimal(!isNaN(parsed) && parsed >= 0 ? parsed : 0);
    } else if (b.tax_rate !== undefined) {
      const parsed = parseFloat(String(b.tax_rate));
      dataToUpdate.tax_rate = new Prisma.Decimal(!isNaN(parsed) && parsed >= 0 ? parsed : 0);
    }

    // Receipt Header Subtitle
    if (b.receiptHeader !== undefined) {
      dataToUpdate.receipt_header = b.receiptHeader !== null ? String(b.receiptHeader).trim() : null;
    } else if (b.receipt_header !== undefined) {
      dataToUpdate.receipt_header = b.receipt_header !== null ? String(b.receipt_header).trim() : null;
    }

    // Receipt Footer Message
    if (b.receiptFooter !== undefined) {
      dataToUpdate.receipt_footer = b.receiptFooter !== null ? String(b.receiptFooter).trim() : null;
    } else if (b.receipt_footer !== undefined) {
      dataToUpdate.receipt_footer = b.receipt_footer !== null ? String(b.receipt_footer).trim() : null;
    }

    // Token Prefix
    if (b.tokenPrefix !== undefined) {
      dataToUpdate.token_prefix = b.tokenPrefix !== null ? String(b.tokenPrefix).trim() : '';
    } else if (b.token_prefix !== undefined) {
      dataToUpdate.token_prefix = b.token_prefix !== null ? String(b.token_prefix).trim() : '';
    }

    if (b.tokenResetTime !== undefined || b.token_reset_time !== undefined) {
      dataToUpdate.token_reset_time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a valid reset time.')
        .parse(b.tokenResetTime ?? b.token_reset_time ?? '04:00');
    }

    if (b.operatingHours !== undefined || b.operating_hours !== undefined) {
      const raw = b.operatingHours !== undefined ? b.operatingHours : b.operating_hours;
      dataToUpdate.operating_hours = normalizeOperatingHours(raw);
    }

    let updatedPrinterConfig: PrinterConfig | undefined = undefined;
    if (b.printerConfig !== undefined || b.printer_config !== undefined) {
      const pConf = b.printerConfig || b.printer_config;
      const parsedConfig = typeof pConf === 'string' ? JSON.parse(pConf) : pConf;
      updatedPrinterConfig = parsePrinterConfig(parsedConfig);
      await prisma.businessSetting.upsert({
        where: {
          business_id_setting_key: {
            business_id: req.user!.businessId,
            setting_key: 'printer_config'
          }
        },
        update: {
          setting_value: JSON.stringify(updatedPrinterConfig),
          updated_at: new Date()
        },
        create: {
          business_id: req.user!.businessId,
          setting_key: 'printer_config',
          setting_value: JSON.stringify(updatedPrinterConfig)
        }
      });

      try {
        const io = getIO();
        io.to(`printer:${req.user!.businessId}`).emit('printer:config-updated', updatedPrinterConfig);
      } catch {}
    }

    const branch = req.user!.businessId;
    const updated = await prisma.$transaction(async tx => {
      const row = await tx.business.update({
        where: { id: branch }, data: { ...dataToUpdate, updated_at: new Date() }
      });
      let prefix = billFields.billPrefix;
      const key = { business_id: branch, setting_key: 'bill_prefix' };
      if (prefix !== undefined) {
        if (row.billing_mode !== 'POSTPAID') throw new ConflictError('Bill numbering is available in postpaid mode.');
        await saveBillPrefix(tx, branch, prefix);
      } else if (row.billing_mode === 'POSTPAID') {
        const stored = await tx.businessSetting.findUnique({ where: { business_id_setting_key: key } });
        prefix = stored?.setting_value;
      }
      return { ...row, billPrefix: prefix ?? defaultBillPrefix };
    });

    invalidateBusinessTokenCache(branch);
    invalidatePublicCache(req.user!.businessId);
    const orderingStatus = evaluateOrderingStatus(updated.operating_hours, updated.timezone);

    if (orderingStatus.isOpen === false && orderingStatus.reason === 'MANUAL_CLOSED') {
      await orderService.cancelAllPendingPaymentOrders(req.user!.businessId, 'Auto-cancelled: Closed for today');
    }

    notifyQrModeChanged();

    // Audit Log
    await prisma.auditLog.create({
      data: {
        business_id: req.user!.businessId,
        user_id: req.user!.userId,
        action: 'BUSINESS_SETTINGS_UPDATED',
        entity_type: 'BUSINESS',
        entity_id: req.user!.businessId,
        new_values: { ...dataToUpdate, ...billFields, ...(updatedPrinterConfig && { printer_config: updatedPrinterConfig }) }
      }
    });

    res.status(200).json({
      success: true,
      message: 'Business settings updated successfully',
      data: {
        ...updated,
        taxRate: Number(updated.tax_rate),
        dineInEnabled: updated.is_dine_in_enabled,
        takeawayEnabled: updated.is_takeaway_enabled,
        receiptHeader: updated.receipt_header,
        receiptFooter: updated.receipt_footer,
        fssaiNumber: updated.fssai_number,
        tokenPrefix: updated.token_prefix,
        tokenResetTime: updated.token_reset_time,
        operatingHours: updated.operating_hours,
        orderingStatus,
        printerConfig: updatedPrinterConfig
      }
    });
  } catch (err) {
    next(err);
  }
};

router.put('/', authorize([Role.ADMIN]), handleUpdateSettings);
router.patch('/', authorize([Role.ADMIN]), handleUpdateSettings);

// GET /api/settings/printers (Get configured thermal printers)
router.get('/printers', authorize([Role.ADMIN]), async (req: AuthRequest, res: Response, next) => {
  try {
    const setting = await prisma.businessSetting.findUnique({
      where: {
        business_id_setting_key: {
          business_id: req.user!.businessId,
          setting_key: 'printer_config'
        }
      }
    });

    let config: PrinterConfig = DEFAULT_PRINTER_CONFIG;
    if (setting?.setting_value) {
      try {
        config = { ...DEFAULT_PRINTER_CONFIG, ...JSON.parse(setting.setting_value) };
      } catch {}
    }

    res.status(200).json({
      success: true,
      data: config
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/settings/printers (Update thermal printer configuration - Admin only)
router.put('/printers', authorize([Role.ADMIN]), async (req: AuthRequest, res: Response, next) => {
  try {
    const raw = req.body;
    const merged = parsePrinterConfig(raw);

    await prisma.businessSetting.upsert({
      where: {
        business_id_setting_key: {
          business_id: req.user!.businessId,
          setting_key: 'printer_config'
        }
      },
      update: {
        setting_value: JSON.stringify(merged),
        updated_at: new Date()
      },
      create: {
        business_id: req.user!.businessId,
        setting_key: 'printer_config',
        setting_value: JSON.stringify(merged)
      }
    });

    try {
      const io = getIO();
      io.to(`printer:${req.user!.businessId}`).emit('printer:config-updated', merged);
    } catch {}

    res.status(200).json({
      success: true,
      message: 'Thermal printer configuration saved successfully',
      data: merged
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/settings/mobile-ordering-status (Quick toggle & schedule configuration - Admin only)
router.patch('/mobile-ordering-status', authorize([Role.ADMIN]), async (req: AuthRequest, res: Response, next) => {
  try {
    const business = await prisma.business.findUnique({
      where: { id: req.user!.businessId }
    });
    if (!business) throw new NotFoundError('Business not found');

    const currentSchedule = normalizeOperatingHours(business.operating_hours);
    const b = req.body;

    const updatedSchedule = {
      ...currentSchedule,
      ...(b.enabled !== undefined ? { enabled: Boolean(b.enabled) } : {}),
      ...(b.manualClosed !== undefined ? { manualClosed: Boolean(b.manualClosed) } : {}),
      ...(b.manualClosedMessage !== undefined ? { manualClosedMessage: String(b.manualClosedMessage) } : {}),
      ...(Array.isArray(b.days) ? { days: b.days } : {}),
      ...(b.openTime ? { openTime: b.openTime } : {}),
      ...(b.closeTime ? { closeTime: b.closeTime } : {}),
    };

    if (b.manualClosed === true) {
      // Stamp today's date in business timezone
      try {
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone: business.timezone || 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        }).formatToParts(new Date());
        const getPart = (t: string) => parts.find(p => p.type === t)?.value || '';
        updatedSchedule.manualClosedDate = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
      } catch {
        updatedSchedule.manualClosedDate = new Date().toISOString().split('T')[0];
      }
    } else if (b.manualClosed === false) {
      updatedSchedule.manualClosedDate = '';
    }

    const updatedBiz = await prisma.business.update({
      where: { id: req.user!.businessId },
      data: {
        operating_hours: updatedSchedule as any,
        updated_at: new Date()
      }
    });

    invalidatePublicCache(req.user!.businessId);

    const orderingStatus = evaluateOrderingStatus(updatedBiz.operating_hours, updatedBiz.timezone);

    if (b.manualClosed === true) {
      await orderService.cancelAllPendingPaymentOrders(req.user!.businessId, 'Auto-cancelled: Closed for today');
    }

    notifyQrModeChanged();

    res.status(200).json({
      success: true,
      message: orderingStatus.isOpen ? 'Mobile ordering is now OPEN' : 'Mobile ordering is now CLOSED',
      data: {
        operatingHours: updatedBiz.operating_hours,
        orderingStatus
      }
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/settings/custom (Get custom key-value settings)
router.get('/custom', authorize([Role.ADMIN]), async (req: AuthRequest, res: Response, next) => {
  try {
    const settings = await prisma.businessSetting.findMany({
      where: { business_id: req.user!.businessId, NOT: { setting_key: { startsWith: dailyBillKey } } }
    });

    const settingsMap: Record<string, string> = {};
    for (const s of settings) {
      settingsMap[s.setting_key] = s.setting_value;
    }

    res.status(200).json({
      success: true,
      data: settingsMap
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/settings/custom (Batch update custom key-value settings - Admin only)
router.put(
  '/custom',
  authorize([Role.ADMIN]),
  validate({ body: customSettingsSchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const settings = req.body as Record<string, string>;

      const results = await prisma.$transaction(
        Object.entries(settings).map(([key, value]) =>
          prisma.businessSetting.upsert({
            where: {
              business_id_setting_key: {
                business_id: req.user!.businessId,
                setting_key: key
              }
            },
            update: {
              setting_value: value,
              updated_at: new Date()
            },
            create: {
              business_id: req.user!.businessId,
              setting_key: key,
              setting_value: value
            }
          })
        )
      );

      res.status(200).json({
        success: true,
        message: 'Custom settings updated successfully',
        data: results
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
