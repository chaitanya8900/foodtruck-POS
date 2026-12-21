import { newPassword } from '../utils/passwordPolicy';
import { lockBranchQuota } from '../services/branchQuota';
import { recordedOrders } from '../services/recordedOrders';
import { Router, Response } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { Role, Prisma } from '@prisma/client';
import prisma from '../prisma';
import { authenticate, authorize, clearUserCache } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { ConflictError, NotFoundError, ValidationError, ForbiddenError } from '../middleware/errorHandler';
import { AuthRequest } from '../types';
import { invalidatePublicCache } from './public.routes';
import { notifyQrModeChanged } from '../services/qrMode.service';

const router = Router();

// Only SaaS Owner can access these endpoints
router.use(authenticate);
router.use(authorize([Role.SAAS_OWNER]));

// Helper to calculate days remaining
function calculateDaysRemaining(endDate: Date | null | undefined): { daysRemaining: number; isExpired: boolean; isExpiringSoon: boolean } {
  if (!endDate) {
    return { daysRemaining: 0, isExpired: false, isExpiringSoon: false };
  }
  const now = new Date();
  const diffMs = new Date(endDate).getTime() - now.getTime();
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  const isExpired = diffMs <= 0;
  const isExpiringSoon = !isExpired && daysRemaining <= 7;
  return { daysRemaining: Math.max(0, daysRemaining), isExpired, isExpiringSoon };
}

// Schemas
const updateBranchLimitSchema = z.object({
  maxBranches: z.coerce.number().int().min(1, 'Max branches must be at least 1'),
});

const updateSubscriptionSchema = z.object({
  planName: z.string().min(2, 'Plan name is required'),
  durationMonths: z.coerce.number().min(1).default(1),
  billingCycle: z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY', 'CUSTOM']).default('MONTHLY'),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  status: z.enum(['ACTIVE', 'EXPIRED', 'PENDING_RENEWAL']).optional(),
  providerContactEmail: z.string().email().optional(),
  providerContactPhone: z.string().optional(),
});

const renewSubscriptionSchema = z.object({
  durationMonths: z.coerce.number().min(1, 'Duration must be at least 1 month'),
  amount: z.coerce.number().min(0, 'Amount must be non-negative'),
  paymentMethod: z.enum(['UPI', 'CASH', 'BANK_TRANSFER', 'CHEQUE', 'GATEWAY']).default('UPI'),
  referenceNote: z.string().optional(),
  invoiceNumber: z.string().optional(),
});

const createBusinessSchema = z.object({
  name: z.string().min(2, 'Business name is required'),
  address: z.string().optional(),
  phone: z.string().optional(),
  gstin: z.string().optional(),
  fssaiNumber: z.string().optional(),
  maxBranches: z.coerce.number().int().min(1).default(1),
  subscriptionPlan: z.string().default('Growth Plan'),
  durationMonths: z.coerce.number().min(1).default(1),
  adminName: z.string().min(2, 'Admin name is required'),
  adminEmail: z.string().email('Valid email is required'),
  adminPassword: newPassword,
  initialPaymentAmount: z.coerce.number().optional(),
  paymentMethod: z.enum(['UPI', 'CASH', 'BANK_TRANSFER', 'CHEQUE', 'GATEWAY']).optional().default('UPI'),
});

const recordPaymentSchema = z.object({
  businessId: z.guid('Valid business ID is required'),
  amount: z.coerce.number().min(0.01, 'Amount must be greater than 0'),
  paymentMethod: z.enum(['UPI', 'CASH', 'BANK_TRANSFER', 'CHEQUE', 'GATEWAY']).default('UPI'),
  paymentStatus: z.enum(['PAID', 'PENDING', 'FAILED']).default('PAID'),
  referenceNote: z.string().optional(),
  invoiceNumber: z.string().optional(),
  periodStart: z.string(),
  periodEnd: z.string(),
});

// ============================================================
// 1. Executive SaaS Overview / Dashboard
// ============================================================
router.get('/overview', async (req: AuthRequest, res: Response, next) => {
  try {
    const now = new Date();
    const sevenDaysFromNow = new Date();
    sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);

    const [
      rootBusinesses,
      totalBranchesCount,
      activeBusinessesCount,
      totalPaymentsAgg,
      recentPayments,
    ] = await Promise.all([
      prisma.business.findMany({
        where: { parent_business_id: null },
        include: {
          branches: { select: { id: true } },
          users: { where: { role: Role.SUPER_ADMIN }, select: { name: true, email: true } },
        },
      }),
      prisma.business.count(),
      prisma.business.count({ where: { parent_business_id: null, is_saas_active: true } }),
      prisma.subscriptionPayment.aggregate({
        where: { payment_status: 'PAID' },
        _sum: { amount: true },
        _count: true,
      }),
      prisma.subscriptionPayment.findMany({
        take: 5,
        orderBy: { payment_date: 'desc' },
        include: { business: { select: { id: true, name: true } } },
      }),
    ]);

    let activeSubscriptions = 0;
    let expiredSubscriptions = 0;
    let expiringSoonSubscriptions = 0;
    const expiringBusinesses: any[] = [];

    for (const b of rootBusinesses) {
      const calc = calculateDaysRemaining(b.subscription_end);
      if (calc.isExpired || b.subscription_status === 'EXPIRED') {
        expiredSubscriptions++;
        expiringBusinesses.push({
          id: b.id,
          name: b.name,
          plan: b.subscription_plan,
          status: 'EXPIRED',
          subscriptionEnd: b.subscription_end,
          daysRemaining: 0,
          adminEmail: b.users[0]?.email,
        });
      } else if (calc.isExpiringSoon || b.subscription_status === 'PENDING_RENEWAL') {
        expiringSoonSubscriptions++;
        expiringBusinesses.push({
          id: b.id,
          name: b.name,
          plan: b.subscription_plan,
          status: 'PENDING_RENEWAL',
          subscriptionEnd: b.subscription_end,
          daysRemaining: calc.daysRemaining,
          adminEmail: b.users[0]?.email,
        });
      } else {
        activeSubscriptions++;
      }
    }

    res.status(200).json({
      success: true,
      data: {
        totalBusinesses: rootBusinesses.length,
        totalBranches: totalBranchesCount,
        activeBusinesses: activeBusinessesCount,
        activeSubscriptions,
        expiredSubscriptions,
        expiringSoonSubscriptions,
        totalRevenueCollected: Number(totalPaymentsAgg._sum.amount || 0),
        totalPaymentsCount: totalPaymentsAgg._count || 0,
        expiringBusinesses,
        recentPayments: recentPayments.map((p) => ({
          id: p.id,
          businessId: p.business_id,
          businessName: p.business?.name,
          amount: Number(p.amount),
          paymentMethod: p.payment_method,
          paymentStatus: p.payment_status,
          paymentDate: p.payment_date,
          referenceNote: p.reference_note,
          invoiceNumber: p.invoice_number,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// 2. Businesses Management (CRUD & Branch Limits)
// ============================================================
const activeBranchStaff = { is_active: true, role: { notIn: [Role.SUPER_ADMIN, Role.SAAS_OWNER] } };
const branchCounts = { select: { tables: true, users: { where: activeBranchStaff } } };

router.get('/businesses', async (req: AuthRequest, res: Response, next) => {
  try {
    const businesses = await prisma.business.findMany({
      where: { parent_business_id: null },
      orderBy: { created_at: 'desc' },
      include: {
        _count: branchCounts,
        branches: {
          select: {
            _count: branchCounts,
            max_staff: true,
            max_tables: true,
            id: true,
            name: true,
            address: true,
            phone: true,
            is_active: true,
            is_saas_active: true,
            token_prefix: true,
            created_at: true,
          },
        },
        users: {
          where: { role: Role.SUPER_ADMIN },
          select: { id: true, name: true, email: true, is_active: true },
        },
      },
    });

    const formatted = businesses.map((b) => {
      const calc = calculateDaysRemaining(b.subscription_end);
      const totalBranches = 1 + b.branches.length; // 1 main location + child branches
      const isLimitReached = totalBranches >= b.max_branches;

      let resolvedStatus = b.subscription_status;
      if (calc.isExpired) resolvedStatus = 'EXPIRED';
      else if (calc.isExpiringSoon && resolvedStatus === 'ACTIVE') resolvedStatus = 'PENDING_RENEWAL';

      return {
        id: b.id,
        name: b.name,
        address: b.address,
        phone: b.phone,
        gstin: b.gstin,
        isActive: b.is_active,
        isSaasActive: b.is_saas_active,
        maxStaff: b.max_staff,
        staffCount: b._count.users,
        maxTables: b.max_tables,
        tableCount: b._count.tables,
        maxBranches: b.max_branches,
        currentBranches: totalBranches,
        isLimitReached,
        subscriptionPlan: b.subscription_plan,
        subscriptionStatus: resolvedStatus,
        subscriptionStart: b.subscription_start,
        subscriptionEnd: b.subscription_end,
        daysRemaining: calc.daysRemaining,
        billingCycle: b.billing_cycle,
        providerContactEmail: b.provider_contact_email,
        providerContactPhone: b.provider_contact_phone,
        saasNotes: b.saas_notes,
        createdAt: b.created_at,
        ownerAdmin: b.users[0] || null,
        branches: b.branches.map((br) => ({
          maxStaff: br.max_staff,
          staffCount: br._count.users,
          maxTables: br.max_tables,
          tableCount: br._count.tables,
          id: br.id,
          name: br.name,
          address: br.address,
          phone: br.phone,
          isActive: br.is_active,
          isSaasActive: br.is_saas_active,
          tokenPrefix: br.token_prefix,
          createdAt: br.created_at,
        })),
      };
    });

    res.status(200).json({
      success: true,
      data: formatted,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/saas-owner/businesses/:id
router.get('/businesses/:id', async (req: AuthRequest, res: Response, next) => {
  try {
    const { id } = req.params;
    const business = await prisma.business.findUnique({
      where: { id },
      include: {
        branches: {
          include: {
            users: {
              where: { role: Role.ADMIN },
              select: { id: true, name: true, email: true, is_active: true },
            },
            _count: { select: { orders: { where: recordedOrders } } },
          },
        },
        users: {
          select: { id: true, name: true, email: true, role: true, is_active: true },
        },
        subscription_payments: {
          orderBy: { payment_date: 'desc' },
        },
      },
    });

    if (!business) throw new NotFoundError('Business not found');

    const calc = calculateDaysRemaining(business.subscription_end);
    const totalBranches = 1 + business.branches.length;

    res.status(200).json({
      success: true,
      data: {
        ...business,
        tax_rate: Number(business.tax_rate),
        totalBranches,
        daysRemaining: calc.daysRemaining,
        isExpired: calc.isExpired,
        payments: business.subscription_payments.map((p) => ({
          ...p,
          amount: Number(p.amount),
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/saas-owner/businesses/:id/branch-limit (Set or update maximum branch limit)
router.put('/businesses/:id/branch-limit', validate({ body: updateBranchLimitSchema }), async (req: AuthRequest, res: Response, next) => {
  try {
    const { id } = req.params;
    const { maxBranches } = req.body;

    const { updated, currentBranches } = await prisma.$transaction(async tx => {
      const { currentBranches } = await lockBranchQuota(tx, id);
      if (maxBranches < currentBranches) {
        throw new ValidationError(`Cannot reduce the branch limit below the ${currentBranches} configured branches.`);
      }
      const updated = await tx.business.update({
        where: { id }, data: { max_branches: maxBranches },
        select: { id: true, name: true, max_branches: true }
      });
      return { updated, currentBranches };
    });

    res.status(200).json({
      success: true,
      message: `Maximum branch limit for "${updated.name}" updated to ${maxBranches} (Currently using ${currentBranches}/${maxBranches})`,
      data: {
        businessId: updated.id,
        businessName: updated.name,
        maxBranches: updated.max_branches,
        currentBranches,
        isLimitReached: currentBranches >= updated.max_branches,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/saas-owner/businesses/:id/toggle-status (Activate/deactivate software access)
router.patch('/businesses/:id/toggle-status', async (req: AuthRequest, res: Response, next) => {
  try {
    const { id } = req.params;
    const business = await prisma.business.findUnique({ where: { id } });
    if (!business) throw new NotFoundError('Business not found');

    const newStatus = !business.is_saas_active;
    const updated = await prisma.business.update({
      where: { id },
      data: { is_saas_active: newStatus },
      select: { id: true, name: true, is_saas_active: true },
    });

    // Cascade SaaS active status to all branches of this organization
    await prisma.business.updateMany({
      where: { parent_business_id: id },
      data: { is_saas_active: newStatus },
    });

    // Clear authentication session cache and public QR cache
    clearUserCache();
    invalidatePublicCache();

    // Broadcast real-time socket event so connected customer devices update immediately
    notifyQrModeChanged();

    res.status(200).json({
      success: true,
      message: `Software access for "${business.name}" is now ${newStatus ? 'ACTIVE' : 'DEACTIVATED'}`,
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/saas-owner/businesses/:id/subscription (Update subscription plan & duration)
router.put('/businesses/:id/subscription', validate({ body: updateSubscriptionSchema }), async (req: AuthRequest, res: Response, next) => {
  try {
    const { id } = req.params;
    const {
      planName,
      durationMonths,
      billingCycle,
      startDate,
      endDate,
      status,
      providerContactEmail,
      providerContactPhone,
    } = req.body;

    const business = await prisma.business.findUnique({ where: { id } });
    if (!business) throw new NotFoundError('Business not found');

    const start = startDate ? new Date(startDate) : (business.subscription_start || new Date());
    let end: Date;
    if (endDate) {
      end = new Date(endDate);
    } else {
      end = new Date(start);
      end.setMonth(end.getMonth() + durationMonths);
    }

    const updated = await prisma.business.update({
      where: { id },
      data: {
        subscription_plan: planName,
        billing_cycle: billingCycle,
        subscription_start: start,
        subscription_end: end,
        subscription_status: status || (end > new Date() ? 'ACTIVE' : 'EXPIRED'),
        provider_contact_email: providerContactEmail || business.provider_contact_email,
        provider_contact_phone: providerContactPhone || business.provider_contact_phone,
      },
    });

    res.status(200).json({
      success: true,
      message: `Subscription plan for "${business.name}" updated successfully`,
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/saas-owner/businesses/:id/renew-subscription (Record payment & renew subscription)
router.post('/businesses/:id/renew-subscription', validate({ body: renewSubscriptionSchema }), async (req: AuthRequest, res: Response, next) => {
  try {
    const { id } = req.params;
    const { durationMonths, amount, paymentMethod, referenceNote, invoiceNumber } = req.body;

    const business = await prisma.business.findUnique({ where: { id } });
    if (!business) throw new NotFoundError('Business not found');

    const now = new Date();
    // If current subscription is still active in the future, extend from that end date; otherwise extend from now
    const periodStart = (business.subscription_end && new Date(business.subscription_end) > now)
      ? new Date(business.subscription_end)
      : now;

    const periodEnd = new Date(periodStart);
    periodEnd.setMonth(periodEnd.getMonth() + durationMonths);

    // 1. Record subscription payment
    const payment = await prisma.subscriptionPayment.create({
      data: {
        business_id: business.id,
        amount: new Prisma.Decimal(amount),
        currency: 'INR',
        payment_method: paymentMethod,
        payment_status: 'PAID',
        payment_date: now,
        reference_note: referenceNote || `Subscription renewal for ${durationMonths} month(s)`,
        period_start: periodStart,
        period_end: periodEnd,
        invoice_number: invoiceNumber || `INV-${Date.now().toString().slice(-6)}`,
        recorded_by: req.user?.name || 'SaaS Owner',
      },
    });

    // 2. Extend business subscription
    const updated = await prisma.business.update({
      where: { id },
      data: {
        subscription_status: 'ACTIVE',
        is_saas_active: true,
        subscription_end: periodEnd,
      },
      select: {
        id: true,
        name: true,
        subscription_plan: true,
        subscription_status: true,
        subscription_end: true,
        is_saas_active: true,
      },
    });

    // Cascade active SaaS status to all branches
    await prisma.business.updateMany({
      where: { parent_business_id: id },
      data: { is_saas_active: true },
    });

    clearUserCache();
    invalidatePublicCache();

    notifyQrModeChanged();

    const calc = calculateDaysRemaining(periodEnd);

    res.status(200).json({
      success: true,
      message: `Subscription for "${business.name}" renewed until ${periodEnd.toISOString().split('T')[0]}`,
      data: {
        business: updated,
        daysRemaining: calc.daysRemaining,
        payment: {
          ...payment,
          amount: Number(payment.amount),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/saas-owner/businesses (Create brand new business/client)
router.post('/businesses', validate({ body: createBusinessSchema }), async (req: AuthRequest, res: Response, next) => {
  try {
    const b = req.body;

    const existingUser = await prisma.user.findUnique({ where: { email: b.adminEmail.trim().toLowerCase() } });
    if (existingUser) throw new ValidationError(`User with email ${b.adminEmail} already exists`);

    const now = new Date();
    const subEnd = new Date(now);
    subEnd.setMonth(subEnd.getMonth() + b.durationMonths);

    // 1. Create root business
    const business = await prisma.business.create({
      data: {
        name: b.name.trim(),
        address: b.address?.trim() || null,
        phone: b.phone?.trim() || null,
        gstin: b.gstin?.trim() || null,
        fssai_number: b.fssaiNumber?.trim() || null,
        max_branches: b.maxBranches,
        subscription_plan: b.subscriptionPlan,
        subscription_status: 'ACTIVE',
        subscription_start: now,
        subscription_end: subEnd,
        is_saas_active: true,
      },
    });

    // 2. Create Super Admin user for the business
    const passwordHash = await bcrypt.hash(b.adminPassword, 10);
    const admin = await prisma.user.create({
      data: {
        business_id: business.id,
        name: b.adminName.trim(),
        email: b.adminEmail.trim().toLowerCase(),
        password_hash: passwordHash,
        role: Role.SUPER_ADMIN,
        is_active: true,
      },
      select: { id: true, name: true, email: true, role: true },
    });

    // 3. Record initial payment if provided
    if (b.initialPaymentAmount && b.initialPaymentAmount > 0) {
      await prisma.subscriptionPayment.create({
        data: {
          business_id: business.id,
          amount: new Prisma.Decimal(b.initialPaymentAmount),
          currency: 'INR',
          payment_method: b.paymentMethod || 'UPI',
          payment_status: 'PAID',
          payment_date: now,
          reference_note: `Initial onboarding subscription (${b.durationMonths} month(s))`,
          period_start: now,
          period_end: subEnd,
          invoice_number: `INV-INIT-${Date.now().toString().slice(-5)}`,
          recorded_by: req.user?.name || 'SaaS Owner',
        },
      });
    }

    res.status(201).json({
      success: true,
      message: `Business "${business.name}" onboarded with initial limit of ${b.maxBranches} branch(es)`,
      data: {
        business,
        admin,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/saas-owner/businesses/:id/branches (SaaS Owner creates a branch for a business)
router.post('/businesses/:id/branches', async (req: AuthRequest, res: Response, next) => {
  try {
    const { id } = req.params;
    const { name, address, phone, tokenPrefix, adminName, adminEmail, adminPassword } = req.body;

    if (adminEmail || adminPassword) {
      const result = newPassword.safeParse(adminPassword);
      if (!result.success) throw new ValidationError(result.error.issues[0].message);
    }

    const { branch, parentName, newMax } = await prisma.$transaction(async tx => {
      const { root: parent, currentBranches } = await lockBranchQuota(tx, id);
      const newMax = parent.max_branches;
      if (currentBranches >= newMax) {
        throw new ConflictError(`Branch limit reached (${currentBranches}/${newMax}). Increase the limit before adding a branch.`);
      }

      const branch = await tx.business.create({
        data: {
          name: (name || `${parent.name} - Branch ${currentBranches + 1}`).trim(),
          address: address?.trim() || null,
          phone: phone?.trim() || null,
          token_prefix: tokenPrefix?.trim() || '',
          parent_business_id: parent.id,
          is_active: true,
          is_saas_active: parent.is_saas_active,
        },
      });
      return { branch, parentName: parent.name, newMax };
    });

    let branchAdmin = null;
    if (adminEmail && adminPassword) {
      const hash = await bcrypt.hash(adminPassword, 10);
      branchAdmin = await prisma.user.create({
        data: {
          business_id: branch.id,
          name: (adminName || `${branch.name} Admin`).trim(),
          email: adminEmail.trim().toLowerCase(),
          password_hash: hash,
          role: Role.ADMIN,
          is_active: true,
        },
        select: { id: true, name: true, email: true },
      });
    }

    res.status(201).json({
      success: true,
      message: `Branch "${branch.name}" created for "${parentName}"`,
      data: {
        branch,
        admin: branchAdmin,
        maxBranches: newMax,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.put(['/businesses/:id/branches/:branchId/staff-limit', '/businesses/:id/branches/:branchId/limits'], async (req, res, next) => {
  try {
    const cap = z.number().int().min(0).max(2147483647).nullable();
    const { maxStaff, maxTables } = z.object({ maxStaff: cap.optional(), maxTables: cap.optional() })
      .refine(body => body.maxStaff !== undefined || body.maxTables !== undefined, 'Provide a limit to update.').parse(req.body);
    const { id, branchId } = z.object({
      id: z.guid('Valid business ID is required'),
      branchId: z.guid('Valid branch ID is required'),
    }).parse(req.params);
    const data = await prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<{id:string}[]>`
        SELECT id FROM businesses WHERE id = ${branchId}::uuid
        AND (parent_business_id = ${id}::uuid OR (id = ${id}::uuid AND parent_business_id IS NULL))
        FOR NO KEY UPDATE`;
      if (!rows.length) throw new NotFoundError('Branch not found.');
      const used = await tx.user.count({ where: { business_id: branchId, ...activeBranchStaff } });
      if (maxStaff != null && maxStaff < used) throw new ValidationError(`This branch has ${used} active staff profiles. Enter a limit of at least ${used}.`);
      const updated = await tx.business.update({where:{id:branchId}, data:{max_staff:maxStaff,max_tables:maxTables},
        select:{max_staff:true,max_tables:true,_count:{select:{tables:true}}}});
      return { id:branchId, maxStaff:updated.max_staff, staffCount:used, maxTables:updated.max_tables, tableCount:updated._count.tables };
    });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

// PATCH /api/saas-owner/businesses/:id/branches/:branchId/toggle-status (Suspend or Reactivate branch access)
router.patch('/businesses/:id/branches/:branchId/toggle-status', async (req: AuthRequest, res: Response, next) => {
  try {
    const { id, branchId } = req.params;
    const branch = await prisma.business.findFirst({
      where: { id: branchId, parent_business_id: id },
    });
    if (!branch) throw new NotFoundError('Branch not found under this business');

    const newSaasActive = !branch.is_saas_active;
    const updated = await prisma.business.update({
      where: { id: branchId },
      data: { is_saas_active: newSaasActive },
    });

    clearUserCache();
    invalidatePublicCache();

    res.status(200).json({
      success: true,
      message: `Branch "${updated.name}" is now ${newSaasActive ? 'ACTIVE' : 'SUSPENDED'}`,
      data: {
        id: updated.id,
        name: updated.name,
        isActive: updated.is_active,
        isSaasActive: updated.is_saas_active,
      },
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/saas-owner/businesses/:id/branches/:branchId (Delete child branch)
router.delete('/businesses/:id/branches/:branchId', async (req: AuthRequest, res: Response, next) => {
  try {
    const { id, branchId } = req.params;
    const branch = await prisma.business.findFirst({
      where: { id: branchId, parent_business_id: id },
    });
    if (!branch) throw new NotFoundError('Branch not found under this business');

    await prisma.business.delete({
      where: { id: branchId },
    });

    clearUserCache();
    invalidatePublicCache();

    res.status(200).json({
      success: true,
      message: `Branch "${branch.name}" was permanently deleted`,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// 3. Payment Records & Audit Trail
// ============================================================
router.get('/payments', async (req: AuthRequest, res: Response, next) => {
  try {
    const payments = await prisma.subscriptionPayment.findMany({
      orderBy: { payment_date: 'desc' },
      include: {
        business: {
          select: { id: true, name: true, phone: true },
        },
      },
    });

    res.status(200).json({
      success: true,
      data: payments.map((p) => ({
        id: p.id,
        businessId: p.business_id,
        businessName: p.business?.name || 'Unknown',
        amount: Number(p.amount),
        currency: p.currency,
        paymentMethod: p.payment_method,
        paymentStatus: p.payment_status,
        paymentDate: p.payment_date,
        periodStart: p.period_start,
        periodEnd: p.period_end,
        invoiceNumber: p.invoice_number,
        referenceNote: p.reference_note,
        recordedBy: p.recorded_by,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/saas-owner/payments (Manual payment entry)
router.post('/payments', validate({ body: recordPaymentSchema }), async (req: AuthRequest, res: Response, next) => {
  try {
    const { businessId, amount, paymentMethod, paymentStatus, referenceNote, invoiceNumber, periodStart, periodEnd } = req.body;

    const business = await prisma.business.findUnique({ where: { id: businessId } });
    if (!business) throw new NotFoundError('Business not found');

    const payment = await prisma.subscriptionPayment.create({
      data: {
        business_id: businessId,
        amount: new Prisma.Decimal(amount),
        currency: 'INR',
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        reference_note: referenceNote || null,
        invoice_number: invoiceNumber || `INV-${Date.now().toString().slice(-6)}`,
        period_start: new Date(periodStart),
        period_end: new Date(periodEnd),
        recorded_by: req.user?.name || 'SaaS Owner',
      },
    });

    res.status(201).json({
      success: true,
      message: 'Subscription payment recorded successfully',
      data: {
        ...payment,
        amount: Number(payment.amount),
      },
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// 4. Notifications & Alerts
// ============================================================
router.get('/notifications', async (req: AuthRequest, res: Response, next) => {
  try {
    const businesses = await prisma.business.findMany({
      where: { parent_business_id: null },
      select: {
        id: true,
        name: true,
        subscription_plan: true,
        subscription_status: true,
        subscription_end: true,
        users: { where: { role: Role.SUPER_ADMIN }, select: { email: true, name: true } },
      },
    });

    const alerts: any[] = [];
    for (const b of businesses) {
      const calc = calculateDaysRemaining(b.subscription_end);
      if (calc.isExpired) {
        alerts.push({
          businessId: b.id,
          businessName: b.name,
          plan: b.subscription_plan,
          type: 'EXPIRED',
          severity: 'critical',
          daysRemaining: 0,
          expiryDate: b.subscription_end,
          message: `Subscription for "${b.name}" expired on ${b.subscription_end?.toISOString().split('T')[0]}`,
          adminEmail: b.users[0]?.email,
        });
      } else if (calc.isExpiringSoon) {
        alerts.push({
          businessId: b.id,
          businessName: b.name,
          plan: b.subscription_plan,
          type: 'EXPIRING_SOON',
          severity: 'warning',
          daysRemaining: calc.daysRemaining,
          expiryDate: b.subscription_end,
          message: `Subscription for "${b.name}" expires in ${calc.daysRemaining} day(s) on ${b.subscription_end?.toISOString().split('T')[0]}`,
          adminEmail: b.users[0]?.email,
        });
      }
    }

    res.status(200).json({
      success: true,
      data: {
        totalAlerts: alerts.length,
        alerts,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
