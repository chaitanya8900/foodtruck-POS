import type { Prisma } from '@prisma/client';

// Postpaid kitchen tickets have no bill number. Settlement creates one numbered sale for the table.
export const recordedOrders = {
  settled_bill_id: null,
  NOT: { billing_mode: 'POSTPAID', order_number: null },
} satisfies Prisma.OrderWhereInput;
