import { isDeployment } from './credentials';

const trustedOrigins = new Set([
  ...(process.env.CORS_ORIGIN || '').split(','),
  process.env.FRONTEND_URL, process.env.PUBLIC_URL,
  ...[process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL].filter(Boolean).map(host => 'https://' + host)
].filter((value): value is string => Boolean(value?.trim())).map(value => new URL(value.trim()).origin));

export function isTrustedOrigin(origin: string) {
  if (trustedOrigins.has(origin)) return true;
  if (isDeployment) return false;
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && /^(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(url.hostname);
  } catch {
    return false;
  }
}
