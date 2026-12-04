import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { getBusinessDate } from '../utils/token';

export const defaultBillPrefix = 'Bill-';
export const dailyBillKey = 'bill-day:';

export const billPrefixSchema = z.string().trim().max(10).regex(/^(?:[A-Za-z0-9_-]*[A-Za-z_-])?$/, 'End the bill prefix with a letter, dash, or underscore.');

export function saveBillPrefix(tx: Prisma.TransactionClient, branch: string, prefix: string) {
  const key = { business_id: branch, setting_key: 'bill_prefix' };
  return tx.businessSetting.upsert({
    where: { business_id_setting_key: key },
    create: { ...key, setting_value: prefix },
    update: { setting_value: prefix }
  });
}

// POS and table settlement allocate within the payment transaction. Keeping a
// counter for each business date also handles moving the reset time backwards.
export async function allocateBillNumber(tx: Prisma.TransactionClient, branch: string, now = new Date()) {
  const business = await tx.business.findUniqueOrThrow({
    where: { id: branch },
    select: {
      timezone: true, token_reset_time: true,
      settings: { where: { setting_key: { in: ['bill_prefix', 'bill_last'] } },
        select: { setting_key: true, setting_value: true, updated_at: true } }
    }
  });
  const businessDate = (instant: Date) =>
    getBusinessDate(business.timezone, business.token_reset_time, instant).toISOString().slice(0, 10);
  const day = businessDate(now);
  const prefix = business.settings.find(s => s.setting_key === 'bill_prefix')?.setting_value ?? defaultBillPrefix;
  // Continue any bills issued earlier today under the previous continuous counter.
  const legacy = business.settings.find(s => s.setting_key === 'bill_last');
  const first = legacy && businessDate(legacy.updated_at) === day ? Number(legacy.setting_value) + 1 : 1;
  const [bill] = await tx.$queryRaw<{ setting_value: string }[]>`
    INSERT INTO business_settings (id,business_id,setting_key,setting_value,updated_at)
    VALUES (gen_random_uuid(), ${branch}::uuid, ${dailyBillKey + day}, ${String(first)}, now())
    ON CONFLICT (business_id,setting_key) DO UPDATE
      SET setting_value = (business_settings.setting_value::bigint + 1)::text, updated_at = now()
    RETURNING setting_value`;
  return prefix + bill.setting_value.padStart(3, '0');
}
