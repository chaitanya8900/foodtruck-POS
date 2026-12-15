import { GeneratedPrintOutput } from '../types';
import { EscPosBuilder, WIDTH_80MM_NORMAL } from './escpos';

/**
 * Format currency amount cleanly
 */
export function formatCurrency(amount: number | undefined | null): string {
  if (amount === undefined || amount === null) return 'Rs 0';
  const isWhole = Number.isInteger(amount);
  return `Rs ${isWhole ? amount.toFixed(0) : amount.toFixed(2)}`;
}

/**
 * Customer Receipt Template
 * Generates ESC/POS byte commands for 80mm thermal paper
 * Also generates structured plain text for console preview
 */
export function generateCustomerReceipt(rawOrder: any, paperWidth = 80, autoCut = true): GeneratedPrintOutput {
  const o = rawOrder || {};
  const order = o;
  const orderObj = o.order || {};
  const bizObj = o.business || {};
  const billObj = o.billing || {};

  const tokenNo = o.tokenNo || o.tokenNumber || orderObj.tokenNumber || orderObj.tokenNo || '-';
  const orderNumber = o.orderNumber || orderObj.orderNumber || o.orderId || orderObj.id || '';
  const orderType = (o.orderType || orderObj.orderType || 'DINE-IN').toUpperCase();
  const tableNo = o.tableNo || o.tableName || orderObj.tableName || '';
  const businessName = (o.businessName || bizObj.name || 'KITCHEN').toUpperCase();
  const isReprint = Boolean(o.isReprint || o.reprint);

  const builder = new EscPosBuilder(paperWidth === 58 ? 32 : 48);
  const width = paperWidth === 58 ? 32 : WIDTH_80MM_NORMAL;

  const separatorLine = '_'.repeat(width);

  // 1. REPRINT Header (if applicable)
  if (isReprint) {
    builder.centerAlign().bold(true).doubleSize(true).printLine('[REPRINT]').feed(1);
  }

  // 2. Business Name
  builder.centerAlign().bold(true).doubleSize(true).printLine(businessName);

  if (o.unpaidTableBill) builder.centerAlign().bold(true).normalSize().printLine('UNPAID TABLE BILL');

  if (bizObj.header) builder.normalSize().printLine(bizObj.header);

  // 3. Divider
  builder.centerAlign().normalSize().bold(false).printLine(separatorLine);

  // 4. Token Number
  const tokenText = `TOKEN NO: ${tokenNo}`;
  if (o.billingMode !== 'POSTPAID') builder.centerAlign().bold(true).largeSize(true).printLine(tokenText);

  // 5. Order Type & Table
  const isTakeaway = orderType === 'TAKEAWAY';
  const orderTypeText = `ORDER TYPE: ${isTakeaway ? 'TAKEAWAY' : 'DINE-IN'}`;
  builder.centerAlign().bold(true).normalSize().printLine(orderTypeText);

  if (tableNo) {
    const tableText = `TABLE: ${tableNo}`;
    builder.centerAlign().bold(false).printLine(tableText);
  }

  // 6. Divider
  builder.centerAlign().normalSize().bold(false).printLine(separatorLine);

  // 7. Date & Time
  const dateStr = order.date || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr = order.time || new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  const dateTimeLine = `Date: ${dateStr}  Time: ${timeStr}`;
  builder.leftAlign().normalSize().bold(false).printLine(dateTimeLine);

  // 8. Divider
  builder.leftAlign().printLine(separatorLine);

  // 9. Items List
  builder.leftAlign().normalSize().bold(false);

  for (const item of order.items || []) {
    const itemQtyName = `  ${item.quantity} x ${item.name}`;
    const itemPriceStr = item.price !== undefined ? formatCurrency(item.lineTotal ?? item.price * item.quantity) : '';

    builder.printColumns(itemQtyName, itemPriceStr, width);

    // Customizations / Add-ons
    if (item.customizations && item.customizations.length > 0) {
      for (const custom of item.customizations) {
        let customName = '';
        let customPriceStr = '';

        if (typeof custom === 'string') {
          customName = `    + ${custom}`;
        } else {
          customName = `    + ${custom.name}`;
          if (custom.price !== undefined && custom.price !== null) {
            customPriceStr = formatCurrency(custom.price);
          }
        }

        builder.printColumns(customName, customPriceStr, width);
      }
    }
  }

  // 10. Divider
  builder.leftAlign().printLine(separatorLine);

  // 11. Bill Totals (Bold)
  builder.leftAlign().bold(true);

  const finalSubtotal = Number(o.subtotal ?? billObj.subtotal ?? 0);
  const finalTaxAmount = Number(o.taxAmount ?? billObj.taxAmount ?? 0);
  const finalTotal = Number(o.total ?? billObj.totalAmount ?? billObj.total ?? 0);

  const subtotalLineLeft = '  Subtotal:';
  const subtotalLineRight = formatCurrency(finalSubtotal);
  builder.printColumns(subtotalLineLeft, subtotalLineRight, width);

  if (o.discount || billObj.discount) builder.printColumns('  Discount:', formatCurrency(o.discount || billObj.discount), width);
  const taxLabel = '  Tax:';
  const taxLineRight = formatCurrency(finalTaxAmount);
  builder.printColumns(taxLabel, taxLineRight, width);

  const totalLineLeft = '  Total:';
  const totalLineRight = formatCurrency(finalTotal);
  builder.printColumns(totalLineLeft, totalLineRight, width);

  // 12. Divider
  builder.bold(false).printLine(separatorLine);

  // 13. Payment Info
  const paymentMethod = (o.paymentMethod || billObj.paymentMethod || 'CASH').toUpperCase();
  builder.leftAlign().printLine(o.unpaidTableBill ? `Amount due: ${formatCurrency(finalTotal)}` : `Payment: ${paymentMethod === 'MULTI_PAY' ? 'Multi-pay' : paymentMethod}`);
  if (!o.unpaidTableBill && Array.isArray(o.tenders)) {
    for (const line of o.tenders) builder.printLine(`${line.method}  ${formatCurrency(line.amount)}`);
  }

  const paymentRef = o.paymentRef || billObj.transactionReference || billObj.transaction_reference;
  if (paymentRef) {
    builder.leftAlign().printLine(`Ref: ${paymentRef}`);
  }

  // 14. Footer
  builder.feed(1);

  const thankYouText = bizObj.footer || 'Thank You! Visit Again!';
  builder.centerAlign().printLine(thankYouText);

  builder.centerAlign().printLine(separatorLine);

  const orderNumText = o.billingMode === 'POSTPAID' ? `Bill no: ${orderNumber}` : `Order #${orderNumber || '-'}`;
  const poweredByText = 'Powered by Restaurant POS';

  if (!o.unpaidTableBill) builder.centerAlign().smallText(true).printLine(orderNumText);

  builder.centerAlign().smallText(true).printLine(poweredByText);

  // 15. Cut (Partial)
  builder.smallText(false);
  if (autoCut) builder.cut(true); else builder.feed(3);

  return {
    buffer: builder.build(),
    plainText: builder.preview(),
  };
}
