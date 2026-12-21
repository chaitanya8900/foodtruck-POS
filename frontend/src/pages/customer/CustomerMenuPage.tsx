import { isItemVeg } from '@/lib/itemDiet';
import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate, useParams, useOutletContext } from 'react-router-dom';
import DefaultMenuView from '@/qr-design/MenuView';
import { useQrDesign } from '@/qr-design/branding';
import { useQuery } from '@tanstack/react-query';
import publicApi from '@/api/public';
import useCartStore from '@/store/cart';
import { MenuItem, MenuCategory, CartItem, CartItemModifier } from '@/types';
import Spinner from '@/components/ui/Spinner';
import CustomerCustomizationDrawer from '@/components/customer/CustomerCustomizationDrawer';

export const CustomerMenuPage: React.FC = () => {
  const { qrToken } = useParams<{ qrToken: string }>();
  const navigate = useNavigate();
  const MenuView = useQrDesign()?.menuView ?? DefaultMenuView;
  const { qrMode } = useOutletContext<{ qrMode?: string }>();
  const browseOnly = qrMode === 'browse';

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [vegFilter, setVegFilter] = useState<'all' | 'veg' | 'non-veg'>('all');
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  const toggleCategoryCollapse = (catId: string) => {
    setCollapsedCategories((prev) => ({
      ...prev,
      [catId]: !prev[catId],
    }));
  };

  // Customization drawer states
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [editingCartItem, setEditingCartItem] = useState<CartItem | null>(null);

  const {
    items,
    addItem,
    updateQuantity,
    updateCartItem,
    getItemCount,
  } = useCartStore();

  const { data: menuData, isLoading } = useQuery({
    queryKey: ['publicMenu', qrToken],
    queryFn: () => publicApi.getPublicMenu(qrToken),
    staleTime: 60000,
  });

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  // Sort items helper: explicit positive positions (1, 2, 3...) appear first
  const sortItemsByOrder = (itemsList: MenuItem[]) => {
    return [...itemsList].sort((a: any, b: any) => {
      const ordA = Number(a.displayOrder ?? a.display_order ?? 0);
      const ordB = Number(b.displayOrder ?? b.display_order ?? 0);
      if (ordA > 0 && ordB > 0) return ordA - ordB;
      if (ordA > 0) return -1;
      if (ordB > 0) return 1;
      return 0;
    });
  };

  // Sort starred items helper: explicit positive starred positions (1, 2, 3...) appear first
  const sortStarredItems = (itemsList: MenuItem[]) => {
    return [...itemsList].sort((a: any, b: any) => {
      const ordA = Number(a.starredOrder ?? a.starred_order ?? 0);
      const ordB = Number(b.starredOrder ?? b.starred_order ?? 0);
      if (ordA > 0 && ordB > 0) return ordA - ordB;
      if (ordA > 0) return -1;
      if (ordB > 0) return 1;
      return 0;
    });
  };

  const categories = useMemo(() => {
    const list: any[] = Array.isArray(menuData)
      ? menuData
      : (menuData as any)?.categories || [];

    return list.map((cat: any) => ({
      ...cat,
      displayOrder: Number(cat.displayOrder ?? cat.display_order ?? 0),
      items: (cat.items || []).map((item: any) => ({
        ...item,
        categoryId: item.categoryId || item.category_id || cat.id,
        imageUrl: item.imageUrl || item.image_url || '',
        isAvailable: item.isAvailable ?? item.is_available ?? true,
        price: Number(item.price || 0),
        displayOrder: Number(item.displayOrder ?? item.display_order ?? 0),
        isChefsSpecial: Boolean(item.isChefsSpecial ?? item.is_chefs_special ?? false),
        isTodaysSpecial: Boolean(item.isTodaysSpecial ?? item.is_todays_special ?? false),
        isStarred: Boolean(item.isStarred ?? item.is_starred ?? false),
        starredOrder: Number(item.starredOrder ?? item.starred_order ?? 0),
        showStarredBadge: item.showStarredBadge !== undefined ? Boolean(item.showStarredBadge) : (item.show_starred_badge !== undefined ? Boolean(item.show_starred_badge) : true),
        starredBadgeText: item.starredBadgeText || item.starred_badge_text || 'Featured',
        modifierGroups: (item.modifierGroups || item.modifier_groups || []).map((mg: any) => ({
          ...mg,
          selectionType: mg.selectionType || mg.selection_type || 'SINGLE',
          minSelections: mg.minSelections ?? mg.min_selections ?? 0,
          maxSelections: mg.maxSelections ?? mg.max_selections ?? 1,
          isRequired: mg.isRequired ?? mg.is_required ?? false,
          options: (mg.options || []).map((opt: any) => ({
            ...opt,
            price: Number(opt.price ?? opt.additionalPrice ?? opt.additional_price ?? 0),
            isAvailable: opt.isAvailable ?? opt.is_available ?? true,
          })),
        })),
      })),
    })) as MenuCategory[];
  }, [menuData]);

  // Categories sorted by admin configured display order
  const sortedCategories = useMemo(() => {
    return [...categories].sort((a: any, b: any) => {
      const ordA = Number(a.displayOrder ?? a.display_order ?? 0);
      const ordB = Number(b.displayOrder ?? b.display_order ?? 0);
      if (ordA > 0 && ordB > 0) return ordA - ordB;
      if (ordA > 0) return -1;
      if (ordB > 0) return 1;
      return 0;
    });
  }, [categories]);

  const allItems = useMemo(() => {
    return sortedCategories.flatMap((cat) => cat.items || []);
  }, [sortedCategories]);

  // Starred / Featured items shown at top of "All Items" before categories start
  const starredItems = useMemo(() => {
    const starred = allItems.filter((item: any) => {
      const isItemStarred = Boolean(item.isStarred ?? item.is_starred);
      if (!isItemStarred) return false;

      const matchSearch =
        !searchQuery.trim() ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()));

      const isVeg = isItemVeg(item.name, item.description);
      const matchVeg =
        vegFilter === 'all' ||
        (vegFilter === 'veg' && isVeg) ||
        (vegFilter === 'non-veg' && !isVeg);

      return matchSearch && matchVeg;
    });

    return sortStarredItems(starred);
  }, [allItems, searchQuery, vegFilter]);

  // Categories grouped with filtered items for "All Items" view
  const categoriesWithFilteredItems = useMemo(() => {
    return sortedCategories
      .map((cat) => {
        const matchingItems = (cat.items || []).filter((item: any) => {
          const matchSearch =
            !searchQuery.trim() ||
            item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()));

          const isVeg = isItemVeg(item.name, item.description);
          const matchVeg =
            vegFilter === 'all' ||
            (vegFilter === 'veg' && isVeg) ||
            (vegFilter === 'non-veg' && !isVeg);

          return matchSearch && matchVeg;
        });

        return {
          ...cat,
          items: sortItemsByOrder(matchingItems),
        };
      })
      .filter((cat) => cat.items.length > 0);
  }, [sortedCategories, searchQuery, vegFilter]);

  // When a specific category is selected
  const singleCategoryItems = useMemo(() => {
    if (selectedCategoryId === 'all') return [];
    const targetCat = sortedCategories.find((c) => c.id === selectedCategoryId);
    if (!targetCat) return [];

    const matchingItems = (targetCat.items || []).filter((item: any) => {
      const matchSearch =
        !searchQuery.trim() ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()));

      const isVeg = isItemVeg(item.name, item.description);
      const matchVeg =
        vegFilter === 'all' ||
        (vegFilter === 'veg' && isVeg) ||
        (vegFilter === 'non-veg' && !isVeg);

      return matchSearch && matchVeg;
    });

    return sortItemsByOrder(matchingItems);
  }, [sortedCategories, selectedCategoryId, searchQuery, vegFilter]);

  const handleItemClick = (item: MenuItem) => {
    if (browseOnly || !item.isAvailable) return;
    if (item.modifierGroups && item.modifierGroups.length > 0) {
      setEditingCartItem(null);
      setCustomizingItem(item);
    } else {
      addItem(item, 1);
    }
  };

  const handleEditCustomization = (item: MenuItem) => {
    if (browseOnly || !item.isAvailable) return;
    const existingCartItems = items.filter((ci) => ci.menuItem.id === item.id);
    if (existingCartItems.length > 0) {
      setEditingCartItem(existingCartItems[0]);
      setCustomizingItem(item);
    } else {
      setEditingCartItem(null);
      setCustomizingItem(item);
    }
  };

  const handleIncrement = (item: MenuItem) => {
    if (browseOnly || !item.isAvailable) return;
    const inCart = items.filter((ci) => ci.menuItem.id === item.id);
    if (inCart.length > 0) {
      const target = inCart[inCart.length - 1];
      updateQuantity(target.cartItemId, target.quantity + 1);
    } else {
      handleItemClick(item);
    }
  };

  const handleDecrement = (item: MenuItem) => {
    if (browseOnly || !item.isAvailable) return;
    const inCart = items.filter((ci) => ci.menuItem.id === item.id);
    if (inCart.length > 0) {
      const target = inCart[inCart.length - 1];
      updateQuantity(target.cartItemId, target.quantity - 1);
    }
  };

  const handleAddCustomized = (
    item: MenuItem,
    quantity: number,
    customizations: CartItemModifier[],
    instructions?: string
  ) => {
    addItem(item, quantity, customizations, instructions);
  };

  const handleUpdateCartItem = (
    cartItemId: string,
    quantity: number,
    customizations: CartItemModifier[],
    instructions?: string
  ) => {
    updateCartItem(cartItemId, quantity, customizations, instructions);
  };

  const cartItemCount = getItemCount();

  if (isLoading && !menuData) {
    return (
      <div className="py-24 flex items-center justify-center">
        <Spinner label="Loading fresh menu..." />
      </div>
    );
  }

  return (
    <>
      <MenuView
        sortedCategories={sortedCategories}
        categoriesWithFilteredItems={categoriesWithFilteredItems}
        singleCategoryItems={singleCategoryItems}
        starredItems={starredItems}
        items={items}
        cartItemCount={cartItemCount}
        browseOnly={browseOnly}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        selectedCategoryId={selectedCategoryId}
        setSelectedCategoryId={setSelectedCategoryId}
        vegFilter={vegFilter}
        setVegFilter={setVegFilter}
        collapsedCategories={collapsedCategories}
        toggleCategoryCollapse={toggleCategoryCollapse}
        handleItemClick={handleItemClick}
        handleIncrement={handleIncrement}
        handleDecrement={handleDecrement}
        handleEditCustomization={handleEditCustomization}
        openCart={() => {
          if (!browseOnly && cartItemCount > 0) navigate(`/order/t/${qrToken}/cart`);
        }}
      />
      <CustomerCustomizationDrawer
        isOpen={!browseOnly && !!customizingItem}
        onClose={() => {
          setCustomizingItem(null);
          setEditingCartItem(null);
        }}
        menuItem={customizingItem}
        isEditing={!!editingCartItem}
        initialModifiers={editingCartItem?.customizations}
        initialQuantity={editingCartItem?.quantity || 1}
        initialInstructions={editingCartItem?.specialInstructions || ''}
        cartItemId={editingCartItem?.cartItemId}
        onAddToCart={handleAddCustomized}
        onUpdateCartItem={handleUpdateCartItem}
      />
    </>
  );
};

export default CustomerMenuPage;
