import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  IndianRupee,
  ShoppingBag,
  Smartphone,
  CreditCard,
  Banknote,
  Printer,
  TrendingUp,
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

import settingsApi from '@/api/settings';
import { useSuperAdminStore } from '@/store/superAdmin';
import reportsApi from '@/api/reports';
import printJobsApi from '@/api/print-jobs';
import { formatCurrency, formatTime, formatDate } from '@/lib/utils';
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card';
import { OrderStatusBadge, OrderTypeBadge } from '@/components/ui/Badge';
import Spinner from '@/components/ui/Spinner';
import { useAuth } from '@/hooks/useAuth';

export const DashboardPage: React.FC = () => {
  const { user, business } = useAuth();
  const branchId = business?.id || user?.businessId || (user as any)?.business_id;

  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 7);
  const startDate = weekStart.toISOString().slice(0, 10);

  const branch = useSuperAdminStore(state => state.activeBranchId);
  const { data: services, isLoading: loadingServices } = useQuery({
    queryKey: ['pos-service-types', user?.id, branch],
    queryFn: settingsApi.getOrderServices,
  });
  // Fetch the days shown in the dashboard chart.
  const { data: dailySales = [], isLoading: loadingSales, isError: salesFailed } = useQuery({
    queryKey: ['dailySales', branchId, startDate],
    queryFn: () => reportsApi.getDailySales({ startDate }),
    staleTime: 15000,
  });

  // Refresh collections across the branch-local midnight while the dashboard is open.
  const { data: todayCollections, isLoading: loadingCollections, isError: collectionsFailed } = useQuery({
    queryKey: ['todayCollections', branchId],
    queryFn: reportsApi.getTodayCollections,
    refetchInterval: 30000,
    staleTime: 15000,
  });

  // Fetch top items
  const { data: topItems = [], isLoading: loadingTop, isError: topFailed } = useQuery({
    queryKey: ['monthlyTopItems', branchId],
    queryFn: reportsApi.getMonthlyTopItems,
    refetchInterval: 30000,
    staleTime: 15000,
  });

  // Fetch recent orders
  const { data: recentOrders = [], isLoading: loadingRecent, isError: recentFailed } = useQuery({
    queryKey: ['dashboardRecentOrders', branchId],
    queryFn: reportsApi.getRecentOrders,
    staleTime: 15000,
  });

  // Fetch printer status
  const { data: printerStatus } = useQuery({
    queryKey: ['printerStatus', branchId],
    queryFn: () => printJobsApi.getPrinterStatus(),
    staleTime: 10 * 1000,
    refetchInterval: 15000,
  });


  // Summary Metrics (today)
  const todayStr = React.useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  const todaySales = React.useMemo(() => {
    const found = dailySales.find((d) => d.date?.split('T')[0] === todayStr);
    return (
      found || {
        grossSales: 0,
        totalOrders: 0,
        cashCollections: 0,
        upiCollections: 0, cardCollections:0,
        counterOrdersCount: 0,
        qrOrdersCount: 0,
      }
    );
  }, [dailySales, todayStr]);

  // 7-day sales chart data: Exact continuous 7 days ending today in strict ascending order
  const chartData = React.useMemo(() => {
    const salesByDate: Record<string, any> = {};
    dailySales.forEach((d) => {
      const key = d.date?.split('T')[0];
      if (key) salesByDate[key] = d;
    });

    const result = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const dateKey = `${y}-${m}-${day}`;

      const stat = salesByDate[dateKey];
      result.push({
        date: formatDate(dateKey, 'dd MMM'),
        revenue: stat?.grossSales || 0,
        orders: stat?.totalOrders || 0,
      });
    }

    return result;
  }, [dailySales]);

  // Pie chart data: Counter vs QR
  const pieData = [
    { name: 'Counter POS', value: todaySales.counterOrdersCount || 0, color: '#3A0A0F' },
    { name: 'Customer QR', value: todaySales.qrOrdersCount || 0, color: '#EAD8C0' },
  ];

  if (salesFailed && !dailySales.length) return <p role="alert">Could not load dashboard sales. Please refresh.</p>;
  if (loadingServices || loadingSales || loadingCollections || loadingTop || loadingRecent) {
    return (
      <div className="py-24 flex items-center justify-center">
        <Spinner size="lg" label="Loading dashboard metrics..." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {(topFailed || recentFailed || collectionsFailed || salesFailed) && (
        <p role="alert" className="text-sm text-red-700">Some dashboard data could not be refreshed. Please reload before using these totals.</p>
      )}
      {/* Top Banner & Printer Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#3A0A0F] tracking-tight">Executive Dashboard</h1>
          <p className="text-sm text-[#6B4F48] mt-0.5">Live operational overview for today</p>
        </div>

        {/* Printer Status Pill */}
        <div className="flex items-center gap-2 bg-[#FDF6EC] px-4 py-2 rounded-xl border border-[#EAD8C0] shadow-xs text-xs">
          <div
            className={`w-2.5 h-2.5 rounded-full ${
              printerStatus?.connected ? 'bg-[#1F5A34] animate-pulse' : 'bg-red-500'
            }`}
          />
          <Printer className="w-4 h-4 text-[#6B4F48]" />
          <span className="font-semibold text-[#3A0A0F]">Thermal Printer:</span>
          <span
            className={`font-bold ${
              printerStatus?.connected ? 'text-[#1F5A34]' : 'text-red-700'
            }`}
          >
            {printerStatus?.connected ? 'Connected' : 'Offline / Standby'}
          </span>
        </div>
      </div>

      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3">
        {[
          { label: "Today's Revenue", value: formatCurrency(todaySales.grossSales || 0), Icon: IndianRupee },
          { label: !services ? "Today's Paid Sales" : services.billingMode === 'POSTPAID' ? "Today's Paid Bills" : "Today's Orders", value: todaySales.totalOrders || 0, Icon: ShoppingBag },
          { label: "Today's Cash Collections", value: todayCollections && formatCurrency(todayCollections.cashTotal), Icon: Banknote },
          { label: "Today's UPI Collections", value: todayCollections && formatCurrency(todayCollections.upiTotal), Icon: Smartphone },
          { label: "Today's Card Collections", value: todayCollections && formatCurrency(todayCollections.cardTotal), Icon: CreditCard },
        ].map(({label, value, Icon}) => (
          <div key={label} className="flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-[#EAD8C0] bg-[#FDF6EC] p-4">
            <dt className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide text-[#6B4F48]">
              {label}
              <span aria-hidden="true" className="shrink-0 rounded-lg bg-[#EAD8C0] p-2 text-[#3A0A0F]"><Icon size={18} /></span>
            </dt>
            <dd className="break-all text-2xl font-black leading-tight tracking-tight text-[#3A0A0F] tabular-nums">{value ?? '—'}</dd>
          </div>
        ))}
      </dl>

      {/* Charts Section: Revenue 7 Days + Order Source Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Revenue BarChart (2 cols) */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Sales Trend (Last 7 Days)</CardTitle>
              <p className="text-xs text-[#6B4F48]">Daily gross revenue in INR</p>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-[#1F5A34] font-semibold bg-[#DDF0E4] border border-[#BCE1C7] px-2.5 py-1 rounded-lg">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Healthy Growth</span>
            </div>
          </CardHeader>
          <CardBody>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 24, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAD8C0" opacity={0.6} />
                  <XAxis dataKey="date" stroke="#6B4F48" fontSize={11} tickLine={false} />
                  <YAxis stroke="#6B4F48" fontSize={11} tickLine={false} />
                  <Tooltip
                    formatter={(value: any) => [formatCurrency(Number(value)), 'Revenue']}
                    contentStyle={{ borderRadius: '14px', border: '1px solid #EAD8C0', backgroundColor: '#FDF6EC', color: '#3A0A0F', boxShadow: '0 4px 12px -2px rgba(58, 10, 15, 0.08)' }}
                  />
                  <Bar dataKey="revenue" fill="#3A0A0F" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>

        {/* Order Source PieChart (1 col) */}
        <Card>
          <CardHeader>
            <CardTitle>Today’s Order Sources</CardTitle>
          </CardHeader>
          <CardBody>
            <div className="h-48 w-full flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={75}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {pieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend verticalAlign="bottom" height={36} iconType="circle" />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Recent Orders & Popular Items */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Orders Table (2 cols) */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Recent Orders</CardTitle>
            <span className="text-xs text-slate-400">Last 10 transactions</span>
          </CardHeader>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                  <tr>
                    <th className="py-3 px-4">Order #</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Items</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentOrders.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-slate-400">
                        No orders recorded yet today
                      </td>
                    </tr>
                  ) : (
                    recentOrders.map((order) => (
                      <tr key={order.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">
                          #{order.tokenNumber || order.orderNumber}
                        </td>
                        <td className="py-3 px-4">
                          <OrderTypeBadge type={order.orderType} />
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {order.itemCount} item{order.itemCount > 1 ? 's' : ''}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">
                          {formatCurrency(order.grandTotal)}
                        </td>
                        <td className="py-3 px-4">
                          <OrderStatusBadge status={order.orderStatus} />
                        </td>
                        <td className="py-3 px-4 text-slate-400 font-mono">
                          {formatTime(order.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>

        {/* Popular Items List (1 col) */}
        <Card>
          <CardHeader>
            <CardTitle>Top Selling Items This Month</CardTitle>
          </CardHeader>
          <CardBody className="p-4 space-y-3">
            {topItems.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">No item sales recorded</p>
            ) : (
              topItems.map((item, idx) => (
                <div
                  key={item.menuItemId || idx}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0]"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-lg bg-[#EAD8C0] text-[#3A0A0F] flex items-center justify-center font-bold text-xs">
                      #{idx + 1}
                    </span>
                    <div>
                      <h4 className="text-xs font-bold text-[#3A0A0F] leading-snug">{item.name}</h4>
                      <p className="text-[10px] text-[#6B4F48]">{item.categoryName || 'Food Item'}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-bold text-[#3A0A0F]">{item.quantitySold} sold</p>
                    <p className="text-[10px] text-[#3A0A0F] font-semibold">{formatCurrency(item.revenue)}</p>
                  </div>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
};

export default DashboardPage;
