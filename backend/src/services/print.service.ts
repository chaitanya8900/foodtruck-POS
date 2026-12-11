import { DocumentType, PrintJob, Prisma, PrismaClient } from '@prisma/client';
import prisma from '../prisma';
import { ConflictError, NotFoundError } from '../middleware/errorHandler';
import { ReceiptData, KOTData } from '../types';
import { getIO } from '../socket';

type PrismaTransactionClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

function automaticPrintSettings(raw?:string|null): {autoPrintKOT?:boolean; autoPrintReceipt?:boolean} {
  try { return JSON.parse(raw || '{}') || {}; } catch { return {}; }
}

// Only for a newly inserted counter sale in its creating transaction. The order and payment
// are already available, and no prior jobs can exist before this transaction commits.
export async function queueNewCounterDocuments(tx:PrismaTransactionClient, order:PrintableOrder, rawSetting?:string|null) {
  const config = automaticPrintSettings(rawSetting);
  const documents: Prisma.PrintJobCreateManyInput[] = [];
  const tableTicket = order.billing_mode === 'POSTPAID' && !order.order_number;
  if (!tableTicket && config.autoPrintReceipt !== false) {
    documents.push({order_id:order.id,document_type:'CUSTOMER_RECEIPT',
      payload:receiptData(order,false) as unknown as Prisma.InputJsonObject});
  }
  if (tableTicket || config.autoPrintKOT !== false) {
    const data = kotData(order,false);
    documents.push({order_id:order.id,document_type:'KOT',
      payload:{...data,baseline:data.items} as unknown as Prisma.InputJsonObject});
  }
  if (documents.length) await tx.printJob.createMany({data:documents});
  return documents.map(({document_type})=>({document_type}));
}

/**
 * Creates Customer Receipt and KOT print jobs for a confirmed order.
 */
export async function createPrintJobs(
  orderId: string, isReprint = false, tx?: PrismaTransactionClient, businessId?: string,
  requested?: DocumentType | 'ALL', manual = false
): Promise<PrintJob[]> {
  if (!tx) return prisma.$transaction(client => createPrintJobs(orderId, isReprint, client, businessId, requested, manual));
  if (businessId) await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid AND business_id = ${businessId}::uuid FOR UPDATE`;
  else await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
  const order = await tx.order.findUnique({
    where: { id: orderId, business_id: businessId },
    include: { _count: { select: { billed_tickets: true } } },
  });
  if (!order) throw new NotFoundError('Order not found');
  if (order.order_status === 'CANCELLED' && !isReprint) throw new ConflictError('Order is cancelled.');
  const tableDocument = order.source === 'QR' || !order.order_number || order._count.billed_tickets > 0;
  if (order.billing_mode === 'POSTPAID' && tableDocument) {
    const allowed = order.payment_status === 'PAID' ? 'CUSTOMER_RECEIPT' : 'KOT';
    if (requested !== allowed || (order.settled_bill_id && !isReprint))
      throw new ConflictError('Use the table ticket for kitchen printing and the settled bill for receipts.');
  } else if (order.billing_mode !== 'POSTPAID' && !order.token_number) throw new ConflictError('Issue a token before printing this order.');
  const setting = await tx.businessSetting.findUnique({
    where: { business_id_setting_key: { business_id: order.business_id, setting_key: 'printer_config' } }
  });
  const config = automaticPrintSettings(setting?.setting_value);
  const jobs = [];
  for (const type of [DocumentType.CUSTOMER_RECEIPT, DocumentType.KOT]) {
    if (requested && requested !== 'ALL' && requested !== type) continue;
    if (order.order_status === 'CANCELLED' && type === 'KOT') throw new ConflictError('Cannot reissue kitchen instructions for a cancelled order.');
    const kitchen = type === DocumentType.KOT;
    if (!manual && !isReprint && (kitchen ? config.autoPrintKOT : config.autoPrintReceipt) === false) continue;
    const previous = await tx.printJob.findFirst({
      where: { order_id: orderId, document_type: type, is_reprint: isReprint },
      orderBy: { created_at: 'desc' }
    });
    if (isReprint) {
      const unresolved = await tx.printJob.findFirst({where:{order_id:orderId, document_type:type,
        status:{in:['PENDING','PRINTING','UNKNOWN','FAILED']}}, orderBy:{created_at:'desc'}});
      if (unresolved) throw new ConflictError('An earlier job is outstanding. Review or retry it in the print queue.');
    }
    if (!isReprint && previous && !kitchen) { jobs.push(previous); continue; }
    let data: any = kitchen ? await getKOTData(orderId, isReprint, tx) : await getReceiptData(orderId, isReprint, tx);
    if (!kitchen && isReprint) {
      const original = await tx.printJob.findFirst({ where: {order_id:orderId, document_type:type, is_reprint:false}, orderBy:{created_at:'asc'} });
      if (original?.payload) data = {...original.payload as object, isReprint:true, reprint:true};
    }
    if (kitchen && !isReprint) {
      const baseline = data.items;
      if (previous) {
        const old = previous.payload as any;
        if (!old?.baseline) {
          // A pre-upgrade KOT has no stored item snapshot. Establish one on the first recorded change.
          const dirty = await tx.kitchenPrintChange.findUnique({where:{order_id:orderId}});
          if (!dirty) { jobs.push(previous); continue; }
          data.ticketTitle = 'REVISED FULL TICKET';
        } else {
          const changes = kitchenChanges(old.baseline, baseline);
          if (!changes.length && (old.order?.specialInstructions || '') === (data.order?.specialInstructions || '')) { jobs.push(previous); continue; }
          data = { ...data, items: changes, ticketTitle: 'KITCHEN UPDATE', specialInstructions: data.specialInstructions || (old.order?.specialInstructions ? 'Order note cleared' : '') };
        }
        data.previousTicketId = previous.id;
      }
      data.baseline = baseline;
    }
    jobs.push(await tx.printJob.create({ data: {
      order_id: orderId, document_type: type, is_reprint: isReprint, payload: data
    } }));
  }
  return jobs;
}

export function kitchenChanges(before: any[], after: any[]) {
  const changes = [];
  for (const previous of before) {
    const current = after.find(item => item.id === previous.id);
    if (!current) changes.push({ ...previous, name: 'REMOVE ' + previous.name });
    else if (current.name !== previous.name || current.quantity !== previous.quantity ||
      current.specialInstructions !== previous.specialInstructions || JSON.stringify(current.customizations) !== JSON.stringify(previous.customizations)) {
      changes.push({ ...previous, name: 'REPLACE ' + previous.name }, { ...current, name: 'WITH ' + current.name });
    }
  }
  for (const current of after) if (!before.some(item => item.id === current.id)) changes.push({ ...current, name: 'ADD ' + current.name });
  return changes;
}

export async function recoverInterrupted(businessId: string | string[]) {
  await prisma.printJob.updateMany({ where: {
    order: { business_id: Array.isArray(businessId) ? {in:businessId} : businessId }, status: 'PRINTING', updated_at: { lt: new Date(Date.now() - 120000) }
  }, data: { status: 'UNKNOWN', failure_reason: 'Agent did not acknowledge delivery. Check the paper before retrying.' } });
}

export async function getPendingPrintJobs(businessId: string) {
  const changes = await prisma.kitchenPrintChange.findMany({where:{order:{business_id:businessId}},take:50});
  for (const change of changes) {
    await prisma.$transaction(async tx => {
      const order = await tx.order.findUnique({where:{id:change.order_id},select:{order_status:true}});
      if (order && order.order_status !== 'CANCELLED') await createPrintJobs(change.order_id,false,tx,businessId,'KOT');
      await tx.kitchenPrintChange.deleteMany({where:{order_id:change.order_id,revision:change.revision}});
    });
  }
  await recoverInterrupted(businessId);
  return prisma.$queryRaw<PrintJob[]>`
    SELECT j.* FROM print_jobs j
    JOIN orders o ON o.id = j.order_id
    LEFT JOIN print_jobs prior ON prior.id = (j.payload->>'previousTicketId')::uuid
    WHERE o.business_id = ${businessId}::uuid AND j.status = 'PENDING'
      AND (prior.id IS NULL OR prior.status IN ('SIMULATED','SUBMITTED','PRINTED'))
    ORDER BY j.created_at, j.order_id, j.document_type, j.id LIMIT 50`;
}

export async function jobData(job: {payload: Prisma.JsonValue; document_type: DocumentType; order_id: string; is_reprint: boolean}) {
  return job.payload ?? (job.document_type === 'KOT' ? getKOTData(job.order_id, job.is_reprint) : getReceiptData(job.order_id, job.is_reprint));
}

export async function claimJob(id: string, businessId: string) {
  return prisma.$transaction(async tx => {
    const job = await tx.printJob.findUniqueOrThrow({where:{id,order:{business_id:businessId}}});
    const previousId = (job.payload as {previousTicketId?:string}|null)?.previousTicketId;
    if (previousId) {
      const previous = await tx.printJob.findUniqueOrThrow({where:{id:previousId,order_id:job.order_id}});
      if (!['SUBMITTED','SIMULATED','PRINTED'].includes(previous.status))
        throw new ConflictError('Waiting for the earlier kitchen ticket. Check the print queue.');
    }
    return tx.printJob.update({ where: { id, status: 'PENDING', order: { business_id: businessId } },
      data: { status: 'PRINTING', attempt_count: { increment: 1 }, failure_reason: null } });
  });
}

export async function finishJob(id: string, businessId: string, attempt: number,
  status: 'SUBMITTED' | 'SIMULATED' | 'UNKNOWN' | 'FAILED', reason?: string) {
  return prisma.printJob.update({ where: { id, status: 'PRINTING', attempt_count: attempt, order: { business_id: businessId } },
    data: { status, failure_reason: reason?.slice(0, 500) || null } });
}

export async function retryPrintJob(id: string, businessId: string, checkedPaper = false, userId?: string) {
  const job = await prisma.$transaction(async tx => {
    const previous = await tx.printJob.findUniqueOrThrow({where:{id,order:{business_id:businessId}}});
    const updated = await tx.printJob.update({ where: {
      id, status: { in: checkedPaper ? ['FAILED', 'UNKNOWN'] : ['FAILED'] },
      order: { business_id: businessId },
      OR: [{order:{order_status:{not:'CANCELLED'}}}, {payload:{path:['ticketTitle'],equals:'CANCEL ORDER'}}]
    }, data: { status: 'PENDING', failure_reason: null } });
    await tx.auditLog.create({data:{business_id:businessId,user_id:userId,entity_type:'PRINT_JOB',entity_id:id,
      action:'PRINT_JOB_RETRY',old_values:{status:previous.status,reason:previous.failure_reason,attempt:previous.attempt_count},
      new_values:{checkedPaper}}});
    return updated;
  });
  await dispatchPrintJobsForOrder(job.order_id, businessId);
  return job;
}

export const printBusinessFields = {
  name:true, timezone:true, address:true, phone:true, gstin:true, fssai_number:true,
  tax_rate:true, receipt_header:true, receipt_footer:true
} satisfies Prisma.BusinessSelect;

const printRelations = {
  business:{select:printBusinessFields},
  table:{select:{table_name:true, section:{select:{name:true}}}},
  payments:{select:{transaction_reference:true,amount:true,payment_method:true,payment_status:true},orderBy:{created_at:'desc'}},
  items:{orderBy:{id:'asc'}}
} satisfies Prisma.OrderInclude;

type PrintableOrder = Prisma.OrderGetPayload<{include:typeof printRelations}>;

function printTableName(order: PrintableOrder) {
  const table = order.table;
  if (!table) return '';
  return order.billing_mode === 'POSTPAID' && table.section ? table.section.name + ' · ' + table.table_name : table.table_name;
}

async function loadPrintableOrder(orderId:string, client:PrismaTransactionClient) {
  const order = await client.order.findUnique({where:{id:orderId},include:printRelations});
  if (!order) throw new NotFoundError(`Order ${orderId} not found.`);
  return order;
}

export async function getReceiptData(orderId: string, isReprint = false, client: PrismaTransactionClient = prisma): Promise<ReceiptData> {
  return receiptData(await loadPrintableOrder(orderId,client),isReprint);
}

export async function queueUnpaidTableBill(tx: PrismaTransactionClient, tickets: Prisma.OrderGetPayload<{include:{items:true}}>[], requestId: string) {
  const first = tickets[0];
  const existing = await tx.printJob.findUnique({where:{id:requestId}});
  if (existing) {
    if (existing.order_id !== first.id || existing.document_type !== 'CUSTOMER_RECEIPT')
      throw new ConflictError('Print request already used. Reopen the table to print again.');
    return existing;
  }
  const order = await loadPrintableOrder(first.id, tx);
  const sum = (field: 'subtotal' | 'discount' | 'tax_amount' | 'total_amount') =>
    tickets.reduce((amount, ticket) => amount.plus(ticket[field]), new Prisma.Decimal(0));
  const receipt = receiptData({
    ...order, created_at: new Date(), order_type: tickets.some(t => t.order_type === 'DINE_IN') ? 'DINE_IN' : 'TAKEAWAY',
    items: tickets.flatMap(t => t.items), subtotal: sum('subtotal'), discount: sum('discount'),
    tax_amount: sum('tax_amount'), total_amount: sum('total_amount')
  }, false);
  return tx.printJob.create({data:{
    id:requestId, order_id:first.id, document_type:'CUSTOMER_RECEIPT',
    payload:{...receipt, unpaidTableBill:true, paymentMethod:null} as unknown as Prisma.InputJsonObject
  }});
}

function receiptData(order:PrintableOrder, isReprint:boolean): ReceiptData {
  const mappedItems = order.items.map((item) => {
    let modifiers: { name: string; price: number }[] = [];
    if (item.customization_snapshot) {
      try {
        const parsed = typeof item.customization_snapshot === 'string'
          ? JSON.parse(item.customization_snapshot)
          : item.customization_snapshot;
        if (Array.isArray(parsed)) {
          modifiers = parsed.map((m: any) => ({
            name: m.option_name || m.name || '',
            price: Number(m.price || 0)
          }));
        }
      } catch {
        // ignore parsing error
      }
    }

    return {
      id: item.id,
      name: item.item_name_snapshot,
      quantity: item.quantity,
      price: Number(item.unit_price_snapshot),
      unitPrice: Number(item.unit_price_snapshot),
      lineTotal: Number(item.line_total),
      customizations: modifiers,
      modifiers
    };
  });

  return {
    billingMode: order.billing_mode,
    date: order.created_at.toLocaleDateString('en-GB', { timeZone: order.business.timezone }),
    time: order.created_at.toLocaleTimeString('en-GB', { timeZone: order.business.timezone }),
    orderId: order.id,
    orderNumber: order.order_number,
    tokenNo: order.token_number || '',
    tokenNumber: order.token_number || '',
    orderType: order.order_type,
    tableNo: printTableName(order),
    tableName: printTableName(order),
    businessName: order.business.name,
    subtotal: Number(order.subtotal),
    discount: Number(order.discount),
    taxRate: Number(order.business.tax_rate || 5),
    taxAmount: Number(order.tax_amount),
    total: Number(order.total_amount),
    totalAmount: Number(order.total_amount),
    ...(order.payment_method === 'MULTI_PAY' ? {tenders: order.payments.filter(p => p.payment_status === 'PAID').map(p => ({method:p.payment_method, amount:Number(p.amount)}))} : {}),
    paymentRef: order.payments.find(p => p.transaction_reference)?.transaction_reference || null,
    paymentMethod: order.payment_method || 'CASH',
    specialInstructions: order.special_instructions || '',
    isReprint,
    reprint: isReprint,
    business: {
      name: order.business.name,
      address: order.business.address,
      phone: order.business.phone,
      gstin: order.business.gstin,
      fssai: order.business.fssai_number,
      header: order.business.receipt_header,
      footer: order.business.receipt_footer
    },
    order: {
      id: order.id,
      orderNumber: order.order_number,
      tokenNumber: order.token_number,
      orderType: order.order_type,
      source: order.source,
      tableName: printTableName(order) || null,
      createdAt: order.created_at.toISOString(),
      confirmedAt: order.confirmed_at ? order.confirmed_at.toISOString() : null
    },
    items: mappedItems,
    billing: {
      subtotal: Number(order.subtotal),
      discount: Number(order.discount),
      taxAmount: Number(order.tax_amount),
      totalAmount: Number(order.total_amount),
      paymentMethod: order.payment_method,
      paymentStatus: order.payment_status
    }
  } as any;
}

/**
 * Formats full KOT (Kitchen Order Ticket) data.
 */
export async function getKOTData(orderId: string, isReprint = false, client: PrismaTransactionClient = prisma): Promise<KOTData> {
  return kotData(await loadPrintableOrder(orderId,client),isReprint);
}

export function kotContact(order: Pick<PrintableOrder, 'billing_mode' | 'source' | 'payment_method' | 'customer_name' | 'customer_phone'>) {
  if (order.billing_mode !== 'PREPAID' || order.source !== 'QR' || order.payment_method !== 'PHONEPE') return {};
  return {
    ...(order.customer_name && { customerName: order.customer_name }),
    ...(order.customer_phone && { customerPhone: order.customer_phone })
  };
}

function kotData(order:PrintableOrder, isReprint:boolean): KOTData {
  const mappedItems = order.items.map((item) => {
    let modifiers: string[] = [];
    if (item.customization_snapshot) {
      try {
        const parsed = typeof item.customization_snapshot === 'string'
          ? JSON.parse(item.customization_snapshot)
          : item.customization_snapshot;
        if (Array.isArray(parsed)) {
          modifiers = parsed.map((m: any) => m.option_name || m.name || '');
        }
      } catch {
        // ignore
      }
    }

    return {
      id: item.id,
      name: item.item_name_snapshot,
      quantity: item.quantity,
      customizations: modifiers,
      modifiers,
      specialInstructions: item.special_instructions
    };
  });

  return {
    ...kotContact(order),
    billingMode: order.billing_mode,
    date: order.created_at.toLocaleDateString('en-GB', { timeZone: order.business.timezone }),
    time: order.created_at.toLocaleTimeString('en-GB', { timeZone: order.business.timezone }),
    orderId: order.id,
    orderNumber: order.order_number,
    tokenNo: order.token_number || '',
    tokenNumber: order.token_number || '',
    orderType: order.order_type,
    tableNo: printTableName(order),
    tableName: printTableName(order),
    businessName: order.business.name || 'FOOD TRUCK POS',
    specialInstructions: order.special_instructions || '',
    isReprint,
    reprint: isReprint,
    order: {
      id: order.id,
      orderNumber: order.order_number,
      tokenNumber: order.token_number,
      orderType: order.order_type,
      source: order.source,
      tableName: printTableName(order) || null,
      createdAt: order.created_at.toISOString(),
      confirmedAt: order.confirmed_at ? order.confirmed_at.toISOString() : null,
      specialInstructions: order.special_instructions
    },
    items: mappedItems
  } as any;
}

/**
 * Immediately dispatches print jobs for an order over Socket.IO to the print agent.
 */
export async function dispatchPrintJobsForOrder(orderId: string, businessId: string): Promise<void> {
  try {
    getIO().to(`printer:${businessId}`).emit('print-agent:new-jobs-available', { orderId });
  } catch { /* Pending database rows are polled when an agent reconnects. */ }
}

export async function confirmPaper(id: string, branch: string, userId: string) {
  return prisma.$transaction(async tx => {
    const job = await tx.printJob.update({
      where: { id, status: 'UNKNOWN', order: {business_id:branch} },
      data: {status:'PRINTED', printed_at:new Date(), failure_reason:null}
    });
    await tx.auditLog.create({data:{business_id:branch,user_id:userId,action:'PRINT_OUTPUT_CONFIRMED',
      entity_type:'PRINT_JOB',entity_id:id,new_values:{attempt:job.attempt_count}}});
    return job;
  });
}
