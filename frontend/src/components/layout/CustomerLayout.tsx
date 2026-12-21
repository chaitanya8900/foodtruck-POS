import React, { useRef, useState, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import ShellView from '@/qr-design/ShellView';
import { useQrDesign } from '@/qr-design/branding';
import { OrderingStatus } from '@/types';

import Navbar from '@/qr-design/Navbar';

interface CustomerLayoutProps {
  businessName?: string;
  logoUrl?: string;
  tableName?: string;
  tableQrRequired?: boolean;
  orderingStatus?: OrderingStatus | null;
  children?: React.ReactNode;
}

export const CustomerLayout: React.FC<CustomerLayoutProps> = ({
  businessName = 'Restaurant',
  logoUrl,
  tableName,
  tableQrRequired,
  orderingStatus,
  children,
}) => {
  const brand = useQrDesign();
  const Header = brand?.navbar ?? Navbar;
  const Shell = brand?.shellView ?? ShellView;
  const topBarRef = useRef<HTMLDivElement>(null);
  const [topBarHeight, setTopBarHeight] = useState<number>(57);

  useEffect(() => {
    if (!topBarRef.current) return;

    const updateHeight = () => {
      if (topBarRef.current) {
        setTopBarHeight(topBarRef.current.offsetHeight);
      }
    };

    updateHeight();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updateHeight();
      });
      resizeObserver.observe(topBarRef.current);
    }

    return () => {
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [orderingStatus, businessName, tableName]);

  return <Shell
    header={<Header businessName={businessName} tableName={tableName} tableQrRequired={tableQrRequired} logoUrl={logoUrl} />}
    orderingStatus={orderingStatus}
    topBarHeight={topBarHeight}
    topBarRef={topBarRef}
  >{children || <Outlet />}</Shell>;
};

export default CustomerLayout;
