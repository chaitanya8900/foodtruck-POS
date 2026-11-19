import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import * as XLSX from 'xlsx';
import {
  BarChart3,
  Calendar,
  CreditCard,
  ShoppingBag,
  TrendingUp,
  FileSpreadsheet,
  Download,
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
import { formatCurrency, formatDate } from '@/lib/utils';
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card';
import StatCard from '@/components/ui/StatCard';

export const ReportsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'all' | 'sales' | 'payments' | 'orders' | 'items'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<'today' | 'yesterday' | 'last7' | 'last30' | null>(null);

  // Fetch queries
  const { data: dailySales = [] } = useQuery({
    queryKey: ['reportDailySales', startDate, endDate],
    queryFn: () => reportsApi.getDailySales({ startDate: startDate || undefined, endDate: endDate || undefined }),
    staleTime: 60 * 1000,
  });

  const { data: paymentSummary } = useQuery({
    queryKey: ['reportPaymentSummary', startDate, endDate],
    queryFn: () => reportsApi.getPaymentSummary({ startDate: startDate || undefined, endDate: endDate || undefined }),
    staleTime: 60 * 1000,
  });

  const { data: orderSummary } = useQuery({
    queryKey: ['reportOrderSummary', startDate, endDate],
    queryFn: () => reportsApi.getOrderSummary({ startDate: startDate || undefined, endDate: endDate || undefined }),
    staleTime: 60 * 1000,
  });

  const { data: topItems = [] } = useQuery({
    queryKey: ['reportTopItems', startDate, endDate],
    queryFn: () => reportsApi.getTopItems({ startDate: startDate || undefined, endDate: endDate || undefined, limit: 10 }),
    staleTime: 60 * 1000,
  });

  // Calculate totals
  const totalRevenue = dailySales.reduce((sum, d) => sum + d.grossSales, 0);
  const totalOrders = dailySales.reduce((sum, d) => sum + d.totalOrders, 0);
  const totalTax = dailySales.reduce((sum, d) => sum + d.totalTax, 0);

  const salesChartData = dailySales.map((d) => ({
    date: formatDate(d.date, 'dd MMM'),
    sales: d.grossSales,
    orders: d.totalOrders,
  }));

  const paymentPieData = [
    { name: 'Cash', value: paymentSummary?.cashTotal || 0, color: '#3A0A0F' },
    { name: 'UPI', value: paymentSummary?.upiTotal || 0, color: '#5B0F1B' },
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

  // Comprehensive, structured multi-sheet Excel (.xlsx) export
  const handleExportExcel = () => {
    try {
      const wb = XLSX.utils.book_new();
      const dateRangeLabel = getDateRangeLabel();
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
      const totalPosVal = dailySales.reduce((sum, d) => sum + (Number(d.counterOrdersCount) || 0), 0);
      const totalQrVal = dailySales.reduce((sum, d) => sum + (Number(d.qrOrdersCount) || 0), 0);
      const totalDineInVal = dailySales.reduce((sum, d) => sum + (Number(d.dineInOrdersCount) || 0), 0);
      const totalTakeawayVal = dailySales.reduce((sum, d) => sum + (Number(d.takeawayOrdersCount) || 0), 0);
      const avgOrderVal = totalOrdersVal > 0 ? totalRevenueVal / totalOrdersVal : 0;

      const cashCount = paymentSummary?.cashCount || 0;
      const cashTotal = paymentSummary?.cashTotal ?? totalCashVal;
      const upiCount = paymentSummary?.upiCount || 0;
      const upiTotal = paymentSummary?.upiTotal ?? totalUpiVal;
      const pendingCount = paymentSummary?.pendingCount || 0;
      const pendingTotal = paymentSummary?.pendingTotal || 0;
      const totalPaidCollections = cashTotal + upiTotal;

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
        ['FOOD TRUCK / RESTAURANT MANAGEMENT SYSTEM'],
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
        ['Average Order Value (AOV)', Math.round(avgOrderVal * 100) / 100, 'INR (₹)', 'Average ticket size per order'],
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
        ['Pending at Counter', pendingCount, Math.round(pendingTotal * 100) / 100, 'Awaiting Payment'],
        ['TOTAL CONFIRMED COLLECTIONS', cashCount + upiCount, Math.round(totalPaidCollections * 100) / 100, '100.0%'],
        [],
        ['3. ORDER CHANNELS & FULFILLMENT BREAKDOWN'],
        ['Channel / Fulfillment Mode', 'Orders Count', 'Percentage (%)'],
        ['Counter POS Orders', posOrdersCount, `${((posOrdersCount / totalChannelOrders) * 100).toFixed(1)}%`],
        ['Customer Mobile QR Orders', qrOrdersCount, `${((qrOrdersCount / totalChannelOrders) * 100).toFixed(1)}%`],
        ['Dine-In Orders', dineInCount, `${((dineInCount / totalFulfillmentOrders) * 100).toFixed(1)}%`],
        ['Takeaway Orders', takeawayCount, `${((takeawayCount / totalFulfillmentOrders) * 100).toFixed(1)}%`],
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
          'POS Orders',
          'QR Orders',
          'Dine-In',
          'Takeaway'
        ],
      ];

      dailySales.forEach((d) => {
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
        totalPosVal,
        totalQrVal,
        totalDineInVal,
        totalTakeawayVal
      ]);

      const wsSales = XLSX.utils.aoa_to_sheet(salesRows);
      wsSales['!cols'] = autoFitCols(salesRows);
      XLSX.utils.book_append_sheet(wb, wsSales, 'Daily Sales');

      // 3. Payment Collections Sheet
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
        ['Pending at Counter', 'Unpaid', pendingCount, Math.round(pendingTotal * 100) / 100, '-'],
        ['Refunded Payments', 'Reversed', '-', Math.round((paymentSummary?.refundedTotal || 0) * 100) / 100, '-'],
        [],
        ['TOTAL CONFIRMED REVENUE', '-', cashCount + upiCount, Math.round(totalPaidCollections * 100) / 100, '100.0%']
      ];

      const wsPayment = XLSX.utils.aoa_to_sheet(paymentRows);
      wsPayment['!cols'] = autoFitCols(paymentRows);
      XLSX.utils.book_append_sheet(wb, wsPayment, 'Payment Collections');

      // 4. Top Selling Items Sheet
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

      // Generate clean filename and trigger download
      const cleanDateStr = (selectedPreset || (startDate && endDate ? `${startDate}_to_${endDate}` : 'all_time')).replace(
        /[^a-zA-Z0-9_-]/g,
        '_'
      );
      const tabPrefix = activeTab === 'all' ? 'Overall' : activeTab.toUpperCase();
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
    let csvContent = '\uFEFF'; // UTF-8 BOM so Excel opens CSV without encoding issues
    const dateRangeLabel = getDateRangeLabel();
    const tabPrefix = activeTab === 'all' ? 'Overall' : activeTab;
    const filename = `report_${tabPrefix}_${(selectedPreset || 'custom').replace(/[^a-zA-Z0-9_-]/g, '_')}_${formatLocalDate(new Date())}.csv`;

    if (activeTab === 'all') {
      csvContent += '================================================================================\n';
      csvContent += 'FOOD TRUCK / RESTAURANT MANAGEMENT SYSTEM - MASTER OVERALL BUSINESS REPORT\n';
      csvContent += '================================================================================\n';
      csvContent += `Report Scope,"Overall (All 4 Categories)"\n`;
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
      const totalPaid = cashAmt + upiAmt;
      const cashShareStr = totalPaid > 0 ? `${((cashAmt / totalPaid) * 100).toFixed(1)}%` : '0%';
      const upiShareStr = totalPaid > 0 ? `${((upiAmt / totalPaid) * 100).toFixed(1)}%` : '0%';
      csvContent += `Cash at Counter,Settled,${paymentSummary?.cashCount || 0},${cashAmt.toFixed(2)},${cashShareStr}\n`;
      csvContent += `UPI / PhonePe Gateway,Settled,${paymentSummary?.upiCount || 0},${upiAmt.toFixed(2)},${upiShareStr}\n`;
      csvContent += `Pending at Counter,Unpaid,${paymentSummary?.pendingCount || 0},${(paymentSummary?.pendingTotal || 0).toFixed(2)},-\n`;
      csvContent += `Refunded Payments,Reversed,-,${(paymentSummary?.refundedTotal || 0).toFixed(2)},-\n`;
      csvContent += `TOTAL CONFIRMED REVENUE,-,${(paymentSummary?.cashCount || 0) + (paymentSummary?.upiCount || 0)},${totalPaid.toFixed(2)},100.0%\n\n`;

      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += '3. ORDER CHANNELS & FULFILLMENT BREAKDOWN\n';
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
      csvContent += '4. DAILY SALES & REVENUE TIMELINE\n';
      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += 'Date,Total Orders,Confirmed Orders,Cancelled Orders,Gross Sales (INR),Discounts (INR),Tax (INR),Net Sales (INR),Cash (INR),UPI (INR),POS Orders,QR Orders,Dine-In,Takeaway\n';
      dailySales.forEach((d) => {
        csvContent += `"${d.date}",${d.totalOrders},${d.confirmedOrders},${d.cancelledOrders},${d.grossSales},${d.totalDiscount || 0},${d.totalTax},${d.netSales},${d.cashCollections || 0},${d.upiCollections || 0},${d.counterOrdersCount || 0},${d.qrOrdersCount || 0},${d.dineInOrdersCount || 0},${d.takeawayOrdersCount || 0}\n`;
      });
      const totConfirmed = dailySales.reduce((sum, d) => sum + (Number(d.confirmedOrders) || 0), 0);
      const totCancelled = dailySales.reduce((sum, d) => sum + (Number(d.cancelledOrders) || 0), 0);
      const totCash = dailySales.reduce((sum, d) => sum + (Number(d.cashCollections) || 0), 0);
      const totUpi = dailySales.reduce((sum, d) => sum + (Number(d.upiCollections) || 0), 0);
      const totPos = dailySales.reduce((sum, d) => sum + (Number(d.counterOrdersCount) || 0), 0);
      const totQr = dailySales.reduce((sum, d) => sum + (Number(d.qrOrdersCount) || 0), 0);
      const totDineIn = dailySales.reduce((sum, d) => sum + (Number(d.dineInOrdersCount) || 0), 0);
      const totTakeaway = dailySales.reduce((sum, d) => sum + (Number(d.takeawayOrdersCount) || 0), 0);
      csvContent += `"TOTALS",${totalOrders},${totConfirmed},${totCancelled},${totalRevenue.toFixed(2)},${totDiscounts.toFixed(2)},${totalTax.toFixed(2)},${totNet.toFixed(2)},${totCash.toFixed(2)},${totUpi.toFixed(2)},${totPos},${totQr},${totDineIn},${totTakeaway}\n\n`;

      csvContent += '--------------------------------------------------------------------------------\n';
      csvContent += '5. TOP SELLING MENU ITEMS\n';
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
        csvContent += `${idx + 1},"${item.name.replace(/"/g, '""')}","${(item.categoryName || '').replace(/"/g, '""')}",${qty},${rev.toFixed(2)},${avg}\n`;
      });
      csvContent += `"TOTALS",-,-,${sumQty},${sumRev.toFixed(2)},${sumQty > 0 ? (sumRev / sumQty).toFixed(2) : '0'}\n`;
    } else if (activeTab === 'sales') {
      csvContent += `BUSINESS REPORT - ${activeTab.toUpperCase()}\n`;
      csvContent += `Date Filter,"${dateRangeLabel}"\n`;
      csvContent += `Generated At,"${new Date().toLocaleString()}"\n\n`;
      csvContent += 'Date,Total Orders,Confirmed Orders,Cancelled Orders,Gross Sales (INR),Discounts (INR),Tax (INR),Net Sales (INR),Cash Collections (INR),UPI Collections (INR)\n';
      dailySales.forEach((d) => {
        csvContent += `"${d.date}",${d.totalOrders},${d.confirmedOrders},${d.cancelledOrders},${d.grossSales},${d.totalDiscount || 0},${d.totalTax},${d.netSales},${d.cashCollections || 0},${d.upiCollections || 0}\n`;
      });
      const totGross = dailySales.reduce((sum, d) => sum + d.grossSales, 0);
      const totTax = dailySales.reduce((sum, d) => sum + d.totalTax, 0);
      const totNet = dailySales.reduce((sum, d) => sum + d.netSales, 0);
      const totOrders = dailySales.reduce((sum, d) => sum + d.totalOrders, 0);
      csvContent += `"TOTALS",${totOrders},-,,,${totGross.toFixed(2)},-,${totTax.toFixed(2)},${totNet.toFixed(2)},,\n`;
    } else if (activeTab === 'payments') {
      csvContent += `BUSINESS REPORT - ${activeTab.toUpperCase()}\n`;
      csvContent += `Date Filter,"${dateRangeLabel}"\n`;
      csvContent += `Generated At,"${new Date().toLocaleString()}"\n\n`;
      csvContent += 'Payment Method,Status,Transaction Count,Total Amount (INR)\n';
      csvContent += `Cash at Counter,Completed,${paymentSummary?.cashCount || 0},${(paymentSummary?.cashTotal || 0).toFixed(2)}\n`;
      csvContent += `UPI / PhonePe,Completed,${paymentSummary?.upiCount || 0},${(paymentSummary?.upiTotal || 0).toFixed(2)}\n`;
      csvContent += `Pending Payment,Pending,${paymentSummary?.pendingCount || 0},${(paymentSummary?.pendingTotal || 0).toFixed(2)}\n`;
    } else if (activeTab === 'orders') {
      csvContent += `BUSINESS REPORT - ${activeTab.toUpperCase()}\n`;
      csvContent += `Date Filter,"${dateRangeLabel}"\n`;
      csvContent += `Generated At,"${new Date().toLocaleString()}"\n\n`;
      csvContent += 'Channel / Fulfillment,Order Count\n';
      csvContent += `Counter POS,${orderSummary?.posOrders || 0}\n`;
      csvContent += `Customer QR,${orderSummary?.qrOrders || 0}\n`;
      csvContent += `Dine-In,${orderSummary?.dineInOrders || 0}\n`;
      csvContent += `Takeaway,${orderSummary?.takeawayOrders || 0}\n`;
    } else if (activeTab === 'items') {
      csvContent += `BUSINESS REPORT - ${activeTab.toUpperCase()}\n`;
      csvContent += `Date Filter,"${dateRangeLabel}"\n`;
      csvContent += `Generated At,"${new Date().toLocaleString()}"\n\n`;
      csvContent += 'Rank,Item Name,Category,Quantity Sold,Total Revenue (INR),Avg Price (INR)\n';
      topItems.forEach((item, idx) => {
        const qty = item.quantitySold || 0;
        const rev = item.revenue || 0;
        const avg = qty > 0 ? (rev / qty).toFixed(2) : '0';
        csvContent += `${idx + 1},"${item.name.replace(/"/g, '""')}","${(item.categoryName || '').replace(/"/g, '""')}",${qty},${rev.toFixed(2)},${avg}\n`;
      });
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
              <BarChart data={salesChartData}>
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
                {dailySales.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[#6B4F48]">
                      No daily sales records found for this period
                    </td>
                  </tr>
                ) : (
                  dailySales.map((d, idx) => (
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
              {dailySales.length > 0 && (
                <tfoot className="bg-[#FAF4F2] border-t-2 border-[#EAD8C0] text-[#3A0A0F] font-bold">
                  <tr>
                    <td className="py-3 px-4 font-black">TOTALS</td>
                    <td className="py-3 px-4">{totalOrders}</td>
                    <td className="py-3 px-4 font-black">{formatCurrency(totalRevenue)}</td>
                    <td className="py-3 px-4 text-[#6B4F48]">
                      {formatCurrency(dailySales.reduce((sum, d) => sum + (d.totalDiscount || 0), 0))}
                    </td>
                    <td className="py-3 px-4 text-[#6B4F48]">{formatCurrency(totalTax)}</td>
                    <td className="py-3 px-4 font-black">
                      {formatCurrency(dailySales.reduce((sum, d) => sum + (d.netSales || 0), 0))}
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
        </CardBody>
      </Card>
    </div>
  );

  // Section 3: Orders & Channels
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

  // Section 4: Items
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

  return (
    <div className="space-y-6">
      {/* Header, Quick Date Filters & Export */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-[#3A0A0F] tracking-tight">Financial & Sales Analytics</h1>
          <p className="text-xs text-[#6B4F48]">Business performance breakdowns, payment audits, and item metrics</p>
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
              onClick={handleExportExcel}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-[#3A0A0F] hover:bg-[#5B0F1B] text-white rounded-xl text-xs font-bold transition-all shadow-xs active:scale-95 cursor-pointer"
              title="Download comprehensive, organized Excel (.xlsx) workbook"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className="flex items-center gap-1 px-2.5 py-2 bg-[#FAF4F2] hover:bg-[#EAD8C0]/50 text-[#3A0A0F] border border-[#EAD8C0] rounded-xl text-xs font-bold transition-all cursor-pointer"
              title="Export raw CSV for active tab"
            >
              <Download className="w-3.5 h-3.5 text-[#6B4F48]" />
              <span>CSV</span>
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-[#EAD8C0] pb-2 overflow-x-auto">
        <button
          onClick={() => setActiveTab('all')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
            activeTab === 'all'
              ? 'bg-[#3A0A0F] text-white shadow-md shadow-[#3A0A0F]/20'
              : 'text-[#6B4F48] hover:bg-[#FDF6EC]'
          }`}
        >
          Overall (All)
        </button>
        <button
          onClick={() => setActiveTab('sales')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
            activeTab === 'sales'
              ? 'bg-[#3A0A0F] text-white shadow-md shadow-[#3A0A0F]/20'
              : 'text-[#6B4F48] hover:bg-[#FDF6EC]'
          }`}
        >
          Daily Sales & Revenue
        </button>
        <button
          onClick={() => setActiveTab('payments')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
            activeTab === 'payments'
              ? 'bg-[#3A0A0F] text-white shadow-md shadow-[#3A0A0F]/20'
              : 'text-[#6B4F48] hover:bg-[#FDF6EC]'
          }`}
        >
          Payment Collections
        </button>
        <button
          onClick={() => setActiveTab('orders')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
            activeTab === 'orders'
              ? 'bg-[#3A0A0F] text-white shadow-md shadow-[#3A0A0F]/20'
              : 'text-[#6B4F48] hover:bg-[#FDF6EC]'
          }`}
        >
          Order Channel Breakdown
        </button>
        <button
          onClick={() => setActiveTab('items')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
            activeTab === 'items'
              ? 'bg-[#3A0A0F] text-white shadow-md shadow-[#3A0A0F]/20'
              : 'text-[#6B4F48] hover:bg-[#FDF6EC]'
          }`}
        >
          Popular Items
        </button>
      </div>

      {/* Overview Stat Cards */}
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
          label="Average Ticket Size"
          value={formatCurrency(totalOrders > 0 ? totalRevenue / totalOrders : 0)}
          icon={<BarChart3 className="w-6 h-6" />}
          color="teal"
        />
      </div>

      {/* Tab Specific Content */}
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
                <p className="text-xs text-[#6B4F48]">Breakdown of Cash collected at counter vs. UPI / PhonePe online gateway</p>
              </div>
            </div>
            {renderPaymentsSection()}
          </div>

          {/* Section 3: Orders & Channels */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
              <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                3
              </div>
              <div>
                <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Order Channels & Fulfillment Breakdown</h2>
                <p className="text-xs text-[#6B4F48]">Distribution across Counter POS, Customer QR self-orders, Dine-In, and Takeaway</p>
              </div>
            </div>
            {renderOrdersSection()}
          </div>

          {/* Section 4: Popular Items */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 pb-2 border-b border-[#EAD8C0]">
              <div className="w-6 h-6 rounded-lg bg-[#3A0A0F] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                4
              </div>
              <div>
                <h2 className="text-base font-black text-[#3A0A0F] tracking-tight">Popular Items & Product Sales Ranking</h2>
                <p className="text-xs text-[#6B4F48]">Top performing menu items ranked by quantity sold and revenue generated</p>
              </div>
            </div>
            {renderItemsSection()}
          </div>
        </div>
      )}

      {activeTab === 'sales' && renderSalesSection()}
      {activeTab === 'payments' && renderPaymentsSection()}
      {activeTab === 'orders' && renderOrdersSection()}
      {activeTab === 'items' && renderItemsSection()}
    </div>
  );
};

export default ReportsPage;
