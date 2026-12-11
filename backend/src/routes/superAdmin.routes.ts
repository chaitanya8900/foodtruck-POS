import { lockBranchQuota } from '../services/branchQuota';
import { billPrefixSchema, defaultBillPrefix, saveBillPrefix } from '../services/billNumber';
import { recordedOrders } from '../services/recordedOrders';
import { openTicket } from '../services/postpaidTable';
import { ConflictError } from '../middleware/errorHandler';
import { qrModeSchema, qrModeKey, saveQrMode, notifyQrModeChanged } from '../services/qrMode.service';
import { Router, Response } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { Role, Prisma } from '@prisma/client';
import prisma from '../prisma';
import { authenticate, authorize, clearUserCache } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { NotFoundError, ValidationError, ForbiddenError } from '../middleware/errorHandler';
import { AuthRequest } from '../types';
import * as reportService from '../services/report.service';

const router = Router();

// Only Super Admin can access these routes
router.use(authenticate);
router.use(authorize([Role.SUPER_ADMIN]));

// Helper to resolve Super Admin tenant scope
async function getRootBusinessId(userId: string) {
  const business = await prisma.business.findFirstOrThrow({
    where: { users: { some: { id: userId } } },
    select: { id: true, parent_business_id: true }
  });
  return business.parent_business_id || business.id;
}

async function getSuperAdminScope(userId: string) {
  const rootBusinessId = await getRootBusinessId(userId);
  const branches = await prisma.business.findMany({
    where: {
      OR: [
        { id: rootBusinessId },
        { parent_business_id: rootBusinessId },
      ],
    },
    select: { id: true, is_active: true },
  });
  const branchIds = branches.map((b) => b.id);
  return { rootBusinessId, branches, branchIds };
}

async function requireBranchAdmin(id: string, branchIds: string[]) {
  const admin = await prisma.user.findFirst({
    where: { id, role: Role.ADMIN, business_id: { in: branchIds } },
    select: { id: true }
  });
  if (!admin) throw new NotFoundError('Admin user not found in your organization');
}

const emptyToUndefined = (val: unknown) =>
  typeof val === 'string' && val.trim() === '' ? undefined : val;

const branchCreateSchema = z.object({
  name: z.string().min(2, 'Branch name is required'),
  address: z.preprocess(emptyToUndefined, z.string().optional()),
  phone: z.preprocess(emptyToUndefined, z.string().optional()),
  gstin: z.preprocess(emptyToUndefined, z.string().optional()),
  fssaiNumber: z.preprocess(emptyToUndefined, z.string().optional()),
  taxRate: z.coerce.number().min(0).default(5),
  tokenPrefix: z.preprocess(emptyToUndefined, z.string().max(10).optional().default('')),
  tokenResetTime: z.preprocess(emptyToUndefined, z.string().optional().default('04:00')),
  timezone: z.preprocess(emptyToUndefined, z.string().optional().default('Asia/Kolkata')),
  currency: z.preprocess(emptyToUndefined, z.string().optional().default('INR')),
  receiptHeader: z.preprocess(emptyToUndefined, z.string().optional()),
  receiptFooter: z.preprocess(emptyToUndefined, z.string().optional()),
  isDineInEnabled: z.boolean().optional().default(true),
  billingMode: z.enum(['PREPAID','POSTPAID']).optional(),
  isTakeawayEnabled: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
  // Assign existing admin
  assignedAdminId: z.preprocess(emptyToUndefined, z.guid().optional()),
  // Optional admin creation alongside branch
  adminName: z.preprocess(emptyToUndefined, z.string().optional()),
  adminEmail: z.preprocess(emptyToUndefined, z.string().email('Valid email is required').optional()),
  adminPassword: z.preprocess(emptyToUndefined, z.string().min(6, 'Password must be at least 6 characters').optional()),
  // Optional clone menu from another branch
  cloneMenuFromBranchId: z.preprocess(emptyToUndefined, z.guid().optional()),
});

const branchUpdateSchema = z.object({
  qrMode: qrModeSchema.optional(),
  name: z.string().min(2).optional(),
  address: z.preprocess(emptyToUndefined, z.string().optional()),
  phone: z.preprocess(emptyToUndefined, z.string().optional()),
  gstin: z.preprocess(emptyToUndefined, z.string().optional()),
  fssaiNumber: z.preprocess(emptyToUndefined, z.string().optional()),
  taxRate: z.coerce.number().min(0).optional(),
  billPrefix: billPrefixSchema.optional(),
  tokenPrefix: z.preprocess(emptyToUndefined, z.string().max(10).optional()),
  tokenResetTime: z.preprocess(emptyToUndefined, z.string().optional()),
  timezone: z.preprocess(emptyToUndefined, z.string().optional()),
  currency: z.preprocess(emptyToUndefined, z.string().optional()),
  receiptHeader: z.preprocess(emptyToUndefined, z.string().optional()),
  receiptFooter: z.preprocess(emptyToUndefined, z.string().optional()),
  isDineInEnabled: z.boolean().optional(),
  billingMode: z.enum(['PREPAID','POSTPAID']).optional(),
  isTakeawayEnabled: z.boolean().optional(),
  isActive: z.boolean().optional(),
  assignedAdminId: z.preprocess(emptyToUndefined, z.guid().optional()),
  newAdmin: z
    .object({
      name: z.string().min(2, 'Name is required'),
      email: z.string().email('Valid email is required'),
      password: z.string().min(6, 'Password must be at least 6 characters'),
    })
    .optional(),
});

const createAdminSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  email: z.string().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  branchId: z.guid('Valid branch ID is required'),
});

const assignAdminSchema = z.object({
  branchId: z.guid('Valid branch ID is required'),
});

// ============================================================
// 1. Executive Overview / Dashboard
// ============================================================
router.get('/overview', async (req: AuthRequest, res: Response, next) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const { branches, branchIds } = await getSuperAdminScope(req.user!.userId);
    const totalBranches = branches.length;
    const activeBranches = branches.filter((b) => b.is_active).length;

    const [totalAdmins, todayOrders, sevenDaysOrders, comparison] = await Promise.all([
      prisma.user.count({ where: { role: Role.ADMIN, business_id: { in: branchIds }, is_active: true } }),
      prisma.order.findMany({
        where: {
          business_id: { in: branchIds },
          created_at: { gte: today, lt: tomorrow },
          payment_status: 'PAID',
          order_status: { not: 'CANCELLED' },
        },
        select: { total_amount: true },
      }),
      prisma.order.findMany({
        where: {
          business_id: { in: branchIds },
          created_at: { gte: sevenDaysAgo },
          payment_status: 'PAID',
          order_status: { not: 'CANCELLED' },
        },
        select: { created_at: true, total_amount: true },
      }),
      reportService.getBranchComparison({}, branchIds),
    ]);

    const todayGrossRevenue = todayOrders.reduce((sum, o) => sum + Number(o.total_amount), 0);
    const todayCash = comparison.branches.reduce((sum, branch) => sum + branch.todayCashRevenue, 0);
    const todayUpi = comparison.branches.reduce((sum, branch) => sum + branch.todayUpiRevenue, 0);
    const todayCard = comparison.branches.reduce((sum, branch) => sum + branch.todayCardRevenue, 0);

    const formatLocalDate = (d: Date): string => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    // Group last 7 consecutive days ending with today by local date
    const salesTrendMap: Record<string, { date: string; revenue: number; orders: number }> = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = formatLocalDate(d);
      salesTrendMap[key] = { date: key, revenue: 0, orders: 0 };
    }

    for (const o of sevenDaysOrders) {
      const key = formatLocalDate(new Date(o.created_at));
      if (salesTrendMap[key]) {
        salesTrendMap[key].revenue += Number(o.total_amount);
        salesTrendMap[key].orders += 1;
      }
    }

    const salesTrend = Object.values(salesTrendMap).map((item) => ({
      ...item,
      revenue: Math.round(item.revenue * 100) / 100,
    }));

    res.status(200).json({
      success: true,
      data: {
        totalBranches,
        activeBranches,
        totalAdmins,
        todaySales: {
          grossRevenue: Math.round(todayGrossRevenue * 100) / 100,
          ordersCount: todayOrders.length,
          cashRevenue: Math.round(todayCash * 100) / 100,
          cardRevenue: Math.round(todayCard * 100) / 100,
          upiRevenue: Math.round(todayUpi * 100) / 100,
          averageOrderValue:
            todayOrders.length > 0 ? Math.round((todayGrossRevenue / todayOrders.length) * 100) / 100 : 0,
        },
        salesTrend,
        branchComparison: comparison.branches,
        totalCompanyRevenue: comparison.totalCompanyRevenue,
        totalCompanyOrders: comparison.totalCompanyOrders,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// 2. Branches Management (CRUD) & Subscription
// ============================================================

// GET /api/super-admin/subscription (Fetch business subscription & branch allowance)
router.get('/subscription', async (req: AuthRequest, res: Response, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: { business_id: true },
    });
    const userBiz = await prisma.business.findUnique({
      where: { id: user?.business_id || req.user!.businessId },
    });
    const rootBusinessId = userBiz?.parent_business_id || userBiz?.id || req.user!.businessId;
    const rootBusiness = await prisma.business.findUnique({
      where: { id: rootBusinessId },
      include: {
        _count: {
          select: { branches: true },
        },
      },
    });

    if (!rootBusiness) throw new NotFoundError('Business not found');

    const currentBranches = 1 + (rootBusiness._count.branches || 0);
    const maxBranches = rootBusiness.max_branches || 1;
    const isBranchLimitReached = currentBranches >= maxBranches;

    const now = new Date();
    const expiryDate = rootBusiness.subscription_end;
    let daysRemaining = 0;
    let subscriptionStatus = rootBusiness.subscription_status || 'ACTIVE';

    if (expiryDate) {
      const diffMs = new Date(expiryDate).getTime() - now.getTime();
      daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
      if (diffMs <= 0) {
        subscriptionStatus = 'EXPIRED';
      } else if (daysRemaining <= 7 && subscriptionStatus === 'ACTIVE') {
        subscriptionStatus = 'PENDING_RENEWAL';
      }
    }

    res.status(200).json({
      success: true,
      data: {
        businessId: rootBusiness.id,
        businessName: rootBusiness.name,
        maxBranches,
        currentBranches,
        remainingBranches: Math.max(0, maxBranches - currentBranches),
        isBranchLimitReached,
        plan: rootBusiness.subscription_plan,
        status: subscriptionStatus,
        startDate: rootBusiness.subscription_start,
        endDate: rootBusiness.subscription_end,
        daysRemaining,
        billingCycle: rootBusiness.billing_cycle,
        isSaasActive: rootBusiness.is_saas_active,
        providerContactEmail: rootBusiness.provider_contact_email || 'support@posplatform.com',
        providerContactPhone: rootBusiness.provider_contact_phone || '+91 9876543210',
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/branches', async (req: AuthRequest, res: Response, next) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const rootBusinessId = await getRootBusinessId(req.user!.userId);
    const scope = { OR: [{ id: rootBusinessId }, { parent_business_id: rootBusinessId }] };
    const branchQuery = prisma.business.findMany({
      where: scope,
      orderBy: { created_at: 'asc' },
      include: {
        settings: { where: { setting_key: { in: [qrModeKey, 'bill_prefix'] } }, select: { setting_key: true, setting_value: true } },
        users: {
          select: { id: true, name: true, email: true, role: true, is_active: true },
        },
        _count: {
          select: {
            categories: true,
            items: true,
            tables: true,
            orders: { where: recordedOrders },
          },
        },
      },
    });

    const salesQuery = prisma.order.groupBy({
      by: ['business_id'],
      where: {
        business: scope,
        created_at: { gte: today },
        payment_status: 'PAID',
        order_status: { not: 'CANCELLED' }
      },
      _sum: { total_amount: true },
      _count: { _all: true }
    });
    const [branches, sales] = await Promise.all([branchQuery, salesQuery]);
    const revenueByBranch = new Map(sales.map(row => [row.business_id, {
      todayRevenue: Number(row._sum.total_amount ?? 0), todayOrders: row._count._all
    }]));
    const maxAllowed = branches.find(branch => branch.id === rootBusinessId)?.max_branches ?? 1;

    const formattedBranches = branches.map((b) => {
      const branchAdmins = b.users.filter((u) => u.role === 'ADMIN');
      const stats = revenueByBranch.get(b.id) || { todayRevenue: 0, todayOrders: 0 };

      return {
        qrMode: qrModeSchema.catch('open').parse(b.settings.find(s => s.setting_key === qrModeKey)?.setting_value),
        id: b.id,
        name: b.name,
        address: b.address || '',
        phone: b.phone || '',
        gstin: b.gstin || '',
        fssaiNumber: b.fssai_number || '',
        taxRate: Number(b.tax_rate),
        tokenPrefix: b.token_prefix,
        billPrefix: b.settings.find(s => s.setting_key === 'bill_prefix')?.setting_value ?? defaultBillPrefix,
        tokenResetTime: b.token_reset_time,
        timezone: b.timezone,
        currency: b.currency,
        receiptHeader: b.receipt_header || '',
        receiptFooter: b.receipt_footer || '',
        dineInEnabled: b.is_dine_in_enabled,
        billingMode: b.billing_mode,
        takeawayEnabled: b.is_takeaway_enabled,
        isActive: b.is_active,
        createdAt: b.created_at,
        admins: branchAdmins,
        primaryAdmin: branchAdmins[0] || null,
        assignedAdmin: branchAdmins[0] || null,
        staffCount: b.users.length,
        categoriesCount: b._count.categories,
        itemsCount: b._count.items,
        totalOrdersCount: b._count.orders,
        todayRevenue: Math.round(stats.todayRevenue * 100) / 100,
        todayOrders: stats.todayOrders,
        maxBranches: maxAllowed,
        isParent: b.id === rootBusinessId,
      };
    });

    res.status(200).json({
      success: true,
      data: formattedBranches,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/super-admin/branches (Create New Branch with branch limit check)
router.post('/branches', validate({ body: branchCreateSchema }), async (req: AuthRequest, res: Response, next) => {
  try {
    const b = req.body;

    // 1. Resolve root business & check branch limit
    const { rootBusinessId, branchIds } = await getSuperAdminScope(req.user!.userId);
    if (b.cloneMenuFromBranchId && !branchIds.includes(b.cloneMenuFromBranchId)) {
      throw new ForbiddenError('Source menu must belong to your organization.');
    }
    if (b.assignedAdminId) await requireBranchAdmin(b.assignedAdminId, branchIds);
    const newBranch = await prisma.$transaction(async tx => {
      const { root: rootBusiness, currentBranches } = await lockBranchQuota(tx, rootBusinessId);
      const maxBranches = rootBusiness.max_branches;
      if (currentBranches >= maxBranches) {
        throw new ForbiddenError(
          `Maximum branch limit reached (${currentBranches}/${maxBranches} allowed). Please contact software provider to upgrade your plan.`
        );
      }

      // 2. Create Business Branch linked to root business
      return tx.business.create({
        data: {
          name: b.name.trim(),
          address: b.address?.trim() || null,
          phone: b.phone?.trim() || null,
          gstin: b.gstin?.trim() || null,
          fssai_number: b.fssaiNumber?.trim() || null,
          tax_rate: new Prisma.Decimal(b.taxRate ?? 5.0),
          token_prefix: b.tokenPrefix?.trim() || '',
          token_reset_time: b.tokenResetTime || '04:00',
          timezone: b.timezone || 'Asia/Kolkata',
          currency: b.currency || 'INR',
          receipt_header: b.receiptHeader?.trim() || null,
          receipt_footer: b.receiptFooter?.trim() || null,
          is_dine_in_enabled: b.isDineInEnabled !== undefined ? b.isDineInEnabled : true,
          billing_mode: b.billingMode ?? 'PREPAID',
          is_takeaway_enabled: b.isTakeawayEnabled !== undefined ? b.isTakeawayEnabled : true,
          is_active: b.isActive !== undefined ? b.isActive : true,
          parent_business_id: rootBusinessId,
          is_saas_active: rootBusiness.is_saas_active,
        },
      });
    });

    // 3. If Admin details provided, create new branch admin or assign existing admin
    let createdAdmin = null;
    if (b.adminEmail) {
      if (!b.adminPassword) {
        throw new ValidationError('Password (at least 6 characters) is required when creating an admin account.');
      }
      const existingUser = await prisma.user.findUnique({ where: { email: b.adminEmail.trim().toLowerCase() } });
      if (existingUser) {
        throw new ValidationError(`User with email ${b.adminEmail} already exists`);
      }

      const passwordHash = await bcrypt.hash(b.adminPassword, 10);
      createdAdmin = await prisma.user.create({
        data: {
          business_id: newBranch.id,
          name: (b.adminName || `${b.name} Admin`).trim(),
          email: b.adminEmail.trim().toLowerCase(),
          password_hash: passwordHash,
          role: Role.ADMIN,
          is_active: true,
        },
        select: { id: true, name: true, email: true, role: true },
      });
    } else if (b.assignedAdminId) {
      createdAdmin = await prisma.user.update({
        where: { id: b.assignedAdminId, role: Role.ADMIN, business_id: { in: branchIds } },
        data: { business_id: newBranch.id },
        select: { id: true, name: true, email: true, role: true },
      });
      clearUserCache();
    }

    // 3. If cloneMenuFromBranchId provided, clone categories & items
    if (b.cloneMenuFromBranchId) {
      const sourceCategories = await prisma.menuCategory.findMany({
        where: { business_id: b.cloneMenuFromBranchId },
        include: { items: true },
      });

      for (const cat of sourceCategories) {
        const createdCat = await prisma.menuCategory.create({
          data: {
            business_id: newBranch.id,
            name: cat.name,
            description: cat.description,
            display_order: cat.display_order,
            is_active: cat.is_active,
          },
        });

        for (const itm of cat.items) {
          await prisma.menuItem.create({
            data: {
              business_id: newBranch.id,
              category_id: createdCat.id,
              name: itm.name,
              description: itm.description,
              price: itm.price,
              image_url: itm.image_url,
              is_available: itm.is_available || itm.unavailable_until !== null, // Temporary shortages belong to the source branch.
              preparation_time: itm.preparation_time,
              tax_rate: itm.tax_rate,
              display_order: itm.display_order,
            },
          });
        }
      }
    }

    res.status(201).json({
      success: true,
      message: `Branch "${newBranch.name}" created successfully`,
      data: {
        ...newBranch,
        admin: createdAdmin,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/super-admin/branches/:id
router.get('/branches/:id', async (req: AuthRequest, res: Response, next) => {
  try {
    const { branchIds } = await getSuperAdminScope(req.user!.userId);
    if (!branchIds.includes(req.params.id)) {
      throw new ForbiddenError('Access forbidden: Branch does not belong to your business organization.');
    }

    const branch = await prisma.business.findUnique({
      where: { id: req.params.id },
      include: {
        users: {
          select: { id: true, name: true, email: true, role: true, is_active: true, created_at: true },
        },
        _count: {
          select: { categories: true, items: true, tables: true, orders: { where: recordedOrders } },
        },
      },
    });

    if (!branch) throw new NotFoundError('Branch not found');

    res.status(200).json({
      success: true,
      data: branch,
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/super-admin/branches/:id (Update Branch)
router.put('/branches/:id', validate({ body: branchUpdateSchema }), async (req: AuthRequest, res: Response, next) => {
  try {
    const { branchIds } = await getSuperAdminScope(req.user!.userId);
    if (!branchIds.includes(req.params.id)) {
      throw new ForbiddenError('Access forbidden: Branch does not belong to your business organization.');
    }

    const b = req.body;
    const dataToUpdate: Prisma.BusinessUpdateInput = {};

    if (b.name !== undefined) dataToUpdate.name = b.name.trim();
    if (b.address !== undefined) dataToUpdate.address = b.address?.trim() || null;
    if (b.phone !== undefined) dataToUpdate.phone = b.phone?.trim() || null;
    if (b.gstin !== undefined) dataToUpdate.gstin = b.gstin?.trim() || null;
    if (b.fssaiNumber !== undefined) dataToUpdate.fssai_number = b.fssaiNumber?.trim() || null;
    if (b.taxRate !== undefined) dataToUpdate.tax_rate = new Prisma.Decimal(b.taxRate);
    if (b.tokenPrefix !== undefined) dataToUpdate.token_prefix = b.tokenPrefix?.trim() || '';
    if (b.tokenResetTime !== undefined) dataToUpdate.token_reset_time = b.tokenResetTime;
    if (b.timezone !== undefined) dataToUpdate.timezone = b.timezone;
    if (b.currency !== undefined) dataToUpdate.currency = b.currency;
    if (b.receiptHeader !== undefined) dataToUpdate.receipt_header = b.receiptHeader?.trim() || null;
    if (b.receiptFooter !== undefined) dataToUpdate.receipt_footer = b.receiptFooter?.trim() || null;
    if (b.isDineInEnabled !== undefined) dataToUpdate.is_dine_in_enabled = b.isDineInEnabled;
    if (b.billingMode !== undefined) dataToUpdate.billing_mode = b.billingMode;
    if (b.isTakeawayEnabled !== undefined) dataToUpdate.is_takeaway_enabled = b.isTakeawayEnabled;
    if (b.isActive !== undefined) dataToUpdate.is_active = b.isActive;

    if (b.assignedAdminId) await requireBranchAdmin(b.assignedAdminId, branchIds);
    const updated = await prisma.$transaction(async tx => {
      const branch = await tx.business.update({ where: { id: req.params.id }, data: dataToUpdate });
      if (b.billingMode === 'PREPAID' && await tx.order.findFirst({where:{business_id:branch.id,...openTicket},select:{id:true}})) {
        throw new ConflictError('Settle the open postpaid orders before switching this branch to prepaid.');
      }
      if (b.billPrefix !== undefined) {
        if (branch.billing_mode !== 'POSTPAID') throw new ConflictError('Bill numbering is available in postpaid mode.');
        await saveBillPrefix(tx, branch.id, b.billPrefix);
      }
      if (b.qrMode) await saveQrMode(branch.id, b.qrMode, tx);
      return branch;
    });
    if (b.isActive !== undefined) clearUserCache();
    if (b.billingMode || b.qrMode || b.isDineInEnabled !== undefined || b.isTakeawayEnabled !== undefined) notifyQrModeChanged();

    // Handle Admin Assignment or Creation
    if (b.assignedAdminId) {
      await prisma.user.update({
        where: { id: b.assignedAdminId, role: Role.ADMIN, business_id: { in: branchIds } },
        data: { business_id: updated.id }
      });
      clearUserCache();
    } else if (b.newAdmin && b.newAdmin.email && b.newAdmin.password) {
      const existingUser = await prisma.user.findUnique({
        where: { email: b.newAdmin.email.trim().toLowerCase() },
      });
      if (existingUser) {
        throw new ValidationError(`User with email "${b.newAdmin.email}" already exists`);
      }
      const passwordHash = await bcrypt.hash(b.newAdmin.password, 10);
      await prisma.user.create({
        data: {
          business_id: updated.id,
          name: b.newAdmin.name.trim(),
          email: b.newAdmin.email.trim().toLowerCase(),
          password_hash: passwordHash,
          role: Role.ADMIN,
          is_active: true,
        },
      });
    }

    const completeBranch = await prisma.business.findUnique({
      where: { id: updated.id },
      include: {
        users: {
          select: { id: true, name: true, email: true, role: true, is_active: true },
        },
      },
    });

    res.status(200).json({
      success: true,
      message: `Branch "${updated.name}" updated successfully`,
      data: completeBranch || updated,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/super-admin/branches/:id/toggle-status
router.patch('/branches/:id/toggle-status', async (req: AuthRequest, res: Response, next) => {
  try {
    const { branchIds } = await getSuperAdminScope(req.user!.userId);
    if (!branchIds.includes(req.params.id)) {
      throw new ForbiddenError('Access forbidden: Branch does not belong to your business organization.');
    }

    const branch = await prisma.business.findUnique({ where: { id: req.params.id } });
    if (!branch) throw new NotFoundError('Branch not found');

    const updated = await prisma.business.update({
      where: { id: req.params.id },
      data: { is_active: !branch.is_active },
    });
    clearUserCache();

    res.status(200).json({
      success: true,
      message: `Branch "${updated.name}" is now ${updated.is_active ? 'Active' : 'Inactive'}`,
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/super-admin/branches/:id (Delete child branch)
router.delete('/branches/:id', async (req: AuthRequest, res: Response, next) => {
  try {
    const { rootBusinessId, branchIds } = await getSuperAdminScope(req.user!.userId);
    if (!branchIds.includes(req.params.id)) {
      throw new ForbiddenError('Access forbidden: Branch does not belong to your business organization.');
    }

    if (req.params.id === rootBusinessId) {
      throw new ValidationError('The primary headquarters branch cannot be deleted. Only secondary branches can be removed.');
    }

    const branch = await prisma.business.findUnique({ where: { id: req.params.id } });
    if (!branch) throw new NotFoundError('Branch not found');

    await prisma.business.delete({ where: { id: req.params.id } });

    res.status(200).json({
      success: true,
      message: `Branch "${branch.name}" was permanently deleted`,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// 3. Admin User Management & Branch Assignment
// ============================================================
router.get('/admins', async (req: AuthRequest, res: Response, next) => {
  try {
    const { branchIds } = await getSuperAdminScope(req.user!.userId);
    const admins = await prisma.user.findMany({
      where: { role: Role.ADMIN, business_id: { in: branchIds } },
      orderBy: { created_at: 'desc' },
      include: {
        business: {
          select: { id: true, name: true, address: true, is_active: true },
        },
      },
    });

    const formatted = admins.map((a) => ({
      id: a.id,
      name: a.name,
      email: a.email,
      role: a.role,
      isActive: a.is_active,
      createdAt: a.created_at,
      branchId: a.business_id,
      branchName: a.business?.name || 'Unassigned',
      branchAddress: a.business?.address || '',
      isBranchActive: a.business?.is_active ?? true,
      business: a.business,
    }));

    res.status(200).json({
      success: true,
      data: formatted,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/super-admin/admins (Create new Admin user for a branch)
router.post('/admins', validate({ body: createAdminSchema }), async (req: AuthRequest, res: Response, next) => {
  try {
    const { name, email, password, branchId } = req.body;
    const { branchIds } = await getSuperAdminScope(req.user!.userId);
    if (!branchIds.includes(branchId)) {
      throw new ForbiddenError('Access forbidden: Target branch does not belong to your business organization.');
    }

    const branch = await prisma.business.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundError('Branch not found');

    const existing = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (existing) throw new ValidationError('User with this email already exists');

    const passwordHash = await bcrypt.hash(password, 10);
    const newAdmin = await prisma.user.create({
      data: {
        business_id: branchId,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password_hash: passwordHash,
        role: Role.ADMIN,
        is_active: true,
      },
      include: {
        business: { select: { id: true, name: true } },
      },
    });

    res.status(201).json({
      success: true,
      message: `Admin "${newAdmin.name}" created and assigned to ${newAdmin.business.name}`,
      data: {
        id: newAdmin.id,
        name: newAdmin.name,
        email: newAdmin.email,
        branchId: newAdmin.business_id,
        branchName: newAdmin.business.name,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/super-admin/admins/:id/assign (Reassign admin to another branch)
router.put('/admins/:id/assign', validate({ body: assignAdminSchema }), async (req: AuthRequest, res: Response, next) => {
  try {
    const { branchId } = req.body;
    const { branchIds } = await getSuperAdminScope(req.user!.userId);
    if (!branchIds.includes(branchId)) {
      throw new ForbiddenError('Access forbidden: Target branch does not belong to your business organization.');
    }

    const branch = await prisma.business.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundError('Target branch not found');

    const updated = await prisma.user.update({
      where: { id: req.params.id, role: Role.ADMIN, business_id: { in: branchIds } },
      data: { business_id: branchId },
      include: {
        business: { select: { id: true, name: true } },
      },
    });

    clearUserCache();
    res.status(200).json({
      success: true,
      message: `Admin "${updated.name}" reassigned to "${updated.business.name}"`,
      data: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        branchId: updated.business_id,
        branchName: updated.business.name,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
