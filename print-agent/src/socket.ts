import { io } from 'socket.io-client';
import { AppConfig } from './config';
import { PrinterManager, discoverUsb, Delivery } from './printer';
import { JobProcessor } from './jobProcessor';
import { PrintJob } from './types';
import { logger } from './logger';

export class SocketClient {
  private readonly socket;
  private readonly processor;
  private timer?: NodeJS.Timeout;
  private busy = false;
  private again = false;
  constructor(
    private readonly config: AppConfig,
    private readonly printer: PrinterManager,
  ) {
    this.socket = io(config.backendUrl, {
      autoConnect: false,
      auth: {
        protocol: 2,
        clientType: 'PRINT_AGENT',
        businessId: config.businessId,
        token: config.agentToken,
      },
      transports: ['websocket', 'polling'],
    });
    this.processor = new JobProcessor(printer, this, config.maxRetryAttempts);
  }
  private async request(event: string, data: unknown) {
    if (!this.socket.connected) throw new Error('Print agent offline');
    const reply = await this.socket.timeout(10000).emitWithAck(event, data);
    if (!reply.ok) throw new Error(reply.message);
    return reply.value;
  }
  claim(id: string): Promise<number> {
    return this.request('print-agent:claim', { id });
  }
  finish(id: string, attempt: number, status: Delivery | 'FAILED' | 'UNKNOWN', reason?: string) {
    return this.request('print-agent:finish', { id, attempt, status, reason });
  }
  private async sync() {
    if (!this.socket.connected) return;
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    try {
      const batch = await this.request('print-agent:sync', {});
      this.printer.configure(batch.config);
      for (const job of batch.jobs as PrintJob[]) {
        if (!this.socket.connected) break;
        try {
          await this.processor.execute(job);
        } catch (err) {
          logger.warn({ err, job: job.id }, 'Print claim or acknowledgement failed');
        }
      }
    } catch (err) {
      logger.warn({ err }, 'Printer synchronization failed');
    } finally {
      this.busy = false;
      if (this.again) {
        this.again = false;
        setImmediate(() => this.sync());
      }
    }
  }
  connect() {
    this.socket.on('connect', () => this.sync());
    this.socket.on('connect_error', (err) =>
      logger.warn({ message: err.message }, 'Agent connection rejected'),
    );
    this.socket.on('print-agent:new-jobs-available', () => this.sync());
    this.socket.on('printer:config-updated', () => this.sync());
    this.socket.on('printer:usb', (_data, reply) => {
      try {
        reply({ ok: true, value: discoverUsb() });
      } catch (err) {
        reply({ ok: false, message: String(err) });
      }
    });
    this.socket.on('printer:probe', async (data, reply) => {
      if (this.busy) {
        reply({ ok: false, message: 'Agent busy. Try again shortly.' });
        return;
      }
      this.busy = true;
      try {
        reply({ ok: true, value: await this.printer.probe(data.config) });
      } catch (err) {
        reply({ ok: false, message: String(err) });
      } finally {
        this.busy = false;
        void this.sync();
      }
    });
    this.socket.on('test-print', async (data, reply) => {
      if (this.busy) {
        reply({ ok: false, message: 'Agent busy. Try the test again when the queue is idle.' });
        return;
      }
      this.busy = true;
      try {
        reply({ ok: true, value: await this.printer.testPrint(data.target, data.config) });
      } catch (err) {
        reply({ ok: false, message: String(err) });
      } finally {
        this.busy = false;
        void this.sync();
      }
    });
    this.timer = setInterval(() => this.sync(), Math.max(1000, this.config.reconnectInterval));
    this.socket.connect();
  }
  disconnect() {
    clearInterval(this.timer);
    this.socket.disconnect();
  }
}
