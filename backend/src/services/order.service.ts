import {inStock} from './menuStock';
import { paymentLines } from './tenders';
import { sectionPrice } from './tableCategories';
import { qrKotEnabled } from './qrKot';
import { assertQrPaymentEnabled, qrServicePreferences } from './qrServices';
import { openTicket, mobileNumberKey } from './postpaidTable';
import { recordedOrders } from './recordedOrders';
import { createHash } from 'node:crypto';
import { resolveOrderingQr } from './table.service';
import {
  Prisma,
  type Order,
  OrderSource,
  OrderType,
  OrderStatus,
  PaymentStatus,
  PaymentMethod,
  PrintJobStatus,
  DocumentType
} from '@prisma/client';
import prisma from '../prisma';
import {
  ValidationError,
  NotFoundError,
  ConflictError
} from '../middleware/errorHandler';
import {
  CreateCounterOrderInput,
  CreateQROrderInput,
  ConfirmPaymentInput,
  OrderQueryFilters,
  CartItemInput
} from '../types';
import { generateOrderNumber, calculateTax, roundToTwo } from '../utils/helpers';
import { generateNextToken } from '../utils/token';
import { kotContact, createPrintJobs, dispatchPrintJobsForOrder, printBusinessFields, queueNewCounterDocuments } from './print.service';
import { emitNewOrder, emitOrderUpdate } from '../socket';
import { getLocalStartOfDay } from '../utils/operatingHours';
import logger from '../utils/logger';

// In-memory cache for order listing queries (10-second TTL, invalidated on write)
const ordersQueryCache = new Map<string, { timestamp: number; data: any }>();
// A different Vercel instance may have accepted the latest order.
const ORDERS_CACHE_TTL = process.env.VERCEL ? 0 : 10000;

export function clearOrdersQueryCache() {
  ordersQueryCache.clear();
}

/**
 * Server-side item pricing and validation.
 * Never trusts frontend prices.
 */
async function validateAndCalculateItems(
  businessId: string,
  itemsInput: CartItemInput[],
  source: OrderSource,
  sectionId?: string | null,
  menuCategoryIds?: string[] | null
): Promise<{
  calculatedItems: Array<{
    menu_item_id: string;
    item_name_snapshot: string;
    unit_price_snapshot: Prisma.Decimal;
    quantity: number;
    customization_snapshot: any;
    special_instructions?: string | null;
    line_total: Prisma.Decimal;
  }>;
  subtotal: number;
}> {
  if (!itemsInput || itemsInput.length === 0) {
    throw new ValidationError('Cart cannot be empty. Please select at least one item.');
  }

  if (itemsInput.length > 500) throw new ValidationError('An order can contain up to 500 item lines.');
  const itemIds = [...new Set(itemsInput.map(item => item.menu_item_id))];
  const dbItems = await prisma.menuItem.findMany({
    where: { business_id: businessId, id: { in: itemIds } },
    include: { category: {select:{is_active:true}}, modifier_groups: {include:{options:true}} }
  });
  const itemMap = new Map(dbItems.map(item => [item.id, item]));

  let subtotal = 0;
  const calculatedItems = [];

  for (const inputItem of itemsInput) {
    const dbItem = itemMap.get(inputItem.menu_item_id);
    if (!dbItem) throw new NotFoundError('A menu item is no longer available at this branch. Refresh the menu.');

    if (menuCategoryIds && !menuCategoryIds.includes(dbItem.category_id)) {
      throw new ValidationError('An item is no longer served at this table. Refresh the menu and review your cart.');
    }
    if (!inStock(dbItem) || (source === 'QR' && !dbItem.category.is_active)) {
      throw new ValidationError(`Menu item "${dbItem.name}" is currently unavailable.`);
    }

    if (!inputItem.quantity || inputItem.quantity <= 0) {
      throw new ValidationError(`Quantity for "${dbItem.name}" must be greater than zero.`);
    }

    const basePrice = sectionPrice(dbItem, sectionId);
    let modifiersCost = 0;
    const sanitizedModifiers: any[] = [];

    const selectedOptions = new Set<string>();
    const selectionsPerGroup = new Map<string, number>();
    if (inputItem.modifiers && inputItem.modifiers.length > 0) {
      // Validate modifier selections against database modifier groups
      for (const modSelection of inputItem.modifiers) {
        const group = dbItem.modifier_groups?.find((g: any) => g.id === modSelection.group_id);
        if (!group) throw new ValidationError(`A modifier for "${dbItem.name}" has changed. Review the item again.`);

        const option = group.options?.find((o: any) => o.id === modSelection.option_id);
        if (!option || selectedOptions.has(option.id)) {
          throw new ValidationError(`Invalid option selection for "${group.name}". Review the item again.`);
        }
        selectedOptions.add(option.id);
        selectionsPerGroup.set(group.id, (selectionsPerGroup.get(group.id) ?? 0) + 1);

        if (!option.is_available) {
          throw new ValidationError(
            `Selected modifier "${option.name}" for "${dbItem.name}" is currently unavailable.`
          );
        }

        const addPrice = Number(option.additional_price);
        modifiersCost += addPrice;

        sanitizedModifiers.push({
          group_id: group.id,
          group_name: group.name,
          option_id: option.id,
          option_name: option.name,
          price: addPrice
        });
      }
    }

    for (const group of dbItem.modifier_groups) {
      const count = selectionsPerGroup.get(group.id) ?? 0;
      const minimum = Math.max(group.is_required ? 1 : 0, group.min_selections);
      const maximum = group.selection_type === 'SINGLE' ? 1 : group.max_selections;
      if (count < minimum || (maximum > 0 && count > maximum)) {
        throw new ValidationError(`Review the number of options selected for "${group.name}".`);
      }
    }

    const unitPrice = roundToTwo(basePrice + modifiersCost);
    const lineTotal = roundToTwo(unitPrice * inputItem.quantity);
    subtotal += lineTotal;

    calculatedItems.push({
      menu_item_id: dbItem.id,
      item_name_snapshot: dbItem.name,
      unit_price_snapshot: new Prisma.Decimal(unitPrice),
      quantity: inputItem.quantity,
      customization_snapshot: sanitizedModifiers.length > 0 ? sanitizedModifiers : null,
      special_instructions: inputItem.special_instructions || null,
      line_total: new Prisma.Decimal(lineTotal)
    });
  }

  return {
    calculatedItems,
    subtotal: roundToTwo(subtotal)
  };
}

export function generateFastUniqueOrderNumber(prefix: string = 'ORD'): string {
  const code = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${code}`;
}

function assertOrderTypeEnabled(business: { is_dine_in_enabled: boolean; is_takeaway_enabled: boolean }, orderType: OrderType) {
  // Validate order type allowed
  if (orderType === OrderType.DINE_IN && !business.is_dine_in_enabled) {
    throw new ValidationError('Dine-in ordering is currently disabled for this branch.');
  }
  if (orderType === OrderType.TAKEAWAY && !business.is_takeaway_enabled) {
    throw new ValidationError('Takeaway ordering is currently disabled for this branch.');
  }
}

/**
 * Confirms a prepaid sale or opens a postpaid table ticket and queues its kitchen slip.
 */
export async function createCounterOrder(
  businessId: string,
  cashierId: string,
  input: CreateCounterOrderInput
) {
  const tableId = input.table_id;
  const tableLookup = tableId ? prisma.table.findFirst({where:{id:tableId,business_id:businessId,is_active:true}, include:{section:{select:{name:true}}}}) : Promise.resolve(null);
  const [business, pricing, table] = await Promise.all([
    prisma.business.findUniqueOrThrow({
      where: { id: businessId },
      select: {
        ...printBusinessFields,
        is_dine_in_enabled: true,
        is_takeaway_enabled: true,
        settings: { where: { setting_key: 'printer_config' }, select: { setting_value: true } }
      }
    }),
    tableLookup.then(t => validateAndCalculateItems(businessId, input.items, 'POS', input.billing_mode === 'POSTPAID' ? t?.section_id : null)),
    tableLookup
  ]);
  assertOrderTypeEnabled(business, input.order_type);
  if (tableId && !table) throw new ValidationError('Selected table is invalid or inactive.');
  const { calculatedItems, subtotal } = pricing;
  const discount = Math.max(0, input.discount || 0);
  const { taxAmount, totalAmount } = calculateTax(subtotal, discount, Number(business.tax_rate));


  // Fast Atomic Transaction: Token + Order + Items + Payment
  let replay = false;
  const createdOrder = await prisma.$transaction(async (tx) => {
    if (input.requestId) {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${input.requestId},0))`;
      const existing = await tx.order.findFirst({where:{id:input.requestId, business_id:businessId, cashier_id:cashierId,source:'POS'},include:{items:true,table:true,print_jobs:{select:{document_type:true},where:{is_reprint:false}}}});
      if (existing) { replay = true; return existing; }
    }
    // 1. Concurrency-safe atomic token generation
    const [branch] = await tx.$queryRaw<{ billing_mode: 'PREPAID' | 'POSTPAID' }[]>`SELECT billing_mode FROM businesses WHERE id=${businessId}::uuid FOR SHARE`;
    const postpaid = branch.billing_mode === 'POSTPAID';
    if (branch.billing_mode !== (input.billing_mode ?? 'PREPAID')) {
      throw new ConflictError('Branch ordering mode changed. Refresh the POS before confirming.');
    }
    if (postpaid) {
      if (!tableId) throw new ValidationError('Select a table for this order.');
      const locked = await tx.$queryRaw<{id:string}[]>`SELECT id FROM tables WHERE id=${tableId}::uuid AND business_id=${businessId}::uuid AND is_active AND section_id IS NOT DISTINCT FROM ${table?.section_id ?? null}::uuid FOR UPDATE`;
      if (!locked.length) throw new ValidationError('Selected table is invalid or inactive.');
    }
    const assignedTable = postpaid || input.order_type === OrderType.DINE_IN ? table : null;
    const orderNumber = postpaid ? null : generateFastUniqueOrderNumber('POS');
    const tokenNumber = postpaid ? null : await generateNextToken(businessId, tx);

    const payments = postpaid ? [] : paymentLines(input.payment_method, new Prisma.Decimal(totalAmount), input.split, input.receivedPaise).map(line => ({
      ...line, payment_status: PaymentStatus.PAID, recorded_by: cashierId,
      verified_at: new Date(), transaction_reference: input.split ? null : input.transaction_reference || null
    }));
    // 2. Create the Order & Items
    const order = await tx.order.create({
      data: {
        business_id: businessId,
        billing_mode: branch.billing_mode,
        order_number: orderNumber,
        token_number: tokenNumber,
        id: input.requestId,
        source: OrderSource.POS,
        order_type: input.order_type,
        table_id: assignedTable?.id,
        order_status: OrderStatus.CONFIRMED,
        payment_status: postpaid ? PaymentStatus.PENDING : PaymentStatus.PAID,
        payment_method: postpaid ? null : input.payment_method,
        subtotal: new Prisma.Decimal(subtotal),
        discount: new Prisma.Decimal(discount),
        tax_amount: new Prisma.Decimal(taxAmount),
        total_amount: new Prisma.Decimal(totalAmount),
        special_instructions: input.special_instructions || null,
        cashier_id: cashierId,
        confirmed_at: new Date(),
        items: { createMany: { data: calculatedItems } },
        payments: postpaid ? undefined : {create: payments}
      },
      include: { items: { orderBy: { id: 'asc' } } }
    });

    const printJobs = await queueNewCounterDocuments(tx, {
      ...order, table: assignedTable, business, payments
    }, business.settings[0]?.setting_value);
    // The table lock makes this an absolute snapshot, safe to apply from both HTTP and realtime.
    const [tableSummary] = postpaid && assignedTable ? await tx.$queryRaw<{
      count: number; total: string; awaitingKot: number;
    }[]>`SELECT count(*)::int AS count, coalesce(sum(total_amount),0)::text AS total,
        count(*) FILTER (WHERE source='QR' AND NOT EXISTS (
          SELECT 1 FROM print_jobs j WHERE j.order_id=o.id AND j.document_type='KOT'
        ))::int AS "awaitingKot"
      FROM orders o WHERE business_id=${businessId}::uuid AND table_id=${assignedTable.id}::uuid
        AND billing_mode='POSTPAID' AND settled_bill_id IS NULL AND payment_status='PENDING'
        AND order_status<>'CANCELLED'` : [];
    return { ...order, table: assignedTable, print_jobs: printJobs,
      tableSummary: tableSummary && assignedTable ? {
        ...tableSummary, key: assignedTable.id, tableId: assignedTable.id, name: assignedTable.table_name, section_id: assignedTable.section_id
      } : undefined };
  }, { timeout: 10000, maxWait: 8000 });

  const fullOrder = formatOrder(createdOrder);
  if (replay) return fullOrder;
  clearOrdersQueryCache();

  // Non-blocking background audit log & print jobs
  setImmediate(async () => {
    try {
      await prisma.auditLog.create({
        data: {
          business_id: businessId,
          user_id: cashierId,
          action: 'ORDER_CONFIRMED',
          entity_type: 'ORDER',
          entity_id: createdOrder.id,
          new_values: {
            order_number: createdOrder.order_number,
            token_number: createdOrder.token_number,
            total_amount: totalAmount,
            payment_method: createdOrder.payment_method
          }
        }
      });
      await dispatchPrintJobsForOrder(createdOrder.id, businessId);
    } catch (err) {
      logger.warn({ err, orderId: createdOrder.id }, 'Background post-order tasks warning');
    }
  });

  // Emit real-time event to staff and printer immediately
  emitNewOrder(businessId, fullOrder);

  return fullOrder;
}

/**
 * Creates a customer self-order via QR code.
 * Initial status is PENDING_PAYMENT, NO token is assigned yet.
 */
export async function createQROrder(input: CreateQROrderInput, qr?: Awaited<ReturnType<typeof resolveOrderingQr>>) {
  const { business, table, token, services, menuCategoryIds } = qr ?? await resolveOrderingQr(input.qr_token);
  if (business.billing_mode === 'POSTPAID' && !table) {
    throw new ValidationError('Scan the QR code on your table to place an order.');
  }
  const tableId = table?.id ?? null;
  const tableNameSnapshot = table?.table_name ?? 'Main QR (Direct)';

  // Check SaaS Provider suspension
  if (business.is_saas_active === false) {
    throw new ValidationError('QR Self ordering is temporarily restricted, contact staff to place orders manually.');
  }
  const enabledServices = { is_dine_in_enabled: services.dineIn.enabled, is_takeaway_enabled: services.takeaway.enabled };

  // 2. Validate & calculate items server-side
  const { calculatedItems, subtotal } = await validateAndCalculateItems(business.id, input.items, 'QR', business.billing_mode === 'POSTPAID' ? table?.section_id : null, menuCategoryIds);
  const { taxAmount, totalAmount } = calculateTax(subtotal, 0, Number(business.tax_rate));
  const isPayAtCounter = input.payment_method === PaymentMethod.CASH;
  // Official QR-XXXX Order Reference is ONLY generated for confirmed Pay-at-Counter orders!
  // For online UPI sessions, use a temporary pending identifier until payment succeeds or customer chooses Pay at Counter.
  const postpaid = business.billing_mode === 'POSTPAID';
  const orderNumber = postpaid ? null : isPayAtCounter
    ? generateFastUniqueOrderNumber('QR')
    : generateFastUniqueOrderNumber('ONLINE_PENDING');

  // Bind retries to the original QR and cart, including the customer's contact details.
  let postpaidId: string | undefined;
  if (postpaid && input.requestId) {
    const hex = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    postpaidId = [hex.slice(0,8),hex.slice(8,12),'4'+hex.slice(13,16),'8'+hex.slice(17,20),hex.slice(20,32)].join('-');
  }
  let kotQueued = false;
  let replay = false;
  // Postpaid checkout also writes the automatic KOT before committing and can exceed Prisma’s five-second default.
  const order = await prisma.$transaction(async (tx) => {
    const [branch] = await tx.$queryRaw<{billing_mode:string}[]>`SELECT billing_mode FROM businesses WHERE id=${business.id}::uuid FOR SHARE`;
    if (branch.billing_mode !== (input.billing_mode ?? 'PREPAID')) throw new ConflictError('Ordering mode changed. Refresh the menu.');
    if (postpaid && tableId) {
      const activeTable = await tx.$queryRaw<{id:string}[]>`SELECT id FROM tables
        WHERE id=${tableId}::uuid AND business_id=${business.id}::uuid AND qr_token=${token} AND is_active AND section_id IS NOT DISTINCT FROM ${table?.section_id ?? null}::uuid FOR UPDATE`;
      if (!activeTable.length) throw new ValidationError('This table QR is no longer active. Ask staff for the current code.');
    }
    if (postpaidId) {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${postpaidId},0))`;
      const existing = await tx.order.findUnique({where:{id:postpaidId,business_id:business.id}, include:{items:true,table:true}});
      if (existing) {replay=true;return existing;}
    }
    let orderType = input.order_type;
    let customerName = input.customer_name;
    if (postpaid && tableId) {
      // The table row stays locked through insertion. Settlement takes the same lock.
      const first = await tx.order.findFirst({
        where: { ...openTicket, source: 'QR', business_id: business.id, table_id: tableId },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        select: { customer_phone: true, customer_name: true, order_type: true }
      });
      orderType = first?.order_type ?? orderType;
      if (!input.customer_phone) throw new ValidationError('Enter a mobile number for this table.');
      if (first && mobileNumberKey(first.customer_phone || '') !== mobileNumberKey(input.customer_phone)) {
        throw new ConflictError('Use the mobile number from the first order at this table. If you just sat down, ask staff to check the open bill.');
      }
      customerName = first?.customer_name ?? customerName;
      if (!customerName) throw new ValidationError('Enter your name for the first order at this table.');
    }
    if (!orderType) throw new ConflictError('Choose dine-in or takeaway for the first order at this table.');
    assertOrderTypeEnabled(enabledServices, orderType);
    const created = await tx.order.create({
      data: {
        business_id: business.id,
        id:postpaidId,
        order_number: orderNumber,
        token_number: null, // NO TOKEN for unpaid order!
        source: OrderSource.QR,
        order_type: orderType,
        table_id: tableId,
        qr_token_id: token,
        billing_mode: business.billing_mode,
        customer_name: customerName,
        customer_phone: input.customer_phone,
        confirmed_at: postpaid ? new Date() : null,
        order_status: postpaid ? OrderStatus.CONFIRMED : OrderStatus.PENDING_PAYMENT,
        payment_status: PaymentStatus.PENDING,
        payment_method: input.payment_method || null,
        subtotal: new Prisma.Decimal(subtotal),
        discount: new Prisma.Decimal(0),
        tax_amount: new Prisma.Decimal(taxAmount),
        total_amount: new Prisma.Decimal(totalAmount),
        special_instructions: input.special_instructions || null,
        items: {
          create: calculatedItems
        }
      },
      include: {
        items: true,
        table: true
      }
    });

    if (postpaid && await qrKotEnabled(business.id, 'postpaid', tx)) {
      await createPrintJobs(created.id, false, tx, business.id, 'KOT', true);
      kotQueued = true;
    }

    // Audit Log
    await tx.auditLog.create({
      data: {
        business_id: business.id,
        action: postpaid ? 'TABLE_TICKET_OPENED' : 'QR_ORDER_CREATED',
        entity_type: postpaid ? 'TABLE_TICKET' : 'ORDER',
        entity_id: created.id,
        new_values: {
          order_number: created.order_number,
          table_name: tableNameSnapshot,
          order_type: orderType,
          total_amount: totalAmount
        }
      }
    });

    return created;
  }, postpaid ? { timeout: 20000, maxWait: 15000 } : undefined);

  const formatted = formatOrder(order);
  clearOrdersQueryCache();

  // Emit event to cashier Mobile Orders dashboard in real-time ONLY for Pay-at-Counter orders!
  // For online UPI prepaid orders, we only emit after payment is successfully verified.
  if (!replay && (isPayAtCounter || postpaid)) {
    emitNewOrder(business.id, formatted);
  }

  if (kotQueued) await dispatchPrintJobsForOrder(order.id, business.id);
  return formatted;
}

/**
 * Confirms payment for Pay-at-Counter mobile order.
 * Generates token and prints slips.
 */
export async function confirmPayment(
  orderId: string,
  businessId: string,
  cashierId: string,
  input: ConfirmPaymentInput
) {
  const confirmedOrder = await prisma.$transaction(async (tx) => {
    // Validate the branch and read the amount from the same locked row.
    // A concurrent collector must see the first transaction's final status.
    type CounterPaymentOrder = Pick<Order,
      'billing_mode' | 'order_status' | 'payment_status' | 'token_number' |
      'source' | 'payment_method' | 'order_number' | 'total_amount'
    >;
    const [current] = await tx.$queryRaw<CounterPaymentOrder[]>`
      SELECT billing_mode, order_status, payment_status, token_number,
             source, payment_method, order_number, total_amount
      FROM orders
      WHERE id = ${orderId}::uuid AND business_id = ${businessId}::uuid
      FOR UPDATE`;
    if (!current) throw new NotFoundError(`Order ${orderId} not found.`);
    if (current.order_status === OrderStatus.CANCELLED) {
      throw new ConflictError('Cannot confirm payment on a cancelled order.');
    }
    if (current.payment_status === PaymentStatus.PAID && current.token_number) {
      throw new ConflictError('Order payment has already been confirmed and token issued.');
    }
    if (current.billing_mode === 'POSTPAID') throw new ConflictError('Use Print Bill in Mobile Orders to settle this table.');
    if (current.payment_status === 'PAID' || current.order_status !== 'PENDING_PAYMENT' || current.source !== 'QR') {
      throw new ConflictError('Order is no longer awaiting payment.');
    }
    if (current.payment_method !== 'CASH' || !current.order_number?.startsWith('QR-')) {
      throw new ConflictError('Only Pay at Counter orders can be collected here.');
    }
    if (input.amount !== undefined && current.total_amount.gt(input.amount)) {
      throw new ValidationError('Amount received must cover the order total.');
    }
    const receivedPaise = input.receivedPaise ?? (input.amount === undefined ? undefined : Math.round(input.amount * 100));
    const lines = paymentLines(input.payment_method, current.total_amount, input.split, receivedPaise);
    const tokenNumber = await generateNextToken(businessId, tx);
    await tx.payment.createMany({
      data: lines.map(line => ({
        ...line,
        order_id: orderId,
        payment_status: PaymentStatus.PAID,
        transaction_reference: input.split ? null : input.transaction_reference || null,
        verified_at: new Date(),
        recorded_by: cashierId,
      })),
    });

    // 3. Update Order status, payment status, token, cashier, confirmed_at
    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        order_status: OrderStatus.CONFIRMED,
        payment_status: PaymentStatus.PAID,
        payment_method: input.payment_method,
        token_number: tokenNumber,
        cashier_id: cashierId,
        confirmed_at: new Date()
      },
      include: {
        items: true,
        table: true,
        payments: true
      }
    });

    // 4. Audit Log
    await tx.auditLog.create({
      data: {
        business_id: businessId,
        user_id: cashierId,
        action: 'PAY_AT_COUNTER_CONFIRMED',
        entity_type: 'ORDER',
        entity_id: orderId,
        new_values: {
          token_number: tokenNumber,
          payment_method: input.payment_method,
          amount: Number(current.total_amount)
        }
      }
    });

    const jobs = await createPrintJobs(orderId, false, tx, businessId);
    return {...updated,print_jobs:jobs};
  }, { timeout: 20000, maxWait: 15000 });

  const fullOrder = formatOrder(confirmedOrder);
  clearOrdersQueryCache();
  emitOrderUpdate(businessId, fullOrder);

  // Run thermal print job creation & socket dispatch in background asynchronously
  Promise.resolve().then(async () => {
    try {
      await dispatchPrintJobsForOrder(confirmedOrder.id, businessId);
    } catch (printErr) {
      logger.warn({ printErr, orderId }, 'Background print dispatch error on payment confirmation');
    }
  });

  return fullOrder;
}

/**
 * Issues a token for a prepaid order whose payment is already verified (PAID).
 */
export async function issueToken(
  orderId: string,
  businessId: string,
  cashierId?: string
) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, business_id: businessId }
  });

  if (!order) {
    throw new NotFoundError(`Order ${orderId} not found.`);
  }

  // Business Rule: Validate payment is PAID before issuing token
  if (order.payment_status !== PaymentStatus.PAID) {
    throw new ValidationError(
      `Cannot issue token / print KOT: Order payment status is ${order.payment_status}. Payment must be PAID.`
    );
  }

  const updatedOrder = await prisma.$transaction(async (tx) => {
    // 1. If order already has token (e.g. prepaid UPI order), reuse it; otherwise generate sequential token
    await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    const current = await tx.order.findUniqueOrThrow({where:{id:orderId}});
    if (current.order_status === 'CANCELLED' || current.payment_status !== 'PAID')
      throw new ConflictError('Only paid, active orders can be released for printing.');
    if (current.billing_mode === 'POSTPAID') throw new ConflictError('Use the table in Mobile Orders for postpaid printing.');
    if (current.source !== 'QR') throw new ValidationError('Use Mobile Orders for QR orders only.');
    if (current.token_number && await tx.printJob.findFirst({where:{order_id:orderId,document_type:'KOT',is_reprint:false},select:{id:true}})) return current;
    if (current.cashier_id && current.token_number) return current;
    let tokenNumber = current.token_number;
    if (!tokenNumber) {
      tokenNumber = await generateNextToken(businessId, tx);
    }

    // 2. Update Order
    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        order_status: OrderStatus.CONFIRMED,
        token_number: tokenNumber,
        cashier_id: cashierId || order.cashier_id,
        confirmed_at: order.confirmed_at || new Date()
      },
      include: {
        items: true,
        table: true,
        payments: true,
        print_jobs: true
      }
    });

    // 3. Audit Log
    await tx.auditLog.create({
      data: {
        business_id: businessId,
        user_id: cashierId || null,
        action: 'KOT_REQUESTED',
        entity_type: 'ORDER',
        entity_id: orderId,
        new_values: { token_number: tokenNumber }
      }
    });

    await createPrintJobs(orderId, false, tx, businessId, 'KOT', true);
    return updated;
  }, { timeout: 20000, maxWait: 15000 });

  // Notify the agent after the KOT commits.
  try {
    await dispatchPrintJobsForOrder(updatedOrder.id, businessId);
  } catch (printErr) {
    logger.warn({ printErr, orderId }, 'Background print dispatch error on KOT printing');
  }

  // Refetch to include newly created print_jobs
  const refetched = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: true,
      table: true,
      payments: true,
      print_jobs: true
    }
  });

  const fullOrder = formatOrder(refetched || updatedOrder);
  clearOrdersQueryCache();
  emitOrderUpdate(businessId, fullOrder);

  return fullOrder;
}

/**
 * Switches an unpaid QR order to Pay at Counter.
 * Generates and assigns the official QR-XXXX Order Reference if not already assigned.
 */
export async function switchToCounterPayment(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId, source: OrderSource.QR, billing_mode:'PREPAID' },
    include: { business: { select: { settings: qrServicePreferences } } }
  });

  if (!order) {
    throw new NotFoundError(`Order ${orderId} not found.`);
  }

  if (order.payment_status === PaymentStatus.PAID) {
    throw new ConflictError('Cannot change payment method for an already paid order.');
  }

  assertQrPaymentEnabled(order.business.settings, 'pay_at_counter');
  // Official QR-XXXX Order Reference is generated upon switching to Pay at Counter
  const finalOrderNumber = (!order.order_number || !order.order_number.startsWith('QR-'))
    ? generateFastUniqueOrderNumber('QR')
    : order.order_number;

  const updated = await prisma.order.update({
    where: { id: orderId, source: OrderSource.QR, payment_status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] }, order_status: OrderStatus.PENDING_PAYMENT },
    data: {
      order_number: finalOrderNumber,
      payment_method: PaymentMethod.CASH,
      order_status: OrderStatus.PENDING_PAYMENT,
      updated_at: new Date()
    },
    include: {
      table: true,
      items: true,
      payments: true,
      print_jobs: true
    }
  });

  const fullOrder = formatOrder(updated);
  clearOrdersQueryCache();
  // Notify cashier POS that a Pay-at-Counter order has arrived with official Order Reference
  emitNewOrder(order.business_id, fullOrder);
  return getPublicOrderStatus(orderId);
}

/**
 * Cancels an uncompleted public order if the customer navigates back or abandons the payment.
 */
export async function cancelPublicUnpaidOrder(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId, source: OrderSource.QR, billing_mode:'PREPAID' }
  });

  if (!order) return null;

  // Only cancel if it has not been paid
  if (order.order_status !== OrderStatus.CANCELLED && order.payment_status !== PaymentStatus.PAID) {
    await prisma.order.update({
      where: { id: orderId, source: OrderSource.QR, payment_status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] }, order_status: OrderStatus.PENDING_PAYMENT },
      data: {
        order_status: OrderStatus.CANCELLED,
        cancel_reason: 'Cancelled by customer before payment',
        updated_at: new Date()
      },
      select: { id: true }
    });

    clearOrdersQueryCache();
  }

  return getPublicOrderStatus(orderId);
}

/**
 * Cancels an order with a mandatory reason.
 */
export async function cancelOrder(
  orderId: string,
  businessId: string,
  userId?: string,
  reason?: string
) {
  if (!reason || reason.trim() === '') {
    throw new ValidationError('Cancellation reason is required.');
  }

  const order = await prisma.order.findFirst({
    where: { id: orderId, business_id: businessId }
  });

  if (!order) {
    throw new NotFoundError(`Order ${orderId} not found.`);
  }

  if (order.billing_mode === 'POSTPAID' && !order.order_number) {
    throw new ConflictError('Use the table in Mobile Orders to delete an unprinted ticket.');
  }
  if (order.settled_bill_id || order.order_status === OrderStatus.COMPLETED) {
    throw new ConflictError('Completed or settled orders cannot be cancelled.');
  }

  if (order.order_status === OrderStatus.CANCELLED) {
    throw new ConflictError('Order is already cancelled.');
  }

  const updatedOrder = await prisma.$transaction(async (tx) => {
    const updated = await tx.order.update({
      where: { id: orderId, settled_bill_id:null, order_status:{notIn:['COMPLETED','CANCELLED']} },
      data: {
        order_status: OrderStatus.CANCELLED,
        cancel_reason: reason.trim()
      },
      include: {
        items: true,
        table: true,
        payments: true
      }
    });

    // Invalidate pending print jobs for cancelled order
    await tx.printJob.updateMany({
      where: {
        order_id: orderId,
        status: PrintJobStatus.PENDING
      },
      data: {
        status: PrintJobStatus.FAILED,
        failure_reason: `Order cancelled: ${reason.trim()}`
      }
    });

    const sentKOT = await tx.printJob.findFirst({ where: { order_id: orderId, document_type: 'KOT',
      status: { in: ['PRINTING', 'PRINTED', 'SUBMITTED', 'SIMULATED', 'UNKNOWN'] } } });
    if (sentKOT) await tx.printJob.create({ data: { order_id: orderId, document_type: 'KOT', payload: {
      ...kotContact(updated),
      billingMode: order.billing_mode, orderNumber: order.order_number, tokenNo: order.token_number, tableNo: updated.table?.table_name || '',
      orderType: order.order_type, ticketTitle: 'CANCEL ORDER', items: [], specialInstructions: reason.trim()
    } } });

    // Audit Log
    await tx.auditLog.create({
      data: {
        business_id: businessId,
        user_id: userId || null,
        action: 'ORDER_CANCELLED',
        entity_type: 'ORDER',
        entity_id: orderId,
        old_values: { order_status: order.order_status },
        new_values: { order_status: OrderStatus.CANCELLED, reason }
      }
    });

    return updated;
  });

  const fullOrder = await getOrderById(updatedOrder.id, businessId);
  clearOrdersQueryCache();
  emitOrderUpdate(businessId, fullOrder);

  return fullOrder;
}

/**
 * Automatically cancels any pending payment orders created before the start of the current
 * business day. Ensures the pending payments page refreshes everyday and only shows today's orders.
 */
export async function autoCancelStalePendingPaymentOrders(businessId?: string): Promise<number> {
  try {
    const businesses = businessId
      ? await prisma.business.findMany({ where: { id: businessId } })
      : await prisma.business.findMany({ where: { is_active: true } });

    let totalCancelled = 0;

    for (const biz of businesses) {
      const timezone = biz.timezone || 'Asia/Kolkata';
      const resetTime = biz.token_reset_time || '04:00';
      const startOfToday = getLocalStartOfDay(timezone, resetTime);

      totalCancelled += await cancelPendingOrders(biz.id, 'Auto-cancelled: Expired at end of day',
        Prisma.sql`AND created_at < ${startOfToday}`);

      const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000);
      totalCancelled += await cancelPendingOrders(biz.id, 'Auto-cancelled: Online payment session timed out',
        Prisma.sql`AND created_at < ${tenMinsAgo} AND payment_status = 'PENDING' AND payment_method <> 'CASH'`);
    }

    return totalCancelled;
  } catch (err) {
    logger.error({ err }, 'Error auto-cancelling stale pending payment orders');
    return 0;
  }
}

/**
 * Cancels all remaining pending payment orders for a business (e.g. when restaurant closes for the day).
 */
export async function cancelAllPendingPaymentOrders(businessId: string, reason: string = 'Auto-cancelled: Closed for today'): Promise<number> {
  try {
    return await cancelPendingOrders(businessId, reason);
  } catch (err) {
    logger.error({ err }, 'Error cancelling all pending payment orders');
    return 0;
  }
}

// PostgreSQL rechecks the payment state after any concurrent payment transaction releases its row lock.
async function cancelPendingOrders(businessId: string, reason: string, condition = Prisma.empty) {
  const cancelled = await prisma.$queryRaw<{ id: string; order_number: string | null; source: OrderSource }[]>`
    UPDATE orders SET order_status = 'CANCELLED', payment_status = 'FAILED', cancel_reason = ${reason}, updated_at = NOW()
    WHERE business_id = ${businessId}::uuid AND order_status = 'PENDING_PAYMENT'
      AND payment_status IN ('PENDING', 'FAILED') ${condition}
    RETURNING id, order_number, source`;
  if (cancelled.length) clearOrdersQueryCache();
  for (const order of cancelled) {
    emitOrderUpdate(businessId, { ...order, orderNumber: order.order_number,
      order_status: 'CANCELLED', orderStatus: 'CANCELLED', payment_status: 'FAILED', paymentStatus: 'FAILED' });
  }
  return cancelled.length;
}

const releasedTableTicket = {
  billing_mode: 'POSTPAID', source: 'QR', order_number: null,
  print_jobs: { some: { document_type: 'KOT', is_reprint: false } }
} satisfies Prisma.OrderWhereInput;
const kitchenStatuses: OrderStatus[] = ['CONFIRMED', 'PREPARING', 'READY'];

export async function getKitchenOrders(businessId: string) {
  const orders = await prisma.order.findMany({
    where: { business_id: businessId, order_status: { in: kitchenStatuses }, OR: [{billing_mode:'PREPAID'}, {source:'POS'}, releasedTableTicket] },
    include: { items: true, table: true },
    orderBy: { created_at: 'desc' }
  });
  return orders.map(formatOrder);
}

function kitchenUpdateScope(status: OrderStatus): Prisma.OrderWhereInput {
  return [...kitchenStatuses, OrderStatus.COMPLETED].includes(status)
    ? { OR: [{billing_mode:'PREPAID'}, {source:'POS'}, {...releasedTableTicket, order_status:{in:kitchenStatuses}}] }
    : { billing_mode: 'PREPAID' };
}

/**
 * Kitchen workflow: updates order status (CONFIRMED -> PREPARING -> READY -> COMPLETED).
 */
export async function updateOrderStatus(
  orderId: string,
  businessId: string,
  newStatus: OrderStatus,
  userId?: string
) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, business_id: businessId }
  });

  if (!order) {
    throw new NotFoundError(`Order ${orderId} not found.`);
  }

  if (order.order_status === OrderStatus.CANCELLED) {
    throw new ConflictError('Cannot change status of a cancelled order.');
  }

  const updateData: any = {
    order_status: newStatus
  };

  if (newStatus === OrderStatus.COMPLETED) {
    updateData.completed_at = new Date();
  }

  const updated = await prisma.$transaction(async (tx) => {
    const ord = await tx.order.update({
      where: { ...kitchenUpdateScope(newStatus), id: orderId, business_id: businessId },
      data: updateData,
      include: {
        items: true,
        table: true,
        payments: true
      }
    });

    await tx.auditLog.create({
      data: {
        business_id: businessId,
        user_id: userId || null,
        action: 'ORDER_STATUS_CHANGED',
        entity_type: 'ORDER',
        entity_id: orderId,
        old_values: { status: order.order_status },
        new_values: { status: newStatus }
      }
    });

    return ord;
  });

  const fullOrder = formatOrder(updated.settled_bill_id ? {...updated,payment_status:PaymentStatus.PAID} : updated);
  clearOrdersQueryCache();
  emitOrderUpdate(businessId, fullOrder);

  return fullOrder;
}

/**
 * Bulk updates order statuses (e.g. for clearing kitchen columns).
 */
export async function batchUpdateOrderStatus(
  orderIds: string[],
  businessId: string,
  newStatus: OrderStatus,
  userId?: string
) {
  if (!orderIds || orderIds.length === 0) return { count: 0 };

  const updateData: any = {
    order_status: newStatus,
    updated_at: new Date()
  };

  if (newStatus === OrderStatus.COMPLETED) {
    updateData.completed_at = new Date();
  }

  const result = await prisma.order.updateMany({
    where: {
      id: { in: orderIds },
      ...kitchenUpdateScope(newStatus),
      business_id: businessId
    },
    data: updateData
  });

  clearOrdersQueryCache();
  emitOrderUpdate(businessId, { action: 'BATCH_STATUS_UPDATED', newStatus, orderIds });

  return result;
}

/**
 * Reprints order receipts/KOT slips while retaining original token number.
 */
export async function reprintOrder(
  orderId: string,
  businessId: string,
  documentType?: 'CUSTOMER_RECEIPT' | 'KOT' | 'ALL',
  userId?: string
) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, business_id: businessId }
  });

  if (!order) {
    throw new NotFoundError(`Order ${orderId} not found.`);
  }

  if (!order.token_number && order.billing_mode !== 'POSTPAID') {
    throw new ValidationError('Cannot reprint an order that has not been confirmed or issued a token.');
  }

  const newJobs = await prisma.$transaction(async (tx) => {
    const created = await createPrintJobs(orderId, true, tx, businessId, documentType);

    await tx.auditLog.create({
      data: {
        business_id: businessId,
        user_id: userId || null,
        action: 'ORDER_REPRINT_REQUESTED',
        entity_type: 'ORDER',
        entity_id: orderId,
        new_values: { documentType: documentType || 'ALL', token_number: order.token_number }
      }
    });

    return created;
  });

  const fullOrder = await getOrderById(orderId, businessId);
  emitOrderUpdate(businessId, fullOrder);
  await dispatchPrintJobsForOrder(orderId, businessId);

  return { message: 'Reprint job created successfully', printJobs: newJobs };
}

export async function clearConfirmedMobileOrders(businessId: string) {
  const { count } = await prisma.order.updateMany({
    where: {
      business_id: businessId, business: { billing_mode: 'PREPAID' },
      billing_mode: 'PREPAID', source: 'QR', mobile_confirmed_cleared: false,
      token_number: { not: null }, order_status: { not: 'CANCELLED' },
      OR: [
        { cashier_id: { not: null }, payment_status: 'PAID' },
        { print_jobs: { some: { document_type: 'KOT' } } }
      ]
    },
    data: { mobile_confirmed_cleared: true }
  });
  clearOrdersQueryCache();
  emitOrderUpdate(businessId, { action: 'MOBILE_CONFIRMED_CLEARED' });
  return count;
}

/**
 * Retrieves orders with multiple filters, search, and pagination.
 */
export async function getOrders(businessId: string, filters: OrderQueryFilters) {
  const cacheKey = `${businessId}:${JSON.stringify(filters)}`;
  const cached = ordersQueryCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < ORDERS_CACHE_TTL) {
    return cached.data;
  }

  const page = Math.max(1, Number(filters.page || 1));
  const limit = Math.max(1, Math.min(100, Number(filters.limit || 20)));
  const skip = (page - 1) * limit;

  const rawOrderType = (filters.order_type || (filters as any).orderType);
  const rawStatus = (filters.order_status || (filters as any).orderStatus);
  const rawPaymentStatus = (filters.payment_status || (filters as any).paymentStatus);
  const rawSource = (filters.source || (filters as any).source);

  let orderTypeFilter: OrderType | undefined = undefined;
  if (rawOrderType) {
    const upper = rawOrderType.toString().toUpperCase();
    if (upper === 'DINE_IN' || upper.includes('DINE')) orderTypeFilter = OrderType.DINE_IN;
    else if (upper === 'TAKEAWAY' || upper.includes('TAKE')) orderTypeFilter = OrderType.TAKEAWAY;
  }

  let sourceFilter: OrderSource | undefined = undefined;
  if (rawSource) {
    const upper = rawSource.toString().toUpperCase();
    if (upper === 'POS') sourceFilter = OrderSource.POS;
    else if (upper === 'QR') sourceFilter = OrderSource.QR;
  }

  let statusFilter: OrderStatus | undefined = undefined;
  if (rawStatus) {
    const upper = rawStatus.toString().toUpperCase();
    if (Object.values(OrderStatus).includes(upper as any)) statusFilter = upper as OrderStatus;
  }

  let paymentStatusFilter: PaymentStatus | undefined = undefined;
  if (rawPaymentStatus) {
    const upper = rawPaymentStatus.toString().toUpperCase();
    if (Object.values(PaymentStatus).includes(upper as any)) paymentStatusFilter = upper as PaymentStatus;
  }

  const where: Prisma.OrderWhereInput = {
    ...recordedOrders,
    billing_mode: filters.billing_mode,
    ...(filters.mobileList === true && { mobile_confirmed_cleared: false }),
    business_id: businessId,
    ...(sourceFilter ? { source: sourceFilter } : {}),
    ...(orderTypeFilter ? { order_type: orderTypeFilter } : {}),
    ...(statusFilter ? { order_status: statusFilter } : {}),
    ...(paymentStatusFilter ? { payment_status: paymentStatusFilter } : {})
  };

  // Tab filter support for mobile orders
  const tabFilter = (filters.filter || (filters as any).tab || '').toString().toLowerCase();
  if (tabFilter === 'pending_payment' || tabFilter === 'pending') {
    where.payment_status = PaymentStatus.PENDING;
    where.order_status = { not: OrderStatus.CANCELLED };
    // CRITICAL: Pending payments strictly shows confirmed Pay at Counter orders with official QR Order Reference!
    // Uncompleted or failed online UPI payment attempts must NEVER appear here.

    // Pending payments only show current operating day's orders
    const business = await prisma.business.findUnique({
      where: { id: businessId },
      select: { timezone: true, token_reset_time: true }
    });
    const startOfToday = getLocalStartOfDay(business?.timezone || 'Asia/Kolkata', business?.token_reset_time || '04:00');
    where.payment_method = 'CASH';
    where.order_number = { startsWith:'QR-' };
    where.AND = [{ created_at: { gte: startOfToday } }];
  } else if (tabFilter === 'ready_for_token' || tabFilter === 'ready') {
    where.payment_status = PaymentStatus.PAID;
    where.order_status = { not: OrderStatus.CANCELLED };
    where.cashier_id = null;
    where.print_jobs = { none: { document_type: DocumentType.KOT } };
  } else if (tabFilter === 'confirmed') {
    where.token_number = { not: null };
    where.order_status = { not: OrderStatus.CANCELLED };
    where.AND = [{ OR: [{ cashier_id: { not: null } }, { print_jobs: { some: { document_type: DocumentType.KOT } } }] }];
  }

  if (filters.startDate || filters.endDate) {
    where.created_at = {};
    if (filters.startDate) {
      where.created_at.gte = new Date(filters.startDate);
    }
    if (filters.endDate) {
      const end = new Date(filters.endDate);
      end.setHours(23, 59, 59, 999);
      where.created_at.lte = end;
    }
  }

  if (filters.search) {
    const s = filters.search.trim();
    const searchConditions: Prisma.OrderWhereInput[] = [
      { customer_name: {contains:s,mode:'insensitive'} },
      { customer_phone: {contains:s} },
      { order_number: { contains: s, mode: 'insensitive' } },
      { token_number: { contains: s, mode: 'insensitive' } },
      { table: { table_name: { contains: s, mode: 'insensitive' } } }
    ];
    where.AND = [...(Array.isArray(where.AND) ? where.AND : []), {OR:searchConditions}];
  }

  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      skip,
      take: limit,
      orderBy: { created_at: 'desc' },
      include: {
        _count: { select: { billed_tickets: true } },
        table: true,
        cashier: {
          select: { id: true, name: true, email: true }
        },
        items: true,
        ...(!filters.mobileList && {payments: {where:{payment_status:PaymentStatus.PAID}, select:{payment_method:true,amount:true}}}),
        print_jobs: true
      }
    })
  ]);

  const result = {
    orders: orders.map(formatOrder),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    }
  };

  // Bound retained results even when every request uses a different search filter.
  if (ordersQueryCache.size >= 100) {
    const oldest = ordersQueryCache.keys().next().value;
    if (oldest !== undefined) ordersQueryCache.delete(oldest);
  }
  if (ORDERS_CACHE_TTL) ordersQueryCache.set(cacheKey, { timestamp: Date.now(), data: result });
  return result;
}

/**
 * Normalizes an Order object ensuring both camelCase and snake_case properties
 * are present, decimal numbers are properly converted to JavaScript numbers,
 * and item snapshot names/totals are accessible.
 */
export function formatOrder(order: any): any {
  if (!order) return order;

  const items = Array.isArray(order.items)
    ? order.items.map((item: any) => {
        const unitPrice = Number(item.unit_price_snapshot ?? item.unitPrice ?? 0);
        const lineTotal = Number(item.line_total ?? item.totalPrice ?? (unitPrice * (item.quantity || 1)));
        const name = item.item_name_snapshot || item.name || '';
        const modifiers = item.customizations ?? item.customization_snapshot;
        // Keep the original receipt snapshot and expose the names used by staff screens.
        const customizations = Array.isArray(modifiers) ? modifiers.map(option => ({
          ...option,
          modifierGroupId: option.modifierGroupId ?? option.group_id,
          modifierGroupName: option.modifierGroupName ?? option.group_name,
          optionId: option.optionId ?? option.option_id,
          optionName: option.optionName ?? option.option_name ?? option.name,
        })) : [];
        return {
          ...item,
          name,
          itemName: name,
          item_name_snapshot: item.item_name_snapshot || name,
          unitPrice,
          unit_price_snapshot: unitPrice,
          quantity: Number(item.quantity) || 1,
          totalPrice: lineTotal,
          line_total: lineTotal,
          customizations,
          customization_snapshot: item.customization_snapshot || item.customizations || null,
          specialInstructions: item.special_instructions || item.specialInstructions || undefined
        };
      })
    : [];

  const subtotal = Number(order.subtotal ?? 0);
  const tax = Number(order.tax_amount ?? order.tax ?? 0);
  const discount = Number(order.discount ?? 0);
  const totalAmount = Number(order.total_amount ?? order.grandTotal ?? 0);

  const table = order.table
    ? {
        ...order.table,
        tableName: order.table.table_name || order.table.tableName || '',
        table_name: order.table.table_name || order.table.tableName || '',
        tableNumber: order.table.table_number || order.table.tableNumber || '',
        qrToken: order.table.qr_token || order.table.qrToken || ''
      }
    : null;

  const qrToken = order.qr_token_id || order.table?.qr_token || null;
  const printJobs = order.print_jobs || order.printJobs || [];
  const originalDocuments = order.source === OrderSource.QR && order.payment_method === PaymentMethod.PHONEPE
    ? [DocumentType.KOT]
    : [DocumentType.CUSTOMER_RECEIPT, DocumentType.KOT];
  const hasKotPrinted = Boolean(
    (order.cashier_id && order.token_number && order.payment_status === 'PAID') || order.kot_printed ||
    (Array.isArray(printJobs) && printJobs.some((pj: any) => pj.document_type === 'KOT' || pj.documentType === 'KOT'))
  );

  return {
    ...order,
    orderNumber: order.order_number || order.orderNumber,
    order_number: order.order_number || order.orderNumber,
    tokenNumber: order.token_number !== undefined ? order.token_number : order.tokenNumber,
    token_number: order.token_number !== undefined ? order.token_number : order.tokenNumber,
    orderType: order.order_type || order.orderType,
    order_type: order.order_type || order.orderType,
    qrToken,
    qr_token_id: qrToken,
    orderStatus: order.order_status || order.orderStatus,
    order_status: order.order_status || order.orderStatus,
    paymentStatus: order.payment_status || order.paymentStatus,
    payment_status: order.payment_status || order.paymentStatus,
    paymentMethod: order.payment_method || order.paymentMethod,
    payment_method: order.payment_method || order.paymentMethod,
    ...(order.payment_method === 'MULTI_PAY' && Array.isArray(order.payments) ? {
      tenders:order.payments.filter((p: {payment_status?:string}) => !p.payment_status || p.payment_status === 'PAID')
        .map((p: {payment_method:string; amount:Prisma.Decimal}) => ({method:p.payment_method, amount:Number(p.amount)}))
    } : {}),
    subtotal,
    tax,
    tax_amount: tax,
    discount,
    grandTotal: totalAmount,
    totalAmount,
    total_amount: totalAmount,
    specialInstructions: order.special_instructions || order.specialInstructions || null,
    special_instructions: order.special_instructions || order.specialInstructions || null,
    createdAt: order.created_at || order.createdAt,
    created_at: order.created_at || order.createdAt,
    confirmedAt: order.confirmed_at || order.confirmedAt || null,
    confirmed_at: order.confirmed_at || order.confirmedAt || null,
    completedAt: order.completed_at || order.completedAt || null,
    completed_at: order.completed_at || order.completedAt || null,
    table,
    items,
    printJobs,
    print_jobs: printJobs,
    isTableBill: Boolean(order._count?.billed_tickets),
    manualPrintDocuments: !order._count?.billed_tickets && Array.isArray(order.print_jobs) && (order.token_number || (order.source === 'POS' && order.billing_mode === 'POSTPAID')) && order.payment_status === 'PAID'
      ? originalDocuments.filter(type =>
          !printJobs.some((job: {document_type: DocumentType}) => job.document_type === type))
      : undefined,
    hasKotPrinted
  };
}

/**
 * Retrieves a single order by ID with all related entities.
 */
export async function getOrderById(orderId: string, businessId?: string, historyOnly = false) {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      ...(businessId ? { business_id: businessId } : {}),
      ...(historyOnly ? recordedOrders : {})
    },
    include: {
      business: true,
      _count: { select: { billed_tickets: true } },
      table: true,
      cashier: {
        select: { id: true, name: true, email: true }
      },
      items: {
        include: {
          menu_item: {
            select: { id: true, image_url: true }
          }
        }
      },
      payments: {
        include: {
          recorder: {
            select: { id: true, name: true }
          }
        }
      },
      print_jobs: {
        orderBy: { created_at: 'desc' }
      }
    }
  });

  if (!order) {
    throw new NotFoundError(`Order ${orderId} not found.`);
  }

  return formatOrder(order);
}

/**
 * Public status lookup for customer order tracking. Exposes only safe fields.
 */
export async function getPublicOrderStatus(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId, source: OrderSource.QR },
    select: {
      id: true,
      settled_bill: {select:{payment_method:true}},
      billing_mode: true,
      order_number: true,
      token_number: true,
      source: true,
      order_type: true,
      qr_token_id: true,
      business_id: true,
      order_status: true,
      payment_status: true,
      payment_method: true,
      subtotal: true,
      tax_amount: true,
      total_amount: true,
      special_instructions: true,
      created_at: true,
      confirmed_at: true,
      completed_at: true,
      table: {
        select: {
          id: true,
          table_name: true,
          qr_token: true
        }
      },
      items: {
        select: {
          id: true,
          item_name_snapshot: true,
          unit_price_snapshot: true,
          quantity: true,
          customization_snapshot: true,
          line_total: true
        }
      }
    }
  });

  if (!order) {
    throw new NotFoundError(`Order ${orderId} not found.`);
  }

  const { settled_bill, ...ticket } = order;
  return formatOrder(settled_bill ? {...ticket,payment_status:'PAID',payment_method:settled_bill.payment_method} : ticket);
}
