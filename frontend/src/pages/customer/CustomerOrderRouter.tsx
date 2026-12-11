import {stockRefreshInterval} from '@/lib/stockRefresh';
import React, { useEffect } from 'react';
import { useParams, Outlet, useLocation, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import publicApi from '@/api/public';
import useCartStore from '@/store/cart';
import { useSocketEvent } from '@/hooks/useSocket';
import CustomerLayout from '@/components/layout/CustomerLayout';
import Spinner from '@/components/ui/Spinner';
import EmptyState from '@/components/ui/EmptyState';
import { Utensils, ShieldAlert, Store, RefreshCw } from 'lucide-react';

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

  if (isLoading && !tableData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8EFE6]">
        <Spinner size="lg" label="Setting up your dining experience..." />
      </div>
    );
  }

  if (error || !tableData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8EFE6] p-6">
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
      <div className="min-h-screen bg-[#F8EFE6] flex flex-col max-w-md mx-auto shadow-2xl relative font-sans">
        {/* Top Mobile Branding Header */}
        <header className="bg-[#3A0A0F] border-b border-[#5B0F1B] px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#5B0F1B] text-white flex items-center justify-center shadow-md">
              <Utensils className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-sm text-white leading-tight truncate max-w-[190px]">
                {businessName}
              </h1>
              <p className="text-[11px] text-white/95 font-semibold">Self-Ordering Service</p>
            </div>
          </div>

          {tableName && (
            <div className="bg-[#EAD8C0] border border-[#EAD8C0] px-3 py-1 rounded-full text-xs font-bold text-[#3A0A0F] shadow-xs">
              {tableName}
            </div>
          )}
        </header>

        {/* Center Mobile Restriction Card */}
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-16 h-16 rounded-3xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B] shadow-sm mb-5">
            <ShieldAlert className="w-8 h-8 text-[#5B0F1B]" />
          </div>

          <h2 className="text-xl font-black text-[#3A0A0F] tracking-tight mb-2">
            Self-Ordering Restricted
          </h2>

          <div className="bg-[#FAF4F2] border border-[#EAD8C0] rounded-2xl p-4 my-3 text-center shadow-sm w-full">
            <p className="text-sm font-black text-[#5B0F1B] leading-snug">
              "QR Self ordering is temporarily restricted, contact staff to place orders manually"
            </p>
          </div>

          <p className="text-xs text-[#7A5B51] font-medium leading-relaxed max-w-xs mt-2 mb-6">
            Mobile ordering is temporarily restricted for this outlet. Please speak directly with our service staff or visit the counter to view the menu and place your order.
          </p>

          <div className="w-full space-y-2.5">
            <div className="p-3.5 rounded-xl bg-white border border-[#EAD8C0] flex items-center justify-center gap-2 text-xs font-bold text-[#3A0A0F] shadow-xs">
              <Store className="w-4 h-4 text-[#5B0F1B]" />
              <span>Please Order with Counter Staff</span>
            </div>

            <button
              onClick={() => {
                queryClient.invalidateQueries({ queryKey: ['publicTable', qrToken] });
                queryClient.invalidateQueries({ queryKey: ['publicMenu', qrToken] });
                toast.success('Checking status...');
              }}
              className="w-full py-2.5 rounded-xl bg-white hover:bg-[#FAF4F2] border border-[#D5C2B1] text-xs font-bold text-[#3A0A0F] flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#5B0F1B]" />
              <span>Tap to Check Status</span>
            </button>
          </div>
        </div>

        {/* Minimal Footer */}
        <footer className="text-center py-4 text-xs text-[#6B4F48] border-t border-[#EAD8C0] bg-[#FDF6EC]">
          <p>Powered by Food Truck Smart POS</p>
        </footer>
      </div>
    );
  }
  if (raw.qrMode === 'closed') {
    return (
      <div className="min-h-screen bg-[#F8EFE6]">
        <main className="qr-closed-page mx-auto w-full max-w-md shadow-2xl">
          <section className="qr-door-sign">
            <h1>Online Ordering closed temporarily</h1>
            <p>Contact staff to order manually.</p>
          </section>
        </main>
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
    'Food Truck Express';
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
    <div className="bg-[#F8EFE6] min-h-screen">
      <CustomerLayout
        businessName={businessName}
        tableQrRequired={tableQrRequired}
        tableName={tableName}
        orderingStatus={orderingStatus}
      >
        <Outlet context={contextValue} />
      </CustomerLayout>
    </div>
  );
};

export default CustomerOrderRouter;
