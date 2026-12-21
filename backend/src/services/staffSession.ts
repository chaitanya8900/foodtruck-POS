import prisma from '../prisma';
import { JwtUserPayload } from '../types';

export const idleTimeoutMs = 30 * 60 * 1000;

export async function activeSession(claims: JwtUserPayload, touch = false) {
  if (!claims.sid || !claims.userId) return false;
  const now = new Date();
  const where = { id: claims.sid, user_id: claims.userId, expires_at: { gt: now },
    last_activity: { gt: new Date(now.getTime() - idleTimeoutMs) } };
  if (touch) {
    return (await prisma.staffSession.updateMany({ where, data: { last_activity: now } })).count === 1;
  }
  return Boolean(await prisma.staffSession.findFirst({ where, select: { id: true } }));
}
