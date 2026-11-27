export type PrinterType = 'network' | 'usb' | 'console';
export type DocumentType = 'CUSTOMER_RECEIPT' | 'KOT';

export interface PrintJob {
  id: string;
  orderId: string;
  documentType: DocumentType;
  data: unknown;
}

export interface GeneratedPrintOutput {
  buffer: Buffer;
  plainText: string;
}
