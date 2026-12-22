import { Prisma, Role } from '@prisma/client';
import prisma from '../prisma';
import { JwtUserPayload } from '../types';
import { matchesAccountVersion } from '../utils/credentials';
import { ForbiddenError, UnauthorizedError } from '../middleware/errorHandler';

export const idleTimeoutMs = 30 * 60 * 1000;

type SessionAccount = {
  id: string;
  business_id: string;
  role: Role;
  email: string;
  name: string;
  updated_at: Date;
  is_active: boolean;
  branch_active: boolean;
  parent_business_id: string | null;
  subscription_active: boolean;
};

// Read session and authorization state together. A different instance may have
// handled a password reset, permission change or branch suspension.
export async function sessionAccount(claims: JwtUserPayload, touch = false) {
  if (!claims.sid || !claims.userId) throw new UnauthorizedError('Please sign in again.');
  const now = new Date();
  const valid = Prisma.sql`id = ${claims.sid}::uuid AND user_id = ${claims.userId}::uuid
    AND expires_at > ${now} AND last_activity > ${new Date(now.getTime() - idleTimeoutMs)}`;
  const session = touch
    ? Prisma.sql`UPDATE staff_sessions SET last_activity = ${now} WHERE ${valid} RETURNING user_id`
    : Prisma.sql`SELECT user_id FROM staff_sessions WHERE ${valid}`;
  const [user] = await prisma.$queryRaw<SessionAccount[]>`
    WITH current_staff AS (${session})
    SELECT u.id, u.business_id, u.role::text AS role, u.email, u.name, u.updated_at, u.is_active,
           b.is_active AS branch_active, b.parent_business_id,
           (b.is_saas_active AND coalesce(parent.is_saas_active, true)) AS subscription_active
      FROM current_staff s
      JOIN users u ON u.id = s.user_id
      JOIN businesses b ON b.id = u.business_id
      LEFT JOIN businesses parent ON parent.id = b.parent_business_id`;
  if (!user || !user.is_active || !matchesAccountVersion(claims, user.updated_at)) {
    throw new UnauthorizedError('Session expired or account changed. Please sign in again.');
  }
  if (user.role !== Role.SAAS_OWNER) {
    if (!user.branch_active && user.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenError('This branch is inactive.');
    }
    if (!user.subscription_active) {
      throw new ForbiddenError('This business account has been deactivated by the software provider. Please contact support.');
    }
  }
  return user;
}
