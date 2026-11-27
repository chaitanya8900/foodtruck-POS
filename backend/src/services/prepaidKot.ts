import { Prisma } from '@prisma/client';
import prisma from '../prisma';

export const prepaidKotKey = 'auto_print_prepaid_qr_kot';

export async function prepaidKotEnabled(branch: string, db: Prisma.TransactionClient = prisma) {
  const setting = await db.businessSetting.findUnique({
    where: { business_id_setting_key: { business_id: branch, setting_key: prepaidKotKey } },
    select: { setting_value: true }
  });
  return setting?.setting_value === 'true';
}

export async function setPrepaidKot(branch: string, enabled: boolean) {
  const value = String(enabled);
  await prisma.businessSetting.upsert({
    where: { business_id_setting_key: { business_id: branch, setting_key: prepaidKotKey } },
    create: { business_id: branch, setting_key: prepaidKotKey, setting_value: value },
    update: { setting_value: value }
  });
}
