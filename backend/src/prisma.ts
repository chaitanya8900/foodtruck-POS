import { Prisma, PrismaClient } from '@prisma/client';

declare global {
  // allow global `var` declarations in dev to prevent hot reload multiple clients
  // eslint-disable-next-line no-var
  var prisma: PrismaClient | undefined;
}

function sessionPoolOptions(databaseUrl = process.env.DATABASE_URL): Pick<Prisma.PrismaClientOptions, 'datasources'> {
  if (!databaseUrl) return {};
  const url = new URL(databaseUrl);
  // Supabase session mode reserves a server connection for each Prisma connection.
  if (url.hostname.endsWith('.pooler.supabase.com') && (url.port || '5432') === '5432') {
    if (!url.searchParams.has('connection_limit')) url.searchParams.set('connection_limit', '5');
    if (!url.searchParams.has('connect_timeout')) url.searchParams.set('connect_timeout', '10');
    return { datasources: { db: { url: url.toString() } } };
  }
  return {};
}

export const prisma =
  global.prisma ||
  new PrismaClient({
    ...sessionPoolOptions(),
    log: process.env.NODE_ENV === 'production' || process.env.VERCEL ? [] : ['error', 'warn']
  });

if (process.env.NODE_ENV !== 'production') {
  global.prisma = prisma;
}

export default prisma;
