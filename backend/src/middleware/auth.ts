import { activeSession } from '../services/staffSession';
import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { AuthRequest, JwtUserPayload } from '../types';
import { UnauthorizedError, ForbiddenError } from './errorHandler';
import prisma from '../prisma';

import { jwtSecret as JWT_SECRET, matchesAccountVersion } from '../utils/credentials';

interface CachedUser {
  data: {
    id: string;
    business_id: string;
    role: Role;
    is_active: boolean;
    updated_at: Date;
    email: string;
    name: string;
    business?: {
      is_active?: boolean;
      is_saas_active?: boolean | null;
      parent_business_id?: string | null;
    } | null;
  };
  expiresAt: number;
}

const userCache = new Map<string, CachedUser>();

const pendingUsers = new Map<string, Promise<CachedUser>>();

async function loadUser(userId: string): Promise<CachedUser> {
  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      business_id: true,
      role: true,
      is_active: true,
      updated_at: true,
      email: true,
      name: true,
      business: {
        select: { is_saas_active: true, is_active: true, parent_business_id: true }
      }
    }
  });

  if (!dbUser || !dbUser.is_active) {
    throw new UnauthorizedError('User account is inactive or no longer exists.');
  }

  if (dbUser.role !== Role.SAAS_OWNER && dbUser.role !== Role.SUPER_ADMIN && dbUser.business?.is_active === false) {
    throw new ForbiddenError('This branch is inactive.');
  }
  let isRootActive = true;
  if (dbUser.business && (dbUser.business as any).parent_business_id) {
    const root = await prisma.business.findUnique({
      where: { id: (dbUser.business as any).parent_business_id },
      select: { is_saas_active: true }
    });
    if (root && root.is_saas_active === false) isRootActive = false;
  }

  if (dbUser.role !== Role.SAAS_OWNER && dbUser.business && (dbUser.business.is_saas_active === false || !isRootActive)) {
    throw new ForbiddenError('This business account has been deactivated by the software provider. Please contact support.');
  }

  return { data: dbUser, expiresAt: Date.now() + 60000 };
}

function loadUserOnce(userId: string): Promise<CachedUser> {
  const pending = pendingUsers.get(userId);
  if (pending) return pending;
  const lookup = loadUser(userId).then(record => {
    if (pendingUsers.get(userId) === lookup) userCache.set(userId, record);
    return record;
  }).finally(() => {
    if (pendingUsers.get(userId) === lookup) pendingUsers.delete(userId);
  });
  pendingUsers.set(userId, lookup);
  return lookup;
}

export function clearUserCache(): void {
  userCache.clear();
  pendingUsers.clear();
}

export async function authenticate(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    let token: string | undefined;

    // 1. Check Authorization Header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else if (req.cookies && req.cookies.token) {
      // 2. Check Cookie
      token = req.cookies.token;
    }

    if (!token) {
      throw new UnauthorizedError('Authentication token is missing. Please log in.');
    }

    if (!authHeader?.startsWith('Bearer ') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
        req.get('X-Requested-With') !== 'RestaurantPOS') {
      throw new ForbiddenError('Missing browser request protection.');
    }

    // 3. Verify Token
    let decoded: JwtUserPayload;
    try {
      decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as JwtUserPayload;
    } catch {
      throw new UnauthorizedError('Invalid or expired authentication token.');
    }

    if (!await activeSession(decoded, Boolean(authHeader?.startsWith('Bearer ')))) {
      throw new UnauthorizedError('Session expired. Please sign in again.');
    }

    // 4. Verify user exists and is active (with 60-second in-memory cache to eliminate remote DB latency)
    const now = Date.now();
    let userRecord = userCache.get(decoded.userId);

    if (!userRecord || userRecord.expiresAt < now) {
      userRecord = await loadUserOnce(decoded.userId);
    }

    const user = userRecord.data;
    if (!matchesAccountVersion(decoded, user.updated_at)) {
      throw new UnauthorizedError('Account details have changed. Please sign in again.');
    }

    let effectiveBusinessId = user.business_id;
    let effectiveBranchIds: string[] | undefined = undefined;

    if (user.role === Role.SUPER_ADMIN) {
      const targetBranch =
        (req.headers['x-branch-id'] as string) ||
        (req.headers['x-business-id'] as string) ||
        (req.query.branchId as string) ||
        (req.query.businessId as string);

      const rootId = (user.business as any)?.parent_business_id || user.business_id;

      if (targetBranch && targetBranch.trim() === 'all') {
        // Consolidated across all branches belonging to this Super Admin
        const orgBranches = await prisma.business.findMany({
          where: {
            OR: [
              { id: rootId },
              { parent_business_id: rootId }
            ]
          },
          select: { id: true }
        });
        effectiveBranchIds = orgBranches.map((b) => b.id);
        effectiveBusinessId = rootId;
      } else if (targetBranch && targetBranch.trim() !== '' && targetBranch.trim() !== user.business_id) {
        // Resolve specific child or root branch for this Super Admin's organization
        const branchMatch = await prisma.business.findFirst({
          where: {
            id: targetBranch.trim(),
            OR: [
              { id: rootId },
              { parent_business_id: rootId }
            ]
          },
          select: { id: true }
        });
        if (branchMatch) {
          effectiveBusinessId = branchMatch.id;
          effectiveBranchIds = [branchMatch.id];
        } else {
          throw new ForbiddenError('Access forbidden: You do not have permission to access this branch.');
        }
      } else {
        effectiveBranchIds = [user.business_id];
      }
    } else if (user.role === Role.SAAS_OWNER) {
      const targetBranch =
        (req.headers['x-branch-id'] as string) ||
        (req.headers['x-business-id'] as string) ||
        (req.query.branchId as string) ||
        (req.query.businessId as string);
      if (targetBranch && targetBranch.trim() !== '') {
        effectiveBusinessId = targetBranch.trim();
        effectiveBranchIds = [targetBranch.trim()];
      }
    } else {
      effectiveBranchIds = [user.business_id];
    }

    req.user = {
      sid: decoded.sid,
      userId: user.id,
      businessId: effectiveBusinessId,
      branchIds: effectiveBranchIds,
      role: user.role,
      email: user.email,
      name: user.name
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function authorize(roles: Role[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new UnauthorizedError('User is not authenticated.'));
    }

    // SaaS Owner has top-level master platform authority
    if (req.user.role === Role.SAAS_OWNER) {
      return next();
    }

    // Super Admin has authority over restaurant operations (but NOT SaaS Owner routes!)
    if (req.user.role === Role.SUPER_ADMIN) {
      if (roles.includes(Role.SAAS_OWNER)) {
        return next(new ForbiddenError('Access forbidden: SaaS Owner access required.'));
      }
      return next();
    }

    const supervisorAccess = req.user.role === Role.SUPERVISOR &&
      (roles.includes(Role.CASHIER) || roles.includes(Role.KITCHEN_STAFF));
    if (!supervisorAccess && !roles.includes(req.user.role)) {
      return next(
        new ForbiddenError(
          `Access forbidden: required role [${roles.join(', ')}], your role is [${req.user.role}]`
        )
      );
    }

    next();
  };
}

export async function optionalAuthenticate(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  // Populate req.user only when the full staff session checks succeed.
  await authenticate(req, res, () => next());
}
