import React, { useState, useMemo, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  UtensilsCrossed,
  Upload,
  Camera,
  Crop,
  Star,
  ChefHat,
  Flame,
  Sparkles,
  ArrowUpDown,
  Layers
} from 'lucide-react';
import toast from 'react-hot-toast';

import menuApi from '@/api/menu';
import { MenuItem, ModifierGroup, SelectionType } from '@/types';
import { formatCurrency } from '@/lib/utils';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import EmptyState from '@/components/ui/EmptyState';
import Spinner from '@/components/ui/Spinner';
import ModifierManagement from './ModifierManagement';
import ImageAdjustModal from '@/components/admin/ImageAdjustModal';
import ConfirmPositionConflictModal from '@/components/common/ConfirmPositionConflictModal';
import {
  validateSequentialOrder,
  findConflictingItem,
  applyCascadingShift,
  formatGapErrorMessage,
} from '@/utils/orderUtils';

export const MenuItemsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('all');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Form Fields
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [rawImageToAdjust, setRawImageToAdjust] = useState('');
  const [preparationTimeMinutes, setPreparationTimeMinutes] = useState('10');
  const [isAvailable, setIsAvailable] = useState(true);
  const [displayOrder, setDisplayOrder] = useState('');
  const [posDisplayOrder, setPosDisplayOrder] = useState('');
  const [isChefsSpecial, setIsChefsSpecial] = useState(false);
  const [isTodaysSpecial, setIsTodaysSpecial] = useState(false);
  const [isStarred, setIsStarred] = useState(false);
  const [starredOrder, setStarredOrder] = useState('');
  const [showStarredBadge, setShowStarredBadge] = useState(true);
  const [starredBadgeText, setStarredBadgeText] = useState('Featured');
  const [applyToAllOnSave, setApplyToAllOnSave] = useState(false);
  const [modifierGroups, setModifierGroups] = useState<ModifierGroup[]>([]);

  // Single-item position conflict & pending shifts
  const [itemConflictModal, setItemConflictModal] = useState<{
    isOpen: boolean;
    type: 'qr' | 'pos';
    targetOrder: number;
    conflictingItemName?: string;
    scopeLabel?: string;
    autoSaveOnConfirm?: boolean;
  }>({
    isOpen: false,
    type: 'qr',
    targetOrder: 0,
    autoSaveOnConfirm: false,
  });
  const [pendingQrShift, setPendingQrShift] = useState<Record<string, number> | null>(null);
  const [pendingPosShift, setPendingPosShift] = useState<Record<string, number> | null>(null);
  const [qrOrderError, setQrOrderError] = useState<string | null>(null);
  const [posOrderError, setPosOrderError] = useState<string | null>(null);
  const confirmedQrTarget = useRef<number | null>(null);
  const confirmedPosTarget = useRef<number | null>(null);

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

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: menuApi.getCategories,
    staleTime: 60 * 1000,
  });

  // Filter items
  const filteredItems = useMemo(() => {
    return menuItems.map((item: any) => ({
      ...item,
      categoryId: item.categoryId || item.category_id,
      imageUrl: item.imageUrl || item.image_url || '',
      isAvailable: item.isAvailable !== undefined ? item.isAvailable : (item.is_available !== undefined ? item.is_available : true),
      price: Number(item.price || 0),
      displayOrder: item.displayOrder ?? item.display_order ?? 0,
      posDisplayOrder: item.posDisplayOrder ?? item.pos_display_order ?? 0,
      isChefsSpecial: Boolean(item.isChefsSpecial ?? item.is_chefs_special ?? false),
      isTodaysSpecial: Boolean(item.isTodaysSpecial ?? item.is_todays_special ?? false),
      isStarred: Boolean(item.isStarred ?? item.is_starred ?? false),
      starredOrder: item.starredOrder ?? item.starred_order ?? 0,
      showStarredBadge: item.showStarredBadge !== undefined ? Boolean(item.showStarredBadge) : (item.show_starred_badge !== undefined ? Boolean(item.show_starred_badge) : true),
      starredBadgeText: item.starredBadgeText || item.starred_badge_text || 'Featured',
      modifierGroups: (item.modifierGroups || item.modifier_groups || []).map((g: any, gIdx: number) => ({
        id: g.id || `temp-${gIdx}`,
        businessId: g.businessId || g.business_id || '',
        name: g.name,
        selectionType: g.selectionType || g.selection_type || SelectionType.SINGLE,
        minSelections: g.minSelections ?? g.min_selections ?? 0,
        maxSelections: g.maxSelections ?? g.max_selections ?? 1,
        isRequired: g.isRequired ?? g.is_required ?? false,
        options: (g.options || []).map((o: any, oIdx: number) => ({
          id: o.id || `opt-${gIdx}-${oIdx}`,
          modifierGroupId: o.modifierGroupId || o.group_id || g.id,
          name: o.name,
          price: Number(o.price ?? o.additionalPrice ?? o.additional_price ?? 0),
          isAvailable: o.isAvailable ?? o.is_available ?? true,
          displayOrder: o.displayOrder ?? o.display_order ?? oIdx,
        })),
      })),
    })).filter((item: any) => {
      const matchCat =
        selectedCategoryFilter === 'all' || item.categoryId === selectedCategoryFilter;
      const matchSearch =
        !searchQuery.trim() ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchCat && matchSearch;
    });
  }, [menuItems, selectedCategoryFilter, searchQuery]);

  // Open Create or Edit Modal
  const handleOpenModal = (item?: MenuItem) => {
    if (item) {
      setEditingItem(item);
      setName(item.name);
      setDescription(item.description || '');
      setPrice(String(item.price));
      setCategoryId(item.categoryId || (item as any).category_id || categories[0]?.id || '');
      setImageUrl(item.imageUrl || (item as any).image_url || '');
      setPreparationTimeMinutes(String(item.preparationTimeMinutes || (item as any).preparation_time || 10));
      setIsAvailable(item.isAvailable !== undefined ? item.isAvailable : ((item as any).is_available ?? true));
      setDisplayOrder(
        item.displayOrder !== undefined && item.displayOrder !== null
          ? String(item.displayOrder || '')
          : ((item as any).display_order ? String((item as any).display_order) : '')
      );
      setPosDisplayOrder(
        item.posDisplayOrder !== undefined && item.posDisplayOrder !== null
          ? String(item.posDisplayOrder || '')
          : ((item as any).pos_display_order ? String((item as any).pos_display_order) : '')
      );
      setIsChefsSpecial(Boolean(item.isChefsSpecial ?? (item as any).is_chefs_special ?? false));
      setIsTodaysSpecial(Boolean(item.isTodaysSpecial ?? (item as any).is_todays_special ?? false));
      setIsStarred(Boolean(item.isStarred ?? (item as any).is_starred ?? false));
      setStarredOrder(
        item.starredOrder !== undefined && item.starredOrder !== null
          ? String(item.starredOrder || '')
          : ((item as any).starred_order ? String((item as any).starred_order) : '')
      );
      setShowStarredBadge(
        item.showStarredBadge !== undefined
          ? Boolean(item.showStarredBadge)
          : ((item as any).show_starred_badge !== undefined
              ? Boolean((item as any).show_starred_badge)
              : true)
      );
      setStarredBadgeText(
        item.starredBadgeText || (item as any).starred_badge_text || 'Featured'
      );
      const rawGroups = item.modifierGroups || (item as any).modifier_groups || [];
      const normalizedGroups = rawGroups.map((g: any, gIdx: number) => ({
        id: g.id || `temp-${Date.now()}-${gIdx}`,
        businessId: g.businessId || g.business_id || '',
        menuItemId: g.menuItemId || g.menu_item_id || item.id,
        name: g.name || '',
        selectionType: (g.selectionType || g.selection_type || SelectionType.SINGLE) as SelectionType,
        minSelections: g.minSelections ?? g.min_selections ?? 0,
        maxSelections: g.maxSelections ?? g.max_selections ?? 1,
        isRequired: g.isRequired ?? g.is_required ?? false,
        options: (g.options || []).map((o: any, oIdx: number) => ({
          id: o.id || `opt-${Date.now()}-${gIdx}-${oIdx}`,
          modifierGroupId: o.modifierGroupId || o.group_id || g.id,
          name: o.name || '',
          price: Number(o.price ?? o.additionalPrice ?? o.additional_price ?? 0),
          isAvailable: o.isAvailable ?? o.is_available ?? true,
          displayOrder: o.displayOrder ?? o.display_order ?? oIdx,
        })),
      }));
      setModifierGroups(normalizedGroups);
    } else {
      setEditingItem(null);
      setName('');
      setDescription('');
      setPrice('');
      setCategoryId(categories[0]?.id || '');
      setImageUrl('');
      setPreparationTimeMinutes('10');
      setIsAvailable(true);
      setDisplayOrder('');
      setPosDisplayOrder('');
      setIsChefsSpecial(false);
      setIsTodaysSpecial(false);
      setIsStarred(false);
      setStarredOrder('');
      setShowStarredBadge(starredDefaults?.showStarredBadge !== undefined ? starredDefaults.showStarredBadge : true);
      setStarredBadgeText(starredDefaults?.starredBadgeText || 'Featured');
      setModifierGroups([]);
    }
    setApplyToAllOnSave(false);
    setPendingQrShift(null);
    setPendingPosShift(null);
    setQrOrderError(null);
    setPosOrderError(null);
    confirmedQrTarget.current = null;
    confirmedPosTarget.current = null;
    setIsModalOpen(true);
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      toast.error('Image size must be under 10MB');
      return;
    }

    try {
      const reader = new FileReader();
      reader.onload = (event) => {
        const rawBase64 = event.target?.result as string;
        if (rawBase64) {
          setRawImageToAdjust(rawBase64);
          setIsAdjustModalOpen(true);
        }
      };
      reader.readAsDataURL(file);
    } catch {
      toast.error('Failed to read image file');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleCroppedImageConfirm = async (croppedBase64: string) => {
    try {
      setIsUploadingImage(true);
      try {
        const res = await menuApi.uploadImage(croppedBase64);
        setImageUrl(res.url);
        toast.success('Food picture adjusted & uploaded!');
      } catch {
        setImageUrl(croppedBase64);
        toast.success('Food picture adjusted!');
      }
    } finally {
      setIsUploadingImage(false);
      setIsAdjustModalOpen(false);
      setRawImageToAdjust('');
    }
  };

  const handleOpenAdjustModal = (srcToAdjust: string) => {
    if (!srcToAdjust) return;
    setRawImageToAdjust(srcToAdjust);
    setIsAdjustModalOpen(true);
  };

  // Quick Toggle Availability
  const toggleMutation = useMutation({
    mutationFn: ({ id, isAvailable }: { id: string; isAvailable: boolean }) =>
      menuApi.toggleAvailability(id, isAvailable),
    onSuccess: (updated) => {
      toast.success(
        `${updated.name} is now ${updated.isAvailable ? 'In Stock' : 'Out of Stock (86ed)'}`
      );
      queryClient.invalidateQueries({ queryKey: ['menuItems'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update availability');
    },
  });

  // Quick Toggle Starred / Featured
  const toggleStarMutation = useMutation({
    mutationFn: (id: string) => menuApi.toggleStar(id),
    onSuccess: (updated) => {
      toast.success(
        `${updated.name} ${updated.isStarred ? 'starred as Featured' : 'unstarred'}`
      );
      queryClient.invalidateQueries({ queryKey: ['menuItems'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to toggle star');
    },
  });

  // Starred defaults query & mutation
  const { data: starredDefaults } = useQuery({
    queryKey: ['starredDefaults'],
    queryFn: menuApi.getStarredDefaults,
    staleTime: 60 * 1000,
  });

  const updateStarredDefaultsMutation = useMutation({
    mutationFn: (data: { showStarredBadge?: boolean; starredBadgeText?: string; applyToAll?: boolean }) =>
      menuApi.updateStarredDefaults(data),
    onSuccess: (res) => {
      toast.success(
        `Default badge settings saved and applied to ${res.appliedCount || 0} featured item(s)!`
      );
      queryClient.invalidateQueries({ queryKey: ['menuItems'] });
      queryClient.invalidateQueries({ queryKey: ['starredDefaults'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update featured badge defaults');
    },
  });

  const handleSetAsDefaultAndApply = async () => {
    try {
      await updateStarredDefaultsMutation.mutateAsync({
        showStarredBadge,
        starredBadgeText: starredBadgeText.trim() || 'Featured',
        applyToAll: true,
      });
    } catch {
      // Handled in onError
    }
  };

  // Save Mutation
  const saveMutation = useMutation({
    mutationFn: async (data: Partial<MenuItem> & { _overrideQrShift?: Record<string, number> | null; _overridePosShift?: Record<string, number> | null }) => {
      const { _overrideQrShift, _overridePosShift, ...itemPayload } = data as any;
      const qrShiftToApply = _overrideQrShift !== undefined ? _overrideQrShift : pendingQrShift;
      const posShiftToApply = _overridePosShift !== undefined ? _overridePosShift : pendingPosShift;

      let savedItem: MenuItem;
      if (editingItem) {
        savedItem = await menuApi.updateItem(editingItem.id, itemPayload);
      } else {
        savedItem = await menuApi.createItem(itemPayload);
      }

      // If user selected "apply to all on save" for featured items
      if (applyToAllOnSave && isStarred) {
        await menuApi.updateStarredDefaults({
          showStarredBadge,
          starredBadgeText: starredBadgeText.trim() || 'Featured',
          applyToAll: true,
        });
      }

      // Apply any QR shift in the category
      if (qrShiftToApply && Object.keys(qrShiftToApply).length > 0) {
        const qrOrders = Object.entries(qrShiftToApply).map(([id, ord]) => ({
          id,
          displayOrder: ord as number,
        }));
        await menuApi.updateQrOrder(qrOrders);
      }

      // Apply any POS shift
      if (posShiftToApply && Object.keys(posShiftToApply).length > 0) {
        const posOrders = Object.entries(posShiftToApply).map(([id, ord]) => ({
          id,
          posDisplayOrder: ord as number,
        }));
        await menuApi.updatePosOrder(posOrders);
      }

      return savedItem;
    },
    onSuccess: () => {
      toast.success(editingItem ? 'Item updated' : 'Item added to menu');
      setIsModalOpen(false);
      setPendingQrShift(null);
      setPendingPosShift(null);
      setQrOrderError(null);
      setPosOrderError(null);
      confirmedQrTarget.current = null;
      confirmedPosTarget.current = null;
      queryClient.invalidateQueries({ queryKey: ['menuItems'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to save menu item');
    },
  });

  const executeSave = (overrides?: {
    qrOrder?: number;
    qrShiftMap?: Record<string, number>;
    posOrder?: number;
    posShiftMap?: Record<string, number>;
  }) => {
    const targetCategoryId = categoryId || categories[0]?.id;
    const finalQrOrder = overrides?.qrOrder !== undefined
      ? overrides.qrOrder
      : (displayOrder.trim() ? parseInt(displayOrder.trim(), 10) : 0);
    const finalPosOrder = overrides?.posOrder !== undefined
      ? overrides.posOrder
      : (posDisplayOrder.trim() ? parseInt(posDisplayOrder.trim(), 10) : 0);

    const activeQrShift = overrides?.qrShiftMap !== undefined ? overrides.qrShiftMap : pendingQrShift;
    const activePosShift = overrides?.posShiftMap !== undefined ? overrides.posShiftMap : pendingPosShift;

    saveMutation.mutate({
      name: name.trim(),
      description: description.trim() || undefined,
      price: parseFloat(price),
      categoryId: targetCategoryId,
      imageUrl: imageUrl.trim() || '',
      preparationTimeMinutes: parseInt(preparationTimeMinutes, 10) || 10,
      isAvailable,
      displayOrder: finalQrOrder,
      posDisplayOrder: finalPosOrder,
      isChefsSpecial,
      isTodaysSpecial,
      isStarred,
      starredOrder: isStarred && starredOrder.trim() ? parseInt(starredOrder.trim(), 10) : 0,
      showStarredBadge: isStarred ? showStarredBadge : true,
      starredBadgeText: isStarred ? (starredBadgeText.trim() || 'Featured') : 'Featured',
      modifierGroups,
      _overrideQrShift: activeQrShift,
      _overridePosShift: activePosShift,
    } as any);
  };

  // Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => menuApi.deleteItem(id),
    onSuccess: () => {
      toast.success('Item removed');
      setDeleteConfirmId(null);
      queryClient.invalidateQueries({ queryKey: ['menuItems'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to delete item');
    },
  });

  // Single-item blur & conflict checks
  const handleQrOrderInputBlur = (rawVal: string) => {
    const trimmed = rawVal.trim();
    if (!trimmed) {
      setDisplayOrder('');
      setQrOrderError(null);
      setPendingQrShift(null);
      confirmedQrTarget.current = null;
      return;
    }

    const parsed = parseInt(trimmed, 10);
    const targetOrder = isNaN(parsed) || parsed <= 0 ? 0 : parsed;

    const currentConfirmed = editingItem ? (editingItem.displayOrder ?? (editingItem as any).display_order ?? 0) : 0;
    if (targetOrder === currentConfirmed) {
      setDisplayOrder(targetOrder > 0 ? String(targetOrder) : '');
      setQrOrderError(null);
      return;
    }

    const targetCategoryId = categoryId || categories[0]?.id;
    const categoryName = categories.find((c) => c.id === targetCategoryId)?.name || 'Category';

    const otherCatItems = menuItems
      .filter((it: any) => (it.categoryId || it.category_id) === targetCategoryId && it.id !== editingItem?.id)
      .map((it: any) => ({
        id: it.id,
        name: it.name,
        order: it.displayOrder ?? it.display_order ?? 0,
      }));

    const existingOrders = otherCatItems.map((i) => i.order);
    const seqCheck = validateSequentialOrder(targetOrder, existingOrders, `${categoryName} (QR Menu)`, currentConfirmed);
    if (!seqCheck.valid) {
      setQrOrderError(seqCheck.message!);
      toast.error(seqCheck.message!);
      return;
    }

    setQrOrderError(null);

    if (confirmedQrTarget.current === targetOrder) {
      return;
    }

    const conflict = findConflictingItem(targetOrder, otherCatItems);
    if (conflict) {
      setItemConflictModal({
        isOpen: true,
        type: 'qr',
        targetOrder,
        conflictingItemName: conflict.name,
        scopeLabel: `${categoryName} (QR Menu)`,
        autoSaveOnConfirm: false,
      });
      return;
    }

    setDisplayOrder(String(targetOrder));
    setPendingQrShift(null);
  };

  const handlePosOrderInputBlur = (rawVal: string) => {
    const trimmed = rawVal.trim();
    if (!trimmed) {
      setPosDisplayOrder('');
      setPosOrderError(null);
      setPendingPosShift(null);
      confirmedPosTarget.current = null;
      return;
    }

    const parsed = parseInt(trimmed, 10);
    const targetOrder = isNaN(parsed) || parsed <= 0 ? 0 : parsed;

    const currentConfirmed = editingItem ? (editingItem.posDisplayOrder ?? (editingItem as any).pos_display_order ?? 0) : 0;
    if (targetOrder === currentConfirmed) {
      setPosDisplayOrder(targetOrder > 0 ? String(targetOrder) : '');
      setPosOrderError(null);
      return;
    }

    const allOtherItems = menuItems
      .filter((it: any) => it.id !== editingItem?.id)
      .map((it: any) => ({
        id: it.id,
        name: it.name,
        order: it.posDisplayOrder ?? it.pos_display_order ?? 0,
      }));

    const existingOrders = allOtherItems.map((i) => i.order);
    const seqCheck = validateSequentialOrder(targetOrder, existingOrders, 'POS Screen', currentConfirmed);
    if (!seqCheck.valid) {
      setPosOrderError(seqCheck.message!);
      toast.error(seqCheck.message!);
      return;
    }

    setPosOrderError(null);

    if (confirmedPosTarget.current === targetOrder) {
      return;
    }

    const conflict = findConflictingItem(targetOrder, allOtherItems);
    if (conflict) {
      setItemConflictModal({
        isOpen: true,
        type: 'pos',
        targetOrder,
        conflictingItemName: conflict.name,
        scopeLabel: 'POS Screen',
        autoSaveOnConfirm: false,
      });
      return;
    }

    setPosDisplayOrder(String(targetOrder));
    setPendingPosShift(null);
  };

  const handleConfirmItemConflict = async () => {
    const { type, targetOrder, autoSaveOnConfirm } = itemConflictModal;
    setItemConflictModal((prev) => ({ ...prev, isOpen: false }));

    if (type === 'qr') {
      const targetCategoryId = categoryId || categories[0]?.id;
      const catItems = menuItems
        .filter((it: any) => (it.categoryId || it.category_id) === targetCategoryId)
        .map((it: any) => ({
          id: it.id,
          name: it.name,
          order: it.displayOrder ?? it.display_order ?? 0,
        }));

      const targetId = editingItem ? editingItem.id : 'temp-new-item';
      const shifted = applyCascadingShift(catItems, targetId, targetOrder);
      const shiftedMap: Record<string, number> = {};
      Object.entries(shifted).forEach(([id, ord]) => {
        if (!editingItem || id !== editingItem.id) {
          shiftedMap[id] = ord;
        }
      });

      setPendingQrShift(shiftedMap);
      setDisplayOrder(String(targetOrder));
      setQrOrderError(null);
      confirmedQrTarget.current = targetOrder;

      // Optimistically update React Query cache so menuItems has shifted positions immediately
      queryClient.setQueryData(['menuItems'], (oldItems: any[]) => {
        if (!Array.isArray(oldItems)) return oldItems;
        return oldItems.map((it: any) => {
          if (it.id === editingItem?.id) {
            return { ...it, displayOrder: targetOrder, display_order: targetOrder };
          }
          if (shiftedMap[it.id] !== undefined) {
            return { ...it, displayOrder: shiftedMap[it.id], display_order: shiftedMap[it.id] };
          }
          return it;
        });
      });

      if (autoSaveOnConfirm) {
        executeSave({
          qrOrder: targetOrder,
          qrShiftMap: shiftedMap,
        });
      } else {
        toast.success(`Position #${targetOrder} selected with cascading shift.`);
      }
    } else {
      const allItems = menuItems.map((it: any) => ({
        id: it.id,
        name: it.name,
        order: it.posDisplayOrder ?? it.pos_display_order ?? 0,
      }));

      const targetId = editingItem ? editingItem.id : 'temp-new-item';
      const shifted = applyCascadingShift(allItems, targetId, targetOrder);
      const shiftedMap: Record<string, number> = {};
      Object.entries(shifted).forEach(([id, ord]) => {
        if (!editingItem || id !== editingItem.id) {
          shiftedMap[id] = ord;
        }
      });

      setPendingPosShift(shiftedMap);
      setPosDisplayOrder(String(targetOrder));
      setPosOrderError(null);
      confirmedPosTarget.current = targetOrder;

      // Optimistically update React Query cache so menuItems has shifted positions immediately
      queryClient.setQueryData(['menuItems'], (oldItems: any[]) => {
        if (!Array.isArray(oldItems)) return oldItems;
        return oldItems.map((it: any) => {
          if (it.id === editingItem?.id) {
            return { ...it, posDisplayOrder: targetOrder, pos_display_order: targetOrder };
          }
          if (shiftedMap[it.id] !== undefined) {
            return { ...it, posDisplayOrder: shiftedMap[it.id], pos_display_order: shiftedMap[it.id] };
          }
          return it;
        });
      });

      if (autoSaveOnConfirm) {
        executeSave({
          posOrder: targetOrder,
          posShiftMap: shiftedMap,
        });
      } else {
        toast.success(`POS Position #${targetOrder} selected with cascading shift.`);
      }
    }
  };

  const handleCancelItemConflict = () => {
    if (itemConflictModal.type === 'qr') {
      const prev = editingItem ? (editingItem.displayOrder ?? (editingItem as any).display_order ?? 0) : 0;
      setDisplayOrder(prev > 0 ? String(prev) : '');
      setQrOrderError(null);
      confirmedQrTarget.current = null;
      setPendingQrShift(null);
    } else {
      const prev = editingItem ? (editingItem.posDisplayOrder ?? (editingItem as any).pos_display_order ?? 0) : 0;
      setPosDisplayOrder(prev > 0 ? String(prev) : '');
      setPosOrderError(null);
      confirmedPosTarget.current = null;
      setPendingPosShift(null);
    }
    setItemConflictModal((prev) => ({ ...prev, isOpen: false }));
  };

  // Category-wide QR Order Modal Handlers
  const handleOpenConfigureQrOrder = () => {
    const initialCat = selectedCategoryFilter !== 'all' ? selectedCategoryFilter : (categories[0]?.id || '');
    setSelectedQrCategoryId(initialCat);
    syncQrOrdersForCategory(initialCat);
    setIsConfigureQrOpen(true);
  };

  const syncQrOrdersForCategory = (catId: string) => {
    const draft: Record<string, string> = {};
    menuItems.forEach((item: any) => {
      const itemCat = item.categoryId || item.category_id;
      if (itemCat === catId) {
        const ord = item.displayOrder ?? item.display_order;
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
      .filter((item: any) => (item.categoryId || item.category_id) === selectedQrCategoryId)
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

    const catName = categories.find((c) => c.id === selectedQrCategoryId)?.name || 'Category';
    const itemsInCat = menuItems
      .filter((it: any) => (it.categoryId || it.category_id) === selectedQrCategoryId)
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
    const seqCheck = validateSequentialOrder(targetOrder, otherOrders, `${catName} (QR Menu)`, currentConfirmed);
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
        categoryName: catName,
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

  const handleConfirmQrConflict = async () => {
    const { targetItemId, targetOrder } = qrConflictModal;
    const itemsInCat = menuItems
      .filter((it: any) => (it.categoryId || it.category_id) === selectedQrCategoryId)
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

    try {
      await menuApi.updateQrOrder(ordersToUpdate);
      await queryClient.invalidateQueries({ queryKey: ['menuItems'] });
      toast.success(`Position #${targetOrder} force set with cascading reorder.`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update QR order');
    }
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
    const itemsInCat = menuItems.filter(
      (it: any) => (it.categoryId || it.category_id) === selectedQrCategoryId
    );
    const cleared: Record<string, string> = {};
    itemsInCat.forEach((it) => {
      cleared[it.id] = '';
    });
    setConfirmedQrOrders(cleared);
    setQrOrderDraft(cleared);
  };

  const updateQrOrderMutation = useMutation({
    mutationFn: (orders: Array<{ id: string; displayOrder: number }>) =>
      menuApi.updateQrOrder(orders),
    onSuccess: () => {
      toast.success('QR menu positions updated for this category!');
      queryClient.invalidateQueries({ queryKey: ['menuItems'] });
      setIsConfigureQrOpen(false);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update QR order');
    },
  });

  const handleSaveQrOrder = () => {
    const itemsInCat = menuItems.filter(
      (it: any) => (it.categoryId || it.category_id) === selectedQrCategoryId
    );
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
    const catName = categories.find((c) => c.id === selectedQrCategoryId)?.name || 'Category';
    for (let i = 0; i < assigned.length; i++) {
      if (assigned[i].pos !== i + 1) {
        toast.error(formatGapErrorMessage(i + 1, assigned[i].pos, `${catName} (QR Menu)`));
        return;
      }
    }

    const ordersToUpdate = itemsInCat.map((item: any) => ({
      id: item.id,
      displayOrder: parseInt(mergedOrders[item.id] || '0', 10) || 0,
    }));
    updateQrOrderMutation.mutate(ordersToUpdate);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Item name is required');
      return;
    }
    if (!price || parseFloat(price) <= 0) {
      toast.error('Valid price is required');
      return;
    }
    const targetCategoryId = categoryId || categories[0]?.id;
    if (!targetCategoryId) {
      toast.error('Please assign or create a category first');
      return;
    }

    const categoryName = categories.find((c) => c.id === targetCategoryId)?.name || 'Category';

    // Validate QR displayOrder
    if (displayOrder.trim()) {
      const targetQr = parseInt(displayOrder.trim(), 10);
      if (isNaN(targetQr) || targetQr <= 0) {
        toast.error('QR Category position must be a positive number');
        setQrOrderError('QR Category position must be a positive number');
        return;
      }
      const currentConfirmedQr = editingItem ? (editingItem.displayOrder ?? (editingItem as any).display_order ?? 0) : 0;
      const catItems = menuItems
        .filter((it: any) => (it.categoryId || it.category_id) === targetCategoryId && it.id !== editingItem?.id)
        .map((it: any) => ({
          id: it.id,
          name: it.name,
          order: it.displayOrder ?? it.display_order ?? 0,
        }));
      const otherQrOrders = catItems.map((i) => i.order);
      const seqCheck = validateSequentialOrder(targetQr, otherQrOrders, `${categoryName} (QR Menu)`, currentConfirmedQr);
      if (!seqCheck.valid) {
        setQrOrderError(seqCheck.message!);
        toast.error(seqCheck.message!);
        return;
      }
      setQrOrderError(null);

      const conflict = findConflictingItem(targetQr, catItems);
      if (conflict && !pendingQrShift && confirmedQrTarget.current !== targetQr) {
        setItemConflictModal({
          isOpen: true,
          type: 'qr',
          targetOrder: targetQr,
          conflictingItemName: conflict.name,
          scopeLabel: `${categoryName} (QR Menu)`,
          autoSaveOnConfirm: true,
        });
        return;
      }
    }

    // Validate POS posDisplayOrder
    if (posDisplayOrder.trim()) {
      const targetPos = parseInt(posDisplayOrder.trim(), 10);
      if (isNaN(targetPos) || targetPos <= 0) {
        toast.error('POS position must be a positive number');
        setPosOrderError('POS position must be a positive number');
        return;
      }
      const currentConfirmedPos = editingItem ? (editingItem.posDisplayOrder ?? (editingItem as any).pos_display_order ?? 0) : 0;
      const allOtherItems = menuItems
        .filter((it: any) => it.id !== editingItem?.id)
        .map((it: any) => ({
          id: it.id,
          name: it.name,
          order: it.posDisplayOrder ?? it.pos_display_order ?? 0,
        }));
      const otherPosOrders = allOtherItems.map((i) => i.order);
      const seqCheck = validateSequentialOrder(targetPos, otherPosOrders, 'POS Screen', currentConfirmedPos);
      if (!seqCheck.valid) {
        setPosOrderError(seqCheck.message!);
        toast.error(seqCheck.message!);
        return;
      }
      setPosOrderError(null);

      const conflict = findConflictingItem(targetPos, allOtherItems);
      if (conflict && !pendingPosShift && confirmedPosTarget.current !== targetPos) {
        setItemConflictModal({
          isOpen: true,
          type: 'pos',
          targetOrder: targetPos,
          conflictingItemName: conflict.name,
          scopeLabel: 'POS Screen',
          autoSaveOnConfirm: true,
        });
        return;
      }
    }

    executeSave();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#3A0A0F] tracking-tight">Menu Items</h1>
          <p className="text-sm text-[#6B4F48] mt-0.5">Manage products, pricing, stock availability (86) and modifiers</p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            leftIcon={<ArrowUpDown className="w-4 h-4 text-[#5B0F1B]" />}
            onClick={handleOpenConfigureQrOrder}
            className="font-bold border-[#EAD8C0] text-[#3A0A0F] hover:bg-[#FAF4F2] rounded-xl px-4"
          >
            Configure QR Order
          </Button>
          <Button
            type="button"
            variant="primary"
            leftIcon={<Plus className="w-4 h-4 stroke-[3]" />}
            onClick={() => handleOpenModal()}
            className="font-bold shadow-md shadow-[#3A0A0F]/20 bg-[#3A0A0F] hover:bg-[#5B0F1B] rounded-xl text-white px-5"
          >
            Add Menu Item
          </Button>
        </div>
      </div>

      {/* Search & Category Filter */}
      <div className="flex flex-col sm:flex-row items-center gap-3 bg-[#FDF6EC] p-4 rounded-2xl border border-[#EAD8C0] shadow-xs">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search items by name or ingredients..."
            className="w-full pl-10 pr-4 py-2.5 bg-white rounded-xl text-sm border border-[#EAD8C0] focus:border-[#3A0A0F] focus:ring-2 focus:ring-[#3A0A0F]/15 transition-all text-[#3A0A0F] placeholder-stone-400"
          />
        </div>

        <div className="w-full sm:w-64">
          <Select
            value={selectedCategoryFilter}
            onChange={(e) => setSelectedCategoryFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Categories' },
              ...categories.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
        </div>
      </div>

      {/* Items Grid */}
      {loadingItems && menuItems.length === 0 ? (
        <div className="py-20 flex justify-center">
          <Spinner label="Loading menu items..." />
        </div>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<UtensilsCrossed className="w-8 h-8 text-[#5B0F1B]" />}
          title="No Menu Items Found"
          description={
            searchQuery ? 'Try adjusting your search criteria' : 'Add your first menu item to start taking orders'
          }
          action={
            <Button variant="primary" onClick={() => handleOpenModal()}>
              Add First Item
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredItems.map((item: any) => {
            const categoryName = categories.find((c) => c.id === item.categoryId)?.name || 'General';

            return (
              <div
                key={item.id}
                className={`bg-[#FDF6EC] rounded-2xl border p-4 shadow-xs transition-all hover:shadow-md flex flex-col justify-between ${
                  item.isAvailable
                    ? 'border-[#EAD8C0] hover:border-[#3A0A0F]/60'
                    : 'border-[#EAD8C0] opacity-75'
                }`}
              >
                <div>
                  {/* Top Header: Category & Positions on left, Star symbol on right */}
                  <div className="flex items-center justify-between gap-2 pb-2.5">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span className="text-[11px] font-bold text-[#3A0A0F] bg-[#EAD8C0] px-2.5 py-0.5 rounded-lg uppercase tracking-wider shrink-0">
                        {categoryName}
                      </span>
                      {item.displayOrder > 0 && (
                        <span
                          className="text-[10px] font-bold text-[#5B0F1B] bg-white px-2 py-0.5 rounded-lg border border-[#EAD8C0] shrink-0"
                          title="Customer mobile QR menu position"
                        >
                          #QR {item.displayOrder}
                        </span>
                      )}
                      {item.posDisplayOrder > 0 && (
                        <span
                          className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200 shrink-0"
                          title="POS screen display position"
                        >
                          #POS {item.posDisplayOrder}
                        </span>
                      )}
                    </div>

                    {/* Quick 1-Click Star Symbol */}
                    <button
                      type="button"
                      onClick={() => toggleStarMutation.mutate(item.id)}
                      className={`p-1.5 rounded-lg border transition-all cursor-pointer shrink-0 ${
                        item.isStarred
                          ? 'bg-amber-100 text-amber-700 border-amber-300 shadow-2xs hover:bg-amber-200'
                          : 'bg-white/90 text-stone-400 hover:text-amber-500 border-[#EAD8C0] hover:bg-amber-50'
                      }`}
                      title={
                        item.isStarred
                          ? `Featured at Top of QR Menu. Click to unstar.`
                          : 'Click to Star and Feature at Top of Customer QR Menu'
                      }
                    >
                      <Star
                        className={`w-4 h-4 ${
                          item.isStarred
                            ? 'fill-amber-400 stroke-amber-600'
                            : 'stroke-current'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Middle Content: Photo + Item Name + In Stock Toggle */}
                  <div className="flex items-center gap-3.5 my-2">
                    {/* Photo */}
                    <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 border border-[#EAD8C0] bg-white shadow-2xs">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className={`w-full h-full object-cover transition-transform duration-200 ${
                            !item.isAvailable ? 'grayscale-[40%]' : ''
                          }`}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenModal(item)}
                          className="w-full h-full bg-[#FAF4F2]/80 hover:bg-[#EAD8C0]/40 flex flex-col items-center justify-center text-[#6B4F48] transition-colors cursor-pointer"
                          title="Add Item Photo"
                        >
                          <Camera className="w-5 h-5 opacity-60" />
                          <span className="text-[8px] font-bold mt-0.5">Photo</span>
                        </button>
                      )}
                    </div>

                    {/* Name & In Stock */}
                    <div className="flex-1 min-w-0">
                      <h3
                        className="font-bold text-sm text-[#3A0A0F] leading-snug line-clamp-2"
                        title={item.name}
                      >
                        {item.name}
                      </h3>

                      {/* In Stock Toggle (Clean & polished) */}
                      <div className="mt-2">
                        <button
                          type="button"
                          onClick={() =>
                            toggleMutation.mutate({
                              id: item.id,
                              isAvailable: !item.isAvailable,
                            })
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all border cursor-pointer select-none ${
                            item.isAvailable
                              ? 'bg-[#EAF7EE] text-[#1E6B38] border-[#B7E5C3] hover:bg-[#DCF3E3]'
                              : 'bg-[#FDF0ED] text-[#A6261D] border-[#F4C5BF] hover:bg-[#F9E2DD]'
                          }`}
                          title="Click to toggle In Stock / Out of Stock"
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              item.isAvailable
                                ? 'bg-[#22C55E] ring-2 ring-[#22C55E]/20'
                                : 'bg-[#EF4444] ring-2 ring-[#EF4444]/20'
                            }`}
                          />
                          <span>{item.isAvailable ? 'In Stock' : 'Out of Stock'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Footer: Price on left, Edit & Delete on right */}
                <div className="pt-3 mt-1 border-t border-[#EAD8C0]/80 flex items-center justify-between">
                  <span className="text-base font-black text-[#3A0A0F] font-mono">
                    {formatCurrency(item.price)}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleOpenModal(item)}
                      className="p-1.5 rounded-lg text-[#6B4F48] hover:text-[#3A0A0F] hover:bg-[#EAD8C0]/50 transition-colors cursor-pointer"
                      title="Edit Item Details"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(item.id)}
                      className="p-1.5 rounded-lg text-[#6B4F48] hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                      title="Delete Item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Item Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          if (isAdjustModalOpen) return;
          setIsModalOpen(false);
        }}
        closeOnOutsideClick={false}
        title={
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B] shrink-0">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg sm:text-xl font-black text-[#3A0A0F] tracking-tight">
                  {editingItem ? 'Edit Menu Item' : 'Add New Menu Item'}
                </h3>
                {editingItem && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                      isAvailable
                        ? 'bg-[#EAF7EE] text-[#1E6B38] border border-[#B7E5C3]'
                        : 'bg-[#FDF0ED] text-[#A6261D] border border-[#F8C8BE]'
                    }`}
                  >
                    {isAvailable ? 'In Stock' : 'Out of Stock'}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#6B4F48] mt-0.5">
                {editingItem
                  ? `Configure product pricing, category, ordering positions, badges and modifiers`
                  : 'Add a new dish to your menu, customize pricing, photo and optional add-ons'}
              </p>
            </div>
          </div>
        }
        maxWidth="5xl"
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsModalOpen(false)}
              disabled={saveMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="menu-item-edit-form"
              variant="primary"
              isLoading={saveMutation.isPending}
              className="font-bold px-6 shadow-sm"
            >
              {editingItem ? 'Save Item Changes' : 'Create Item'}
            </Button>
          </div>
        }
      >
        <form id="menu-item-edit-form" onSubmit={handleSubmit} className="space-y-6">
          {/* 1. BASIC DETAILS */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 pb-1.5 border-b border-[#EAD8C0]">
                <UtensilsCrossed className="w-3.5 h-3.5 text-[#5B0F1B]" />
                <h4 className="text-xs font-black text-[#3A0A0F] uppercase tracking-wider">
                  Basic Details
                </h4>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-1">
                {/* Left Column: Food Photo & Stock Status */}
                <div className="md:col-span-5 space-y-4">
                  {/* Photo Section */}
                  <div className="p-4 bg-white rounded-2xl border border-[#EAD8C0] shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <label className="text-xs font-bold text-[#3A0A0F] uppercase tracking-wider block">
                          Food Picture
                        </label>
                        <p className="text-[11px] text-[#6B4F48]">
                          Customer QR Menu (POS remains text)
                        </p>
                      </div>
                      {imageUrl && (
                        <button
                          type="button"
                          onClick={() => setImageUrl('')}
                          className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-1 hover:bg-red-50 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    <input
                      type="file"
                      ref={fileInputRef}
                      accept="image/*"
                      className="hidden"
                      onChange={handleImageFileChange}
                    />

                    {imageUrl ? (
                      <div className="space-y-3">
                        <div className="relative w-full h-44 rounded-2xl overflow-hidden border-2 border-[#3A0A0F]/15 shadow-md bg-stone-100 group">
                          <img
                            src={imageUrl}
                            alt="Item preview"
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleOpenAdjustModal(imageUrl)}
                            className="absolute inset-0 bg-[#3A0A0F]/65 text-white opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1.5 cursor-pointer backdrop-blur-2xs"
                            title="Click to zoom in/out, pan and adjust framing"
                          >
                            <Crop className="w-6 h-6 text-[#EAD8C0]" />
                            <span className="text-xs font-bold tracking-wide">Adjust Zoom & Crop</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            leftIcon={<Crop className="w-3.5 h-3.5" />}
                            onClick={() => handleOpenAdjustModal(imageUrl)}
                            className="flex-1 text-xs font-bold shadow-xs cursor-pointer"
                          >
                            Adjust / Crop
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            leftIcon={<Upload className="w-3.5 h-3.5" />}
                            onClick={() => fileInputRef.current?.click()}
                            disabled={isUploadingImage}
                            className="flex-1 text-xs font-bold cursor-pointer"
                          >
                            {isUploadingImage ? 'Uploading...' : 'Change Picture'}
                          </Button>
                        </div>

                        <div className="pt-1">
                          <input
                            type="text"
                            value={imageUrl}
                            onChange={(e) => setImageUrl(e.target.value)}
                            placeholder="Direct image URL (e.g. /uploads/...)"
                            className="w-full text-[11px] rounded-lg border border-[#EAD8C0] bg-[#FAF4F2] p-2 text-[#3A0A0F] focus:outline-none focus:border-[#3A0A0F]"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div
                          onClick={() => fileInputRef.current?.click()}
                          className="border-2 border-dashed border-[#EAD8C0] hover:border-[#3A0A0F] rounded-2xl p-6 flex flex-col items-center justify-center cursor-pointer bg-[#FAF4F2]/50 hover:bg-[#FAF4F2] transition-all text-center group"
                        >
                          <div className="w-12 h-12 rounded-full bg-[#EAD8C0] group-hover:bg-[#3A0A0F] group-hover:text-white flex items-center justify-center text-[#3A0A0F] mb-2.5 transition-colors shadow-2xs">
                            <Camera className="w-6 h-6" />
                          </div>
                          <p className="text-xs font-bold text-[#3A0A0F]">
                            {isUploadingImage ? 'Uploading image...' : 'Click to Upload Food Picture'}
                          </p>
                          <p className="text-[11px] text-[#6B4F48] mt-1 max-w-[220px]">
                            Upload a photo (PNG, JPG, WebP). You can zoom and framing-crop it anytime.
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={imageUrl}
                            onChange={(e) => setImageUrl(e.target.value)}
                            placeholder="Or paste image URL (https://...)"
                            className="flex-1 text-xs rounded-lg border border-[#EAD8C0] bg-[#FAF4F2] p-2 text-[#3A0A0F] focus:outline-none focus:border-[#3A0A0F]"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Stock Availability Card */}
                  <div className="p-4 bg-white rounded-2xl border border-[#EAD8C0] shadow-xs space-y-3">
                    <div>
                      <label className="text-xs font-bold text-[#3A0A0F] uppercase tracking-wider block">
                        Stock Availability (86)
                      </label>
                      <p className="text-[11px] text-[#6B4F48]">
                        Toggle dish orderability across QR and POS
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setIsAvailable(true)}
                        className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          isAvailable
                            ? 'bg-[#1F5A34] text-white shadow-sm ring-2 ring-[#1F5A34]'
                            : 'bg-[#FAF4F2] text-[#3A0A0F] border border-[#EAD8C0] hover:bg-[#EAD8C0]/30'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${isAvailable ? 'bg-white' : 'bg-[#1F5A34]'}`} />
                        <span>In Stock</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsAvailable(false)}
                        className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          !isAvailable
                            ? 'bg-[#9B1C1C] text-white shadow-sm ring-2 ring-[#9B1C1C]'
                            : 'bg-[#FAF4F2] text-[#3A0A0F] border border-[#EAD8C0] hover:bg-[#EAD8C0]/30'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${!isAvailable ? 'bg-white' : 'bg-[#9B1C1C]'}`} />
                        <span>Out of Stock</span>
                      </button>
                    </div>

                    <p className="text-[11px] text-[#6B4F48]">
                      {isAvailable
                        ? '✅ Orderable on mobile QR menu and cashier POS.'
                        : '⛔ Marked "Unavailable" on QR and disabled from ordering.'}
                    </p>
                  </div>
                </div>

                {/* Right Column: Name, Price, Category, Prep Time, Description */}
                <div className="md:col-span-7 space-y-4">
                  <div className="p-5 bg-white rounded-2xl border border-[#EAD8C0] shadow-xs space-y-4">
                    <Input
                      label="Item Name *"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Loaded Cheese Fries, Classic Burger..."
                      required
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Input
                        label="Price (₹) *"
                        type="number"
                        step="0.01"
                        min="0"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        placeholder="120.00"
                        required
                      />

                      <Select
                        label="Category *"
                        value={categoryId}
                        onChange={(e) => setCategoryId(e.target.value)}
                        options={categories.map((c) => ({ value: c.id, label: c.name }))}
                      />
                    </div>

                    <Input
                      label="Preparation Time (Minutes)"
                      type="number"
                      min="0"
                      value={preparationTimeMinutes}
                      onChange={(e) => setPreparationTimeMinutes(e.target.value)}
                      placeholder="10"
                      helperText="Kitchen preparation time used for staff planning and customer order ETA"
                    />

                    <div className="space-y-1.5">
                      <label className="text-sm font-semibold text-[#3A0A0F] block">
                        Description (Optional)
                      </label>
                      <textarea
                        rows={3}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Crispy golden fries loaded with homemade molten cheddar cheese sauce and fresh herbs..."
                        className="w-full text-sm rounded-xl border border-[#EAD8C0] bg-[#FAF4F2] text-[#3A0A0F] placeholder-[#6B4F48]/60 p-3 focus:border-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#3A0A0F]/15 transition-all"
                      />
                      <p className="text-[11px] text-[#6B4F48]">
                        Displayed to customers under the item name on their mobile QR menu.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. MENU POSITIONING & BADGES */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 pt-2 pb-1.5 border-b border-[#EAD8C0]">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <h4 className="text-xs font-black text-[#3A0A0F] uppercase tracking-wider">
                  Menu Positioning & Badges (Optional)
                </h4>
              </div>

              {/* Screen Positions */}
              <div className="p-5 bg-white rounded-2xl border border-[#EAD8C0] shadow-xs space-y-4">
                <div>
                  <div className="flex items-center gap-2">
                    <ArrowUpDown className="w-4 h-4 text-[#5B0F1B]" />
                    <h5 className="text-sm font-bold text-[#3A0A0F]">Screen Positioning</h5>
                  </div>
                  <p className="text-xs text-[#6B4F48] mt-0.5">
                    Set custom ordering numbers for where this dish appears. Position #1 appears at the very top, followed by 2, 3...
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 bg-[#FAF4F2]/60 rounded-xl border border-[#EAD8C0]/80">
                    <Input
                      label="Category Position (QR Menu)"
                      type="number"
                      min="1"
                      value={displayOrder}
                      error={qrOrderError || undefined}
                      onChange={(e) => {
                        setDisplayOrder(e.target.value);
                        if (qrOrderError) setQrOrderError(null);
                        confirmedQrTarget.current = null;
                      }}
                      onBlur={(e) => handleQrOrderInputBlur(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                      placeholder="e.g. 1 for Top, 2..."
                      helperText={qrOrderError ? undefined : "Order within its category on mobile QR menu. Numbering starts at #1 for each category."}
                    />
                  </div>

                  <div className="p-4 bg-[#FAF4F2]/60 rounded-xl border border-[#EAD8C0]/80">
                    <Input
                      label="POS Screen Position"
                      type="number"
                      min="1"
                      value={posDisplayOrder}
                      error={posOrderError || undefined}
                      onChange={(e) => {
                        setPosDisplayOrder(e.target.value);
                        if (posOrderError) setPosOrderError(null);
                        confirmedPosTarget.current = null;
                      }}
                      onBlur={(e) => handlePosOrderInputBlur(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                      placeholder="e.g. 1 for First in POS, 2..."
                      helperText={posOrderError ? undefined : "Order in cashier & staff POS grid across all profiles."}
                    />
                  </div>
                </div>

                <div className="p-3 bg-[#FAF4F2] rounded-xl border border-[#EAD8C0] text-xs text-[#6B4F48] flex items-center gap-2">
                  <span className="font-bold text-[#5B0F1B]">💡 Tip:</span>
                  <span>
                    If you assign a position already occupied by another dish, you will get a confirmation popup to automatically shift conflicting items forward without gaps.
                  </span>
                </div>
              </div>

              {/* Starred / Featured Item */}
              <div
                className={`p-5 rounded-2xl border transition-all shadow-xs space-y-4 ${
                  isStarred
                    ? 'bg-amber-50/70 border-amber-300 ring-2 ring-amber-300/40'
                    : 'bg-white border-[#EAD8C0]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Star
                        className={`w-4 h-4 ${
                          isStarred ? 'fill-amber-500 text-amber-600' : 'text-stone-400'
                        }`}
                      />
                      <h5 className="text-sm font-bold text-[#3A0A0F]">
                        ⭐ Feature at Top of Customer Menu
                      </h5>
                    </div>
                    <p className="text-xs text-[#6B4F48] mt-0.5">
                      Featured items appear prominently in the special starred section at the very top of customer mobile menus.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsStarred(!isStarred)}
                    className={`py-2 px-4 rounded-xl text-xs font-bold flex items-center gap-2 border transition-all cursor-pointer shrink-0 ${
                      isStarred
                        ? 'bg-amber-400/90 text-amber-950 border-amber-500 shadow-xs'
                        : 'bg-[#FAF4F2] text-[#3A0A0F] border-[#EAD8C0] hover:bg-stone-100'
                    }`}
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${
                        isStarred ? 'fill-amber-900 text-amber-950' : 'text-stone-400'
                      }`}
                    />
                    <span>{isStarred ? 'Starred (Active)' : 'Click to Star'}</span>
                  </button>
                </div>

                {/* Starred details */}
                {isStarred && (
                  <div className="pt-4 border-t border-amber-200/80 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="p-3.5 bg-white/90 rounded-xl border border-amber-200">
                        <Input
                          label="Starred Item Position Rank (Optional)"
                          type="number"
                          min="1"
                          value={starredOrder}
                          onChange={(e) => setStarredOrder(e.target.value)}
                          placeholder="e.g. 1 for 1st Starred, 2 for 2nd..."
                          helperText="Rank order among all starred items at the top of the menu."
                        />
                      </div>

                      {/* QR Badge Toggle */}
                      <div className="p-3.5 bg-white/90 rounded-xl border border-amber-200 flex flex-col justify-between">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-bold text-[#3A0A0F]">
                              Show Featured Badge in QR Menu
                            </p>
                            <p className="text-[11px] text-[#6B4F48] mt-0.5">
                              {showStarredBadge
                                ? 'Badge pill visible beside dish'
                                : 'Badge hidden (still featured at top)'}
                            </p>
                          </div>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={showStarredBadge}
                            onClick={() => setShowStarredBadge(!showStarredBadge)}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                              showStarredBadge ? 'bg-[#5B0F1B]' : 'bg-stone-300'
                            }`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                                showStarredBadge ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>

                        <span
                          className={`text-[11px] font-bold mt-2 ${
                            showStarredBadge ? 'text-emerald-700' : 'text-stone-400'
                          }`}
                        >
                          {showStarredBadge ? '● Badge ON' : '○ Badge OFF'}
                        </span>
                      </div>
                    </div>

                    {/* Badge Text Beside Star */}
                    <div className="p-4 bg-white/90 rounded-xl border border-amber-200 space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <label
                          className={`text-xs font-bold ${
                            showStarredBadge ? 'text-[#3A0A0F]' : 'text-stone-400'
                          }`}
                        >
                          Badge Text Beside Star
                        </label>
                        {showStarredBadge && (
                          <span className="text-[11px] font-bold text-amber-900 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                            <span>Live Preview:</span>
                            <strong>⭐ {starredBadgeText.trim() || 'Featured'}</strong>
                          </span>
                        )}
                      </div>

                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <Star
                            className={`w-3.5 h-3.5 ${
                              showStarredBadge ? 'fill-amber-500 text-amber-600' : 'text-stone-300'
                            }`}
                          />
                        </div>
                        <input
                          type="text"
                          disabled={!showStarredBadge}
                          value={starredBadgeText}
                          onChange={(e) => setStarredBadgeText(e.target.value)}
                          placeholder="e.g. Featured, Star Item, Chef's Choice..."
                          maxLength={40}
                          className={`w-full pl-8 pr-3 py-2 text-xs rounded-xl border transition-all ${
                            showStarredBadge
                              ? 'bg-white border-[#EAD8C0] text-[#3A0A0F] focus:border-[#3A0A0F] focus:ring-1 focus:ring-[#3A0A0F]'
                              : 'bg-stone-100/90 border-stone-200 text-stone-400 cursor-not-allowed select-none opacity-60'
                          }`}
                        />
                      </div>
                      <p className="text-[10px] text-[#6B4F48]">
                        {showStarredBadge
                          ? 'Customize the badge text that appears beside the star on this dish.'
                          : 'Badge toggle is OFF. Text is greyed off and badge will not appear on mobile menu.'}
                      </p>
                    </div>

                    {/* Default Settings & Bulk Apply */}
                    <div className="p-4 bg-amber-100/60 rounded-xl border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={handleSetAsDefaultAndApply}
                        disabled={updateStarredDefaultsMutation.isPending}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold bg-white hover:bg-amber-50 text-[#5B0F1B] border border-amber-300 transition-all cursor-pointer shadow-xs active:scale-95 shrink-0"
                        title="Make this setting default and immediately apply to all currently starred items"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>
                          {updateStarredDefaultsMutation.isPending
                            ? 'Applying to all...'
                            : 'Set as Default & Apply to All Featured Items'}
                        </span>
                      </button>

                      <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-amber-950 select-none">
                        <input
                          type="checkbox"
                          checked={applyToAllOnSave}
                          onChange={(e) => setApplyToAllOnSave(e.target.checked)}
                          className="w-4 h-4 rounded border-amber-300 text-[#5B0F1B] focus:ring-[#5B0F1B] accent-[#5B0F1B] cursor-pointer"
                        />
                        <span>Apply to all featured items when saving this dish</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Special Badges */}
              <div className="p-5 bg-white rounded-2xl border border-[#EAD8C0] shadow-xs space-y-3">
                <div>
                  <h5 className="text-sm font-bold text-[#3A0A0F]">
                    Special Badges (Customer QR Menu)
                  </h5>
                  <p className="text-xs text-[#6B4F48] mt-0.5">
                    Highlight signature recipes or daily recommendations with visual badge pills.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Chef's Special Toggle */}
                  <button
                    type="button"
                    onClick={() => setIsChefsSpecial(!isChefsSpecial)}
                    className={`p-4 rounded-xl border flex items-center gap-3.5 text-left transition-all cursor-pointer ${
                      isChefsSpecial
                        ? 'bg-[#F8EFE6] border-[#3A0A0F] ring-2 ring-[#3A0A0F]/20 shadow-xs'
                        : 'bg-[#FAF4F2]/50 border-[#EAD8C0] hover:bg-[#FAF4F2]'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        isChefsSpecial ? 'bg-[#3A0A0F] text-white' : 'bg-stone-200 text-stone-600'
                      }`}
                    >
                      <ChefHat className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#3A0A0F]">Chef's Special</p>
                      <p className="text-[10px] text-[#6B4F48]">
                        Displays Chef's badge on mobile QR menu
                      </p>
                    </div>
                    <span
                      className={`w-3 h-3 rounded-full shrink-0 ${
                        isChefsSpecial ? 'bg-[#3A0A0F]' : 'bg-stone-300'
                      }`}
                    />
                  </button>

                  {/* Today's Special Toggle */}
                  <button
                    type="button"
                    onClick={() => setIsTodaysSpecial(!isTodaysSpecial)}
                    className={`p-4 rounded-xl border flex items-center gap-3.5 text-left transition-all cursor-pointer ${
                      isTodaysSpecial
                        ? 'bg-orange-50 border-orange-500 ring-2 ring-orange-500/20 shadow-xs'
                        : 'bg-[#FAF4F2]/50 border-[#EAD8C0] hover:bg-[#FAF4F2]'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        isTodaysSpecial ? 'bg-orange-600 text-white' : 'bg-stone-200 text-stone-600'
                      }`}
                    >
                      <Flame className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#3A0A0F]">Today's Special</p>
                      <p className="text-[10px] text-[#6B4F48]">
                        Displays Today's flame badge on QR menu
                      </p>
                    </div>
                    <span
                      className={`w-3 h-3 rounded-full shrink-0 ${
                        isTodaysSpecial ? 'bg-orange-600' : 'bg-stone-300'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* 3. CUSTOMIZATIONS & MODIFIERS */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 pt-2 pb-1.5 border-b border-[#EAD8C0]">
                <Layers className="w-3.5 h-3.5 text-[#5B0F1B]" />
                <h4 className="text-xs font-black text-[#3A0A0F] uppercase tracking-wider">
                  Customizations & Modifiers ({modifierGroups.length})
                </h4>
              </div>

              <ModifierManagement
                modifierGroups={modifierGroups}
                onChange={(updated) => setModifierGroups(updated)}
              />
            </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteConfirmId}
        onClose={() => setDeleteConfirmId(null)}
        title="Delete Menu Item?"
        description="Are you sure you want to permanently delete this item from your menu?"
        maxWidth="sm"
      >
        <div className="flex items-center justify-end gap-3 pt-4">
          <Button variant="ghost" onClick={() => setDeleteConfirmId(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => deleteConfirmId && deleteMutation.mutate(deleteConfirmId)}
            isLoading={deleteMutation.isPending}
            className="font-bold"
          >
            Yes, Delete
          </Button>
        </div>
      </Modal>

      {/* Interactive Food Picture Adjustment & Crop Modal */}
      <ImageAdjustModal
        isOpen={isAdjustModalOpen}
        imageSrc={rawImageToAdjust}
        onClose={() => {
          setIsAdjustModalOpen(false);
          setRawImageToAdjust('');
        }}
        onConfirm={handleCroppedImageConfirm}
      />

      {/* Confirmation Modal for Single Item Position Conflict in Form */}
      <ConfirmPositionConflictModal
        isOpen={itemConflictModal.isOpen}
        onClose={handleCancelItemConflict}
        onConfirm={handleConfirmItemConflict}
        targetItemName={name || 'This item'}
        targetOrder={itemConflictModal.targetOrder}
        conflictingItemName={itemConflictModal.conflictingItemName}
        scopeLabel={itemConflictModal.scopeLabel}
      />

      {/* Configure QR Items Order Modal */}
      <Modal
        isOpen={isConfigureQrOpen}
        onClose={() => setIsConfigureQrOpen(false)}
        title="Configure QR Menu Order"
        description="Set the customer mobile QR menu order within each category. Position 1 appears at the top of that category, then 2, 3... Optional."
        maxWidth="2xl"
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
              Save Category QR Order
            </Button>
          </div>
        }
      >
        <div className="space-y-4 pt-1">
          {/* Category Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 border-b border-[#EAD8C0] shrink-0">
            {categories.map((cat) => (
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
              💡 Set numeric positions for <strong>{categories.find((c) => c.id === selectedQrCategoryId)?.name || 'Category'}</strong>. Position starts at #1 for each category. Gaps and duplicates are prevented.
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
          <div className="space-y-2 divide-y divide-neutral-100">
            {qrModalItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-stone-500">
                No items found in this category.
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
    </div>
  );
};

export default MenuItemsPage;
