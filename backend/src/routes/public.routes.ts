import {inStock} from '../services/menuStock';
import { sectionPrice } from '../services/tableCategories';
import { openTicket } from '../services/postpaidTable';
import { assertQrPaymentEnabled, onlineContact, qrPaymentMethods } from '../services/qrServices';
import { readQrMode, qrOrderingStatus } from '../services/qrMode.service';
import { Router, Request, Response } from 'express';
import os from 'os';
import { z } from 'zod';
import { OrderType, PaymentMethod, Role } from '@prisma/client';
import * as menuService from '../services/menu.service';
import * as tableService from '../services/table.service';
import * as orderService from '../services/order.service';
import { authenticate, authorize } from '../middleware/auth';
import { ValidationError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import prisma from '../prisma';

const router = Router();

// GET /api/public/network-info (Helper for local Wi-Fi mobile testing)
router.get('/network-info', authenticate, authorize([Role.ADMIN]), (req: Request, res: Response) => {
  const interfaces = os.networkInterfaces();
  let localIp = '127.0.0.1';
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        localIp = iface.address;
        break;
      }
    }
  }
  res.status(200).json({
    success: true,
    data: {
      localIp,
      port: 3000
    }
  });
});

function formatItem(item: any, sectionId?:string | null) {
  if (!item) return item;
  const available = inStock(item);
  const {section_prices, ...publicItem} = item;
  return {
    ...publicItem,
    categoryId: item.category_id,
    isAvailable: available,
    is_available: available,
    unavailable_until: available ? null : item.unavailable_until,
    imageUrl: item.image_url,
    preparationTimeMinutes: item.preparation_time,
    taxRate: item.tax_rate !== undefined ? Number(item.tax_rate) : undefined,
    price: sectionPrice(item, sectionId),
    displayOrder: item.display_order ?? item.displayOrder ?? 0,
    display_order: item.display_order ?? item.displayOrder ?? 0,
    isChefsSpecial: Boolean(item.is_chefs_special ?? item.isChefsSpecial),
    is_chefs_special: Boolean(item.is_chefs_special ?? item.isChefsSpecial),
    isTodaysSpecial: Boolean(item.is_todays_special ?? item.isTodaysSpecial),
    is_todays_special: Boolean(item.is_todays_special ?? item.isTodaysSpecial),
    isStarred: Boolean(item.is_starred ?? item.isStarred),
    is_starred: Boolean(item.is_starred ?? item.isStarred),
    starredOrder: item.starred_order ?? item.starredOrder ?? 0,
    starred_order: item.starred_order ?? item.starredOrder ?? 0,
    showStarredBadge: item.show_starred_badge !== undefined ? Boolean(item.show_starred_badge) : (item.showStarredBadge !== undefined ? Boolean(item.showStarredBadge) : true),
    show_starred_badge: item.show_starred_badge !== undefined ? Boolean(item.show_starred_badge) : (item.showStarredBadge !== undefined ? Boolean(item.showStarredBadge) : true),
    starredBadgeText: item.starred_badge_text || item.starredBadgeText || 'Featured',
    starred_badge_text: item.starred_badge_text || item.starredBadgeText || 'Featured',
    modifierGroups: (item.modifier_groups || item.modifierGroups || []).map((group: any) => ({
      ...group,
      selectionType: group.selection_type || group.selectionType || 'SINGLE',
      selection_type: group.selection_type || group.selectionType || 'SINGLE',
      minSelections: group.min_selections ?? group.minSelections ?? 0,
      min_selections: group.min_selections ?? group.minSelections ?? 0,
      maxSelections: group.max_selections ?? group.maxSelections ?? 1,
      max_selections: group.max_selections ?? group.maxSelections ?? 1,
      isRequired: group.is_required ?? group.isRequired ?? false,
      is_required: group.is_required ?? group.isRequired ?? false,
      options: (group.options || []).map((opt: any) => {
        const price = Number(opt.additional_price ?? opt.additionalPrice ?? opt.price ?? 0);
        return {
          ...opt,
          additionalPrice: price,
          additional_price: price,
          price: price,
          isAvailable: opt.is_available ?? opt.isAvailable ?? true,
          is_available: opt.is_available ?? opt.isAvailable ?? true,
        };
      }),
    })),
  };
}

function formatCategory(cat: any, sectionId?:string | null) {
  if (!cat) return cat;
  return {
    ...cat,
    isActive: cat.is_active,
    imageUrl: cat.image_url,
    displayOrder: cat.display_order,
    items: cat.items ? cat.items.map((item:any) => formatItem(item,sectionId)) : [],
  };
}

const publicMenuCache = new Map<string, { expiresAt: number; selection: string; data: any }>();
const PUBLIC_MENU_TTL = process.env.VERCEL ? 3000 : 30 * 1000;
export function invalidatePublicCache(businessId?: string) {
  if (businessId) {
    for (const key of publicMenuCache.keys()) if (key.startsWith(businessId + ":")) publicMenuCache.delete(key);
  } else {
    publicMenuCache.clear();
  }
}

// Hook into menuService cache invalidation so public menu updates instantly
menuService.onMenuCacheInvalidated(invalidatePublicCache);

// Helper to check if a business or its parent root business is deactivated by SaaS Owner
async function checkIsBusinessSuspended(business: { id: string; is_saas_active?: boolean; parent_business_id?: string | null }): Promise<boolean> {
  if (business.is_saas_active === false) return true;
  if (business.parent_business_id) {
    const root = await prisma.business.findUnique({
      where: { id: business.parent_business_id },
      select: { is_saas_active: true }
    });
    if (root && root.is_saas_active === false) return true;
  }
  return false;
}

const SUSPENDED_QR_MESSAGE = 'QR Self ordering is temporarily restricted, contact staff to place orders manually';

// GET /api/public/menu
router.get('/menu', async (req: Request, res: Response, next) => {
  try {
    const qrToken = req.query.qr_token ?? req.query.qrToken;
    if (typeof qrToken !== 'string' || !qrToken) {
      res.status(400).json({ success: false, message: 'A valid QR token is required.' });
      return;
    }
    const qr = await tableService.resolveOrderingQr(qrToken);
    const businessId = qr.business.id;

    const qrMode = readQrMode(qr.business.settings);
    if (qrMode === 'closed') {
      res.json({ success: true, data: { qrMode, categories: [] } });
      return;
    }
    const business = qr.business;
    if (business && (await checkIsBusinessSuspended(business))) {
      const suspendedData = {
        categories: [],
        is_suspended: true,
        suspension_message: SUSPENDED_QR_MESSAGE,
        business: {
          id: business.id,
          name: business.name,
          address: business.address,
          phone: business.phone,
          taxRate: Number(business.tax_rate),
          dineInEnabled: false,
          takeawayEnabled: false,
          operatingHours: business.operating_hours,
          is_saas_active: false,
          is_suspended: true,
          orderingStatus: {
            isOpen: false,
            reason: 'SUSPENDED',
            message: SUSPENDED_QR_MESSAGE,
            bannerText: SUSPENDED_QR_MESSAGE,
            closedButtonText: 'Self-ordering restricted - Contact staff',
          },
        },
      };

      res.status(200).json({
        success: true,
        data: suspendedData,
      });
      return;
    }

    const sectionId = business.billing_mode === 'POSTPAID' ? qr.table?.section_id : null;
    const cacheKey = businessId + ':' + (qr.table ? sectionId ?? 'default' : 'unified');
    const cached = publicMenuCache.get(cacheKey);
    const selection = JSON.stringify(qr.menuCategoryIds);
    if (cached && cached.selection === selection && cached.data.qrMode === qrMode && cached.data.business?.taxRate === Number(qr.business.tax_rate) && cached.data.business?.dineInEnabled === qr.services.dineIn.enabled && cached.data.business?.takeawayEnabled === qr.services.takeaway.enabled && Date.now() < cached.expiresAt) {
      res.status(200).json({
        success: true,
        data: cached.data
      });
      return;
    }

    const orderingStatus = business ? qrOrderingStatus(qrMode, business.operating_hours, business.timezone) : null;

    const menu = await menuService.getFullMenu(businessId, true);
    const formattedData = {
      qrMode,
      categories: menu.filter((category:any) => !qr.menuCategoryIds || qr.menuCategoryIds.includes(category.id)).map((category:any) => formatCategory(category, sectionId)),
      business: business
        ? {
            id: business.id,
            name: business.name,
            address: business.address,
            phone: business.phone,
            taxRate: Number(business.tax_rate),
            dineInEnabled: qr.services.dineIn.enabled,
            takeawayEnabled: qr.services.takeaway.enabled,
            operatingHours: business.operating_hours,
            orderingStatus
          }
        : null
    };

    let expiresAt = Date.now() + PUBLIC_MENU_TTL;
    for (const category of formattedData.categories) {
      for (const item of category.items) {
        if (item.unavailable_until) expiresAt = Math.min(expiresAt, item.unavailable_until.getTime());
      }
    }
    publicMenuCache.set(cacheKey, { expiresAt, selection, data: formattedData });

    res.status(200).json({
      success: true,
      data: formattedData
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/public/table/:qrToken
router.get('/table/:qrToken', async (req: Request, res: Response, next) => {
  try {
    const { qrToken } = req.params;

    const { business, table, token, services } = await tableService.resolveOrderingQr(qrToken);
    const tableNumberMatch = table?.table_name.match(/\d+/);
    const isSuspended = await checkIsBusinessSuspended(business);
    if (isSuspended) {
      const tableSuspended = {
        id: table?.id ?? token,
        table_name: table?.table_name ?? '',
        table_number: table ? (tableNumberMatch?.[0] ?? '1') : '',
        qr_token: token,
        is_main_qr: !table,
        is_suspended: true,
        suspension_message: SUSPENDED_QR_MESSAGE,
        business: {
          id: business.id,
          name: business.name,
          billingMode: business.billing_mode,
        currency: business.currency,
          tax_rate: Number(business.tax_rate),
          is_dine_in_enabled: false,
          is_takeaway_enabled: false,
          is_saas_active: false,
          is_suspended: true,
          operatingHours: business.operating_hours,
          orderingStatus: {
            isOpen: false,
            reason: 'SUSPENDED',
            message: SUSPENDED_QR_MESSAGE,
            bannerText: SUSPENDED_QR_MESSAGE,
            closedButtonText: 'Self-ordering restricted - Contact staff',
          },
        },
      };

      res.status(200).json({
        success: true,
        data: tableSuspended,
      });
      return;
    }

    const qrMode = readQrMode(business.settings);
    const orderingStatus = qrOrderingStatus(qrMode, business.operating_hours, business.timezone);

    const firstTicket = table && business.billing_mode === 'POSTPAID' ? await prisma.order.findFirst({
      where: { ...openTicket, source: 'QR', business_id: business.id, table_id: table.id },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      select: { order_type: true }
    }) : null;
    res.set('Cache-Control', 'no-store');
    const tableData = {
      onlineContact: onlineContact(business.settings),
      paymentMethods: qrPaymentMethods(business.settings),
      hasOpenTableOrder: Boolean(firstTicket),
      tableOrderType: firstTicket?.order_type ?? null,
      qrMode,
      id: table?.id ?? token,
      table_name: table?.table_name ?? '',
      table_number: table ? (tableNumberMatch?.[0] ?? '1') : '',
      qr_token: token,
      is_main_qr: !table,
      is_suspended: false,
      business: {
        id: business.id,
        name: business.name,
        billingMode: business.billing_mode,
        currency: business.currency,
        tax_rate: Number(business.tax_rate),
        is_dine_in_enabled: services.dineIn.enabled,
        is_takeaway_enabled: services.takeaway.enabled,
        is_saas_active: true,
        is_suspended: false,
        operatingHours: business.operating_hours,
        orderingStatus
      }
    };


    res.status(200).json({
      success: true,
      data: tableData
    });
  } catch (err) {
    next(err);
  }
});

import * as paymentService from '../services/payment.service';

// POST /api/public/orders
router.post(
  '/orders',
  async (req: Request, res: Response, next) => {
    try {
      const b = req.body;
      const qrToken = b.qr_token || b.qrToken;
      if (typeof qrToken !== 'string' || !qrToken) {
        res.status(400).json({ success: false, message: 'QR token is required' });
        return;
      }

      // Check business operating hours and mobile ordering schedule
      const qr = await tableService.resolveOrderingQr(qrToken);
      const bizForCheck = qr.business;
      const isSuspended = await checkIsBusinessSuspended(bizForCheck);
      if (isSuspended) {
        res.status(403).json({
          success: false,
          message: SUSPENDED_QR_MESSAGE,
          is_suspended: true,
        });
        return;
      }

      const status = qrOrderingStatus(readQrMode(bizForCheck.settings), bizForCheck.operating_hours, bizForCheck.timezone);
      if (!status.isOpen) {
        res.status(400).json({
          success: false,
          message: status.message || 'Mobile ordering is currently closed.',
          orderingStatus: status
        });
        return;
      }

      const postpaid = qr.business.billing_mode === 'POSTPAID';
      if ((b.billingMode ?? 'PREPAID') !== qr.business.billing_mode) {
        res.status(409).json({success:false,message:'The branch ordering mode changed. Refresh the menu to continue.'});
        return;
      }
      const phoneSchema = z.string().trim().max(24).regex(/^\+?[0-9 ()-]+$/,'Enter a valid phone number')
          .refine(v=>/^\d{7,15}$/.test(v.replace(/\D/g,'')),'Enter a valid phone number');
      const nameSchema = z.string().trim().min(1, 'Enter your name').max(100);
      const contact = postpaid ? z.object({
        customerName:nameSchema.optional(),
        customerPhone:phoneSchema,
        paymentOption:z.never().optional(),paymentMethod:z.never().optional(),payment_method:z.never().optional(),
        requestId:z.guid().optional(),
        orderType:z.enum(['DINE_IN','TAKEAWAY']).optional()
      }).parse(b) : undefined;
      const rawOrderType = (b.order_type || b.orderType || 'dine_in').toString().toUpperCase();
      const orderType = rawOrderType.includes('TAKEAWAY') ? OrderType.TAKEAWAY : OrderType.DINE_IN;

      if ([b.paymentMethod, b.payment_method, b.paymentOption].some(value =>
        ['CARD','MULTI_PAY'].includes(String(value).toUpperCase())) || b.split !== undefined) {
        throw new ValidationError('Choose Pay at Counter or Pay Online (UPI) for a prepaid QR order.');
      }
      const isOnlinePayment = b.paymentOption === 'online_upi' || (b.payment_method || b.paymentMethod) === 'UPI';
      if (!postpaid) assertQrPaymentEnabled(qr.business.settings, isOnlinePayment ? 'online_upi' : 'pay_at_counter');
      const required = onlineContact(qr.business.settings);
      const collect = !postpaid && isOnlinePayment;
      const customerName = collect && required.name ? nameSchema.parse(b.customerName ?? '') : contact?.customerName;
      const customerPhone = collect && required.phone ? phoneSchema.parse(b.customerPhone ?? '') : contact?.customerPhone;
      const paymentMethod = isOnlinePayment ? PaymentMethod.UPI : PaymentMethod.CASH;

      const rawItems = Array.isArray(b.items) ? b.items : [];
      if (rawItems.length === 0) {
        res.status(400).json({ success: false, message: 'Cart items cannot be empty' });
        return;
      }

      const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      const items = [];
      for (const item of rawItems) {
        const menuItemId = item.menu_item_id || item.menuItemId;
        if (!menuItemId || typeof menuItemId !== 'string' || !UUID_REGEX.test(menuItemId)) {
          res.status(400).json({ success: false, message: 'Invalid or missing menu item ID in order payload' });
          return;
        }
        const qty = Math.max(1, Math.min(100, Math.floor(Number(item.quantity) || 1)));
        const rawModifiers = Array.isArray(item.modifiers || item.customizations) ? (item.modifiers || item.customizations) : [];
        const modifiers = rawModifiers.map((m: any) => ({
          group_id: (m.group_id || m.groupId || m.modifierGroupId || '00000000-0000-0000-0000-000000000000').toString(),
          group_name: (m.group_name || m.groupName || m.modifierGroupName || '').toString().slice(0, 100),
          option_id: (m.option_id || m.optionId || m.id || '').toString(),
          option_name: (m.option_name || m.optionName || m.name || '').toString().slice(0, 100),
          price: Math.max(0, Number(m.price || m.additionalPrice || 0))
        }));

        items.push({
          menu_item_id: menuItemId,
          quantity: qty,
          modifiers,
          special_instructions: typeof (item.special_instructions || item.specialInstructions) === 'string' ? (item.special_instructions || item.specialInstructions).slice(0, 300) : undefined
        });
      }

      const order = await orderService.createQROrder({
        qr_token: qr.token,
        order_type: postpaid ? contact?.orderType : orderType,
        billing_mode: qr.business.billing_mode,
        requestId: contact?.requestId,
        customer_name: customerName,
        customer_phone: customerPhone,
        payment_method: postpaid ? undefined : paymentMethod,
        special_instructions: typeof (b.special_instructions || b.specialInstructions) === 'string' ? (b.special_instructions || b.specialInstructions).slice(0, 500) : undefined,
        items
      }, qr);

      let paymentUrl: string | undefined = undefined;
      let paymentTransactionId: string | undefined = undefined;

      if (isOnlinePayment) {
        // A failed UPI initiation must never look like a confirmed counter order.
        const paymentData = await paymentService.initiatePhonePePayment(order.id, req.headers.origin);
        paymentUrl = paymentData.redirectUrl;
        paymentTransactionId = paymentData.merchantTransactionId;
      }

      res.status(201).json({
        success: true,
        message: postpaid ? 'Order placed successfully.' : 'Order placed successfully. Complete payment to confirm your order.',
        order,
        paymentUrl,
        paymentTransactionId,
        data: {
          order,
          paymentUrl,
          paymentTransactionId
        }
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/public/orders/:id/status
router.get('/orders/:id/status', async (req: Request, res: Response, next) => {
  try {
    const order = await orderService.getPublicOrderStatus(req.params.id);
    res.status(200).json({
      success: true,
      data: order
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/public/orders/:id/switch-to-counter (If online payment fails, switch to Pay at Counter)
router.post('/orders/:id/switch-to-counter', async (req: Request, res: Response, next) => {
  try {
    const order = await orderService.switchToCounterPayment(req.params.id);
    res.status(200).json({
      success: true,
      message: 'Order updated to Pay at Counter',
      data: order
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/public/orders/:id/cancel (Cancel uncompleted online payment session if customer navigates back)
router.post('/orders/:id/cancel', async (req: Request, res: Response, next) => {
  try {
    const order = await orderService.cancelPublicUnpaidOrder(req.params.id);
    res.status(200).json({
      success: true,
      message: 'Order cancelled successfully',
      data: order
    });
  } catch (err) {
    next(err);
  }
});

export default router;
