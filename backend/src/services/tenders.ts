import { PaymentMethod, Prisma } from '@prisma/client';
import { z } from 'zod';
import { ValidationError } from '../middleware/errorHandler';

export const collectionMethod = z.enum(['CASH', 'UPI', 'CARD', 'MULTI_PAY']);
export type CollectionMethod = z.infer<typeof collectionMethod>;
export const splitSchema = z.array(z.object({
  method: z.enum(['CASH', 'UPI', 'CARD']),
  paise: z.number().int().positive().max(9999999999),
})).min(2).max(3).optional();
export type Split = z.infer<typeof splitSchema>;

export const receivedPaiseSchema = z.number().int().nonnegative().max(9999999999).optional();

export function paymentLines(method: PaymentMethod, total: Prisma.Decimal, split: Split, receivedPaise?: number) {
  if (method !== 'MULTI_PAY') {
    if (split) throw new ValidationError('Choose Multi-pay to enter a payment split.');
    const received = receivedPaise === undefined ? total : new Prisma.Decimal(receivedPaise).div(100);
    if (received.lessThan(total)) throw new ValidationError('The amount received must cover the bill.');
    return [{payment_method: method, amount: method === 'CASH' ? total : received}];
  }
  if (!split || split.length < 2 || new Set(split.map(line => line.method)).size !== split.length) {
    throw new ValidationError('Use at least two different payment methods.');
  }
  const excess = split.reduce((sum, line) => sum + line.paise, 0) - total.times(100).toNumber();
  if (excess < 0) throw new ValidationError('The combined payment must cover the bill.');
  return split.map(line => ({
    payment_method: line.method,
    amount: new Prisma.Decimal(line.method === 'CASH' ? Math.max(0, line.paise - excess) : line.paise).div(100),
  }));
}
