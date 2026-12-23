import { Business, Prisma, Table } from '@prisma/client';
import { openTicket } from './postpaidTable';
import { menuIds, validateSectionIds } from './tableCategories';
import { qrServices, qrServicePreferences } from './qrServices';
import QRCode from 'qrcode';
import prisma from '../prisma';
import { NotFoundError, ConflictError } from '../middleware/errorHandler';
import { generateQRToken } from '../utils/helpers';

export async function getTables(businessId: string, publicOnly: boolean = false) {
  return prisma.table.findMany({
    where: {
      business_id: businessId,
      ...(publicOnly ? { is_active: true } : {})
    },
    orderBy: { table_name: 'asc' },
    include: {
      _count: {
        select: {
          orders: {
            where: {
              settled_bill_id:null,
              order_status: {
                in: ['PENDING_PAYMENT', 'CONFIRMED', 'PREPARING', 'READY']
              }
            }
          }
        }
      }
    }
  });
}

export async function getTableById(id: string, businessId: string) {
  const table = await prisma.table.findFirst({
    where: { id, business_id: businessId }
  });

  if (!table) {
    throw new NotFoundError(`Table with ID ${id} not found.`);
  }

  return table;
}

type OrderingQrRow = Pick<Business,
  'id' | 'name' | 'address' | 'phone' | 'billing_mode' | 'is_dine_in_enabled' |
  'is_takeaway_enabled' | 'tax_rate' | 'currency' | 'operating_hours' | 'timezone' | 'is_saas_active'
> & {
  settings: { setting_key: string; setting_value: string }[];
  qr_table: Pick<Table, 'id' | 'table_name' | 'section_id'> | null;
  menu_category_ids: Prisma.JsonValue;
};

// Every scan, refresh and order needs fresh permissions. Fetch them in one
// database round trip without caching the table token or subscription state.
export async function resolveOrderingQr(token: string) {
  const unified = /^m_[A-Za-z0-9_-]{16}$/.test(token);
  const lookup = unified
    ? Prisma.sql`LEFT JOIN tables t ON false WHERE b.unified_qr_token = ${token}`
    : Prisma.sql`JOIN tables t ON t.business_id = b.id WHERE t.qr_token = ${token} AND t.is_active`;
  const [row] = await prisma.$queryRaw<OrderingQrRow[]>`
    SELECT b.id, b.name, b.address, b.phone, b.billing_mode::text AS billing_mode,
           b.is_dine_in_enabled, b.is_takeaway_enabled, b.tax_rate, b.currency,
           b.operating_hours, b.timezone,
           (b.is_saas_active AND COALESCE(parent.is_saas_active, true)) AS is_saas_active,
           CASE WHEN t.id IS NOT NULL THEN jsonb_build_object(
             'id', t.id, 'table_name', t.table_name, 'section_id', t.section_id
           ) END AS qr_table,
           CASE WHEN t.id IS NOT NULL AND b.billing_mode = 'POSTPAID' THEN (
             SELECT c.menu_category_ids FROM table_categories c
             WHERE c.business_id = b.id AND (c.id = t.section_id OR (t.section_id IS NULL AND c.is_default))
             LIMIT 1
           ) END AS menu_category_ids,
           COALESCE((
             SELECT jsonb_agg(jsonb_build_object('setting_key', s.setting_key, 'setting_value', s.setting_value))
             FROM business_settings s WHERE s.business_id = b.id
             AND s.setting_key IN (${Prisma.join(qrServicePreferences.where.setting_key.in)})
           ), '[]'::jsonb) AS settings
      FROM businesses b
      LEFT JOIN businesses parent ON parent.id = b.parent_business_id
      ${lookup} AND b.is_active`;
  if (!row) throw new NotFoundError(unified ? 'Invalid or inactive branch QR code.' : 'Invalid or inactive table QR code.');
  const { qr_table: table, menu_category_ids, ...business } = row;
  return { business, table, token, menuCategoryIds: menuIds(menu_category_ids), services: qrServices(business) };
}

export async function createTable(
  businessId: string,
  data: {
    section_id?: string | null;
    table_number?: string;
    table_name: string;
    is_active?: boolean;
  }
) {
  if (data.section_id) await validateSectionIds(businessId,[data.section_id]);
  const existing = await prisma.table.findFirst({
    where: {
      business_id: businessId,
      section_id: data.section_id ?? null,
      table_name: data.table_name.trim()
    }
  });

  if (existing) {
    throw new ConflictError(`Table "${data.table_name}" already exists.`);
  }

  const qrToken = generateQRToken();

  return prisma.table.create({
    data: {
      business_id: businessId,
      section_id: data.section_id ?? null,
      table_name: data.table_name.trim(),
      table_number: data.table_number,
      qr_token: qrToken,
      is_active: data.is_active ?? true
    }
  });
}

export async function updateTable(
  id: string,
  businessId: string,
  data: Partial<{
    section_id?: string | null;
    table_number?: string;
    table_name: string;
    is_active: boolean;
  }>
) {
  if (data.section_id) await validateSectionIds(businessId, [data.section_id]);
  return prisma.$transaction(async tx => {
    const [table] = await tx.$queryRaw<{section_id:string | null; table_name:string}[]>`
      SELECT section_id, table_name FROM tables WHERE id=${id}::uuid AND business_id=${businessId}::uuid FOR UPDATE`;
    if (!table) throw new NotFoundError('Table not found.');
    const sectionId = data.section_id === undefined ? table.section_id : data.section_id;
    if (sectionId !== table.section_id) {
      const ticket = await tx.order.findFirst({where:{...openTicket,business_id:businessId,table_id:id},select:{id:true}});
      if (ticket) throw new ConflictError('Settle the open orders before moving this table to another category.');
    }
    const name = data.table_name?.trim() ?? table.table_name;
    if (await tx.table.findFirst({where:{business_id:businessId,section_id:sectionId,table_name:name,NOT:{id}},select:{id:true}})) {
      throw new ConflictError(`Another table named "${name}" already exists in this category.`);
    }
    return tx.table.update({where:{id},data:{...data,table_name:name,updated_at:new Date()}});
  });
}

export async function deleteTable(id: string, businessId: string) {
  return prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<{id:string}[]>`SELECT id FROM tables WHERE id=${id}::uuid AND business_id=${businessId}::uuid FOR UPDATE`;
    if (!rows.length) throw new NotFoundError('Table not found.');
    const ticket = await tx.order.findFirst({where:{business_id:businessId,table_id:id,billing_mode:'POSTPAID',
      settled_bill_id:null,payment_status:'PENDING',order_status:{not:'CANCELLED'}}, select:{id:true}});
    if (ticket) throw new ConflictError('Settle the open orders before deleting this table.');
    return tx.table.delete({where:{id}});
  });
}

export async function regenerateQrToken(id: string, businessId: string) {
  await getTableById(id, businessId);

  const newQrToken = generateQRToken();

  return prisma.table.update({
    where: { id },
    data: {
      qr_token: newQrToken,
      updated_at: new Date()
    }
  });
}

export async function getTableQRCodeDataUrl(
  id: string,
  businessId: string,
  frontendUrl?: string
): Promise<{ table: any; qrCodeDataUrl: string; orderUrl: string }> {
  const table = await getTableById(id, businessId);
  const defaultFrontendUrl =
    process.env.PUBLIC_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined) ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined) ||
    process.env.FRONTEND_URL ||
    'http://localhost:3000';
  const base = (frontendUrl || defaultFrontendUrl).replace(/\/$/, '');
  const orderUrl = `${base}/order/t/${table.qr_token}`;

  const qrCodeDataUrl = await QRCode.toDataURL(orderUrl, {
    width: 400,
    margin: 2,
    color: {
      dark: '#000000',
      light: '#ffffff'
    }
  });

  return { table, qrCodeDataUrl, orderUrl };
}
