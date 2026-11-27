import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import prisma from '../prisma';
import { isDeployment } from '../utils/credentials';
import * as jobs from './print.service';

export const pollingAgents = process.env.PRINT_AGENT_TRANSPORT === 'http' || Boolean(process.env.VERCEL);

export function validAgent(branch: string, supplied: unknown, address?: string) {
  if (!z.guid().safeParse(branch).success || typeof supplied !== 'string') return false;
  const tokens: Record<string, string> = JSON.parse(process.env.PRINT_AGENT_TOKENS || '{}');
  if (process.env.PRINT_AGENT_BUSINESS_ID && process.env.AGENT_TOKEN)
    tokens[process.env.PRINT_AGENT_BUSINESS_ID] ??= process.env.AGENT_TOKEN;
  const token = tokens[branch];
  if (!token || Object.values(tokens).filter((value) => value === token).length !== 1) return false;
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address || '');
  if (
    (isDeployment && token.length < 32) ||
    (!local && ['local-print-agent-token', 'your-print-agent-token'].includes(token))
  )
    return false;
  const expected = Buffer.from(token),
    actual = Buffer.from(supplied);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function agentBatch(branch: string) {
  const [setting, pending] = await Promise.all([
    prisma.businessSetting.findUnique({
      where: { business_id_setting_key: { business_id: branch, setting_key: 'printer_config' } },
    }),
    jobs.getPendingPrintJobs(branch),
  ]);
  return {
    config: setting ? JSON.parse(setting.setting_value) : null,
    jobs: await Promise.all(
      pending.map(async (job) => ({
        id: job.id,
        orderId: job.order_id,
        documentType: job.document_type,
        data: await jobs.jobData(job),
      })),
    ),
  };
}

export const completion = z.object({
  id: z.guid(),
  attempt: z.number().int().positive(),
  status: z.enum(['FAILED', 'UNKNOWN', 'SUBMITTED', 'SIMULATED']),
  reason: z.string().max(500).optional(),
});
