import { randomBytes } from 'crypto';

const production = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
const sampleSecret = 'your-super-secret-jwt-key-food-truck-pos-2024';
const configuredSecret = process.env.JWT_SECRET === sampleSecret ? undefined : process.env.JWT_SECRET;
if (production && (!configuredSecret || configuredSecret.trim().length < 32)) {
  throw new Error('Configure JWT_SECRET with at least 32 random characters before deployment.');
}

// A local process without configuration issues sessions valid only until restart.
export const jwtSecret = configuredSecret || randomBytes(32).toString('hex');
export const isDeployment = production;

export function matchesAccountVersion(token: { accountVersion?: number; iat?: number }, updatedAt: Date) {
  if (token.accountVersion !== undefined) return token.accountVersion === updatedAt.getTime();
  return (token.iat ?? 0) >= Math.floor(updatedAt.getTime() / 1000);
}
