import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Building2,
  Store,
  CreditCard,
  IndianRupee,
  AlertTriangle,
  Plus,
  Minus,
  Sliders,
  X,
  Search,
  RefreshCw,
  Lock,
} from 'lucide-react';
import saasOwnerApi, {
  CreateBusinessPayload,
  RenewSubscriptionPayload,
} from '@/api/saas-owner';
import { SaaSBusinessItem } from '@/types';
import { cn } from '@/lib/utils';

export const SaaSDashboardPage: React.FC = () => {
  const queryClient = useQueryClient();

  // In-place search & filter for overview table
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'expiring'>('all');

  // In-place Modals (Zero Redirection)
  const [limitModalBiz, setLimitModalBiz] = useState<SaaSBusinessItem | null>(null);
  const [newLimit, setNewLimit] = useState<number | string>(1);

  const [renewModalBiz, setRenewModalBiz] = useState<SaaSBusinessItem | null>(null);
  const [renewForm, setRenewForm] = useState<RenewSubscriptionPayload>({
    durationMonths: 12,
    amount: 15000,
    paymentMethod: 'UPI',
    referenceNote: '',
  });

  const [isOnboardModalOpen, setIsOnboardModalOpen] = useState(false);
  const [createBizForm, setCreateBizForm] = useState<CreateBusinessPayload>({
    name: '',
    address: '',
    phone: '',
    gstin: '',
    fssaiNumber: '',
    maxBranches: 1,
    subscriptionPlan: 'PRO',
    durationMonths: 12,
    adminName: '',
    adminEmail: '',
    adminPassword: '',
  });

  // Queries
  const {
    data: overview,
    isLoading: isOverviewLoading,
    refetch: refetchOverview,
    isFetching: isFetchingOverview,
  } = useQuery({
    queryKey: ['saasOwner', 'overview'],
    queryFn: saasOwnerApi.getOverview,
    refetchInterval: 30 * 1000,
  });

  const {
    data: businessList,
    isLoading: isBusinessesLoading,
    refetch: refetchBusinesses,
    isFetching: isFetchingBusinesses,
  } = useQuery({
    queryKey: ['saasOwner', 'businesses'],
    queryFn: saasOwnerApi.getBusinesses,
  });

  // In-place Update Branch Limit Mutation
  const updateLimitMutation = useMutation({
    mutationFn: ({ id, maxBranches }: { id: string; maxBranches: number }) =>
      saasOwnerApi.updateBranchLimit(id, maxBranches),
    onSuccess: (updated) => {
      toast.success(`Branch limit for "${updated.businessName}" updated to ${updated.maxBranches}`);
      queryClient.invalidateQueries({ queryKey: ['saasOwner'] });
      setLimitModalBiz(null);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to update branch limit');
    },
  });

  // In-place Renew Subscription Mutation
  const renewMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: RenewSubscriptionPayload }) =>
      saasOwnerApi.renewSubscription(id, payload),
    onSuccess: (data) => {
      toast.success(`Subscription renewed successfully for "${data.business.name}"!`);
      queryClient.invalidateQueries({ queryKey: ['saasOwner'] });
      setRenewModalBiz(null);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to renew subscription');
    },
  });

  // In-place Onboard Business Mutation
  const createBusinessMutation = useMutation({
    mutationFn: (payload: CreateBusinessPayload) => saasOwnerApi.createBusiness(payload),
    onSuccess: (created) => {
      toast.success(`Client business "${created.business.name}" onboarded successfully!`);
      queryClient.invalidateQueries({ queryKey: ['saasOwner'] });
      setIsOnboardModalOpen(false);
      setCreateBizForm({
        name: '',
        address: '',
        phone: '',
        gstin: '',
        fssaiNumber: '',
        maxBranches: 1,
        subscriptionPlan: 'PRO',
        durationMonths: 12,
        adminName: '',
        adminEmail: '',
        adminPassword: '',
      });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to onboard business');
    },
  });

  const handleRefresh = async () => {
    await Promise.all([refetchOverview(), refetchBusinesses()]);
    toast.success('Dashboard metrics refreshed');
  };

  const isRefreshing = isFetchingOverview || isFetchingBusinesses;

  if (isOverviewLoading || isBusinessesLoading) {
    return (
      <div className="flex items-center justify-center min-h-[300px] text-[#7A5B51]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#5B0F1B]"></div>
      </div>
    );
  }

  if (!overview || !businessList) return <p role="alert">Could not load the platform overview. Please refresh.</p>;

  const businesses = businessList;
  const kpis = [
    {
      title: 'Total Businesses',
      value: overview?.totalBusinesses ?? businesses.length,
      subtitle: `${overview?.activeBusinesses ?? 0} active organizations`,
      icon: Building2,
      badge: 'Clients',
    },
    {
      title: 'Total Branches Managed',
      value: overview?.totalBranches ?? 0,
      subtitle: 'Across all client businesses',
      icon: Store,
      badge: 'Branches',
    },
    {
      title: 'Active Subscriptions',
      value: overview?.activeSubscriptions ?? 0,
      subtitle: `${overview?.expiringSoonSubscriptions ?? 0} expiring within 7 days`,
      icon: CreditCard,
      badge: 'Licenses',
    },
    {
      title: 'Total Revenue Collected',
      value: `₹${(overview?.totalRevenueCollected ?? 0).toLocaleString('en-IN')}`,
      subtitle: `${overview?.totalPaymentsCount ?? 0} payments recorded`,
      icon: IndianRupee,
      badge: 'Earnings',
    },
  ];

  const filteredBusinesses = businesses.filter((biz) => {
    const matchesSearch =
      biz.name.toLowerCase().includes(search.toLowerCase()) ||
      (biz.phone && biz.phone.includes(search)) ||
      (biz.ownerAdmin?.email && biz.ownerAdmin.email.toLowerCase().includes(search.toLowerCase()));

    if (!matchesSearch) return false;

    if (filterTab === 'active') {
      return biz.isSaasActive && biz.subscriptionStatus !== 'EXPIRED';
    }
    if (filterTab === 'expiring') {
      return (
        biz.subscriptionStatus === 'EXPIRED' ||
        (biz.daysRemaining !== null && biz.daysRemaining <= 7)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      {/* Header Banner - Actionable, No Redirection */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-[#3A0A0F] tracking-tight">
            Executive Overview
          </h1>
          <p className="text-xs sm:text-sm text-[#7A5B51] font-semibold mt-0.5">
            Monitor client accounts, branch quotas, and software licenses across all food businesses
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAF4F2] text-[#3A0A0F] border border-[#D5C2B1] text-xs sm:text-sm font-bold shadow-sm transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            title="Refresh dashboard data in-place"
          >
            <RefreshCw className={cn('w-4 h-4 text-[#5B0F1B]', isRefreshing && 'animate-spin')} />
            <span>Refresh</span>
          </button>
          <button
            onClick={() => setIsOnboardModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white text-xs sm:text-sm font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Onboard Business</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <div
              key={idx}
              className="p-5 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm hover:shadow-md transition-shadow"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A5B51]">
                  {kpi.badge}
                </span>
                <div className="w-9 h-9 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B]">
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <h3 className="text-2xl font-black text-[#3A0A0F] tracking-tight">
                {kpi.value}
              </h3>
              <p className="text-xs text-[#7A5B51] font-semibold mt-1 truncate">
                {kpi.subtitle}
              </p>
            </div>
          );
        })}
      </div>

      {/* Expiring Subscriptions Banner - In-place Renewal Trigger */}
      {overview?.expiringBusinesses && overview.expiringBusinesses.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
            <div>
              <p className="font-bold text-amber-900 text-sm">
                {overview.expiringBusinesses.length} Subscription(s) Need Attention
              </p>
              <p className="text-amber-800 text-xs mt-0.5">
                Accounts approaching expiry or expired: {overview.expiringBusinesses.map((b) => b.name).join(', ')}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              const target = businesses.find((b) =>
                overview.expiringBusinesses?.some((eb) => eb.id === b.id)
              );
              if (target) {
                setRenewModalBiz(target);
              } else if (businesses.length > 0) {
                setRenewModalBiz(businesses[0]);
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-amber-800 hover:bg-amber-900 text-white font-bold text-xs transition-colors shrink-0 cursor-pointer flex items-center gap-1.5 self-start sm:self-auto"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Quick Renew</span>
          </button>
        </div>
      )}

      {/* Client Businesses Table with In-Place Search, Filters & Actions */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-[#3A0A0F]">
              Client Businesses & Branch Quotas
            </h2>
            <p className="text-xs text-[#7A5B51] font-semibold">
              Configure allowances and manage licenses directly from here
            </p>
          </div>

          {/* In-Place Search & Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-60">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#7A5B51]" />
              <input
                type="text"
                placeholder="Search clients..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-[#D5C2B1] rounded-xl text-xs text-[#3A0A0F] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
              />
            </div>
            <div className="flex items-center gap-1">
              {(['all', 'active', 'expiring'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setFilterTab(tab)}
                  className={cn(
                    'px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all capitalize cursor-pointer',
                    filterTab === tab
                      ? 'bg-[#5B0F1B] text-white shadow-sm'
                      : 'bg-white text-[#7A5B51] hover:text-[#3A0A0F] border border-[#D5C2B1]'
                  )}
                >
                  {tab === 'expiring' ? 'Needs Attention' : tab}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-white border border-[#EAD8C0] rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF4F2] text-[#7A5B51] border-b border-[#EAD8C0] uppercase tracking-wider text-[11px] font-bold">
                <tr>
                  <th className="py-3 px-5">Business Name</th>
                  <th className="py-3 px-5">Super Admin Contact</th>
                  <th className="py-3 px-5">Branch Allowance</th>
                  <th className="py-3 px-5">Subscription</th>
                  <th className="py-3 px-5">Status</th>
                  <th className="py-3 px-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAD8C0]/50">
                {filteredBusinesses.map((biz) => {
                  const quotaReached = biz.currentBranches >= biz.maxBranches;
                  const isExpiringOrExpired =
                    biz.subscriptionStatus === 'EXPIRED' ||
                    (biz.daysRemaining !== null && biz.daysRemaining <= 7);

                  return (
                    <tr key={biz.id} className="hover:bg-[#FAF4F2]/50 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B] font-bold">
                            {biz.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-[#3A0A0F] text-sm">{biz.name}</div>
                            <div className="text-[11px] text-[#7A5B51]">
                              {biz.currentBranches} outlet{biz.currentBranches === 1 ? '' : 's'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-5">
                        <div className="text-[#3A0A0F] font-semibold">
                          {biz.ownerAdmin?.name || 'Super Admin'}
                        </div>
                        <div className="text-[#7A5B51] text-[11px]">
                          {biz.ownerAdmin?.email || biz.phone || 'N/A'}
                        </div>
                      </td>

                      <td className="py-3.5 px-5">
                        <span
                          className={cn(
                            'px-2.5 py-1 rounded-lg font-bold text-xs border inline-flex items-center gap-1',
                            quotaReached
                              ? 'bg-amber-50 text-amber-900 border-amber-300'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          )}
                        >
                          {quotaReached && <Lock className="w-3 h-3 text-amber-700" />}
                          <span>{biz.currentBranches} of {biz.maxBranches} Allowed</span>
                        </span>
                      </td>

                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-[#3A0A0F]">{biz.subscriptionPlan}</span>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded text-[10px] font-bold uppercase',
                              biz.subscriptionStatus === 'EXPIRED'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-emerald-100 text-emerald-800'
                            )}
                          >
                            {biz.subscriptionStatus}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#7A5B51] mt-0.5">
                          {biz.daysRemaining !== null
                            ? biz.daysRemaining <= 0
                              ? 'Expired'
                              : `${biz.daysRemaining} days left`
                            : 'Unlimited'}
                        </div>
                      </td>

                      <td className="py-3.5 px-5">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold border',
                            biz.isSaasActive
                              ? 'bg-[#DDF0E4] text-[#1F5A34] border-[#BCE1C7]'
                              : 'bg-red-50 text-red-800 border-red-200'
                          )}
                        >
                          <span
                            className={cn(
                              'w-1.5 h-1.5 rounded-full',
                              biz.isSaasActive ? 'bg-[#1F5A34]' : 'bg-red-600'
                            )}
                          />
                          {biz.isSaasActive ? 'Active' : 'Suspended'}
                        </span>
                      </td>

                      {/* In-place Action Buttons - ZERO REDIRECTION */}
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          {isExpiringOrExpired && (
                            <button
                              onClick={() => setRenewModalBiz(biz)}
                              className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs transition-colors cursor-pointer"
                              title="Renew subscription in-place"
                            >
                              Renew
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setLimitModalBiz(biz);
                              setNewLimit(biz.maxBranches);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-[#FAF4F2] hover:bg-[#EAD8C0] text-[#3A0A0F] border border-[#D5C2B1] font-bold text-xs transition-colors cursor-pointer"
                            title="Set branch limit in-place"
                          >
                            Configure Limit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredBusinesses.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-gray-500">
                      No businesses matching criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* In-Place Modal 1: Configure Maximum Branch Limit */}
      {limitModalBiz && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white border border-[#EAD8C0] rounded-3xl max-w-md w-full p-6 text-[#3A0A0F] relative shadow-2xl animate-in zoom-in-95 my-auto">
            <button
              onClick={() => setLimitModalBiz(null)}
              className="absolute right-4 top-4 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-amber-100 border border-amber-300 flex items-center justify-center text-[#5B0F1B]">
                <Sliders className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#3A0A0F]">
                  Set Maximum Branch Limit
                </h3>
                <p className="text-xs text-[#7A5B51] font-semibold">{limitModalBiz.name}</p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] text-xs mb-4 space-y-1">
              <div className="flex justify-between text-[#7A5B51]">
                <span>Existing Branches:</span>
                <span className="font-bold text-[#3A0A0F]">{limitModalBiz.currentBranches}</span>
              </div>
              <div className="flex justify-between text-[#7A5B51]">
                <span>Current Limit:</span>
                <span className="font-bold text-[#5B0F1B]">{limitModalBiz.maxBranches}</span>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-xs font-bold text-[#3A0A0F] uppercase tracking-wider mb-2">
                  New Maximum Allowed Branches
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setNewLimit((prev) => Math.max(1, (Number(prev) || 1) - 1))
                    }
                    className="w-11 h-11 rounded-xl bg-[#FAF4F2] border border-[#D5C2B1] text-[#3A0A0F] hover:bg-[#EAD8C0] flex items-center justify-center font-bold text-base cursor-pointer transition-colors shadow-sm shrink-0"
                    title="Decrease by 1"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    placeholder="Enter limit"
                    value={newLimit}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '') {
                        setNewLimit('');
                      } else {
                        const num = parseInt(val, 10);
                        setNewLimit(isNaN(num) ? '' : Math.max(1, num));
                      }
                    }}
                    className="flex-1 text-center py-2.5 px-4 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] font-black text-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 shadow-inner"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setNewLimit((prev) => (Number(prev) || 1) + 1)
                    }
                    className="w-11 h-11 rounded-xl bg-[#FAF4F2] border border-[#D5C2B1] text-[#3A0A0F] hover:bg-[#EAD8C0] flex items-center justify-center font-bold text-base cursor-pointer transition-colors shadow-sm shrink-0"
                    title="Increase by 1"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <div className="mt-2.5 space-y-2">
                  {Number(newLimit || 0) < limitModalBiz.currentBranches ? (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
                      <p className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                        Cannot reduce limit below active branches!
                      </p>
                      <p className="text-[11px] leading-relaxed">
                        This business currently has <strong>{limitModalBiz.currentBranches} branches</strong> configured. You cannot lower the limit to {newLimit}. Please delete excess branches in the <strong>"View Branches"</strong> list first before decreasing the allowed limit.
                      </p>
                    </div>
                  ) : Number(newLimit || 0) === limitModalBiz.currentBranches ? (
                    <p className="text-[11px] font-medium text-amber-800">
                      ⚠️ Current branches: {limitModalBiz.currentBranches}. The business will be at maximum capacity and cannot add new branches.
                    </p>
                  ) : (
                    <p className="text-[11px] font-medium text-emerald-700">
                      ✓ Business will be allowed to create {Number(newLimit) - limitModalBiz.currentBranches} additional branch(es).
                    </p>
                  )}
                  <p className="text-[11px] text-[#7A5B51] font-semibold text-right">
                    Type any number or use - / +
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EAD8C0]">
                <button
                  type="button"
                  onClick={() => setLimitModalBiz(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-[#7A5B51] hover:text-[#3A0A0F] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    updateLimitMutation.isPending ||
                    !newLimit ||
                    Number(newLimit) < limitModalBiz.currentBranches
                  }
                  onClick={() => {
                    const parsed = Math.max(1, Number(newLimit) || 1);
                    updateLimitMutation.mutate({
                      id: limitModalBiz.id,
                      maxBranches: parsed,
                    });
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white text-xs font-bold shadow-md transition-all cursor-pointer disabled:opacity-50"
                >
                  {updateLimitMutation.isPending ? 'Saving...' : 'Save Limit'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* In-Place Modal 2: Quick Renew Subscription */}
      {renewModalBiz && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white border border-[#EAD8C0] rounded-3xl max-w-md w-full p-6 text-[#3A0A0F] relative shadow-2xl animate-in zoom-in-95 my-auto">
            <button
              onClick={() => setRenewModalBiz(null)}
              className="absolute right-4 top-4 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-amber-100 border border-amber-300 flex items-center justify-center text-[#5B0F1B]">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#3A0A0F]">Quick Renew Subscription</h3>
                <p className="text-xs text-[#7A5B51] font-semibold">{renewModalBiz.name}</p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] text-xs mb-4 space-y-1">
              <div className="flex justify-between text-[#7A5B51]">
                <span>Current Plan:</span>
                <span className="font-bold text-[#3A0A0F]">{renewModalBiz.subscriptionPlan}</span>
              </div>
              <div className="flex justify-between text-[#7A5B51]">
                <span>Status:</span>
                <span className="font-bold uppercase text-[#5B0F1B]">
                  {renewModalBiz.subscriptionStatus}
                </span>
              </div>
              <div className="flex justify-between text-[#7A5B51]">
                <span>Current Expiry:</span>
                <span className="font-bold text-[#3A0A0F]">
                  {renewModalBiz.subscriptionEnd
                    ? new Date(renewModalBiz.subscriptionEnd).toLocaleDateString('en-IN')
                    : 'Not set'}
                </span>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                renewMutation.mutate({
                  id: renewModalBiz.id,
                  payload: renewForm,
                });
              }}
              className="space-y-4 text-xs"
            >
              <div>
                <label className="block text-[#3A0A0F] font-bold mb-1.5">
                  Renewal Duration (Months) *
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[1, 3, 6, 12].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setRenewForm({ ...renewForm, durationMonths: m })}
                      className={cn(
                        'py-2 rounded-xl font-bold border transition-all text-xs cursor-pointer',
                        renewForm.durationMonths === m
                          ? 'bg-[#5B0F1B] text-white border-[#5B0F1B] shadow-sm'
                          : 'bg-[#FAF4F2] text-[#3A0A0F] border-[#D5C2B1] hover:bg-[#EAD8C0]'
                      )}
                    >
                      {m} {m === 1 ? 'Month' : 'Months'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">
                    Payment Amount (₹) *
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={renewForm.amount}
                    onChange={(e) =>
                      setRenewForm({ ...renewForm, amount: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] font-bold focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>
                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">Payment Method</label>
                  <select
                    value={renewForm.paymentMethod}
                    onChange={(e) =>
                      setRenewForm({ ...renewForm, paymentMethod: e.target.value as any })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-semibold"
                  >
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CASH">Cash</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="GATEWAY">Online Gateway</option>
                  </select>
                </div>
              </div>

              {renewForm.amount === 0 && (
                <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  This extends access and creates a ₹0 invoice marked paid. No money is collected.
                </p>
              )}
              <div>
                <label className="block text-[#3A0A0F] font-bold mb-1">Reference / Note</label>
                <input
                  type="text"
                  placeholder="e.g. Received via GPay, UTR #..."
                  value={renewForm.referenceNote || ''}
                  onChange={(e) =>
                    setRenewForm({ ...renewForm, referenceNote: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EAD8C0]">
                <button
                  type="button"
                  onClick={() => setRenewModalBiz(null)}
                  className="px-4 py-2 rounded-xl font-bold text-[#7A5B51] hover:text-[#3A0A0F] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={renewMutation.isPending}
                  className="px-5 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white font-bold shadow-md transition-all cursor-pointer"
                >
                  {renewMutation.isPending ? 'Renewing...' : 'Confirm & Renew'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* In-Place Modal 3: Onboard New Business */}
      {isOnboardModalOpen && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white border border-[#EAD8C0] rounded-3xl max-w-lg w-full p-6 text-[#3A0A0F] relative shadow-2xl animate-in zoom-in-95 max-h-[90vh] overflow-y-auto my-auto">
            <button
              onClick={() => setIsOnboardModalOpen(false)}
              className="absolute right-4 top-4 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B]">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#3A0A0F]">
                  Onboard New Restaurant Business
                </h3>
                <p className="text-xs text-[#7A5B51] font-semibold">
                  Create tenant account with initial branch limit
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createBusinessMutation.mutate(createBizForm);
              }}
              className="space-y-4 text-xs"
            >
              <div className="border-b border-[#EAD8C0] pb-3 space-y-3">
                <h4 className="text-[11px] font-bold text-[#5B0F1B] uppercase tracking-wider">
                  1. Business Profile
                </h4>
                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">
                    Business / Restaurant Name *
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. Royal Biryani & Kebabs"
                    value={createBizForm.name}
                    onChange={(e) =>
                      setCreateBizForm({ ...createBizForm, name: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[#3A0A0F] font-bold mb-1">Contact Phone</label>
                    <input
                      type="text"
                      placeholder="+91 9876543210"
                      value={createBizForm.phone || ''}
                      onChange={(e) =>
                        setCreateBizForm({ ...createBizForm, phone: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[#3A0A0F] font-bold mb-1">City / Address</label>
                    <input
                      type="text"
                      placeholder="City, State"
                      value={createBizForm.address || ''}
                      onChange={(e) =>
                        setCreateBizForm({ ...createBizForm, address: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                    />
                  </div>
                </div>
              </div>

              <div className="border-b border-[#EAD8C0] pb-3 space-y-3">
                <h4 className="text-[11px] font-bold text-[#5B0F1B] uppercase tracking-wider">
                  2. Branch Quota & Plan
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[#3A0A0F] font-bold mb-1">
                      Max Branch Limit *
                    </label>
                    <input
                      required
                      type="number"
                      min="1"
                      value={createBizForm.maxBranches}
                      onChange={(e) =>
                        setCreateBizForm({
                          ...createBizForm,
                          maxBranches: parseInt(e.target.value) || 1,
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] font-bold focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[#3A0A0F] font-bold mb-1">Plan Tier</label>
                    <select
                      value={createBizForm.subscriptionPlan}
                      onChange={(e) =>
                        setCreateBizForm({ ...createBizForm, subscriptionPlan: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-semibold"
                    >
                      <option value="STARTER">STARTER</option>
                      <option value="PRO">PRO</option>
                      <option value="ENTERPRISE">ENTERPRISE</option>
                      <option value="CUSTOM">CUSTOM</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="pb-2 space-y-3">
                <h4 className="text-[11px] font-bold text-[#5B0F1B] uppercase tracking-wider">
                  3. Super Admin Credentials (Business Owner)
                </h4>
                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">Owner Name *</label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. Ramesh Kumar"
                    value={createBizForm.adminName}
                    onChange={(e) =>
                      setCreateBizForm({
                        ...createBizForm,
                        adminName: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[#3A0A0F] font-bold mb-1">Email *</label>
                    <input
                      required
                      type="email"
                      placeholder="admin@restaurant.com"
                      value={createBizForm.adminEmail}
                      onChange={(e) =>
                        setCreateBizForm({
                          ...createBizForm,
                          adminEmail: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[#3A0A0F] font-bold mb-1">Password *</label>
                    <input
                      required
                      type="password"
                      minLength={15}
                      placeholder="At least 15 characters"
                      value={createBizForm.adminPassword}
                      onChange={(e) =>
                        setCreateBizForm({
                          ...createBizForm,
                          adminPassword: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EAD8C0]">
                <button
                  type="button"
                  onClick={() => setIsOnboardModalOpen(false)}
                  className="px-4 py-2 rounded-xl font-bold text-[#7A5B51] hover:text-[#3A0A0F] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createBusinessMutation.isPending}
                  className="px-5 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white font-bold shadow-md transition-all cursor-pointer"
                >
                  {createBusinessMutation.isPending ? 'Onboarding...' : 'Onboard Business'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default SaaSDashboardPage;
