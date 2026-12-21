import { useQrDesign } from '@/qr-design/branding';
import ServiceView from '@/qr-design/ServiceView';
import React, { useState, useEffect } from 'react';
import { Navigate, useNavigate, useParams, useOutletContext } from 'react-router-dom';
import { OrderType, OrderingStatus } from '@/types';

export const OrderTypeSelectPage: React.FC = () => {
  const View = useQrDesign()?.serviceView ?? ServiceView;
  const { qrToken } = useParams<{ qrToken: string }>();
  const navigate = useNavigate();
  const context = useOutletContext<{ billingMode: string; tableOrderType?: OrderType | null; tableInfo?: { tableName: string }; dineInEnabled: boolean; takeawayEnabled: boolean; orderingStatus?: OrderingStatus }>();

  const { dineInEnabled, takeawayEnabled } = context;
  const [choice, setSelectedType] = useState<OrderType | null>(null);
  const selectedType = (choice === OrderType.DINE_IN ? dineInEnabled : takeawayEnabled) ? choice : null;

  const postpaid = context.billingMode === 'POSTPAID';
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    if (context?.orderingStatus && !context.orderingStatus.isOpen) {
      navigate(`/order/t/${qrToken}/cart`, { replace: true });
    }
  }, [context?.orderingStatus, qrToken, navigate]);

  if (postpaid && context.tableOrderType) return <Navigate replace to={`/order/t/${qrToken}/details`} />;

  const handleContinue = () => {
    if (!selectedType) return;
    navigate(`/order/t/${qrToken}/${postpaid ? 'details' : 'payment'}`, {
      state: { orderType: selectedType },
    });
  };

  return <View
    postpaid={postpaid}
    tableName={context.tableInfo?.tableName}
    selectedType={selectedType}
    setSelectedType={setSelectedType}
    dineInEnabled={dineInEnabled}
    takeawayEnabled={takeawayEnabled}
    backToCart={() => navigate(`/order/t/${qrToken}/cart`)}
    handleContinue={handleContinue}
  />;
};

export default OrderTypeSelectPage;
