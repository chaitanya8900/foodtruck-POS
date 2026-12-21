import apiClient from './client';
import {
  SaaSOverviewData,
  SaaSBusinessItem,
  SaaSPaymentRecord,
  SaaSNotificationItem,
} from '../types';

export interface UpdateBranchLimitPayload {
  maxBranches: number;
}

export interface UpdateSubscriptionPayload {
  planName: string;
  durationMonths: number;
  billingCycle: 'MONTHLY' | 'QUARTERLY' | 'YEARLY' | 'CUSTOM';
  startDate?: string;
  endDate?: string;
  status?: 'ACTIVE' | 'EXPIRED' | 'PENDING_RENEWAL';
  providerContactEmail?: string;
  providerContactPhone?: string;
}

export interface RenewSubscriptionPayload {
  durationMonths: number;
  amount: number;
  paymentMethod: 'UPI' | 'CASH' | 'BANK_TRANSFER' | 'CHEQUE' | 'GATEWAY';
  referenceNote?: string;
  invoiceNumber?: string;
}

export interface CreateBusinessPayload {
  name: string;
  address?: string;
  phone?: string;
  gstin?: string;
  fssaiNumber?: string;
  maxBranches: number;
  subscriptionPlan: string;
  durationMonths: number;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  initialPaymentAmount?: number;
  paymentMethod?: 'UPI' | 'CASH' | 'BANK_TRANSFER' | 'CHEQUE' | 'GATEWAY';
}

export interface CreateBranchForBusinessPayload {
  name: string;
  address?: string;
  phone?: string;
  tokenPrefix?: string;
  adminName?: string;
  adminEmail?: string;
  adminPassword?: string;
}

export interface RecordManualPaymentPayload {
  businessId: string;
  amount: number;
  paymentMethod: 'UPI' | 'CASH' | 'BANK_TRANSFER' | 'CHEQUE' | 'GATEWAY';
  paymentStatus: 'PAID' | 'PENDING' | 'FAILED';
  referenceNote?: string;
  invoiceNumber?: string;
  periodStart: string;
  periodEnd: string;
}

export const saasOwnerApi = {
  getOverview: async (): Promise<SaaSOverviewData> => {
    const res = await apiClient.get('/saas-owner/overview');
    return res.data;
  },

  getBusinesses: async (): Promise<SaaSBusinessItem[]> => {
    const res = await apiClient.get('/saas-owner/businesses');
    return res.data;
  },

  getBusiness: async (id: string): Promise<any> => {
    const res = await apiClient.get(`/saas-owner/businesses/${id}`);
    return res.data;
  },

  updateBranchLimits: async (businessId: string, branchId: string, limits: {maxStaff?: number | null; maxTables?: number | null}) =>
    (await apiClient.put(`/saas-owner/businesses/${businessId}/branches/${branchId}/limits`, limits)).data,

  updateBranchLimit: async (id: string, maxBranches: number): Promise<{businessName: string; maxBranches: number}> => {
    const res = await apiClient.put(`/saas-owner/businesses/${id}/branch-limit`, { maxBranches });
    return res.data;
  },

  toggleBusinessStatus: async (id: string): Promise<any> => {
    const res = await apiClient.patch(`/saas-owner/businesses/${id}/toggle-status`);
    return res.data;
  },

  updateSubscription: async (id: string, payload: UpdateSubscriptionPayload): Promise<any> => {
    const res = await apiClient.put(`/saas-owner/businesses/${id}/subscription`, payload);
    return res.data;
  },

  renewSubscription: async (id: string, payload: RenewSubscriptionPayload): Promise<{business: {name: string}}> => {
    const res = await apiClient.post(`/saas-owner/businesses/${id}/renew-subscription`, payload);
    return res.data;
  },

  createBusiness: async (payload: CreateBusinessPayload): Promise<{business: {name: string}}> => {
    const res = await apiClient.post('/saas-owner/businesses', payload);
    return res.data;
  },

  createBranchForBusiness: async (id: string, payload: CreateBranchForBusinessPayload): Promise<{branch: {name: string}}> => {
    const res = await apiClient.post(`/saas-owner/businesses/${id}/branches`, payload);
    return res.data;
  },

  toggleBranchStatus: async (businessId: string, branchId: string): Promise<any> => {
    const res = await apiClient.patch(`/saas-owner/businesses/${businessId}/branches/${branchId}/toggle-status`);
    return res.data;
  },

  deleteBranch: async (businessId: string, branchId: string): Promise<any> => {
    const res = await apiClient.delete(`/saas-owner/businesses/${businessId}/branches/${branchId}`);
    return res.data;
  },

  getPayments: async (): Promise<SaaSPaymentRecord[]> => {
    const res = await apiClient.get('/saas-owner/payments');
    return res.data;
  },

  recordPayment: async (payload: RecordManualPaymentPayload): Promise<any> => {
    const res = await apiClient.post('/saas-owner/payments', payload);
    return res.data;
  },

  getNotifications: async (): Promise<{ totalAlerts: number; alerts: SaaSNotificationItem[] }> => {
    const res = await apiClient.get('/saas-owner/notifications');
    return res.data;
  },
};

export default saasOwnerApi;
