import { useQrDesign } from '@/qr-design/branding';
import CartView from '@/qr-design/CartView';
import React, { useEffect } from 'react';
import { useNavigate, useParams, useOutletContext } from 'react-router-dom';
import useCartStore from '@/store/cart';
import { OrderingStatus, OrderType } from '@/types';

export const CustomerCartPage: React.FC = () => {
  const View = useQrDesign()?.cartView ?? CartView;
  const { qrToken } = useParams<{ qrToken: string }>();
  const navigate = useNavigate();
  const context = useOutletContext<{ business: { taxRate: number }; orderingStatus?: OrderingStatus; tableOrderType?: OrderType | null }>();
  const orderingStatus = context.orderingStatus;
  const isOrderingOpen = orderingStatus ? orderingStatus.isOpen : true;
  const closedButtonText = orderingStatus?.closedButtonText || 'Sorry, we are closed today';

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const {
    items,
    updateQuantity,
    removeItem,
    clearCart,
    getSubtotal,
    getTax,
    getTotal,
    specialInstructions,
    setSpecialInstructions,
  } = useCartStore();

  const subtotal = getSubtotal();
  const { taxRate } = context.business;
  const tax = getTax(taxRate);
  const total = getTotal(taxRate);

  return <View
    items={items}
    updateQuantity={updateQuantity}
    removeItem={removeItem}
    clearCart={clearCart}
    specialInstructions={specialInstructions}
    setSpecialInstructions={setSpecialInstructions}
    subtotal={subtotal}
    taxRate={taxRate}
    tax={tax}
    total={total}
    isOrderingOpen={isOrderingOpen}
    closedButtonText={closedButtonText}
    continueToDetails={Boolean(context.tableOrderType)}
    backToMenu={() => navigate(`/order/t/${qrToken}`)}
    onContinue={() => { if (items.length && isOrderingOpen) navigate(`/order/t/${qrToken}/${context.tableOrderType ? 'details' : 'order-type'}`); }}
  />;
};

export default CustomerCartPage;
