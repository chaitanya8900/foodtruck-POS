import { DocumentType, PrintJob, Prisma, PrismaClient } from '@prisma/client';
import prisma from '../prisma';
import { ConflictError, NotFoundError } from '../middleware/errorHandler';
import { ReceiptData, KOTData } from '../types';
import { getIO } from '../socket';

type PrismaTransactionClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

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
  const order = await tx.order.findUnique({ where: { id: orderId, business_id: businessId } });
  if (!order) throw new NotFoundError('Order not found');
  if (order.order_status === 'CANCELLED' && !isReprint) throw new ConflictError('Order is cancelled.');
  if (!order.token_number) throw new ConflictError('Issue a token before printing this order.');
  const setting = await tx.businessSetting.findUnique({
    where: { business_id_setting_key: { business_id: order.business_id, setting_key: 'printer_config' } }
  });
  let config;
  try { config = JSON.parse(setting?.setting_value || '{}') || {}; } catch { config = {}; }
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

/**
 * Formats full customer receipt data.
 */
export async function getReceiptData(orderId: string, isReprint = false, client: PrismaTransactionClient = prisma): Promise<ReceiptData> {
  const order = await client.order.findUnique({
    where: { id: orderId },
    include: {
      business: true,
      table: true,
      payments: { orderBy: { created_at: 'desc' } },
      items: { orderBy: { id: 'asc' } }
    }
  });

  if (!order) {
    throw new NotFoundError(`Order ${orderId} not found.`);
  }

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
    date: order.created_at.toLocaleDateString('en-GB', { timeZone: order.business.timezone }),
    time: order.created_at.toLocaleTimeString('en-GB', { timeZone: order.business.timezone }),
    orderId: order.id,
    orderNumber: order.order_number,
    tokenNo: order.token_number || '',
    tokenNumber: order.token_number || '',
    orderType: order.order_type,
    tableNo: order.table?.table_name || '',
    tableName: order.table?.table_name || '',
    businessName: order.business.name,
    subtotal: Number(order.subtotal),
    discount: Number(order.discount),
    taxRate: Number(order.business.tax_rate || 5),
    taxAmount: Number(order.tax_amount),
    total: Number(order.total_amount),
    totalAmount: Number(order.total_amount),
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
      tableName: order.table?.table_name || null,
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
  const order = await client.order.findUnique({
    where: { id: orderId },
    include: {
      business: true,
      table: true,
      payments: { orderBy: { created_at: 'desc' } },
      items: { orderBy: { id: 'asc' } }
    }
  });

  if (!order) {
    throw new NotFoundError(`Order ${orderId} not found.`);
  }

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
    date: order.created_at.toLocaleDateString('en-GB', { timeZone: order.business.timezone }),
    time: order.created_at.toLocaleTimeString('en-GB', { timeZone: order.business.timezone }),
    orderId: order.id,
    orderNumber: order.order_number,
    tokenNo: order.token_number || '',
    tokenNumber: order.token_number || '',
    orderType: order.order_type,
    tableNo: order.table?.table_name || '',
    tableName: order.table?.table_name || '',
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
      tableName: order.table?.table_name || null,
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
