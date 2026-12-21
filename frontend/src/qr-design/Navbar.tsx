import { useState } from 'react';
import { Utensils } from 'lucide-react';

export interface NavbarProps {
  businessName: string;
  tableName?: string;
  tableQrRequired?: boolean;
  logoUrl?: string;
}

export default function Navbar({ businessName, tableName, tableQrRequired, logoUrl }: NavbarProps) {
  const [failedLogo, setFailedLogo] = useState<string>();
  return (
    <header className="qr-navbar bg-[#3A0A0F] border-b border-[#5B0F1B] px-4 py-3 flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        <div className="qr-navbar-icon w-9 h-9 rounded-xl bg-[#5B0F1B] text-white flex items-center justify-center shadow-md">
          {logoUrl && failedLogo !== logoUrl ? (
            <img src={logoUrl} alt="" className="h-full w-full object-contain" onError={() => setFailedLogo(logoUrl)} />
          ) : <Utensils className="w-5 h-5" aria-hidden="true" />}
        </div>
        <div>
          <h1 className="font-bold text-sm text-white leading-tight truncate max-w-[190px]">
            {businessName}
          </h1>
          <p className="text-[11px] text-white/95 font-semibold">{tableQrRequired ? 'Scan your table QR to order' : 'Self-Ordering Service'}</p>
        </div>
      </div>

      {tableName && (
        <div className="bg-[#EAD8C0] border border-[#EAD8C0] px-3 py-1 rounded-full text-xs font-bold text-[#3A0A0F] shadow-xs">
          {tableName}
        </div>
      )}
    </header>
  );
}
