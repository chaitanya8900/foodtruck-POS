import {stockRefreshInterval} from '@/lib/stockRefresh';
import React, { useEffect } from 'react';
import { useParams, Outlet, useLocation, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import publicApi from '@/api/public';
import useCartStore from '@/store/cart';
import { useSocketEvent } from '@/hooks/useSocket';
import CustomerLayout from '@/components/layout/CustomerLayout';
import Navbar from '@/qr-design/Navbar';
import { getQrBrand, QrDesignContext } from '@/qr-design/branding';
import '@/qr-design/theme.css';
import Spinner from '@/components/ui/Spinner';
import EmptyState from '@/components/ui/EmptyState';
import RestrictionView from '@/qr-design/RestrictionView';

export const CustomerOrderRouter: React.FC = () => {
  const { qrToken } = useParams<{ qrToken: string }>();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();

  // Instant real-time updates when admin turns ordering on/off or alters schedule
  useSocketEvent('ordering_status_changed', () => {
    queryClient.invalidateQueries({ queryKey: ['publicTable', qrToken] });
    queryClient.invalidateQueries({ queryKey: ['publicMenu', qrToken] });
  });

  // Ensure scroll is reset to the very top whenever customer navigates between order pages
  useEffect(() => {
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    } catch {
      window.scrollTo(0, 0);
    }
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  }, [pathname]);

  // Fetch table and business info
  const { data: tableData, isLoading, error } = useQuery({
    queryKey: ['publicTable', qrToken],
    queryFn: () => (qrToken ? publicApi.getTableByQR(qrToken) : Promise.reject('No token')),
    enabled: !!qrToken,
    retry: 1,
    refetchInterval: 15000,
    refetchOnMount: 'always',
  });

  const qrMode = tableData?.qrMode;
  const tableQrRequired = tableData?.is_main_qr === true && tableData.business?.billingMode === 'POSTPAID';
  // Fetch public menu to automatically prune any stale/migrated items from customer cart
  const { data: menuData } = useQuery({
    queryKey: ['publicMenu', qrToken],
    refetchInterval: query => stockRefreshInterval(query.state.data?.categories?.flatMap(category => category.items ?? [])),
    queryFn: () => (qrToken ? publicApi.getPublicMenu(qrToken) : Promise.reject('No token')),
    enabled: !!qrToken,
    staleTime: 60000,
  });

  useEffect(() => {
    if (qrMode && menuData?.qrMode && qrMode !== menuData.qrMode) {
      void queryClient.invalidateQueries({ queryKey: ['publicMenu', qrToken] });
    }
  }, [qrMode, menuData?.qrMode, qrToken, queryClient]);

  useEffect(() => {
    if (tableQrRequired || !tableData || !menuData || menuData.qrMode === 'closed') return;
    const rawCategories: any[] = Array.isArray(menuData)
      ? menuData
      : (menuData as any)?.categories || [];
    const allValidItems: any[] = rawCategories.flatMap((c) => c.items || []);
    const pruned = useCartStore.getState().revalidateCart(allValidItems, tableData.business?.billingMode === 'POSTPAID');
    if (pruned) {
      toast('Some items in your cart were updated or are no longer on the menu.', {
        icon: 'ℹ️',
        duration: 4000,
      });
    }
  }, [menuData, tableQrRequired, tableData]);

  const brand = getQrBrand(tableData?.business?.id);

  const Restriction = brand?.restrictionView ?? RestrictionView;
  const Header = brand?.navbar ?? Navbar;

  if (isLoading && !tableData) {
    return (
      <div data-qr-brand={brand?.theme} className="min-h-screen flex items-center justify-center bg-[#F8EFE6]">
        <Spinner size="lg" label="Setting up your dining experience..." />
      </div>
    );
  }

  if (error || !tableData) {
    return (
      <div data-qr-brand={brand?.theme} className="min-h-screen flex items-center justify-center bg-[#F8EFE6] p-6">
        <EmptyState
          title="Invalid or Inactive QR Code"
          description="This QR code is either expired, inactive, or invalid. Please ask staff for assistance."
        />
      </div>
    );
  }

  const raw = tableData as any;

  // Check if business has been suspended by SaaS Owner
  const isSuspended =
    Boolean(raw?.is_suspended) ||
    raw?.business?.is_saas_active === false ||
    raw?.business?.is_suspended === true ||
    raw?.business?.orderingStatus?.reason === 'SUSPENDED' ||
    (menuData as any)?.is_suspended === true ||
    (menuData as any)?.business?.is_saas_active === false;

  if (isSuspended) {
    const isMainQr = raw?.is_main_qr || qrToken === 'main' || qrToken === 'qr_main';
    const tableName = isMainQr
      ? ''
      : (raw?.table_name ||
         raw?.table?.tableName ||
         raw?.table?.table_name ||
         raw?.tableName ||
         '');
    const businessName =
      raw?.business?.name ||
      raw?.businessName ||
      'Restaurant';

    return (
      <div data-qr-brand={brand?.theme} className={`min-h-screen bg-[#F8EFE6] flex flex-col max-w-md mx-auto shadow-2xl relative font-sans ${brand?.className ?? ''}`}>
        {/* Top Mobile Branding Header */}
        <Header businessName={businessName} tableName={tableName} logoUrl={brand?.logoUrl} />

        <Restriction kind="suspended" refresh={() => {
          queryClient.invalidateQueries({ queryKey: ['publicTable', qrToken] });
          queryClient.invalidateQueries({ queryKey: ['publicMenu', qrToken] });
          toast.success('Checking status...');
        }} />
      </div>
    );
  }
  if (raw.qrMode === 'closed') {
    return (
      <div data-qr-brand={brand?.theme} className={`min-h-screen bg-[#F8EFE6] ${brand?.className ?? ''}`}>
        <Restriction kind="closed" />
      </div>
    );
  }
  const isMainQr = raw?.is_main_qr || qrToken === 'main' || qrToken === 'qr_main';
  const tableName = isMainQr
    ? ''
    : (raw?.table_name ||
       raw?.table?.tableName ||
       raw?.table?.table_name ||
       raw?.tableName ||
       '');
  const tableNumber = isMainQr
    ? ''
    : (raw?.table_number ||
       raw?.table?.tableNumber ||
       raw?.tableNumber ||
       '');
  const businessName =
    raw?.business?.name ||
    raw?.businessName ||
    'Restaurant';
  const taxRate = Number(tableData.business?.tax_rate ?? tableData.business?.taxRate ?? menuData?.business?.taxRate ?? 5);

  const orderingStatus =
    raw?.business?.orderingStatus ||
    (menuData as any)?.business?.orderingStatus ||
    null;

  const menuPath = `/order/t/${qrToken}`;
  if (tableQrRequired && pathname.replace(/\/$/, '') !== menuPath) {
    return <Navigate to={menuPath} replace />;
  }

  const contextValue = {
    onlineContact: tableData?.onlineContact,
    paymentMethods: tableData.paymentMethods,
    billingMode: raw.business?.billingMode ?? 'PREPAID',
    dineInEnabled: raw.business?.is_dine_in_enabled === true,
    takeawayEnabled: raw.business?.is_takeaway_enabled === true,
    qrMode: tableQrRequired ? 'browse' : qrMode,
    qrToken,
    isMainQr,
    tableOrderType: tableData.tableOrderType ?? null,
    hasOpenTableOrder: tableData.hasOpenTableOrder === true,
    tableInfo: {
      tableName,
      tableNumber,
    },
    business: {
      name: businessName,
      taxRate,
    },
    orderingStatus,
  };

  return (
    <div data-qr-brand={brand?.theme} className={`bg-[#F8EFE6] min-h-screen ${brand?.className ?? ''}`}>
      <QrDesignContext.Provider value={brand}>
        <CustomerLayout
          logoUrl={brand?.logoUrl}
          businessName={businessName}
          tableQrRequired={tableQrRequired}
          tableName={tableName}
          orderingStatus={tableQrRequired && orderingStatus && !orderingStatus.isOpen
            ? { ...orderingStatus, bannerText: 'Ordering is closed. You can still browse the menu.' }
            : orderingStatus}
        >
          <Outlet context={contextValue} />
        </CustomerLayout>
      </QrDesignContext.Provider>
    </div>
  );
};

export default CustomerOrderRouter;
