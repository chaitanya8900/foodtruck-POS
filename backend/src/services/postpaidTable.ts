import type { Prisma } from '@prisma/client';

export const openTicket = {
  billing_mode: 'POSTPAID',
  settled_bill_id: null,
  payment_status: 'PENDING',
  order_status: { not: 'CANCELLED' },
} satisfies Prisma.OrderWhereInput;

// Keep the entered number on the ticket. Compare digits so common display formats match.
export function mobileNumberKey(phone: string) {
  const digits = phone.replace(/\D/g, '');
  if (!phone.trim().startsWith('+') && /^[6-9]\d{9}$/.test(digits)) return '91' + digits;
  return digits;
}
