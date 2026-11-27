import PrintQueue from '@/components/pos/PrintQueue';
import ManualPrintButtons from '@/components/pos/ManualPrintButtons';
import settingsApi from '@/api/settings';
import useSuperAdminStore from '@/store/superAdmin';
import { useSocketEvent } from '@/hooks/useSocket';
import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, ShoppingCart, CheckCircle2, RotateCcw, ArrowUpDown } from 'lucide-react';
import toast from 'react-hot-toast';

import menuApi from '@/api/menu';
import tablesApi from '@/api/tables';
import ordersApi from '@/api/orders';
import useCartStore from '@/store/cart';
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
import CartItem from '@/components/pos/CartItem';
import OrderTypeModal from '@/components/pos/OrderTypeModal';
import ItemCustomizationModal from '@/components/pos/ItemCustomizationModal';
import ConfirmPositionConflictModal from '@/components/common/ConfirmPositionConflictModal';
import {
  validateSequentialOrder,
  findConflictingItem,
  applyCascadingShift,
  formatGapErrorMessage,
} from '@/utils/orderUtils';

export const POSPage: React.FC = () => {
  const queryClient = useQueryClient();
  const business = useAuthStore((state) => state.business);
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';

  const branch = useSuperAdminStore(state => state.activeBranchId);
  const settings = useQuery({
    queryKey: ['pos-service-types', user?.id, branch],
    queryFn: settingsApi.getOrderServices,
    refetchOnMount: 'always',
    refetchInterval: 15000,
  });
  useSocketEvent('ordering_status_changed', () => { void settings.refetch(); });
  const dineInEnabled = settings.data?.dineInEnabled === true;
  const takeawayEnabled = settings.data?.takeawayEnabled === true;

  // Search & Category Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');

  // Modals state
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [isOrderTypeModalOpen, setIsOrderTypeModalOpen] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);

  // Configure POS Order Modal State (Admin only)
  const [isConfigureOrderOpen, setIsConfigureOrderOpen] = useState(false);
  const [posOrderDraft, setPosOrderDraft] = useState<Record<string, string>>({});
  const [confirmedPosOrders, setConfirmedPosOrders] = useState<Record<string, string>>({});
  const [configureCategoryFilter, setConfigureCategoryFilter] = useState<string>('all');
  const [posConflictModal, setPosConflictModal] = useState<{
    isOpen: boolean;
    targetItemId: string;
    targetItemName: string;
    targetOrder: number;
    conflictingItemName?: string;
  }>({
    isOpen: false,
    targetItemId: '',
    targetItemName: '',
    targetOrder: 0,
  });

  // Payment Selection in Cart
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [cashReceived, setCashReceived] = useState<string>('');
  const [transactionRef, setTransactionRef] = useState<string>('');

  // Cart Store
  const {
    items,
    addItem,
    removeItem,
    updateQuantity,
    clearCart,
    getSubtotal,
    getTax,
    getTotal,
    specialInstructions,
    setSpecialInstructions,
  } = useCartStore();

  const taxRate = business?.taxRate ?? 5;
  const subtotal = getSubtotal();
  const tax = getTax(taxRate);
  const total = getTotal(taxRate);

  // Queries with 5-minute cache for instant instantaneous tab switches
  const { data: categories = [], isLoading: isLoadingCategories } = useQuery({
    queryKey: ['categories'],
    queryFn: menuApi.getCategories,
    staleTime: 5 * 60 * 1000,
  });

  const { data: menuItems = [], isLoading: isLoadingItems } = useQuery({
    queryKey: ['menuItems'],
    queryFn: () => menuApi.getItems(),
    staleTime: 5 * 60 * 1000,
  });

  const { data: tables = [] } = useQuery({
    queryKey: ['tables'],
    queryFn: tablesApi.getTables,
    staleTime: 5 * 60 * 1000,
  });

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

  // Filtered menu items
  const filteredItems = useMemo(() => {
    const matching = menuItems.filter((item) => {
      const itemCatId = item.categoryId || (item as any).category_id;
      const matchesCategory =
        selectedCategoryId === 'all' || itemCatId === selectedCategoryId;
      const matchesSearch =
        !searchQuery.trim() ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesCategory && matchesSearch;
    });

    return sortItemsForPos(matching);
  }, [menuItems, selectedCategoryId, searchQuery]);

  // Open Configure POS Order Modal
  const handleOpenConfigureOrder = () => {
    const draft: Record<string, string> = {};
    menuItems.forEach((item: any) => {
      const posOrd = item.posDisplayOrder ?? item.pos_display_order;
      draft[item.id] = posOrd && Number(posOrd) > 0 ? String(posOrd) : '';
    });
    setPosOrderDraft(draft);
    setConfirmedPosOrders(draft);
    setConfigureCategoryFilter(selectedCategoryId);
    setIsConfigureOrderOpen(true);
  };

  // Mutation to save POS orders
  const updatePosOrderMutation = useMutation({
    mutationFn: (orders: Array<{ id: string; posDisplayOrder: number }>) =>
      menuApi.updatePosOrder(orders),
    onSuccess: (items) => {
      toast.success('POS items order updated for all profiles!');
      queryClient.setQueryData(['menuItems'], items);
      setIsConfigureOrderOpen(false);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update POS order');
    },
  });

  const handleSetPosPosition = (item: MenuItem, newPosStr: string) => {
    const parsed = parseInt(newPosStr.trim() || '0', 10);
    const targetOrder = isNaN(parsed) || parsed <= 0 ? 0 : parsed;

    const currentConfirmed = parseInt(confirmedPosOrders[item.id] || '0', 10) || 0;
    if (targetOrder === currentConfirmed) {
      setPosOrderDraft((prev) => ({
        ...prev,
        [item.id]: targetOrder > 0 ? String(targetOrder) : '',
      }));
      return;
    }

    const itemsList = menuItems.map((it: any) => ({
      id: it.id,
      name: it.name,
      order: parseInt(confirmedPosOrders[it.id] || '0', 10) || 0,
    }));

    if (targetOrder === 0) {
      // Clearing item position
      const shifted = applyCascadingShift(itemsList, item.id, 0);
      const newDraft: Record<string, string> = {};
      menuItems.forEach((it: any) => {
        const v = shifted[it.id] || 0;
        newDraft[it.id] = v > 0 ? String(v) : '';
      });
      setConfirmedPosOrders(newDraft);
      setPosOrderDraft(newDraft);
      return;
    }

    // 1. Check gap rule: cannot set 4 or 5 if 3 is missing
    const otherOrders = itemsList.filter((it) => it.id !== item.id).map((it) => it.order);
    const seqCheck = validateSequentialOrder(targetOrder, otherOrders, 'POS Screen', currentConfirmed);
    if (!seqCheck.valid) {
      toast.error(seqCheck.message!);
      setPosOrderDraft((prev) => ({
        ...prev,
        [item.id]: currentConfirmed > 0 ? String(currentConfirmed) : '',
      }));
      return;
    }

    // 2. Check conflict rule
    const conflict = findConflictingItem(targetOrder, itemsList, item.id);
    if (conflict) {
      setPosConflictModal({
        isOpen: true,
        targetItemId: item.id,
        targetItemName: item.name,
        targetOrder,
        conflictingItemName: conflict.name,
      });
      return;
    }

    // No conflict: set position
    const newDraft: Record<string, string> = { ...confirmedPosOrders };
    newDraft[item.id] = String(targetOrder);
    setConfirmedPosOrders(newDraft);
    setPosOrderDraft(newDraft);
  };

  const handleConfirmPosConflict = async () => {
    const { targetItemId, targetOrder } = posConflictModal;
    const itemsList = menuItems.map((it: any) => ({
      id: it.id,
      name: it.name,
      order: parseInt(confirmedPosOrders[it.id] || '0', 10) || 0,
    }));
    const shifted = applyCascadingShift(itemsList, targetItemId, targetOrder);
    const newDraft: Record<string, string> = {};
    menuItems.forEach((it: any) => {
      const v = shifted[it.id] || 0;
      newDraft[it.id] = v > 0 ? String(v) : '';
    });
    setConfirmedPosOrders(newDraft);
    setPosOrderDraft(newDraft);
    setPosConflictModal((prev) => ({ ...prev, isOpen: false }));

    // Persist immediately to backend so the new order is truly saved
    const ordersToUpdate = menuItems.map((item: any) => ({
      id: item.id,
      posDisplayOrder: shifted[item.id] || 0,
    }));

    try {
      await updatePosOrderMutation.mutateAsync(ordersToUpdate);
      toast.success(`Position #${targetOrder} force set with cascading reorder.`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update POS order');
    }
  };

  const handleCancelPosConflict = () => {
    const targetId = posConflictModal.targetItemId;
    const prevVal = confirmedPosOrders[targetId] || '';
    setPosOrderDraft((prev) => ({
      ...prev,
      [targetId]: prevVal,
    }));
    setPosConflictModal((prev) => ({ ...prev, isOpen: false }));
  };

  const handleClearFiltered = () => {
    const cleared: Record<string, string> = { ...confirmedPosOrders };
    modalItems.forEach((it) => {
      cleared[it.id] = '';
    });
    const remainingItems = menuItems
      .map((it: any) => ({ id: it.id, order: parseInt(cleared[it.id] || '0', 10) || 0 }))
      .filter((x) => x.order > 0)
      .sort((a, b) => a.order - b.order);

    const reindexed: Record<string, string> = {};
    menuItems.forEach((it: any) => {
      reindexed[it.id] = '';
    });
    remainingItems.forEach((it, idx) => {
      reindexed[it.id] = String(idx + 1);
    });
    setConfirmedPosOrders(reindexed);
    setPosOrderDraft(reindexed);
  };

  const handleSavePosOrder = () => {
    // Merge drafts in case inputs were modified without blur
    const mergedOrders: Record<string, string> = { ...confirmedPosOrders };
    Object.entries(posOrderDraft).forEach(([id, val]) => {
      if (val !== undefined) mergedOrders[id] = val;
    });

    const assigned = Object.entries(mergedOrders)
      .map(([id, val]) => ({ id, pos: parseInt(val?.trim() || '0', 10) || 0 }))
      .filter((x) => x.pos > 0)
      .sort((a, b) => a.pos - b.pos);

    // Validate no duplicates
    const posCounts: Record<number, number> = {};
    for (const a of assigned) {
      posCounts[a.pos] = (posCounts[a.pos] || 0) + 1;
      if (posCounts[a.pos] > 1) {
        toast.error(`Multiple items have the same POS position #${a.pos}. Please resolve duplicate positions before saving.`);
        return;
      }
    }

    // Validate no gaps
    for (let i = 0; i < assigned.length; i++) {
      if (assigned[i].pos !== i + 1) {
        toast.error(formatGapErrorMessage(i + 1, assigned[i].pos, 'POS Screen'));
        return;
      }
    }

    const ordersToUpdate = menuItems.map((item: any) => ({
      id: item.id,
      posDisplayOrder: parseInt(mergedOrders[item.id]?.trim() || '0', 10) || 0,
    }));
    updatePosOrderMutation.mutate(ordersToUpdate);
  };

  // Modal Items for POS Order Configuration
  const modalItems = useMemo(() => {
    const filtered = menuItems.filter((item) => {
      if (configureCategoryFilter === 'all') return true;
      const itemCatId = item.categoryId || (item as any).category_id;
      return itemCatId === configureCategoryFilter;
    });

    return sortItemsForPos(filtered);
  }, [menuItems, configureCategoryFilter]);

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
      setCreatedOrder(order);
      setIsOrderTypeModalOpen(false);
      clearCart();
      setCashReceived('');
      setTransactionRef('');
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
    setIsOrderTypeModalOpen(true);
  };

  // Handle Order Type Confirmation
  const handleConfirmOrderType = (orderType: OrderType, tableId?: string | null) => {
    const payload = {
      source: OrderSource.POS,
      orderType,
      tableId: tableId || null,
      paymentMethod,
      specialInstructions: specialInstructions || undefined,
      cashReceived: paymentMethod === PaymentMethod.CASH && cashReceived ? parseFloat(cashReceived) : undefined,
      transactionReference: paymentMethod === PaymentMethod.UPI && transactionRef ? transactionRef : undefined,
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
                  selectedCategoryId === 'all'
                    ? 'bg-[#3A0A0F] text-white shadow-[#3A0A0F]/20'
                    : 'bg-white text-[#3A0A0F] hover:bg-[#EAD8C0]/40 border border-[#EAD8C0]'
                }`}
              >
                All Items ({menuItems.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all shadow-xs ${
                    selectedCategoryId === cat.id
                      ? 'bg-[#3A0A0F] text-white shadow-[#3A0A0F]/20'
                      : 'bg-white text-[#3A0A0F] hover:bg-[#EAD8C0]/40 border border-[#EAD8C0]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {(isAdmin || user?.role === 'CASHIER') && <PrintQueue branch={printBranch} />}
            {isAdmin && (
              <button
                type="button"
                onClick={handleOpenConfigureOrder}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all bg-white hover:bg-[#FAF4F2] text-[#3A0A0F] border border-[#DFC9AF] shrink-0 shadow-xs active:scale-95 cursor-pointer"
                title="Configure POS Item Order across all profiles"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-[#5B0F1B]" />
                <span className="hidden sm:inline">Set POS Order</span>
              </button>
            )}
          </div>
        </div>

        {/* Menu Items Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          {(isLoadingItems || isLoadingCategories) && menuItems.length === 0 ? (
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
                        {formatCurrency(item.price)}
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

            {/* Payment Method Selector */}
            <div className="space-y-2 pt-1">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B4F48]">
                Payment Method
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod(PaymentMethod.CASH)}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 min-h-[40px] ${
                    paymentMethod === PaymentMethod.CASH
                      ? 'border-[#3A0A0F] bg-[#3A0A0F] text-white shadow-xs'
                      : 'border-[#EAD8C0] bg-white text-[#3A0A0F] hover:bg-[#EAD8C0]/30'
                  }`}
                >
                  💵 Cash
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod(PaymentMethod.UPI)}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 min-h-[40px] ${
                    paymentMethod === PaymentMethod.UPI
                      ? 'border-[#3A0A0F] bg-[#3A0A0F] text-white shadow-xs'
                      : 'border-[#EAD8C0] bg-white text-[#3A0A0F] hover:bg-[#EAD8C0]/30'
                  }`}
                >
                  📱 UPI
                </button>
              </div>

              {/* Cash received optional field */}
              {paymentMethod === PaymentMethod.CASH && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    placeholder="Cash Received (₹)"
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    className="w-1/2 text-xs p-2 rounded-xl border border-[#EAD8C0] text-[#3A0A0F]"
                  />
                  {cashReceived && parseFloat(cashReceived) >= total && (
                    <span className="text-xs font-bold text-[#1F5A34]">
                      Change: {formatCurrency(parseFloat(cashReceived) - total)}
                    </span>
                  )}
                </div>
              )}

              {/* UPI Reference optional field */}
              {paymentMethod === PaymentMethod.UPI && (
                <input
                  type="text"
                  placeholder="UPI Ref / Transaction ID (Optional)"
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  className="w-full text-xs p-2 rounded-xl border border-[#EAD8C0] text-[#3A0A0F]"
                />
              )}
            </div>

            {/* Confirm & Print Button */}
            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={handleCheckoutClick}
              className="w-full font-bold shadow-md shadow-[#3A0A0F]/20 text-base rounded-xl"
            >
              Confirm & Print ({formatCurrency(total)})
            </Button>
          </div>
        )}
      </div>

      {/* Item Customizations Modal */}
      <ItemCustomizationModal
        isOpen={!!customizingItem}
        onClose={() => setCustomizingItem(null)}
        menuItem={customizingItem}
        onAddToCart={handleAddCustomized}
      />

      {/* Mandatory Order Type Selection Modal */}
      {isOrderTypeModalOpen && <OrderTypeModal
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

          <div>
            <h3 className="text-xl font-extrabold text-[#3A0A0F]">Order Placed Successfully!</h3>
            <p className="text-xs text-[#6B4F48] mt-1">Automatic printing follows branch settings</p>
          </div>

          <div className="w-full bg-[#FAF4F2] border-2 border-[#EAD8C0] rounded-2xl p-6 shadow-inner space-y-1">
            <p className="text-xs font-bold text-[#6B4F48] uppercase tracking-widest">Customer Token</p>
            <p className="text-5xl font-black text-[#3A0A0F] tracking-tight font-mono">
              #{createdOrder?.tokenNumber || createdOrder?.orderNumber}
            </p>
            <div className="pt-2 text-xs text-[#6B4F48] font-medium">
              Order #{createdOrder?.orderNumber} • {(String(createdOrder?.orderType || (createdOrder as any)?.order_type).toUpperCase().includes('DINE')) ? 'Dine-In' : 'Takeaway'}
            </div>
          </div>

          {createdOrder && <ManualPrintButtons key={createdOrder.id} order={createdOrder} />}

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

      {/* Configure POS Items Order Modal (Admins only) */}
      <Modal
        isOpen={isConfigureOrderOpen}
        onClose={() => setIsConfigureOrderOpen(false)}
        title="Configure POS Item Order"
        description="Set where items appear in the POS grid across all profiles (Cashier, Admin, Staff). Items with position 1 appear at the top, then 2, 3... Optional."
        maxWidth="2xl"
        fixedHeight
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsConfigureOrderOpen(false)}
              disabled={updatePosOrderMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={handleSavePosOrder}
              isLoading={updatePosOrderMutation.isPending}
              className="font-bold px-6 shadow-sm"
            >
              Save POS Order
            </Button>
          </div>
        }
      >
        <div className="flex h-full flex-col gap-4 pt-1">
          {/* Category Filter Tabs inside modal */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 border-b border-[#EAD8C0] shrink-0">
            <button
              type="button"
              onClick={() => setConfigureCategoryFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
                configureCategoryFilter === 'all'
                  ? 'bg-[#3A0A0F] text-white shadow-xs'
                  : 'bg-stone-100 text-[#3A0A0F] hover:bg-stone-200'
              }`}
            >
              All Categories ({menuItems.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setConfigureCategoryFilter(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
                  configureCategoryFilter === cat.id
                    ? 'bg-[#3A0A0F] text-white shadow-xs'
                    : 'bg-stone-100 text-[#3A0A0F] hover:bg-stone-200'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {/* Quick instructions / tips */}
          <div className="p-3 bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl text-xs text-[#6B4F48] flex items-center justify-between gap-2 shrink-0">
            <p>
              💡 Set a numeric position (e.g. <strong>1</strong> for top item, <strong>2</strong> for second). Leave empty for default order. Conflicting positions are prompted to shift automatically.
            </p>
            <button
              type="button"
              onClick={handleClearFiltered}
              className="text-[11px] font-bold text-[#5B0F1B] hover:underline whitespace-nowrap cursor-pointer"
            >
              Clear Filtered
            </button>
          </div>

          {/* Items List */}
          <div className="min-h-24 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] space-y-2 divide-y divide-neutral-100">
            {modalItems.map((item) => {
              const currentVal = posOrderDraft[item.id] ?? '';
              const categoryName = categories.find((c) => c.id === (item.categoryId || (item as any).category_id))?.name || 'Item';

              return (
                <div
                  key={item.id}
                  className="pt-2 flex items-center justify-between gap-3 p-2 rounded-xl hover:bg-[#FAF4F2]/50 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-sm text-[#3A0A0F] truncate">{item.name}</h4>
                      <span className="text-[10px] font-bold text-neutral-500 bg-neutral-100 px-2 py-0.5 rounded-md uppercase">
                        {categoryName}
                      </span>
                    </div>
                    <p className="text-xs text-[#6B4F48] font-mono mt-0.5">
                      {formatCurrency(item.price)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSetPosPosition(item, '1')}
                      className="text-[11px] font-bold text-[#5B0F1B] hover:bg-[#FAF4F2] px-2 py-1 rounded-lg border border-[#EAD8C0] transition-colors cursor-pointer"
                      title="Set to position 1 (Top)"
                    >
                      Make #1
                    </button>
                    <div className="w-24">
                      <input
                        type="number"
                        min="1"
                        value={currentVal}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPosOrderDraft((prev) => ({
                            ...prev,
                            [item.id]: val,
                          }));
                        }}
                        onBlur={(e) => handleSetPosPosition(item, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        placeholder="Pos #"
                        className="w-full text-center text-sm font-bold font-mono py-1.5 px-2 bg-white rounded-lg border border-[#EAD8C0] focus:border-[#3A0A0F] focus:ring-1 focus:ring-[#3A0A0F]"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Modal>

      {/* Confirmation Modal for Position Conflict */}
      <ConfirmPositionConflictModal
        isOpen={posConflictModal.isOpen}
        onClose={handleCancelPosConflict}
        onConfirm={handleConfirmPosConflict}
        targetItemName={posConflictModal.targetItemName}
        targetOrder={posConflictModal.targetOrder}
        conflictingItemName={posConflictModal.conflictingItemName}
        scopeLabel="POS Screen"
      />
    </div>
  );
};

export default POSPage;
