import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Globe2,
  Store,
  ChevronRight,
} from 'lucide-react';
import { useSuperAdminStore } from '@/store/superAdmin';
import superAdminApi from '@/api/super-admin';
import { formatCurrency } from '@/lib/utils';
import { BranchSummary, SuperAdminOverview } from '@/types';
import ReportsPage from '@/pages/admin/ReportsPage';

export const SuperAdminReportsPage: React.FC = () => {
  const { activeBranchId, activeBranchName, setActiveBranch } = useSuperAdminStore();
  const queryClient = useQueryClient();

  const handleBranchChange = (newBranchId: string, newBranchName?: string) => {
    setActiveBranch(newBranchId, newBranchName);
    queryClient.invalidateQueries({ queryKey: ['reportDailySales'] });
    queryClient.invalidateQueries({ queryKey: ['reportPaymentSummary'] });
    queryClient.invalidateQueries({ queryKey: ['reportOrderSummary'] });
    queryClient.invalidateQueries({ queryKey: ['reportTopItems'] });
    queryClient.invalidateQueries({ queryKey: ['reportCategoryContribution'] });
    queryClient.invalidateQueries({ queryKey: ['reportAddonAnalytics'] });
    queryClient.invalidateQueries({ queryKey: ['reportStaffPerformance'] });
    queryClient.invalidateQueries({ queryKey: ['reportHourlySales'] });
    queryClient.invalidateQueries({ queryKey: ['superAdmin'] });
  };

  const { data: branches = [] } = useQuery<BranchSummary[]>({
    queryKey: ['superAdmin', 'branches'],
    queryFn: superAdminApi.getBranches,
  });

  const { data: overview } = useQuery<SuperAdminOverview>({
    queryKey: ['superAdmin', 'overview'],
    queryFn: superAdminApi.getOverview,
    enabled: activeBranchId === 'all',
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Scope Header Card */}
      <div className="p-5 sm:p-6 rounded-3xl bg-white border border-[#EAD8C0] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${
            activeBranchId === 'all'
              ? 'bg-amber-100 text-[#5B0F1B] border border-amber-200'
              : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
          }`}>
            {activeBranchId === 'all' ? (
              <Globe2 className="w-6 h-6" />
            ) : (
              <Store className="w-6 h-6 text-emerald-700" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className={`text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                activeBranchId === 'all'
                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                  : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
              }`}>
                {activeBranchId === 'all' ? 'Whole Business Consolidated' : 'Single Branch View'}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-[#3A0A0F] tracking-tight mt-0.5">
              {activeBranchId === 'all'
                ? 'Consolidated Analytics (All Branches)'
                : `${activeBranchName} — Reports`}
            </h1>
            <p className="text-xs text-gray-500 font-medium">
              {activeBranchId === 'all'
                ? 'Aggregated performance data across all operational branches'
                : 'Inspecting exact branch reports, hourly rush, cashiers, categories & sales'}
            </p>
          </div>
        </div>

        {/* Quick Branch Switcher Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {activeBranchId !== 'all' && (
            <button
              onClick={() => handleBranchChange('all', 'All Branches (Consolidated)')}
              className="px-3.5 py-2 rounded-xl bg-[#FAF4F2] hover:bg-[#3A0A0F] text-[#3A0A0F] hover:text-white border border-[#EAD8C0] text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Globe2 className="w-3.5 h-3.5" />
              <span>Switch to All Branches</span>
            </button>
          )}

          <div className="relative">
            <select
              value={activeBranchId}
              onChange={(e) => {
                const bId = e.target.value;
                if (bId === 'all') {
                  handleBranchChange('all', 'All Branches (Consolidated)');
                } else {
                  const found = branches.find((b) => b.id === bId);
                  handleBranchChange(bId, found ? found.name : 'Selected Branch');
                }
              }}
              className="px-3 py-2 text-xs font-bold bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 cursor-pointer"
            >
              <option value="all">🌐 All Branches (Consolidated)</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  🚚 {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* When activeBranchId is 'all', show Consolidated Overview Metrics & Leaderboard */}
      {activeBranchId === 'all' ? (
        <div className="space-y-6">
          {/* Company KPIs */}
          {overview && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm">
                <span className="text-xs font-bold text-[#7A5B51] uppercase tracking-wider block mb-1">
                  Total Fleet Revenue
                </span>
                <span className="text-2xl font-black text-[#3A0A0F]">
                  {formatCurrency(overview.totalCompanyRevenue)}
                </span>
                <p className="text-xs text-gray-400 mt-1">Across all branches</p>
              </div>

              <div className="p-5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm">
                <span className="text-xs font-bold text-[#7A5B51] uppercase tracking-wider block mb-1">
                  Total Fleet Orders
                </span>
                <span className="text-2xl font-black text-[#3A0A0F]">
                  {overview.totalCompanyOrders}
                </span>
                <p className="text-xs text-gray-400 mt-1">Orders fulfilled across fleet</p>
              </div>

              <div className="p-5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm">
                <span className="text-xs font-bold text-[#7A5B51] uppercase tracking-wider block mb-1">
                  Today's Consolidated Sales
                </span>
                <span className="text-2xl font-black text-[#3A0A0F]">
                  {formatCurrency(overview.todaySales.grossRevenue)}
                </span>
                <p className="text-xs text-emerald-600 font-semibold mt-1">
                  {overview.todaySales.ordersCount} orders today
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm">
                <span className="text-xs font-bold text-[#7A5B51] uppercase tracking-wider block mb-1">
                  Active Locations
                </span>
                <span className="text-2xl font-black text-[#3A0A0F]">
                  {overview.activeBranches} / {overview.totalBranches}
                </span>
                <p className="text-xs text-gray-400 mt-1">Branches operational</p>
              </div>
            </div>
          )}

          {/* Quick Branch Directory: Click any branch to see its exact reports */}
          <div className="p-6 rounded-3xl bg-white border border-[#EAD8C0] shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-black text-[#3A0A0F]">
                  Select a Branch to View Its Detailed Individual Report
                </h2>
                <p className="text-xs text-gray-500 font-medium">
                  Click any branch below to view its exact reports, category breakdown, hourly rush, add-ons, and cashier performance
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {branches.map((b) => (
                <button
                  key={b.id}
                  onClick={() => handleBranchChange(b.id, b.name)}
                  className="p-3.5 rounded-2xl border border-[#EAD8C0] bg-[#FAF4F2]/50 hover:bg-[#FAF4F2] hover:border-[#5B0F1B]/40 text-left transition-all group flex items-center justify-between shadow-sm cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-white border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B] shrink-0 group-hover:scale-105 transition-transform">
                      <Store className="w-4 h-4" />
                    </div>
                    <div className="truncate">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[#3A0A0F] text-xs truncate">
                          {b.name.replace('The Rolling Food Truck - ', '')}
                        </span>
                        {b.tokenPrefix && (
                          <span className="px-1 py-0.2 rounded bg-amber-100 text-amber-800 text-[9px] font-mono font-bold">
                            {b.tokenPrefix}
                          </span>
                        )}
                      </div>
                      {b.address && (
                        <p className="text-[10px] text-gray-400 truncate max-w-[200px]">
                          {b.address}
                        </p>
                      )}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-[#5B0F1B] group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                </button>
              ))}
            </div>
          </div>

          {/* Consolidated Reports View: Renders the standard ReportsPage in company-wide consolidated mode */}
          <div className="pt-2">
            <ReportsPage branchId="all" branchName="All Branches (Consolidated)" key="consolidated-reports" />
          </div>
        </div>
      ) : (
        /* When a specific branch is selected, renders the exact ReportsPage for that branch */
        <div className="space-y-4">
          <ReportsPage branchId={activeBranchId} branchName={activeBranchName} key={`branch-report-${activeBranchId}`} />
        </div>
      )}
    </div>
  );
};

export default SuperAdminReportsPage;
