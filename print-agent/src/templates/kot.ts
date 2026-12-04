import { GeneratedPrintOutput } from '../types';
import { EscPosBuilder, WIDTH_80MM_NORMAL } from './escpos';

/**
 * Kitchen Order Ticket (KOT) Template
 * Generates ESC/POS byte commands for 80mm thermal paper
 * NOTE: KOT must NOT contain payment details, prices, or customer billing info
 */
export function generateKitchenOrderTicket(rawOrder: any, paperWidth = 80, autoCut = true): GeneratedPrintOutput {
  const o = rawOrder || {};
  const order = o;
  const orderObj = o.order || {};
  const bizObj = o.business || {};

  const tokenNo = o.tokenNo || o.tokenNumber || orderObj.tokenNumber || orderObj.tokenNo || '-';
  const orderNumber = o.orderNumber || orderObj.orderNumber || o.orderId || orderObj.id || '';
  const orderId = o.orderId || orderObj.id || '';
  const orderType = (o.orderType || orderObj.orderType || 'DINE-IN').toUpperCase();
  const tableNo = o.tableNo || o.tableName || orderObj.tableName || '';
  const businessName = (o.businessName || bizObj.name || 'KITCHEN').toUpperCase();
  const isReprint = Boolean(o.isReprint || o.reprint);
  const specialInstructions = o.specialInstructions || orderObj.specialInstructions || '';

  const builder = new EscPosBuilder(paperWidth === 58 ? 32 : 48);
  const width = paperWidth === 58 ? 32 : WIDTH_80MM_NORMAL;

  const doubleSeparator = '='.repeat(width);

  // 1. REPRINT Header (if applicable)
  if (isReprint) {
    builder.centerAlign().bold(true).doubleSize(true).printLine('[REPRINT]').feed(1);
  }

  // 2. Business Name
  builder.centerAlign().bold(true).doubleSize(true).printLine(businessName);

  // 3. Document Title
  const kotTitle = o.ticketTitle || 'KITCHEN ORDER TICKET';
  builder.centerAlign().bold(true).doubleSize(true).printLine(kotTitle);

  // 4. Double Separator
  builder.centerAlign().normalSize().bold(false).printLine(doubleSeparator);

  // 5. Token Number (TRIPLE_SIZE)
  const tokenText = `TOKEN: ${tokenNo}`;
  if (o.billingMode !== 'POSTPAID') builder.centerAlign().bold(true).tripleSize(true).printLine(tokenText);

  // 6. Order Type & Table
  const isTakeaway = orderType === 'TAKEAWAY';
  const orderTypeText = isTakeaway ? 'TAKEAWAY' : 'DINE-IN';

  builder.centerAlign().bold(true).doubleSize(true).printLine(orderTypeText);

  if (tableNo) {
    const tableText = `TABLE: ${tableNo}`;
    builder.centerAlign().bold(true).normalSize().printLine(tableText);
  }

  if (o.customerName || o.customerPhone) {
    builder.leftAlign().normalSize().bold(false).smallText(true);
    if (o.customerName) builder.printLine('Name: ' + o.customerName.replace(/\s+/g, ' ').trim());
    if (o.customerPhone) builder.printLine('Phone: ' + o.customerPhone);
    builder.smallText(false);
  }

  // 7. Double Separator
  builder.centerAlign().normalSize().bold(false).printLine(doubleSeparator);

  // 8. Order Items (LARGE, UPPERCASE, NO PRICES)
  builder.leftAlign().largeSize(true).bold(true);

  for (const item of order.items || []) {
    const itemNameUpper = item.name.toUpperCase();
    const itemLine = `  ${item.quantity} x ${itemNameUpper}`;
    builder.printLine(itemLine);

    if (item.specialInstructions) builder.printLine('Note: ' + item.specialInstructions);
    // Customizations / Modifiers with arrow
    if (item.customizations && item.customizations.length > 0) {
      for (const custom of item.customizations) {
        const customName = (typeof custom === 'string' ? custom : custom.name).toUpperCase();
        const customLine = `      > ${customName}`;
        builder.printLine(customLine);
      }
    }
  }

  // 9. Special Instructions (if present)
  if (specialInstructions && specialInstructions.trim()) {
    builder.normalSize().bold(false).printLine(doubleSeparator);

    const specialText = `Special: ${specialInstructions.trim()}`;
    builder.leftAlign().bold(true).printLine(specialText);

    builder.bold(false).printLine(doubleSeparator);
  } else {
    builder.normalSize().bold(false).printLine(doubleSeparator);
  }

  // 10. Order Time & Order ID
  const timeStr = o.time || new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  const orderTimeText = `ORDER TIME: ${timeStr}`;
  builder.centerAlign().normalSize().bold(false).printLine(orderTimeText);

  const orderNumText = `Order #${orderNumber || orderId || '-'}`;
  builder.centerAlign().smallText(true).printLine(orderNumText);

  // 11. Final Cut (FULL)
  builder.smallText(false);
  if (autoCut) builder.cut(false); else builder.feed(3);

  return {
    buffer: builder.build(),
    plainText: builder.preview(),
  };
}
