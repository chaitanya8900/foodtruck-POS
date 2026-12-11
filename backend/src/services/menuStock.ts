import prisma from '../prisma';

export function inStock(item: { is_available: boolean; unavailable_until: Date | null }) {
  return item.is_available || (item.unavailable_until !== null && item.unavailable_until <= new Date());
}

export async function stockUpdate(branch: string, available?: boolean, untilChanged = false) {
  if (available === undefined) return {};
  if (available || untilChanged) return { is_available: available, unavailable_until: null };

  const [row] = await prisma.$queryRaw<{ midnight: Date }[]>`
    SELECT (((CURRENT_TIMESTAMP AT TIME ZONE timezone)::date + 1)::timestamp AT TIME ZONE timezone) AS midnight
    FROM businesses WHERE id = ${branch}::uuid`;
  return { is_available: false, unavailable_until: row.midnight };
}
