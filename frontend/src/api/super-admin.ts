import apiClient from './client';
import { QrMode, BranchSummary, SuperAdminOverview, SuperAdminAdminItem, BusinessSubscriptionSummary } from '../types';

export interface CreateBranchPayload {
  name: string;
  address?: string;
  phone?: string;
  gstin?: string;
  fssaiNumber?: string;
  taxRate?: number;
  tokenPrefix?: string;
  tokenResetTime?: string;
  timezone?: string;
  currency?: string;
  receiptHeader?: string;
  receiptFooter?: string;
  isDineInEnabled?: boolean;
  billingMode?: 'PREPAID' | 'POSTPAID';
  isTakeawayEnabled?: boolean;
  isActive?: boolean;
  assignedAdminId?: string;
  adminName?: string;
  adminEmail?: string;
  adminPassword?: string;
  cloneMenuFromBranchId?: string;
}

export interface UpdateBranchPayload {
  qrMode?: QrMode;
  name?: string;
  address?: string;
  phone?: string;
  gstin?: string;
  fssaiNumber?: string;
  taxRate?: number;
  billPrefix?: string;
  tokenPrefix?: string;
  tokenResetTime?: string;
  timezone?: string;
  currency?: string;
  receiptHeader?: string;
  receiptFooter?: string;
  isDineInEnabled?: boolean;
  billingMode?: 'PREPAID' | 'POSTPAID';
  isTakeawayEnabled?: boolean;
  isActive?: boolean;
  assignedAdminId?: string;
  newAdmin?: {
    name: string;
    email: string;
    password: string;
  };
}

export interface CreateAdminPayload {
  name: string;
  email: string;
  password: string;
  branchId: string;
}

export const superAdminApi = {
  getOverview: async (): Promise<SuperAdminOverview> => {
    const res = await apiClient.get('/super-admin/overview');
    return res.data;
  },

  getBranches: async (): Promise<BranchSummary[]> => {
    const res = await apiClient.get('/super-admin/branches');
    return res.data;
  },

  getBranch: async (id: string): Promise<BranchSummary> => {
    const res = await apiClient.get(`/super-admin/branches/${id}`);
    return res.data;
  },

  createBranch: async (payload: CreateBranchPayload): Promise<BranchSummary> => {
    const res = await apiClient.post('/super-admin/branches', payload);
    return res.data;
  },

  updateBranch: async (id: string, payload: UpdateBranchPayload): Promise<BranchSummary> => {
    const res = await apiClient.put(`/super-admin/branches/${id}`, payload);
    return res.data;
  },

  toggleBranchStatus: async (id: string): Promise<{ id: string; name: string; isActive: boolean }> => {
    const res = await apiClient.patch(`/super-admin/branches/${id}/toggle-status`);
    return res.data;
  },

  deleteBranch: async (id: string): Promise<{ success: boolean; message: string }> => {
    const res = await apiClient.delete(`/super-admin/branches/${id}`);
    return res.data;
  },

  getAdmins: async (): Promise<SuperAdminAdminItem[]> => {
    const res = await apiClient.get('/super-admin/admins');
    return res.data;
  },

  createAdmin: async (payload: CreateAdminPayload): Promise<SuperAdminAdminItem> => {
    const res = await apiClient.post('/super-admin/admins', payload);
    return res.data;
  },

  assignAdmin: async (adminId: string, branchId: string): Promise<any> => {
    const res = await apiClient.put(`/super-admin/admins/${adminId}/assign`, { branchId });
    return res.data;
  },

  getSubscription: async (): Promise<BusinessSubscriptionSummary> => {
    const res = await apiClient.get('/super-admin/subscription');
    return res.data;
  },
};

export default superAdminApi;
