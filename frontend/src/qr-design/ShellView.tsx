import type React from 'react';
import type { OrderingStatus } from '@/types';
import { Clock, AlertCircle } from 'lucide-react';

export interface ShellViewProps {
  header: React.ReactNode;
  children: React.ReactNode;
  orderingStatus?: OrderingStatus | null;
  topBarHeight: number;
  topBarRef: React.RefObject<HTMLDivElement>;
}

export default function ShellView({ header, children, orderingStatus, topBarHeight, topBarRef }: ShellViewProps) {
  return (
    <div
      className="qr-shell min-h-screen bg-[#F8EFE6] flex flex-col max-w-md mx-auto shadow-2xl relative font-sans"
      style={{ '--customer-top-offset': `${topBarHeight}px` } as React.CSSProperties}
    >
      {/* Top Mobile Sticky Container: Branding Header + Operating Status Alert Banner */}
      <div ref={topBarRef} className="sticky top-0 z-30 shadow-md">
        {/* Top Mobile Branding Header */}
        {header}

        {/* Operating Status Alert Banner (Always visible at top of screen, never scrolls off) */}
        {orderingStatus && !orderingStatus.isOpen && (
          <div
            className={`px-4 py-2.5 text-xs font-medium flex items-center gap-2 border-b transition-all shadow-inner ${
              orderingStatus.reason === 'BEFORE_HOURS'
                ? 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]'
                : 'bg-[#FBE8E8] text-[#8C232C] border-[#F5C2C7]'
            }`}
          >
            {orderingStatus.reason === 'BEFORE_HOURS' ? (
              <Clock className="w-4 h-4 shrink-0 text-[#B45309]" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-[#8C232C]" />
            )}
            <span className="leading-snug">{orderingStatus.bannerText}</span>
          </div>
        )}
      </div>

      {/* Main Screen Content */}
      <main className="flex-1 pb-20">
        {children}
      </main>

      {/* Minimal Footer */}
      <footer className="text-center py-4 text-xs text-[#6B4F48] border-t border-[#EAD8C0] bg-[#FDF6EC]">
        <p>Powered by Restaurant Smart POS</p>
      </footer>
    </div>
  );
}
