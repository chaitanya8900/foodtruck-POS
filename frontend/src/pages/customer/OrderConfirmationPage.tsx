import { useQrDesign } from '@/qr-design/branding';
import ConfirmationView from '@/qr-design/ConfirmationView';
import React, { useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import publicApi from '@/api/public';
import useCartStore from '@/store/cart';
import { Order, OrderStatus, PaymentStatus } from '@/types';
import Spinner from '@/components/ui/Spinner';

export const OrderConfirmationPage: React.FC = () => {
  const View = useQrDesign()?.confirmationView ?? ConfirmationView;
  const { qrToken, orderId } = useParams<{ qrToken: string; orderId: string }>();
  const navigate = useNavigate();
  const location = useLocation();

  // Safely clear cart now that confirmation page has mounted and reset scroll to top
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    useCartStore.getState().clearCart();
  }, []);

  // State passed from payment page if available
  const initialOrder: Order | undefined = location.state?.order;

  // Poll order status to show live updates when counter cashier confirms
  const { data: order, isLoading } = useQuery({
    queryKey: ['publicOrderStatus', orderId],
    queryFn: () => (orderId ? publicApi.getOrderStatus(orderId) : Promise.reject('No ID')),
    initialData: initialOrder,
    enabled: !!orderId,
    refetchInterval: (query) => {
      // Poll every 2 seconds if pending payment or waiting for cashier token issuance
      const current = query.state.data as any;
      if (current?.billing_mode === 'POSTPAID') return 15000;
      const hasIssuedToken = !!(current?.tokenNumber || current?.token_number);
      if (!current || !hasIssuedToken || current.paymentStatus === PaymentStatus.PENDING || current.payment_status === 'PENDING') {
        return 2000;
      }
      return 10000;
    },
  });

  if (isLoading && !order) {
    return (
      <div className="py-24 flex items-center justify-center">
        <Spinner label="Loading your order status..." />
      </div>
    );
  }

  const rawOrder: any = order;
  const tokenNumber = rawOrder?.tokenNumber || rawOrder?.token_number;
  const orderNumber = rawOrder?.orderNumber || rawOrder?.order_number || '';
  const displayToken = tokenNumber ? (tokenNumber.startsWith('#') ? tokenNumber : `#${tokenNumber}`) : '';
  const displayReference = orderNumber ? (orderNumber.startsWith('#') ? orderNumber : `#${orderNumber}`) : '...';
  const totalAmount = Number(rawOrder?.grandTotal ?? rawOrder?.total_amount ?? 0);
  const isPaid = rawOrder?.paymentStatus === PaymentStatus.PAID || rawOrder?.payment_status === 'PAID';
  const hasToken = !!tokenNumber;
  const isConfirmed = hasToken || (rawOrder?.orderStatus && rawOrder.orderStatus !== OrderStatus.PENDING_PAYMENT) || (rawOrder?.order_status && rawOrder.order_status !== 'PENDING_PAYMENT');
  const isPayAtCounter: boolean = location.state?.isPayAtCounter ?? (!isPaid && !hasToken);
  const isTakeaway = (rawOrder?.orderType || rawOrder?.order_type || '').toString().toUpperCase().includes('TAKE');
  const itemsList = Array.isArray(rawOrder?.items) ? rawOrder.items : [];

  const orderMore = () => {
    const token =
      qrToken ||
      (rawOrder as any)?.qrToken ||
      (rawOrder as any)?.qr_token_id ||
      (rawOrder as any)?.table?.qr_token ||
      (rawOrder as any)?.table?.qrToken ||
      'main';
    navigate(`/order/t/${token}`);
  };
  return <View
    order={order}
    displayToken={displayToken}
    displayReference={displayReference}
    totalAmount={totalAmount}
    isPaid={isPaid}
    hasToken={hasToken}
    isConfirmed={isConfirmed}
    isPayAtCounter={isPayAtCounter}
    isTakeaway={isTakeaway}
    itemsList={itemsList}
    createdAt={rawOrder?.createdAt || rawOrder?.created_at}
    orderMore={orderMore}
    backToMenu={() => navigate(`/order/t/${qrToken}`)}
  />;
};

export default OrderConfirmationPage;
