import Spinner from '@/components/ui/Spinner';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Building2,
  ChevronDown,
  Store,
  Plus,
  Minus,
  Search,
  Edit2,
  Sliders,
  X,
  Power,
  Lock,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import saasOwnerApi, {
  CreateBusinessPayload,
  CreateBranchForBusinessPayload,
} from '@/api/saas-owner';
import { SaaSBusinessItem } from '@/types';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export const SaaSBusinessesPage: React.FC = () => {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'suspended'>('all');

  // Modals
  const [isAddBusinessModalOpen, setIsAddBusinessModalOpen] = useState(false);
  const [limitModalBiz, setLimitModalBiz] = useState<SaaSBusinessItem | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [addBranchForBiz, setAddBranchForBiz] = useState<SaaSBusinessItem | null>(null);
  const [statusConfirmBiz, setStatusConfirmBiz] = useState<SaaSBusinessItem | null>(null);
  const [deleteBranchConfirm, setDeleteBranchConfirm] = useState<{ businessId: string; branch: any } | null>(null);

  // Form states
  const [newLimit, setNewLimit] = useState<number | string>(1);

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

  const [createBranchForm, setCreateBranchForm] = useState<CreateBranchForBusinessPayload>({
    name: '',
    address: '',
    phone: '',
    tokenPrefix: '',
    adminName: '',
    adminEmail: '',
    adminPassword: '',
  });

  // Query businesses
  const { data: businesses = [], isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ['saasOwner', 'businesses'],
    queryFn: saasOwnerApi.getBusinesses,
  });

  const [limitsEditor, setLimitsEditor] = useState<{ id: string; staff: string; tables: string } | null>(null);
  const saveLimits = useMutation({
    mutationFn: ({businessId, branchId, limits}: {businessId: string; branchId: string; limits: {maxStaff?:number|null; maxTables?:number|null}}) =>
      saasOwnerApi.updateBranchLimits(businessId, branchId, limits),
    onSuccess: () => {
      setLimitsEditor(null);
      queryClient.invalidateQueries({queryKey: ['saasOwner', 'businesses']});
      toast.success('Branch limits saved');
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Could not save branch limits'),
  });

  function editLimits(branch: {id: string; name: string; maxStaff: number | null; maxTables: number | null}) {
    return <button type="button" title={`Edit staff and table limits for ${branch.name}`}
      aria-label={`Edit staff and table limits for ${branch.name}`}
      className="rounded border border-[#EAD8C0] p-1.5 text-[#5B0F1B] hover:bg-[#FAF4F2]"
      onClick={() => setLimitsEditor({id: branch.id, staff: branch.maxStaff?.toString() ?? '', tables: branch.maxTables?.toString() ?? ''})}>
      <Edit2 className="w-3.5 h-3.5" />
    </button>;
  }
  const viewBranchesBiz = businesses.find(b => b.id === expandedId);
  const editingBranch = viewBranchesBiz?.id === limitsEditor?.id ? viewBranchesBiz :
    viewBranchesBiz?.branches.find(b => b.id === limitsEditor?.id);

  // Update Branch Limit Mutation
  const updateLimitMutation = useMutation({
    mutationFn: ({ id, maxBranches }: { id: string; maxBranches: number }) =>
      saasOwnerApi.updateBranchLimit(id, maxBranches),
    onSuccess: (updated) => {
      toast.success(`Branch limit for "${updated.businessName}" set to ${updated.maxBranches}`);
      queryClient.invalidateQueries({ queryKey: ['saasOwner'] });
      setLimitModalBiz(null);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to update branch limit');
    },
  });

  // Toggle SaaS Software Access Mutation
  const toggleStatusMutation = useMutation({
    mutationFn: (id: string) => saasOwnerApi.toggleBusinessStatus(id),
    onSuccess: (data) => {
      toast.success(
        `Business access ${data.is_saas_active ? 'ACTIVATED' : 'SUSPENDED'} for "${data.name}"`
      );
      queryClient.invalidateQueries({ queryKey: ['saasOwner'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to toggle status');
    },
  });

  // Toggle Individual Branch SaaS Access
  const toggleBranchStatusMutation = useMutation({
    mutationFn: ({ businessId, branchId }: { businessId: string; branchId: string }) =>
      saasOwnerApi.toggleBranchStatus(businessId, branchId),
    onSuccess: (data) => {
      toast.success(
        `Branch "${data.name}" software access ${data.isSaasActive ? 'ACTIVATED' : 'SUSPENDED'}`
      );
      queryClient.invalidateQueries({ queryKey: ['saasOwner'] });
    },
    onError: (err: any) => {
      toast.error(
        err.response?.data?.error || err.response?.data?.message || 'Failed to toggle branch status'
      );
    },
  });

  // Delete Individual Branch Mutation
  const deleteBranchMutation = useMutation({
    mutationFn: ({ businessId, branchId }: { businessId: string; branchId: string }) =>
      saasOwnerApi.deleteBranch(businessId, branchId),
    onSuccess: (data) => {
      toast.success(data?.message || 'Branch deleted successfully');
      setDeleteBranchConfirm(null);
      queryClient.invalidateQueries({ queryKey: ['saasOwner'] });
    },
    onError: (err: any) => {
      toast.error(
        err.response?.data?.error || err.response?.data?.message || 'Failed to delete branch'
      );
    },
  });

  // Create Business Mutation
  const createBusinessMutation = useMutation({
    mutationFn: (payload: CreateBusinessPayload) => saasOwnerApi.createBusiness(payload),
    onSuccess: (created) => {
      toast.success(`Client business "${created.business.name}" onboarded successfully!`);
      queryClient.invalidateQueries({ queryKey: ['saasOwner'] });
      setIsAddBusinessModalOpen(false);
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

  // Create Branch for Client Mutation
  const createBranchMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: CreateBranchForBusinessPayload }) =>
      saasOwnerApi.createBranchForBusiness(id, payload),
    onSuccess: (created) => {
      toast.success(`Branch "${created.branch.name}" created for business!`);
      queryClient.invalidateQueries({ queryKey: ['saasOwner'] });
      setAddBranchForBiz(null);
      setCreateBranchForm({
        name: '',
        address: '',
        phone: '',
        tokenPrefix: '',
        adminName: '',
        adminEmail: '',
        adminPassword: '',
      });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || err.response?.data?.error || 'Failed to create branch');
    },
  });

  const filteredBusinesses = businesses.filter((b) => {
    const matchesSearch =
      b.name.toLowerCase().includes(search.toLowerCase()) ||
      (b.phone && b.phone.includes(search)) ||
      (b.ownerAdmin?.email && b.ownerAdmin.email.toLowerCase().includes(search.toLowerCase()));

    const matchesStatus =
      filterStatus === 'all'
        ? true
        : filterStatus === 'active'
        ? b.isSaasActive
        : !b.isSaasActive;

    return matchesSearch && matchesStatus;
  });

  if (isPending) return <Spinner label="Loading businesses…" />;
  if (isError) return <p role="alert">Could not load businesses. <button className="underline" onClick={() => void refetch()}>Retry</button></p>;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      {isFetching && <p role="status" className="text-sm font-semibold text-[#7A5B51]">Refreshing businesses…</p>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Building2 className="w-6 h-6 text-[#5B0F1B]" />
            <h1 className="text-2xl font-black text-[#3A0A0F] tracking-tight">
              Businesses & Branch Limits
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#7A5B51] font-semibold mt-0.5">
            Configure allowed branch allowances and manage platform software access
          </p>
        </div>

        <button
          onClick={() => setIsAddBusinessModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white text-xs sm:text-sm font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Onboard New Business</span>
        </button>
      </div>

      {/* Clean Search & Filter Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-[#EAD8C0] flex flex-col sm:flex-row items-center justify-between gap-3 shadow-sm">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3 top-3 text-[#7A5B51]" />
          <input
            type="text"
            placeholder="Search businesses..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-[#FAF4F2] border border-[#D5C2B1] rounded-xl text-xs text-[#3A0A0F] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
          />
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="text-xs font-semibold text-[#7A5B51]">Status:</span>
          {(['all', 'active', 'suspended'] as const).map((status) => (
            <button
              key={status}
              onClick={() => setFilterStatus(status)}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs font-bold transition-all capitalize cursor-pointer',
                filterStatus === status
                  ? 'bg-[#5B0F1B] text-white shadow-sm'
                  : 'bg-[#FAF4F2] text-[#7A5B51] hover:text-[#3A0A0F] border border-[#D5C2B1]'
              )}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Businesses Table */}
      <div className="bg-white border border-[#EAD8C0] rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF4F2] text-[#7A5B51] border-b border-[#EAD8C0] uppercase tracking-wider text-[11px] font-bold">
              <tr>
                <th className="py-3 px-5">Restaurant / Business</th>
                <th className="py-3 px-5">Super Admin Contact</th>
                <th className="py-3 px-5">Branches Allowed</th>
                <th className="py-3 px-5">Subscription</th>
                <th className="py-3 px-5">Access Status</th>
                <th className="py-3 px-5 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAD8C0]/50">
              {filteredBusinesses.map((biz) => {
                const isLimitMaxed = biz.currentBranches >= biz.maxBranches;
                return (
                  <React.Fragment key={biz.id}>
                  <tr className="hover:bg-[#FAF4F2]/50 transition-colors">
                    <td className="py-4 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B] font-bold">
                          {biz.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-bold text-[#3A0A0F] text-sm">{biz.name}</div>
                          <button
                            aria-expanded={expandedId === biz.id}
                            aria-controls={`branches-${biz.id}`}
                            onClick={() => setExpandedId(current => current === biz.id ? null : biz.id)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#5B0F1B] hover:underline font-semibold cursor-pointer"
                          >
                            {biz.currentBranches} branch{biz.currentBranches === 1 ? '' : 'es'}
                            <ChevronDown aria-hidden className={cn('h-3.5 w-3.5 transition-transform', expandedId === biz.id && 'rotate-180')} />
                          </button>
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-5">
                      <div className="text-[#3A0A0F] font-semibold">
                        {biz.ownerAdmin?.name || 'Super Admin'}
                      </div>
                      <div className="text-[#7A5B51] text-[11px]">
                        {biz.ownerAdmin?.email || biz.phone || 'N/A'}
                      </div>
                    </td>

                    <td className="py-4 px-5">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'px-2.5 py-1 rounded-lg font-bold text-xs border inline-flex items-center gap-1',
                            isLimitMaxed
                              ? 'bg-amber-50 text-amber-900 border-amber-300'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          )}
                        >
                          {isLimitMaxed && <Lock className="w-3 h-3 text-amber-700" />}
                          <span>{biz.currentBranches} of {biz.maxBranches} Used</span>
                        </span>
                        <button
                          onClick={() => {
                            setLimitModalBiz(biz);
                            setNewLimit(biz.maxBranches);
                          }}
                          className="p-1 rounded bg-[#FAF4F2] hover:bg-[#EAD8C0] text-[#3A0A0F] border border-[#D5C2B1] transition-colors cursor-pointer"
                          title="Edit branch limit"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>

                    <td className="py-4 px-5">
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

                    <td className="py-4 px-5">
                      <button
                        onClick={() => setStatusConfirmBiz(biz)}
                        className={cn(
                          'flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition-all border cursor-pointer',
                          biz.isSaasActive
                            ? 'bg-[#DDF0E4] text-[#1F5A34] border-[#BCE1C7] hover:bg-red-50 hover:text-red-800 hover:border-red-200'
                            : 'bg-red-50 text-red-800 border-red-200 hover:bg-[#DDF0E4] hover:text-[#1F5A34] hover:border-[#BCE1C7]'
                        )}
                        title={biz.isSaasActive ? 'Click to Suspend' : 'Click to Activate'}
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{biz.isSaasActive ? 'Active' : 'Suspended'}</span>
                      </button>
                    </td>

                    <td className="py-4 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          onClick={() => {
                            setLimitModalBiz(biz);
                            setNewLimit(biz.maxBranches);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white font-bold text-xs shadow-sm transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Edit Limit
                        </button>
                        <button
                          onClick={() => {
                            if (isLimitMaxed) {
                              toast.error(`Branch limit reached (${biz.currentBranches}/${biz.maxBranches}). Increase the limit first.`);
                              setLimitModalBiz(biz);
                              setNewLimit(biz.maxBranches);
                              return;
                            }
                            setAddBranchForBiz(biz);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[#FAF4F2] hover:bg-[#EAD8C0] text-[#3A0A0F] border border-[#D5C2B1] font-bold text-xs transition-colors cursor-pointer whitespace-nowrap"
                        >
                          + Branch
                        </button>
                      </div>
                    </td>
                  </tr>
                  {expandedId === biz.id && (
                    <tr id={`branches-${biz.id}`}>
                      <td colSpan={6} className="bg-[#FAF4F2] px-5 py-4">
                        <section aria-label={`Branches of ${biz.name}`} className="space-y-2 border-l-2 border-[#D5C2B1] pl-4">
                          <div className="p-3.5 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] text-xs flex items-center justify-between">
                            <div>
                              <span className="font-bold text-[#3A0A0F]">{biz.name}</span>
                              <span className="ml-2 px-1.5 py-0.2 rounded text-[10px] bg-amber-100 text-amber-900 font-bold border border-amber-300">
                                Primary Headquarters
                              </span>
                              <p className="text-[#7A5B51] text-[11px] mt-0.5">
                                {biz.address || 'Primary location'} • {biz.phone || 'N/A'}
                              </p>
                            </div>
                            <div className="ml-auto mr-2">{editLimits(biz)}</div>
                            <span className={cn("rounded px-2 py-0.5 text-[10px] font-bold", biz.isSaasActive ? "bg-[#DDF0E4] text-[#1F5A34]" : "bg-red-100 text-red-800")}>
                              {biz.isSaasActive ? 'Active' : 'Suspended'}
                            </span>
                          </div>

                          {biz.branches.map((b) => {
                            const isSuspended = b.isSaasActive === false;
                            const isBranchInactive = b.isActive === false;

                            return (
                              <div
                                key={b.id}
                                className="p-3.5 rounded-xl bg-white border border-[#EAD8C0] text-xs flex items-center justify-between gap-3 hover:border-[#D5C2B1] transition-all"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-[#3A0A0F] truncate">{b.name}</span>
                                    {b.tokenPrefix && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-[#FAF4F2] text-[#7A5B51] font-mono border border-[#EAD8C0]">
                                        {b.tokenPrefix}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[#7A5B51] text-[11px] mt-0.5 truncate">
                                    {b.address || 'Branch location'} • {b.phone || 'No phone'}
                                  </p>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {isSuspended ? (
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-800 border border-red-200">
                                      Suspended
                                    </span>
                                  ) : isBranchInactive ? (
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                      Branch Inactive
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#DDF0E4] text-[#1F5A34] border-[#BCE1C7]">
                                      Active
                                    </span>
                                  )}

                                  {editLimits(b)}
                                  {/* Suspend / Reactivate button */}
                                  <button
                                    type="button"
                                    disabled={toggleBranchStatusMutation.isPending}
                                    onClick={() =>
                                      toggleBranchStatusMutation.mutate({
                                        businessId: biz.id,
                                        branchId: b.id,
                                      })
                                    }
                                    title={isSuspended ? 'Reactivate Branch Access' : 'Suspend Branch Access'}
                                    className={cn(
                                      'p-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer',
                                      isSuspended
                                        ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                        : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200'
                                    )}
                                  >
                                    <Power className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">
                                      {isSuspended ? 'Reactivate' : 'Suspend'}
                                    </span>
                                  </button>

                                  {/* Delete Branch button */}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteBranchConfirm({
                                        businessId: biz.id,
                                        branch: b,
                                      })
                                    }
                                    title="Delete Branch"
                                    className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">Delete</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </section>
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                );
              })}
              {filteredBusinesses.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-gray-500">
                    No client businesses found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Branch Limit Modal */}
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
                        This business currently has <strong>{limitModalBiz.currentBranches} branches</strong> configured. You cannot lower the limit to {newLimit}. Please delete excess branches in the expanded branch list first before decreasing the allowed limit.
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

      {/* Confirmation Modal for Suspending / Activating Software Access */}
      {statusConfirmBiz && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white border border-[#EAD8C0] rounded-3xl max-w-md w-full p-6 text-[#3A0A0F] relative shadow-2xl animate-in zoom-in-95 my-auto">
            <button
              onClick={() => setStatusConfirmBiz(null)}
              className="absolute right-4 top-4 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div
                className={cn(
                  'w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0',
                  statusConfirmBiz.isSaasActive
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-[#DDF0E4] border-[#BCE1C7] text-[#1F5A34]'
                )}
              >
                {statusConfirmBiz.isSaasActive ? (
                  <AlertTriangle className="w-6 h-6" />
                ) : (
                  <Power className="w-6 h-6" />
                )}
              </div>
              <div>
                <h3 className="text-base font-black text-[#3A0A0F]">
                  {statusConfirmBiz.isSaasActive
                    ? 'Suspend Software Access?'
                    : 'Reactivate Software Access?'}
                </h3>
                <p className="text-xs text-[#7A5B51] font-semibold">{statusConfirmBiz.name}</p>
              </div>
            </div>

            <div className="space-y-3 text-xs mb-5">
              {statusConfirmBiz.isSaasActive ? (
                <>
                  <p className="text-[#3A0A0F] leading-relaxed">
                    Are you sure you want to suspend software access for <strong className="font-bold">{statusConfirmBiz.name}</strong>?
                  </p>
                  <div className="p-3.5 rounded-xl bg-red-50/70 border border-red-200 text-red-900 leading-relaxed">
                    <span className="font-bold block mb-1">Impact of Suspension:</span>
                    Super Admin, Branch Managers, Cashiers, and Kitchen Displays across all <strong className="font-bold">{statusConfirmBiz.currentBranches} branch(es)</strong> will be immediately blocked from logging in or processing new orders.
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[#3A0A0F] leading-relaxed">
                    Reactivate software access for <strong className="font-bold">{statusConfirmBiz.name}</strong>?
                  </p>
                  <div className="p-3.5 rounded-xl bg-[#DDF0E4]/70 border border-[#BCE1C7] text-[#1F5A34] leading-relaxed">
                    <span className="font-bold block mb-1">Access Restored:</span>
                    Staff, Super Admin, POS counters, and branch managers will immediately regain full access to their dashboard and operations.
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EAD8C0]">
              <button
                type="button"
                onClick={() => setStatusConfirmBiz(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#7A5B51] hover:text-[#3A0A0F] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={toggleStatusMutation.isPending}
                onClick={() => {
                  toggleStatusMutation.mutate(statusConfirmBiz.id, {
                    onSettled: () => setStatusConfirmBiz(null),
                  });
                }}
                className={cn(
                  'px-5 py-2.5 rounded-xl text-white text-xs font-bold shadow-md transition-all cursor-pointer flex items-center gap-1.5',
                  statusConfirmBiz.isSaasActive
                    ? 'bg-[#7A1B28] hover:bg-[#5B0F1B]'
                    : 'bg-[#1F5A34] hover:bg-[#164426]'
                )}
              >
                <Power className="w-3.5 h-3.5" />
                <span>
                  {toggleStatusMutation.isPending
                    ? 'Updating...'
                    : statusConfirmBiz.isSaasActive
                    ? 'Yes, Suspend Access'
                    : 'Yes, Reactivate Access'}
                </span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {limitsEditor && editingBranch && viewBranchesBiz && (
        <Modal isOpen onClose={() => setLimitsEditor(null)} title="Edit branch limits"
          description={editingBranch.name} maxWidth="md"
          closeOnOutsideClick={!saveLimits.isPending} showCloseButton={!saveLimits.isPending}
          footer={<>
            <Button variant="outline" disabled={saveLimits.isPending} onClick={() => setLimitsEditor(null)}>Cancel</Button>
            <Button type="submit" form="branch-limits-form" isLoading={saveLimits.isPending}>Save limits</Button>
          </>}>
          <form id="branch-limits-form" className="space-y-5" onSubmit={event => {
            event.preventDefault();
            const staff = limitsEditor.staff === '' ? null : Number(limitsEditor.staff);
            const tables = limitsEditor.tables === '' ? null : Number(limitsEditor.tables);
            const limits = {
              ...(staff !== editingBranch.maxStaff && {maxStaff:staff}),
              ...(tables !== editingBranch.maxTables && {maxTables:tables}),
            };
            if (Object.keys(limits).length) saveLimits.mutate({businessId:viewBranchesBiz.id,branchId:editingBranch.id,limits});
            else setLimitsEditor(null);
          }}>
            <dl className="grid grid-cols-2 divide-x divide-[#EAD8C0] rounded-xl border border-[#EAD8C0] bg-white py-3">
              <div className="px-4"><dt className="text-xs text-[#6B4F48]">Staff used / limit</dt>
                <dd className="mt-1 text-xl font-bold">{editingBranch.staffCount} / {editingBranch.maxStaff ?? 'Unlimited'}</dd></div>
              <div className="px-4"><dt className="text-xs text-[#6B4F48]">Tables used / limit</dt>
                <dd className="mt-1 text-xl font-bold">{editingBranch.tableCount} / {editingBranch.maxTables ?? 'Unlimited'}</dd></div>
            </dl>
            <div>
              <label htmlFor="staff-cap" className="block text-sm font-bold">Maximum staff profiles</label>
              <input id="staff-cap" type="number" autoFocus min={editingBranch.staffCount} max={2147483647} step={1}
                aria-describedby="staff-cap-help" placeholder="Unlimited" value={limitsEditor.staff}
                className="mt-2 w-full rounded-xl border border-[#D5C2B1] bg-white px-3 py-2.5 focus:outline-[#5B0F1B]"
                onChange={event => setLimitsEditor({...limitsEditor, staff: event.target.value})} />
              <p id="staff-cap-help" className="mt-2 text-xs text-[#6B4F48]">Enter {editingBranch.staffCount} or more, or leave blank for unlimited staff.</p>
            </div>
            <div>
              <label htmlFor="table-cap" className="block text-sm font-bold">Maximum tables</label>
              <input id="table-cap" type="number" min={0} max={2147483647} step={1}
                aria-describedby="table-cap-help" placeholder="Unlimited" value={limitsEditor.tables}
                className="mt-2 w-full rounded-xl border border-[#D5C2B1] bg-white px-3 py-2.5 focus:outline-[#5B0F1B]"
                onChange={event => setLimitsEditor({...limitsEditor, tables:event.target.value})} />
              <p id="table-cap-help" className="mt-2 text-xs text-[#6B4F48]">Leave blank for unlimited tables. A lower limit applies to new tables only.</p>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Branch Confirmation Modal */}
      {deleteBranchConfirm && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white border border-[#EAD8C0] rounded-3xl max-w-md w-full p-6 text-[#3A0A0F] relative shadow-2xl animate-in zoom-in-95 my-auto">
            <button
              onClick={() => !deleteBranchMutation.isPending && setDeleteBranchConfirm(null)}
              className="absolute right-4 top-4 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-2xl bg-red-50 border border-red-200 text-red-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#3A0A0F]">
                  Delete Branch Confirmation
                </h3>
                <p className="text-xs text-[#7A5B51] font-semibold">
                  {deleteBranchConfirm.branch.name}
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs mb-5">
              <p className="text-[#3A0A0F] leading-relaxed">
                Are you sure you want to delete branch{' '}
                <strong className="font-bold text-gray-900 font-mono">
                  "{deleteBranchConfirm.branch.name}"
                </strong>?
              </p>
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 leading-relaxed space-y-1">
                <span className="font-bold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                  Irreversible Action:
                </span>
                <p>
                  All associated orders, branch-specific menu items, tables, staff assignments, and token counters for this branch will be permanently removed.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EAD8C0]">
              <button
                type="button"
                disabled={deleteBranchMutation.isPending}
                onClick={() => setDeleteBranchConfirm(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#7A5B51] hover:text-[#3A0A0F] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteBranchMutation.isPending}
                onClick={() => {
                  deleteBranchMutation.mutate({
                    businessId: deleteBranchConfirm.businessId,
                    branchId: deleteBranchConfirm.branch.id,
                  });
                }}
                className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-md transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {deleteBranchMutation.isPending ? 'Deleting...' : 'Yes, Delete Branch'}
                </span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Add Branch for Client Modal */}
      {addBranchForBiz && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white border border-[#EAD8C0] rounded-3xl max-w-lg w-full p-6 text-[#3A0A0F] relative shadow-2xl animate-in zoom-in-95 my-auto">
            <button
              onClick={() => setAddBranchForBiz(null)}
              className="absolute right-4 top-4 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B]">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#3A0A0F]">
                  Add Branch for {addBranchForBiz.name}
                </h3>
                <p className="text-xs text-[#7A5B51] font-semibold">Provision new branch directly</p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createBranchMutation.mutate({
                  id: addBranchForBiz.id,
                  payload: createBranchForm,
                });
              }}
              className="space-y-4 text-xs"
            >
              <div>
                <label className="block text-[#3A0A0F] font-bold mb-1">
                  Branch / Outlet Name *
                </label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Madhapur Café"
                  value={createBranchForm.name}
                  onChange={(e) =>
                    setCreateBranchForm({ ...createBranchForm, name: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">Phone</label>
                  <input
                    type="text"
                    placeholder="+91 9876543210"
                    value={createBranchForm.phone || ''}
                    onChange={(e) =>
                      setCreateBranchForm({ ...createBranchForm, phone: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>
                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">Token Prefix</label>
                  <input
                    type="text"
                    placeholder="e.g. B2"
                    value={createBranchForm.tokenPrefix || ''}
                    onChange={(e) =>
                      setCreateBranchForm({
                        ...createBranchForm,
                        tokenPrefix: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#3A0A0F] font-bold mb-1">Address</label>
                <input
                  type="text"
                  placeholder="Location or street address"
                  value={createBranchForm.address || ''}
                  onChange={(e) =>
                    setCreateBranchForm({ ...createBranchForm, address: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EAD8C0]">
                <button
                  type="button"
                  onClick={() => setAddBranchForBiz(null)}
                  className="px-4 py-2 rounded-xl font-bold text-[#7A5B51] hover:text-[#3A0A0F] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createBranchMutation.isPending}
                  className="px-5 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white font-bold shadow-md transition-all cursor-pointer"
                >
                  {createBranchMutation.isPending ? 'Provisioning...' : 'Provision Branch'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Onboard New Business Modal */}
      {isAddBusinessModalOpen && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white border border-[#EAD8C0] rounded-3xl max-w-lg w-full p-6 text-[#3A0A0F] relative shadow-2xl animate-in zoom-in-95 max-h-[90vh] overflow-y-auto my-auto">
            <button
              onClick={() => setIsAddBusinessModalOpen(false)}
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
                  onClick={() => setIsAddBusinessModalOpen(false)}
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

export default SaaSBusinessesPage;
