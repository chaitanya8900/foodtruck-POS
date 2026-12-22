import { randomUUID } from 'node:crypto';
import { AppConfig } from './config';
import { PrinterManager, Delivery, discoverUsb } from './printer';
import { JobProcessor } from './jobProcessor';
import { logger } from './logger';

export class HttpAgent {
  private readonly session = randomUUID();
  private readonly processor: JobProcessor;
  private running = false;
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly config: AppConfig,
    private readonly printer: PrinterManager,
  ) {
    this.processor = new JobProcessor(printer, this, config.maxRetryAttempts);
  }
  private async request(action: string, body: unknown = {}) {
    const url = new URL('/api/print-agent/' + action, this.config.backendUrl);
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + this.config.agentToken,
        'X-Printer-Branch': this.config.businessId,
        'X-Printer-Session': this.session,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
    const result = (await response.json()) as any;
    if (!response.ok) throw new Error(result.message || 'Agent request failed (' + response.status + ')');
    return result;
  }
  claim(id: string): Promise<number> {
    return this.request('claim', { id });
  }
  finish(id: string, attempt: number, status: Delivery | 'UNKNOWN' | 'FAILED', reason?: string) {
    return this.request('finish', { id, attempt, status, reason });
  }
  private async sync() {
    try {
      const { jobs, config, command } = await this.request('sync');
      this.printer.configure(config);
      if (command && this.running) {
        let reply;
        try {
          const draft = command.data.config;
          const value =
            command.event === 'printer:usb'
              ? discoverUsb()
              : command.event === 'printer:probe'
                ? await this.printer.probe(draft)
                : await this.printer.testPrint(command.data.target, draft);
          reply = { ok: true, value };
        } catch (error) {
          reply = { ok: false, message: String(error).slice(0, 500) };
        }
        await this.request('result', { id: command.id, reply });
      }
      for (const job of jobs) {
        if (!this.running) break;
        try {
          await this.processor.execute(job);
        } catch (err) {
          logger.warn({ err, job: job.id }, 'Print claim or acknowledgement failed');
        }
      }
    } catch (err) {
      logger.warn({ err }, 'HTTP print agent synchronization failed');
    } finally {
      if (this.running)
        this.timer = setTimeout(
          () => this.sync(),
          Math.min(5000, Math.max(1000, this.config.reconnectInterval)),
        );
    }
  }
  connect() {
    this.running = true;
    void this.sync();
  }
  async disconnect() {
    this.running = false;
    clearTimeout(this.timer);
    try {
      await this.request('disconnect');
    } catch {
      /* lease also expires on loss of power */
    }
  }
}
