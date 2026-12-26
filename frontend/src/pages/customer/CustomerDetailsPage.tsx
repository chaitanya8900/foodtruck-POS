import { validCustomerPhone } from '@/lib/customerPhone';
import { useQrDesign } from '@/qr-design/branding';
import DetailsView from '@/qr-design/DetailsView';
import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import publicApi from '@/api/public';
import useCartStore from '@/store/cart';
import { OrderingStatus, OrderType } from '@/types';

export default function CustomerDetailsPage() {
  const View = useQrDesign()?.detailsView ?? DetailsView;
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
  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrToken || !serviceEnabled || submit.isPending || submit.isSuccess) return;
    if (!hasOpenTableOrder && !name.trim()) {
      setError('Enter your name.');
      return;
    }
    if (!validCustomerPhone(phone)) {
      setError('Enter a valid phone number.');
      return;
    }
    setError('');
    submit.mutate({
      qrToken, requestId, orderType: choice, billingMode: 'POSTPAID',
      customerName: name.trim() || undefined,
      customerPhone: phone.trim(),
      specialInstructions: cart.specialInstructions || undefined,
      items: cart.items.map(item => ({
        menuItemId: item.menuItem.id,
        quantity: item.quantity,
        customizations: item.customizations,
        specialInstructions: item.specialInstructions,
      })),
    });
  };
  return <View
    hasOpenTableOrder={hasOpenTableOrder}
    tableName={tableInfo.tableName}
    dineIn={dineIn}
    isTableServiceFixed={Boolean(tableOrderType)}
    back={()=>navigate(root+(tableOrderType?'/cart':'/order-type'))}
    serviceEnabled={serviceEnabled}
    pending={submit.isPending}
    submitted={submit.isSuccess}
    error={error}
    name={name}
    setName={value => { setName(value); setError(''); }}
    phone={phone}
    setPhone={value => { setPhone(value); setError(''); }}
    onSubmit={onSubmit}
  />;
}
