import { useQrDesign } from '@/qr-design/branding';
import PaymentView from '@/qr-design/PaymentView';
import React, { useState, useEffect, useRef } from 'react';
import { Navigate, useNavigate, useParams, useLocation, useOutletContext } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';

import publicApi from '@/api/public';
import useCartStore from '@/store/cart';
import { OrderType, OrderingStatus, QrPaymentMethods, QrPaymentOption } from '@/types';

export const PaymentSelectPage: React.FC = () => {
  const {billingMode} = useOutletContext<{billingMode:string}>();
  const {qrToken} = useParams();
  return billingMode === 'POSTPAID' ? <Navigate replace to={`/order/t/${qrToken}/order-type`} /> : <PrepaidCheckout />;
};

const PrepaidCheckout: React.FC = () => {
  const View = useQrDesign()?.paymentView ?? PaymentView;
  const { qrToken } = useParams<{ qrToken: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const context = useOutletContext<{
    business: { taxRate: number };
    onlineContact?: { name: boolean; phone: boolean };
    paymentMethods?: QrPaymentMethods;
    dineInEnabled: boolean;
    takeawayEnabled: boolean;
    orderingStatus?: OrderingStatus;
  }>();
  const isSubmittingOrNavigatingRef = useRef(false);

  // Get orderType from navigation state, fallback to DINE_IN
  const orderType: OrderType = location.state?.orderType || OrderType.DINE_IN;

  const serviceEnabled = orderType === OrderType.DINE_IN ? context.dineInEnabled : context.takeawayEnabled;
  useEffect(() => {
    if (!serviceEnabled && context.orderingStatus?.isOpen) {
      navigate(`/order/t/${qrToken}/order-type`, { replace: true });
    }
  }, [serviceEnabled, context.orderingStatus?.isOpen, navigate, qrToken]);

  const paymentMethods = context.paymentMethods ?? { online_upi: true, pay_at_counter: true };
  const defaultOption = paymentMethods.online_upi ? 'online_upi' : paymentMethods.pay_at_counter ? 'pay_at_counter' : null;
  const [choice, setChoice] = useState<QrPaymentOption | null>(defaultOption);
  const paymentOption = choice && paymentMethods[choice] ? choice : defaultOption;
  useEffect(() => {
    // Keep the current method selected if an unavailable option later returns.
    if (choice !== paymentOption) setChoice(paymentOption);
  }, [choice, paymentOption]);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const askName = paymentOption === 'online_upi' && context.onlineContact?.name;
  const askPhone = paymentOption === 'online_upi' && context.onlineContact?.phone;
  const validPhone = /^\+?[0-9 ()-]+$/.test(phone.trim()) && /^\d{7,15}$/.test(phone.replace(/\D/g, ''));
  const detailsComplete = !!paymentOption && (!askName || name.trim().length > 0) && (!askPhone || validPhone);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    if (context?.orderingStatus && !context.orderingStatus.isOpen) {
      navigate(`/order/t/${qrToken}/cart`, { replace: true });
    }
  }, [context?.orderingStatus, qrToken, navigate]);

  const {
    items,
    getSubtotal,
    getTax,
    getTotal,
    specialInstructions,
  } = useCartStore();

  const subtotal = getSubtotal();
  const { taxRate } = context.business;
  const tax = getTax(taxRate);
  const total = getTotal(taxRate);

  const createOrderMutation = useMutation({
    mutationFn: publicApi.createQROrder,
    onSuccess: (data, submitted) => {
      isSubmittingOrNavigatingRef.current = true;
      if (submitted.paymentOption === 'online_upi') {
        if (!data.paymentUrl) {
          isSubmittingOrNavigatingRef.current = false;
          toast.error('Could not start UPI payment. Please try again or contact staff.');
          return;
        }
        // Keep cart intact in case customer fails payment, cancels, or presses back
        window.location.href = data.paymentUrl;
      } else {
        // Pay at counter (both Takeaway and Dine-In)
        // Directly navigate to confirmation page with order details and reference number
        navigate(`/order/t/${qrToken}/confirmation/${data.order.id}`, {
          state: { order: data.order, isPayAtCounter: true },
          replace: true,
        });
      }
    },
    onError: (err: any) => {
      isSubmittingOrNavigatingRef.current = false;
      if (err.response?.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['publicTable', qrToken] });
      }
      const error = err.response?.data?.message || err.response?.data?.error;
      const msg = typeof error === 'string' ? error : 'Failed to submit order. Please try again.';

      // Check if error is due to an invalid/non-existent menu item
      if (msg.includes('does not exist or belongs to another business') || msg.includes('does not exist')) {
        const match = msg.match(/Menu item ([0-9a-f-]+) does not exist/i);
        if (match && match[1]) {
          useCartStore.getState().removeByMenuItemId(match[1]);
        }
        toast.error('An item in your cart is no longer available on the menu and has been removed.');
        navigate(`/order/t/${qrToken}/cart`);
        return;
      }

      toast.error(msg);
    },
  });

  // Redirect back to menu ONLY if user directly visited this page with an empty cart
  useEffect(() => {
    if (
      items.length === 0 &&
      qrToken &&
      !isSubmittingOrNavigatingRef.current &&
      !createOrderMutation.isPending &&
      !createOrderMutation.isSuccess
    ) {
      navigate(`/order/t/${qrToken}`, { replace: true });
    }
  }, [items.length, qrToken, navigate, createOrderMutation.isPending, createOrderMutation.isSuccess]);

  const handleSubmitOrder = () => {
    if (!qrToken || !serviceEnabled || !paymentOption || !detailsComplete || isSubmittingOrNavigatingRef.current) return;
    if (items.length === 0) {
      toast.error('Your cart is empty');
      navigate(`/order/t/${qrToken}`);
      return;
    }

    isSubmittingOrNavigatingRef.current = true;
    createOrderMutation.mutate({
      qrToken,
      orderType,
      paymentOption,
      customerName: askName ? name.trim() : undefined,
      customerPhone: askPhone ? phone.trim() : undefined,
      specialInstructions: specialInstructions || undefined,
      items: items.map((i) => ({
        menuItemId: i.menuItem.id,
        quantity: i.quantity,
        customizations: i.customizations,
        specialInstructions: i.specialInstructions,
      })),
    });
  };

  return <View
    orderType={orderType}
    paymentMethods={paymentMethods}
    paymentOption={paymentOption}
    setPaymentOption={method => {
      if (paymentMethods[method] && !isSubmittingOrNavigatingRef.current) setChoice(method);
    }}
    askName={Boolean(askName)}
    askPhone={Boolean(askPhone)}
    name={name}
    setName={setName}
    phone={phone}
    setPhone={setPhone}
    subtotal={subtotal}
    taxRate={taxRate}
    tax={tax}
    total={total}
    itemCount={items.length}
    detailsComplete={detailsComplete}
    pending={createOrderMutation.isPending}
    backToService={() => navigate(`/order/t/${qrToken}/order-type`)}
    handleSubmitOrder={handleSubmitOrder}
  />;
};

export default PaymentSelectPage;
