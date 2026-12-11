import { type CollectionMethod, paymentLines, type Split } from './tenders';
import { allocateBillNumber } from './billNumber';
import { Prisma } from '@prisma/client';
import prisma from '../prisma';
import { ConflictError, NotFoundError } from '../middleware/errorHandler';
import { emitOrderUpdate, emitPostpaidTableChanged } from '../socket';
import { clearOrdersQueryCache } from './order.service';
import { queueUnpaidTableBill, createPrintJobs, dispatchPrintJobsForOrder } from './print.service';

import { openTicket } from './postpaidTable';

// The tile grid needs only counts and totals. One snapshot includes empty tables
// and keeps older unified-QR tickets individually addressable until settled.
export function tableBoardSummary(branch: string) {
  return prisma.$queryRaw`
    WITH tickets AS (
      SELECT o.id, o.table_id, o.customer_name, o.total_amount,
             o.source='QR' AND NOT EXISTS (SELECT 1 FROM print_jobs j WHERE j.order_id=o.id AND j.document_type='KOT') AS waiting
      FROM orders o WHERE o.business_id=${branch}::uuid AND o.billing_mode='POSTPAID'
        AND o.settled_bill_id IS NULL AND o.payment_status='PENDING'
        AND o.order_status<>'CANCELLED'
    )
    SELECT t.id AS key, t.id AS "tableId", t.table_name AS name, t.section_id,
           count(k.id)::int AS count, count(k.id) FILTER (WHERE k.waiting)::int AS "awaitingKot",
           coalesce(sum(k.total_amount),0)::text AS total
    FROM tables t LEFT JOIN tickets k ON k.table_id=t.id
    WHERE t.business_id=${branch}::uuid GROUP BY t.id
    UNION ALL
    SELECT id, NULL::uuid, coalesce(customer_name,'Unified QR'), NULL::uuid, 1, waiting::int, total_amount::text
    FROM tickets WHERE table_id IS NULL
    ORDER BY name, key`;
}

export function openTableTickets(branch: string, filter: Pick<Prisma.OrderWhereInput,'id'|'table_id'> = {}) {
  return prisma.order.findMany({
    where: { business_id: branch, ...openTicket, ...filter },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      table_id: true,
      created_at: true,
      customer_name: true,
      source: true,
      order_type: true,
      total_amount: true,
      special_instructions: true,
      items: {
        select: {
          id: true,
          item_name_snapshot: true,
          quantity: true,
          special_instructions: true,
          customization_snapshot: true,
        },
      },
      print_jobs: {
        where: { document_type: 'KOT' },
        orderBy: { created_at: 'desc' },
        take: 1,
        select: { status: true },
      },
    },
  });
}

export async function tableBoard(branch: string) {
  const [tables, tickets] = await prisma.$transaction(
    [
      prisma.table.findMany({
        where: { business_id: branch },
        select: { id: true, table_name: true },
        orderBy: { table_name: 'asc' },
      }),
      openTableTickets(branch),
    ],
    { isolationLevel: 'RepeatableRead' },
  );
  return { tables, tickets };
}

export function countPendingTableKots(branch: string) {
  return prisma.order.count({where:{
    ...openTicket, source:'QR', business_id:branch,
    print_jobs:{none:{document_type:'KOT',is_reprint:false}}
  }});
}

export async function queueTicketKot(branch: string, id: string) {
  const ticket = await prisma.order.findFirst({
    where: { id, business_id: branch, ...openTicket, source:'QR' },
    select: { id: true },
  });
  if (!ticket) throw new NotFoundError('Open ticket not found.');
  const [job] = await createPrintJobs(id, false, undefined, branch, 'KOT', true);
  emitPostpaidTableChanged(branch);
  await dispatchPrintJobsForOrder(id, branch);
  return { id: job.id, status: job.status };
}

async function lockTableTickets(tx: Prisma.TransactionClient, branch: string, tableId: string | null, ids: string[]) {
  if (tableId) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM tables WHERE id=${tableId}::uuid AND business_id=${branch}::uuid FOR UPDATE`;
    if (!rows.length) throw new NotFoundError('Table not found.');
  } else if (ids.length !== 1) throw new ConflictError('Manage each unified QR order separately.');

  // Lock the reviewed tickets before checking their current state. QR creation also locks the table before adding tickets.
  await tx.$queryRaw`SELECT id FROM orders WHERE business_id=${branch}::uuid AND id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`;
}

export type RemoveTableTickets =
  | {scope:'table'; tableId:string; ticketIds:string[]}
  | {scope:'ticket'; tableId:string|null; ticketId:string};

export async function removeTableTickets(branch:string, staff:string, request:RemoveTableTickets) {
  const ids = request.scope === 'table' ? request.ticketIds : [request.ticketId];
  const reason = request.scope === 'table' ? 'Table cleared by staff' : 'Ticket deleted by staff';
  const tickets = await prisma.$transaction(async tx => {
    await lockTableTickets(tx, branch, request.tableId, ids);
    const where = {...openTicket, business_id:branch, table_id:request.tableId};
    if (request.scope === 'table' && await tx.order.count({where}) !== ids.length) {
      throw new ConflictError('The orders on this table have changed. Review the table again.');
    }
    const removed = await tx.order.updateMany({
      where:{...where, id:{in:ids}, print_jobs:{none:{document_type:'KOT'}}},
      data:{order_status:'CANCELLED',cancel_reason:reason}
    });
    if (removed.count !== ids.length) {
      throw new ConflictError('Only open orders without a queued KOT can be removed. Review the table again.');
    }
    await tx.auditLog.createMany({data:ids.map(id=>({
      business_id:branch, user_id:staff, entity_type:'TABLE_TICKET', entity_id:id,
      action:'TABLE_TICKET_CANCELLED', new_values:{reason}
    }))});
    return tx.order.findMany({where:{business_id:branch,id:{in:ids}},select:{id:true,source:true}});
  });
  clearOrdersQueryCache();
  for (const ticket of tickets) emitOrderUpdate(branch,{...ticket,order_status:'CANCELLED',payment_status:'PENDING'});
  return {count:ids.length};
}

async function reviewedTickets(tx: Prisma.TransactionClient, branch: string, tableId: string | null, ids: string[]) {
  const tickets = await tx.order.findMany({
    where: {
      business_id: branch,
      table_id: tableId,
      ...openTicket,
      ...(tableId ? {} : { id: ids[0] }),
    },
    include: { items: true },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  });
  if (tickets.length !== ids.length || tickets.some((t) => !ids.includes(t.id))) {
    throw new ConflictError('Orders have changed. Review the table before taking payment.');
  }
  return tickets;
}

export async function printTableBill(branch: string, tableId: string | null, ids: string[], requestId: string) {
  const job = await prisma.$transaction(async tx => {
    await lockTableTickets(tx, branch, tableId, ids);
    const tickets = await reviewedTickets(tx, branch, tableId, ids);
    return queueUnpaidTableBill(tx, tickets, requestId);
  });
  await dispatchPrintJobsForOrder(job.order_id, branch);
  return { id: job.id, status: job.status };
}

export async function settleTable(
  branch: string,
  cashier: string,
  tableId: string | null,
  ids: string[],
  method: CollectionMethod,
  printReceipt = true,
  split?: Split,
  receivedPaise?: number,
) {
  const result = await prisma.$transaction(
    async (tx) => {
      await lockTableTickets(tx, branch, tableId, ids);
      const previous = await tx.order.findFirst({
        where: { business_id: branch, table_id: tableId, billed_tickets: { some: { id: ids[0] } } },
        select: { id: true, order_number: true, payment_method: true, total_amount:true, payments:{select:{amount:true,payment_method:true}}, print_jobs: { where: { document_type: 'CUSTOMER_RECEIPT' }, select: { id: true } }, billed_tickets: { select: { id: true } } },
      });
      const replayLines = previous && previous.payment_method === method
        ? paymentLines(method, previous.total_amount, split, receivedPaise) : [];
      if (
        previous &&
        previous.payment_method === method &&
        replayLines.length === previous.payments.length &&
        replayLines.every(line => previous.payments.some(p => p.payment_method === line.payment_method && p.amount.equals(line.amount))) &&
        previous.billed_tickets.length === ids.length &&
        previous.billed_tickets.every((t) => ids.includes(t.id))
      )
        return { id: previous.id, orderNumber: previous.order_number, printQueued: previous.print_jobs.length > 0, changedTickets: [] };

      const tickets = await reviewedTickets(tx, branch, tableId, ids);
      const sum = (field: 'subtotal' | 'discount' | 'tax_amount' | 'total_amount') =>
        tickets.reduce((amount, ticket) => amount.plus(ticket[field]), new Prisma.Decimal(0));
      const now = new Date();
      const total = sum('total_amount');
      const lines = paymentLines(method, total, split, receivedPaise);
      const bill = await tx.order.create({
        data: {
          business_id: branch,
          table_id: tableId,
          source: tickets[0].source,
          billing_mode: 'POSTPAID',
          order_number: await allocateBillNumber(tx, branch),
          order_type: tickets.some((t) => t.order_type === 'DINE_IN') ? 'DINE_IN' : 'TAKEAWAY',
          order_status: 'COMPLETED',
          payment_status: 'PAID',
          payment_method: method,
          cashier_id: cashier,
          confirmed_at: now,
          completed_at: now,
          subtotal: sum('subtotal'),
          discount: sum('discount'),
          tax_amount: sum('tax_amount'),
          total_amount: total,
          items: {
            create: tickets.flatMap((t) =>
              t.items.map(({ id, order_id, customization_snapshot, ...line }) => ({
                ...line,
                customization_snapshot:
                  (customization_snapshot as Prisma.InputJsonValue) ?? Prisma.DbNull,
              })),
            ),
          },
          payments: {
            create: lines.map(line => ({...line, payment_status:'PAID', recorded_by:cashier, verified_at:now})),
          },
        },
        select: { id: true, order_number: true },
      });
      await tx.order.updateMany({
        where: { business_id: branch, id: { in: ids } },
        data: { settled_bill_id: bill.id },
      });
      // Payment clears the table. Tickets already sent to the kitchen finish on its board.
      await tx.order.updateMany({
        where: {settled_bill_id:bill.id, print_jobs:{none:{document_type:'KOT',is_reprint:false}}},
        data: {order_status:'COMPLETED',completed_at:now},
      });
      await tx.auditLog.create({
        data: {
          business_id: branch,
          user_id: cashier,
          entity_type: 'ORDER',
          entity_id: bill.id,
          action: 'TABLE_BILL_SETTLED',
          new_values: { tableId, ticketIds: ids, paymentMethod: method, amount: total.toFixed(2) },
        },
      });
      if (printReceipt) await createPrintJobs(bill.id, false, tx, branch, 'CUSTOMER_RECEIPT', true);
      const changedTickets = await tx.order.findMany({
        where: { settled_bill_id: bill.id }, select: { id: true, order_status: true }
      });
      return {id:bill.id, orderNumber:bill.order_number, printQueued:printReceipt, changedTickets};
    },
    { timeout: 20000 },
  );
  clearOrdersQueryCache();
  if (result.printQueued) await dispatchPrintJobsForOrder(result.id, branch);
  for (const ticket of result.changedTickets)
    emitOrderUpdate(branch, { ...ticket, payment_status: 'PAID' });
  return {id:result.id, orderNumber:result.orderNumber,printQueued:result.printQueued};
}
