import pino from 'pino';

const deployed = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

// ORM errors may contain query arguments and request data. Retain diagnostic codes only.
function safeError(error: unknown) {
  if (!(error instanceof Error)) return { type: 'UnknownError' };
  const code = 'code' in error ? error.code : undefined;
  return { type: error.name, code: typeof code === 'string' ? code : undefined };
}

export const logger = pino({
  serializers: deployed ? { err: safeError, printErr: safeError, reason: safeError } : {},
  level: process.env.LOG_LEVEL || 'info',
  redact: ['password', 'password_hash', 'token', 'req.headers.authorization', 'req.headers.cookie', 'req.body.password', 'req.body.adminPassword', 'req.body.newAdmin.password', 'agentToken', 'req.headers["x-agent-token"]', 'req.headers["x-printer-session"]'],
  transport:
    !deployed
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'HH:MM:ss Z',
            ignore: 'pid,hostname'
          }
        }
      : undefined
});

export default logger;
