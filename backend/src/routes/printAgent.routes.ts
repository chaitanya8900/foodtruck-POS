import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import prisma from '../prisma';
import { agentBatch, completion, pollingAgents, validAgent } from '../services/agentProtocol';
import { claimJob, finishJob } from '../services/print.service';
import { AppError } from '../middleware/errorHandler';

const router = Router();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// A single expiring mailbox per branch lets a stateless API relay an administrator's
// test command. Removing the command at pickup prevents replay after a lost reply.
export async function httpAgentCommand(branch: string, event: string, data: unknown) {
  const id = randomUUID();
  const count = await prisma.$executeRaw`
    UPDATE print_agent_sessions SET command_id=${id}::uuid, deadline=now()+interval '14 seconds',
      command=${JSON.stringify({ id, event, data })}::jsonb, result=NULL
    WHERE branch_id=${branch}::uuid AND expires_at>now() AND (command_id IS NULL OR deadline<now())`;
  if (!count) throw new AppError('Branch print agent is offline or handling another test.', 409);
  try {
    for (let i = 0; i < 27; i++) {
      await wait(450);
      const session = await prisma.printAgentSession.findUnique({
        where: { branch_id: branch },
        select: { result: true, command_id: true },
      });
      if (session?.command_id !== id) break;
      const result = session.result as { ok: boolean; value: unknown; message?: string } | null;
      if (!result) continue;
      if (!result.ok) throw new AppError(result.message || 'Printer operation failed', 422);
      return result.value;
    }
    throw new AppError('Agent reply timed out. Check the paper before repeating a test.', 504);
  } finally {
    await prisma.$executeRaw`UPDATE print_agent_sessions SET command_id=NULL,command=NULL,result=NULL,deadline=NULL
      WHERE branch_id=${branch}::uuid AND command_id=${id}::uuid`;
  }
}

router.post('/:action', async (req, res, next) => {
  try {
    const branch = req.get('x-printer-branch') || '';
    if (
      !pollingAgents ||
      !validAgent(branch, req.get('authorization')?.replace(/^Bearer /, ''), req.socket.remoteAddress)
    )
      throw new AppError('Invalid print agent credentials or transport.', 401);
    const session = z.guid().parse(req.get('x-printer-session'));
    const action = req.params.action;
    if (action === 'sync') {
      const acquired = await prisma.$executeRaw`
        INSERT INTO print_agent_sessions(branch_id,session_id,expires_at)
        VALUES(${branch}::uuid,${session}::uuid,now()+interval '45 seconds')
        ON CONFLICT(branch_id) DO UPDATE SET session_id=excluded.session_id,expires_at=excluded.expires_at
        WHERE print_agent_sessions.session_id=excluded.session_id OR print_agent_sessions.expires_at<now()`;
      if (!acquired)
        throw new AppError('Another agent owns this branch. Waiting for its lease to expire.', 409);
      const command = await prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ command: unknown }[]>`
          SELECT command FROM print_agent_sessions WHERE branch_id=${branch}::uuid AND session_id=${session}::uuid
          AND command IS NOT NULL AND deadline>now() FOR UPDATE`;
        if (rows.length)
          await tx.$executeRaw`UPDATE print_agent_sessions SET command=NULL WHERE branch_id=${branch}::uuid`;
        return rows[0]?.command;
      });
      res.json({ ...(await agentBatch(branch)), command });
      return;
    }
    const active =
      await prisma.$executeRaw`UPDATE print_agent_sessions SET expires_at=now()+interval '45 seconds'
      WHERE branch_id=${branch}::uuid AND session_id=${session}::uuid AND expires_at>now()`;
    if (!active) throw new AppError('Agent lease expired. Synchronize again.', 409);
    switch (action) {
      case 'claim':
        res.json((await claimJob(z.guid().parse(req.body.id), branch)).attempt_count);
        return;
      case 'finish': {
        const { id, attempt, status, reason } = completion.parse(req.body);
        await finishJob(id, branch, attempt, status, reason);
        break;
      }
      case 'result': {
        const { id, reply } = z
          .object({
            id: z.guid(),
            reply: z.object({
              ok: z.boolean(),
              value: z
                .union([
                  z.string().max(1000),
                  z.array(z.object({ id: z.string().max(160), label: z.string().max(220) })).max(128),
                ])
                .optional(),
              message: z.string().max(500).optional(),
            }),
          })
          .parse(req.body);
        await prisma.$executeRaw`UPDATE print_agent_sessions SET result=${JSON.stringify(reply)}::jsonb
          WHERE branch_id=${branch}::uuid AND session_id=${session}::uuid AND command_id=${id}::uuid AND deadline>now()`;
        break;
      }
      case 'disconnect':
        await prisma.$executeRaw`UPDATE print_agent_sessions SET expires_at=now() WHERE branch_id=${branch}::uuid AND session_id=${session}::uuid`;
        break;
      default:
        throw new AppError('Unknown agent operation', 404);
    }
    res.json(true);
  } catch (error) {
    next(error);
  }
});
export default router;
