import { ShieldAlert, Store, RefreshCw } from 'lucide-react';

export type RestrictionViewProps = { kind: 'closed' } | { kind: 'suspended'; refresh: () => void };

export default function RestrictionView(props: RestrictionViewProps) {
  if (props.kind === 'closed') return (
        <main className="qr-closed-page mx-auto w-full max-w-md shadow-2xl">
          <section className="qr-door-sign">
            <h1>Online Ordering closed temporarily</h1>
            <p>Contact staff to order manually.</p>
          </section>
        </main>
  );
  const { refresh } = props;
  return <>
        {/* Center Mobile Restriction Card */}
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-16 h-16 rounded-3xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B] shadow-sm mb-5">
            <ShieldAlert className="w-8 h-8 text-[#5B0F1B]" />
          </div>

          <h2 className="text-xl font-black text-[#3A0A0F] tracking-tight mb-2">
            Self-Ordering Restricted
          </h2>

          <div className="bg-[#FAF4F2] border border-[#EAD8C0] rounded-2xl p-4 my-3 text-center shadow-sm w-full">
            <p className="text-sm font-black text-[#5B0F1B] leading-snug">
              "QR Self ordering is temporarily restricted, contact staff to place orders manually"
            </p>
          </div>

          <p className="text-xs text-[#7A5B51] font-medium leading-relaxed max-w-xs mt-2 mb-6">
            Mobile ordering is temporarily restricted for this outlet. Please speak directly with our service staff or visit the counter to view the menu and place your order.
          </p>

          <div className="w-full space-y-2.5">
            <div className="p-3.5 rounded-xl bg-white border border-[#EAD8C0] flex items-center justify-center gap-2 text-xs font-bold text-[#3A0A0F] shadow-xs">
              <Store className="w-4 h-4 text-[#5B0F1B]" />
              <span>Please Order with Counter Staff</span>
            </div>

            <button
              onClick={refresh}
              className="w-full py-2.5 rounded-xl bg-white hover:bg-[#FAF4F2] border border-[#D5C2B1] text-xs font-bold text-[#3A0A0F] flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#5B0F1B]" />
              <span>Tap to Check Status</span>
            </button>
          </div>
        </div>

        {/* Minimal Footer */}
        <footer className="text-center py-4 text-xs text-[#6B4F48] border-t border-[#EAD8C0] bg-[#FDF6EC]">
          <p>Powered by Restaurant Smart POS</p>
        </footer>
  </>;
}
