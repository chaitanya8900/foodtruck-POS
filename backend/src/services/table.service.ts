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

export async function getTableByQrToken(qrToken: string) {
  const table = await prisma.table.findUnique({
    where: { qr_token: qrToken },
    include: {
      business: {
        select: {
          id: true,
          name: true,
          address: true,
          phone: true,
          billing_mode: true,
          settings: qrServicePreferences,
          is_dine_in_enabled: true,
          is_takeaway_enabled: true,
          tax_rate: true,
          currency: true,
          operating_hours: true,
          timezone: true,
          is_active: true,
          is_saas_active: true,
          parent_business_id: true
        }
      }
    }
  });

  if (!table || !table.is_active || !table.business.is_active) {
    throw new NotFoundError('Invalid or inactive table QR code.');
  }

  return table;
}

export async function resolveOrderingQr(token: string) {
  if (/^m_[A-Za-z0-9_-]{16}$/.test(token)) {
    const business = await prisma.business.findUnique({ where: { unified_qr_token: token }, include: { settings: qrServicePreferences } });
    if (!business?.is_active) throw new NotFoundError('Invalid or inactive branch QR code.');
    return { business, table: null, token, services: qrServices(business) };
  }

  const table = await getTableByQrToken(token);
  return { business: table.business, table, token, services: qrServices(table.business) };
}

export async function createTable(
  businessId: string,
  data: {
    table_name: string;
    is_active?: boolean;
  }
) {
  const existing = await prisma.table.findFirst({
    where: {
      business_id: businessId,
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
      table_name: data.table_name.trim(),
      qr_token: qrToken,
      is_active: data.is_active ?? true
    }
  });
}

export async function updateTable(
  id: string,
  businessId: string,
  data: Partial<{
    table_name: string;
    is_active: boolean;
  }>
) {
  await getTableById(id, businessId);

  if (data.table_name) {
    const existing = await prisma.table.findFirst({
      where: {
        business_id: businessId,
        table_name: data.table_name.trim(),
        NOT: { id }
      }
    });

    if (existing) {
      throw new ConflictError(`Another table with name "${data.table_name}" already exists.`);
    }
  }

  return prisma.table.update({
    where: { id },
    data: {
      ...data,
      table_name: data.table_name ? data.table_name.trim() : undefined,
      updated_at: new Date()
    }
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
