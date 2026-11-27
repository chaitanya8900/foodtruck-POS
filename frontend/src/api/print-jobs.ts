import apiClient from './client';
import { DocumentType, PrintJob, PrinterConfig } from '@/types';

export interface PrinterStatusInfo {
  connected: boolean;
  printerName: string;
  lastHeartbeat?: string;
  pendingJobsCount: number;
}

export const printJobsApi = {
  getPendingJobs: async (): Promise<PrintJob[]> => {
    const response = await apiClient.get<PrintJob[]>('/print-jobs/pending');
    return response.data;
  },

  listUsb: async () => (await apiClient.get<Array<{id:string;label:string}>>('/print-jobs/usb')).data,
  probe: async (config:PrinterConfig) => (await apiClient.post<{message:string}>('/print-jobs/probe',{config})).data,
  history: async () => (await apiClient.get<Array<{id:string; document_type:DocumentType; status:string;
    failure_reason:string|null; is_reprint:boolean; attempt_count:number; order:{id:string;order_number:string;business:{name:string}}}>>('/print-jobs/history')).data,
  confirmPaper: async (id:string) => (await apiClient.post('/print-jobs/'+id+'/confirm-paper',{checkedPaper:true})).data,
  retryJob: async (id:string, checkedPaper=false) => (await apiClient.post('/print-jobs/'+id+'/retry',{checkedPaper})).data,

  queueOriginal: async (orderId:string, documentType:DocumentType) =>
    (await apiClient.post('/print-jobs',{orderId,documentType})).data,

  reprintOrder: async (orderId: string, documentType?: DocumentType): Promise<PrintJob[]> => {
    const response = await apiClient.post<PrintJob[]>(`/orders/${orderId}/reprint`, {
      documentType,
    });
    return response.data;
  },

  getPrinterStatus: async (): Promise<PrinterStatusInfo> => {
    const response = await apiClient.get<PrinterStatusInfo>('/print-jobs/status');
    return response.data;
  },

  testPrint: async (
    target: 'counter' | 'kitchen' | 'all' = 'all',
    documentType?: DocumentType, config?:PrinterConfig
  ): Promise<{ success: boolean; message: string; data?: any }> => {
    const response = await apiClient.post<{ success: boolean; message: string; data?: any }>(
      '/print-jobs/test-print',
      {
        target,
        documentType, config,
      }
    );
    return response.data;
  },
};

export default printJobsApi;
