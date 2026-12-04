import { Router, Response } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import prisma from '../prisma';
import * as authService from '../services/auth.service';
import { authenticate, authorize, clearUserCache } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { NotFoundError, ConflictError, ValidationError, ForbiddenError } from '../middleware/errorHandler';
import { AuthRequest } from '../types';

const router = Router();

const createUserSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  email: z.string().email('Valid email is required'),
  password: z.string().min(4, 'Password must be at least 4 characters'),
  role: z.nativeEnum(Role).optional(),
  is_active: z.boolean().optional(),
  isActive: z.boolean().optional()
});

const updateUserSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  email: z.string().email().optional(),
  password: z.string().min(4).optional(),
  role: z.nativeEnum(Role).optional(),
  is_active: z.boolean().optional(),
  isActive: z.boolean().optional()
});

function formatUser(user: any) {
  if (!user) return user;
  return {
    ...user,
    businessId: user.business_id ?? user.businessId,
    isActive: user.is_active ?? user.isActive ?? true,
    createdAt: user.created_at ?? user.createdAt,
    updatedAt: user.updated_at ?? user.updatedAt
  };
}

router.use(authenticate);
router.use(authorize([Role.ADMIN, Role.SUPER_ADMIN]));

// GET /api/users (List staff users for the business)
router.get('/', async (req: AuthRequest, res: Response, next) => {
  try {
    // Role visibility security boundary:
    // 1. SAAS_OWNER is a master platform role and must NEVER be exposed to restaurant staff or admins.
    // 2. ADMIN (branch/truck admin) can only manage branch staff: ADMIN, SUPERVISOR, CASHIER, KITCHEN_STAFF.
    //    They must NOT see SUPER_ADMIN or SAAS_OWNER.
    // 3. SUPER_ADMIN can see ADMIN, SUPERVISOR, CASHIER, KITCHEN_STAFF (and other SUPER_ADMINs), but NEVER SAAS_OWNER.
    const excludedRoles: Role[] = [Role.SAAS_OWNER];
    if (req.user!.role === Role.ADMIN) {
      excludedRoles.push(Role.SUPER_ADMIN);
    }

    const users = await prisma.user.findMany({
      where: {
        business_id: req.user!.businessId,
        role: { notIn: excludedRoles },
      },
      select: {
        id: true,
        business_id: true,
        name: true,
        email: true,
        role: true,
        is_active: true,
        created_at: true,
        updated_at: true
      },
      orderBy: { created_at: 'desc' }
    });
    res.status(200).json({ success: true, data: users.map(formatUser) });
  } catch (err) {
    next(err);
  }
});

router.get('/staff-limit', async (req: AuthRequest, res, next) => {
  try {
    const { max_staff } = await prisma.business.findUniqueOrThrow({
      where: { id: req.user!.businessId }, select: { max_staff: true }
    });
    res.json({ success: true, data: { maxStaff: max_staff } });
  } catch (error) { next(error); }
});

// GET /api/users/:id
router.get('/:id', async (req: AuthRequest, res: Response, next) => {
  try {
    const user = await prisma.user.findFirst({
      where: { id: req.params.id, business_id: req.user!.businessId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        is_active: true,
        created_at: true,
        updated_at: true
      }
    });

    if (!user) {
      throw new NotFoundError('User not found.');
    }

    // Never disclose SAAS_OWNER through tenant user routes
    if (user.role === Role.SAAS_OWNER) {
      throw new NotFoundError('User not found.');
    }

    // An ADMIN cannot view SUPER_ADMIN accounts
    if (user.role === Role.SUPER_ADMIN && req.user!.role === Role.ADMIN) {
      throw new ForbiddenError('Access forbidden: Admins cannot view Super Admin accounts.');
    }

    res.status(200).json({ success: true, data: formatUser(user) });
  } catch (err) {
    next(err);
  }
});

// POST /api/users (Create new staff member)
router.post(
  '/',
  validate({ body: createUserSchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const requestedRole = req.body.role || Role.CASHIER;

      // Prevent privilege escalation:
      // 1. No one can create SAAS_OWNER here
      if (requestedRole === Role.SAAS_OWNER) {
        throw new ForbiddenError('Access forbidden: Cannot create SaaS Owner accounts from staff management.');
      }

      // 2. An ADMIN cannot create a SUPER_ADMIN or SAAS_OWNER
      if (req.user!.role === Role.ADMIN && (requestedRole === Role.SUPER_ADMIN || requestedRole === Role.SAAS_OWNER)) {
        throw new ForbiddenError('Access forbidden: Admins cannot create Super Admin or SaaS Owner accounts.');
      }

      const newUser = await authService.register(
        req.user!.businessId,
        {
          name: req.body.name,
          email: req.body.email,
          password: req.body.password,
          role: requestedRole,
        },
        req.user!.userId
      );
      res.status(201).json({
        success: true,
        message: 'User created successfully',
        data: formatUser(newUser)
      });
    } catch (err) {
      next(err);
    }
  }
);

// PUT /api/users/:id
router.put(
  '/:id',
  validate({ body: updateUserSchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const user = await prisma.user.findFirst({
        where: { id: req.params.id, business_id: req.user!.businessId }
      });

      if (!user) {
        throw new NotFoundError('User not found.');
      }

      // Security Check: Target user protection
      // 1. SaaS Owner accounts can NEVER be modified from staff management
      if (user.role === Role.SAAS_OWNER) {
        throw new ForbiddenError('Access forbidden: SaaS Owner accounts cannot be modified here.');
      }

      // 2. Super Admin accounts can NEVER be modified by an Admin
      if (user.role === Role.SUPER_ADMIN && req.user!.role === Role.ADMIN) {
        throw new ForbiddenError('Access forbidden: Admins cannot modify Super Admin accounts.');
      }

      // 3. User cannot change their own role (prevents self-privilege escalation or accidental lockout)
      if (req.params.id === req.user!.userId && req.body.role && req.body.role !== req.user!.role) {
        throw new ValidationError('You cannot change your own role.');
      }

      // 4. Role elevation check for the new role being assigned
      if (req.body.role) {
        if (req.body.role === Role.SAAS_OWNER) {
          throw new ForbiddenError('Access forbidden: Cannot assign the SaaS Owner role.');
        }
        if (req.user!.role === Role.ADMIN && req.body.role === Role.SUPER_ADMIN) {
          throw new ForbiddenError('Access forbidden: Admins cannot assign the Super Admin role.');
        }
      }

      const activeState = req.body.isActive !== undefined ? req.body.isActive : req.body.is_active;

      // Prevent deactivating own account
      if (req.params.id === req.user!.userId && activeState === false) {
        throw new ValidationError('You cannot deactivate your own account.');
      }

      const updateData: any = {};
      if (req.body.name) updateData.name = req.body.name.trim();
      if (req.body.role) updateData.role = req.body.role;
      if (activeState !== undefined) updateData.is_active = activeState;

      if (req.body.email) {
        const normalized = req.body.email.trim().toLowerCase();
        if (normalized !== user.email) {
          const existing = await prisma.user.findUnique({ where: { email: normalized } });
          if (existing) {
            throw new ConflictError('A user with this email already exists.');
          }
          updateData.email = normalized;
        }
      }

      if (req.body.password) {
        updateData.password_hash = await bcrypt.hash(req.body.password, 10);
      }

      const writeUser = prisma.user.update({
        where: { id: req.params.id, role: user.role, business_id: req.user!.businessId },
        data: {
          ...updateData,
          updated_at: new Date()
        },
        select: {
          id: true,
          business_id: true,
          name: true,
          email: true,
          role: true,
          is_active: true,
          created_at: true,
          updated_at: true
        }
      });
      const updated = req.body.password
        ? (await prisma.$transaction([writeUser, prisma.auditLog.create({ data: {
            action: 'STAFF_PASSWORD_RESET', entity_type: 'USER', entity_id: user.id,
            user_id: req.user!.userId, business_id: req.user!.businessId
          } })]))[0]
        : await writeUser;

      clearUserCache();
      res.status(200).json({
        success: true,
        message: 'User updated successfully',
        data: formatUser(updated)
      });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/users/:id
router.delete('/:id', async (req: AuthRequest, res: Response, next) => {
  try {
    if (req.params.id === req.user!.userId) {
      throw new ValidationError('You cannot delete your own account.');
    }

    const user = await prisma.user.findFirst({
      where: { id: req.params.id, business_id: req.user!.businessId }
    });

    if (!user) {
      throw new NotFoundError('User not found.');
    }

    // Security Check: Target user deletion protection
    if (user.role === Role.SAAS_OWNER) {
      throw new ForbiddenError('Access forbidden: SaaS Owner accounts cannot be deleted.');
    }

    if (user.role === Role.SUPER_ADMIN && req.user!.role === Role.ADMIN) {
      throw new ForbiddenError('Access forbidden: Admins cannot delete Super Admin accounts.');
    }

    // Instead of hard deleting orders history, soft deactivate
    await prisma.user.update({
      where: { id: req.params.id, role: user.role, business_id: req.user!.businessId },
      data: { is_active: false }
    });

    clearUserCache();
    res.status(200).json({
      success: true,
      message: 'User account disabled successfully'
    });
  } catch (err) {
    next(err);
  }
});

export default router;
