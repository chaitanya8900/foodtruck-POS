import { Socket, Server } from 'socket.io';
import { z } from 'zod';
import { agentBatch, completion } from '../services/agentProtocol';
import * as jobs from '../services/print.service';
import logger from '../utils/logger';

export function registerPrintAgentHandlers(io: Server, socket: Socket) {
  const branch = socket.data.printerBranch as string;
  const room = `printer:${branch}`;
  // One active agent owns the branch. A second installation may take over after disconnect.
  const active = () => {
    const members = io.sockets.adapter.rooms.get(room);
    if (members?.size && !members.has(socket.id))
      throw new Error('This branch already has an active print agent.');
  };
  const handle = (event: string, work: (request: any) => Promise<unknown>) => {
    socket.on(event, async (request, reply) => {
      if (typeof reply !== 'function') return;
      try {
        active();
        reply({ ok: true, value: await work(request) });
      } catch (error) {
        logger.warn({ event, branch, err: error }, 'Print agent operation declined');
        reply({ ok: false, message: 'Print request declined or claimed by another agent.' });
      }
    });
  };

  handle('print-agent:sync', async () => {
    await socket.join(room);
    return agentBatch(branch);
  });

  handle('print-agent:claim', async (request) => {
    const job = await jobs.claimJob(z.guid().parse(request.id), branch);
    return job.attempt_count;
  });
  handle('print-agent:finish', async (request) => {
    const data = completion.parse(request);
    await jobs.finishJob(data.id, branch, data.attempt, data.status, data.reason);
    io.to(`business:${branch}`).emit('print-job-update', { jobId: data.id, status: data.status });
  });
}
