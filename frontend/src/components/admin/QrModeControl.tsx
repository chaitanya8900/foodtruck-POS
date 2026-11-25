import { useState } from 'react';
import type { QrMode } from '@/types';

export default function QrModeControl({ mode, onChange, disabled }: {
  mode: QrMode; onChange: (mode: QrMode) => void; disabled?: boolean;
}) {
  const [choosing, setChoosing] = useState(false);
  function select(next: QrMode) {
    setChoosing(false);
    onChange(next);
  }
  return (
    <fieldset disabled={disabled} className="rounded-2xl border border-[#EAD8C0] bg-white p-4 mb-3 text-[#3A0A0F]">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold">QR menu availability</h3>
          <p className="text-xs mt-1 text-[#6B4F48]">{mode === 'open' ? 'Ordering follows branch operating hours.' : mode === 'browse' ? 'Customers can browse and order with staff.' : 'Customers see the closed sign.'}</p>
        </div>
        <button type="button" role="switch" aria-label="QR menu availability" aria-checked={mode === 'open'}
          onClick={() => mode === 'open' ? setChoosing(!choosing) : select('open')}
          className={`shrink-0 rounded-full p-1 w-12 transition-colors ${mode === 'open' ? 'bg-emerald-700' : 'bg-stone-500'}`}>
          <span className={`block h-5 w-5 rounded-full bg-white transition-transform ${mode === 'open' ? 'translate-x-5' : ''}`} />
        </button>
      </div>
      {(choosing || mode !== 'open') && (
        <div className="mt-3 grid gap-2 text-sm">
          {choosing && mode === 'open' && <p className="text-xs font-semibold">Choose a closure option to turn off ordering.</p>}
          {([['browse', 'Show menu, pause ordering'], ['closed', 'Hide menu and show closed sign']] as const).map(([value, label]) => (
            <label key={value} className="flex items-center gap-2 cursor-pointer">
              <input type="radio" name="qr-closure-mode" checked={mode === value} onChange={() => select(value)} />{label}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}
