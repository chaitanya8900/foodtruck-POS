import { PrintJob } from './types';
import { Delivery, PrinterManager, UnknownDelivery } from './printer';

interface Channel {
  claim(id: string): Promise<number>;
  finish(
    id: string,
    attempt: number,
    status: Delivery | 'UNKNOWN' | 'FAILED',
    reason?: string,
  ): Promise<void>;
}
export class JobProcessor {
  constructor(
    private readonly printer: PrinterManager,
    private readonly channel: Channel,
    private readonly maxAttempts = 3,
    private readonly retryDelay = 1000,
  ) {}
  async execute(job: PrintJob) {
    // An acknowledged database claim always precedes the first byte sent to the device.
    const attempt = await this.channel.claim(job.id);
    let outcome: Delivery | 'UNKNOWN' | 'FAILED' = 'FAILED';
    let reason: string | undefined;
    for (let n = 1; n <= this.maxAttempts; n++) {
      try {
        outcome = await this.printer.print(job.documentType, job.data);
        reason = undefined;
        break;
      } catch (error) {
        reason = String(error instanceof Error ? error.message : error).slice(0, 500);
        if (error instanceof UnknownDelivery) {
          outcome = 'UNKNOWN';
          break;
        }
        if (n < this.maxAttempts) await new Promise((resolve) => setTimeout(resolve, this.retryDelay * n));
      }
    }
    // A lost acknowledgement leaves the claim for operator review, never automatic redelivery.
    await this.channel.finish(job.id, attempt, outcome, reason);
  }
}
