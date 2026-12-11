import { Prisma } from '@prisma/client';
import prisma from '../prisma';
import { ValidationError } from '../middleware/errorHandler';

// NULL includes current and future menu categories. An empty list serves no items.
export function menuIds(value: Prisma.JsonValue | undefined): string[] | null {
  if (value == null) return null;
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

export async function tableCategories(businessId: string) {
  const branch = await prisma.business.findUniqueOrThrow({
    where: {id: businessId}, select: {billing_mode: true, table_categories: {orderBy: {name: 'asc'}}}
  });
  if (branch.billing_mode !== 'POSTPAID') return [];
  const categories = branch.table_categories;
  const standard = categories.find(c => c.is_default);
  return [
    {id: '', name: standard?.name ?? 'General', menuCategoryIds:menuIds(standard?.menu_category_ids)},
    ...categories.filter(c => !c.is_default).map(c => ({id:c.id,name:c.name,menuCategoryIds:menuIds(c.menu_category_ids)}))
  ];
}

export async function saveTableCategory(businessId: string, name: string, renameDefault: boolean, categoryId?: string, menuCategoryIds?: string[] | null) {
  return prisma.$transaction(async tx => {
    const [branch] = await tx.$queryRaw<{billing_mode:string}[]>`SELECT billing_mode FROM businesses WHERE id=${businessId}::uuid FOR UPDATE`;
    if (branch?.billing_mode !== 'POSTPAID') throw new ValidationError('Table categories require postpaid ordering.');
    const categories = await tx.tableCategory.findMany({where:{business_id:businessId}});
    const defaultCategory = categories.find(c => c.is_default);
    const target = renameDefault ? defaultCategory : categories.find(c => c.id === categoryId && !c.is_default);
    if (categoryId && !target) throw new ValidationError('Select a category from this branch.');
    const normalized = name.toLowerCase();
    const duplicate = categories.some(c => c.id !== target?.id && c.name.toLowerCase() === normalized);
    if (duplicate || (!renameDefault && !defaultCategory && normalized === 'general')) {
      throw new ValidationError('This category name is already in use.');
    }
    const ids = menuCategoryIds ? [...new Set(menuCategoryIds)].sort() : menuCategoryIds;
    if (ids?.length) {
      const count = await tx.menuCategory.count({where:{business_id:businessId,id:{in:ids}}});
      if (count !== ids.length) throw new ValidationError('A menu category is unavailable. Refresh and try again.');
    }
    const menu_category_ids = ids === null ? Prisma.DbNull : ids;
    if (target) return tx.tableCategory.update({where:{id:target.id}, data:{name,menu_category_ids}});
    return tx.tableCategory.create({data:{business_id:businessId,name,menu_category_ids,is_default:renameDefault}});
  });
}

export async function validateSectionIds(businessId: string, ids: string[]) {
  const categories = await tableCategories(businessId);
  const allowed = new Set(categories.map(c => c.id));
  if (!categories.length || ids.some(id => !allowed.has(id))) throw new ValidationError('Select a table category from this postpaid branch.');
}

export function sectionPrice(item: {price: Prisma.Decimal | number; section_prices?: Prisma.JsonValue}, section?: string | null) {
  const prices = item.section_prices;
  const amount = section && prices && typeof prices === 'object' && !Array.isArray(prices) ? prices[section] : undefined;
  return typeof amount === 'number' ? amount : Number(item.price);
}
