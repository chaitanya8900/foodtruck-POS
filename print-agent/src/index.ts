import { config, validateConfig } from './config';
import { PrinterManager } from './printer';
import { HttpAgent } from './http';
import { SocketClient } from './socket';

validateConfig();
const transport =
  process.env.AGENT_TRANSPORT || (new URL(config.backendUrl).protocol === 'https:' ? 'http' : 'socket');
const Agent = transport === 'http' ? HttpAgent : SocketClient;
const agent = new Agent(config, new PrinterManager(config));
agent.connect();
process.once('SIGTERM', () => agent.disconnect());
process.once('SIGINT', () => agent.disconnect());
