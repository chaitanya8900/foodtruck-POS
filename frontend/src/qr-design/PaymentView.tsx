import { QrCode, Banknote, ArrowLeft, ArrowRight, Check, ShieldCheck } from 'lucide-react';
import { formatCurrency } from '@/lib/utils';
import type { OrderType, QrPaymentMethods, QrPaymentOption } from '@/types';

export interface PaymentViewProps {
  orderType: OrderType;
  paymentMethods: QrPaymentMethods;
  paymentOption: QrPaymentOption | null;
  setPaymentOption: (value: QrPaymentOption) => void;
  askName: boolean;
  askPhone: boolean;
  name: string;
  setName: (value: string) => void;
  phone: string;
  setPhone: (value: string) => void;
  subtotal: number;
  taxRate: number;
  tax: number;
  total: number;
  itemCount: number;
  detailsComplete: boolean;
  pending: boolean;
  backToService: () => void;
  handleSubmitOrder: () => void;
}

export default function PaymentView({
  orderType, paymentMethods, paymentOption, setPaymentOption, askName, askPhone, name, setName, phone, setPhone, subtotal, taxRate, tax, total, itemCount, detailsComplete, pending, backToService, handleSubmitOrder
}: PaymentViewProps) {
  return (
    <div className="flex flex-col min-h-[calc(100vh-100px)] p-4 space-y-6 pb-28">
      {/* Back button */}
      <button
        onClick={backToService}
        className="flex items-center gap-1.5 text-xs font-bold text-[#3A0A0F] hover:text-[#5B0F1B] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Change Order Type ({((orderType || '').toString().toUpperCase().includes('DINE')) ? 'Dine-In' : 'Takeaway'})</span>
      </button>

      <div className="space-y-1">
        <h2 className="text-2xl font-black text-[#3A0A0F] tracking-tight">Select Payment Method</h2>
        {paymentOption ? (
          <p className="text-xs text-[#6B4F48]">
            {paymentMethods.online_upi ? 'Fast, contactless payments powered by secure UPI' : 'Pay for your order at the counter.'}
          </p>
        ) : (
          <p role="status" className="text-sm font-semibold text-red-700">QR payments are unavailable. Please contact staff to place your order.</p>
        )}
      </div>

      {/* Payment Options Cards */}
      <div className="space-y-3 pt-2">
        {/* Option 1: Pay Online (UPI / PhonePe) */}
        <button
          type="button"
          disabled={!paymentMethods.online_upi}
          aria-pressed={paymentOption === 'online_upi'}
          onClick={() => setPaymentOption('online_upi')}
          className={`w-full p-5 rounded-2xl border-2 text-left transition-all flex items-center gap-4 relative disabled:grayscale disabled:opacity-60 disabled:cursor-not-allowed ${
            paymentOption === 'online_upi'
              ? 'border-[#3A0A0F] bg-[#FAF4F2] shadow-md ring-2 ring-[#3A0A0F]/20'
              : 'border-[#EAD8C0] bg-[#FDF6EC] hover:border-[#3A0A0F]/40'
          }`}
        >
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
              paymentOption === 'online_upi'
                ? 'bg-[#3A0A0F] text-white shadow-md shadow-[#3A0A0F]/20'
                : 'bg-[#EAD8C0]/50 text-[#3A0A0F]'
            }`}
          >
            <QrCode className="w-6 h-6" />
          </div>

          <div className="flex-1">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-sm text-[#3A0A0F]">Pay Online (UPI)</h3>
              <span className="bg-[#EAD8C0] text-[#3A0A0F] text-[10px] font-bold px-2 py-0.5 rounded-full">
                PhonePe
              </span>
            </div>
            <p className="text-xs text-[#6B4F48] mt-0.5">
              {paymentMethods.online_upi ? 'Instant GPay, PhonePe, Paytm, BHIM UPI' : 'Currently unavailable'}
            </p>
          </div>

          {paymentOption === 'online_upi' && (
            <div className="w-5 h-5 rounded-full bg-[#3A0A0F] text-white flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </div>
          )}
        </button>

        {(askName || askPhone) && (
          <div className="space-y-3 rounded-xl border border-[#EAD8C0] bg-[#FDF6EC] p-4">
            {askName && <input aria-label="Customer name" placeholder="Please enter your name"
              autoComplete="name" required maxLength={100} value={name} onChange={event => setName(event.target.value)}
              className="block w-full rounded-lg border border-[#EAD8C0] bg-white p-3 text-sm text-[#3A0A0F]" />}
            {askPhone && <input aria-label="Phone number" placeholder="Enter a valid phone number"
              type="tel" autoComplete="tel" required maxLength={24} value={phone} onChange={event => setPhone(event.target.value)}
              className="block w-full rounded-lg border border-[#EAD8C0] bg-white p-3 text-sm text-[#3A0A0F]" />}
          </div>
        )}

        {/* Option 2: Pay at Counter */}
        <button
          type="button"
          disabled={!paymentMethods.pay_at_counter}
          aria-pressed={paymentOption === 'pay_at_counter'}
          onClick={() => setPaymentOption('pay_at_counter')}
          className={`w-full p-5 rounded-2xl border-2 text-left transition-all flex items-center gap-4 relative disabled:grayscale disabled:opacity-60 disabled:cursor-not-allowed ${
            paymentOption === 'pay_at_counter'
              ? 'border-[#3A0A0F] bg-[#FAF4F2] shadow-md ring-2 ring-[#3A0A0F]/20'
              : 'border-[#EAD8C0] bg-[#FDF6EC] hover:border-[#3A0A0F]/40'
          }`}
        >
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
              paymentOption === 'pay_at_counter'
                ? 'bg-[#5B0F1B] text-white shadow-md shadow-[#5B0F1B]/20'
                : 'bg-[#EAD8C0]/50 text-[#3A0A0F]'
            }`}
          >
            <Banknote className="w-6 h-6" />
          </div>

          <div className="flex-1">
            <h3 className="font-bold text-sm text-[#3A0A0F]">Pay at Counter</h3>
            <p className="text-xs text-[#6B4F48] mt-0.5">
              {paymentMethods.pay_at_counter ? 'Place your order now and pay at the billing counter' : 'Currently unavailable'}
            </p>
          </div>

          {paymentOption === 'pay_at_counter' && (
            <div className="w-5 h-5 rounded-full bg-[#3A0A0F] text-white flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </div>
          )}
        </button>
      </div>

      {/* Order Summary box */}
      <div className="bg-[#FDF6EC] p-4 rounded-2xl border border-[#EAD8C0] space-y-2 text-xs">
        <h4 className="font-bold text-[#3A0A0F] pb-1 border-b border-[#EAD8C0]">Order Summary</h4>
        <div className="flex justify-between text-[#6B4F48]">
          <span>Service Type</span>
          <span className="font-bold capitalize text-[#3A0A0F]">
            {((orderType || '').toString().toUpperCase().includes('DINE')) ? 'Dine-In' : 'Takeaway'}
          </span>
        </div>
        <div className="flex justify-between text-[#6B4F48]">
          <span>Items ({itemCount})</span>
          <span className="font-semibold text-[#3A0A0F]">{formatCurrency(subtotal)}</span>
        </div>
        <div className="flex justify-between text-[#6B4F48]">
          <span>GST / Taxes ({taxRate}%)</span>
          <span className="font-semibold text-[#3A0A0F] font-mono">{formatCurrency(tax)}</span>
        </div>
        <div className="flex justify-between pt-2 border-t border-[#EAD8C0] text-base font-black text-[#3A0A0F]">
          <span>Total Payable</span>
          <span className="text-[#3A0A0F] font-mono font-black">{formatCurrency(total)}</span>
        </div>
      </div>

      <div className="flex items-center justify-center gap-1.5 text-xs text-[#6B4F48]">
        <ShieldCheck className="w-4 h-4 text-[#1F5A34]" />
        <span>100% Safe & Secure Encryption</span>
      </div>

      {/* Always Floating Bottom Pay Now / Confirm Button */}
      <div className="fixed bottom-0 inset-x-0 max-w-md mx-auto p-4 z-40 bg-gradient-to-t from-[#F8EFE6] via-[#F8EFE6]/95 to-transparent pt-6 pointer-events-none">
        <div className="pointer-events-auto">
          <button
            type="button"
            onClick={handleSubmitOrder}
            disabled={pending || !detailsComplete}
            className="w-full bg-[#3A0A0F] hover:bg-[#5B0F1B] active:scale-[0.98] disabled:bg-stone-400 disabled:cursor-not-allowed text-white p-4 rounded-2xl shadow-2xl flex items-center justify-between transition-all border border-white/10"
          >
            <div className="text-left">
              <p className="text-[10px] text-white/80 font-bold uppercase tracking-wider">
                {!paymentOption ? 'Order total' : paymentOption === 'online_upi' ? 'Pay Via UPI' : 'Pay at Counter'}
              </p>
              <p className="text-lg font-black text-white font-mono leading-tight">{formatCurrency(total)}</p>
            </div>
            <div className="flex items-center gap-1.5 bg-white/15 px-4 py-2 rounded-xl text-sm font-bold text-white tracking-wide border border-white/20">
              {pending ? (
                <span>Placing order...</span>
              ) : !paymentOption ? (
                <span>Unavailable</span>
              ) : paymentOption === 'online_upi' ? (
                <>
                  <span>Pay Now</span>
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </>
              ) : (
                <>
                  <span>Confirm Order</span>
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </>
              )}
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
