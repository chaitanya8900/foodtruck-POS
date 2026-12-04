import { Order } from '@/types';

export function PrepaidQrContact({ order, compact = false }: { order: Order; compact?: boolean }) {
  if (order.billing_mode !== 'PREPAID' || order.source !== 'QR' || order.paymentMethod !== 'PHONEPE') return null;
  const details = [order.customer_name, order.customer_phone].filter(Boolean);
  if (!details.length) return null;

  return (
    <p aria-label="Customer details" className={`break-words text-[#6B4F48] ${compact ? 'text-[11px] leading-tight' : 'text-sm'}`}>
      {details.join(' · ')}
    </p>
  );
}
