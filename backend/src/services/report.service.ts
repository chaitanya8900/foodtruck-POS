import { recordedOrders } from './recordedOrders';
import { PaymentStatus, OrderStatus, Prisma } from '@prisma/client';
import prisma from '../prisma';
import { DateRangeFilter } from '../types';

// Prisma stores these payment timestamps as UTC timestamp-without-time-zone values.
function paymentInCurrentPeriod(period: 'day' | 'month') {
  return Prisma.sql`COALESCE(p.verified_at, p.created_at) BETWEEN
        ((date_trunc(${period}::text, now() AT TIME ZONE b.timezone) AT TIME ZONE b.timezone) AT TIME ZONE 'UTC')
        AND (now() AT TIME ZONE 'UTC')`;
}

export async function getCollections(businessId: string, period: 'day' | 'month') {
  const [totals] = await prisma.$queryRaw<{ cash: Prisma.Decimal; card: Prisma.Decimal; upi: Prisma.Decimal }[]>`
    SELECT COALESCE(SUM(p.amount) FILTER (WHERE p.payment_method = 'CASH'), 0) AS cash,
           COALESCE(SUM(p.amount) FILTER (WHERE p.payment_method = 'CARD'), 0) AS card,
           COALESCE(SUM(p.amount) FILTER (WHERE p.payment_method IN ('UPI', 'PHONEPE')), 0) AS upi
    FROM businesses b
    JOIN orders o ON o.business_id = b.id
    JOIN payments p ON p.order_id = o.id
    WHERE b.id = ${businessId}::uuid
      AND p.payment_status = 'PAID' AND o.payment_status = 'PAID' AND o.order_status <> 'CANCELLED'
      AND o.settled_bill_id IS NULL AND (o.billing_mode <> 'POSTPAID' OR o.order_number IS NOT NULL)
      AND ${paymentInCurrentPeriod(period)}
  `;
  return { cardTotal:Number(totals.card), cashTotal: Number(totals.cash), upiTotal: Number(totals.upi) };
}

export function getMonthlyTopItems(businessId: string) {
  return prisma.$queryRaw`
    SELECT i.menu_item_id AS "menuItemId", COALESCE(m.name, MIN(i.item_name_snapshot)) AS name,
           COALESCE(c.name, 'General') AS "categoryName", SUM(i.quantity)::float8 AS "quantitySold",
           SUM(i.line_total)::float8 AS revenue
    FROM businesses b
    JOIN orders o ON o.business_id = b.id
    JOIN order_items i ON i.order_id = o.id
    LEFT JOIN menu_items m ON m.id = i.menu_item_id
    LEFT JOIN menu_categories c ON c.id = m.category_id
    WHERE b.id = ${businessId}::uuid
      AND o.payment_status = 'PAID' AND o.order_status <> 'CANCELLED'
      AND o.settled_bill_id IS NULL AND (o.billing_mode <> 'POSTPAID' OR o.order_number IS NOT NULL)
      AND EXISTS (
        SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.payment_status = 'PAID'
          AND ${paymentInCurrentPeriod('month')}
      )
    GROUP BY i.menu_item_id, m.name, c.name, CASE WHEN i.menu_item_id IS NULL THEN i.item_name_snapshot END
    ORDER BY "quantitySold" DESC, name, i.menu_item_id
    LIMIT 5
  `;
}

function buildDateFilter(range: DateRangeFilter): Prisma.DateTimeFilter | undefined {
  if (!range.startDate && !range.endDate) {
    return undefined;
  }

  const filter: Prisma.DateTimeFilter = {};
  if (range.startDate) {
    filter.gte = new Date(range.startDate);
  }
  if (range.endDate) {
    const end = new Date(range.endDate);
    end.setHours(23, 59, 59, 999);
    filter.lte = end;
  }
  return filter;
}

const paidLines = {
  where: {payment_status:'PAID'}, select: {payment_method:true, amount:true}
} satisfies Prisma.PaymentFindManyArgs;

type ReportOrder = {payment_method:string|null; total_amount:Prisma.Decimal; payments:{payment_method:string;amount:Prisma.Decimal}[]};
function collections(orders: ReportOrder[]) {
  const totals = {
    CASH:{amount:0,count:0}, CARD:{amount:0,count:0}, UPI:{amount:0,count:0}, PHONEPE:{amount:0,count:0}
  };
  for (const order of orders) {
    const lines = order.payments.length ? order.payments : [{payment_method:order.payment_method, amount:order.total_amount}];
    for (const line of lines) {
      const method = line.payment_method;
      if (method === 'CASH' || method === 'CARD' || method === 'UPI' || method === 'PHONEPE') {
        totals[method].amount += line.amount.times(100).toNumber();
        totals[method].count++;
      }
    }
  }
  for (const entry of Object.values(totals)) entry.amount /= 100;
  return totals;
}

function buildBusinessFilter(businessId: string | string[]): Prisma.OrderWhereInput {
  if (Array.isArray(businessId)) {
    return { business_id: { in: businessId } };
  }
  if (businessId === 'all') return {};
  return { business_id: { in: businessId ? [businessId] : [] } };
}

/**
 * Daily sales report: total orders, total revenue, cash vs UPI breakdown.
 */
export async function getDailySales(businessId: string | string[], filter: DateRangeFilter) {
  const dateFilter = buildDateFilter(filter);

  const where: Prisma.OrderWhereInput = {
    ...recordedOrders,
    ...buildBusinessFilter(businessId),
    ...(dateFilter ? { created_at: dateFilter } : {})
  };

  const allOrders = await prisma.order.findMany({
    where,
    orderBy: { created_at: 'asc' },
    select: {
      order_status: true,
      payment_status: true,
      payment_method: true,
      payments: paidLines,
      total_amount: true,
      tax_amount: true,
      discount: true,
      source: true,
      order_type: true,
      created_at: true
    }
  });

  const paidOrders = allOrders.filter(
    (o) => o.payment_status === PaymentStatus.PAID && o.order_status !== OrderStatus.CANCELLED
  );

  const totalRevenue = paidOrders.reduce((sum, o) => sum + Number(o.total_amount), 0);
  const totalTax = paidOrders.reduce((sum, o) => sum + Number(o.tax_amount), 0);
  const totalDiscount = paidOrders.reduce((sum, o) => sum + Number(o.discount), 0);

  const amounts = collections(paidOrders);
  const cancelledOrders = allOrders.filter((o) => o.order_status === OrderStatus.CANCELLED);
  const pendingOrders = allOrders.filter(
    (o) => o.order_status === OrderStatus.PENDING_PAYMENT || o.payment_status === PaymentStatus.PENDING
  );

  // Group by day if spanning multiple days
  const dailyBreakdown: Record<string, any> = {};

  // If a continuous date range is specified (up to 62 days), initialize each day with zero metrics
  if (filter.startDate && filter.endDate) {
    const start = new Date(filter.startDate);
    const end = new Date(filter.endDate);
    const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays >= 0 && diffDays <= 62) {
      for (let i = 0; i <= diffDays; i++) {
        const cur = new Date(start);
        cur.setDate(start.getDate() + i);
        const dayStr = cur.toISOString().split('T')[0];
        dailyBreakdown[dayStr] = {
          date: dayStr,
          orders: 0,
          totalOrders: 0,
          confirmedOrders: 0,
          cancelledOrders: 0,
          grossSales: 0,
          revenue: 0,
          netSales: 0,
          totalTax: 0,
          totalDiscount: 0,
          cashCollections: 0,
          upiCollections: 0, cardCollections: 0,
          counterOrdersCount: 0,
          qrOrdersCount: 0,
          dineInOrdersCount: 0,
          takeawayOrdersCount: 0
        };
      }
    }
  }

  for (const o of allOrders) {
    const day = o.created_at.toISOString().split('T')[0];
    if (!dailyBreakdown[day]) {
      dailyBreakdown[day] = {
        date: day,
        orders: 0,
        totalOrders: 0,
        confirmedOrders: 0,
        cancelledOrders: 0,
        grossSales: 0,
        revenue: 0,
        netSales: 0,
        totalTax: 0,
        totalDiscount: 0,
        cashCollections: 0,
        upiCollections: 0, cardCollections: 0,
        counterOrdersCount: 0,
        qrOrdersCount: 0,
        dineInOrdersCount: 0,
        takeawayOrdersCount: 0
      };
    }

    const d = dailyBreakdown[day];

    if (o.payment_status === PaymentStatus.PAID && o.order_status !== OrderStatus.CANCELLED) {
      d.totalOrders += 1;
      d.orders += 1;
      d.confirmedOrders += 1;
      const amt = Number(o.total_amount);
      const tax = Number(o.tax_amount);
      const disc = Number(o.discount);
      d.grossSales += amt;
      d.revenue += amt;
      d.netSales += amt - tax;
      d.totalTax += tax;
      d.totalDiscount += disc;

      const parts = collections([o]);
      d.cashCollections += parts.CASH.amount;
      d.cardCollections += parts.CARD.amount;
      d.upiCollections += parts.UPI.amount + parts.PHONEPE.amount;

      if (o.source === 'POS') d.counterOrdersCount += 1;
      else d.qrOrdersCount += 1;

      if (o.order_type === 'DINE_IN') d.dineInOrdersCount += 1;
      else d.takeawayOrdersCount += 1;
    } else if (o.order_status === OrderStatus.CANCELLED) {
      d.cancelledOrders += 1;
    }
  }

  return {
    totalOrders: paidOrders.length,
    allOrdersCount: allOrders.length,
    cancelledOrdersCount: cancelledOrders.length,
    pendingOrdersCount: pendingOrders.length,
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    totalTax: Math.round(totalTax * 100) / 100,
    totalDiscount: Math.round(totalDiscount * 100) / 100,
    averageOrderValue:
      paidOrders.length > 0 ? Math.round((totalRevenue / paidOrders.length) * 100) / 100 : 0,
    paymentBreakdown: {
      cash: amounts.CASH, upi: amounts.UPI, phonepe: amounts.PHONEPE, card: amounts.CARD
    },
    dailyTimeline: Object.values(dailyBreakdown).sort((a: any, b: any) =>
      a.date.localeCompare(b.date)
    )
  };
}

/**
 * Payment summary grouped by payment method and status.
 */
export async function getPaymentSummary(businessId: string | string[], filter: DateRangeFilter) {
  const dateFilter = buildDateFilter(filter);

  const payments = await prisma.payment.groupBy({
    by: ['payment_method', 'payment_status'],
    _count: true,
    _sum: { amount: true },
    where: {
      payment_status: PaymentStatus.PAID,
      order: {
        ...buildBusinessFilter(businessId),
        payment_status: PaymentStatus.PAID,
        order_status: { not: OrderStatus.CANCELLED },
        ...(dateFilter ? { created_at: dateFilter } : {})
      }
    }
  });

  const byMethod: Record<string, { count: number; totalAmount: number }> = {
    CASH: { count: 0, totalAmount: 0 },
    CARD: { count: 0, totalAmount: 0 },
    UPI: { count: 0, totalAmount: 0 },
    PHONEPE: { count: 0, totalAmount: 0 }
  };

  const byStatus: Record<string, { count: number; totalAmount: number }> = {
    PAID: { count: 0, totalAmount: 0 },
    PENDING: { count: 0, totalAmount: 0 },
    FAILED: { count: 0, totalAmount: 0 },
    REFUNDED: { count: 0, totalAmount: 0 }
  };

  let totalCollected = 0;

  for (const p of payments) {
    const amt = Number(p._sum.amount);
    if (byMethod[p.payment_method]) {
      byMethod[p.payment_method].count += p._count;
      if (p.payment_status === PaymentStatus.PAID) {
        byMethod[p.payment_method].totalAmount += amt;
      }
    }

    if (byStatus[p.payment_status]) {
      byStatus[p.payment_status].count += p._count;
      byStatus[p.payment_status].totalAmount += amt;
    }

    if (p.payment_status === PaymentStatus.PAID) {
      totalCollected += amt;
    }
  }

  // Round amounts
  for (const k in byMethod) {
    byMethod[k].totalAmount = Math.round(byMethod[k].totalAmount * 100) / 100;
  }
  for (const k in byStatus) {
    byStatus[k].totalAmount = Math.round(byStatus[k].totalAmount * 100) / 100;
  }

  return {
    totalTransactions: byStatus.PAID.count,
    totalCollected: Math.round(totalCollected * 100) / 100,
    byMethod,
    byStatus
  };
}

/**
 * Order summary broken down by source (POS vs QR) and type (DINE_IN vs TAKEAWAY).
 */
export async function getOrderSummary(businessId: string | string[], filter: DateRangeFilter) {
  const dateFilter = buildDateFilter(filter);

  const orders = await prisma.order.findMany({
    where: {
      payment_status: PaymentStatus.PAID,
      order_status: { not: OrderStatus.CANCELLED },
      ...buildBusinessFilter(businessId),
      ...(dateFilter ? { created_at: dateFilter } : {})
    },
    select: {
      source: true,
      order_type: true,
      order_status: true,
      total_amount: true,
      payment_status: true
    }
  });

  const bySource: Record<string, { count: number; revenue: number }> = {
    POS: { count: 0, revenue: 0 },
    QR: { count: 0, revenue: 0 }
  };

  const byType: Record<string, { count: number; revenue: number }> = {
    DINE_IN: { count: 0, revenue: 0 },
    TAKEAWAY: { count: 0, revenue: 0 }
  };

  const byStatus: Record<string, number> = {};

  for (const o of orders) {
    const amt = Number(o.total_amount);

    if (bySource[o.source]) {
      bySource[o.source].count += 1;
      bySource[o.source].revenue += amt;
    }

    if (byType[o.order_type]) {
      byType[o.order_type].count += 1;
      byType[o.order_type].revenue += amt;
    }

    byStatus[o.order_status] = (byStatus[o.order_status] || 0) + 1;
  }

  for (const k in bySource) {
    bySource[k].revenue = Math.round(bySource[k].revenue * 100) / 100;
  }
  for (const k in byType) {
    byType[k].revenue = Math.round(byType[k].revenue * 100) / 100;
  }

  return {
    totalOrders: orders.length,
    bySource,
    byType,
    byStatus
  };
}

/**
 * Top selling items sorted by quantity and revenue.
 */
export async function getTopItems(
  businessId: string | string[],
  filter: DateRangeFilter,
  limit: number = 10
) {
  const dateFilter = buildDateFilter(filter);

  const orderItems = await prisma.orderItem.findMany({
    where: {
      order: {
        ...buildBusinessFilter(businessId),
        payment_status: PaymentStatus.PAID,
        order_status: { not: OrderStatus.CANCELLED },
        ...(dateFilter ? { created_at: dateFilter } : {})
      }
    },
    select: {
      menu_item_id: true,
      item_name_snapshot: true,
      quantity: true,
      line_total: true,
      menu_item: {
        select: {
          category: {
            select: {
              name: true
            }
          }
        }
      }
    }
  });

  const itemAggregates: Record<
    string,
    { id: string | null; name: string; categoryName: string; quantity: number; revenue: number }
  > = {};

  for (const oi of orderItems) {
    const key = oi.menu_item_id || oi.item_name_snapshot;
    const catName = oi.menu_item?.category?.name || 'General';
    if (!itemAggregates[key]) {
      itemAggregates[key] = {
        id: oi.menu_item_id,
        name: oi.item_name_snapshot,
        categoryName: catName,
        quantity: 0,
        revenue: 0
      };
    } else if (itemAggregates[key].categoryName === 'General' && catName !== 'General') {
      itemAggregates[key].categoryName = catName;
    }
    itemAggregates[key].quantity += oi.quantity;
    itemAggregates[key].revenue += Number(oi.line_total);
  }

  const sorted = Object.values(itemAggregates)
    .map((item) => ({
      ...item,
      menuItemId: item.id,
      categoryName: item.categoryName,
      quantitySold: item.quantity,
      totalSales: Math.round(item.revenue * 100) / 100,
      revenue: Math.round(item.revenue * 100) / 100
    }))
    .sort((a, b) => b.quantitySold - a.quantitySold)
    .slice(0, limit);

  return sorted;
}

/**
 * Hourly sales and order distribution across 24 hours.
 */
export async function getHourlySales(businessId: string | string[], filter: DateRangeFilter) {
  const dateFilter = buildDateFilter(filter);

  let tz = 'Asia/Kolkata';
  const singleBizId = typeof businessId === 'string' ? businessId : businessId[0];
  if (singleBizId && singleBizId !== 'all') {
    const business = await prisma.business.findUnique({
      where: { id: singleBizId },
      select: { timezone: true }
    });
    if (business?.timezone) tz = business.timezone;
  }

  const orders = await prisma.order.findMany({
    where: {
      ...buildBusinessFilter(businessId),
      payment_status: PaymentStatus.PAID,
      order_status: { not: OrderStatus.CANCELLED },
      ...(dateFilter ? { created_at: dateFilter } : {})
    },
    select: {
      created_at: true,
      total_amount: true
    }
  });

  const hourlyMap: Record<number, { hour: number; hourLabel: string; orderCount: number; revenue: number }> = {};
  for (let i = 0; i < 24; i++) {
    const label = i === 0 ? '12 AM' : i < 12 ? `${i} AM` : i === 12 ? '12 PM' : `${i - 12} PM`;
    hourlyMap[i] = { hour: i, hourLabel: label, orderCount: 0, revenue: 0 };
  }

  for (const o of orders) {
    try {
      const hourFormatter = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hour: 'numeric',
        hour12: false
      });
      const hourPart = hourFormatter.format(o.created_at);
      const h = parseInt(hourPart, 10) % 24;
      if (!isNaN(h) && hourlyMap[h]) {
        hourlyMap[h].orderCount++;
        hourlyMap[h].revenue += Number(o.total_amount);
      }
    } catch {
      const istDate = new Date(o.created_at.getTime() + 5.5 * 60 * 60 * 1000);
      const h = istDate.getUTCHours();
      if (hourlyMap[h]) {
        hourlyMap[h].orderCount++;
        hourlyMap[h].revenue += Number(o.total_amount);
      }
    }
  }

  const hourlyTimeline = Object.values(hourlyMap).map((h) => ({
    ...h,
    revenue: Math.round(h.revenue * 100) / 100,
    averageTicket: h.orderCount > 0 ? Math.round((h.revenue / h.orderCount) * 100) / 100 : 0
  }));

  let peakHour = hourlyTimeline[0];
  for (const h of hourlyTimeline) {
    if (h.orderCount > peakHour.orderCount || (h.orderCount === peakHour.orderCount && h.revenue > peakHour.revenue)) {
      peakHour = h;
    }
  }

  return {
    totalOrders: orders.length,
    peakHour: peakHour.orderCount > 0 ? peakHour : null,
    hourlyTimeline
  };
}

/**
 * Category revenue contribution: breakdown of sales, item volume, and % share per category.
 */
export async function getCategoryContribution(businessId: string | string[], filter: DateRangeFilter) {
  const dateFilter = buildDateFilter(filter);

  const orderItems = await prisma.orderItem.findMany({
    where: {
      order: {
        ...buildBusinessFilter(businessId),
        payment_status: PaymentStatus.PAID,
        order_status: { not: OrderStatus.CANCELLED },
        ...(dateFilter ? { created_at: dateFilter } : {})
      }
    },
    select: {
      quantity: true,
      line_total: true,
      menu_item: {
        select: {
          category: {
            select: { name: true }
          }
        }
      }
    }
  });

  const catMap: Record<string, { categoryName: string; revenue: number; quantitySold: number; itemCount: number }> = {};
  let totalRevenue = 0;
  let totalQuantity = 0;

  for (const oi of orderItems) {
    const cat = oi.menu_item?.category?.name || 'General';
    const rev = Number(oi.line_total);
    const qty = oi.quantity;

    if (!catMap[cat]) {
      catMap[cat] = { categoryName: cat, revenue: 0, quantitySold: 0, itemCount: 0 };
    }
    catMap[cat].revenue += rev;
    catMap[cat].quantitySold += qty;
    catMap[cat].itemCount++;
    totalRevenue += rev;
    totalQuantity += qty;
  }

  const categories = Object.values(catMap)
    .map((c) => ({
      categoryName: c.categoryName,
      revenue: Math.round(c.revenue * 100) / 100,
      quantitySold: c.quantitySold,
      revenuePercentage: totalRevenue > 0 ? Math.round((c.revenue / totalRevenue) * 1000) / 10 : 0,
      quantityPercentage: totalQuantity > 0 ? Math.round((c.quantitySold / totalQuantity) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.revenue - a.revenue);

  return {
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    totalQuantity,
    categories
  };
}

/**
 * Add-on and upsell attachment analytics: modifier popularity, attach rate %, and revenue.
 */
export async function getAddonAnalytics(businessId: string | string[], filter: DateRangeFilter) {
  const dateFilter = buildDateFilter(filter);

  const orders = await prisma.order.findMany({
    where: {
      ...buildBusinessFilter(businessId),
      payment_status: PaymentStatus.PAID,
      order_status: { not: OrderStatus.CANCELLED },
      ...(dateFilter ? { created_at: dateFilter } : {})
    },
    select: {
      id: true,
      items: {
        select: {
          quantity: true,
          customization_snapshot: true
        }
      }
    }
  });

  const addonMap: Record<string, { optionName: string; groupName: string; count: number; revenue: number }> = {};
  let ordersWithAddons = 0;
  let totalAddonRevenue = 0;

  for (const order of orders) {
    let orderHasPaidAddon = false;
    for (const item of order.items) {
      if (Array.isArray(item.customization_snapshot) && item.customization_snapshot.length > 0) {
        for (const opt of item.customization_snapshot as any[]) {
          const price = Number(opt.price || 0);
          if (price > 0) {
            orderHasPaidAddon = true;
            const optName = opt.option_name || opt.name || 'Customization';
            const groupName = opt.group_name || 'Add-on';
            const qty = item.quantity || 1;
            const rev = price * qty;
            totalAddonRevenue += rev;

            const key = `${groupName}:${optName}`;
            if (!addonMap[key]) {
              addonMap[key] = { optionName: optName, groupName, count: 0, revenue: 0 };
            }
            addonMap[key].count += qty;
            addonMap[key].revenue += rev;
          }
        }
      }
    }
    if (orderHasPaidAddon) {
      ordersWithAddons++;
    }
  }

  const topAddons = Object.values(addonMap)
    .map((a) => ({
      ...a,
      revenue: Math.round(a.revenue * 100) / 100
    }))
    .sort((a, b) => b.count - a.count);

  const totalOrders = orders.length;
  const attachmentRate = totalOrders > 0 ? Math.round((ordersWithAddons / totalOrders) * 1000) / 10 : 0;
  const averageAddonRevenuePerOrder = totalOrders > 0 ? Math.round((totalAddonRevenue / totalOrders) * 100) / 100 : 0;

  return {
    totalOrders,
    ordersWithAddons,
    attachmentRate,
    totalAddonRevenue: Math.round(totalAddonRevenue * 100) / 100,
    averageAddonRevenuePerOrder,
    topAddons
  };
}

/**
 * Cashier & staff shift performance: order volume, total sales, cash vs UPI handled.
 */
export async function getStaffPerformance(businessId: string | string[], filter: DateRangeFilter) {
  const dateFilter = buildDateFilter(filter);

  const orders = await prisma.order.findMany({
    where: {
      ...buildBusinessFilter(businessId),
      payment_status: PaymentStatus.PAID,
      order_status: { not: OrderStatus.CANCELLED },
      ...(dateFilter ? { created_at: dateFilter } : {})
    },
    select: {
      id: true,
      total_amount: true,
      payment_method: true,
      payments: paidLines,
      cashier_id: true,
      cashier: {
        select: {
          id: true,
          name: true,
          role: true,
          email: true
        }
      }
    }
  });

  const staffMap: Record<
    string,
    {
      cashierId: string;
      cashierName: string;
      role: string;
      email: string;
      totalOrders: number;
      totalRevenue: number;
      cardRevenue: number;
      cardCount: number;
      cashRevenue: number;
      cashCount: number;
      upiRevenue: number;
      upiCount: number;
    }
  > = {};

  let totalStoreRevenue = 0;

  for (const o of orders) {
    const rev = Number(o.total_amount);
    totalStoreRevenue += rev;
    const parts = collections([o]);
    const staffId = o.cashier_id || 'self_service';
    const staffName = o.cashier ? o.cashier.name : 'Self-Service Mobile QR';
    const staffRole = o.cashier ? o.cashier.role : 'CUSTOMER_SELF_SERVICE';
    const staffEmail = o.cashier ? o.cashier.email : '-';

    if (!staffMap[staffId]) {
      staffMap[staffId] = {
        cashierId: staffId,
        cashierName: staffName,
        role: staffRole,
        email: staffEmail,
        totalOrders: 0,
        totalRevenue: 0,
        cardRevenue: 0, cardCount: 0,
        cashRevenue: 0,
        cashCount: 0,
        upiRevenue: 0,
        upiCount: 0
      };
    }

    const s = staffMap[staffId];
    s.totalOrders++;
    s.totalRevenue += rev;
    s.cashRevenue += parts.CASH.amount;
    s.cashCount += parts.CASH.count;
    s.cardRevenue += parts.CARD.amount;
    s.cardCount += parts.CARD.count;
    s.upiRevenue += parts.UPI.amount + parts.PHONEPE.amount;
    s.upiCount += parts.UPI.count + parts.PHONEPE.count;
  }

  const staffList = Object.values(staffMap)
    .map((s) => ({
      ...s,
      totalRevenue: Math.round(s.totalRevenue * 100) / 100,
      cashRevenue: Math.round(s.cashRevenue * 100) / 100,
      upiRevenue: Math.round(s.upiRevenue * 100) / 100,
      averageOrderValue: s.totalOrders > 0 ? Math.round((s.totalRevenue / s.totalOrders) * 100) / 100 : 0,
      revenuePercentage: totalStoreRevenue > 0 ? Math.round((s.totalRevenue / totalStoreRevenue) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.totalRevenue - a.totalRevenue);

  return {
    totalStoreRevenue: Math.round(totalStoreRevenue * 100) / 100,
    totalOrders: orders.length,
    staffCount: staffList.length,
    staff: staffList
  };
}

/**
 * Branch performance comparison leaderboard for Super Admin
 */
export async function getBranchComparison(filter: DateRangeFilter, allowedBranchIds: string[]) {
  const dateFilter = buildDateFilter(filter);

  const businessesQuery = prisma.business.findMany({
    where: { id: { in: allowedBranchIds } },
    select: {
      id: true, name: true, address: true, phone: true, is_active: true,
      users: {
        where: { role: 'ADMIN', is_active: true },
        select: { id: true, name: true, email: true }
      }
    },
    orderBy: { created_at: 'asc' }
  });

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(todayStart);
  todayEnd.setDate(todayEnd.getDate() + 1);

  const loadOrders = (dates?: Prisma.DateTimeFilter) => prisma.order.findMany({
    where: {
      payment_status: PaymentStatus.PAID,
      order_status: { not: OrderStatus.CANCELLED },
      business_id: { in: allowedBranchIds },
      ...(dates ? { created_at: dates } : {})
    },
    select: {
      business_id: true, created_at: true, total_amount: true,
      payment_method: true, payments: paidLines
    }
  });

  // A bounded report may exclude today. The all-time overview already includes it.
  const [businesses, orders, separateToday] = await Promise.all([
    businessesQuery,
    loadOrders(dateFilter),
    dateFilter ? loadOrders({ gte: todayStart, lt: todayEnd }) : null
  ]);
  const todayOrders = separateToday ?? orders.filter(o => o.created_at >= todayStart && o.created_at < todayEnd);

  const totalCompanyRevenue = orders.reduce((sum, o) => sum + Number(o.total_amount), 0);

  function groupByBranch(rows: typeof orders) {
    const grouped = new Map<string, typeof orders>();
    for (const row of rows) {
      const group = grouped.get(row.business_id);
      if (group) group.push(row);
      else grouped.set(row.business_id, [row]);
    }
    return grouped;
  }
  const ordersByBranch = groupByBranch(orders);
  const todayByBranch = groupByBranch(todayOrders);
  const branchStats = businesses.map((b) => {
    const bOrders = ordersByBranch.get(b.id) ?? [];
    const revenue = bOrders.reduce((sum, o) => sum + Number(o.total_amount), 0);
    const parts = collections(bOrders);
    const cash = parts.CASH.amount;
    const upi = parts.UPI.amount + parts.PHONEPE.amount;
    const count = bOrders.length;
    const aov = count > 0 ? Math.round((revenue / count) * 100) / 100 : 0;
    const contributionPct = totalCompanyRevenue > 0 ? Math.round((revenue / totalCompanyRevenue) * 1000) / 10 : 0;
    const admin = b.users[0] || null;

    // Today's metrics for this branch
    const bTodayOrders = todayByBranch.get(b.id) ?? [];
    const todayRevenue = bTodayOrders.reduce((sum, o) => sum + Number(o.total_amount), 0);
    const todayParts = collections(bTodayOrders);
    const todayCash = todayParts.CASH.amount;
    const todayUpi = todayParts.UPI.amount + todayParts.PHONEPE.amount;
    const todayCount = bTodayOrders.length;
    const todayAov = todayCount > 0 ? Math.round((todayRevenue / todayCount) * 100) / 100 : 0;

    return {
      branchId: b.id,
      id: b.id,
      name: b.name,
      branchName: b.name,
      address: b.address || '',
      phone: b.phone || '',
      isActive: b.is_active,
      adminName: admin ? admin.name : 'Unassigned',
      adminEmail: admin ? admin.email : '',
      // All-time metrics (supporting both naming schemes)
      ordersCount: count,
      orderCount: count,
      grossRevenue: Math.round(revenue * 100) / 100,
      totalGrossRevenue: Math.round(revenue * 100) / 100,
      cardRevenue: parts.CARD.amount,
      cashRevenue: Math.round(cash * 100) / 100,
      upiRevenue: Math.round(upi * 100) / 100,
      aov,
      averageOrderValue: aov,
      contributionPct,
      revenueContributionPct: contributionPct,
      // Today's metrics
      todayGrossSales: Math.round(todayRevenue * 100) / 100,
      todayGrossRevenue: Math.round(todayRevenue * 100) / 100,
      todayOrdersCount: todayCount,
      todayOrderCount: todayCount,
      todayAov,
      todayCashRevenue: Math.round(todayCash * 100) / 100,
      todayCardRevenue: todayParts.CARD.amount,
      todayUpiRevenue: Math.round(todayUpi * 100) / 100
    };
  });

  branchStats.sort((a, b) => b.grossRevenue - a.grossRevenue);

  return {
    totalCompanyRevenue: Math.round(totalCompanyRevenue * 100) / 100,
    totalCompanyOrders: orders.length,
    totalBranches: businesses.length,
    activeBranches: businesses.filter((b) => b.is_active).length,
    branches: branchStats
  };
}
