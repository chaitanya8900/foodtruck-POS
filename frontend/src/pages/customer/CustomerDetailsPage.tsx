import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Phone, ShoppingBag, UserRound, Utensils } from 'lucide-react';
import publicApi from '@/api/public';
import useCartStore from '@/store/cart';
import { OrderingStatus, OrderType } from '@/types';

export default function CustomerDetailsPage() {
  const {qrToken} = useParams();
  const root = '/order/t/' + qrToken;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const choice = useLocation().state?.orderType;
  const {billingMode, dineInEnabled, takeawayEnabled, orderingStatus, tableOrderType, hasOpenTableOrder, tableInfo} = useOutletContext<{
    tableOrderType?:OrderType|null; hasOpenTableOrder:boolean; billingMode:string; dineInEnabled:boolean; takeawayEnabled:boolean; orderingStatus?:OrderingStatus; tableInfo:{tableName:string}
  }>();
  const cart = useCartStore();
  const [requestId] = useState(() => crypto.randomUUID());
  const [name,setName] = useState('');
  const [phone,setPhone] = useState('');
  const [error,setError] = useState('');
  const type = tableOrderType ?? choice;
  const dineIn = type === OrderType.DINE_IN;
  const ServiceIcon = dineIn ? Utensils : ShoppingBag;
  const submit = useMutation({
    mutationFn: publicApi.createQROrder,
    onSuccess: ({order}) => navigate(root + '/confirmation/' + order.id,{replace:true,state:{order}}),
    onSettled: () => { void queryClient.invalidateQueries({queryKey:['publicTable',qrToken]}); },
    onError: (err:any) => setError(err.response?.data?.message || 'Could not place your order. Please try again.')
  });
  useEffect(() => {
    void queryClient.invalidateQueries({queryKey:['publicTable',qrToken]});
  }, [queryClient, qrToken]);
  useEffect(() => {window.scrollTo(0,0);}, []);
  if (!cart.items.length || orderingStatus?.isOpen === false) return <Navigate replace to={root+'/cart'} />;
  const serviceEnabled = dineIn ? dineInEnabled : type === OrderType.TAKEAWAY && takeawayEnabled;
  if (billingMode !== 'POSTPAID' || (!tableOrderType && !serviceEnabled))
    return <Navigate replace to={root+'/order-type'} />;
  const field = 'w-full rounded-xl border border-[#DCCAB6] bg-white py-3 pl-11 pr-3 text-base text-[#3A0A0F] outline-none focus:border-[#5B0F1B] focus:ring-2 focus:ring-[#5B0F1B]/10';
  return <main className="mx-auto w-full max-w-md space-y-5 px-5 pb-10 pt-5 text-[#3A0A0F]">
    <button onClick={()=>navigate(root+(tableOrderType?'/cart':'/order-type'))} className="flex items-center gap-2 text-xs font-bold text-[#6B4F48]"><ArrowLeft size={15}/> {tableOrderType ? 'Back to cart' : 'Change order type'}</button>
    <header><h2 className="text-3xl font-black tracking-tight">{hasOpenTableOrder ? 'Confirm your mobile number' : 'Your details'}</h2>
      {!hasOpenTableOrder && <p className="mt-1 text-sm text-[#6B4F48]">Who is this order for?</p>}</header>
    <form className="overflow-hidden rounded-3xl border border-[#EAD8C0] bg-[#FDF6EC] shadow-sm" onSubmit={e=>{
      e.preventDefault();
      if (!qrToken || !serviceEnabled || submit.isPending || submit.isSuccess) return;
      if (!hasOpenTableOrder && !name.trim()) {setError('Enter your name.');return;}
      if (!/^\+?[0-9 ()-]+$/.test(phone.trim()) || !/^\d{7,15}$/.test(phone.replace(/\D/g,''))) {setError('Enter a valid phone number.');return;}
      setError('');
      submit.mutate({qrToken,requestId,orderType:choice,billingMode:'POSTPAID',customerName:name.trim() || undefined,customerPhone:phone.trim(),
        specialInstructions:cart.specialInstructions || undefined,items:cart.items.map(i=>({menuItemId:i.menuItem.id,quantity:i.quantity,customizations:i.customizations,specialInstructions:i.specialInstructions}))});
    }}>
      <div className="flex items-center gap-3 bg-[#3A0A0F] px-5 py-4 text-[#FDF6EC]">
        <ServiceIcon size={19}/><strong>{dineIn ? 'Dine-in' : 'Takeaway'}</strong>
        {dineIn && <span className="ml-auto text-sm">{tableInfo.tableName}</span>}
      </div>
      <div className="space-y-5 p-5">
        {!hasOpenTableOrder && <label className="block text-sm font-bold">Your name<span className="relative mt-2 block"><UserRound size={17} className="absolute left-4 top-4 text-[#866C60]"/><input className={field} required autoComplete="name" maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></span></label>}
        <label className="block text-sm font-bold">Phone number<span className="relative mt-2 block"><Phone size={17} className="absolute left-4 top-4 text-[#866C60]"/><input className={field} required aria-describedby="table-phone-hint" autoComplete="tel" type="tel" maxLength={24} value={phone} onChange={e=>setPhone(e.target.value)}/></span></label>
        <p id="table-phone-hint" className="text-sm text-[#6B4F48]">{hasOpenTableOrder
          ? 'Use the mobile number from the first order at this table.'
          : 'Only this mobile number can add items to this table until the bill is paid.'}</p>
        {!serviceEnabled && <p role="alert">Ordering for this service type is paused. Please contact staff.</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={!serviceEnabled || submit.isPending || submit.isSuccess} className="flex w-full items-center justify-between rounded-xl bg-[#5B0F1B] px-4 py-3.5 text-sm font-bold text-white disabled:opacity-60">{submit.isPending ? 'Placing order…' : 'Confirm and place order'}<ArrowRight size={17}/></button>
      </div>
    </form>
  </main>;
}
