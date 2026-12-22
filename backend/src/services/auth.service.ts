import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import prisma from '../prisma';
import { supabase, createLoginClient } from '../lib/supabase';
import { AppError, UnauthorizedError, NotFoundError, ConflictError, TooManyRequestsError } from '../middleware/errorHandler';
import { JwtUserPayload } from '../types';

import { jwtSecret as JWT_SECRET, isDeployment } from '../utils/credentials';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

export interface LoginResult {
  expiresAt: Date;
  token: string;
  authProvider: 'supabase' | 'local';
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    business_id: string;
    business_name: string;
  };
  business: any;
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes lockout

const loginAttempts = new Map<string, { count: number; expiresAt: number }>();

const cleanupAttempts = setInterval(() => {
  const now = Date.now();
  for (const [key, attempt] of loginAttempts) {
    if (attempt.expiresAt <= now) loginAttempts.delete(key);
  }
}, LOCKOUT_WINDOW_MS);
cleanupAttempts.unref();

function checkRateLimit(key: string) {
  const attempt = loginAttempts.get(key);
  if (!attempt) return;
  if (attempt.expiresAt <= Date.now()) {
    loginAttempts.delete(key);
  } else if (attempt.count >= MAX_FAILED_ATTEMPTS) {
    const minutes = Math.ceil((attempt.expiresAt - Date.now()) / 60000);
    throw new TooManyRequestsError(`Account temporarily locked due to consecutive failed attempts. Please try again in ${minutes} minutes.`);
  }
}

function recordFailedAttempt(key: string) {
  const attempt = loginAttempts.get(key) ?? { count: 0, expiresAt: Date.now() + LOCKOUT_WINDOW_MS };
  attempt.count += 1;
  if (attempt.count === MAX_FAILED_ATTEMPTS) attempt.expiresAt = Date.now() + LOCKOUT_WINDOW_MS;
  loginAttempts.set(key, attempt);
}

function recordSuccessfulAttempt(key: string) {
  loginAttempts.delete(key);
}

export async function login(
  email: string,
  password: string,
  ipAddress?: string
): Promise<LoginResult> {
  const normalizedEmail = email.trim().toLowerCase();
  const rateLimitKey = `${ipAddress || 'unknown'}:${normalizedEmail}`;

  checkRateLimit(rateLimitKey);

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: {
      business: {
        select: {
          id: true, name: true, address: true, phone: true, gstin: true,
          fssai_number: true, tax_rate: true, currency: true, is_active: true,
          parent_business: { select: { is_saas_active: true } },
          is_saas_active: true, is_dine_in_enabled: true, is_takeaway_enabled: true
        }
      }
    }
  });

  if (!user) {
    recordFailedAttempt(rateLimitKey);
    throw new UnauthorizedError('Invalid email or password');
  }

  // Authenticate with Supabase managed authentication if configured
  let providerAuthenticated = false;

  const verifyPassword = async (): Promise<boolean> => {
    // Local credentials are already an accepted login path. Avoid a remote
    // password exchange for these accounts, especially during provider outages.
    if (await bcrypt.compare(password, user.password_hash)) return true;
    if (!supabase) return false;
    const loginClient = createLoginClient();
    if (!loginClient) return false;
    const { data, error } = await loginClient.auth.signInWithPassword({ email: normalizedEmail, password });
    if (error || !data.session?.access_token) {
      if (error && (error.status === undefined || error.status >= 500)) {
        throw new AppError('Sign-in service is temporarily unavailable. Please try again.', 503);
      }
      return false;
    }
    const reset = await prisma.auditLog.findFirst({
      where: { action: 'STAFF_PASSWORD_RESET', entity_id: user.id },
      select: { id: true }
    });
    if (reset) return false;
    if (!data.user?.email_confirmed_at || data.user.email?.toLowerCase() !== normalizedEmail) return false;
    providerAuthenticated = true;
    return true;
  };

  const isPasswordValid = await verifyPassword();
  if (!isPasswordValid) {
    recordFailedAttempt(rateLimitKey);
    throw new UnauthorizedError('Invalid email or password');
  }

  if (isDeployment && ['admin123', 'superadmin123', 'cashier123', 'kitchen123', 'saasowner123'].includes(password)) {
    throw new UnauthorizedError('A demo password cannot be used on a deployed installation. Contact your administrator.');
  }
  if (!user.is_active) {
    throw new UnauthorizedError('Account is disabled. Please contact your administrator.');
  }

  // Check business & branch status
  if (user.role !== Role.SAAS_OWNER) {
    if (user.business && (!user.business.is_saas_active || user.business.parent_business?.is_saas_active === false)) {
      throw new UnauthorizedError('Software platform access for this business or branch has been suspended. Please contact platform support.');
    }
    if (user.business && !user.business.is_active && user.role !== Role.SUPER_ADMIN) {
      throw new UnauthorizedError('This branch is currently inactive or closed. Staff login is disabled until the branch is reactivated.');
    }
  }

  recordSuccessfulAttempt(rateLimitKey);
  const sessionId = randomUUID();

  const payload: JwtUserPayload = {
    sid: sessionId,
    accountVersion: user.updated_at.getTime(),
    userId: user.id,
    businessId: user.business_id,
    role: user.role,
    email: user.email,
    name: user.name
  };

  const token = jwt.sign(payload, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN as jwt.SignOptions['expiresIn']
  });

  const expiresAt = new Date((jwt.decode(token) as jwt.JwtPayload).exp! * 1000);
  await prisma.$transaction([
    prisma.staffSession.deleteMany({ where: { expires_at: { lte: new Date() } } }),
    prisma.staffSession.create({ data: { id: sessionId, user_id: user.id, expires_at: expiresAt } }),
    prisma.auditLog.create({
    data: {
      business_id: user.business_id,
      user_id: user.id,
      action: 'LOGIN',
      entity_type: 'USER',
      entity_id: user.id,
      new_values: {
        email: user.email,
        role: user.role,
        auth_provider: providerAuthenticated ? 'SUPABASE_AUTH' : 'LOCAL'
      },
      ip_address: ipAddress || null
    }
  })]);

  return {
    authProvider: providerAuthenticated ? 'supabase' : 'local',
    token,
    expiresAt,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      business_id: user.business_id,
      business_name: user.business.name
    },
    business: {
      id: user.business.id,
      name: user.business.name,
      address: user.business.address,
      phone: user.business.phone,
      gstin: user.business.gstin,
      fssaiNumber: user.business.fssai_number,
      taxRate: Number(user.business.tax_rate),
      currency: user.business.currency,
      dineInEnabled: user.business.is_dine_in_enabled,
      takeawayEnabled: user.business.is_takeaway_enabled
    }
  };
}

export async function register(
  businessId: string,
  data: {
    name: string;
    email: string;
    password: string;
    role?: Role;
  },
  adminUserId?: string
) {
  const normalizedEmail = data.email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail }
  });

  if (existing) {
    throw new ConflictError('A user with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(data.password, 10);

  const newUser = await prisma.user.create({
    data: {
      business_id: businessId,
      name: data.name.trim(),
      email: normalizedEmail,
      password_hash: passwordHash,
      role: data.role || Role.CASHIER,
      is_active: true
    },
    select: {
      id: true,
      business_id: true,
      name: true,
      email: true,
      role: true,
      is_active: true,
      created_at: true
    }
  });

  // Provision user in Supabase Auth if configured
  if (supabase) {
    try {
      await supabase.auth.admin.createUser({
        email: normalizedEmail,
        password: data.password,
        email_confirm: true,
        user_metadata: {
          name: data.name.trim(),
          role: data.role || Role.CASHIER,
          business_id: businessId
        }
      });
    } catch {
      // Best effort; continue if already registered in supabase
    }
  }

  // Audit log
  await prisma.auditLog.create({
    data: {
      business_id: businessId,
      user_id: adminUserId || null,
      action: 'USER_CREATED',
      entity_type: 'USER',
      entity_id: newUser.id,
      new_values: { email: newUser.email, role: newUser.role, name: newUser.name }
    }
  });

  return newUser;
}

export async function getProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      business_id: true,
      name: true,
      email: true,
      role: true,
      is_active: true,
      created_at: true,
      business: {
        select: {
          id: true,
          name: true,
          address: true,
          phone: true,
          gstin: true,
          fssai_number: true,
          currency: true,
          tax_rate: true,
          is_dine_in_enabled: true,
          is_takeaway_enabled: true,
          receipt_header: true,
          receipt_footer: true,
          timezone: true
        }
      }
    }
  });

  if (!user) {
    throw new NotFoundError('User profile not found.');
  }

  return user;
}
