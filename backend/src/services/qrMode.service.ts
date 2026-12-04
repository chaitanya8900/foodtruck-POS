import { z } from 'zod';
import prisma from '../prisma';
import { Prisma } from '@prisma/client';
import { getIO } from '../socket';
import { evaluateOrderingStatus } from '../utils/operatingHours';

export const qrModeSchema = z.enum(['open', 'browse', 'closed']);
export type QrMode = z.infer<typeof qrModeSchema>;
export const qrModeKey = 'qr_menu_mode';

export function readQrMode(settings: Array<{ setting_key: string; setting_value: string }>): QrMode {
  return qrModeSchema.catch('open').parse(settings.find(s => s.setting_key === qrModeKey)?.setting_value);
}

export function saveQrMode(businessId: string, mode: QrMode, client: Prisma.TransactionClient = prisma) {
  return client.businessSetting.upsert({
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
