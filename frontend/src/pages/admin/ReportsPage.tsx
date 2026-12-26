import { csvText } from '@/utils/csv';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  BarChart3,
  Calendar,
  CreditCard,
  ShoppingBag,
  TrendingUp,
  FileSpreadsheet,
  Download,
  Clock,
  Sparkles,
  Award,
  Flame,
  ChevronDown,
  Store,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';

import reportsApi from '@/api/reports';
import { DailySalesReport } from '@/types';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card';
import StatCard from '@/components/ui/StatCard';
import useAuth from '@/hooks/useAuth';
import { useSuperAdminStore } from '@/store/superAdmin';

type ReportTab =
  | 'all'
  | 'sales'
  | 'payments'
  | 'addons'
  | 'items'
  | 'staff'
  | 'others';

type OthersSubTab = 'all' | 'categories' | 'orders' | 'branches' | 'hourly';

const BRANCH_COLORS = [
  '#3A0A0F',
  '#7A1B28',
  '#D97706',
  '#059669',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#0D9488',
];

const CATEGORY_COLORS = [
  '#3A0A0F',
  '#5B0F1B',
  '#8B1E2F',
  '#B8404B',
  '#D97706',
  '#059669',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#4B5563',
];

const PRIMARY_TABS: { id: Exclude<ReportTab, 'others'>; label: string }[] = [
  { id: 'all', label: 'Overall (All)' },
  { id: 'sales', label: 'Daily Sales & Revenue' },
  { id: 'payments', label: 'Payment Collections' },
  { id: 'addons', label: 'Add-on & Upsells' },
  { id: 'items', label: 'Popular Items' },
  { id: 'staff', label: 'Staff Performance' },
];

export interface ReportsPageProps {
  branchId?: string;
  branchName?: string;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({
  branchId: propBranchId,
  branchName,
}) => {
  const { user, business } = useAuth();
  const superAdminStore = useSuperAdminStore();
  const effectiveBranchId =
    propBranchId !== undefined
      ? propBranchId
      : user?.role === 'SUPER_ADMIN'
      ? superAdminStore.activeBranchId
      : undefined;


  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  // Branch-wise revenue breakdown is strictly visible only for Super Admin in consolidated ("All Branches") scope
  const showBranchWiseRevenue = isSuperAdmin && (effectiveBranchId === 'all' || !effectiveBranchId);

  const reportBranch = showBranchWiseRevenue ? 'All Branches (Consolidated)'
    : branchName || (isSuperAdmin ? superAdminStore.activeBranchName : business?.name)
      || effectiveBranchId || user?.businessId || 'Current branch';

  const [activeTab, setActiveTab] = useState<ReportTab>('all');
  const [othersSubTab, setOthersSubTab] = useState<OthersSubTab>('all');
  const [isOthersDropdownOpen, setIsOthersDropdownOpen] = useState(false);
  const othersRef = useRef<HTMLDivElement>(null);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<'today' | 'yesterday' | 'last7' | 'last30' | null>(null);

  // If subtab is set to 'branches' and branch wise revenue is not allowed, revert to 'all'
  useEffect(() => {
    if (!showBranchWiseRevenue && othersSubTab === 'branches') {
      setOthersSubTab('all');
    }
  }, [showBranchWiseRevenue, othersSubTab]);

  // Close "Others" dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (othersRef.current && !othersRef.current.contains(event.target as Node)) {
        setIsOthersDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch queries
  const { data: dailySales = [], isLoading: loadingDailySales } = useQuery({
    queryKey: ['reportDailySales', effectiveBranchId, startDate, endDate],
    queryFn: () =>
      reportsApi.getDailySales({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        branchId: effectiveBranchId,
      }),
    staleTime: 0,
  });

  const { data: paymentSummary, isLoading: loadingPayment } = useQuery({
    queryKey: ['reportPaymentSummary', effectiveBranchId, startDate, endDate],
    queryFn: () =>
      reportsApi.getPaymentSummary({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        branchId: effectiveBranchId,
      }),
    staleTime: 0,
  });

  const { data: orderSummary, isLoading: loadingOrder } = useQuery({
    queryKey: ['reportOrderSummary', effectiveBranchId, startDate, endDate],
    queryFn: () =>
      reportsApi.getOrderSummary({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        branchId: effectiveBranchId,
      }),
    staleTime: 0,
  });

  const { data: topItems = [], isLoading: loadingTopItems } = useQuery({
    queryKey: ['reportTopItems', effectiveBranchId, startDate, endDate],
    queryFn: () =>
      reportsApi.getTopItems({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        limit: 10,
        branchId: effectiveBranchId,
      }),
    staleTime: 0,
  });

  const { data: categoryReport, isLoading: loadingCategory } = useQuery({
    queryKey: ['reportCategoryContribution', effectiveBranchId, startDate, endDate],
    queryFn: () =>
      reportsApi.getCategoryContribution({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        branchId: effectiveBranchId,
      }),
    staleTime: 0,
  });

  const { data: addonReport, isLoading: loadingAddon } = useQuery({
    queryKey: ['reportAddonAnalytics', effectiveBranchId, startDate, endDate],
    queryFn: () =>
      reportsApi.getAddonAnalytics({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        branchId: effectiveBranchId,
      }),
    staleTime: 0,
  });

  const { data: staffReport, isLoading: loadingStaff } = useQuery({
    queryKey: ['reportStaffPerformance', effectiveBranchId, startDate, endDate],
    queryFn: () =>
      reportsApi.getStaffPerformance({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        branchId: effectiveBranchId,
      }),
    staleTime: 0,
  });

  const { data: hourlyReport, isLoading: loadingHourly } = useQuery({
    queryKey: ['reportHourlySales', effectiveBranchId, startDate, endDate],
    queryFn: () =>
      reportsApi.getHourlySales({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        branchId: effectiveBranchId,
      }),
    staleTime: 0,
  });

  const { data: branchComparison, isLoading: loadingBranchComparison } = useQuery({
    queryKey: ['reportBranchComparison', effectiveBranchId, startDate, endDate],
    queryFn: () =>
      reportsApi.getBranchComparison({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        branchId: effectiveBranchId,
      }),
    enabled: showBranchWiseRevenue,
    staleTime: 0,
  });

  // Loading states (only active when data is loading from the network)
  const isStatCardsLoading = loadingDailySales || loadingPayment;

  const allReportsLoading = isStatCardsLoading || loadingOrder || loadingTopItems ||
    loadingCategory || loadingAddon || loadingStaff || loadingHourly || loadingBranchComparison;
  const isTabLoading =
    activeTab === 'all'
      ? loadingDailySales || loadingPayment || loadingOrder
      : activeTab === 'sales'
      ? loadingDailySales
      : activeTab === 'payments'
      ? loadingPayment
      : activeTab === 'items'
      ? loadingTopItems
      : activeTab === 'addons'
      ? loadingAddon
      : activeTab === 'staff'
      ? loadingStaff
      : activeTab === 'others'
      ? (othersSubTab === 'categories'
          ? loadingCategory
          : othersSubTab === 'orders'
          ? loadingOrder
          : othersSubTab === 'branches'
          ? loadingBranchComparison
          : loadingHourly)
      : false;

  const branchStatsList = useMemo(() => {
    return branchComparison?.branches || [];
  }, [branchComparison]);

  const totalBranchRevenue = useMemo(() => {
    return (
      branchComparison?.totalCompanyRevenue ??
      branchStatsList.reduce((acc, b) => acc + (b.grossRevenue || 0), 0)
    );
  }, [branchComparison, branchStatsList]);

  const branchPieData = useMemo(() => {
    return branchStatsList.map((b) => ({
      name: b.name,
      fullName: b.name,
      value: b.grossRevenue || 0,
      revenue: b.grossRevenue || 0,
      orders: b.ordersCount || 0,
      contributionPct: b.revenueContributionPct || 0,
      aov: b.averageOrderValue || 0,
      id: b.id,
      address: b.address || '',
    }));
  }, [branchStatsList]);

  // Chronologically sorted daily sales in strict ascending date order
  const sortedDailySales: DailySalesReport[] = useMemo(() => {
    return [...dailySales].sort((a: DailySalesReport, b: DailySalesReport) => (a.date || '').localeCompare(b.date || ''));
  }, [dailySales]);

  // Calculate totals
  const totalRevenue = sortedDailySales.reduce((sum: number, d: DailySalesReport) => sum + d.grossSales, 0);
  const totalOrders = sortedDailySales.reduce((sum: number, d: DailySalesReport) => sum + d.totalOrders, 0);
  const totalTax = sortedDailySales.reduce((sum: number, d: DailySalesReport) => sum + d.totalTax, 0);

  const salesChartData = useMemo(() => {
    return sortedDailySales.map((d: DailySalesReport) => ({
      date: formatDate(d.date, 'dd MMM'),
      sales: d.grossSales,
      orders: d.totalOrders,
    }));
  }, [sortedDailySales]);

  const paymentPieData = [
    { name: 'Cash', value: paymentSummary?.cashTotal || 0, color: '#3A0A0F' },
    { name: 'UPI', value: paymentSummary?.upiTotal || 0, color: '#5B0F1B' },
    { name: 'Card', value: paymentSummary?.cardTotal || 0, color: '#8C5638' },
  ];

  const formatLocalDate = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Quick Presets with reliable local date string formatting
  const setPreset = (preset: 'today' | 'yesterday' | 'last7' | 'last30') => {
    const today = new Date();

    if (preset === 'today') {
      const d = formatLocalDate(today);
      setStartDate(d);
      setEndDate(d);
      setSelectedPreset('today');
    } else if (preset === 'yesterday') {
      const y = new Date(today);
      y.setDate(today.getDate() - 1);
      const d = formatLocalDate(y);
      setStartDate(d);
      setEndDate(d);
      setSelectedPreset('yesterday');
    } else if (preset === 'last7') {
      const past = new Date(today);
      past.setDate(today.getDate() - 7);
      setStartDate(formatLocalDate(past));
      setEndDate(formatLocalDate(today));
      setSelectedPreset('last7');
    } else if (preset === 'last30') {
      const past = new Date(today);
      past.setDate(today.getDate() - 30);
      setStartDate(formatLocalDate(past));
      setEndDate(formatLocalDate(today));
      setSelectedPreset('last30');
    }
  };

  const getDateRangeLabel = () => {
    if (selectedPreset === 'today') return `Today (${startDate})`;
    if (selectedPreset === 'yesterday') return `Yesterday (${startDate})`;
    if (selectedPreset === 'last7') return `Last 7 Days (${startDate} to ${endDate})`;
    if (selectedPreset === 'last30') return `Last 30 Days (${startDate} to ${endDate})`;
    if (startDate && endDate) {
      return startDate === endDate ? startDate : `${startDate} to ${endDate}`;
    }
    if (startDate) return `From ${startDate}`;
    if (endDate) return `Up to ${endDate}`;
    return 'All Time (Full History)';
  };

  // Helper for End Hour Label (e.g., "12 PM" -> "12 PM - 1 PM")
  const formatHourWindow = (hour: number) => {
    const startStr = hour === 0 ? '12 AM' : hour < 12 ? `${hour} AM` : hour === 12 ? '12 PM' : `${hour - 12} PM`;
    const nextHour = (hour + 1) % 24;
    const endStr = nextHour === 0 ? '12 AM' : nextHour < 12 ? `${nextHour} AM` : nextHour === 12 ? '12 PM' : `${nextHour - 12} PM`;
    return `${startStr} - ${endStr}`;
  };

  // Comprehensive, structured multi-sheet Excel (.xlsx) export
  const handleExportExcel = async () => {
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const dateRangeLabel = getDateRangeLabel() + ' · ' + reportBranch;
      const generationTimestamp = new Date().toLocaleString();

      // Aggregate calculations
      const totalRevenueVal = dailySales.reduce((sum, d) => sum + (Number(d.grossSales) || 0), 0);
      const totalOrdersVal = dailySales.reduce((sum, d) => sum + (Number(d.totalOrders) || 0), 0);
      const totalConfirmedVal = dailySales.reduce((sum, d) => sum + (Number(d.confirmedOrders) || 0), 0);
      const totalCancelledVal = dailySales.reduce((sum, d) => sum + (Number(d.cancelledOrders) || 0), 0);
      const totalDiscountVal = dailySales.reduce((sum, d) => sum + (Number(d.totalDiscount) || 0), 0);
      const totalTaxVal = dailySales.reduce((sum, d) => sum + (Number(d.totalTax) || 0), 0);
      const totalNetVal = dailySales.reduce((sum, d) => sum + (Number(d.netSales) || 0), 0);
      const totalCashVal = dailySales.reduce((sum, d) => sum + (Number(d.cashCollections) || 0), 0);
      const totalUpiVal = dailySales.reduce((sum, d) => sum + (Number(d.upiCollections) || 0), 0);
      const totalCardVal = dailySales.reduce((sum, d) => sum + (Number(d.cardCollections) || 0), 0);
      const totalPosVal = dailySales.reduce((sum, d) => sum + (Number(d.counterOrdersCount) || 0), 0);
      const totalQrVal = dailySales.reduce((sum, d) => sum + (Number(d.qrOrdersCount) || 0), 0);
      const totalDineInVal = dailySales.reduce((sum, d) => sum + (Number(d.dineInOrdersCount) || 0), 0);
      const totalTakeawayVal = dailySales.reduce((sum, d) => sum + (Number(d.takeawayOrdersCount) || 0), 0);
      const avgOrderVal = totalOrdersVal > 0 ? totalRevenueVal / totalOrdersVal : 0;

      const cashCount = paymentSummary?.cashCount || 0;
      const cashTotal = paymentSummary?.cashTotal ?? totalCashVal;
      const upiCount = paymentSummary?.upiCount || 0;
      const cardCount = paymentSummary?.cardCount || 0;
      const upiTotal = paymentSummary?.upiTotal ?? totalUpiVal;
      const cardTotal = paymentSummary?.cardTotal ?? totalCardVal;
      const pendingCount = paymentSummary?.pendingCount || 0;
      const pendingTotal = paymentSummary?.pendingTotal || 0;
      const totalPaidCollections = cashTotal + upiTotal + cardTotal;

      const posOrdersCount = orderSummary?.posOrders ?? totalPosVal;
      const qrOrdersCount = orderSummary?.qrOrders ?? totalQrVal;
      const dineInCount = orderSummary?.dineInOrders ?? totalDineInVal;
      const takeawayCount = orderSummary?.takeawayOrders ?? totalTakeawayVal;
      const totalChannelOrders = posOrdersCount + qrOrdersCount || totalOrdersVal || 1;
      const totalFulfillmentOrders = dineInCount + takeawayCount || totalOrdersVal || 1;

      // Dynamic column width helper
      const autoFitCols = (aoa: any[][]) => {
        const colWidths: number[] = [];
        aoa.forEach((row) => {
          row.forEach((cell, colIdx) => {
            const valStr = cell !== null && cell !== undefined ? String(cell) : '';
            const len = Math.max(valStr.length, 10);
            colWidths[colIdx] = Math.max(colWidths[colIdx] || 10, len + 3);
          });
        });
        return colWidths.map((w) => ({ wch: Math.min(w, 55) }));
      };

      // 1. Executive Summary Sheet
      const summaryRows: any[][] = [
        ['RESTAURANT MANAGEMENT SYSTEM'],
        ['EXECUTIVE BUSINESS PERFORMANCE & FINANCIAL AUDIT REPORT'],
        [],
        ['Report Scope & Metadata'],
        ['Date Range Filter:', dateRangeLabel],
        ['Report Generated At:', generationTimestamp],
        ['Generated By:', 'Admin Portal'],
        [],
        ['1. KEY FINANCIAL PERFORMANCE INDICATORS (KPIs)'],
        ['Metric', 'Value', 'Unit / Currency', 'Description'],
        ['Total Gross Revenue', Math.round(totalRevenueVal * 100) / 100, 'INR (₹)', 'Total billed revenue before deductions'],
        ['Total Net Sales', Math.round(totalNetVal * 100) / 100, 'INR (₹)', 'Net revenue after deducting taxes'],
        ['Total GST / Tax Collected', Math.round(totalTaxVal * 100) / 100, 'INR (₹)', 'Taxes collected on food sales'],
        ['Total Discounts Given', Math.round(totalDiscountVal * 100) / 100, 'INR (₹)', 'Promotional discounts applied'],
        ['Total Orders Processed', totalOrdersVal, 'Orders', 'All orders recorded'],
        ['Confirmed / Paid Orders', totalConfirmedVal, 'Orders', 'Settled successfully'],
        ['Cancelled / Void Orders', totalCancelledVal, 'Orders', 'Unfulfilled or cancelled orders'],
        ['Average Order Value (AOV)', Math.round(avgOrderVal * 100) / 100, 'INR (₹)', 'Average spend per paid order (POS & QR)'],
        [],
        ['2. PAYMENT COLLECTION RECONCILIATION'],
        ['Payment Method', 'Transaction Count', 'Total Amount (₹)', 'Share of Revenue (%)'],
        [
          'Cash at Counter',
          cashCount,
          Math.round(cashTotal * 100) / 100,
          totalPaidCollections > 0 ? `${((cashTotal / totalPaidCollections) * 100).toFixed(1)}%` : '0%'
        ],
        [
          'UPI / PhonePe Gateway',
          upiCount,
          Math.round(upiTotal * 100) / 100,
          totalPaidCollections > 0 ? `${((upiTotal / totalPaidCollections) * 100).toFixed(1)}%` : '0%'
        ],
        [
          'Card',
          cardCount,
          Math.round(cardTotal * 100) / 100,
          totalPaidCollections > 0 ? `${((cardTotal / totalPaidCollections) * 100).toFixed(1)}%` : '0%'
        ],
        ['Pending at Counter', pendingCount, Math.round(pendingTotal * 100) / 100, 'Awaiting Payment'],
        ['TOTAL CONFIRMED COLLECTIONS', cashCount + upiCount + cardCount, Math.round(totalPaidCollections * 100) / 100, '100.0%'],
        [],
        ['3. ORDER CHANNELS & FULFILLMENT BREAKDOWN'],
        ['Channel / Fulfillment Mode', 'Orders Count', 'Percentage (%)'],
        ['Counter POS Orders', posOrdersCount, `${((posOrdersCount / totalChannelOrders) * 100).toFixed(1)}%`],
        ['Customer Mobile QR Orders', qrOrdersCount, `${((qrOrdersCount / totalChannelOrders) * 100).toFixed(1)}%`],
        ['Dine-In Orders', dineInCount, `${((dineInCount / totalFulfillmentOrders) * 100).toFixed(1)}%`],
        ['Takeaway Orders', takeawayCount, `${((takeawayCount / totalFulfillmentOrders) * 100).toFixed(1)}%`],
        [],
        ['4. ADD-ON & UPSELL ATTACHMENT PERFORMANCE'],
        ['Add-on Attachment Rate', `${addonReport?.attachmentRate || 0}%`, 'Percentage', 'Share of orders with customizations'],
        ['Orders with Add-ons', addonReport?.ordersWithAddons || 0, 'Orders', 'Customized orders'],
        ['Total Add-on Revenue', addonReport?.totalAddonRevenue || 0, 'INR (₹)', 'Incremental revenue from modifiers'],
        ['Avg Add-on Spend / Order', addonReport?.averageAddonRevenuePerOrder || 0, 'INR (₹)', 'Add-on spend spread over all orders'],
        [],
        ['5. HOURLY RUSH HIGHLIGHTS'],
        ['Peak Rush Hour', hourlyReport?.peakHour ? formatHourWindow(hourlyReport.peakHour.hour) : 'N/A', '', 'Busiest trading hour'],
        ['Peak Hour Orders', hourlyReport?.peakHour?.orderCount || 0, 'Orders', 'Orders processed during peak hour'],
        ['Peak Hour Revenue', hourlyReport?.peakHour?.revenue || 0, 'INR (₹)', 'Sales collected during peak hour'],
        ['Peak Hour Avg Order Value', hourlyReport?.peakHour?.averageTicket || 0, 'INR (₹)', 'Average order value during peak rush'],
      ];

      const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
      wsSummary['!cols'] = autoFitCols(summaryRows);
      XLSX.utils.book_append_sheet(wb, wsSummary, 'Executive Summary');

      // 2. Daily Sales Sheet
      const salesRows: any[][] = [
        ['DAILY SALES & REVENUE TIMELINE'],
        ['Date Range:', dateRangeLabel],
        [],
        [
          'Date',
          'Total Orders',
          'Confirmed Orders',
          'Cancelled Orders',
          'Gross Sales (₹)',
          'Discounts (₹)',
          'Tax (₹)',
          'Net Sales (₹)',
          'Cash (₹)',
          'UPI (₹)',
          'Card (₹)',
          'POS Orders',
          'QR Orders',
          'Dine-In',
          'Takeaway'
        ],
      ];

      sortedDailySales.forEach((d) => {
        salesRows.push([
          d.date,
          Number(d.totalOrders) || 0,
          Number(d.confirmedOrders) || 0,
          Number(d.cancelledOrders) || 0,
          Math.round((Number(d.grossSales) || 0) * 100) / 100,
          Math.round((Number(d.totalDiscount) || 0) * 100) / 100,
          Math.round((Number(d.totalTax) || 0) * 100) / 100,
          Math.round((Number(d.netSales) || 0) * 100) / 100,
          Math.round((Number(d.cashCollections) || 0) * 100) / 100,
          Math.round((Number(d.upiCollections) || 0) * 100) / 100,
          Math.round((Number(d.cardCollections) || 0) * 100) / 100,
          Number(d.counterOrdersCount) || 0,
          Number(d.qrOrdersCount) || 0,
          Number(d.dineInOrdersCount) || 0,
          Number(d.takeawayOrdersCount) || 0
        ]);
      });

      salesRows.push([
        'TOTALS',
        totalOrdersVal,
        totalConfirmedVal,
        totalCancelledVal,
        Math.round(totalRevenueVal * 100) / 100,
        Math.round(totalDiscountVal * 100) / 100,
        Math.round(totalTaxVal * 100) / 100,
        Math.round(totalNetVal * 100) / 100,
        Math.round(totalCashVal * 100) / 100,
        Math.round(totalUpiVal * 100) / 100,
        Math.round(totalCardVal * 100) / 100,
        totalPosVal,
        totalQrVal,
        totalDineInVal,
        totalTakeawayVal
      ]);

      const wsSales = XLSX.utils.aoa_to_sheet(salesRows);
      wsSales['!cols'] = autoFitCols(salesRows);
      XLSX.utils.book_append_sheet(wb, wsSales, 'Daily Sales');

      // 3. Category Contribution Sheet
      const categoryRows: any[][] = [
        ['CATEGORY REVENUE CONTRIBUTION & PERFORMANCE'],
        ['Date Range:', dateRangeLabel],
        ['Total Category Revenue (₹):', categoryReport?.totalRevenue || 0],
        ['Total Quantity Sold:', categoryReport?.totalQuantity || 0],
        [],
        ['Rank', 'Category Name', 'Quantity Sold', 'Quantity Share (%)', 'Gross Sales (₹)', 'Revenue Share (%)', 'Avg Spend / Item (₹)'],
      ];

      (categoryReport?.categories || []).forEach((c, idx) => {
        const avgItemSpend = c.quantitySold > 0 ? Math.round((c.revenue / c.quantitySold) * 100) / 100 : 0;
        categoryRows.push([
          `#${idx + 1}`,
          c.categoryName,
          c.quantitySold,
          `${c.quantityPercentage}%`,
          c.revenue,
          `${c.revenuePercentage}%`,
          avgItemSpend
        ]);
      });

      categoryRows.push([
        'TOTALS',
        '-',
        categoryReport?.totalQuantity || 0,
        '100.0%',
        categoryReport?.totalRevenue || 0,
        '100.0%',
        (categoryReport?.totalQuantity || 0) > 0
          ? Math.round(((categoryReport?.totalRevenue || 0) / (categoryReport?.totalQuantity || 1)) * 100) / 100
          : 0
      ]);

      const wsCategory = XLSX.utils.aoa_to_sheet(categoryRows);
      wsCategory['!cols'] = autoFitCols(categoryRows);
      XLSX.utils.book_append_sheet(wb, wsCategory, 'Category Contribution');

      // 4. Payment Collections Sheet
      const paymentRows: any[][] = [
        ['PAYMENT AUDIT & COLLECTION BREAKDOWN'],
        ['Date Range:', dateRangeLabel],
        [],
        ['Payment Method', 'Status', 'Transactions', 'Total Amount (₹)', 'Revenue Share (%)'],
        [
          'Cash at Counter',
          'Settled',
          cashCount,
          Math.round(cashTotal * 100) / 100,
          totalPaidCollections > 0 ? `${((cashTotal / totalPaidCollections) * 100).toFixed(1)}%` : '0%'
        ],
        [
          'UPI / PhonePe Gateway',
          'Settled',
          upiCount,
          Math.round(upiTotal * 100) / 100,
          totalPaidCollections > 0 ? `${((upiTotal / totalPaidCollections) * 100).toFixed(1)}%` : '0%'
        ],
        [
          'Card',
          'Settled',
          cardCount,
          Math.round(cardTotal * 100) / 100,
          totalPaidCollections > 0 ? `${((cardTotal / totalPaidCollections) * 100).toFixed(1)}%` : '0%'
        ],
        ['Pending at Counter', pendingCount, Math.round(pendingTotal * 100) / 100, '-'],
        ['Refunded Payments', 'Reversed', '-', Math.round((paymentSummary?.refundedTotal || 0) * 100) / 100, '-'],
        [],
        ['TOTAL CONFIRMED REVENUE', '-', cashCount + upiCount + cardCount, Math.round(totalPaidCollections * 100) / 100, '100.0%']
      ];

      const wsPayment = XLSX.utils.aoa_to_sheet(paymentRows);
      wsPayment['!cols'] = autoFitCols(paymentRows);
      XLSX.utils.book_append_sheet(wb, wsPayment, 'Payment Collections');

      // 5. Channels & Fulfillment Sheet
      const channelRows: any[][] = [
        ['ORDER CHANNELS & FULFILLMENT BREAKDOWN'],
        ['Date Range:', dateRangeLabel],
        [],
        ['Channel / Fulfillment Mode', 'Orders Count', 'Percentage (%)'],
        ['Counter POS Orders', posOrdersCount, `${((posOrdersCount / totalChannelOrders) * 100).toFixed(1)}%`],
        ['Customer Mobile QR Orders', qrOrdersCount, `${((qrOrdersCount / totalChannelOrders) * 100).toFixed(1)}%`],
        ['Dine-In Orders', dineInCount, `${((dineInCount / totalFulfillmentOrders) * 100).toFixed(1)}%`],
        ['Takeaway Orders', takeawayCount, `${((takeawayCount / totalFulfillmentOrders) * 100).toFixed(1)}%`],
      ];

      const wsChannels = XLSX.utils.aoa_to_sheet(channelRows);
      wsChannels['!cols'] = autoFitCols(channelRows);
      XLSX.utils.book_append_sheet(wb, wsChannels, 'Order Channels');

      // 6. Add-on & Upsells Sheet
      const addonRows: any[][] = [
        ['ADD-ON & UPSELL ATTACHMENT ANALYTICS'],
        ['Date Range:', dateRangeLabel],
        ['Attachment Rate:', `${addonReport?.attachmentRate || 0}%`],
        ['Customized Orders:', `${addonReport?.ordersWithAddons || 0} / ${addonReport?.totalOrders || 0}`],
        ['Total Add-on Revenue (₹):', addonReport?.totalAddonRevenue || 0],
        ['Avg Add-on Spend / Order (₹):', addonReport?.averageAddonRevenuePerOrder || 0],
        [],
        ['Rank', 'Modifier Option Name', 'Modifier Group', 'Times Added', 'Total Revenue (₹)', 'Avg Unit Price (₹)', 'Share of Add-on Sales (%)'],
      ];

      const totalAddonRev = addonReport?.totalAddonRevenue || 0;
      (addonReport?.topAddons || []).forEach((a, idx) => {
        const unitPrice = a.count > 0 ? Math.round((a.revenue / a.count) * 100) / 100 : 0;
        const share = totalAddonRev > 0 ? `${((a.revenue / totalAddonRev) * 100).toFixed(1)}%` : '0%';
        addonRows.push([
          `#${idx + 1}`,
          a.optionName,
          a.groupName,
          a.count,
          a.revenue,
          unitPrice,
          share
        ]);
      });

      const wsAddon = XLSX.utils.aoa_to_sheet(addonRows);
      wsAddon['!cols'] = autoFitCols(addonRows);
      XLSX.utils.book_append_sheet(wb, wsAddon, 'Add-on Upsells');

      // 7. Top Selling Items Sheet
      const itemsRows: any[][] = [
        ['MENU ITEM PERFORMANCE & SALES RANKING'],
        ['Date Range:', dateRangeLabel],
        [],
        ['Rank', 'Item Name', 'Category', 'Quantity Sold', 'Total Revenue (₹)', 'Average Selling Price (₹)'],
      ];

      let sumItemsQty = 0;
      let sumItemsRevenue = 0;

      topItems.forEach((item, idx) => {
        const qty = Number(item.quantitySold) || 0;
        const rev = Number(item.revenue) || 0;
        sumItemsQty += qty;
        sumItemsRevenue += rev;
        const avgPrice = qty > 0 ? Math.round((rev / qty) * 100) / 100 : 0;

        itemsRows.push([
          `#${idx + 1}`,
          item.name,
          item.categoryName || 'General',
          qty,
          Math.round(rev * 100) / 100,
          avgPrice
        ]);
      });

      itemsRows.push([
        'TOTALS',
        '-',
        '-',
        sumItemsQty,
        Math.round(sumItemsRevenue * 100) / 100,
        sumItemsQty > 0 ? Math.round((sumItemsRevenue / sumItemsQty) * 100) / 100 : 0
      ]);

      const wsItems = XLSX.utils.aoa_to_sheet(itemsRows);
      wsItems['!cols'] = autoFitCols(itemsRows);
      XLSX.utils.book_append_sheet(wb, wsItems, 'Top Selling Items');

      // 8. Staff Shift Performance Sheet
      const staffRows: any[][] = [
        ['CASHIER & STAFF SHIFT PERFORMANCE AUDIT'],
        ['Date Range:', dateRangeLabel],
        ['Total Store Revenue (₹):', staffReport?.totalStoreRevenue || 0],
        ['Total Staff Members / Terminals:', staffReport?.staffCount || 0],
        [],
        [
          'Staff Member',
          'Role',
          'Email',
          'Orders Processed',
          'Total Sales (₹)',
          'Revenue Share (%)',
          'Cash Sales (₹)',
          'Cash Payments',
          'UPI Sales (₹)',
          'UPI Payments',
          'Card Sales (₹)',
          'Card Payments',
          'Avg Order Value (₹)'
        ],
      ];

      (staffReport?.staff || []).forEach((s) => {
        staffRows.push([
          s.cashierName,
          s.role,
          s.email,
          s.totalOrders,
          s.totalRevenue,
          `${s.revenuePercentage}%`,
          s.cashRevenue,
          s.cashCount,
          s.upiRevenue,
          s.upiCount,
          s.cardRevenue,
          s.cardCount,
          s.averageOrderValue
        ]);
      });

      const wsStaff = XLSX.utils.aoa_to_sheet(staffRows);
      wsStaff['!cols'] = autoFitCols(staffRows);
      XLSX.utils.book_append_sheet(wb, wsStaff, 'Staff Performance');

      // 8. Branch Wise Revenue Breakdown Sheet (Only included for Super Admin in consolidated scope)
      if (showBranchWiseRevenue && branchStatsList.length > 0) {
        const branchRows: any[][] = [
          ['BRANCH WISE REVENUE BREAKDOWN'],
          ['Date Range:', dateRangeLabel],
          ['Total Organization Revenue:', totalBranchRevenue],
          ['Total Orders Handled:', branchComparison?.totalCompanyOrders || 0],
          [],
          [
            'Branch Location',
            'Status',
            'Orders Fulfilled',
            'Gross Sales (₹)',
            'Revenue Share %',
            'Cash Sales (₹)',
            'UPI Sales (₹)',
            'Card Sales (₹)',
            'Avg Order Value (₹)',
            'Address'
          ],
        ];

        branchStatsList.forEach((b) => {
          branchRows.push([
            b.name,
            b.isActive ? 'Active' : 'Inactive',
            b.ordersCount,
            b.grossRevenue,
            `${b.revenueContributionPct}%`,
            b.cashRevenue,
            b.upiRevenue,
            b.cardRevenue,
            b.averageOrderValue,
            b.address || ''
          ]);
        });

        const wsBranch = XLSX.utils.aoa_to_sheet(branchRows);
        wsBranch['!cols'] = autoFitCols(branchRows);
        XLSX.utils.book_append_sheet(wb, wsBranch, 'Branch Revenue');
      }

      // 9. Hourly Rush Breakdown Sheet (Placed at the end of the workbook)
      const hourlyRows: any[][] = [
        ['HOURLY RUSH BREAKDOWN & TIMELINE'],
        ['Date Range:', dateRangeLabel],
        ['Total Orders Analyzed:', hourlyReport?.totalOrders || 0],
        ['Peak Hour Window:', hourlyReport?.peakHour ? formatHourWindow(hourlyReport.peakHour.hour) : 'None'],
        [],
        ['Hour', 'Time Window', 'Order Count', 'Gross Sales (₹)', 'Average Order Value (₹)', 'Peak Hour?'],
      ];

      (hourlyReport?.hourlyTimeline || []).forEach((h) => {
        const isPeak = hourlyReport?.peakHour?.hour === h.hour && h.orderCount > 0;
        hourlyRows.push([
          h.hour,
          formatHourWindow(h.hour),
          h.orderCount,
          h.revenue,
          h.averageTicket,
          isPeak ? 'YES (PEAK RUSH)' : ''
        ]);
      });

      const wsHourly = XLSX.utils.aoa_to_sheet(hourlyRows);
      wsHourly['!cols'] = autoFitCols(hourlyRows);
      XLSX.utils.book_append_sheet(wb, wsHourly, 'Hourly Rush');

      // Generate clean filename and trigger download
      const cleanDateStr = (selectedPreset || (startDate && endDate ? `${startDate}_to_${endDate}` : 'all_time')).replace(
        /[^a-zA-Z0-9_-]/g,
        '_'
      );
      const tabPrefix =
        activeTab === 'all'
          ? 'Overall_Master'
          : activeTab === 'others'
          ? `Others_${othersSubTab.toUpperCase()}`
          : activeTab.toUpperCase();
      const filename = `Business_Report_${tabPrefix}_${cleanDateStr}_${formatLocalDate(new Date())}.xlsx`;

      try {
        XLSX.writeFile(wb, filename);
      } catch {
        const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([wbout], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }

      toast.success('Excel report downloaded successfully!');
    } catch (err) {
      console.error('Export Excel failed:', err);
      toast.error('Failed to export Excel report');
    }
  };

  // Export to CSV with UTF-8 BOM, report headers, and totals
  const handleExportCSV = () => {
    let csvContent = '\uFEFF' + 'Branch,' + csvText(reportBranch) + '\n'; // UTF-8 BOM so Excel opens CSV without encoding issues
    const dateRangeLabel = getDateRangeLabel();
    const tabPrefix =
      activeTab === 'all'
        ? 'Overall_Master'
        : activeTab === 'others'
        ? `Others_${othersSubTab.toUpperCase()}`
        : activeTab;
    const filename = `report_${tabPrefix}_${(selectedPreset || 'custom').replace(/[^a-zA-Z0-9_-]/g, '_')}_${formatLocalDate(new Date())}.csv`;

    if (activeTab === 'all') {
      csvContent += '================================================================================\n';
      csvContent += 'RESTAURANT MANAGEMENT SYSTEM - MASTER BUSINESS ANALYTICS REPORT\n';
      csvContent += '================================================================================\n';
      csvContent += `Report Scope,"Overall (All 8 Analytics Categories)"\n`;
      csvContent += `Date Filter,"${dateRangeLabel}"\n`;
      csvContent += `Generated At,"${new Date().toLocaleString()}"\n\n`;

      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += '1. KEY FINANCIAL PERFORMANCE INDICATORS (KPIs)\n';
      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += 'Metric,Value,Unit\n';
      csvContent += `Total Gross Revenue,${totalRevenue.toFixed(2)},INR\n`;
      const totNet = dailySales.reduce((sum, d) => sum + (Number(d.netSales) || 0), 0);
      const totDiscounts = dailySales.reduce((sum, d) => sum + (Number(d.totalDiscount) || 0), 0);
      csvContent += `Total Net Sales,${totNet.toFixed(2)},INR\n`;
      csvContent += `Total GST / Tax Collected,${totalTax.toFixed(2)},INR\n`;
      csvContent += `Total Discounts Offered,${totDiscounts.toFixed(2)},INR\n`;
      csvContent += `Total Orders Processed,${totalOrders},Orders\n`;
      csvContent += `Average Order Value (AOV),${(totalOrders > 0 ? totalRevenue / totalOrders : 0).toFixed(2)},INR\n\n`;

      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += '2. PAYMENT COLLECTIONS RECONCILIATION\n';
      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += 'Payment Method,Status,Transaction Count,Total Amount (INR),Share of Revenue\n';
      const cashAmt = paymentSummary?.cashTotal || 0;
      const upiAmt = paymentSummary?.upiTotal || 0;
      const cardAmt = paymentSummary?.cardTotal || 0;
      const totalPaid = cashAmt + upiAmt + cardAmt;
      const cashShareStr = totalPaid > 0 ? `${((cashAmt / totalPaid) * 100).toFixed(1)}%` : '0%';
      const upiShareStr = totalPaid > 0 ? `${((upiAmt / totalPaid) * 100).toFixed(1)}%` : '0%';
      const cardShareStr = totalPaid > 0 ? `${((cardAmt / totalPaid) * 100).toFixed(1)}%` : '0%';
      csvContent += `Cash at Counter,Settled,${paymentSummary?.cashCount || 0},${cashAmt.toFixed(2)},${cashShareStr}\n`;
      csvContent += `UPI / PhonePe Gateway,Settled,${paymentSummary?.upiCount || 0},${upiAmt.toFixed(2)},${upiShareStr}\n`;
      csvContent += `Card,Settled,${paymentSummary?.cardCount || 0},${cardAmt.toFixed(2)},${cardShareStr}\n`;
      csvContent += `Pending at Counter,Unpaid,${paymentSummary?.pendingCount || 0},${(paymentSummary?.pendingTotal || 0).toFixed(2)},-\n`;
      csvContent += `Refunded Payments,Reversed,-,${(paymentSummary?.refundedTotal || 0).toFixed(2)},-\n`;
      csvContent += `TOTAL CONFIRMED REVENUE,-,${(paymentSummary?.cashCount || 0) + (paymentSummary?.upiCount || 0) + (paymentSummary?.cardCount || 0)},${totalPaid.toFixed(2)},100.0%\n\n`;

      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += '3. TOP SELLING MENU ITEMS\n';
      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += 'Rank,Item Name,Category,Quantity Sold,Total Revenue (INR),Avg Price (INR)\n';
      let sumQty = 0;
      let sumRev = 0;
      topItems.forEach((item, idx) => {
        const qty = item.quantitySold || 0;
        const rev = item.revenue || 0;
        sumQty += qty;
        sumRev += rev;
        const avg = qty > 0 ? (rev / qty).toFixed(2) : '0';
        csvContent += `${idx + 1},${csvText(item.name)},${csvText(item.categoryName || '')},${qty},${rev.toFixed(2)},${avg}\n`;
      });
      csvContent += `"TOTALS",-,-,${sumQty},${sumRev.toFixed(2)},${sumQty > 0 ? (sumRev / sumQty).toFixed(2) : '0'}\n\n`;

      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += '4. ADD-ON & UPSELL ATTACHMENT ANALYTICS\n';
      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += `Add-on Attachment Rate,${addonReport?.attachmentRate || 0}%\n`;
      csvContent += `Customized Orders,${addonReport?.ordersWithAddons || 0} of ${addonReport?.totalOrders || 0}\n`;
      csvContent += `Total Add-on Revenue,${(addonReport?.totalAddonRevenue || 0).toFixed(2)},INR\n`;
      csvContent += 'Rank,Modifier Option,Modifier Group,Times Added,Total Revenue (INR)\n';
      (addonReport?.topAddons || []).forEach((a, idx) => {
        csvContent += `${idx + 1},${csvText(a.optionName)},${csvText(a.groupName)},${a.count},${a.revenue.toFixed(2)}\n`;
      });
      csvContent += '\n';

      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += '5. CASHIER & STAFF SHIFT PERFORMANCE\n';
      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += 'Staff Member,Role,Email,Orders Processed,Total Revenue (INR),Revenue Share,Cash (INR),UPI (INR),Card (INR),AOV (INR)\n';
      (staffReport?.staff || []).forEach((s) => {
        csvContent += `${csvText(s.cashierName)},${s.role},${csvText(s.email)},${s.totalOrders},${s.totalRevenue.toFixed(2)},${s.revenuePercentage}%,${s.cashRevenue.toFixed(2)},${s.upiRevenue.toFixed(2)},${s.cardRevenue.toFixed(2)},${s.averageOrderValue.toFixed(2)}\n`;
      });
      csvContent += '\n';

      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += '6. CATEGORY REVENUE CONTRIBUTION (OTHERS)\n';
      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += 'Rank,Category Name,Quantity Sold,Quantity Share,Gross Sales (INR),Revenue Share\n';
      (categoryReport?.categories || []).forEach((c, idx) => {
        csvContent += `${idx + 1},${csvText(c.categoryName)},${c.quantitySold},${c.quantityPercentage}%,${c.revenue.toFixed(2)},${c.revenuePercentage}%\n`;
      });
      csvContent += `"TOTALS",-,${categoryReport?.totalQuantity || 0},100.0%,${(categoryReport?.totalRevenue || 0).toFixed(2)},100.0%\n\n`;

      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += '7. ORDER CHANNELS & FULFILLMENT BREAKDOWN (OTHERS)\n';
      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += 'Channel / Fulfillment Mode,Order Count,Percentage\n';
      const posCount = orderSummary?.posOrders || 0;
      const qrCount = orderSummary?.qrOrders || 0;
      const dineInCount = orderSummary?.dineInOrders || 0;
      const takeawayCount = orderSummary?.takeawayOrders || 0;
      const totChannels = posCount + qrCount || totalOrders || 1;
      const totFulfillment = dineInCount + takeawayCount || totalOrders || 1;
      csvContent += `Counter POS,${posCount},${((posCount / totChannels) * 100).toFixed(1)}%\n`;
      csvContent += `Customer Mobile QR,${qrCount},${((qrCount / totChannels) * 100).toFixed(1)}%\n`;
      csvContent += `Dine-In,${dineInCount},${((dineInCount / totFulfillment) * 100).toFixed(1)}%\n`;
      csvContent += `Takeaway,${takeawayCount},${((takeawayCount / totFulfillment) * 100).toFixed(1)}%\n\n`;

      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += '8. HOURLY RUSH BREAKDOWN (OTHERS)\n';
      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += `Peak Rush Hour,"${hourlyReport?.peakHour ? formatHourWindow(hourlyReport.peakHour.hour) : 'N/A'}"\n`;
      csvContent += `Peak Rush Orders,${hourlyReport?.peakHour?.orderCount || 0}\n`;
      csvContent += `Peak Rush Revenue,${(hourlyReport?.peakHour?.revenue || 0).toFixed(2)},INR\n`;
      csvContent += 'Hour,Time Window,Order Count,Gross Sales (INR),Average Order Value (INR)\n';
      (hourlyReport?.hourlyTimeline || []).forEach((h) => {
        csvContent += `${h.hour},"${formatHourWindow(h.hour)}",${h.orderCount},${h.revenue.toFixed(2)},${h.averageTicket.toFixed(2)}\n`;
      });
    } else if (activeTab === 'sales') {
      csvContent += `BUSINESS REPORT - DAILY SALES & REVENUE\n`;
      csvContent += `Date Filter,"${dateRangeLabel}"\n`;
      csvContent += `Generated At,"${new Date().toLocaleString()}"\n\n`;
      csvContent += 'Date,Total Orders,Confirmed Orders,Cancelled Orders,Gross Sales (INR),Discounts (INR),Tax (INR),Net Sales (INR),Cash Collections (INR),UPI Collections (INR),Card Collections (INR)\n';
      sortedDailySales.forEach((d) => {
        csvContent += `"${d.date}",${d.totalOrders},${d.confirmedOrders},${d.cancelledOrders},${d.grossSales},${d.totalDiscount || 0},${d.totalTax},${d.netSales},${d.cashCollections || 0},${d.upiCollections || 0},${d.cardCollections || 0}\n`;
      });
      const totGross = dailySales.reduce((sum, d) => sum + d.grossSales, 0);
      const totTaxVal = dailySales.reduce((sum, d) => sum + d.totalTax, 0);
      const totNetVal = dailySales.reduce((sum, d) => sum + d.netSales, 0);
      const totOrdersVal = dailySales.reduce((sum, d) => sum + d.totalOrders, 0);
      csvContent += `"TOTALS",${totOrdersVal},-,,,${totGross.toFixed(2)},-,${totTaxVal.toFixed(2)},${totNetVal.toFixed(2)},,\n`;
    } else if (activeTab === 'payments') {
      csvContent += `BUSINESS REPORT - PAYMENT COLLECTIONS\n`;
      csvContent += `Date Filter,"${dateRangeLabel}"\n`;
      csvContent += `Generated At,"${new Date().toLocaleString()}"\n\n`;
      csvContent += 'Payment Method,Status,Transaction Count,Total Amount (INR)\n';
      csvContent += `Cash at Counter,Completed,${paymentSummary?.cashCount || 0},${(paymentSummary?.cashTotal || 0).toFixed(2)}\n`;
      csvContent += `UPI / PhonePe,Completed,${paymentSummary?.upiCount || 0},${(paymentSummary?.upiTotal || 0).toFixed(2)}\n`;
      csvContent += `Card,Completed,${paymentSummary?.cardCount || 0},${(paymentSummary?.cardTotal || 0).toFixed(2)}\n`;
      csvContent += `Pending Payment,Pending,${paymentSummary?.pendingCount || 0},${(paymentSummary?.pendingTotal || 0).toFixed(2)}\n`;
    } else if (activeTab === 'addons') {
      csvContent += `BUSINESS REPORT - ADD-ON & UPSELL ANALYTICS\n`;
      csvContent += `Date Filter,"${dateRangeLabel}"\n`;
      csvContent += `Attachment Rate,${addonReport?.attachmentRate || 0}%\n`;
      csvContent += `Customized Orders,${addonReport?.ordersWithAddons || 0} of ${addonReport?.totalOrders || 0}\n`;
      csvContent += `Total Add-on Revenue,${(addonReport?.totalAddonRevenue || 0).toFixed(2)},INR\n\n`;
      csvContent += 'Rank,Modifier Option,Modifier Group,Times Added,Total Revenue (INR)\n';
      (addonReport?.topAddons || []).forEach((a, idx) => {
        csvContent += `${idx + 1},${csvText(a.optionName)},${csvText(a.groupName)},${a.count},${a.revenue.toFixed(2)}\n`;
      });
    } else if (activeTab === 'items') {
      csvContent += `BUSINESS REPORT - POPULAR ITEMS\n`;
      csvContent += `Date Filter,"${dateRangeLabel}"\n`;
      csvContent += `Generated At,"${new Date().toLocaleString()}"\n\n`;
      csvContent += 'Rank,Item Name,Category,Quantity Sold,Total Revenue (INR),Avg Price (INR)\n';
      topItems.forEach((item, idx) => {
        const qty = item.quantitySold || 0;
        const rev = item.revenue || 0;
        const avg = qty > 0 ? (rev / qty).toFixed(2) : '0';
        csvContent += `${idx + 1},${csvText(item.name)},${csvText(item.categoryName || '')},${qty},${rev.toFixed(2)},${avg}\n`;
      });
    } else if (activeTab === 'staff') {
      csvContent += `BUSINESS REPORT - CASHIER & STAFF SHIFT PERFORMANCE\n`;
      csvContent += `Date Filter,"${dateRangeLabel}"\n`;
      csvContent += `Total Store Revenue,${(staffReport?.totalStoreRevenue || 0).toFixed(2)},INR\n\n`;
      csvContent += 'Staff Member,Role,Email,Orders Processed,Total Revenue (INR),Revenue Share,Cash (INR),UPI (INR),Card (INR),AOV (INR)\n';
      (staffReport?.staff || []).forEach((s) => {
        csvContent += `${csvText(s.cashierName)},${s.role},${csvText(s.email)},${s.totalOrders},${s.totalRevenue.toFixed(2)},${s.revenuePercentage}%,${s.cashRevenue.toFixed(2)},${s.upiRevenue.toFixed(2)},${s.cardRevenue.toFixed(2)},${s.averageOrderValue.toFixed(2)}\n`;
      });
    } else if (activeTab === 'others') {
      csvContent += `BUSINESS REPORT - OTHERS (${othersSubTab.toUpperCase()})\n`;
      csvContent += `Date Filter,"${dateRangeLabel}"\n`;
      csvContent += `Generated At,"${new Date().toLocaleString()}"\n\n`;

      if (othersSubTab === 'all' || othersSubTab === 'categories') {
        csvContent += '--- 1. CATEGORY REVENUE CONTRIBUTION ---\n';
        csvContent += 'Rank,Category Name,Quantity Sold,Quantity Share,Gross Sales (INR),Revenue Share\n';
        (categoryReport?.categories || []).forEach((c, idx) => {
          csvContent += `${idx + 1},${csvText(c.categoryName)},${c.quantitySold},${c.quantityPercentage}%,${c.revenue.toFixed(2)},${c.revenuePercentage}%\n`;
        });
        csvContent += `"TOTALS",-,${categoryReport?.totalQuantity || 0},100.0%,${(categoryReport?.totalRevenue || 0).toFixed(2)},100.0%\n\n`;
      }

      if (othersSubTab === 'all' || othersSubTab === 'orders') {
        csvContent += '--- 2. ORDER CHANNELS & FULFILLMENT BREAKDOWN ---\n';
        csvContent += 'Channel / Fulfillment,Order Count\n';
        csvContent += `Counter POS,${orderSummary?.posOrders || 0}\n`;
        csvContent += `Customer QR,${orderSummary?.qrOrders || 0}\n`;
        csvContent += `Dine-In,${orderSummary?.dineInOrders || 0}\n`;
        csvContent += `Takeaway,${orderSummary?.takeawayOrders || 0}\n\n`;
      }

      if (othersSubTab === 'all' || othersSubTab === 'hourly') {
        csvContent += '--- 3. HOURLY RUSH BREAKDOWN ---\n';
        csvContent += `Peak Rush Hour,"${hourlyReport?.peakHour ? formatHourWindow(hourlyReport.peakHour.hour) : 'N/A'}"\n`;
        csvContent += `Peak Rush Orders,${hourlyReport?.peakHour?.orderCount || 0}\n`;
        csvContent += `Peak Rush Revenue,${(hourlyReport?.peakHour?.revenue || 0).toFixed(2)},INR\n\n`;
        csvContent += 'Hour,Time Window,Order Count,Gross Sales (INR),Average Order Value (INR)\n';
        (hourlyReport?.hourlyTimeline || []).forEach((h) => {
          csvContent += `${h.hour},"${formatHourWindow(h.hour)}",${h.orderCount},${h.revenue.toFixed(2)},${h.averageTicket.toFixed(2)}\n`;
        });
      }
    }

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('CSV downloaded successfully!');
  };

  // --- Graph & Section Skeletons (Shown only when data is actively loading) ---
  const renderSalesSectionSkeleton = () => (
    <div className="space-y-6 animate-pulse">
      <Card>
        <CardHeader>
          <div className="h-5 w-52 bg-[#EAD8C0]/80 rounded-md" />
        </CardHeader>
        <CardBody>
          <div className="h-72 w-full flex items-end justify-between gap-3 pt-8 pb-3 px-4 border-b border-[#EAD8C0]/60">
            {[40, 65, 30, 80, 55, 95, 70, 45, 85, 35].map((pct, idx) => (
              <div key={idx} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                <div
                  className="w-full bg-[#EAD8C0]/70 rounded-t-lg transition-all"
                  style={{ height: `${pct}%` }}
                />
                <div className="h-2.5 w-7 bg-[#EAD8C0]/60 rounded" />
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <div className="h-5 w-48 bg-[#EAD8C0]/80 rounded-md" />
        </CardHeader>
        <CardBody className="p-4 space-y-3">
          <div className="h-8 bg-[#FAF4F2] rounded-lg w-full" />
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-7 bg-[#EAD8C0]/30 rounded w-full" />
          ))}
        </CardBody>
      </Card>
    </div>
  );

  const renderPaymentsSectionSkeleton = () => (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1">
          <CardHeader>
            <div className="h-5 w-44 bg-[#EAD8C0]/80 rounded-md" />
          </CardHeader>
          <CardBody className="flex items-center justify-center p-8">
            <div className="w-48 h-48 rounded-full border-[20px] border-[#EAD8C0]/60 flex items-center justify-center">
              <div className="w-16 h-3 bg-[#EAD8C0]/50 rounded" />
            </div>
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="h-5 w-48 bg-[#EAD8C0]/80 rounded-md" />
          </CardHeader>
          <CardBody className="p-4 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 bg-[#FAF4F2] rounded-xl p-3 flex justify-between items-center">
                <div className="h-4 w-32 bg-[#EAD8C0]/70 rounded" />
                <div className="h-5 w-24 bg-[#EAD8C0]/80 rounded" />
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );

  const renderItemsSectionSkeleton = () => (
    <Card className="animate-pulse">
      <CardHeader>
        <div className="h-5 w-52 bg-[#EAD8C0]/80 rounded-md" />
      </CardHeader>
      <CardBody className="p-4 space-y-3">
        <div className="h-8 bg-[#FAF4F2] rounded-lg w-full" />
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-10 bg-[#EAD8C0]/20 rounded-lg flex items-center justify-between px-3">
            <div className="h-4 w-44 bg-[#EAD8C0]/60 rounded" />
            <div className="h-4 w-20 bg-[#EAD8C0]/60 rounded" />
          </div>
        ))}
      </CardBody>
    </Card>
  );

  const renderAddonSectionSkeleton = () => (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="p-5 rounded-2xl bg-[#FDF6EC] border border-[#EAD8C0] space-y-2">
            <div className="h-3 w-28 bg-[#EAD8C0]/60 rounded" />
            <div className="h-6 w-32 bg-[#EAD8C0]/80 rounded" />
          </div>
        ))}
      </div>
      <Card>
        <CardHeader>
          <div className="h-5 w-44 bg-[#EAD8C0]/80 rounded-md" />
        </CardHeader>
        <CardBody className="p-4 space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-8 bg-[#EAD8C0]/20 rounded" />
          ))}
        </CardBody>
      </Card>
    </div>
  );

  const renderStaffSectionSkeleton = () => (
    <Card className="animate-pulse">
      <CardHeader>
        <div className="h-5 w-52 bg-[#EAD8C0]/80 rounded-md" />
      </CardHeader>
      <CardBody className="p-4 space-y-3">
        <div className="h-8 bg-[#FAF4F2] rounded-lg w-full" />
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-10 bg-[#EAD8C0]/20 rounded" />
        ))}
      </CardBody>
    </Card>
  );

  const renderOthersSectionSkeleton = () => (
    <div className="space-y-6 animate-pulse">
      <Card>
        <CardHeader>
          <div className="h-5 w-56 bg-[#EAD8C0]/80 rounded-md" />
        </CardHeader>
        <CardBody className="p-6 flex items-center justify-center">
          <div className="w-52 h-52 rounded-full border-[20px] border-[#EAD8C0]/60 flex items-center justify-center">
            <div className="w-16 h-3 bg-[#EAD8C0]/50 rounded" />
          </div>
        </CardBody>
      </Card>
    </div>
  );

  const renderOverallSkeleton = () => (
    <div className="space-y-10">
      {/* Section 1: Sales & Revenue */}
      <div className="space-y-4">
        <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
          <div className="w-6 h-6 rounded-lg bg-[#3A0A0F]/20 text-transparent flex items-center justify-center text-xs shrink-0 animate-pulse">
            1
          </div>
          <div className="space-y-1.5 animate-pulse">
            <div className="h-4 w-48 bg-[#EAD8C0]/80 rounded" />
            <div className="h-3 w-72 bg-[#EAD8C0]/40 rounded" />
          </div>
        </div>
        {renderSalesSectionSkeleton()}
      </div>

      {/* Section 2: Payments */}
      <div className="space-y-4">
        <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
          <div className="w-6 h-6 rounded-lg bg-[#3A0A0F]/20 text-transparent flex items-center justify-center text-xs shrink-0 animate-pulse">
            2
          </div>
          <div className="space-y-1.5 animate-pulse">
            <div className="h-4 w-56 bg-[#EAD8C0]/80 rounded" />
            <div className="h-3 w-64 bg-[#EAD8C0]/40 rounded" />
          </div>
        </div>
        {renderPaymentsSectionSkeleton()}
      </div>
    </div>
  );

  // Section 1: Sales & Revenue
  const renderSalesSection = () => (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Daily Gross Revenue Trend</CardTitle>
        </CardHeader>
        <CardBody>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={salesChartData} margin={{ top: 24, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip formatter={(val: any) => [formatCurrency(Number(val)), 'Sales']} />
                <Bar dataKey="sales" fill="#3A0A0F" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardBody>
      </Card>

      {/* Daily Table */}
      <Card>
        <CardHeader>
          <CardTitle>Daily Sales Summary Table</CardTitle>
        </CardHeader>
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF4F2] border-b border-[#EAD8C0] text-[#3A0A0F] uppercase font-bold">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Orders</th>
                  <th className="py-3 px-4">Gross Sales</th>
                  <th className="py-3 px-4">Discounts</th>
                  <th className="py-3 px-4">Tax</th>
                  <th className="py-3 px-4">Net Collections</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAD8C0]/60">
                {sortedDailySales.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[#6B4F48]">
                      No daily sales records found for this period
                    </td>
                  </tr>
                ) : (
                  sortedDailySales.map((d, idx) => (
                    <tr key={idx} className="hover:bg-[#FAF4F2]">
                      <td className="py-3 px-4 font-semibold text-[#3A0A0F]">{formatDate(d.date)}</td>
                      <td className="py-3 px-4 text-[#3A0A0F]">{d.totalOrders}</td>
                      <td className="py-3 px-4 font-bold text-[#3A0A0F]">{formatCurrency(d.grossSales)}</td>
                      <td className="py-3 px-4 text-[#6B4F48]">{formatCurrency(d.totalDiscount)}</td>
                      <td className="py-3 px-4 text-[#6B4F48]">{formatCurrency(d.totalTax)}</td>
                      <td className="py-3 px-4 font-bold text-[#3A0A0F]">{formatCurrency(d.netSales)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {sortedDailySales.length > 0 && (
                <tfoot className="bg-[#FAF4F2] border-t-2 border-[#EAD8C0] text-[#3A0A0F] font-bold">
                  <tr>
                    <td className="py-3 px-4 font-black">TOTALS</td>
                    <td className="py-3 px-4">{totalOrders}</td>
                    <td className="py-3 px-4 font-black">{formatCurrency(totalRevenue)}</td>
                    <td className="py-3 px-4 text-[#6B4F48]">
                      {formatCurrency(sortedDailySales.reduce((sum: number, d: DailySalesReport) => sum + (d.totalDiscount || 0), 0))}
                    </td>
                    <td className="py-3 px-4 text-[#6B4F48]">{formatCurrency(totalTax)}</td>
                    <td className="py-3 px-4 font-black">
                      {formatCurrency(sortedDailySales.reduce((sum: number, d: DailySalesReport) => sum + (d.netSales || 0), 0))}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );

  // Section: Category Revenue Contribution (in Others)
  const renderCategorySection = () => {
    const categories = categoryReport?.categories || [];
    const totalRev = categoryReport?.totalRevenue || 0;
    const totalQty = categoryReport?.totalQuantity || 0;

    const pieData = categories.map((c, i) => ({
      name: c.categoryName,
      value: c.revenue,
      color: CATEGORY_COLORS[i % CATEGORY_COLORS.length],
    }));

    return (
      <div className="space-y-6">
        {/* Top category stat cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0]">
            <p className="text-xs font-bold text-[#6B4F48] uppercase tracking-wider">Total Category Revenue</p>
            <p className="text-2xl font-black text-[#3A0A0F] mt-1">{formatCurrency(totalRev)}</p>
            <p className="text-xs text-[#6B4F48] mt-0.5">Across {categories.length} active categories</p>
          </div>
          <div className="p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0]">
            <p className="text-xs font-bold text-[#6B4F48] uppercase tracking-wider">Total Food Items Sold</p>
            <p className="text-2xl font-black text-[#3A0A0F] mt-1">{totalQty} Units</p>
            <p className="text-xs text-[#6B4F48] mt-0.5">Dishes and drinks served</p>
          </div>
          <div className="p-4 rounded-2xl bg-[#FDF6EC] border border-[#EAD8C0]">
            <p className="text-xs font-bold text-[#3A0A0F] uppercase tracking-wider">Top Revenue Generator</p>
            <p className="text-2xl font-black text-[#5B0F1B] mt-1">
              {categories[0]?.categoryName || 'None'}
            </p>
            <p className="text-xs text-[#6B4F48] mt-0.5">
              {categories[0]
                ? `${categories[0].revenuePercentage}% share (${formatCurrency(categories[0].revenue)})`
                : 'No data'}
            </p>
          </div>
        </div>

        {/* Visual Charts & Category Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Revenue Share Distribution</CardTitle>
            </CardHeader>
            <CardBody>
              <div className="h-64 w-full flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={80}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {pieData.map((entry, index) => (
                        <Cell key={`cat-cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: any) => [formatCurrency(Number(val)), 'Sales']} />
                    <Legend verticalAlign="bottom" height={36} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Category Performance Contribution</CardTitle>
            </CardHeader>
            <CardBody className="space-y-4">
              {categories.length === 0 ? (
                <p className="text-xs text-[#6B4F48] text-center py-8">No categories recorded in this period</p>
              ) : (
                categories.map((c, i) => (
                  <div key={c.categoryName} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-extrabold text-[#3A0A0F] flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full inline-block"
                          style={{ backgroundColor: CATEGORY_COLORS[i % CATEGORY_COLORS.length] }}
                        />
                        {c.categoryName}
                      </span>
                      <span className="font-black text-[#3A0A0F]">
                        {formatCurrency(c.revenue)}{' '}
                        <span className="font-semibold text-[#6B4F48]">({c.revenuePercentage}%)</span>
                      </span>
                    </div>
                    {/* Visual Progress Bar */}
                    <div className="w-full bg-[#EAD8C0]/40 rounded-full h-2">
                      <div
                        className="h-2 rounded-full transition-all"
                        style={{
                          width: `${Math.min(c.revenuePercentage, 100)}%`,
                          backgroundColor: CATEGORY_COLORS[i % CATEGORY_COLORS.length],
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-[#6B4F48]">
                      <span>{c.quantitySold} units sold</span>
                      <span>{c.quantityPercentage}% of total units</span>
                    </div>
                  </div>
                ))
              )}
            </CardBody>
          </Card>
        </div>

        {/* Detailed Table */}
        <Card>
          <CardHeader>
            <CardTitle>Category Contribution Summary Table</CardTitle>
          </CardHeader>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF4F2] border-b border-[#EAD8C0] text-[#3A0A0F] uppercase font-bold">
                  <tr>
                    <th className="py-3 px-4">Rank</th>
                    <th className="py-3 px-4">Category Name</th>
                    <th className="py-3 px-4">Units Sold</th>
                    <th className="py-3 px-4">Qty Share (%)</th>
                    <th className="py-3 px-4">Gross Revenue</th>
                    <th className="py-3 px-4">Revenue Share (%)</th>
                    <th className="py-3 px-4">Avg Spend / Unit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAD8C0]/60">
                  {categories.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-[#6B4F48]">
                        No category sales records found
                      </td>
                    </tr>
                  ) : (
                    categories.map((c, idx) => (
                      <tr key={c.categoryName} className="hover:bg-[#FAF4F2]">
                        <td className="py-3 px-4 font-bold text-[#6B4F48]">#{idx + 1}</td>
                        <td className="py-3 px-4 font-bold text-[#3A0A0F]">{c.categoryName}</td>
                        <td className="py-3 px-4 font-semibold text-[#3A0A0F]">{c.quantitySold}</td>
                        <td className="py-3 px-4 text-[#6B4F48]">{c.quantityPercentage}%</td>
                        <td className="py-3 px-4 font-extrabold text-[#3A0A0F]">{formatCurrency(c.revenue)}</td>
                        <td className="py-3 px-4 font-black text-[#5B0F1B]">{c.revenuePercentage}%</td>
                        <td className="py-3 px-4 text-[#6B4F48]">
                          {c.quantitySold > 0 ? formatCurrency(c.revenue / c.quantitySold) : '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {categories.length > 0 && (
                  <tfoot className="bg-[#FAF4F2] border-t-2 border-[#EAD8C0] text-[#3A0A0F] font-bold">
                    <tr>
                      <td className="py-3 px-4 font-black" colSpan={2}>TOTALS</td>
                      <td className="py-3 px-4 font-black">{totalQty}</td>
                      <td className="py-3 px-4 font-black">100.0%</td>
                      <td className="py-3 px-4 font-black">{formatCurrency(totalRev)}</td>
                      <td className="py-3 px-4 font-black">100.0%</td>
                      <td className="py-3 px-4 text-[#6B4F48]">
                        {totalQty > 0 ? formatCurrency(totalRev / totalQty) : '-'}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </CardBody>
        </Card>
      </div>
    );
  };

  // Section 2: Payments
  const renderPaymentsSection = () => (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Payment Method Distribution</CardTitle>
        </CardHeader>
        <CardBody>
          <div className="h-64 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={paymentPieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={85}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {paymentPieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: any) => [formatCurrency(Number(val)), 'Amount']} />
                <Legend verticalAlign="bottom" height={36} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Collection Summary</CardTitle>
        </CardHeader>
        <CardBody className="space-y-4">
          <div className="p-4 bg-[#FAF4F2] rounded-2xl border border-[#EAD8C0] flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-[#3A0A0F] uppercase">Cash Collected at Counter</p>
              <p className="text-2xl font-black text-[#3A0A0F]">
                {formatCurrency(paymentSummary?.cashTotal || 0)}
              </p>
            </div>
            <span className="text-xs font-semibold text-[#3A0A0F] bg-[#EAD8C0] px-2 py-1 rounded-lg">
              {paymentSummary?.cashCount || 0} txn(s)
            </span>
          </div>

          <div className="p-4 bg-[#FDF6EC] rounded-2xl border border-[#EAD8C0] flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-[#3A0A0F] uppercase">UPI / Online Gateway (PhonePe)</p>
              <p className="text-2xl font-black text-[#5B0F1B]">
                {formatCurrency(paymentSummary?.upiTotal || 0)}
              </p>
            </div>
            <span className="text-xs font-semibold text-[#5B0F1B] bg-[#EAD8C0]/60 px-2 py-1 rounded-lg">
              {paymentSummary?.upiCount || 0} txn(s)
            </span>
          </div>
          <div className="p-4 bg-[#FDF6EC] rounded-2xl border border-[#EAD8C0] flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-[#3A0A0F] uppercase">Card</p>
              <p className="text-2xl font-black text-[#8C5638]">
                {formatCurrency(paymentSummary?.cardTotal || 0)}
              </p>
            </div>
            <span className="text-xs font-semibold text-[#8C5638] bg-[#EAD8C0]/60 px-2 py-1 rounded-lg">
              {paymentSummary?.cardCount || 0} txn(s)
            </span>
          </div>
        </CardBody>
      </Card>
    </div>
  );

  // Section: Orders & Channels (in Others)
  const renderOrdersSection = () => (
    <Card>
      <CardHeader>
        <CardTitle>Order Channels & Fulfillment Mode</CardTitle>
      </CardHeader>
      <CardBody>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] text-center">
            <p className="text-xs text-[#6B4F48] font-semibold uppercase">Counter POS</p>
            <p className="text-2xl font-black text-[#3A0A0F] mt-1">{orderSummary?.posOrders || 0}</p>
          </div>
          <div className="p-4 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] text-center">
            <p className="text-xs text-[#6B4F48] font-semibold uppercase">Customer QR</p>
            <p className="text-2xl font-black text-[#3A0A0F] mt-1">{orderSummary?.qrOrders || 0}</p>
          </div>
          <div className="p-4 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] text-center">
            <p className="text-xs text-[#6B4F48] font-semibold uppercase">Dine-In Orders</p>
            <p className="text-2xl font-black text-[#3A0A0F] mt-1">{orderSummary?.dineInOrders || 0}</p>
          </div>
          <div className="p-4 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] text-center">
            <p className="text-xs text-[#6B4F48] font-semibold uppercase">Takeaway Orders</p>
            <p className="text-2xl font-black text-[#3A0A0F] mt-1">{orderSummary?.takeawayOrders || 0}</p>
          </div>
        </div>
      </CardBody>
    </Card>
  );

  // Section 3: Add-on & Upsell Analytics
  const renderAddonSection = () => {
    const topAddons = addonReport?.topAddons || [];
    const totalAddonRev = addonReport?.totalAddonRevenue || 0;
    const attachRate = addonReport?.attachmentRate || 0;

    return (
      <div className="space-y-6">
        {/* Stat Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-[#FDF6EC] border border-[#EAD8C0]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#3A0A0F] uppercase">Add-on Attachment Rate</p>
              <Sparkles className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-3xl font-black text-[#3A0A0F] mt-1">{attachRate}%</p>
            <p className="text-xs text-[#6B4F48] mt-0.5">
              {addonReport?.ordersWithAddons || 0} of {addonReport?.totalOrders || 0} orders had customizations
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#6B4F48] uppercase">Total Add-on Revenue</p>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-3xl font-black text-[#3A0A0F] mt-1">{formatCurrency(totalAddonRev)}</p>
            <p className="text-xs text-[#6B4F48] mt-0.5">Direct incremental upsell revenue</p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#6B4F48] uppercase">Avg Add-on Spend / Order</p>
              <ShoppingBag className="w-4 h-4 text-blue-600" />
            </div>
            <p className="text-3xl font-black text-[#3A0A0F] mt-1">
              {formatCurrency(addonReport?.averageAddonRevenuePerOrder || 0)}
            </p>
            <p className="text-xs text-[#6B4F48] mt-0.5">Across all settled orders</p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#6B4F48] uppercase">Top Add-on Option</p>
              <Award className="w-4 h-4 text-purple-600" />
            </div>
            <p className="text-xl font-black text-[#5B0F1B] mt-1 truncate">
              {topAddons[0]?.optionName || 'None'}
            </p>
            <p className="text-xs text-[#6B4F48] mt-0.5">
              {topAddons[0]
                ? `${topAddons[0].count} times ordered (${formatCurrency(topAddons[0].revenue)})`
                : 'No add-ons selected'}
            </p>
          </div>
        </div>

        {/* Top Add-ons Table */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Top Add-on Options & Modifier Ranking</CardTitle>
              <span className="text-xs font-semibold text-[#6B4F48]">
                {topAddons.length} modifier option(s) ordered
              </span>
            </div>
          </CardHeader>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF4F2] border-b border-[#EAD8C0] text-[#3A0A0F] uppercase font-bold">
                  <tr>
                    <th className="py-3 px-4">Rank</th>
                    <th className="py-3 px-4">Add-on Option</th>
                    <th className="py-3 px-4">Modifier Group</th>
                    <th className="py-3 px-4">Times Added</th>
                    <th className="py-3 px-4">Avg Unit Price</th>
                    <th className="py-3 px-4">Total Revenue</th>
                    <th className="py-3 px-4">Share of Add-ons</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAD8C0]/60">
                  {topAddons.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-[#6B4F48]">
                        No add-on options or customizations were ordered in this period
                      </td>
                    </tr>
                  ) : (
                    topAddons.map((addon, idx) => {
                      const unitPrice = addon.count > 0 ? addon.revenue / addon.count : 0;
                      const share = totalAddonRev > 0 ? ((addon.revenue / totalAddonRev) * 100).toFixed(1) : '0';

                      return (
                        <tr key={`${addon.groupName}-${addon.optionName}`} className="hover:bg-[#FAF4F2]">
                          <td className="py-3 px-4 font-bold text-[#6B4F48]">#{idx + 1}</td>
                          <td className="py-3 px-4 font-bold text-[#3A0A0F]">{addon.optionName}</td>
                          <td className="py-3 px-4 text-[#6B4F48]">
                            <span className="bg-[#EAD8C0]/50 text-[#3A0A0F] px-2 py-0.5 rounded-md text-[11px] font-semibold">
                              {addon.groupName}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#3A0A0F]">{addon.count}</td>
                          <td className="py-3 px-4 text-[#6B4F48]">{formatCurrency(unitPrice)}</td>
                          <td className="py-3 px-4 font-extrabold text-[#3A0A0F]">{formatCurrency(addon.revenue)}</td>
                          <td className="py-3 px-4 font-bold text-[#5B0F1B]">{share}%</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {topAddons.length > 0 && (
                  <tfoot className="bg-[#FAF4F2] border-t-2 border-[#EAD8C0] text-[#3A0A0F] font-bold">
                    <tr>
                      <td className="py-3 px-4 font-black" colSpan={3}>TOTALS</td>
                      <td className="py-3 px-4 font-black">
                        {topAddons.reduce((sum, a) => sum + a.count, 0)}
                      </td>
                      <td className="py-3 px-4 text-[#6B4F48]">-</td>
                      <td className="py-3 px-4 font-black">{formatCurrency(totalAddonRev)}</td>
                      <td className="py-3 px-4 font-black">100.0%</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </CardBody>
        </Card>
      </div>
    );
  };

  // Section 4: Popular Items
  const renderItemsSection = () => (
    <Card>
      <CardHeader>
        <CardTitle>Product Sales Performance</CardTitle>
      </CardHeader>
      <CardBody className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF4F2] border-b border-[#EAD8C0] text-[#3A0A0F] uppercase font-bold">
              <tr>
                <th className="py-3 px-4">Rank</th>
                <th className="py-3 px-4">Item Name</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Quantity Sold</th>
                <th className="py-3 px-4">Total Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAD8C0]/60">
              {topItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[#6B4F48]">
                    No item sales records found for this period
                  </td>
                </tr>
              ) : (
                topItems.map((item, idx) => (
                  <tr key={item.menuItemId || idx} className="hover:bg-[#FAF4F2]">
                    <td className="py-3 px-4 font-bold text-[#6B4F48]">#{idx + 1}</td>
                    <td className="py-3 px-4 font-bold text-[#3A0A0F]">{item.name}</td>
                    <td className="py-3 px-4 text-[#6B4F48]">{item.categoryName}</td>
                    <td className="py-3 px-4 font-semibold text-[#3A0A0F]">{item.quantitySold}</td>
                    <td className="py-3 px-4 font-extrabold text-[#3A0A0F]">
                      {formatCurrency(item.revenue)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {topItems.length > 0 && (
              <tfoot className="bg-[#FAF4F2] border-t-2 border-[#EAD8C0] text-[#3A0A0F] font-bold">
                <tr>
                  <td className="py-3 px-4 font-black" colSpan={3}>TOTALS</td>
                  <td className="py-3 px-4 font-black">
                    {topItems.reduce((sum, item) => sum + (item.quantitySold || 0), 0)}
                  </td>
                  <td className="py-3 px-4 font-black">
                    {formatCurrency(topItems.reduce((sum, item) => sum + (item.revenue || 0), 0))}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </CardBody>
    </Card>
  );

  // Section 5: Cashier & Staff Shift Performance
  const renderStaffSection = () => {
    const staffList = staffReport?.staff || [];
    const totalStaffRev = staffReport?.totalStoreRevenue || 0;
    const totalStaffOrders = staffReport?.totalOrders || 0;

    return (
      <div className="space-y-6">
        {/* Top Staff Highlights */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0]">
            <p className="text-xs font-bold text-[#6B4F48] uppercase tracking-wider">Active Staff & Terminals</p>
            <p className="text-2xl font-black text-[#3A0A0F] mt-1">{staffList.length}</p>
            <p className="text-xs text-[#6B4F48] mt-0.5">Operators and mobile QR terminals</p>
          </div>
          <div className="p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0]">
            <p className="text-xs font-bold text-[#6B4F48] uppercase tracking-wider">Total Sales Handled</p>
            <p className="text-2xl font-black text-[#3A0A0F] mt-1">{formatCurrency(totalStaffRev)}</p>
            <p className="text-xs text-[#6B4F48] mt-0.5">{totalStaffOrders} total settled orders</p>
          </div>
          <div className="p-4 rounded-2xl bg-[#FDF6EC] border border-[#EAD8C0]">
            <p className="text-xs font-bold text-[#3A0A0F] uppercase tracking-wider">Top Staff Performer</p>
            <p className="text-2xl font-black text-[#5B0F1B] mt-1 truncate">
              {staffList[0]?.cashierName || 'None'}
            </p>
            <p className="text-xs text-[#6B4F48] mt-0.5">
              {staffList[0]
                ? `${formatCurrency(staffList[0].totalRevenue)} (${staffList[0].revenuePercentage}% share)`
                : 'No staff activity'}
            </p>
          </div>
        </div>

        {/* Staff Leaderboard Table */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Cashier & Terminal Shift Performance Breakdown</CardTitle>
              <span className="text-xs font-semibold text-[#6B4F48]">
                {staffList.length} staff member(s) active
              </span>
            </div>
          </CardHeader>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF4F2] border-b border-[#EAD8C0] text-[#3A0A0F] uppercase font-bold">
                  <tr>
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Orders Handled</th>
                    <th className="py-3 px-4">Gross Sales</th>
                    <th className="py-3 px-4">Revenue Share</th>
                    <th className="py-3 px-4">Cash Handled</th>
                    <th className="py-3 px-4">UPI Handled</th>
                    <th className="py-3 px-4">Card Handled</th>
                    <th className="py-3 px-4">Avg Order Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAD8C0]/60">
                  {staffList.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-[#6B4F48]">
                        No staff shift activity records found for this period
                      </td>
                    </tr>
                  ) : (
                    staffList.map((s) => (
                      <tr key={s.cashierId} className="hover:bg-[#FAF4F2]">
                        <td className="py-3 px-4">
                          <p className="font-bold text-[#3A0A0F]">{s.cashierName}</p>
                          <p className="text-[11px] text-[#6B4F48]">{s.email}</p>
                        </td>
                        <td className="py-3 px-4">
                          {s.role === 'ADMIN' ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-[#3A0A0F] text-white">
                              ADMIN
                            </span>
                          ) : (s.role === 'CASHIER' || s.role === 'SUPERVISOR') ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#FDF6EC] text-[#3A0A0F] border border-[#EAD8C0]">
                              {s.role}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
                              QR SELF-SERVICE
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-bold text-[#3A0A0F]">{s.totalOrders}</td>
                        <td className="py-3 px-4 font-extrabold text-[#3A0A0F]">{formatCurrency(s.totalRevenue)}</td>
                        <td className="py-3 px-4 font-black text-[#5B0F1B]">{s.revenuePercentage}%</td>
                        <td className="py-3 px-4 text-[#3A0A0F]">
                          <span className="font-bold">{formatCurrency(s.cashRevenue)}</span>{' '}
                          <span className="text-[11px] text-[#6B4F48]">({s.cashCount} txns)</span>
                        </td>
                        <td className="py-3 px-4 text-[#3A0A0F]">
                          <span className="font-bold">{formatCurrency(s.upiRevenue)}</span>{' '}
                          <span className="text-[11px] text-[#6B4F48]">({s.upiCount} txns)</span>
                        </td>
                        <td className="py-3 px-4 text-[#3A0A0F]">
                          <span className="font-bold">{formatCurrency(s.cardRevenue)}</span>{' '}
                          <span className="text-[11px] text-[#6B4F48]">({s.cardCount} txns)</span>
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#6B4F48]">{formatCurrency(s.averageOrderValue)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {staffList.length > 0 && (
                  <tfoot className="bg-[#FAF4F2] border-t-2 border-[#EAD8C0] text-[#3A0A0F] font-bold">
                    <tr>
                      <td className="py-3 px-4 font-black" colSpan={2}>TOTALS</td>
                      <td className="py-3 px-4 font-black">{totalStaffOrders}</td>
                      <td className="py-3 px-4 font-black">{formatCurrency(totalStaffRev)}</td>
                      <td className="py-3 px-4 font-black">100.0%</td>
                      <td className="py-3 px-4 font-black">
                        {formatCurrency(staffList.reduce((sum, s) => sum + s.cashRevenue, 0))}
                      </td>
                      <td className="py-3 px-4 font-black">
                        {formatCurrency(staffList.reduce((sum, s) => sum + s.upiRevenue, 0))}
                      </td>
                      <td className="py-3 px-4 font-black">
                        {formatCurrency(staffList.reduce((sum, s) => sum + s.cardRevenue, 0))}
                      </td>
                      <td className="py-3 px-4 text-[#6B4F48]">
                        {totalStaffOrders > 0 ? formatCurrency(totalStaffRev / totalStaffOrders) : '-'}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </CardBody>
        </Card>
      </div>
    );
  };

  // Section: Hourly Rush Breakdown (in Others)
  const renderHourlySection = () => {
    const peak = hourlyReport?.peakHour;
    const timeline = hourlyReport?.hourlyTimeline || [];
    const activeHours = timeline.filter((h) => h.orderCount > 0);

    return (
      <div className="space-y-6">
        {/* Peak Rush Callout Banner */}
        <div className="bg-gradient-to-r from-[#3A0A0F] to-[#5B0F1B] rounded-2xl p-5 text-white shadow-md">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-white/10 rounded-xl backdrop-blur-xs border border-white/10">
                <Flame className="w-7 h-7 text-amber-400 animate-pulse" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs uppercase tracking-wider font-extrabold text-amber-300">
                    Highest Rush Period
                  </span>
                  <span className="bg-amber-400 text-[#3A0A0F] text-[10px] font-black px-2 py-0.5 rounded-full uppercase">
                    Peak Rush
                  </span>
                </div>
                <h3 className="text-xl md:text-2xl font-black tracking-tight mt-0.5">
                  {peak ? formatHourWindow(peak.hour) : 'No Orders Recorded in Period'}
                </h3>
                <p className="text-xs text-white/80 mt-1">
                  {peak
                    ? `Processed ${peak.orderCount} orders totaling ${formatCurrency(peak.revenue)} (Avg Order Value: ${formatCurrency(peak.averageTicket)})`
                    : 'Select a broader date range to analyze rush hours'}
                </p>
              </div>
            </div>

            {peak && (
              <div className="flex items-center gap-4 bg-white/10 px-4 py-3 rounded-xl border border-white/10 shrink-0">
                <div>
                  <p className="text-[10px] uppercase font-bold text-white/70">Rush Order Volume</p>
                  <p className="text-lg font-black text-amber-300">{peak.orderCount} Orders</p>
                </div>
                <div className="w-px h-8 bg-white/20" />
                <div>
                  <p className="text-[10px] uppercase font-bold text-white/70">Rush Hourly Revenue</p>
                  <p className="text-lg font-black text-white">{formatCurrency(peak.revenue)}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Hourly Chart */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Hourly Sales & Order Volume Distribution</CardTitle>
              <div className="flex items-center gap-4 text-xs font-semibold text-[#6B4F48]">
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded-xs bg-[#3A0A0F]" />
                  <span>Gross Sales (₹)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded-xs bg-[#D97706]" />
                  <span>Orders Handled</span>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardBody>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={timeline} margin={{ top: 24, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="hourLabel" stroke="#94a3b8" fontSize={10} interval={1} />
                  <YAxis yAxisId="sales" stroke="#94a3b8" fontSize={11} orientation="left" />
                  <YAxis yAxisId="orders" stroke="#D97706" fontSize={11} orientation="right" />
                  <Tooltip
                    formatter={(val: any, name: string) => {
                      if (name === 'Sales (₹)') return [formatCurrency(Number(val)), 'Sales'];
                      return [val, name];
                    }}
                    labelFormatter={(label) => `Hour Window: ${label}`}
                  />
                  <Bar yAxisId="sales" dataKey="revenue" fill="#3A0A0F" name="Sales (₹)" radius={[4, 4, 0, 0]} />
                  <Bar yAxisId="orders" dataKey="orderCount" fill="#D97706" name="Orders" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>

        {/* Hourly Table */}
        <Card>
          <CardHeader>
            <CardTitle>Hourly Breakdown Summary Table</CardTitle>
          </CardHeader>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF4F2] border-b border-[#EAD8C0] text-[#3A0A0F] uppercase font-bold">
                  <tr>
                    <th className="py-3 px-4">Hour Window</th>
                    <th className="py-3 px-4">Order Volume</th>
                    <th className="py-3 px-4">Gross Revenue</th>
                    <th className="py-3 px-4">Avg Order Value</th>
                    <th className="py-3 px-4">Rush Intensity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAD8C0]/60">
                  {activeHours.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[#6B4F48]">
                        No order rush activity recorded for this period
                      </td>
                    </tr>
                  ) : (
                    activeHours.map((h) => {
                      const isPeak = peak?.hour === h.hour;
                      const orderShare =
                        (hourlyReport?.totalOrders || 0) > 0
                          ? ((h.orderCount / hourlyReport!.totalOrders) * 100).toFixed(1)
                          : '0';

                      return (
                        <tr
                          key={h.hour}
                          className={`hover:bg-[#FAF4F2] transition-colors ${
                            isPeak ? 'bg-amber-50/60 font-semibold' : ''
                          }`}
                        >
                          <td className="py-3 px-4 font-bold text-[#3A0A0F] flex items-center gap-2">
                            <Clock className="w-3.5 h-3.5 text-[#6B4F48]" />
                            <span>{formatHourWindow(h.hour)}</span>
                          </td>
                          <td className="py-3 px-4 text-[#3A0A0F]">
                            <span className="font-bold">{h.orderCount}</span>{' '}
                            <span className="text-[#6B4F48] text-[11px]">({orderShare}%)</span>
                          </td>
                          <td className="py-3 px-4 font-extrabold text-[#3A0A0F]">{formatCurrency(h.revenue)}</td>
                          <td className="py-3 px-4 text-[#6B4F48]">{formatCurrency(h.averageTicket)}</td>
                          <td className="py-3 px-4">
                            {isPeak ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-black bg-amber-400 text-[#3A0A0F] shadow-xs">
                                <Flame className="w-3 h-3" /> Peak Rush
                              </span>
                            ) : h.orderCount >= 15 ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-800">
                                High Rush
                              </span>
                            ) : h.orderCount >= 5 ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-100 text-blue-800">
                                Moderate
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-700">
                                Steady
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      </div>
    );
  };

  // Section: Branch Wise Revenue Breakdown
  const renderBranchRevenueSection = () => {
    return (
      <div className="space-y-6">
        {/* Branch KPI Overview Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0]">
            <p className="text-xs font-bold text-[#6B4F48] uppercase tracking-wider">
              Total Revenue Across Branches
            </p>
            <p className="text-2xl font-black text-[#3A0A0F] mt-1">
              {formatCurrency(totalBranchRevenue)}
            </p>
            <p className="text-xs text-[#6B4F48] mt-0.5">
              {branchComparison?.totalCompanyOrders || 0} total settled orders
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0]">
            <p className="text-xs font-bold text-[#6B4F48] uppercase tracking-wider">
              Active Outlets / Branches
            </p>
            <p className="text-2xl font-black text-[#3A0A0F] mt-1">
              {branchStatsList.length}
            </p>
            <p className="text-xs text-[#6B4F48] mt-0.5">
              Locations generating sales in this range
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-[#FDF6EC] border border-[#EAD8C0]">
            <p className="text-xs font-bold text-[#3A0A0F] uppercase tracking-wider">
              Top Revenue Branch
            </p>
            <p className="text-2xl font-black text-[#5B0F1B] mt-1 truncate">
              {branchStatsList[0]?.name ? branchStatsList[0].name : 'None'}
            </p>
            <p className="text-xs text-[#6B4F48] mt-0.5">
              {branchStatsList[0]
                ? `${formatCurrency(branchStatsList[0].grossRevenue)} (${branchStatsList[0].revenueContributionPct}% share)`
                : 'No branch revenue'}
            </p>
          </div>
        </div>

        {/* Revenue Share Chart & Branch Breakdown Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Revenue Share Chart Card */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Branch Revenue Share Distribution</CardTitle>
                <span className="text-xs font-semibold text-[#6B4F48]">
                  {branchPieData.length} location(s)
                </span>
              </div>
            </CardHeader>
            <CardBody>
              {branchPieData.length === 0 || totalBranchRevenue === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center text-center p-6 text-[#6B4F48]">
                  <Store className="w-10 h-10 text-gray-300 mb-2" />
                  <p className="font-semibold text-xs">No branch revenue data recorded for this period</p>
                  <p className="text-[11px] text-gray-400 mt-1">Try selecting a wider date range or "Overall"</p>
                </div>
              ) : (
                <div className="h-64 w-full flex items-center justify-center relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={branchPieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={82}
                        paddingAngle={4}
                        dataKey="value"
                      >
                        {branchPieData.map((_, index) => (
                          <Cell
                            key={`branch-cell-${index}`}
                            fill={BRANCH_COLORS[index % BRANCH_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: any, name: string, item: any) => [
                          `${formatCurrency(Number(val))} (${item.payload.contributionPct}%)`,
                          item.payload.fullName || name,
                        ]}
                      />
                      <Legend
                        verticalAlign="bottom"
                        height={36}
                        formatter={(value) => <span className="text-xs font-medium text-gray-700">{value}</span>}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardBody>
          </Card>

          {/* Branch Contribution Leaderboard Card */}
          <Card>
            <CardHeader>
              <CardTitle>Branch Performance Contribution</CardTitle>
            </CardHeader>
            <CardBody className="space-y-4">
              {branchStatsList.length === 0 ? (
                <p className="text-xs text-[#6B4F48] text-center py-8">
                  No branch sales recorded in this period
                </p>
              ) : (
                branchStatsList.map((b, i) => (
                  <div key={b.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-extrabold text-[#3A0A0F] flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                          style={{ backgroundColor: BRANCH_COLORS[i % BRANCH_COLORS.length] }}
                        />
                        <span className="truncate max-w-[180px] sm:max-w-[260px]">{b.name}</span>
                      </span>
                      <span className="font-black text-[#3A0A0F]">
                        {formatCurrency(b.grossRevenue)}{' '}
                        <span className="font-semibold text-[#6B4F48]">
                          ({b.revenueContributionPct}%)
                        </span>
                      </span>
                    </div>
                    {/* Visual Progress Bar */}
                    <div className="w-full bg-[#EAD8C0]/40 rounded-full h-2">
                      <div
                        className="h-2 rounded-full transition-all"
                        style={{
                          width: `${Math.min(b.revenueContributionPct, 100)}%`,
                          backgroundColor: BRANCH_COLORS[i % BRANCH_COLORS.length],
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-[#6B4F48]">
                      <span>{b.ordersCount} orders fulfilled</span>
                      <span>Avg Order: {formatCurrency(b.averageOrderValue)}</span>
                    </div>
                  </div>
                ))
              )}
            </CardBody>
          </Card>
        </div>

        {/* Branch Detailed Breakdown Table */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Branch Wise Revenue & Collections Table</CardTitle>
              <span className="text-xs font-semibold text-[#6B4F48]">
                {branchStatsList.length} branch(es) registered
              </span>
            </div>
          </CardHeader>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF4F2] border-b border-[#EAD8C0] text-[#3A0A0F] uppercase font-bold">
                  <tr>
                    <th className="py-3 px-4">Branch Location</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Orders Fulfilled</th>
                    <th className="py-3 px-4">Gross Revenue</th>
                    <th className="py-3 px-4">Revenue Share</th>
                    <th className="py-3 px-4">Cash Handled</th>
                    <th className="py-3 px-4">UPI Handled</th>
                    <th className="py-3 px-4">Card Handled</th>
                    <th className="py-3 px-4">Avg Order Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAD8C0]/60">
                  {branchStatsList.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-[#6B4F48]">
                        No branch performance data recorded for this period
                      </td>
                    </tr>
                  ) : (
                    branchStatsList.map((b, i) => (
                      <tr key={b.id} className="hover:bg-[#FAF4F2]">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                              style={{ backgroundColor: BRANCH_COLORS[i % BRANCH_COLORS.length] }}
                            />
                            <div>
                              <p className="font-bold text-[#3A0A0F]">{b.name}</p>
                              {b.address && (
                                <p className="text-[11px] text-[#6B4F48] truncate max-w-[220px]">
                                  {b.address}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              b.isActive
                                ? 'bg-[#DDF0E4] text-[#1F5A34]'
                                : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            {b.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-bold text-[#3A0A0F]">{b.ordersCount}</td>
                        <td className="py-3 px-4 font-extrabold text-[#3A0A0F]">
                          {formatCurrency(b.grossRevenue)}
                        </td>
                        <td className="py-3 px-4 font-black text-[#5B0F1B]">
                          {b.revenueContributionPct}%
                        </td>
                        <td className="py-3 px-4 text-[#3A0A0F]">
                          <span className="font-bold">{formatCurrency(b.cashRevenue)}</span>
                        </td>
                        <td className="py-3 px-4 text-[#3A0A0F]">
                          <span className="font-bold">{formatCurrency(b.upiRevenue)}</span>
                        </td>
                        <td className="py-3 px-4 text-[#3A0A0F]">
                          <span className="font-bold">{formatCurrency(b.cardRevenue)}</span>
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#6B4F48]">
                          {formatCurrency(b.averageOrderValue)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {branchStatsList.length > 0 && (
                  <tfoot className="bg-[#FAF4F2] border-t-2 border-[#EAD8C0] text-[#3A0A0F] font-bold">
                    <tr>
                      <td className="py-3 px-4 font-black" colSpan={2}>
                        TOTALS
                      </td>
                      <td className="py-3 px-4 font-black">
                        {branchComparison?.totalCompanyOrders ||
                          branchStatsList.reduce((sum, b) => sum + b.ordersCount, 0)}
                      </td>
                      <td className="py-3 px-4 font-black">
                        {formatCurrency(totalBranchRevenue)}
                      </td>
                      <td className="py-3 px-4 font-black">100.0%</td>
                      <td className="py-3 px-4 font-black">
                        {formatCurrency(
                          branchStatsList.reduce((sum, b) => sum + b.cashRevenue, 0)
                        )}
                      </td>
                      <td className="py-3 px-4 font-black">
                        {formatCurrency(
                          branchStatsList.reduce((sum, b) => sum + b.upiRevenue, 0)
                        )}
                      </td>
                      <td className="py-3 px-4 font-black">
                        {formatCurrency(
                          branchStatsList.reduce((sum, b) => sum + b.cardRevenue, 0)
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#6B4F48]">
                        {(branchComparison?.totalCompanyOrders || 0) > 0
                          ? formatCurrency(
                              totalBranchRevenue / branchComparison!.totalCompanyOrders
                            )
                          : '-'}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </CardBody>
        </Card>
      </div>
    );
  };

  // Section: Others (Hosts Category Contribution, Order Channels, Branch Revenue (Super Admin consolidated only), and Hourly Rush)
  const renderOthersSection = () => (
    <div className="space-y-8">
      {/* Sub-filter tabs inside Others */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[#EAD8C0]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-[#6B4F48]">Sub-Report:</span>
          <div className="flex items-center gap-1 bg-[#FDF6EC] p-1 rounded-xl border border-[#EAD8C0]">
            <button
              type="button"
              onClick={() => setOthersSubTab('all')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                othersSubTab === 'all'
                  ? 'bg-[#3A0A0F] text-white shadow-xs'
                  : 'text-[#6B4F48] hover:text-[#3A0A0F] hover:bg-[#FAF4F2]'
              }`}
            >
              All ({showBranchWiseRevenue ? 4 : 3})
            </button>
            <button
              type="button"
              onClick={() => setOthersSubTab('categories')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                othersSubTab === 'categories'
                  ? 'bg-[#3A0A0F] text-white shadow-xs'
                  : 'text-[#6B4F48] hover:text-[#3A0A0F] hover:bg-[#FAF4F2]'
              }`}
            >
              Category Contribution
            </button>
            <button
              type="button"
              onClick={() => setOthersSubTab('orders')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                othersSubTab === 'orders'
                  ? 'bg-[#3A0A0F] text-white shadow-xs'
                  : 'text-[#6B4F48] hover:text-[#3A0A0F] hover:bg-[#FAF4F2]'
              }`}
            >
              Order Channels
            </button>
            {showBranchWiseRevenue && (
              <button
                type="button"
                onClick={() => setOthersSubTab('branches')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  othersSubTab === 'branches'
                    ? 'bg-[#3A0A0F] text-white shadow-xs'
                    : 'text-[#6B4F48] hover:text-[#3A0A0F] hover:bg-[#FAF4F2]'
                }`}
              >
                Branch Revenue
              </button>
            )}
            <button
              type="button"
              onClick={() => setOthersSubTab('hourly')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                othersSubTab === 'hourly'
                  ? 'bg-[#3A0A0F] text-white shadow-xs'
                  : 'text-[#6B4F48] hover:text-[#3A0A0F] hover:bg-[#FAF4F2]'
              }`}
            >
              Hourly Rush
            </button>
          </div>
        </div>

        <span className="text-xs font-medium text-[#6B4F48]">
          {othersSubTab === 'all'
            ? `Displaying all ${showBranchWiseRevenue ? 4 : 3} supplementary reports`
            : othersSubTab === 'categories'
            ? 'Category revenue & dish contribution'
            : othersSubTab === 'orders'
            ? 'POS counter vs QR mobile channels'
            : othersSubTab === 'branches'
            ? 'Branch revenue share & distribution'
            : 'Trading rush & peak hours'}
        </span>
      </div>

      {/* Sub-tab content */}
      {(othersSubTab === 'all' || othersSubTab === 'categories') && (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
            <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
              1
            </div>
            <div>
              <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Category Revenue Contribution %</h2>
              <p className="text-xs text-[#6B4F48]">Sales share, item volume, and revenue distribution across dish categories</p>
            </div>
          </div>
          {renderCategorySection()}
        </div>
      )}

      {(othersSubTab === 'all' || othersSubTab === 'orders') && (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
            <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
              2
            </div>
            <div>
              <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Order Channels & Fulfillment Breakdown</h2>
              <p className="text-xs text-[#6B4F48]">Distribution across Counter POS, Customer QR self-orders, Dine-In, and Takeaway</p>
            </div>
          </div>
          {renderOrdersSection()}
        </div>
      )}

      {showBranchWiseRevenue && (othersSubTab === 'all' || othersSubTab === 'branches') && (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
            <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
              3
            </div>
            <div>
              <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Branch Wise Revenue Breakdown</h2>
              <p className="text-xs text-[#6B4F48]">Revenue share, order volume, and contribution percentage per branch location</p>
            </div>
          </div>
          {renderBranchRevenueSection()}
        </div>
      )}

      {(othersSubTab === 'all' || othersSubTab === 'hourly') && (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
            <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
              {showBranchWiseRevenue ? 4 : 3}
            </div>
            <div>
              <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Hourly Rush Breakdown Chart</h2>
              <p className="text-xs text-[#6B4F48]">Peak operational hours, rush order volume, and hourly revenue curves</p>
            </div>
          </div>
          {renderHourlySection()}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header, Quick Date Filters & Export */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-[#3A0A0F] tracking-tight">Financial & Sales Analytics</h1>
          <p className="text-xs text-[#6B4F48]">
            Revenue breakdowns, payment reconciliations, top menu items, staff performance, and operational audits
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Presets with active highlighting */}
          <div className="flex items-center gap-1 bg-[#FDF6EC] p-1 rounded-xl border border-[#EAD8C0] text-xs">
            <button
              type="button"
              onClick={() => setPreset('today')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedPreset === 'today'
                  ? 'bg-[#3A0A0F] text-white shadow-xs'
                  : 'text-[#6B4F48] hover:bg-[#FAF4F2] hover:text-[#3A0A0F] font-medium'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setPreset('yesterday')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedPreset === 'yesterday'
                  ? 'bg-[#3A0A0F] text-white shadow-xs'
                  : 'text-[#6B4F48] hover:bg-[#FAF4F2] hover:text-[#3A0A0F] font-medium'
              }`}
            >
              Yesterday
            </button>
            <button
              type="button"
              onClick={() => setPreset('last7')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedPreset === 'last7'
                  ? 'bg-[#3A0A0F] text-white shadow-xs'
                  : 'text-[#6B4F48] hover:bg-[#FAF4F2] hover:text-[#3A0A0F] font-medium'
              }`}
            >
              7 Days
            </button>
            <button
              type="button"
              onClick={() => setPreset('last30')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedPreset === 'last30'
                  ? 'bg-[#3A0A0F] text-white shadow-xs'
                  : 'text-[#6B4F48] hover:bg-[#FAF4F2] hover:text-[#3A0A0F] font-medium'
              }`}
            >
              30 Days
            </button>
          </div>

          {/* Date Filter Inputs */}
          <div className="flex items-center gap-2 bg-[#FDF6EC] p-2 rounded-2xl border border-[#EAD8C0] shadow-xs text-xs">
            <Calendar className="w-4 h-4 text-[#6B4F48] ml-1" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setSelectedPreset(null);
              }}
              className="p-1.5 border border-[#EAD8C0] bg-[#FAF4F2] text-[#3A0A0F] rounded-lg text-xs font-medium focus:outline-none focus:border-[#3A0A0F]"
            />
            <span className="text-[#6B4F48] font-medium">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setSelectedPreset(null);
              }}
              className="p-1.5 border border-[#EAD8C0] bg-[#FAF4F2] text-[#3A0A0F] rounded-lg text-xs font-medium focus:outline-none focus:border-[#3A0A0F]"
            />
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                  setSelectedPreset(null);
                }}
                className="text-xs text-[#5B0F1B] font-bold px-2 hover:underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>

          {/* Export Actions: Excel and CSV */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={allReportsLoading}
              onClick={handleExportExcel}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-[#3A0A0F] hover:bg-[#5B0F1B] text-white rounded-xl text-xs font-bold transition-all shadow-xs active:scale-95 cursor-pointer"
              title="Download comprehensive, organized multi-sheet Excel (.xlsx) workbook"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              disabled={activeTab === 'all' ? allReportsLoading : isTabLoading}
              onClick={handleExportCSV}
              className="flex items-center gap-1 px-2.5 py-2 bg-[#FAF4F2] hover:bg-[#EAD8C0]/50 text-[#3A0A0F] border border-[#EAD8C0] rounded-xl text-xs font-bold transition-all cursor-pointer"
              title="Export formatted CSV for current selection"
            >
              <Download className="w-3.5 h-3.5 text-[#6B4F48]" />
              <span>CSV</span>
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Tabs (Clean, Sleek, Single-Line with Others Tab) */}
      <div className="flex items-center flex-wrap gap-2 border-b border-[#EAD8C0] pb-2">
        {PRIMARY_TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#3A0A0F] text-white shadow-md shadow-[#3A0A0F]/20'
                : 'text-[#6B4F48] hover:bg-[#FDF6EC]'
            }`}
          >
            {tab.label}
          </button>
        ))}

        {/* "Others" Tab with Dropdown */}
        <div className="relative" ref={othersRef}>
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => {
                setActiveTab('others');
                setIsOthersDropdownOpen(false);
              }}
              className={`px-4 py-2 rounded-l-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'others'
                  ? 'bg-[#3A0A0F] text-white shadow-md shadow-[#3A0A0F]/20'
                  : 'text-[#6B4F48] hover:bg-[#FDF6EC]'
              }`}
            >
              Others
              {activeTab === 'others' && othersSubTab !== 'all' && (
                <span className="ml-1 opacity-80 font-normal">
                  ({othersSubTab === 'categories' ? 'Categories' : othersSubTab === 'orders' ? 'Channels' : othersSubTab === 'branches' ? 'Branches' : 'Hourly'})
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setIsOthersDropdownOpen((prev) => !prev)}
              className={`px-2 py-2 rounded-r-xl text-xs font-bold transition-all border-l cursor-pointer ${
                activeTab === 'others'
                  ? 'bg-[#3A0A0F] text-white border-white/20'
                  : 'text-[#6B4F48] hover:bg-[#FDF6EC] border-[#EAD8C0]/60'
              }`}
              title="Select specific category in Others"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Floating Dropdown for direct access to Category Contribution, Order Channels, Branch Revenue, or Hourly Rush */}
          {isOthersDropdownOpen && (
            <div className="absolute right-0 mt-1.5 w-56 bg-[#FAF4F2] border border-[#EAD8C0] rounded-2xl shadow-xl z-50 p-1.5 space-y-1 animate-in fade-in zoom-in-95 duration-100">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('others');
                  setOthersSubTab('all');
                  setIsOthersDropdownOpen(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between cursor-pointer ${
                  activeTab === 'others' && othersSubTab === 'all'
                    ? 'bg-[#3A0A0F] text-white'
                    : 'text-[#3A0A0F] hover:bg-[#EAD8C0]/50'
                }`}
              >
                <span>All Others ({showBranchWiseRevenue ? 4 : 3} Sections)</span>
                <span className="text-[10px] opacity-75">All</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('others');
                  setOthersSubTab('categories');
                  setIsOthersDropdownOpen(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between cursor-pointer ${
                  activeTab === 'others' && othersSubTab === 'categories'
                    ? 'bg-[#3A0A0F] text-white'
                    : 'text-[#3A0A0F] hover:bg-[#EAD8C0]/50'
                }`}
              >
                <span>Category Contribution</span>
                <span className="text-[10px] opacity-75">Dish share</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('others');
                  setOthersSubTab('orders');
                  setIsOthersDropdownOpen(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between cursor-pointer ${
                  activeTab === 'others' && othersSubTab === 'orders'
                    ? 'bg-[#3A0A0F] text-white'
                    : 'text-[#3A0A0F] hover:bg-[#EAD8C0]/50'
                }`}
              >
                <span>Order Channel Breakdown</span>
                <span className="text-[10px] opacity-75">POS vs QR</span>
              </button>
              {showBranchWiseRevenue && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('others');
                    setOthersSubTab('branches');
                    setIsOthersDropdownOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between cursor-pointer ${
                    activeTab === 'others' && othersSubTab === 'branches'
                      ? 'bg-[#3A0A0F] text-white'
                      : 'text-[#3A0A0F] hover:bg-[#EAD8C0]/50'
                  }`}
                >
                  <span>Branch Revenue</span>
                  <span className="text-[10px] opacity-75">Outlet share</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setActiveTab('others');
                  setOthersSubTab('hourly');
                  setIsOthersDropdownOpen(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between cursor-pointer ${
                  activeTab === 'others' && othersSubTab === 'hourly'
                    ? 'bg-[#3A0A0F] text-white'
                    : 'text-[#3A0A0F] hover:bg-[#EAD8C0]/50'
                }`}
              >
                <span>Hourly Rush Breakdown</span>
                <span className="text-[10px] opacity-75">Peak rush</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Overview Stat Cards */}
      {isStatCardsLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total Gross Revenue', iconColor: 'bg-[#DDF0E4]/60' },
            { label: 'Orders Processed', iconColor: 'bg-[#E0F2FE]/60' },
            { label: 'Total GST / Tax Collected', iconColor: 'bg-[#EAD8C0]/60' },
            { label: 'Average Order Value', iconColor: 'bg-[#EAD8C0]/60' },
          ].map((item, idx) => (
            <div
              key={idx}
              className="bg-[#FDF6EC] rounded-2xl border border-[#EAD8C0] p-5 sm:p-6 shadow-xs flex items-start justify-between gap-4 animate-pulse"
            >
              <div className="space-y-2.5 w-full">
                <p className="text-xs font-bold uppercase tracking-wider text-[#6B4F48]/60">
                  {item.label}
                </p>
                <div className="h-7 w-28 bg-[#EAD8C0]/80 rounded-lg animate-pulse" />
              </div>
              <div className={`p-3 rounded-xl shrink-0 w-12 h-12 ${item.iconColor} flex items-center justify-center animate-pulse`}>
                <div className="w-6 h-6 rounded bg-black/10" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Total Gross Revenue"
            value={formatCurrency(totalRevenue)}
            icon={<TrendingUp className="w-6 h-6" />}
            color="emerald"
          />
          <StatCard
            label="Orders Processed"
            value={totalOrders}
            icon={<ShoppingBag className="w-6 h-6" />}
            color="blue"
          />
          <StatCard
            label="Total GST / Tax Collected"
            value={formatCurrency(totalTax)}
            icon={<CreditCard className="w-6 h-6" />}
            color="slate"
          />
          <StatCard
            label="Average Order Value"
            value={formatCurrency(totalOrders > 0 ? totalRevenue / totalOrders : 0)}
            icon={<BarChart3 className="w-6 h-6" />}
            color="teal"
          />
        </div>
      )}

      {/* Main Data & Reports Section */}
      {isTabLoading ? (
        <div>
          {activeTab === 'all' && renderOverallSkeleton()}
          {activeTab === 'sales' && renderSalesSectionSkeleton()}
          {activeTab === 'payments' && renderPaymentsSectionSkeleton()}
          {activeTab === 'addons' && renderAddonSectionSkeleton()}
          {activeTab === 'items' && renderItemsSectionSkeleton()}
          {activeTab === 'staff' && renderStaffSectionSkeleton()}
          {activeTab === 'others' && renderOthersSectionSkeleton()}
        </div>
      ) : (
        <div>

          {/* Master Overall (All) View */}
          {activeTab === 'all' && (
            <div className="space-y-10">
              {/* Section 1: Sales & Revenue */}
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
                  <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                    1
                  </div>
                  <div>
                    <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Daily Sales & Revenue Timeline</h2>
                    <p className="text-xs text-[#6B4F48]">Daily gross sales, order volume, discounts, taxes, and net collections</p>
                  </div>
                </div>
                {renderSalesSection()}
              </div>

              {/* Section 2: Payments */}
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
                  <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                    2
                  </div>
                  <div>
                    <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Payment Collections & Reconciliation</h2>
                    <p className="text-xs text-[#6B4F48]">Amounts collected by cash, UPI and card, including split payments</p>
                  </div>
                </div>
                {renderPaymentsSection()}
              </div>

              {/* Section 3: Popular Items */}
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
                  <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                    3
                  </div>
                  <div>
                    <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Popular Items & Product Sales Ranking</h2>
                    <p className="text-xs text-[#6B4F48]">Top performing menu items ranked by quantity sold and revenue generated</p>
                  </div>
                </div>
                {renderItemsSection()}
              </div>

              {/* Section 4: Add-on & Upsell Analytics */}
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
                  <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                    4
                  </div>
                  <div>
                    <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Add-on & Upsell Attachment Rate</h2>
                    <p className="text-xs text-[#6B4F48]">Modifier attachment rate %, incremental upsell revenue, and top add-on options</p>
                  </div>
                </div>
                {renderAddonSection()}
              </div>

              {/* Section 5: Staff Performance */}
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
                  <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                    5
                  </div>
                  <div>
                    <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Cashier & Staff Shift Performance</h2>
                    <p className="text-xs text-[#6B4F48]">Sales volume, orders processed, cash, UPI and card handled per staff member</p>
                  </div>
                </div>
                {renderStaffSection()}
              </div>

              {/* Section 6: Category Revenue Contribution (in Others) */}
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
                  <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                    6
                  </div>
                  <div>
                    <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Category Revenue Contribution %</h2>
                    <p className="text-xs text-[#6B4F48]">Sales share, item volume, and revenue distribution across dish categories</p>
                  </div>
                </div>
                {renderCategorySection()}
              </div>

              {/* Section 7: Order Channels & Fulfillment Breakdown (in Others) */}
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
                  <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                    7
                  </div>
                  <div>
                    <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Order Channels & Fulfillment Breakdown</h2>
                    <p className="text-xs text-[#6B4F48]">Distribution across Counter POS, Customer QR self-orders, Dine-In, and Takeaway</p>
                  </div>
                </div>
                {renderOrdersSection()}
              </div>

              {/* Section 8: Branch Wise Revenue Breakdown - Strictly visible only for Super Admin in consolidated ("All Branches") scope */}
              {showBranchWiseRevenue && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
                    <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                      8
                    </div>
                    <div>
                      <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Branch Wise Revenue Breakdown</h2>
                      <p className="text-xs text-[#6B4F48]">Revenue share, order volume, and contribution percentage per branch location</p>
                    </div>
                  </div>
                  {renderBranchRevenueSection()}
                </div>
              )}

              {/* Hourly Rush Breakdown Chart (in Others - Last!) */}
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
                  <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                    {showBranchWiseRevenue ? 9 : 8}
                  </div>
                  <div>
                    <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Hourly Rush Breakdown Chart</h2>
                    <p className="text-xs text-[#6B4F48]">Peak operational hours, rush order volume, and hourly revenue curves</p>
                  </div>
                </div>
                {renderHourlySection()}
              </div>
            </div>
          )}

          {/* Individual Tab Content */}
          {activeTab === 'sales' && renderSalesSection()}
          {activeTab === 'payments' && renderPaymentsSection()}
          {activeTab === 'addons' && renderAddonSection()}
          {activeTab === 'items' && renderItemsSection()}
          {activeTab === 'staff' && renderStaffSection()}
          {activeTab === 'others' && renderOthersSection()}
        </div>
      )}
    </div>
  );
};

export default ReportsPage;
