import { z } from 'zod';
import prisma from '../prisma';
import { getIO } from '../socket';
import { evaluateOrderingStatus } from '../utils/operatingHours';

export const qrModeSchema = z.enum(['open', 'browse', 'closed']);
export type QrMode = z.infer<typeof qrModeSchema>;
export const qrModeKey = 'qr_menu_mode';

export async function getQrMode(businessId: string): Promise<QrMode> {
  const row = await prisma.businessSetting.findUnique({
    where: { business_id_setting_key: { business_id: businessId, setting_key: qrModeKey } },
    select: { setting_value: true }
  });
  return qrModeSchema.catch('open').parse(row?.setting_value);
}

export function saveQrMode(businessId: string, mode: QrMode) {
  return prisma.businessSetting.upsert({
    where: { business_id_setting_key: { business_id: businessId, setting_key: qrModeKey } },
    update: { setting_value: mode },
    create: { business_id: businessId, setting_key: qrModeKey, setting_value: mode }
  });
}

export function notifyQrModeChanged() {
  try { getIO().emit('ordering_status_changed'); } catch { /* HTTP-only deployment */ }
}

export function qrOrderingStatus(mode: QrMode, hours: unknown, timezone: string) {
  const status = evaluateOrderingStatus(hours, timezone);
  if (mode === 'open') return status;
  const message = mode === 'browse'
    ? 'Ordering closed at present, order manually by contacting staff'
    : 'Online Ordering closed temporarily';
  return { ...status, isOpen: false, reason: 'MANUAL_CLOSED', message, bannerText: message, closedButtonText: 'Contact staff to order manually' };
}
