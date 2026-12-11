import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Users,
  TrendingUp,
  DollarSign,
  ShoppingBag,
  ArrowUpRight,
  Store,
  Award,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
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
} from 'recharts';
import superAdminApi from '@/api/super-admin';
import { formatCurrency, cn } from '@/lib/utils';
import { SuperAdminOverview, BranchSummary } from '@/types';
import { useSuperAdminStore } from '@/store/superAdmin';
import PrintQueue from '@/components/pos/PrintQueue';
import Modal from '@/components/ui/Modal';

const BRANCH_COLORS = [
  '#3A0A0F',
  '#5B0F1B',
  '#7A1B28',
  '#9E2A2B',
  '#C05621',
  '#DD6B20',
  '#D69E2E',
  '#319795',
  '#2B6CB0',
  '#4C51BF',
  '#6B46C1',
  '#805AD5',
];

export const SuperAdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { setActiveBranch, activeBranchId } = useSuperAdminStore();

  // In-place modal states (No unwanted redirects)
  const [isDirectoryModalOpen, setIsDirectoryModalOpen] = useState(false);
  const [directorySearch, setDirectorySearch] = useState('');
  const [inspectBranch, setInspectBranch] = useState<
    (SuperAdminOverview['branchComparison'][0] & { rank: number }) | null
  >(null);

  // Fetch company overview
  const {
    data: overview,
    isLoading: isOverviewLoading,
    error,
    refetch: refetchOverview,
    isFetching: isFetchingOverview,
  } = useQuery<SuperAdminOverview>({
    queryKey: ['superAdmin', 'overview'],
    queryFn: superAdminApi.getOverview,
    refetchInterval: 30 * 1000,
  });

  // Fetch full branches directory with assigned admins
  const {
    data: branches = [],
    isLoading: isBranchesLoading,
    refetch: refetchBranches,
    isFetching: isFetchingBranches,
  } = useQuery<BranchSummary[]>({
    queryKey: ['superAdmin', 'branches'],
    queryFn: superAdminApi.getBranches,
  });

  const isRefreshing = isFetchingOverview || isFetchingBranches;

  const handleRefresh = async () => {
    await Promise.all([refetchOverview(), refetchBranches()]);
    toast.success('Fleet metrics refreshed');
  };

  if (isOverviewLoading || isBranchesLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-3">
        <div className="w-10 h-10 border-4 border-[#3A0A0F] border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-bold text-[#7A5B51]">Loading Executive Multi-Branch Overview...</p>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-2xl text-center">
        <p className="text-sm font-bold text-red-700">Failed to load company overview.</p>
        <p className="text-xs text-red-500 mt-1">Please ensure you have Super Admin permissions.</p>
      </div>
    );
  }

  const {
    totalBranches,
    activeBranches,
    totalAdmins,
    todaySales,
    salesTrend = [],
    branchComparison = [],
    totalCompanyRevenue,
    totalCompanyOrders,
  } = overview;

  // Filtered branches for directory modal
  const filteredDirectoryBranches = branches.filter((b) => {
    const q = directorySearch.toLowerCase();
    return (
      b.name.toLowerCase().includes(q) ||
      (b.address && b.address.toLowerCase().includes(q)) ||
      (b.phone && b.phone.includes(q)) ||
      (b.assignedAdmin?.name && b.assignedAdmin.name.toLowerCase().includes(q)) ||
      (b.assignedAdmin?.email && b.assignedAdmin.email.toLowerCase().includes(q))
    );
  });

  // Prepare Pie chart data for top branches
  const pieData = branchComparison
    .filter((b) => (b.totalGrossRevenue ?? b.grossRevenue ?? 0) > 0)
    .slice(0, 6)
    .map((b) => ({
      name: (b.branchName || b.name || '').replace('The Rolling Food Truck - ', ''),
      value: b.totalGrossRevenue ?? b.grossRevenue ?? 0,
    }));

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header - In-Place Functional Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-[#3A0A0F] tracking-tight">
            Multi-Branch Operations & Performance
          </h1>
          <p className="text-xs sm:text-sm text-[#7A5B51] font-semibold mt-0.5">
            Centralized control and consolidated analytics across all {totalBranches} food truck branches
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <PrintQueue branch={activeBranchId} readOnly />
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAF4F2] text-[#3A0A0F] border border-[#D5C2B1] text-xs sm:text-sm font-bold shadow-sm transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            title="Refresh fleet metrics in-place"
          >
            <RefreshCw className={cn('w-4 h-4 text-[#5B0F1B]', isRefreshing && 'animate-spin')} />
            <span>Refresh</span>
          </button>
          <button
            onClick={() => setIsDirectoryModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white text-xs sm:text-sm font-bold shadow-sm transition-all flex items-center gap-2 cursor-pointer"
          >
            <Users className="w-4 h-4" />
            <span>Branch & Admins Directory</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Branches */}
        <div className="p-5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-[#7A5B51] uppercase tracking-wider">
              Fleet Branches
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#3A0A0F]">
              <Store className="w-5 h-5 text-[#5B0F1B]" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-[#3A0A0F]">{totalBranches}</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              {activeBranches} Active
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-2 font-medium">All trucks online & operating</p>
        </div>

        {/* Today's Consolidated Revenue */}
        <div className="p-5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-[#7A5B51] uppercase tracking-wider">
              Today's Consolidated Sales
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#3A0A0F]">
              <DollarSign className="w-5 h-5 text-[#5B0F1B]" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-[#3A0A0F]">
              {formatCurrency(todaySales.grossRevenue)}
            </span>
          </div>
          <div className="flex items-center gap-2 mt-2 text-[11px] font-semibold text-gray-500">
            <span className="text-emerald-700">UPI: {formatCurrency(todaySales.upiRevenue)}</span>
            <span>•</span>
            <span className="text-amber-700">Cash: {formatCurrency(todaySales.cashRevenue)}</span>
            <span className="text-violet-700">Card: {formatCurrency(todaySales.cardRevenue)}</span>
          </div>
        </div>

        {/* Today's Consolidated Orders */}
        <div className="p-5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-[#7A5B51] uppercase tracking-wider">
              Today's Orders
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#3A0A0F]">
              <ShoppingBag className="w-5 h-5 text-[#5B0F1B]" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-[#3A0A0F]">{todaySales.ordersCount}</span>
            <span className="text-xs font-medium text-gray-500">orders</span>
          </div>
          <p className="text-xs text-gray-500 mt-2 font-medium">
            Avg Order Value: <span className="font-bold text-[#3A0A0F]">{formatCurrency(todaySales.averageOrderValue)}</span>
          </p>
        </div>

        {/* Total Admins & Lifetime Revenue */}
        <div className="p-5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-[#7A5B51] uppercase tracking-wider">
              Total Fleet Revenue
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#3A0A0F]">
              <TrendingUp className="w-5 h-5 text-[#5B0F1B]" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-black text-[#3A0A0F]">
              {formatCurrency(totalCompanyRevenue)}
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-2 font-medium">
            Across <span className="font-bold text-[#3A0A0F]">{totalCompanyOrders}</span> orders • {totalAdmins} branch admins
          </p>
        </div>
      </div>

      {/* Visual Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Sales Trend Chart (Last 7 Days) */}
        <div className="lg:col-span-2 p-6 rounded-3xl bg-white border border-[#EAD8C0] shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-black text-[#3A0A0F]">
                Fleet Sales Trend (Last 7 Days)
              </h2>
              <p className="text-xs text-gray-500 font-medium">
                Consolidated daily revenue across all branches in INR
              </p>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={salesTrend}
                margin={{ top: 24, right: 16, left: 0, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#F1E5D8" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(val) => {
                    const [y, m, d] = String(val).split('-');
                    if (y && m && d) {
                      const dateObj = new Date(Number(y), Number(m) - 1, Number(d));
                      return dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                    }
                    return val;
                  }}
                  stroke="#7A5B51"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis
                  stroke="#7A5B51"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                />
                <Tooltip
                  formatter={(value: any) => [formatCurrency(Number(value)), 'Consolidated Revenue']}
                  labelFormatter={(lbl) => {
                    const [y, m, d] = String(lbl).split('-');
                    if (y && m && d) {
                      const dateObj = new Date(Number(y), Number(m) - 1, Number(d));
                      return `Date: ${dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
                    }
                    return `Date: ${lbl}`;
                  }}
                  contentStyle={{
                    backgroundColor: '#FAF4F2',
                    borderRadius: '12px',
                    borderColor: '#EAD8C0',
                    fontSize: '12px',
                    fontWeight: 'bold',
                  }}
                />
                <Bar dataKey="revenue" fill="#3A0A0F" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Branch Revenue Contribution Pie Chart */}
        <div className="p-6 rounded-3xl bg-white border border-[#EAD8C0] shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-base font-black text-[#3A0A0F]">
              Top Revenue Branches
            </h2>
            <p className="text-xs text-gray-500 font-medium mb-4">
              Revenue contribution share by branch
            </p>

            <div className="h-56 w-full">
              {pieData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={75}
                      innerRadius={42}
                      paddingAngle={3}
                    >
                      {pieData.map((_, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={BRANCH_COLORS[index % BRANCH_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: any) => [formatCurrency(Number(value)), 'Revenue']}
                      contentStyle={{
                        backgroundColor: '#FAF4F2',
                        borderRadius: '10px',
                        borderColor: '#EAD8C0',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-gray-400">
                  No branch sales recorded yet
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
            <span className="text-xs font-bold text-gray-600">Active Branches Tracked</span>
            <span className="text-xs font-black text-[#3A0A0F]">{branchComparison.length} Trucks</span>
          </div>
        </div>
      </div>

      {/* Branch Performance Comparison Leaderboard */}
      <div className="p-6 rounded-3xl bg-white border border-[#EAD8C0] shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500" />
              <h2 className="text-lg font-black text-[#3A0A0F]">
                Branch Performance Leaderboard
              </h2>
            </div>
            <p className="text-xs text-gray-500 font-medium">
              Ranked comparison of all {totalBranches} food truck branch{totalBranches === 1 ? '' : 'es'}
            </p>
          </div>

          <button
            onClick={() => setIsDirectoryModalOpen(true)}
            className="text-xs font-bold text-[#5B0F1B] hover:text-[#7A1B28] flex items-center gap-1 self-start sm:self-auto cursor-pointer"
          >
            <span>View Branch & Admins Directory</span>
            <Users className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#EAD8C0] text-[#7A5B51] font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-3">Rank</th>
                <th className="py-3 px-3">Branch Name</th>
                <th className="py-3 px-3 text-right">Orders</th>
                <th className="py-3 px-3 text-right">Gross Revenue</th>
                <th className="py-3 px-3">Revenue Share</th>
                <th className="py-3 px-3 text-right">AOV</th>
                <th className="py-3 px-3 text-right">Payment Split</th>
                <th className="py-3 px-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 font-medium">
              {branchComparison.map((branch, index) => (
                <tr key={branch.branchId} className="hover:bg-[#FAF4F2]/60 transition-colors">
                  <td className="py-3 px-3">
                    <span
                      className={cn(
                        'inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold',
                        index === 0
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : index === 1
                          ? 'bg-slate-100 text-slate-700'
                          : index === 2
                          ? 'bg-orange-50 text-orange-800'
                          : 'text-gray-400'
                      )}
                    >
                      #{index + 1}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-bold text-[#3A0A0F]">{branch.branchName || branch.name}</div>
                    {branch.address && (
                      <div className="text-[11px] text-gray-400 truncate max-w-xs">{branch.address}</div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-[#3A0A0F]">
                    {branch.orderCount ?? branch.ordersCount ?? 0}
                  </td>
                  <td className="py-3 px-3 text-right font-black text-[#3A0A0F]">
                    {formatCurrency(branch.totalGrossRevenue ?? branch.grossRevenue ?? 0)}
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2">
                      <div className="w-20 bg-gray-100 rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-[#5B0F1B] h-2 rounded-full"
                          style={{ width: `${Math.min(branch.revenueContributionPct ?? branch.contributionPct ?? 0, 100)}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-bold text-[#7A5B51]">
                        {branch.revenueContributionPct ?? branch.contributionPct ?? 0}%
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-semibold text-gray-700">
                    {formatCurrency(branch.averageOrderValue ?? branch.aov ?? 0)}
                  </td>
                  <td className="py-3 px-3 text-right text-[11px] text-gray-500">
                    <span className="text-emerald-700 font-semibold">U: {formatCurrency(branch.upiRevenue ?? 0)}</span>
                    <span className="mx-1">/</span>
                    <span className="text-amber-700 font-semibold">C: {formatCurrency(branch.cashRevenue ?? 0)}</span>
                    <span className="text-violet-700 font-semibold">Card: {formatCurrency(branch.cardRevenue ?? 0)}</span>
                  </td>
                  <td className="py-3 px-3 text-center">
                    <button
                      onClick={() => setInspectBranch({ ...branch, rank: index + 1 })}
                      className="px-2.5 py-1 rounded-lg bg-[#FAF4F2] border border-[#EAD8C0] text-[#5B0F1B] hover:bg-[#5B0F1B] hover:text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1 mx-auto cursor-pointer"
                      title="Inspect branch performance in-place"
                    >
                      <span>Inspect</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* In-Place Modal 1: Fleet & Admins Directory */}
      <Modal
        isOpen={isDirectoryModalOpen}
        onClose={() => setIsDirectoryModalOpen(false)}
        maxWidth="2xl"
        title={
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B]">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#3A0A0F]">
                Fleet Branches & Admins Directory
              </h3>
              <p className="text-xs text-[#7A5B51] font-semibold">
                {branches.length} locations • {branches.filter((b) => b.assignedAdmin).length} assigned branch admins
              </p>
            </div>
          </div>
        }
      >
        <div className="flex flex-col max-h-[75vh]">
          {/* In-Modal Search */}
          <div className="relative mb-4">
            <Search className="w-4 h-4 absolute left-3 top-3 text-[#7A5B51]" />
            <input
              type="text"
              placeholder="Search branch, location, or admin name/email..."
              value={directorySearch}
              onChange={(e) => setDirectorySearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-[#FAF4F2] border border-[#D5C2B1] rounded-xl text-xs text-[#3A0A0F] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
            />
          </div>

          {/* Branch Cards List */}
          <div className="flex-1 overflow-y-auto space-y-3 pr-1 max-h-[50vh]">
            {filteredDirectoryBranches.map((branch) => (
              <div
                key={branch.id}
                className="p-4 rounded-2xl bg-white border border-[#EAD8C0] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-sm"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-black text-sm text-[#3A0A0F]">{branch.name}</span>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded text-[10px] font-bold border',
                        branch.isActive
                          ? 'bg-[#DDF0E4] text-[#1F5A34] border-[#BCE1C7]'
                          : 'bg-gray-100 text-gray-500 border-gray-200'
                      )}
                    >
                      {branch.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#7A5B51] flex flex-wrap items-center gap-3">
                    <span>{branch.address || 'Address not specified'}</span>
                    {branch.phone && (
                      <>
                        <span>•</span>
                        <span>{branch.phone}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] min-w-[210px] shrink-0">
                  <div className="text-[10px] font-bold text-[#7A5B51] uppercase tracking-wider mb-0.5">
                    Assigned Manager
                  </div>
                  {branch.assignedAdmin ? (
                    <div className="space-y-0.5">
                      <div className="font-bold text-[#3A0A0F] flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">{branch.assignedAdmin.name}</span>
                      </div>
                      <div className="text-[11px] text-gray-500 truncate">
                        {branch.assignedAdmin.email}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-amber-700 font-semibold flex items-center gap-1.5">
                      <UserX className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>No admin assigned</span>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {filteredDirectoryBranches.length === 0 && (
              <div className="py-8 text-center text-xs text-gray-400">
                No branches or admins match your search.
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#EAD8C0] mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => setIsDirectoryModalOpen(false)}
              className="px-4 py-2 rounded-xl bg-[#FAF4F2] hover:bg-[#EAD8C0] text-[#3A0A0F] border border-[#D5C2B1] font-bold text-xs transition-colors cursor-pointer"
            >
              Close Directory
            </button>
          </div>
        </div>
      </Modal>

      {/* In-Place Modal 2: Branch Performance Inspector */}
      <Modal
        isOpen={!!inspectBranch}
        onClose={() => setInspectBranch(null)}
        maxWidth="lg"
        title={
          inspectBranch ? (
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-100 border border-amber-300 flex items-center justify-center text-[#5B0F1B] font-black text-sm shrink-0">
                #{inspectBranch.rank}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black text-[#3A0A0F]">
                    {inspectBranch.branchName || inspectBranch.name || 'Branch Performance'}
                  </h3>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded text-[10px] font-bold border',
                      inspectBranch.isActive
                        ? 'bg-[#DDF0E4] text-[#1F5A34] border-[#BCE1C7]'
                        : 'bg-gray-100 text-gray-600 border-gray-300'
                    )}
                  >
                    {inspectBranch.isActive ? 'Active Branch' : 'Inactive Branch'}
                  </span>
                </div>
                <p className="text-xs text-[#7A5B51] font-semibold mt-0.5">
                  {inspectBranch.address || 'Fleet Food Truck'}
                  {inspectBranch.adminName && inspectBranch.adminName !== 'Unassigned'
                    ? ` • Manager: ${inspectBranch.adminName}`
                    : ''}
                </p>
              </div>
            </div>
          ) : undefined
        }
      >
        {inspectBranch && (
          <div>
            {/* 4 Metric Tiles */}
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div className="p-3.5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm">
                <span className="text-[10px] font-bold text-[#7A5B51] uppercase tracking-wider block">
                  Today's Gross Sales
                </span>
                <span className="text-xl font-black text-[#3A0A0F] mt-1 block">
                  {formatCurrency(inspectBranch.todayGrossSales ?? inspectBranch.todayGrossRevenue ?? 0)}
                </span>
                <span className="text-[10px] text-emerald-700 font-bold">
                  {inspectBranch.revenueContributionPct ?? inspectBranch.contributionPct ?? 0}% fleet revenue share
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm">
                <span className="text-[10px] font-bold text-[#7A5B51] uppercase tracking-wider block">
                  Total Orders
                </span>
                <span className="text-xl font-black text-[#3A0A0F] mt-1 block">
                  {inspectBranch.orderCount ?? inspectBranch.ordersCount ?? 0}
                </span>
                <span className="text-[10px] text-gray-500 font-semibold">
                  {inspectBranch.todayOrdersCount ?? inspectBranch.todayOrderCount ?? 0} order{(inspectBranch.todayOrdersCount ?? inspectBranch.todayOrderCount ?? 0) === 1 ? '' : 's'} today
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm">
                <span className="text-[10px] font-bold text-[#7A5B51] uppercase tracking-wider block">
                  Average Order Value
                </span>
                <span className="text-xl font-black text-[#3A0A0F] mt-1 block">
                  {formatCurrency(inspectBranch.averageOrderValue ?? inspectBranch.aov ?? 0)}
                </span>
                <span className="text-[10px] text-gray-500 font-semibold">
                  Per customer order
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm">
                <span className="text-[10px] font-bold text-[#7A5B51] uppercase tracking-wider block">
                  Fleet Revenue Rank
                </span>
                <span className="text-xl font-black text-[#5B0F1B] mt-1 block">
                  Rank #{inspectBranch.rank}
                </span>
                <span className="text-[10px] text-gray-500 font-semibold">
                  Across all {totalBranches} branch{totalBranches === 1 ? '' : 'es'}
                </span>
              </div>
            </div>

            {/* Payment Method Split */}
            <div className="p-3.5 rounded-2xl bg-white border border-[#EAD8C0] mb-5 space-y-2 text-xs shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold text-[#3A0A0F]">
                <span>Payment Method Split</span>
                <div className="flex items-center gap-3 text-[11px]">
                  <span className="text-emerald-700 font-semibold">UPI: {formatCurrency(inspectBranch.upiRevenue ?? 0)}</span>
                  <span>•</span>
                  <span className="text-amber-700 font-semibold">Cash: {formatCurrency(inspectBranch.cashRevenue ?? 0)}</span>
                  <span className="text-violet-700 font-semibold">Card: {formatCurrency(inspectBranch.cardRevenue ?? 0)}</span>
                </div>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-2.5 overflow-hidden flex">
                <div
                  className="bg-emerald-600 h-2.5 transition-all"
                  style={{
                    width: `${
                      (inspectBranch.totalGrossRevenue ?? inspectBranch.grossRevenue ?? 0) > 0
                        ? ((inspectBranch.upiRevenue ?? 0) /
                            (inspectBranch.totalGrossRevenue ?? inspectBranch.grossRevenue ?? 1)) *
                          100
                        : 0
                    }%`,
                  }}
                  title="UPI share"
                />
                <div
                  className="bg-amber-500 h-2.5 transition-all"
                  style={{
                    width: `${
                      (inspectBranch.totalGrossRevenue ?? inspectBranch.grossRevenue ?? 0) > 0
                        ? ((inspectBranch.cashRevenue ?? 0) /
                            (inspectBranch.totalGrossRevenue ?? inspectBranch.grossRevenue ?? 1)) *
                          100
                        : 0
                    }%`,
                  }}
                  title="Cash share"
                />
                <div
                  className="bg-violet-500 h-2.5 transition-all"
                  style={{
                    width: `${
                      (inspectBranch.totalGrossRevenue ?? inspectBranch.grossRevenue ?? 0) > 0
                        ? ((inspectBranch.cardRevenue ?? 0) /
                            (inspectBranch.totalGrossRevenue ?? inspectBranch.grossRevenue ?? 1)) *
                          100
                        : 0
                    }%`,
                  }}
                  title="Card share"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#EAD8C0] flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setActiveBranch(inspectBranch.branchId, inspectBranch.branchName || inspectBranch.name || '');
                  navigate('/super-admin/reports');
                }}
                className="text-xs font-bold text-[#5B0F1B] hover:text-[#7A1B28] flex items-center gap-1 cursor-pointer"
              >
                <span>View Full Branch Reports</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setInspectBranch(null)}
                className="px-4 py-2 rounded-xl bg-[#FAF4F2] hover:bg-[#EAD8C0] text-[#3A0A0F] border border-[#D5C2B1] font-bold text-xs transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default SuperAdminDashboardPage;
