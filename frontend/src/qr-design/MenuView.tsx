import type { Dispatch, SetStateAction } from 'react';
import {
  ShoppingCart,
  Plus,
  Minus,
  Search,
  ChevronRight,
  ChevronDown,
  Edit2,
  UtensilsCrossed,
  Star,
  ChefHat,
  Flame
} from 'lucide-react';
import type { MenuCategory, MenuItem, CartItem } from '@/types';
import { formatCurrency } from '@/lib/utils';
import { isItemVeg } from '@/components/customer/CustomerCustomizationDrawer';

export interface MenuViewProps {
  sortedCategories: MenuCategory[];
  categoriesWithFilteredItems: (MenuCategory & {items: MenuItem[]})[];
  singleCategoryItems: MenuItem[];
  starredItems: MenuItem[];
  items: CartItem[];
  cartItemCount: number;
  browseOnly: boolean;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  selectedCategoryId: string;
  setSelectedCategoryId: (id: string) => void;
  vegFilter: 'all' | 'veg' | 'non-veg';
  setVegFilter: Dispatch<SetStateAction<'all' | 'veg' | 'non-veg'>>;
  collapsedCategories: Record<string, boolean>;
  toggleCategoryCollapse: (id: string) => void;
  handleItemClick: (item: MenuItem) => void;
  handleIncrement: (item: MenuItem) => void;
  handleDecrement: (item: MenuItem) => void;
  handleEditCustomization: (item: MenuItem) => void;
  openCart: () => void;
}

export default function MenuView({
  sortedCategories,
  categoriesWithFilteredItems,
  singleCategoryItems,
  starredItems,
  items,
  cartItemCount,
  browseOnly,
  searchQuery,
  setSearchQuery,
  selectedCategoryId,
  setSelectedCategoryId,
  vegFilter,
  setVegFilter,
  collapsedCategories,
  toggleCategoryCollapse,
  handleItemClick,
  handleIncrement,
  handleDecrement,
  handleEditCustomization,
  openCart
}: MenuViewProps) {
  return (
    <div className="qr-menu flex flex-col min-h-[calc(100vh-120px)] bg-[#FAF4F2]">

      <div
        className="qr-menu-filters p-3.5 bg-white sticky z-20 border-b border-neutral-200/80 shadow-xs"
        style={{ top: 'var(--customer-top-offset, 3.5rem)' }}
      >
        <div className="flex items-center gap-2">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes..."
              className="w-full pl-10 pr-3 py-2 bg-neutral-100 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#3A0A0F] text-neutral-900 placeholder:text-neutral-400"
            />
          </div>

          <button
            type="button"
            onClick={() => setVegFilter((cur) => (cur === 'veg' ? 'all' : 'veg'))}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-all ${
              vegFilter === 'veg'
                ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-600/30'
                : 'border-neutral-300 bg-white hover:bg-neutral-50'
            }`}
            title="Filter Veg dishes"
          >
            <span className="w-4 h-4 rounded-xs border border-emerald-600 p-0.5 flex items-center justify-center">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setVegFilter((cur) => (cur === 'non-veg' ? 'all' : 'non-veg'))}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-all ${
              vegFilter === 'non-veg'
                ? 'border-rose-700 bg-rose-50 ring-2 ring-rose-700/30'
                : 'border-neutral-300 bg-white hover:bg-neutral-50'
            }`}
            title="Filter Non-Veg dishes"
          >
            <span className="w-4 h-4 rounded-xs border border-rose-700 p-0.5 flex items-center justify-center">
              <span className="w-2 h-2 rounded-full bg-rose-700" />
            </span>
          </button>
        </div>

        {/* Categories Bar */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-3">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
              selectedCategoryId === 'all'
                ? 'bg-[#3A0A0F] text-white shadow-md shadow-[#3A0A0F]/20'
                : 'bg-neutral-100 text-neutral-600 border border-neutral-200/80 hover:bg-neutral-200/60'
            }`}
          >
            All Items
          </button>
          {sortedCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryId(cat.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                selectedCategoryId === cat.id
                  ? 'bg-[#3A0A0F] text-white shadow-md shadow-[#3A0A0F]/20'
                  : 'bg-neutral-100 text-neutral-600 border border-neutral-200/80 hover:bg-neutral-200/60'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Helper to render a single dish card with badges & controls */}
      {(() => {
        const renderItemCard = (item: MenuItem) => {
          const inCart = items.filter((ci) => ci.menuItem.id === item.id);
          const totalInCart = inCart.reduce((sum, ci) => sum + ci.quantity, 0);
          const hasModifiers = item.modifierGroups && item.modifierGroups.length > 0;
          const isVeg = isItemVeg(item.name, item.description);

          const isChef = Boolean(item.isChefsSpecial ?? (item as any).is_chefs_special);
          const isToday = Boolean(item.isTodaysSpecial ?? (item as any).is_todays_special);
          const isStar = Boolean(item.isStarred ?? (item as any).is_starred);
          const showStarBadge = item.showStarredBadge !== undefined ? Boolean(item.showStarredBadge) : ((item as any).show_starred_badge !== undefined ? Boolean((item as any).show_starred_badge) : true);
          const starBadgeText = (item.starredBadgeText || (item as any).starred_badge_text || 'Featured').trim();

          return (
            <div
              key={item.id}
              className={`qr-menu-item bg-white rounded-2xl p-4 border border-neutral-200/90 shadow-[0_2px_8px_rgba(0,0,0,0.04)] flex justify-between gap-3.5 transition-all ${
                item.isAvailable ? '' : 'opacity-60 bg-neutral-50'
              }`}
            >
              {/* Left Info: Veg Icon, Badges, Title, Price, Description */}
              <div className="flex-1 min-w-0 flex flex-col justify-between pr-1">
                <div>
                  {/* Indicator Row */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center justify-center w-4 h-4 rounded-xs border p-0.5 shrink-0 ${
                        isVeg ? 'border-emerald-600' : 'border-rose-700'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${isVeg ? 'bg-emerald-600' : 'bg-rose-700'}`} />
                    </span>

                    {!item.isAvailable && (
                      <span className="text-[10px] font-bold uppercase text-red-700 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                        Unavailable
                      </span>
                    )}

                    {isStar && showStarBadge && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-900 bg-amber-100/90 px-2 py-0.5 rounded-full border border-amber-300">
                        <Star className="w-2.5 h-2.5 fill-amber-500 stroke-amber-600" />
                        <span>{starBadgeText || 'Featured'}</span>
                      </span>
                    )}

                    {isChef && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#5B0F1B] bg-[#F8EFE6] px-2 py-0.5 rounded-full border border-[#EAD8C0]">
                        <ChefHat className="w-2.5 h-2.5 text-[#5B0F1B]" />
                        <span>Chef's Special</span>
                      </span>
                    )}

                    {isToday && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-orange-900 bg-orange-100/90 px-2 py-0.5 rounded-full border border-orange-200">
                        <Flame className="w-2.5 h-2.5 text-orange-600" />
                        <span>Today's Special</span>
                      </span>
                    )}
                  </div>

                  {/* Dish Name */}
                  <h3 className="font-bold text-neutral-900 text-base leading-tight mt-1.5">
                    {item.name}
                  </h3>

                  {/* Price */}
                  <p className="text-base font-bold text-neutral-900 mt-1">
                    {formatCurrency(item.price)}
                  </p>

                  {/* Description */}
                  {item.description && (
                    <p className="text-xs text-neutral-600 mt-2 line-clamp-3 leading-relaxed">
                      {item.description}
                    </p>
                  )}
                </div>
              </div>

              {/* Right Column: Dish Photo with Floating Add (+) / Stepper (- 1 +) and Edit Button */}
              <div className="relative w-28 h-28 sm:w-32 sm:h-32 shrink-0 flex flex-col items-center">
                {/* Item Picture */}
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl object-cover shadow-xs bg-neutral-100"
                  />
                ) : (
                  <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl bg-neutral-100 flex flex-col items-center justify-center text-neutral-400 border border-neutral-200/70">
                    <UtensilsCrossed className="w-6 h-6 stroke-1 mb-1 text-neutral-400" />
                    <span className="text-[10px] font-semibold text-neutral-400">Fresh Dish</span>
                  </div>
                )}

                {/* Action Controls */}
                {!browseOnly && item.isAvailable && (
                  <>
                    {totalInCart === 0 ? (
                      /* Circular Plus Button matching IMG_4295.PNG */
                      <button
                        type="button"
                        onClick={() => handleItemClick(item)}
                        className="w-8 h-8 rounded-full bg-white shadow-md flex items-center justify-center text-[#3A0A0F] absolute bottom-2 right-2 hover:scale-105 active:scale-90 transition-all border border-neutral-100 z-10"
                        title="Add item"
                      >
                        <Plus className="w-5 h-5 stroke-[2.5]" />
                      </button>
                    ) : (
                      /* Stepper Pill matching Screenshot 2026-11-03 at 1.31.15 PM.png */
                      <>
                        <div className="absolute -bottom-3 inset-x-1 sm:inset-x-2 bg-white shadow-md rounded-full px-2.5 py-1 flex items-center justify-between border border-neutral-100 z-10">
                          <button
                            type="button"
                            onClick={() => handleDecrement(item)}
                            className="w-6 h-6 flex items-center justify-center text-[#3A0A0F] hover:bg-neutral-100 rounded-full font-bold active:scale-90 transition-transform"
                          >
                            <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                          </button>
                          <span className="font-bold text-sm text-[#3A0A0F] select-none min-w-[18px] text-center font-mono">
                            {totalInCart}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleIncrement(item)}
                            className="w-6 h-6 flex items-center justify-center text-[#3A0A0F] hover:bg-neutral-100 rounded-full font-bold active:scale-90 transition-transform"
                          >
                            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                          </button>
                        </div>

                        {/* Customizable Item 'Edit' button */}
                        {hasModifiers && (
                          <button
                            type="button"
                            onClick={() => handleEditCustomization(item)}
                            className="border border-neutral-300 text-neutral-700 hover:text-black rounded-full px-3 py-0.5 text-[11px] font-semibold flex items-center gap-1 mx-auto mt-4 hover:bg-neutral-50 active:scale-95 transition-all shadow-2xs bg-white"
                          >
                            <Edit2 className="w-3 h-3 text-neutral-500" />
                            <span>Edit</span>
                          </button>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        };

        return (
          <div className="p-3.5 space-y-4 flex-1 pb-28">
            {selectedCategoryId === 'all' ? (
              // "All Items" View: Grouped by Category with Collapsible Headers & Starred Section at Top
              categoriesWithFilteredItems.length === 0 && starredItems.length === 0 ? (
                <div className="py-16 text-center text-neutral-500">
                  <p className="text-sm font-semibold">No dishes found</p>
                  <p className="text-xs text-neutral-400 mt-1">Try clearing search or filters</p>
                </div>
              ) : (
                <>
                  {/* Starred items appear directly at the top of the list with no heading */}
                  {starredItems.length > 0 && (
                    <div className="space-y-3">
                      {starredItems.map((item) => renderItemCard(item))}
                    </div>
                  )}

                  {/* Categories separated by minimal text headings with small arrow to the right */}
                  {categoriesWithFilteredItems.map((cat) => {
                    const isCollapsed = Boolean(collapsedCategories[cat.id]);

                    return (
                      <div key={cat.id} className="space-y-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => toggleCategoryCollapse(cat.id)}
                          className="w-full flex items-center justify-between py-1 px-1 text-left group cursor-pointer transition-colors"
                        >
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#3A0A0F]/70 group-hover:text-[#3A0A0F]">
                            {cat.name}
                          </span>
                          <div className="p-0.5 text-neutral-400 group-hover:text-[#3A0A0F] transition-colors">
                            {isCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </div>
                        </button>

                        {!isCollapsed && (
                          <div className="space-y-3">
                            {cat.items.map((item) => renderItemCard(item))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )
            ) : (
              // Single Selected Category View
              singleCategoryItems.length === 0 ? (
                <div className="py-16 text-center text-neutral-500">
                  <p className="text-sm font-semibold">No dishes found in this category</p>
                  <p className="text-xs text-neutral-400 mt-1">Try clearing search or filters</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {singleCategoryItems.map((item) => renderItemCard(item))}
                </div>
              )
            )}
          </div>
        );
      })()}

      {!browseOnly && cartItemCount > 0 && (
        <div className="qr-cart-link fixed bottom-4 inset-x-4 max-w-md mx-auto z-40">
          <button
            type="button"
            onClick={openCart}
            className="w-full bg-[#3A0A0F] hover:bg-[#5B0F1B] active:scale-[0.98] text-white px-5 py-3.5 rounded-2xl shadow-2xl flex items-center justify-between transition-all border border-white/10"
          >
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-white" />
            </div>

            <div className="flex items-center gap-1 text-sm font-bold text-white tracking-wide">
              <span>{cartItemCount} {cartItemCount === 1 ? 'item' : 'items'}</span>
              <ChevronRight className="w-4 h-4 stroke-[2.5]" />
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
