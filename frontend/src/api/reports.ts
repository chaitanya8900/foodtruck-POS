import apiClient from './client';
import {
  Order,
  DailySalesReport,
  PaymentSummaryReport,
  TopItemReport,
  HourlySalesReport,
  CategoryContributionReport,
  AddonAnalyticsReport,
  StaffPerformanceReport
} from '@/types';

export interface DateRangeFilter {
  startDate?: string;
  endDate?: string;
  branchId?: string;
}

function buildReportHeaders(params?: DateRangeFilter) {
  const headers: Record<string, string> = {};
  if (params?.branchId) {
    headers['x-branch-id'] = params.branchId;
  }
  return headers;
}

export interface BranchWiseRevenueItem {
  id: string;
  branchId: string;
  name: string;
  branchName: string;
  address?: string;
  phone?: string;
  isActive: boolean;
  adminName?: string;
  adminEmail?: string;
  ordersCount: number;
  grossRevenue: number;
  cashRevenue: number;
  cardRevenue: number;
  upiRevenue: number;
  averageOrderValue: number;
  revenueContributionPct: number;
}

export interface BranchComparisonReport {
  branches: BranchWiseRevenueItem[];
  totalCompanyRevenue: number;
  totalCompanyOrders: number;
}

export interface OrderSummaryReport {
  totalOrders: number;
  dineInOrders: number;
  takeawayOrders: number;
  posOrders: number;
  qrOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  averageOrderValue: number;
}

export const reportsApi = {
  getRecentOrders: async () => {
    type RecentOrder = Pick<Order, 'id' | 'tokenNumber' | 'orderNumber' | 'orderType' | 'orderStatus' | 'grandTotal' | 'createdAt'> & { itemCount: number };
    return (await apiClient.get<RecentOrder[]>('/reports/recent-orders')).data;
  },
  getDailySales: async (params?: DateRangeFilter): Promise<DailySalesReport[]> => {
    const response = await apiClient.get<any>('/reports/daily-sales', {
      params,
      headers: buildReportHeaders(params),
    });
    const raw = response.data;
    if (Array.isArray(raw)) return raw;
    if (raw && Array.isArray(raw.dailyTimeline)) return raw.dailyTimeline;
    return [];
  },

  getMonthlyTopItems: async () =>
    (await apiClient.get<TopItemReport[]>('/reports/monthly-top-items')).data,

  getTodayCollections: async () =>
    (await apiClient.get<{ cashTotal: number; cardTotal:number; upiTotal: number }>('/reports/today-collections')).data,

  getPaymentSummary: async (params?: DateRangeFilter): Promise<PaymentSummaryReport> => {
    const response = await apiClient.get<any>('/reports/payment-summary', {
      params,
      headers: buildReportHeaders(params),
    });
    const raw = response.data;
    if (raw && raw.byMethod) {
      return {
        cardTotal:raw.byMethod.CARD?.totalAmount || 0,
        cardCount:raw.byMethod.CARD?.count || 0,
        cashTotal: raw.byMethod.CASH?.totalAmount || 0,
        cashCount: raw.byMethod.CASH?.count || 0,
        upiTotal: (raw.byMethod.UPI?.totalAmount || 0) + (raw.byMethod.PHONEPE?.totalAmount || 0),
        upiCount: (raw.byMethod.UPI?.count || 0) + (raw.byMethod.PHONEPE?.count || 0),
        pendingTotal: raw.byStatus?.PENDING?.totalAmount || 0,
        pendingCount: raw.byStatus?.PENDING?.count || 0,
        refundedTotal: raw.byStatus?.REFUNDED?.totalAmount || 0,
      };
    }
    return raw;
  },

  getOrderSummary: async (params?: DateRangeFilter): Promise<OrderSummaryReport> => {
    const response = await apiClient.get<any>('/reports/order-summary', {
      params,
      headers: buildReportHeaders(params),
    });
    const raw = response.data;
    if (raw && (raw.bySource || raw.byType)) {
      return {
        totalOrders: raw.totalOrders || 0,
        dineInOrders: raw.byType?.DINE_IN?.count || 0,
        takeawayOrders: raw.byType?.TAKEAWAY?.count || 0,
        posOrders: raw.bySource?.POS?.count || 0,
        qrOrders: raw.bySource?.QR?.count || 0,
        completedOrders: raw.byStatus?.COMPLETED || 0,
        cancelledOrders: raw.byStatus?.CANCELLED || 0,
        averageOrderValue: 0,
      };
    }
    return raw;
  },

  getTopItems: async (params?: DateRangeFilter & { limit?: number }): Promise<TopItemReport[]> => {
    const response = await apiClient.get<any>('/reports/top-items', {
      params,
      headers: buildReportHeaders(params),
    });
    const raw = response.data;
    if (Array.isArray(raw)) {
      return raw.map((item: any) => ({
        menuItemId: item.menuItemId || item.id || '',
        name: item.name || '',
        categoryName: item.categoryName || item.category_name || item.category?.name || 'General',
        quantitySold: item.quantitySold ?? item.quantity ?? 0,
        revenue: item.revenue ?? item.totalSales ?? 0,
      }));
    }
    return [];
  },

  getHourlySales: async (params?: DateRangeFilter): Promise<HourlySalesReport> => {
    const response = await apiClient.get<any>('/reports/hourly-sales', {
      params,
      headers: buildReportHeaders(params),
    });
    return response.data || { totalOrders: 0, peakHour: null, hourlyTimeline: [] };
  },

  getCategoryContribution: async (params?: DateRangeFilter): Promise<CategoryContributionReport> => {
    const response = await apiClient.get<any>('/reports/category-contribution', {
      params,
      headers: buildReportHeaders(params),
    });
    return response.data || { totalRevenue: 0, totalQuantity: 0, categories: [] };
  },

  getAddonAnalytics: async (params?: DateRangeFilter): Promise<AddonAnalyticsReport> => {
    const response = await apiClient.get<any>('/reports/addon-analytics', {
      params,
      headers: buildReportHeaders(params),
    });
    return response.data || {
      totalOrders: 0,
      ordersWithAddons: 0,
      attachmentRate: 0,
      totalAddonRevenue: 0,
      averageAddonRevenuePerOrder: 0,
      topAddons: []
    };
  },

  getStaffPerformance: async (params?: DateRangeFilter): Promise<StaffPerformanceReport> => {
    const response = await apiClient.get<any>('/reports/staff-performance', {
      params,
      headers: buildReportHeaders(params),
    });
    return response.data || {
      totalStoreRevenue: 0,
      totalOrders: 0,
      staffCount: 0,
      staff: []
    };
  },

  getBranchComparison: async (params?: DateRangeFilter): Promise<BranchComparisonReport> => {
    const response = await apiClient.get<any>('/reports/branch-comparison', {
      params,
      headers: buildReportHeaders(params),
    });
    return response.data || {
      branches: [],
      totalCompanyRevenue: 0,
      totalCompanyOrders: 0
    };
  },
};

export default reportsApi;
