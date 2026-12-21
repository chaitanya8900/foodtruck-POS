import { ArrowLeft, ArrowRight, Phone, ShoppingBag, UserRound, Utensils } from 'lucide-react';

export interface DetailsViewProps {
  hasOpenTableOrder: boolean;
  tableName: string;
  dineIn: boolean;
  isTableServiceFixed: boolean;
  back: () => void;
  serviceEnabled: boolean;
  pending: boolean;
  submitted: boolean;
  error: string;
  name: string;
  setName: (value: string) => void;
  phone: string;
  setPhone: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
}

export default function DetailsView({
  hasOpenTableOrder, tableName, dineIn, isTableServiceFixed, back, serviceEnabled, pending, submitted, error, name, setName, phone, setPhone, onSubmit
}: DetailsViewProps) {
  const ServiceIcon = dineIn ? Utensils : ShoppingBag;
  const field = 'w-full rounded-xl border border-[#DCCAB6] bg-white py-3 pl-11 pr-3 text-base text-[#3A0A0F] outline-none focus:border-[#5B0F1B] focus:ring-2 focus:ring-[#5B0F1B]/10';
  return <main className="mx-auto w-full max-w-md space-y-5 px-5 pb-10 pt-5 text-[#3A0A0F]">
    <button onClick={back} className="flex items-center gap-2 text-xs font-bold text-[#6B4F48]"><ArrowLeft size={15}/> {isTableServiceFixed ? 'Back to cart' : 'Change order type'}</button>
    <header><h2 className="text-3xl font-black tracking-tight">{hasOpenTableOrder ? 'Confirm your mobile number' : 'Your details'}</h2>
      {!hasOpenTableOrder && <p className="mt-1 text-sm text-[#6B4F48]">Who is this order for?</p>}</header>
    <form className="overflow-hidden rounded-3xl border border-[#EAD8C0] bg-[#FDF6EC] shadow-sm" onSubmit={onSubmit}>
      <div className="flex items-center gap-3 bg-[#3A0A0F] px-5 py-4 text-[#FDF6EC]">
        <ServiceIcon size={19}/><strong>{dineIn ? 'Dine-in' : 'Takeaway'}</strong>
        {dineIn && <span className="ml-auto text-sm">{tableName}</span>}
      </div>
      <div className="space-y-5 p-5">
        {!hasOpenTableOrder && <label className="block text-sm font-bold">Your name<span className="relative mt-2 block"><UserRound size={17} className="absolute left-4 top-4 text-[#866C60]"/><input className={field} required autoComplete="name" maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></span></label>}
        <label className="block text-sm font-bold">Phone number<span className="relative mt-2 block"><Phone size={17} className="absolute left-4 top-4 text-[#866C60]"/><input className={field} required aria-describedby="table-phone-hint" autoComplete="tel" type="tel" maxLength={24} value={phone} onChange={e=>setPhone(e.target.value)}/></span></label>
        <p id="table-phone-hint" className="text-sm text-[#6B4F48]">{hasOpenTableOrder
          ? 'Use the mobile number from the first order at this table.'
          : 'Only this mobile number can add items to this table until the bill is paid.'}</p>
        {!serviceEnabled && <p role="alert">Ordering for this service type is paused. Please contact staff.</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={!serviceEnabled || pending || submitted} className="flex w-full items-center justify-between rounded-xl bg-[#5B0F1B] px-4 py-3.5 text-sm font-bold text-white disabled:opacity-60">{pending ? 'Placing order…' : 'Confirm and place order'}<ArrowRight size={17}/></button>
      </div>
    </form>
  </main>;
}
