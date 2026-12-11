import { useRef, useState } from 'react';
import { Banknote, CreditCard, Smartphone, Split } from 'lucide-react';
import { PaymentMethod } from '@/types';
import { formatCurrency } from '@/lib/utils';

const options = [
  {method:PaymentMethod.CASH, name:'Cash', Icon:Banknote},
  {method:PaymentMethod.UPI, name:'UPI', Icon:Smartphone},
  {method:PaymentMethod.CARD, name:'Card', Icon:CreditCard},
] as const;
const choices = [...options, {method:PaymentMethod.MULTI_PAY, name:'Multi-pay', Icon:Split}] as const;

function parsePaise(value: string) {
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return undefined;
  const paise = Math.round(Number(value) * 100);
  return paise <= 9999999999 ? paise : undefined;
}

export function useTenderSplit(total: number, method: PaymentMethod | null) {
  const [values, setValues] = useState<Record<string,string>>({});
  const [received, setReceived] = useState<Record<string,string>>({});
  const lines = options.map(({method}) => ({method, paise:parsePaise(values[method] ?? '') ?? 0}))
    .filter(line => line.paise > 0);
  const billPaise = Math.round(total * 100);
  const input = method ? received[method] ?? '' : '';
  const receivedPaise = input ? parsePaise(input) : undefined;
  const multi = method === PaymentMethod.MULTI_PAY;
  const remaining = multi
    ? billPaise - lines.reduce((sum, line) => sum + line.paise, 0)
    : billPaise - (receivedPaise ?? billPaise);
  const amountsValid = multi
    ? Object.values(values).every(value => !value || parsePaise(value) !== undefined)
    : !input || receivedPaise !== undefined;
  const valid = amountsValid && remaining <= 0 && (!multi || lines.length >= 2);
  const cash = multi ? parsePaise(values.CASH ?? '') ?? 0 : method === PaymentMethod.CASH ? receivedPaise ?? 0 : 0;
  const change = Math.min(cash, Math.max(0, -remaining));
  return {values, lines, remaining, change, valid, amountsValid, input, receivedPaise,
    reset:() => { setValues({}); setReceived({}); },
    setInput:(value:string) => { if (method) setReceived(previous => ({...previous, [method]:value})); },
    update:(method:string, value:string) => setValues(previous => ({...previous, [method]:value}))};
}

export default function TenderPicker({method, onChange, split, disabled, columns = 'xl:grid-cols-4'}: {
  method:PaymentMethod|null; onChange:(method:PaymentMethod)=>void;
  split:ReturnType<typeof useTenderSplit>; disabled?:boolean; columns?:'sm:grid-cols-4' | 'xl:grid-cols-4';
}) {
  const amountInputs = useRef<(HTMLInputElement | null)[]>([]);
  const label = method === PaymentMethod.CASH ? 'Enter cash received'
    : method === PaymentMethod.UPI ? 'Enter UPI amount received' : 'Enter card payment received';
  return <fieldset disabled={disabled} aria-label="Payment method" className="space-y-2">
    <div className={'grid grid-cols-2 gap-2 ' + columns}>
      {choices.map(({method:value,name,Icon}) => <button key={value} type="button"
        aria-pressed={value === method} onClick={() => onChange(value)}
        className={'flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-bold ' +
          (value === method ? 'border-[#5B0F1B] bg-[#5B0F1B] text-white' : 'border-[#EAD8C0] bg-white text-[#3A0A0F] hover:bg-[#FAF4F2]')}>
        <Icon size={16} aria-hidden="true"/>{name}
      </button>)}
    </div>
    {method === PaymentMethod.MULTI_PAY && <div className="rounded-xl border border-[#EAD8C0] bg-[#FAF4F2] p-3">
      <p className="mb-2 text-xs text-[#6B4F48]">Enter the amount collected by each method.</p>
      <div className="grid grid-cols-3 gap-2">{options.map(({method:value,name}, index) =>
        <label key={value} className="text-xs font-semibold">{name} (₹)
          <input inputMode="decimal" placeholder="0.00" value={split.values[value] ?? ''}
            autoFocus={index === 0}
            ref={input => { amountInputs.current[index] = input; }}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (!event.repeat) amountInputs.current[index + 1]?.focus();
            }}
            onChange={event => split.update(value, event.target.value)}
            className="mt-1 w-full rounded-lg border border-[#EAD8C0] bg-white p-2 text-sm tabular-nums"/>
        </label>)}</div>
    </div>}
    {method && method !== PaymentMethod.MULTI_PAY && <input aria-label={label} placeholder={label} inputMode="decimal" value={split.input}
        onChange={event => split.setInput(event.target.value)}
        className="h-10 w-full rounded-xl border border-[#EAD8C0] bg-white px-3 text-sm text-[#3A0A0F]"/>}
    {(method === PaymentMethod.MULTI_PAY || split.input) && <p aria-live="polite"
      className={'text-right text-xs font-semibold ' + (split.valid ? 'text-green-800' : 'text-red-700')}>
      {!split.amountsValid ? 'Enter a valid amount with up to two decimal places.'
        : split.remaining > 0 ? 'Remaining ' + formatCurrency(split.remaining / 100)
        : !split.valid ? 'Use two or more payment methods.'
        : [split.change > 0 && 'Cash change ' + formatCurrency(split.change / 100),
           -split.remaining > split.change && 'Extra received ' + formatCurrency((-split.remaining - split.change) / 100)]
          .filter(Boolean).join(' · ') || 'Fully paid'}
    </p>}
  </fieldset>;
}
