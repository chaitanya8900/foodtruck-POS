import {stockUpdate} from './menuStock';
import { validateSectionIds } from './tableCategories';
import { Prisma, ModifierSelectionType } from '@prisma/client';
import prisma from '../prisma';
import { NotFoundError } from '../middleware/errorHandler';

// High-performance in-memory cache for menu items & categories (30-second TTL)
const menuCache = new Map<string, { timestamp: number; data: any }>();
const MENU_CACHE_TTL_MS = process.env.VERCEL ? 3000 : 30 * 1000;

const menuCacheInvalidationCallbacks: Array<(businessId?: string) => void> = [];

export function onMenuCacheInvalidated(callback: (businessId?: string) => void) {
  menuCacheInvalidationCallbacks.push(callback);
}

export function clearMenuCache(businessId?: string) {
  if (businessId) {
    menuCache.delete(`${businessId}:true`);
    menuCache.delete(`${businessId}:false`);
  } else {
    menuCache.clear();
  }
  for (const cb of menuCacheInvalidationCallbacks) {
    try {
      cb(businessId);
    } catch {
      // ignore
    }
  }
}

// ======================== CATEGORIES ========================

export async function getCategories(businessId: string, publicOnly: boolean = false) {
  return prisma.menuCategory.findMany({
    where: {
      business_id: businessId,
      ...(publicOnly ? { is_active: true } : {})
    },
    orderBy: { display_order: 'asc' },
    include: {
      _count: {
        select: { items: true }
      }
    }
  });
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function getCategoryById(id: string, businessId: string) {
  if (!id || !UUID_REGEX.test(id)) {
    throw new NotFoundError(`Category with ID ${id} not found.`);
  }

  const category = await prisma.menuCategory.findFirst({
    where: { id, business_id: businessId },
    include: { items: true }
  });

  if (!category) {
    throw new NotFoundError(`Category with ID ${id} not found.`);
  }

  return category;
}

export async function createCategory(
  businessId: string,
  data: {
    name: string;
    description?: string;
    image_url?: string;
    display_order?: number;
    is_active?: boolean;
  }
) {
  clearMenuCache(businessId);
  return prisma.menuCategory.create({
    data: {
      business_id: businessId,
      name: data.name,
      description: data.description || null,
      image_url: data.image_url || null,
      display_order: data.display_order ?? 0,
      is_active: data.is_active ?? true
    }
  });
}

export async function updateCategory(
  id: string,
  businessId: string,
  data: Partial<{
    name: string;
    description: string | null;
    image_url: string | null;
    display_order: number;
    is_active: boolean;
  }>
) {
  await getCategoryById(id, businessId);
  clearMenuCache(businessId);

  return prisma.menuCategory.update({
    where: { id },
    data: {
      ...data,
      updated_at: new Date()
    }
  });
}

export async function deleteCategory(id: string, businessId: string) {
  await getCategoryById(id, businessId);
  clearMenuCache(businessId);

  return prisma.menuCategory.delete({
    where: { id }
  });
}

// ======================== MENU ITEMS ========================

export async function getItems(
  businessId: string,
  categoryId?: string,
  publicOnly: boolean = false
) {
  const items = await prisma.menuItem.findMany({
    where: {
      business_id: businessId,
      ...(categoryId ? { category_id: categoryId } : {}),
      ...(publicOnly ? { OR: [{is_available:true}, {unavailable_until:{lte:new Date()}}] } : {})
    },
    include: {
      category: {
        select: { id: true, name: true }
      },
      modifier_groups: {
        orderBy: { display_order: 'asc' },
        include: {
          options: {
            where: publicOnly ? { is_available: true } : {},
            orderBy: { display_order: 'asc' }
          }
        }
      }
    }
  });

  // Sort items: positive pos_display_order first, then positive display_order, then natural order
  return items.sort((a: any, b: any) => {
    const posA = a.pos_display_order ?? 0;
    const posB = b.pos_display_order ?? 0;
    if (posA > 0 && posB > 0) return posA - posB;
    if (posA > 0) return -1;
    if (posB > 0) return 1;

    const ordA = a.display_order ?? 0;
    const ordB = b.display_order ?? 0;
    if (ordA > 0 && ordB > 0) return ordA - ordB;
    if (ordA > 0) return -1;
    if (ordB > 0) return 1;

    return 0;
  });
}

export async function getItemById(id: string, businessId: string) {
  if (!id || !UUID_REGEX.test(id)) {
    throw new NotFoundError(`Menu item with ID ${id} not found.`);
  }

  const item = await prisma.menuItem.findFirst({
    where: { id, business_id: businessId },
    include: {
      category: true,
      modifier_groups: {
        orderBy: { display_order: 'asc' },
        include: {
          options: {
            orderBy: { display_order: 'asc' }
          }
        }
      }
    }
  });

  if (!item) {
    throw new NotFoundError(`Menu item with ID ${id} not found.`);
  }

  return item;
}

export interface ModifierOptionInput {
  id?: string;
  name: string;
  additional_price?: number | Prisma.Decimal;
  is_available?: boolean;
  display_order?: number;
}

export interface ModifierGroupInput {
  id?: string;
  name: string;
  selection_type?: ModifierSelectionType;
  min_selections?: number;
  max_selections?: number;
  is_required?: boolean;
  display_order?: number;
  options?: ModifierOptionInput[];
}

const isUuid = (val?: string): boolean =>
  typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

export async function createItem(
  businessId: string,
  data: {
    category_id: string;
    name: string;
    description?: string;
    section_prices?: Record<string, number>;
    price: number | Prisma.Decimal;
    image_url?: string;
    is_available?: boolean;
    untilChanged?: boolean;
    preparation_time?: number;
    tax_rate?: number | Prisma.Decimal;
    display_order?: number;
    is_chefs_special?: boolean;
    is_todays_special?: boolean;
    is_starred?: boolean;
    starred_order?: number;
    show_starred_badge?: boolean;
    starred_badge_text?: string;
    pos_display_order?: number;
    modifier_groups?: ModifierGroupInput[];
  }
) {
  if (data.section_prices) await validateSectionIds(businessId,Object.keys(data.section_prices));
  // Validate category belongs to this business
  await getCategoryById(data.category_id, businessId);

  const defaults = data.is_starred ? await getStarredDefaults(businessId) : null;

  const stock = await stockUpdate(businessId, data.is_available ?? true, data.untilChanged);
  const result = await prisma.$transaction(async (tx) => {
    const item = await tx.menuItem.create({
      data: {
        business_id: businessId,
        category_id: data.category_id,
        name: data.name,
        description: data.description || null,
        section_prices: data.section_prices,
        price: new Prisma.Decimal(data.price),
        image_url: data.image_url || null,
        ...stock,
        preparation_time: data.preparation_time || null,
        tax_rate: data.tax_rate !== undefined ? new Prisma.Decimal(data.tax_rate) : new Prisma.Decimal(5.0),
        display_order: data.display_order ?? 0,
        is_chefs_special: data.is_chefs_special ?? false,
        is_todays_special: data.is_todays_special ?? false,
        is_starred: data.is_starred ?? false,
        starred_order: data.starred_order ?? 0,
        show_starred_badge: data.show_starred_badge !== undefined ? data.show_starred_badge : (defaults ? defaults.showStarredBadge : true),
        starred_badge_text: data.starred_badge_text || (defaults ? defaults.starredBadgeText : 'Featured'),
        pos_display_order: data.pos_display_order ?? 0,
      }
    });

    if (data.modifier_groups && data.modifier_groups.length > 0) {
      for (let gIdx = 0; gIdx < data.modifier_groups.length; gIdx++) {
        const group = data.modifier_groups[gIdx];
        if (!group.name || !group.name.trim()) continue;

        await tx.modifierGroup.create({
          data: {
            ...(isUuid(group.id) ? { id: group.id } : {}),
            business_id: businessId,
            menu_item_id: item.id,
            name: group.name.trim(),
            selection_type: group.selection_type || ModifierSelectionType.SINGLE,
            min_selections: group.min_selections ?? 0,
            max_selections: group.max_selections ?? 1,
            is_required: group.is_required ?? false,
            display_order: group.display_order ?? gIdx,
            options: group.options && group.options.length > 0
              ? {
                  create: group.options
                    .filter((opt) => opt.name && opt.name.trim())
                    .map((opt, optIdx) => ({
                      ...(isUuid(opt.id) ? { id: opt.id } : {}),
                      name: opt.name.trim(),
                      additional_price: new Prisma.Decimal(opt.additional_price || 0),
                      is_available: opt.is_available ?? true,
                      display_order: opt.display_order ?? optIdx
                    }))
                }
              : undefined
          }
        });
      }
    }

    return tx.menuItem.findUniqueOrThrow({
      where: { id: item.id },
      include: {
        category: true,
        modifier_groups: {
          orderBy: { display_order: 'asc' },
          include: {
            options: {
              orderBy: { display_order: 'asc' }
            }
          }
        }
      }
    });
  });

  clearMenuCache(businessId);
  return result;
}

export async function updateItem(
  id: string,
  businessId: string,
  data: Partial<{
    category_id: string;
    name: string;
    description: string | null;
    section_prices?: Record<string, number>;
    price: number | Prisma.Decimal;
    image_url: string | null;
    is_available: boolean;
    untilChanged: boolean;
    preparation_time: number | null;
    tax_rate: number | Prisma.Decimal;
    display_order: number;
    is_chefs_special: boolean;
    is_todays_special: boolean;
    is_starred: boolean;
    starred_order: number;
    show_starred_badge: boolean;
    starred_badge_text: string | null;
    pos_display_order: number;
    modifier_groups: ModifierGroupInput[];
  }>
) {
  if (data.category_id) {
    const category = await prisma.menuCategory.findFirst({
      where: { id: data.category_id, business_id: businessId }, select: { id: true }
    });
    if (!category) throw new NotFoundError(`Category with ID ${data.category_id} not found.`);
  }

  if (data.section_prices) await validateSectionIds(businessId,Object.keys(data.section_prices));
  const { modifier_groups, untilChanged, is_available, ...scalarData } = data;
  const updateData: any = { ...scalarData, ...await stockUpdate(businessId, is_available, untilChanged) };
  if (scalarData.price !== undefined) {
    updateData.price = new Prisma.Decimal(scalarData.price);
  }
  if (scalarData.tax_rate !== undefined) {
    updateData.tax_rate = new Prisma.Decimal(scalarData.tax_rate);
  }

  const include = {
    category: true,
    modifier_groups: {
      orderBy: { display_order: 'asc' as const },
      include: { options: { orderBy: { display_order: 'asc' as const } } }
    }
  };
  const where = { id, business_id: businessId };
  if (modifier_groups === undefined) {
    const result = await prisma.menuItem.update({ where, data: updateData, include });
    clearMenuCache(businessId);
    return result;
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.menuItem.update({ where, data: updateData });

    // Remove previous modifier groups (options cascade delete)
    await tx.modifierGroup.deleteMany({
      where: { menu_item_id: id }
    });

    // Insert new/updated modifier groups
    for (let gIdx = 0; gIdx < modifier_groups.length; gIdx++) {
      const group = modifier_groups[gIdx];
      if (!group.name || !group.name.trim()) continue;

      await tx.modifierGroup.create({
        data: {
          ...(isUuid(group.id) ? { id: group.id } : {}),
          business_id: businessId,
          menu_item_id: id,
          name: group.name.trim(),
          selection_type: group.selection_type || ModifierSelectionType.SINGLE,
          min_selections: group.min_selections ?? 0,
          max_selections: group.max_selections ?? 1,
          is_required: group.is_required ?? false,
          display_order: group.display_order ?? gIdx,
          options: group.options && group.options.length > 0
            ? {
                create: group.options
                  .filter((opt) => opt.name && opt.name.trim())
                  .map((opt, optIdx) => ({
                    ...(isUuid(opt.id) ? { id: opt.id } : {}),
                    name: opt.name.trim(),
                    additional_price: new Prisma.Decimal(opt.additional_price || 0),
                    is_available: opt.is_available ?? true,
                    display_order: opt.display_order ?? optIdx
                  }))
              }
            : undefined
        }
      });
    }

    return tx.menuItem.findUniqueOrThrow({ where, include });
  });

  clearMenuCache(businessId);
  return result;
}

export async function deleteItem(id: string, businessId: string) {
  await getItemById(id, businessId);
  clearMenuCache(businessId);

  return prisma.menuItem.delete({
    where: { id }
  });
}

export async function toggleItemAvailability(
  id: string,
  businessId: string,
  is_available: boolean
) {
  await getItemById(id, businessId);
  const item = await prisma.menuItem.update({
    where: { id, business_id: businessId },
    data: await stockUpdate(businessId, is_available)
  });
  clearMenuCache(businessId);
  return item;
}

export async function getStarredDefaults(businessId: string) {
  const settings = await prisma.businessSetting.findMany({
    where: {
      business_id: businessId,
      setting_key: { in: ['default_show_starred_badge', 'default_starred_badge_text'] }
    }
  });
  const map: Record<string, string> = {};
  settings.forEach((s) => {
    map[s.setting_key] = s.setting_value;
  });

  return {
    showStarredBadge: map['default_show_starred_badge'] !== undefined ? map['default_show_starred_badge'] === 'true' : true,
    starredBadgeText: map['default_starred_badge_text'] || 'Featured'
  };
}

export async function updateStarredDefaults(
  businessId: string,
  data: {
    showStarredBadge?: boolean;
    starredBadgeText?: string;
    applyToAll?: boolean;
  }
) {
  const showBadgeBool = data.showStarredBadge !== undefined ? Boolean(data.showStarredBadge) : true;
  const badgeTextStr = (data.starredBadgeText && typeof data.starredBadgeText === 'string')
    ? data.starredBadgeText.trim()
    : 'Featured';

  // 1. Persist defaults in business_settings
  await prisma.$transaction([
    prisma.businessSetting.upsert({
      where: {
        business_id_setting_key: {
          business_id: businessId,
          setting_key: 'default_show_starred_badge'
        }
      },
      update: { setting_value: String(showBadgeBool), updated_at: new Date() },
      create: { business_id: businessId, setting_key: 'default_show_starred_badge', setting_value: String(showBadgeBool) }
    }),
    prisma.businessSetting.upsert({
      where: {
        business_id_setting_key: {
          business_id: businessId,
          setting_key: 'default_starred_badge_text'
        }
      },
      update: { setting_value: badgeTextStr, updated_at: new Date() },
      create: { business_id: businessId, setting_key: 'default_starred_badge_text', setting_value: badgeTextStr }
    })
  ]);

  // 2. If applyToAll !== false, update all currently starred items for this business
  let appliedCount = 0;
  if (data.applyToAll !== false) {
    const updateResult = await prisma.menuItem.updateMany({
      where: {
        business_id: businessId,
        is_starred: true
      },
      data: {
        show_starred_badge: showBadgeBool,
        starred_badge_text: badgeTextStr
      }
    });
    appliedCount = updateResult.count;
  }

  clearMenuCache(businessId);

  return {
    showStarredBadge: showBadgeBool,
    starredBadgeText: badgeTextStr,
    appliedCount
  };
}

export async function toggleItemStar(
  id: string,
  businessId: string
) {
  const item = await getItemById(id, businessId);
  clearMenuCache(businessId);

  const nextStarred = !item.is_starred;
  const updateData: any = { is_starred: nextStarred };

  if (nextStarred) {
    const defaults = await getStarredDefaults(businessId);
    updateData.show_starred_badge = defaults.showStarredBadge;
    updateData.starred_badge_text = defaults.starredBadgeText;
  }

  return prisma.menuItem.update({
    where: { id },
    data: updateData
  });
}

type PositionColumn = 'pos_display_order' | 'display_order' | 'starred_order';

function positionUpdate(businessId: string, positions: Map<string, number>, column: PositionColumn, categoryId?: string) {
  const rows = Array.from(positions, ([id, value]) =>
    Prisma.sql`(${id}::uuid, ${Math.max(0, Math.floor(Number(value) || 0))}::integer)`
  );
  return Prisma.sql`
    UPDATE menu_items AS item
    SET ${Prisma.raw(column)} = changes.position, updated_at = CURRENT_TIMESTAMP
    FROM (VALUES ${Prisma.join(rows)}) AS changes(id, position)
    WHERE item.id = changes.id AND item.business_id = ${businessId}::uuid
    ${column === 'starred_order' ? Prisma.sql`AND item.is_starred` : Prisma.empty}
    ${categoryId ? Prisma.sql`AND item.category_id = ${categoryId}::uuid` : Prisma.empty}`;
}

async function applyPositionGroup(tx: Prisma.TransactionClient, businessId: string, positions: Map<string, number>, column: PositionColumn, categoryId?: string) {
  const updated = await tx.$executeRaw(positionUpdate(businessId, positions, column, categoryId));
  if (updated !== positions.size) throw new NotFoundError('The menu has changed. Reopen the ordering dialog and try again.');
}

export async function saveQrGroups(businessId: string, groups: { scope: string; orders: { id: string; position: number }[] }[]) {
  await prisma.$transaction(async tx => {
    for (const group of groups) {
      const positions = new Map(group.orders.map(item => [item.id, item.position]));
      const featured = group.scope === 'featured';
      await applyPositionGroup(tx, businessId, positions, featured ? 'starred_order' : 'display_order', featured ? undefined : group.scope);
    }
  });
  clearMenuCache(businessId);
}

async function savePositions(businessId: string, positions: Map<string, number>, column: PositionColumn) {
  if (!positions.size) return;
  if (column === 'pos_display_order') {
    await prisma.$executeRaw(positionUpdate(businessId, positions, column));
  } else {
    await prisma.$transaction(tx => applyPositionGroup(tx, businessId, positions, column));
  }
  clearMenuCache(businessId);
}

export function updatePosOrder(businessId: string, orders: Array<{ id: string; pos_display_order: number }>) {
  return savePositions(businessId, new Map(orders.map(item => [item.id, item.pos_display_order])), 'pos_display_order');
}

export async function updateQrOrder(
  businessId: string,
  orders: Array<{ id: string; display_order: number }>,
  scope: 'category' | 'featured' = 'category'
) {
  await savePositions(businessId, new Map(orders.map(item => [item.id, item.display_order])), scope === 'featured' ? 'starred_order' : 'display_order');
  return getItems(businessId);
}

// ======================== FULL MENU ========================

export async function getFullMenu(businessId: string, publicOnly: boolean = false) {
  const cacheKey = `${businessId}:${publicOnly}`;
  const cached = menuCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < MENU_CACHE_TTL_MS) {
    return cached.data;
  }

  const result = await prisma.menuCategory.findMany({
    where: {
      business_id: businessId,
      ...(publicOnly ? { is_active: true } : {})
    },
    orderBy: { display_order: 'asc' },
    include: {
      items: {
        where: { business_id: businessId },
        orderBy: { display_order: 'asc' },
        include: {
          modifier_groups: {
            orderBy: { display_order: 'asc' },
            include: {
              options: {
                orderBy: { display_order: 'asc' }
              }
            }
          }
        }
      }
    }
  });

  // Sort items inside each category so explicit positions (1, 2, 3...) appear first
  for (const cat of result) {
    if (Array.isArray(cat.items)) {
      cat.items.sort((a: any, b: any) => {
        const ordA = a.display_order ?? 0;
        const ordB = b.display_order ?? 0;
        if (ordA > 0 && ordB > 0) return ordA - ordB;
        if (ordA > 0) return -1;
        if (ordB > 0) return 1;
        return 0;
      });
    }
  }

  menuCache.set(cacheKey, { timestamp: Date.now(), data: result });
  return result;
}

// ======================== MODIFIERS ========================

export async function createModifierGroup(
  businessId: string,
  menuItemId: string,
  data: {
    name: string;
    selection_type?: ModifierSelectionType;
    min_selections?: number;
    max_selections?: number;
    is_required?: boolean;
    display_order?: number;
    options?: Array<{
      name: string;
      additional_price?: number | Prisma.Decimal;
      is_available?: boolean;
      display_order?: number;
    }>;
  }
) {
  await getItemById(menuItemId, businessId);

  const result = await prisma.modifierGroup.create({
    data: {
      business_id: businessId,
      menu_item_id: menuItemId,
      name: data.name,
      selection_type: data.selection_type || ModifierSelectionType.SINGLE,
      min_selections: data.min_selections ?? 0,
      max_selections: data.max_selections ?? 1,
      is_required: data.is_required ?? false,
      display_order: data.display_order ?? 0,
      options: data.options && data.options.length > 0
        ? {
            create: data.options.map((opt, idx) => ({
              name: opt.name,
              additional_price: new Prisma.Decimal(opt.additional_price || 0),
              is_available: opt.is_available ?? true,
              display_order: opt.display_order ?? idx + 1
            }))
          }
        : undefined
    },
    include: { options: true }
  });
  clearMenuCache(businessId);
  return result;
}

export async function updateModifierGroup(
  id: string,
  businessId: string,
  data: Partial<{
    name: string;
    selection_type: ModifierSelectionType;
    min_selections: number;
    max_selections: number;
    is_required: boolean;
    display_order: number;
  }>
) {
  const group = await prisma.modifierGroup.findFirst({
    where: { id, business_id: businessId }
  });

  if (!group) {
    throw new NotFoundError(`Modifier group ${id} not found.`);
  }

  const result = await prisma.modifierGroup.update({
    where: { id },
    data,
    include: { options: true }
  });
  clearMenuCache(businessId);
  return result;
}

export async function deleteModifierGroup(id: string, businessId: string) {
  const group = await prisma.modifierGroup.findFirst({
    where: { id, business_id: businessId }
  });

  if (!group) {
    throw new NotFoundError(`Modifier group ${id} not found.`);
  }

  const result = await prisma.modifierGroup.delete({
    where: { id }
  });
  clearMenuCache(businessId);
  return result;
}

export async function addModifierOption(
  groupId: string,
  businessId: string,
  data: {
    name: string;
    additional_price?: number | Prisma.Decimal;
    is_available?: boolean;
    display_order?: number;
  }
) {
  const group = await prisma.modifierGroup.findUnique({
    where: { id: groupId, business_id: businessId }
  });

  if (!group) {
    throw new NotFoundError(`Modifier group ${groupId} not found.`);
  }

  const result = await prisma.modifierOption.create({
    data: {
      group_id: groupId,
      name: data.name,
      additional_price: new Prisma.Decimal(data.additional_price || 0),
      is_available: data.is_available ?? true,
      display_order: data.display_order ?? 0
    }
  });
  clearMenuCache(businessId);
  return result;
}

export async function updateModifierOption(
  id: string,
  businessId: string,
  data: Partial<{
    name: string;
    additional_price: number | Prisma.Decimal;
    is_available: boolean;
    display_order: number;
  }>
) {
  const option = await prisma.modifierOption.findUnique({
    where: { id, group: { business_id: businessId } }
  });

  if (!option) {
    throw new NotFoundError(`Modifier option ${id} not found.`);
  }

  const updateData: any = { ...data };
  if (data.additional_price !== undefined) {
    updateData.additional_price = new Prisma.Decimal(data.additional_price);
  }

  const result = await prisma.modifierOption.update({
    where: { id, group: { business_id: businessId } },
    data: updateData
  });
  clearMenuCache(businessId);
  return result;
}

export async function deleteModifierOption(id: string, businessId: string) {
  const option = await prisma.modifierOption.findUnique({
    where: { id, group: { business_id: businessId } }
  });

  if (!option) {
    throw new NotFoundError(`Modifier option ${id} not found.`);
  }

  const result = await prisma.modifierOption.delete({
    where: { id, group: { business_id: businessId } }
  });
  clearMenuCache(businessId);
  return result;
}
