import apiClient from './client';
import { Table, QrMode, QrPaymentMethods, QrPaymentOption } from '@/types';

export type QrService = 'dineIn' | 'takeaway';
type QrServices = Record<QrService, { branchEnabled: boolean; enabled: boolean }>;

export const tablesApi = {
  getCategories: async (): Promise<{id:string; name:string; menuCategoryIds:string[] | null}[]> => (await apiClient.get('/tables/categories')).data,
  saveCategory: async (data: {name:string; renameDefault?:boolean; categoryId?:string; menuCategoryIds?:string[] | null}) => apiClient.post('/tables/categories',data),
  getQrDirectory: async () => {
    const response = await apiClient.get<{
      maxTables: number | null;
      unifiedToken: string;
      billingMode: 'PREPAID' | 'POSTPAID';
      onlineContact: Record<'name' | 'phone', boolean>;
      paymentMethods: QrPaymentMethods;
      qrMode: QrMode;
      services: QrServices;
      tables: Table[];
    }>('/tables/qr-directory');
    return response.data;
  },

  updateQrPayment: async (change: { field: QrPaymentOption; enabled: boolean }) => {
    await apiClient.patch('/tables/qr-payment', change);
  },

  updateOnlineContact: async (change: { field: 'name' | 'phone'; enabled: boolean }) => {
    await apiClient.patch('/tables/online-contact', change);
  },

  updateQrService: async (change: { service: QrService; enabled: boolean }) => {
    await apiClient.patch('/tables/qr-service', change);
  },

  updateQrMode: async (mode: QrMode) => {
    await apiClient.patch('/tables/qr-mode', { mode });
  },

  getTables: async (): Promise<Table[]> => {
    const response = await apiClient.get<Table[]>('/tables');
    return response.data;
  },

  createTable: async (data: { tableNumber: string; tableName: string; isActive?: boolean }): Promise<Table> => {
    const response = await apiClient.post<Table>('/tables', data);
    return response.data;
  },

  updateTable: async (id: string, data: Partial<Table>): Promise<Table> => {
    const response = await apiClient.put<Table>(`/tables/${id}`, data);
    return response.data;
  },

  deleteTable: async (id: string): Promise<void> => {
    await apiClient.delete(`/tables/${id}`);
  },

  generateQR: async (id: string): Promise<{ qrToken: string; qrCodeUrl: string }> => {
    const response = await apiClient.post<{ qrToken: string; qrCodeUrl: string }>(`/tables/${id}/generate-qr`);
    return response.data;
  },
};

export default tablesApi;
