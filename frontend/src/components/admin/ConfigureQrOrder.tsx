import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpDown } from 'lucide-react';
import toast from 'react-hot-toast';
import type { MenuItem } from '@/types';
import menuApi from '@/api/menu';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { formatCurrency } from '@/lib/utils';
import ConfirmPositionConflictModal from '@/components/common/ConfirmPositionConflictModal';
import {
  validateSequentialOrder,
  findConflictingItem,
  applyCascadingShift,
  formatGapErrorMessage,
} from '@/utils/orderUtils';

const featuredTab = { id: 'featured', name: '★ Featured Items' };

function belongsToTab(item: MenuItem, tabId: string) {
  return tabId === featuredTab.id ? item.isStarred : item.categoryId === tabId;
}

export default function ConfigureQrOrder({ initialCategoryId }: { initialCategoryId?: string }) {
  const queryClient = useQueryClient();
  // Category-wide Configure QR Order Modal State
  const [isConfigureQrOpen, setIsConfigureQrOpen] = useState(false);
  const [selectedQrCategoryId, setSelectedQrCategoryId] = useState<string>('');
  const [qrOrderDraft, setQrOrderDraft] = useState<Record<string, string>>({});
  const [confirmedQrOrders, setConfirmedQrOrders] = useState<Record<string, string>>({});
  const [qrConflictModal, setQrConflictModal] = useState<{
    isOpen: boolean;
    targetItemId: string;
    targetItemName: string;
    targetOrder: number;
    conflictingItemName?: string;
    categoryName?: string;
  }>({
    isOpen: false,
    targetItemId: '',
    targetItemName: '',
    targetOrder: 0,
  });

  // Fetch items & categories
  const { data: menuItems = [], isLoading: loadingItems } = useQuery({
    queryKey: ['menuItems'],
    queryFn: () => menuApi.getItems(),
    staleTime: 60 * 1000,
  });

  const { data: categories = [], isLoading: loadingCategories } = useQuery({
    queryKey: ['categories'],
    queryFn: menuApi.getCategories,
    staleTime: 60 * 1000,
  });

  const tabs = [featuredTab, ...categories];
  const featured = selectedQrCategoryId === featuredTab.id;
  const categoryName = tabs.find(tab => tab.id === selectedQrCategoryId)?.name || 'Category';

  // Category-wide QR Order Modal Handlers
  const handleOpenConfigureQrOrder = () => {
    const initialCat = initialCategoryId || featuredTab.id;
    setSelectedQrCategoryId(initialCat);
    syncQrOrdersForCategory(initialCat);
    setIsConfigureQrOpen(true);
  };

  const syncQrOrdersForCategory = (catId: string) => {
    const draft: Record<string, string> = {};
    menuItems.forEach((item: any) => {
      if (belongsToTab(item, catId)) {
        const ord = catId === featuredTab.id ? item.starredOrder : item.displayOrder;
        draft[item.id] = ord && Number(ord) > 0 ? String(ord) : '';
      }
    });
    setQrOrderDraft(draft);
    setConfirmedQrOrders(draft);
  };

  const handleSelectQrCategory = (catId: string) => {
    setSelectedQrCategoryId(catId);
    syncQrOrdersForCategory(catId);
  };

  const qrModalItems = useMemo(() => {
    return menuItems
      .filter(item => belongsToTab(item, selectedQrCategoryId))
      .sort((a: any, b: any) => {
        const ordA = Number(confirmedQrOrders[a.id] || 0);
        const ordB = Number(confirmedQrOrders[b.id] || 0);
        if (ordA > 0 && ordB > 0) return ordA - ordB;
        if (ordA > 0) return -1;
        if (ordB > 0) return 1;
        return a.name.localeCompare(b.name);
      });
  }, [menuItems, selectedQrCategoryId, confirmedQrOrders]);

  const handleSetQrPosition = (item: any, newPosStr: string) => {
    const parsed = parseInt(newPosStr.trim() || '0', 10);
    const targetOrder = isNaN(parsed) || parsed <= 0 ? 0 : parsed;

    const currentConfirmed = parseInt(confirmedQrOrders[item.id] || '0', 10) || 0;
    if (targetOrder === currentConfirmed) {
      setQrOrderDraft((prev) => ({
        ...prev,
        [item.id]: targetOrder > 0 ? String(targetOrder) : '',
      }));
      return;
    }

    const itemsInCat = qrModalItems
      .map((it: any) => ({
        id: it.id,
        name: it.name,
        order: parseInt(confirmedQrOrders[it.id] || '0', 10) || 0,
      }));

    if (targetOrder === 0) {
      const shifted = applyCascadingShift(itemsInCat, item.id, 0);
      const newDraft: Record<string, string> = {};
      itemsInCat.forEach((it) => {
        const v = shifted[it.id] || 0;
        newDraft[it.id] = v > 0 ? String(v) : '';
      });
      setConfirmedQrOrders(newDraft);
      setQrOrderDraft(newDraft);
      return;
    }

    const otherOrders = itemsInCat.filter((it) => it.id !== item.id).map((it) => it.order);
    const seqCheck = validateSequentialOrder(targetOrder, otherOrders, `${categoryName} (QR Menu)`, currentConfirmed);
    if (!seqCheck.valid) {
      toast.error(seqCheck.message!);
      setQrOrderDraft((prev) => ({
        ...prev,
        [item.id]: currentConfirmed > 0 ? String(currentConfirmed) : '',
      }));
      return;
    }

    const conflict = findConflictingItem(targetOrder, itemsInCat, item.id);
    if (conflict) {
      setQrConflictModal({
        isOpen: true,
        targetItemId: item.id,
        targetItemName: item.name,
        targetOrder,
        conflictingItemName: conflict.name,
        categoryName,
      });
      return;
    }

    const shifted = applyCascadingShift(itemsInCat, item.id, targetOrder);
    const newDraft: Record<string, string> = {};
    itemsInCat.forEach((it) => {
      const v = shifted[it.id] || 0;
      newDraft[it.id] = v > 0 ? String(v) : '';
    });
    setConfirmedQrOrders(newDraft);
    setQrOrderDraft(newDraft);
  };

  const handleConfirmQrConflict = () => {
    const { targetItemId, targetOrder } = qrConflictModal;
    const itemsInCat = qrModalItems
      .map((it: any) => ({
        id: it.id,
        name: it.name,
        order: parseInt(confirmedQrOrders[it.id] || '0', 10) || 0,
      }));

    const shifted = applyCascadingShift(itemsInCat, targetItemId, targetOrder);
    const newDraft: Record<string, string> = {};
    itemsInCat.forEach((it) => {
      const v = shifted[it.id] || 0;
      newDraft[it.id] = v > 0 ? String(v) : '';
    });
    setConfirmedQrOrders(newDraft);
    setQrOrderDraft(newDraft);
    setQrConflictModal((prev) => ({ ...prev, isOpen: false }));

    const ordersToUpdate = itemsInCat.map((item: any) => ({
      id: item.id,
      displayOrder: shifted[item.id] || 0,
    }));

    updateQrOrderMutation.mutate(ordersToUpdate);
  };

  const handleCancelQrConflict = () => {
    const targetId = qrConflictModal.targetItemId;
    const prevVal = confirmedQrOrders[targetId] || '';
    setQrOrderDraft((prev) => ({
      ...prev,
      [targetId]: prevVal,
    }));
    setQrConflictModal((prev) => ({ ...prev, isOpen: false }));
  };

  const handleClearQrFiltered = () => {
    const itemsInCat = qrModalItems;
    const cleared: Record<string, string> = {};
    itemsInCat.forEach((it) => {
      cleared[it.id] = '';
    });
    setConfirmedQrOrders(cleared);
    setQrOrderDraft(cleared);
  };

  const updateQrOrderMutation = useMutation({
    mutationFn: (orders: Array<{ id: string; displayOrder: number }>) =>
      menuApi.updateQrOrder(orders, featured ? 'featured' : 'category'),
    onSuccess: (items) => {
      queryClient.setQueryData(['menuItems'], items);
      toast.success('QR menu positions updated for this category!');
      queryClient.invalidateQueries({ queryKey: ['publicMenu'] });
      setIsConfigureQrOpen(false);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update QR order');
    },
  });

  const handleSaveQrOrder = () => {
    const itemsInCat = qrModalItems;
    const mergedOrders: Record<string, string> = { ...confirmedQrOrders };
    Object.entries(qrOrderDraft).forEach(([id, val]) => {
      if (val !== undefined && val !== '') mergedOrders[id] = val;
    });

    const assigned = itemsInCat
      .map((it) => ({
        id: it.id,
        pos: parseInt(mergedOrders[it.id]?.trim() || '0', 10) || 0,
      }))
      .filter((x) => x.pos > 0)
      .sort((a, b) => a.pos - b.pos);

    // Validate no duplicates
    const posCounts: Record<number, number> = {};
    for (const a of assigned) {
      posCounts[a.pos] = (posCounts[a.pos] || 0) + 1;
      if (posCounts[a.pos] > 1) {
        toast.error(`Multiple items in this category have position #${a.pos}. Please resolve duplicates before saving.`);
        return;
      }
    }

    // Validate no gaps
    for (let i = 0; i < assigned.length; i++) {
      if (assigned[i].pos !== i + 1) {
        toast.error(formatGapErrorMessage(i + 1, assigned[i].pos, `${categoryName} (QR Menu)`));
        return;
      }
    }

    const ordersToUpdate = itemsInCat.map((item: any) => ({
      id: item.id,
      displayOrder: parseInt(mergedOrders[item.id] || '0', 10) || 0,
    }));
    updateQrOrderMutation.mutate(ordersToUpdate);
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        leftIcon={<ArrowUpDown className="w-4 h-4 text-[#5B0F1B]" />}
        disabled={loadingItems || loadingCategories}
        onClick={handleOpenConfigureQrOrder}
        className="font-bold border-[#EAD8C0] text-[#3A0A0F] hover:bg-[#FAF4F2] rounded-xl px-4"
      >
        Configure QR Order
      </Button>
      {/* Configure QR Items Order Modal */}
      <Modal
        isOpen={isConfigureQrOpen}
        onClose={() => setIsConfigureQrOpen(false)}
        title="Configure QR Menu Order"
        description="Set the customer mobile QR menu order within each category. Position 1 appears at the top of that category, then 2, 3... Optional."
        maxWidth="2xl"
        fixedHeight
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsConfigureQrOpen(false)}
              disabled={updateQrOrderMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={handleSaveQrOrder}
              isLoading={updateQrOrderMutation.isPending}
              className="font-bold px-6 shadow-sm"
            >
              {featured ? 'Save Featured Order' : 'Save Category QR Order'}
            </Button>
          </div>
        }
      >
        <div className="flex h-full flex-col gap-4 pt-1">
          {/* Category Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 border-b border-[#EAD8C0] shrink-0">
            {tabs.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleSelectQrCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
                  selectedQrCategoryId === cat.id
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
              💡 Set numeric positions for <strong>{categoryName}</strong>. Position starts at #1 for each category. Gaps and duplicates are prevented.
            </p>
            <button
              type="button"
              onClick={handleClearQrFiltered}
              className="text-[11px] font-bold text-[#5B0F1B] hover:underline whitespace-nowrap cursor-pointer"
            >
              Clear Category Positions
            </button>
          </div>

          {/* Items List */}
          <div className="min-h-24 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] space-y-2 divide-y divide-neutral-100">
            {qrModalItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-stone-500">
                {featured ? 'Star a menu item to include it here.' : 'No items found in this category.'}
              </div>
            ) : (
              qrModalItems.map((item: any) => {
                const currentVal = qrOrderDraft[item.id] ?? '';
                return (
                  <div
                    key={item.id}
                    className="pt-2 flex items-center justify-between gap-3 p-2 rounded-xl hover:bg-[#FAF4F2]/50 transition-colors"
                  >
                    <div className="flex-1 min-w-0">
                      <h4 className="font-bold text-sm text-[#3A0A0F] truncate">{item.name}</h4>
                      <p className="text-xs text-[#6B4F48] font-mono mt-0.5">
                        {formatCurrency(item.price)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSetQrPosition(item, '1')}
                        className="text-[11px] font-bold text-[#5B0F1B] hover:bg-[#FAF4F2] px-2 py-1 rounded-lg border border-[#EAD8C0] transition-colors cursor-pointer"
                        title="Set to position 1 (Top in category)"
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
                            setQrOrderDraft((prev) => ({
                              ...prev,
                              [item.id]: val,
                            }));
                          }}
                          onBlur={(e) => handleSetQrPosition(item, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          placeholder="#QR Pos"
                          className="w-full text-center text-sm font-bold font-mono py-1.5 px-2 bg-white rounded-lg border border-[#EAD8C0] focus:border-[#3A0A0F] focus:ring-1 focus:ring-[#3A0A0F]"
                        />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Modal>

      {/* Confirmation Modal for Category QR Position Conflict */}
      <ConfirmPositionConflictModal
        isOpen={qrConflictModal.isOpen}
        onClose={handleCancelQrConflict}
        onConfirm={handleConfirmQrConflict}
        targetItemName={qrConflictModal.targetItemName}
        targetOrder={qrConflictModal.targetOrder}
        conflictingItemName={qrConflictModal.conflictingItemName}
        scopeLabel={qrConflictModal.categoryName ? `${qrConflictModal.categoryName} (QR Menu)` : 'this category'}
      />
    </>
  );
}
