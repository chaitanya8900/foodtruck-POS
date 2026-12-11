import { Fragment, useId, useState } from 'react';
import { Dialog } from '@headlessui/react';
import { Check, ChevronDown, X } from 'lucide-react';

interface CheckoutPickerProps {
  label: string;
  placeholder: string;
  value: string;
  options: { value: string; label: string; disabled: boolean; group?: string; openOrders?: number }[];
  onSelect: (value: string) => void;
}

export default function CheckoutPicker({ label, placeholder, value, options, onSelect }: CheckoutPickerProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const selected = options.find(option => option.value === value);

  return (
    <div className="min-w-0 text-xs font-bold text-[#6B4F48]">
      <label htmlFor={id}>{label}</label>
      <button id={id} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}
        className="mt-1 flex w-full items-center justify-between gap-2 rounded-xl border border-[#EAD8C0] bg-white p-2 text-left">
        <span className="truncate">{selected?.group ? selected.group + ' · ' + selected.label : selected?.label || placeholder}</span>
        <ChevronDown size={14} className="shrink-0" />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} className="relative z-[100]">
        <div className="fixed inset-0 bg-[#3A0A0F]/60 backdrop-blur-sm" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <Dialog.Panel className="flex max-h-[85dvh] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-[#EAD8C0] bg-[#FDF6EC] text-[#3A0A0F] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#EAD8C0] px-5 py-3">
              <Dialog.Title className="text-lg font-bold">Select {label.toLowerCase()}</Dialog.Title>
              <button type="button" aria-label="Close" className="rounded-lg p-2 hover:bg-[#F8EFE6]" onClick={() => setOpen(false)}><X size={18} /></button>
            </div>
            <div className="space-y-2 overflow-y-auto p-4">
              {options.length === 0 && <p>No options available.</p>}
              {options.map((option,index) => <Fragment key={option.value}>
                {option.group && option.group !== options[index-1]?.group && <h3 className="pt-2 text-sm font-bold">{option.group}</h3>}
                <button type="button" key={option.value} disabled={option.disabled} aria-pressed={option.value === value}
                  onClick={() => { onSelect(option.value); setOpen(false); }}
                  className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-base font-semibold enabled:hover:border-[#5B0F1B] aria-pressed:border-[#5B0F1B] disabled:opacity-50 ${
                    option.openOrders ? 'border-[#5B0F1B] bg-[#5B0F1B] text-white'
                      : 'border-[#EAD8C0] bg-white aria-pressed:bg-[#F8EFE6]'
                  }`}>
                  <span className="break-words">{option.label}</span>
                  {option.openOrders !== undefined && <span className="ml-auto shrink-0 text-sm">{option.openOrders ? `${option.openOrders} open ${option.openOrders === 1 ? 'order' : 'orders'}` : 'Available'}</span>}
                  {option.value === value && <Check size={18} className="shrink-0" />}
                </button>
              </Fragment>)}
            </div>
          </Dialog.Panel>
        </div>
      </Dialog>
    </div>
  );
}
