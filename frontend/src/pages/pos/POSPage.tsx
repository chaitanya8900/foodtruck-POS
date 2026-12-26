import {stockRefreshInterval} from '@/lib/stockRefresh';
import TenderPicker, {useTenderSplit} from '@/components/pos/TenderPicker';
import { groupTables, useTableCategories } from '@/hooks/useTableCategories';
import { useOutletContext } from 'react-router-dom';
import { applyTableSummary, type TableBoardSummaryQuery } from '@/hooks/useTableBoardSummary';
import PrintQueue from '@/components/pos/PrintQueue';
import ManualPrintButtons from '@/components/pos/ManualPrintButtons';
import settingsApi from '@/api/settings';
import useSuperAdminStore from '@/store/superAdmin';
import { useSocketEvent } from '@/hooks/useSocket';
import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog } from '@headlessui/react';
import { ChevronDown, Search, ShoppingCart, CheckCircle2, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';

import menuApi from '@/api/menu';
import tablesApi from '@/api/tables';
import ordersApi from '@/api/orders';
import { repriceCartItem, createCartStore } from '@/store/cart';
import { useStore } from 'zustand';
import useAuthStore from '@/store/auth';
import {
  MenuItem,
  OrderType,
  PaymentMethod,
  OrderSource,
  CartItemModifier,
  Order,
} from '@/types';
import { formatCurrency } from '@/lib/utils';

import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import EmptyState from '@/components/ui/EmptyState';
import Modal from '@/components/ui/Modal';
import CheckoutPicker from '@/components/pos/CheckoutPicker';
import CartItem from '@/components/pos/CartItem';
import OrderTypeModal from '@/components/pos/OrderTypeModal';
import ItemCustomizationModal from '@/components/pos/ItemCustomizationModal';
import ConfigureMenuOrder from '@/components/admin/ConfigureMenuOrder';

function categoryPrice(item: MenuItem, categoryId: string) {
  return Number(item.section_prices?.[categoryId] ?? item.price);
}

export const POSPage: React.FC = () => {
  const user = useAuthStore(state => state.user);
  const activeBranch = useSuperAdminStore(state => state.activeBranchId);
  const branchId = user?.role === 'SUPER_ADMIN' ? activeBranch : user?.businessId;
  if (!branchId || !user?.id) return (
    <div className="p-6" role="alert">
      <p>Your session is missing its branch details.</p>
      <Button className="mt-3" onClick={() => useAuthStore.getState().logout()}>Sign in again</Button>
    </div>
  );
  const cartKey = `pos-cart:${branchId}:${user.id}`;
  return <CounterPOS key={cartKey} cartKey={cartKey} />;
};

function CounterPOS({ cartKey }: { cartKey: string }) {
  const { tableSummary, tableBranch } = useOutletContext<{ tableSummary: TableBoardSummaryQuery; tableBranch: string }>();
  const openCounts = new Map(tableSummary.data?.map(table => [table.tableId, table.count]));
  const [cartStore] = useState(() => createCartStore(cartKey));
  const queryClient = useQueryClient();
  const business = useAuthStore((state) => state.business);
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';

  const branch = useSuperAdminStore(state => state.activeBranchId);
  const settings = useQuery({
    queryKey: ['pos-service-types', user?.id, branch],
    queryFn: settingsApi.getOrderServices,
    refetchOnMount: 'always', // POSLayout polls this shared query while the terminal is open.
  });
  const dineInEnabled = settings.data?.dineInEnabled === true;
  const takeawayEnabled = settings.data?.takeawayEnabled === true;

  const postpaid = settings.data?.billingMode === 'POSTPAID';
  const sectionQuery = useTableCategories(postpaid);
  const sections = sectionQuery.data ?? [];
  useSocketEvent('ordering_status_changed', () => {
    void settings.refetch();
    if (postpaid) void sectionQuery.refetch();
  });
  const preferenceKey = cartKey + ':menu-category';
  const [preferredCategory, setPreferredCategory] = useState(() => localStorage.getItem(preferenceKey));
  const menuCategory = postpaid ? sections.find(section => section.id === preferredCategory) ?? sections[0] : undefined;
  const menuSectionId = menuCategory?.id ?? '';
  const [pendingSectionId, setPendingSectionId] = useState<string | null>(null);
  const pendingSection = sections.find(section => section.id === pendingSectionId);
  const serviceKey = 'pos-service:' + user?.businessId + ':' + user?.id;
  const [selectedTable, setSelectedTable] = useState('');
  const [preferredService, setPreferredService] = useState(() => localStorage.getItem(serviceKey));
  const service = preferredService === OrderType.TAKEAWAY && takeawayEnabled ? OrderType.TAKEAWAY
    : dineInEnabled ? OrderType.DINE_IN : takeawayEnabled ? OrderType.TAKEAWAY : '';

  // Search & Category Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');

  // Modals state
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [isOrderTypeModalOpen, setIsOrderTypeModalOpen] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);

  // Payment Selection in Cart
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PaymentMethod.CASH);

  // Cart Store
  const {
    items: draftItems,
    addItem,
    removeItem,
    updateQuantity,
    clearCart,
    specialInstructions,
    setSpecialInstructions,
  } = useStore(cartStore);

  const taxRate = business?.taxRate ?? 5;
  // Queries with 5-minute cache for instant instantaneous tab switches
  const { data: categories = [], isLoading: isLoadingCategories } = useQuery({
    queryKey: ['categories'],
    queryFn: menuApi.getCategories,
    refetchOnMount: 'always',
    refetchInterval: 30000,
  });

  const { data: menuItems = [], isLoading: isLoadingItems } = useQuery({
    queryKey: ['menuItems'],
    refetchInterval: query => stockRefreshInterval(query.state.data),
    queryFn: () => menuApi.getItems(),
    staleTime: 5 * 60 * 1000,
  });

  const { data: tables = [] } = useQuery({
    queryKey: ['tables', user?.businessId],
    queryFn: tablesApi.getTables,
    staleTime: 0,
  });

  const orderTable = tables.find(table => table.id === selectedTable);
  const cartSectionId = orderTable ? orderTable.section_id ?? '' : menuSectionId;
  const tableGroups = groupTables(tables, sections);
  const preferredGroup = tableGroups.find(group => group.id === menuSectionId);
  const pickerGroups = preferredGroup
    ? [preferredGroup, ...tableGroups.filter(group => group !== preferredGroup)]
    : tableGroups;
  const items = useMemo(() => {
    if (!postpaid) return draftItems;
    const catalog = new Map(menuItems.map(item => [item.id, item]));
    return draftItems.map(line => {
      const item = catalog.get(line.menuItem.id) ?? line.menuItem;
      return repriceCartItem(line, categoryPrice(item, cartSectionId));
    });
  }, [postpaid, menuItems, draftItems, cartSectionId]);
  const subtotal = items.reduce((sum,line)=>sum+line.lineTotal,0);
  const tax = Number((subtotal * taxRate / 100).toFixed(2));
  const total = Number((subtotal + tax).toFixed(2));
  const split = useTenderSplit(total, paymentMethod);

  // Sort items helper for POS: explicit positive posDisplayOrder (1, 2, 3...) appears first
  const sortItemsForPos = (itemsList: MenuItem[]) => {
    return [...itemsList].sort((a: any, b: any) => {
      const posA = Number(a.posDisplayOrder ?? a.pos_display_order ?? 0);
      const posB = Number(b.posDisplayOrder ?? b.pos_display_order ?? 0);
      if (posA > 0 && posB > 0) return posA - posB;
      if (posA > 0) return -1;
      if (posB > 0) return 1;

      // Secondary fallback to category displayOrder
      const ordA = Number(a.displayOrder ?? a.display_order ?? 0);
      const ordB = Number(b.displayOrder ?? b.display_order ?? 0);
      if (ordA > 0 && ordB > 0) return ordA - ordB;
      if (ordA > 0) return -1;
      if (ordB > 0) return 1;

      return 0;
    });
  };

  const allowedIds = menuCategory?.menuCategoryIds;
  const menuReady = !!settings.data && (!postpaid || !!menuCategory);
  const visibleCategories = useMemo(() => menuReady
    ? categories.filter(cat => cat.isActive && (!allowedIds || allowedIds.includes(cat.id)))
    : [], [menuReady, categories, allowedIds]);
  const visibleMenuItems = useMemo(() => {
    const visible = new Set(visibleCategories.map(cat => cat.id));
    return menuItems.filter(item => visible.has(item.categoryId));
  }, [visibleCategories, menuItems]);
  const activeMenuTab = visibleCategories.some(cat => cat.id === selectedCategoryId) ? selectedCategoryId : 'all';

  // Filtered menu items
  const filteredItems = useMemo(() => {
    const matching = visibleMenuItems.filter((item) => {
      const itemCatId = item.categoryId || (item as any).category_id;
      const matchesCategory =
        activeMenuTab === 'all' || itemCatId === activeMenuTab;
      const matchesSearch =
        !searchQuery.trim() ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesCategory && matchesSearch;
    });

    return sortItemsForPos(matching);
  }, [visibleMenuItems, activeMenuTab, searchQuery]);

  // Handle item click
  const handleItemClick = (item: MenuItem) => {
    if (!item.isAvailable) {
      toast.error(`${item.name} is currently unavailable`);
      return;
    }

    if (item.modifierGroups && item.modifierGroups.length > 0) {
      setCustomizingItem(item);
    } else {
      addItem(item, 1);
      toast.success(`Added ${item.name}`, { duration: 1200 });
    }
  };

  // Add customized item
  const handleAddCustomized = (
    item: MenuItem,
    quantity: number,
    customizations: CartItemModifier[],
    instructions?: string
  ) => {
    addItem(item, quantity, customizations, instructions);
    toast.success(`Added ${item.name}`, { duration: 1200 });
  };

  const printBranch = user?.role === 'SUPER_ADMIN' ? branch : business?.id || user?.businessId || '';
  const checkoutKey = 'pos-checkout:' + user?.id + ':' + printBranch;
  // Order submission mutation
  const createOrderMutation = useMutation({
    mutationFn: ordersApi.createCounterOrder,
    onSuccess: (order) => {
      sessionStorage.removeItem(checkoutKey);
      if (order.billing_mode === 'POSTPAID') {
        localStorage.setItem(serviceKey, order.orderType);
        setPreferredService(order.orderType);
        setSelectedTable('');
        if (order.tableSummary) applyTableSummary(queryClient, tableBranch, order.tableSummary);
        void queryClient.invalidateQueries({queryKey: ['postpaid-table-summary', tableBranch]});
      }
      setCreatedOrder(order);
      setIsOrderTypeModalOpen(false);
      clearCart();
      split.reset();
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to create order');
    },
  });

  // Handle Checkout Click
  const handleCheckoutClick = () => {
    if (items.length === 0) {
      toast.error('Cart is empty');
      return;
    }
    if (postpaid) {
      if (service && selectedTable) handleConfirmOrderType(service, selectedTable);
      return;
    }
    setIsOrderTypeModalOpen(true);
  };

  // Handle Order Type Confirmation
  const handleConfirmOrderType = (orderType: OrderType, tableId?: string | null) => {
    const payload = {
      source: OrderSource.POS,
      orderType,
      tableId: tableId || null,
      billingMode: settings.data?.billingMode,
      split: !postpaid && paymentMethod === PaymentMethod.MULTI_PAY ? split.lines : undefined,
      paymentMethod: postpaid ? undefined : paymentMethod,
      specialInstructions: specialInstructions || undefined,
      receivedPaise: !postpaid && paymentMethod !== PaymentMethod.MULTI_PAY ? split.receivedPaise : undefined,
      items: items.map((cartItem) => ({
        menuItemId: cartItem.menuItem.id,
        quantity: cartItem.quantity,
        customizations: cartItem.customizations,
        specialInstructions: cartItem.specialInstructions,
      })),
    };
    const signature = JSON.stringify(payload);
    const saved = JSON.parse(sessionStorage.getItem(checkoutKey) || 'null');
    const requestId = saved?.signature === signature ? saved.id : crypto.randomUUID();
    sessionStorage.setItem(checkoutKey, JSON.stringify({signature,id:requestId}));
    createOrderMutation.mutate({...payload, requestId});
  };

  return (
    <div className="flex h-full w-full overflow-hidden">
      {/* ================= LEFT SIDE: 60% MENU & SEARCH ================= */}
      <div className="w-[60%] flex flex-col border-r border-[#EAD8C0] bg-[#F8EFE6] min-w-0">
        {/* Top Search & Filter Bar */}
        <div className="p-4 bg-[#FDF6EC] border-b border-[#EAD8C0] flex flex-col gap-3 shrink-0">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search food, beverages, combos..."
              className="w-full pl-10 pr-4 py-2 bg-white rounded-xl text-sm border border-[#EAD8C0] focus:border-[#3A0A0F] focus:ring-2 focus:ring-[#3A0A0F]/15 transition-all min-h-[44px] text-[#3A0A0F] placeholder-stone-400"
            />
          </div>

          {/* Category Tabs */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 flex-1">
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all shadow-xs ${
                  activeMenuTab === 'all'
                    ? 'bg-[#3A0A0F] text-white shadow-[#3A0A0F]/20'
                    : 'bg-white text-[#3A0A0F] hover:bg-[#EAD8C0]/40 border border-[#EAD8C0]'
                }`}
              >
                All Items ({visibleMenuItems.length})
              </button>
              {visibleCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all shadow-xs ${
                    activeMenuTab === cat.id
                      ? 'bg-[#3A0A0F] text-white shadow-[#3A0A0F]/20'
                      : 'bg-white text-[#3A0A0F] hover:bg-[#EAD8C0]/40 border border-[#EAD8C0]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {postpaid && (
              <label className="relative inline-flex h-8 min-w-0 max-w-48 items-center gap-1.5 rounded-lg border border-[#DFC9AF] bg-white px-3 text-xs font-bold text-[#5B0F1B] shadow-xs hover:border-[#956B65] focus-within:ring-2 focus-within:ring-[#5B0F1B]/40">
                <span aria-hidden="true" className="truncate">{menuCategory?.name ?? 'Table category'}</span>
                <ChevronDown aria-hidden="true" size={14} className="shrink-0" />
                <select
                  aria-label="Table category"
                  value={menuSectionId}
                  disabled={!sections.length}
                  onChange={event => setPendingSectionId(event.target.value)}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                >
                  {!sections.length && <option value="">Table category</option>}
                  {sections.map(section => <option key={section.id} value={section.id}>{section.name}</option>)}
                </select>
              </label>
            )}
            {settings.data?.billingMode === 'PREPAID' && (isAdmin || user?.role === 'CASHIER' || user?.role === 'SUPERVISOR') && <PrintQueue branch={printBranch} />}
            {isAdmin && <ConfigureMenuOrder mode="pos" label="Set POS Order" initialCategoryId={activeMenuTab} />}
          </div>
        </div>

        {/* Menu Items Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          {(settings.isLoading || (postpaid && sectionQuery.isLoading) || ((isLoadingItems || isLoadingCategories) && menuItems.length === 0)) ? (
            <div className="h-full flex items-center justify-center">
              <Spinner label="Loading menu items..." />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="h-full flex items-center justify-center">
              <EmptyState
                title="No items found"
                description={searchQuery ? `No matching items for "${searchQuery}"` : 'No items in this category'}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {filteredItems.map((item) => {
                const isCustomizable = item.modifierGroups && item.modifierGroups.length > 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item)}
                    disabled={!item.isAvailable}
                    className={`flex flex-col text-left p-4 rounded-2xl border transition-all text-[#3A0A0F] group select-none relative shadow-xs ${
                      item.isAvailable
                        ? 'bg-[#FDF6EC] border-[#EAD8C0] hover:border-[#3A0A0F] hover:shadow-md active:scale-[0.98]'
                        : 'bg-stone-100 border-[#EAD8C0] opacity-60 cursor-not-allowed'
                    }`}
                  >
                    {!item.isAvailable && (
                      <span className="absolute top-2.5 right-2.5 bg-[#FAF4F2] text-[#9B1C1C] border border-[#EAD8C0] text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                        Unavailable
                      </span>
                    )}

                    <div className="flex-1 min-w-0 pr-1">
                      <h4 className="font-black text-sm text-[#3A0A0F] group-hover:text-[#5B0F1B] transition-colors line-clamp-1 tracking-tight">
                        {item.name}
                      </h4>
                      {item.description && (
                        <p className="text-xs text-[#6B4F48] line-clamp-2 mt-1 leading-relaxed">{item.description}</p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-3 mt-2 border-t border-[#EAD8C0] w-full">
                      <span className="font-black text-sm text-[#3A0A0F] font-mono">
                        {formatCurrency(categoryPrice(item, menuSectionId))}
                      </span>
                      {isCustomizable && (
                        <span className="text-[10px] bg-[#EAD8C0] text-[#3A0A0F] font-bold px-1.5 py-0.5 rounded border border-[#DFC9AF]">
                          Custom
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ================= RIGHT SIDE: 40% CART & CHECKOUT ================= */}
      <div className="w-[40%] flex flex-col bg-white h-full border-l border-[#EAD8C0] shadow-xl">
        {/* Cart Header */}
        <div className="p-4 border-b border-[#EAD8C0] flex items-center justify-between bg-[#FDF6EC] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#EAD8C0] text-[#3A0A0F] flex items-center justify-center font-bold shadow-xs">
              <ShoppingCart className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-[#3A0A0F] text-sm">Current Order</h3>
              <p className="text-[11px] text-[#6B4F48]">{items.length} unique item(s)</p>
            </div>
          </div>
          {items.length > 0 && (
            <button
              type="button"
              onClick={clearCart}
              className="text-xs text-red-600 hover:text-red-700 font-semibold flex items-center gap-1 p-1 hover:bg-[#FAF4F2] rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {postpaid && orderTable && cartSectionId !== menuSectionId && sections.length > 1 && (
          <p role="status" className="bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 border-b border-amber-200">
            {orderTable.tableName} uses {sections.find(s => s.id === cartSectionId)?.name ?? sections[0].name} prices in the cart.
            {' '}The menu shows {menuCategory?.name} prices.
          </p>
        )}
        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[#FAF4F2]/30">
          {items.length === 0 ? (
            <div className="h-full flex items-center justify-center">
              <EmptyState
                icon={<ShoppingCart className="w-8 h-8 text-[#5B0F1B]" />}
                title="Your cart is empty"
                description="Click on any menu item from the left panel to begin an order."
              />
            </div>
          ) : (
            items.map((cartItem) => (
              <CartItem
                key={cartItem.cartItemId}
                item={cartItem}
                onUpdateQuantity={updateQuantity}
                onRemove={removeItem}
              />
            ))
          )}
        </div>

        {/* Order Instructions & Totals Panel */}
        {items.length > 0 && (
          <div className="p-4 bg-[#FDF6EC] border-t border-[#EAD8C0] space-y-3.5 shrink-0">
            {/* Special Instructions */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B4F48] mb-1">
                Order Notes
              </label>
              <textarea
                rows={1}
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                placeholder="Kitchen notes (e.g. deliver together, extra napkins)"
                className="w-full text-xs rounded-xl border border-[#EAD8C0] p-2.5 bg-white text-[#3A0A0F] focus:border-[#3A0A0F] focus:ring-1 focus:ring-[#3A0A0F] focus:outline-none"
              />
            </div>

            {/* Price Calculations */}
            <div className="space-y-1.5 text-xs text-[#6B4F48]">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-semibold text-[#3A0A0F] font-mono">{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>GST / Tax ({taxRate}%)</span>
                <span className="font-semibold text-[#3A0A0F] font-mono">{formatCurrency(tax)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#EAD8C0] text-base font-black text-[#3A0A0F]">
                <span>Total Amount</span>
                <span className="text-[#3A0A0F] text-lg font-mono font-black">{formatCurrency(total)}</span>
              </div>
            </div>

            {postpaid ? (
              <div className="grid grid-cols-2 gap-2">
                <CheckoutPicker label="Table" placeholder="Select table" value={selectedTable}
                  options={pickerGroups.flatMap(group => group.rows.map(table => ({ value: table.id, label: table.tableName, group: sections.length > 1 ? group.name : undefined, disabled: !table.isActive, openOrders: openCounts.get(table.id) })))}
                  onSelect={setSelectedTable} />
                <CheckoutPicker label="Service type" placeholder="Unavailable" value={service}
                  options={[
                    { value: OrderType.DINE_IN, label: 'Dine-in', disabled: !dineInEnabled },
                    { value: OrderType.TAKEAWAY, label: 'Takeaway', disabled: !takeawayEnabled },
                  ]}
                  onSelect={setPreferredService} />
              </div>
            ) : (
            <div className="space-y-2 pt-1">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B4F48]">
                Payment Method
              </label>
              <TenderPicker method={paymentMethod} onChange={setPaymentMethod} split={split} />
            </div>

            )}

            {/* Confirm & Print Button */}
            <Button
              type="button"
              variant="primary"
              size="lg"
              disabled={!settings.data || (!postpaid && !split.valid) || (postpaid && (!service || !tables.some(t => t.id === selectedTable && t.isActive)))}
              isLoading={createOrderMutation.isPending}
              onClick={handleCheckoutClick}
              className="w-full font-bold shadow-md shadow-[#3A0A0F]/20 text-base rounded-xl"
            >
              Confirm &amp; Print ({formatCurrency(total)})
            </Button>
          </div>
        )}
      </div>

      {postpaid && pendingSection && (
        <Dialog open onClose={() => setPendingSectionId(null)} className="relative z-[100]">
          <div className="fixed inset-0 bg-[#3A0A0F]/50 backdrop-blur-sm" aria-hidden="true" />
          <div className="fixed inset-0 flex items-center justify-center p-4">
            <Dialog.Panel className="w-full max-w-sm rounded-2xl border border-[#EAD8C0] bg-[#FDF6EC] p-5 shadow-xl">
              <Dialog.Title className="break-words text-lg font-bold text-[#3A0A0F]">Switch to {pendingSection.name}?</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-[#6B4F48]">
                The menu will show this category’s prices.
              </Dialog.Description>
              <div className="mt-5 flex justify-end gap-2">
                <Button size="sm" variant="outline" onClick={() => setPendingSectionId(null)}>Cancel</Button>
                <Button size="sm" onClick={() => {
                  setPreferredCategory(pendingSection.id);
                  setSelectedCategoryId('all');
                  localStorage.setItem(preferenceKey, pendingSection.id);
                  setPendingSectionId(null);
                }}>Switch category</Button>
              </div>
            </Dialog.Panel>
          </div>
        </Dialog>
      )}

      {/* Item Customizations Modal */}
      <ItemCustomizationModal
        isOpen={!!customizingItem}
        onClose={() => setCustomizingItem(null)}
        menuItem={customizingItem}
        basePrice={customizingItem ? categoryPrice(customizingItem, menuSectionId) : undefined}
        onAddToCart={handleAddCustomized}
      />

      {/* Mandatory Order Type Selection Modal */}
      {!postpaid && isOrderTypeModalOpen && <OrderTypeModal
        dineInEnabled={dineInEnabled}
        takeawayEnabled={takeawayEnabled}
        servicesStatus={settings.status}
        isOpen={isOrderTypeModalOpen}
        onClose={() => setIsOrderTypeModalOpen(false)}
        onConfirm={handleConfirmOrderType}
        tables={tables}
        isSubmitting={createOrderMutation.isPending}
      />}

      {/* Order Success Token Dialog */}
      <Modal
        isOpen={!!createdOrder}
        onClose={() => setCreatedOrder(null)}
        maxWidth="md"
        showCloseButton={false}
      >
        <div className="flex flex-col items-center text-center p-4 space-y-4">
          <div className="w-16 h-16 rounded-full bg-[#DDF0E4] text-[#1F5A34] flex items-center justify-center">
            <CheckCircle2 className="w-10 h-10 stroke-[2.5]" />
          </div>

          {createdOrder?.billing_mode === 'POSTPAID' && !createdOrder.orderNumber ? (
            <div>
              <h3 className="text-xl font-extrabold text-[#3A0A0F]">Order processed to {createdOrder.table?.tableName}</h3>
              <p className="mt-1 text-sm text-[#6B4F48]">KOT queued for the kitchen.</p>
            </div>
          ) : <><div>
            <h3 className="text-xl font-extrabold text-[#3A0A0F]">Order Placed Successfully!</h3>
            <p className="text-xs text-[#6B4F48] mt-1">Automatic printing follows branch settings</p>
          </div>

          <div className="w-full bg-[#FAF4F2] border-2 border-[#EAD8C0] rounded-2xl p-6 shadow-inner space-y-1">
            <p className="text-xs font-bold text-[#6B4F48] uppercase tracking-widest">{createdOrder?.billing_mode === 'POSTPAID' ? 'Bill number' : 'Customer Token'}</p>
            <p className="text-5xl font-black text-[#3A0A0F] tracking-tight font-mono">
              #{createdOrder?.tokenNumber || createdOrder?.orderNumber}
            </p>
            <div className="pt-2 text-xs text-[#6B4F48] font-medium">
              {createdOrder?.billing_mode !== 'POSTPAID' && `Order #${createdOrder?.orderNumber} • `}{(String(createdOrder?.orderType || (createdOrder as any)?.order_type).toUpperCase().includes('DINE')) ? 'Dine-In' : 'Takeaway'}
            </div>
          </div>

          {createdOrder && <ManualPrintButtons key={createdOrder.id} order={createdOrder} />}</>}

          <Button
            type="button"
            variant="primary"
            size="lg"
            className="w-full font-bold"
            onClick={() => setCreatedOrder(null)}
          >
            Start Next Order
          </Button>
        </div>
      </Modal>

    </div>
  );
};

export default POSPage;
