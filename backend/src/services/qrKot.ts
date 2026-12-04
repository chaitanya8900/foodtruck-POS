import { Prisma } from '@prisma/client';
import prisma from '../prisma';

export const qrKotKeys = { prepaid: 'auto_print_prepaid_qr_kot', postpaid: 'auto_print_postpaid_qr_kot' } as const;

export async function qrKotEnabled(branch: string, mode: keyof typeof qrKotKeys, db: Prisma.TransactionClient = prisma) {
  const setting = await db.businessSetting.findUnique({
    where: { business_id_setting_key: { business_id: branch, setting_key: qrKotKeys[mode] } },
    select: { setting_value: true }
  });
  return setting?.setting_value === 'true';
}

export async function setQrKot(branch: string, mode: keyof typeof qrKotKeys, enabled: boolean) {
  const value = String(enabled);
  await prisma.businessSetting.upsert({
    where: { business_id_setting_key: { business_id: branch, setting_key: qrKotKeys[mode] } },
    create: { business_id: branch, setting_key: qrKotKeys[mode], setting_value: value },
    update: { setting_value: value }
  });
}
