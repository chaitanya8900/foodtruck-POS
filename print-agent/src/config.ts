import dotenv from 'dotenv';
import path from 'path';
import { PrinterType } from './types';
import { logger } from './logger';

// Load .env from current directory or project root
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export interface AppConfig {
  backendUrl: string;
  agentToken: string;
  businessId: string;
  printerType: PrinterType;
  printerIp: string;
  printerPort: number;
  paperWidth: number;
  reconnectInterval: number;
  maxRetryAttempts: number;
  heartbeatInterval: number;
  logLevel: string;
}

function parsePrinterType(val: string | undefined): PrinterType {
  const normalized = (val || '').toLowerCase().trim();
  if (normalized === 'network' || normalized.startsWith('network')) return 'network';
  if (normalized === 'usb') return 'usb';
  if (normalized === 'console') return 'console';
  return 'console'; // Safe default
}

function parseNumber(val: string | undefined, defaultVal: number): number {
  if (!val) return defaultVal;
  const parsed = parseInt(val, 10);
  return Number.isNaN(parsed) ? defaultVal : parsed;
}

export const config: AppConfig = {
  backendUrl: process.env.BACKEND_URL || 'http://localhost:5000',
  agentToken: process.env.AGENT_TOKEN || '',
  businessId: process.env.BUSINESS_ID || '',
  printerType: parsePrinterType(process.env.PRINTER_TYPE),
  printerIp: process.env.PRINTER_IP || '192.168.1.100',
  printerPort: parseNumber(process.env.PRINTER_PORT, 9100),
  paperWidth: parseNumber(process.env.PAPER_WIDTH, 80),
  reconnectInterval: parseNumber(process.env.RECONNECT_INTERVAL, 5000),
  maxRetryAttempts: parseNumber(process.env.MAX_RETRY_ATTEMPTS, 3),
  heartbeatInterval: parseNumber(process.env.HEARTBEAT_INTERVAL, 30000),
  logLevel: process.env.LOG_LEVEL || 'info',
};

export function validateConfig(): void {
  const log = logger.child({ module: 'Config' });

  const backend = new URL(config.backendUrl);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(backend.hostname);
  if (!['https:', 'http:'].includes(backend.protocol) || backend.username || backend.password ||
      (process.env.NODE_ENV === 'production' && backend.protocol === 'http:' && !loopback)) {
    throw new Error('Configure an HTTPS backend URL for a remote production print agent.');
  }

  log.info(
    {
      backendUrl: backend.origin,
      printerType: config.printerType,
      paperWidth: config.paperWidth,
      printerIp: config.printerType === 'network' ? config.printerIp : undefined,
      printerPort: config.printerType === 'network' ? config.printerPort : undefined,
      businessId: config.businessId || '(not set)',
    },
    'Loaded configuration'
  );

  if (!config.agentToken || !/^[0-9a-f-]{36}$/i.test(config.businessId)) {
    throw new Error('Set BUSINESS_ID to the branch UUID and AGENT_TOKEN to its assigned secret.');
  }
  if (![58,80].includes(config.paperWidth) || config.maxRetryAttempts < 1 || config.maxRetryAttempts > 5 ||
      config.printerPort < 1 || config.printerPort > 65535) throw new Error('Invalid paper width, port or retry limit.');
}

export default config;
