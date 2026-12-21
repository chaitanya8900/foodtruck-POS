import { CheckCircle2, Clock, ArrowRight, CircleX } from 'lucide-react';
import { Order, OrderType, OrderStatus } from '@/types';
import { formatCurrency, formatTime } from '@/lib/utils';
import Button from '@/components/ui/Button';

export interface ConfirmationViewProps {
  order: Order | undefined;
  displayToken: string;
  displayReference: string;
  totalAmount: number;
  isPaid: boolean;
  hasToken: boolean;
  isConfirmed: boolean;
  isPayAtCounter: boolean;
  isTakeaway: boolean;
  itemsList: Order["items"];
  createdAt: string;
  orderMore: () => void;
  backToMenu: () => void;
}

export default function ConfirmationView({
  order, displayToken, displayReference, totalAmount, isPaid, hasToken, isConfirmed, isPayAtCounter, isTakeaway, itemsList, createdAt, orderMore, backToMenu
}: ConfirmationViewProps) {
  if (order?.billing_mode === 'POSTPAID') {
    const cancelled = order.orderStatus === OrderStatus.CANCELLED;
    const StatusIcon = cancelled ? CircleX : CheckCircle2;
    const dineIn = order.orderType === OrderType.DINE_IN;
    return <main className="mx-auto w-full max-w-md space-y-5 px-5 py-7 text-[#3A0A0F]">
      <section className="overflow-hidden rounded-3xl border border-[#EAD8C0] bg-[#FDF6EC] shadow-sm">
        <header className="bg-[#3A0A0F] px-6 py-7 text-center text-[#FDF6EC]">
          <StatusIcon size={36} strokeWidth={1.5} className="mx-auto mb-3 text-[#EAD8C0]"/>
          <h2 className="text-3xl font-black tracking-tight">{cancelled ? 'Order cancelled' : 'Order placed'}</h2>
          <p className="mt-2 text-sm text-[#EAD8C0]">{dineIn ? 'Dine-in' : 'Takeaway'}{dineIn && order.table?.tableName && ' · '+order.table.tableName}</p>
        </header>
        <div className="px-5 py-5">
          <h3 className="mb-2 font-bold">Your order</h3>
          <ul className="divide-y divide-[#EAD8C0]">
            {order.items.map(item=><li key={item.id} className="flex items-baseline gap-3 py-3 text-sm">
              <span className="font-bold text-[#7A5143]">{item.quantity}×</span>
              <span className="flex-1">{item.name}</span>
              <span className="font-semibold tabular-nums">{formatCurrency(item.totalPrice)}</span>
            </li>)}
          </ul>
          <div className="mt-2 flex items-center justify-between border-t border-dashed border-[#CDB59F] pt-4 font-bold">
            <span>Order total</span><span className="text-xl tabular-nums">{formatCurrency(order.grandTotal)}</span>
          </div>
        </div>
      </section>
      <Button className="w-full" onClick={backToMenu}>Back to menu</Button>
    </main>;
  }
  return (
    <div className="flex flex-col min-h-[calc(100vh-80px)] p-5 space-y-6 text-center max-w-md mx-auto w-full">
      {/* Status Graphic */}
      <div className="pt-6 flex flex-col items-center">
        {hasToken || isPaid || isConfirmed ? (
          <div className="w-20 h-20 rounded-full bg-[#DDF0E4] text-[#1F5A34] flex items-center justify-center shadow-lg shadow-[#1F5A34]/10 mb-4 animate-bounce">
            <CheckCircle2 className="w-12 h-12 stroke-[2.5]" />
          </div>
        ) : (
          <div className="w-20 h-20 rounded-full bg-[#FAF4F2] text-[#5B0F1B] flex items-center justify-center shadow-lg shadow-[#5B0F1B]/10 mb-4">
            <Clock className="w-12 h-12 stroke-[2.5]" />
          </div>
        )}

        <h2 className="text-2xl font-black text-[#3A0A0F] tracking-tight">
          {hasToken
            ? 'Order Confirmed!'
            : isPaid
            ? 'Payment Successful!'
            : isPayAtCounter
            ? 'Order Placed at Counter'
            : 'Order Received!'}
        </h2>

        <p className="text-xs text-[#6B4F48] mt-1 max-w-xs mx-auto leading-relaxed">
          {hasToken
            ? 'Your token is active and your food is being prepared in the kitchen.'
            : isPaid
            ? 'Payment verified! Your order is waiting for counter token issuance.'
            : 'Please proceed to the billing counter, share this reference number to pay, and collect your token.'}
        </p>
      </div>

      {/* Customer Token / Order Reference Box */}
      <div className="bg-[#FAF4F2] border-2 border-[#EAD8C0] rounded-3xl p-6 shadow-inner space-y-2">
        <span className="text-xs font-bold uppercase tracking-widest text-[#6B4F48]">
          {hasToken ? 'Your Token Number' : 'Order Reference'}
        </span>
        <div className="text-4xl font-black text-[#3A0A0F] font-mono tracking-tight">
          {hasToken ? displayToken : displayReference}
        </div>
        <p className="text-xs text-[#6B4F48] font-medium">
          {hasToken
            ? 'Please listen for this token number when picking up food'
            : isPaid
            ? 'Share this reference with the cashier to collect your token'
            : 'Share this order reference with the cashier at the counter'}
        </p>
        {!hasToken && (
          <div className="pt-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#EAD8C0]/50 text-[#3A0A0F] rounded-full text-[11px] font-bold animate-pulse">
              <Clock className="w-3.5 h-3.5" />
              {isPaid
                ? 'Payment received! Waiting for cashier to issue token...'
                : 'Waiting for counter payment confirmation...'}
            </span>
          </div>
        )}
      </div>

      {/* Order Details Card */}
      {order && (
        <div className="bg-[#FDF6EC] rounded-2xl border border-[#EAD8C0] p-4 text-left space-y-3 text-xs shadow-xs">
          <div className="flex items-center justify-between pb-2 border-b border-[#EAD8C0] font-bold text-[#3A0A0F]">
            <div className="flex items-center gap-2">
              <span>Order Summary</span>
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                  isTakeaway ? 'bg-[#EAD8C0] text-[#3A0A0F]' : 'bg-[#DDF0E4] text-[#1F5A34]'
                }`}
              >
                {isTakeaway ? 'Takeaway' : 'Dine-In'}
              </span>
            </div>
            <span className="font-mono text-[#6B4F48]">
              {formatTime(createdAt)}
            </span>
          </div>

          <div className="space-y-1.5 divide-y divide-[#EAD8C0]/40">
            {itemsList.map((item: any, idx: number) => {
              const itemName = item.name || item.item_name_snapshot || 'Item';
              const itemTotal = Number(
                item.totalPrice ?? item.line_total ??
                (Number(item.unitPrice ?? item.unit_price_snapshot ?? 0) * (item.quantity || 1))
              );
              const customSnapshot = item.customizations || item.customization_snapshot;
              return (
                <div key={idx} className="pt-1.5 space-y-0.5">
                  <div className="flex justify-between">
                    <span className="text-[#3A0A0F] font-semibold">
                      {item.quantity} × {itemName}
                    </span>
                    <span className="text-[#3A0A0F] font-bold font-mono">
                      {formatCurrency(itemTotal)}
                    </span>
                  </div>
                  {Array.isArray(customSnapshot) && customSnapshot.length > 0 && (
                    <p className="text-[11px] text-[#6B4F48] pl-4">
                      {customSnapshot.map((c: any) => c.optionName || c.option_name || c.name).join(', ')}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#EAD8C0] font-extrabold text-sm text-[#3A0A0F]">
            <span>Total Amount</span>
            <span className="text-[#3A0A0F] font-mono font-black">{formatCurrency(totalAmount)}</span>
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="pt-4 mt-auto space-y-3">
        <Button
          type="button"
          variant="primary"
          size="lg"
          rightIcon={<ArrowRight className="w-4 h-4 ml-1.5 shrink-0 inline-block" />}
          onClick={orderMore}
          className="w-full font-bold shadow-md shadow-[#3A0A0F]/20 flex items-center justify-center whitespace-nowrap"
        >
          Order More Items
        </Button>
      </div>
    </div>
  );
}
