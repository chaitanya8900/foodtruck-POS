import { usePolledOrders } from '@/hooks/usePolledOrders';
import { PrepaidQrContact } from '@/components/common/PrepaidQrContact';
import React, { useState } from 'react';
import { useQuery, useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Monitor,
  Clock,
  ChefHat,
  ArrowRight,
  Utensils,
  ShoppingBag,
  RefreshCw,
} from 'lucide-react';

import api from '@/api/client';
import useSuperAdminStore from '@/store/superAdmin';
import ordersApi from '@/api/orders';
import useAuthStore from '@/store/auth';
import useSocketStore from '@/store/socket';
import { useSocketEvent } from '@/hooks/useSocket';
import { Order, OrderStatus, OrderType } from '@/types';
import { formatTime } from '@/lib/utils';
import { playNotificationSound } from '@/lib/sound';
import Spinner from '@/components/ui/Spinner';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';

type KitchenStatusChange = { orderId: string; status: OrderStatus };

function kitchenLabel(order: Order) {
  const number = order.tokenNumber || order.orderNumber;
  return number ? '#' + number : order.table?.tableName || 'Table order';
}

export const KitchenPage: React.FC = () => {
  const queryClient = useQueryClient();

  const branch = useAuthStore(state => state.user?.businessId);
  const selectedBranch = useSuperAdminStore(state => state.activeBranchId);
  const display = useQuery({
    queryKey: ['pickup-display-link', branch, selectedBranch],
    queryFn: async () => (await api.get<{path:string|null}>('/pickup/link')).data,
    refetchInterval: 60000,
  });
  const connected = useSocketStore(state => state.isConnected);
  const kitchenKey = ['kitchenOrders', branch, selectedBranch];
  const { data: tickets, isLoading, isFetching, refetch } = useQuery({
    queryKey: kitchenKey,
    queryFn: ordersApi.getKitchenOrders,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: connected ? 15000 : 3000,
  });

  const orders = tickets ?? [];
  const announceTicket = () => {
    toast('New kitchen order ticket received!', { icon: '🍳' });
    playNotificationSound();
  };
  usePolledOrders(selectedBranch || branch || '', tickets,
    order => order.orderStatus === OrderStatus.CONFIRMED, announceTicket);

  const refreshKitchen = () => { void queryClient.invalidateQueries({ queryKey: kitchenKey }); };
  useSocketEvent('connect', refreshKitchen);
  useSocketEvent('postpaid-table-changed', refreshKitchen);
  useSocketEvent('order_updated', refreshKitchen);
  useSocketEvent('order_confirmed', () => {
    announceTicket();
    refreshKitchen();
  });

  useSocketEvent<Order>('new_order', order => {
    if (order.source === 'POS' && order.orderStatus === OrderStatus.CONFIRMED) {
      // The committed counter order already carries the item snapshots needed by the card.
      void queryClient.cancelQueries({ queryKey: kitchenKey });
      queryClient.setQueryData<Order[]>(kitchenKey, current =>
        [order, ...(current ?? []).filter(ticket => ticket.id !== order.id)]
      );
    }
    refreshKitchen();
  });

  const statusMutationKey = ['kitchenOrderStatus', branch];
  const pendingChanges = useMutationState({
    filters: { mutationKey: statusMutationKey, exact: true, status: 'pending' },
    select: mutation => mutation.state.variables as KitchenStatusChange,
  });

  const pendingStatuses = new Map(pendingChanges.map(({ orderId, status }) => [orderId, status]));

  const updateStatusMutation = useMutation({
    mutationKey: statusMutationKey,
    mutationFn: ({ orderId, status }: KitchenStatusChange) =>
      ordersApi.updateOrderStatus(orderId, status),
    onSuccess: (updated) => {
      queryClient.setQueryData<Order[]>(kitchenKey, current =>
        current?.map(ticket => ticket.id === updated.id ? { ...ticket, orderStatus: updated.orderStatus } : ticket)
      );
      toast.success(`${kitchenLabel(updated)} updated to ${updated.orderStatus}`);
      refreshKitchen();
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update order status');
      refreshKitchen();
    },
  });

  // Clear list confirmation modal state
  interface ClearTarget {
    columnKey: 'CONFIRMED' | 'PREPARING' | 'READY';
    title: string;
    orders: Order[];
  }

  const [clearTarget, setClearTarget] = useState<ClearTarget | null>(null);

  const isPreviousDayOrder = (order: Order) => {
    const orderDate = new Date(order.confirmedAt || order.createdAt);
    const today = new Date();
    return (
      orderDate.getFullYear() !== today.getFullYear() ||
      orderDate.getMonth() !== today.getMonth() ||
      orderDate.getDate() !== today.getDate()
    );
  };

  const batchUpdateMutation = useMutation({
    mutationFn: ({ orderIds, status }: { orderIds: string[]; status: OrderStatus }) =>
      ordersApi.batchUpdateOrderStatus(orderIds, status),
    onSuccess: (_, vars) => {
      toast.success(`Cleared ${vars.orderIds.length} orders from kitchen board`);
      setClearTarget(null);
      refreshKitchen();
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to clear orders');
    },
  });

  const handleOpenClear = (columnKey: 'CONFIRMED' | 'PREPARING' | 'READY', title: string, columnOrders: Order[]) => {
    if (columnOrders.length === 0) return;
    setClearTarget({ columnKey, title, orders: columnOrders });
  };

  const handleExecuteClear = (targetOrders: Order[]) => {
    if (!targetOrders || targetOrders.length === 0) return;
    batchUpdateMutation.mutate({
      orderIds: targetOrders.map((o) => o.id),
      status: OrderStatus.COMPLETED,
    });
  };

  // Display pending moves immediately while keeping the server snapshot available for rollback.
  const displayedStatus = (order: Order) => pendingStatuses.get(order.id) ?? order.orderStatus;
  const confirmedOrders = orders.filter((o) => displayedStatus(o) === OrderStatus.CONFIRMED);
  const preparingOrders = orders.filter((o) => displayedStatus(o) === OrderStatus.PREPARING);
  const readyOrders = orders.filter((o) => displayedStatus(o) === OrderStatus.READY);

  const handleAdvanceStatus = (order: Order) => {
    if (order.orderStatus === OrderStatus.CONFIRMED) {
      updateStatusMutation.mutate({ orderId: order.id, status: OrderStatus.PREPARING });
    } else if (order.orderStatus === OrderStatus.PREPARING) {
      updateStatusMutation.mutate({ orderId: order.id, status: OrderStatus.READY });
    } else if (order.orderStatus === OrderStatus.READY) {
      updateStatusMutation.mutate({ orderId: order.id, status: OrderStatus.COMPLETED });
    }
  };

  const renderOrderCard = (order: Order, nextStatusLabel: string, nextStatusColor: string) => {
    return (
      <div
        key={order.id}
        className="bg-white rounded-2xl border-2 border-[#EAD8C0] shadow-sm p-4 flex flex-col justify-between transition-all hover:border-[#3A0A0F] hover:shadow-md space-y-3"
      >
        <div className="space-y-2.5">
          {/* Header with Token and Time */}
          <div className="flex items-center justify-between">
            <span className="text-2xl font-black font-mono text-[#3A0A0F] tracking-tight bg-[#FAF4F2] border border-[#EAD8C0] px-3 py-1 rounded-xl">
              {kitchenLabel(order)}
            </span>
            <div className="flex items-center gap-1.5 text-xs text-[#6B4F48] font-mono">
              <Clock className="w-3.5 h-3.5" />
              <span>{formatTime(order.confirmedAt || order.createdAt)}</span>
            </div>
          </div>

          {/* Dine-In or Takeaway badge */}
          <div className="flex items-center gap-2">
            {(order.orderType === OrderType.DINE_IN || String(order.orderType || (order as any).order_type).toUpperCase().includes('DINE')) ? (
              <span className="flex items-center gap-1 text-xs font-bold text-[#1F5A34] bg-[#DDF0E4] px-2.5 py-0.5 rounded-lg border border-[#BCE1C7]">
                <Utensils className="w-3 h-3" />
                Dine-In {order.table?.tableName ? `(${order.table.tableName})` : ''}
              </span>
            ) : (
              <span className="flex items-center gap-1 text-xs font-bold text-[#3A0A0F] bg-[#EAD8C0] px-2.5 py-0.5 rounded-lg border border-[#EAD8C0]">
                <ShoppingBag className="w-3 h-3" />
                Takeaway
              </span>
            )}
          </div>

          <PrepaidQrContact order={order} compact />
          {/* Ordered Food Items */}
          <div className="bg-[#FAF4F2] rounded-xl p-3 space-y-2 border border-[#EAD8C0]/60 text-sm">
            {order.items.map((item, idx) => (
              <div key={idx} className="space-y-0.5">
                <div className="flex items-baseline justify-between font-bold text-[#3A0A0F]">
                  <span>
                    <span className="text-[#3A0A0F] font-black mr-1">{item.quantity}×</span> {item.name}
                  </span>
                </div>
                {item.customizations && item.customizations.length > 0 && (
                  <div className="text-xs text-[#6B4F48] pl-4">
                    {item.customizations.map((c) => c.optionName).join(', ')}
                  </div>
                )}
                {item.specialInstructions && (
                  <p className="text-xs text-amber-800 bg-amber-50 px-2 py-0.5 rounded font-medium border border-amber-200">
                    ⚠️ {item.specialInstructions}
                  </p>
                )}
              </div>
            ))}
          </div>

          {order.specialInstructions && (
            <p className="text-xs text-amber-900 font-semibold bg-amber-50 p-2 rounded-lg border border-amber-200">
              Note: {order.specialInstructions}
            </p>
          )}
        </div>

        {/* Touch Action Button */}
        <Button
          type="button"
          size="lg"
          variant="primary"
          onClick={() => handleAdvanceStatus(order)}
          isLoading={pendingStatuses.has(order.id)}
          className={`w-full font-bold flex items-center justify-center gap-2 ${nextStatusColor}`}
        >
          <span>{nextStatusLabel}</span>
          <ArrowRight className="w-4 h-4" />
        </Button>
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col bg-[#F8EFE6] overflow-hidden font-sans">
      {/* Top Header */}
      <div className="bg-[#3A0A0F] text-white px-6 py-4 flex items-center justify-between shrink-0 shadow-md border-b border-[#5B0F1B]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#5B0F1B] flex items-center justify-center text-white shadow-sm">
            <ChefHat className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-white">Kitchen Order Management</h2>
            <p className="text-xs text-white/95 font-semibold">Touchscreen KOT Display & Status Progression</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-4 text-xs font-semibold">
          {display.data?.path && <a href={display.data.path} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg border border-white/40 px-3 py-2 hover:bg-white/10">
            <Monitor size={16} /> Open pickup display
          </a>}
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-white/70" />
            <span className="text-white">Confirmed: {confirmedOrders.length}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            <span className="text-white">Preparing: {preparingOrders.length}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#BCE1C7]" />
            <span className="text-white">Ready: {readyOrders.length}</span>
          </div>
        </div>
      </div>

      {/* Kanban Board 3 Columns */}
      <div className="flex-1 overflow-x-auto p-4 sm:p-6">
        {isLoading && orders.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <Spinner label="Loading kitchen tickets..." />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 h-full min-w-[900px]">
            {/* Column 1: Confirmed (New) */}
            <div className="flex flex-col bg-[#FDF6EC] rounded-2xl p-4 border border-[#EAD8C0] shadow-xs overflow-hidden">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#EAD8C0]">
                <div className="flex items-center gap-2 font-bold text-[#3A0A0F] text-sm">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#3A0A0F]" />
                  <span>Confirmed Orders</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Refresh kitchen orders"
                    title="Refresh kitchen orders"
                    disabled={isFetching}
                    onClick={async () => {
                      const result = await refetch();
                      if (result.isError) toast.error('Could not refresh kitchen orders. Please try again.');
                    }}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#EAD8C0] text-[#6B4F48] hover:bg-[#F8EFE6] disabled:opacity-50"
                  >
                    <RefreshCw aria-hidden="true" className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin motion-reduce:animate-none' : ''}`} />
                  </button>
                  <button
                    type="button"
                    disabled={confirmedOrders.length === 0 || confirmedOrders.some(order => pendingStatuses.has(order.id))}
                    onClick={() => handleOpenClear('CONFIRMED', 'Confirmed Orders', confirmedOrders)}
                    className="text-[11px] font-semibold text-[#6B4F48] hover:text-red-700 hover:bg-red-50 border border-[#EAD8C0] hover:border-red-200 px-2 py-0.5 rounded-md transition-colors disabled:opacity-30 disabled:pointer-events-none"
                    title="Clear confirmed orders"
                  >
                    clear
                  </button>
                  <span className="bg-[#EAD8C0] text-[#3A0A0F] text-xs font-bold px-2 py-0.5 rounded-full">
                    {confirmedOrders.length}
                  </span>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                {confirmedOrders.length === 0 ? (
                  <p className="text-xs text-[#6B4F48] text-center py-12">No new orders waiting</p>
                ) : (
                  confirmedOrders.map((o) =>
                    renderOrderCard(o, 'Start Preparing', 'bg-[#3A0A0F] hover:bg-[#5B0F1B] text-white')
                  )
                )}
              </div>
            </div>

            {/* Column 2: Preparing */}
            <div className="flex flex-col bg-[#FDF6EC] rounded-2xl p-4 border border-[#EAD8C0] shadow-xs overflow-hidden">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#EAD8C0]">
                <div className="flex items-center gap-2 font-bold text-[#3A0A0F] text-sm">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-600" />
                  <span>Preparing Now</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={preparingOrders.length === 0 || preparingOrders.some(order => pendingStatuses.has(order.id))}
                    onClick={() => handleOpenClear('PREPARING', 'Preparing Now', preparingOrders)}
                    className="text-[11px] font-semibold text-[#6B4F48] hover:text-red-700 hover:bg-red-50 border border-[#EAD8C0] hover:border-red-200 px-2 py-0.5 rounded-md transition-colors disabled:opacity-30 disabled:pointer-events-none"
                    title="Clear preparing orders"
                  >
                    clear
                  </button>
                  <span className="bg-amber-100 text-amber-800 text-xs font-bold px-2 py-0.5 rounded-full">
                    {preparingOrders.length}
                  </span>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                {preparingOrders.length === 0 ? (
                  <p className="text-xs text-[#6B4F48] text-center py-12">No orders being prepared</p>
                ) : (
                  preparingOrders.map((o) =>
                    renderOrderCard(o, 'Mark as Ready', 'bg-[#5B0F1B] hover:bg-[#7A1B28] text-white')
                  )
                )}
              </div>
            </div>

            {/* Column 3: Ready */}
            <div className="flex flex-col bg-[#FDF6EC] rounded-2xl p-4 border border-[#EAD8C0] shadow-xs overflow-hidden">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#EAD8C0]">
                <div className="flex items-center gap-2 font-bold text-[#3A0A0F] text-sm">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1F5A34]" />
                  <span>Ready for Pickup</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={readyOrders.length === 0 || readyOrders.some(order => pendingStatuses.has(order.id))}
                    onClick={() => handleOpenClear('READY', 'Ready for Pickup', readyOrders)}
                    className="text-[11px] font-semibold text-[#6B4F48] hover:text-red-700 hover:bg-red-50 border border-[#EAD8C0] hover:border-red-200 px-2 py-0.5 rounded-md transition-colors disabled:opacity-30 disabled:pointer-events-none"
                    title="Clear ready orders"
                  >
                    clear
                  </button>
                  <span className="bg-[#DDF0E4] text-[#1F5A34] text-xs font-bold px-2 py-0.5 rounded-full border border-[#BCE1C7]">
                    {readyOrders.length}
                  </span>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                {readyOrders.length === 0 ? (
                  <p className="text-xs text-[#6B4F48] text-center py-12">No ready orders</p>
                ) : (
                  readyOrders.map((o) =>
                    renderOrderCard(o, 'Handover (Complete)', 'bg-[#1F5A34] hover:bg-[#164326] text-white')
                  )
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Clear List Confirmation Modal */}
      <Modal
        isOpen={!!clearTarget}
        onClose={() => setClearTarget(null)}
        title={`Clear ${clearTarget?.title || ''}`}
        maxWidth="sm"
      >
        {clearTarget && (
          <div className="space-y-4">
            <p className="text-sm text-[#6B4F48]">
              {(() => {
                const older = clearTarget.orders.filter(isPreviousDayOrder);
                if (older.length === clearTarget.orders.length) {
                  return `All ${clearTarget.orders.length} order(s) in this list are from previous days. Clear them from the kitchen board?`;
                }
                if (older.length > 0) {
                  return `There are ${clearTarget.orders.length} orders total (${older.length} from previous days and ${clearTarget.orders.length - older.length} from today). Which orders would you like to clear?`;
                }
                return `Clear all ${clearTarget.orders.length} order(s) currently in ${clearTarget.title}? They will be marked as completed.`;
              })()}
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setClearTarget(null)}
                disabled={batchUpdateMutation.isPending}
              >
                Cancel
              </Button>
              {clearTarget.orders.filter(isPreviousDayOrder).length > 0 &&
                clearTarget.orders.filter(isPreviousDayOrder).length < clearTarget.orders.length && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    isLoading={batchUpdateMutation.isPending}
                    onClick={() => handleExecuteClear(clearTarget.orders.filter(isPreviousDayOrder))}
                    className="border-amber-300 text-amber-800 hover:bg-amber-50 font-bold"
                  >
                    Clear Older Only ({clearTarget.orders.filter(isPreviousDayOrder).length})
                  </Button>
                )}
              <Button
                type="button"
                variant="primary"
                size="sm"
                isLoading={batchUpdateMutation.isPending}
                onClick={() => handleExecuteClear(clearTarget.orders)}
                className="bg-red-700 hover:bg-red-800 text-white font-bold"
              >
                Clear All ({clearTarget.orders.length})
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default KitchenPage;
