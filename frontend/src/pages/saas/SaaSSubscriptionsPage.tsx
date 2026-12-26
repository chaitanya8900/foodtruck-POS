import Spinner from '@/components/ui/Spinner';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  CreditCard,
  RefreshCw,
  Edit2,
  X,
  Search,
} from 'lucide-react';
import saasOwnerApi, {
  RenewSubscriptionPayload,
  UpdateSubscriptionPayload,
} from '@/api/saas-owner';
import { SaaSBusinessItem } from '@/types';
import { cn } from '@/lib/utils';

export const SaaSSubscriptionsPage: React.FC = () => {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'expiring' | 'expired'>('all');

  // Modals
  const [renewBiz, setRenewBiz] = useState<SaaSBusinessItem | null>(null);
  const [editPlanBiz, setEditPlanBiz] = useState<SaaSBusinessItem | null>(null);

  // Renewal Form
  const [renewForm, setRenewForm] = useState<RenewSubscriptionPayload>({
    durationMonths: 12,
    amount: 15000,
    paymentMethod: 'UPI',
    referenceNote: '',
  });

  // Edit Plan Form
  const [editForm, setEditForm] = useState<UpdateSubscriptionPayload>({
    planName: 'PRO',
    durationMonths: 12,
    billingCycle: 'YEARLY',
    startDate: '',
    endDate: '',
    status: 'ACTIVE',
  });

  // Fetch businesses
  const { data: businesses = [], isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ['saasOwner', 'businesses'],
    queryFn: saasOwnerApi.getBusinesses,
  });

  // Renew Mutation
  const renewMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: RenewSubscriptionPayload }) =>
      saasOwnerApi.renewSubscription(id, payload),
    onSuccess: (data) => {
      toast.success(`Subscription renewed successfully for "${data.business.name}"!`);
      queryClient.invalidateQueries({ queryKey: ['saasOwner'] });
      setRenewBiz(null);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to renew subscription');
    },
  });

  // Update Subscription Mutation
  const updateSubMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateSubscriptionPayload }) =>
      saasOwnerApi.updateSubscription(id, payload),
    onSuccess: (data) => {
      toast.success(`Subscription plan updated for "${data.name}"!`);
      queryClient.invalidateQueries({ queryKey: ['saasOwner'] });
      setEditPlanBiz(null);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to update subscription');
    },
  });

  const filteredBusinesses = businesses.filter((b) => {
    const matchesSearch =
      b.name.toLowerCase().includes(search.toLowerCase()) ||
      (b.subscriptionPlan && b.subscriptionPlan.toLowerCase().includes(search.toLowerCase()));

    if (!matchesSearch) return false;

    if (filterTab === 'active') {
      return b.subscriptionStatus === 'ACTIVE' && (b.daysRemaining === null || b.daysRemaining > 7);
    }
    if (filterTab === 'expiring') {
      return (
        b.subscriptionStatus !== 'EXPIRED' &&
        b.daysRemaining !== null &&
        b.daysRemaining <= 7 &&
        b.daysRemaining > 0
      );
    }
    if (filterTab === 'expired') {
      return b.subscriptionStatus === 'EXPIRED' || (b.daysRemaining !== null && b.daysRemaining <= 0);
    }
    return true;
  });

  if (isPending) return <Spinner label="Loading subscriptions…" />;
  if (isError) return <p role="alert">Could not load subscriptions. <button className="underline" onClick={() => void refetch()}>Retry</button></p>;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      {isFetching && <p role="status" className="text-sm font-semibold text-[#7A5B51]">Refreshing subscriptions…</p>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <CreditCard className="w-6 h-6 text-[#5B0F1B]" />
            <h1 className="text-2xl font-black text-[#3A0A0F] tracking-tight">
              Subscriptions & Plans
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#7A5B51] font-semibold mt-0.5">
            Track license expiry dates, extend durations, and manage subscription statuses
          </p>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="bg-white p-3.5 rounded-2xl border border-[#EAD8C0] flex flex-col sm:flex-row items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto">
          {[
            { id: 'all', label: 'All', count: businesses.length },
            {
              id: 'active',
              label: 'Active',
              count: businesses.filter(
                (b) => b.subscriptionStatus === 'ACTIVE' && (b.daysRemaining === null || b.daysRemaining > 7)
              ).length,
            },
            {
              id: 'expiring',
              label: 'Expiring Soon',
              count: businesses.filter(
                (b) =>
                  b.subscriptionStatus !== 'EXPIRED' &&
                  b.daysRemaining !== null &&
                  b.daysRemaining <= 7 &&
                  b.daysRemaining > 0
              ).length,
            },
            {
              id: 'expired',
              label: 'Expired',
              count: businesses.filter(
                (b) => b.subscriptionStatus === 'EXPIRED' || (b.daysRemaining !== null && b.daysRemaining <= 0)
              ).length,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterTab(tab.id as any)}
              className={cn(
                'px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer',
                filterTab === tab.id
                  ? 'bg-[#5B0F1B] text-white shadow-sm'
                  : 'bg-[#FAF4F2] text-[#7A5B51] hover:text-[#3A0A0F] border border-[#D5C2B1]'
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  'px-1.5 py-0.2 rounded-full text-[10px]',
                  filterTab === tab.id
                    ? 'bg-white/20 text-white'
                    : 'bg-white text-[#7A5B51] border border-[#D5C2B1]'
                )}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-3 text-[#7A5B51]" />
          <input
            type="text"
            placeholder="Search business or plan..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-[#FAF4F2] border border-[#D5C2B1] rounded-xl text-xs text-[#3A0A0F] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
          />
        </div>
      </div>

      {/* Subscriptions Table */}
      <div className="bg-white border border-[#EAD8C0] rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF4F2] text-[#7A5B51] border-b border-[#EAD8C0] uppercase tracking-wider text-[11px] font-bold">
              <tr>
                <th className="py-3 px-5">Business</th>
                <th className="py-3 px-5">Plan</th>
                <th className="py-3 px-5">License Expiry</th>
                <th className="py-3 px-5">Days Remaining</th>
                <th className="py-3 px-5">Status</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAD8C0]/50">
              {filteredBusinesses.map((biz) => {
                const isExpired =
                  biz.subscriptionStatus === 'EXPIRED' ||
                  (biz.daysRemaining !== null && biz.daysRemaining <= 0);
                const isExpiringSoon =
                  !isExpired && biz.daysRemaining !== null && biz.daysRemaining <= 7;

                return (
                  <tr key={biz.id} className="hover:bg-[#FAF4F2]/50 transition-colors">
                    <td className="py-4 px-5">
                      <div className="font-bold text-[#3A0A0F] text-sm">{biz.name}</div>
                      <div className="text-[11px] text-[#7A5B51]">
                        {biz.ownerAdmin?.email || biz.phone || 'No contact'}
                      </div>
                    </td>

                    <td className="py-4 px-5">
                      <span className="font-bold text-[#3A0A0F] px-2.5 py-1 rounded-lg bg-[#FAF4F2] border border-[#EAD8C0]">
                        {biz.subscriptionPlan}
                      </span>
                    </td>

                    <td className="py-4 px-5 text-[#3A0A0F] font-semibold">
                      {biz.subscriptionEnd
                        ? new Date(biz.subscriptionEnd).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        : 'Unlimited / Never'}
                    </td>

                    <td className="py-4 px-5">
                      {biz.daysRemaining !== null ? (
                        <span
                          className={cn(
                            'font-black text-xs',
                            isExpired
                              ? 'text-red-700'
                              : isExpiringSoon
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          )}
                        >
                          {biz.daysRemaining <= 0 ? 'Expired' : `${biz.daysRemaining} days left`}
                        </span>
                      ) : (
                        <span className="text-[#7A5B51]">Unlimited</span>
                      )}
                    </td>

                    <td className="py-4 px-5">
                      <span
                        className={cn(
                          'px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase inline-flex items-center gap-1 border',
                          isExpired
                            ? 'bg-red-50 text-red-800 border-red-200'
                            : isExpiringSoon
                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                            : 'bg-[#DDF0E4] text-[#1F5A34] border-[#BCE1C7]'
                        )}
                      >
                        <span
                          className={cn(
                            'w-1.5 h-1.5 rounded-full',
                            isExpired
                              ? 'bg-red-600'
                              : isExpiringSoon
                              ? 'bg-amber-600'
                              : 'bg-[#1F5A34]'
                          )}
                        />
                        {isExpired
                          ? 'EXPIRED'
                          : isExpiringSoon
                          ? 'EXPIRING'
                          : biz.subscriptionStatus}
                      </span>
                    </td>

                    <td className="py-4 px-5 text-right space-x-2">
                      <button
                        onClick={() => {
                          setRenewBiz(biz);
                          setRenewForm({
                            durationMonths: 12,
                            amount: 15000,
                            paymentMethod: 'UPI',
                            referenceNote: '',
                          });
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white font-bold text-xs shadow-sm transition-all cursor-pointer inline-flex items-center gap-1"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Renew Plan</span>
                      </button>

                      <button
                        onClick={() => {
                          setEditPlanBiz(biz);
                          setEditForm({
                            planName: biz.subscriptionPlan,
                            durationMonths: 12,
                            billingCycle: (biz.billingCycle as any) || 'YEARLY',
                            startDate: biz.subscriptionStart
                              ? new Date(biz.subscriptionStart).toISOString().split('T')[0]
                              : '',
                            endDate: biz.subscriptionEnd
                              ? new Date(biz.subscriptionEnd).toISOString().split('T')[0]
                              : '',
                            status: biz.subscriptionStatus,
                          });
                        }}
                        className="p-1.5 rounded-xl bg-[#FAF4F2] hover:bg-[#EAD8C0] text-[#3A0A0F] border border-[#D5C2B1] transition-colors cursor-pointer inline-block"
                        title="Edit plan dates"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredBusinesses.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-gray-500">
                    No subscriptions found in this category.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Renew & Extend Modal */}
      {renewBiz && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white border border-[#EAD8C0] rounded-3xl max-w-md w-full p-6 text-[#3A0A0F] relative shadow-2xl animate-in zoom-in-95 my-auto">
            <button
              onClick={() => setRenewBiz(null)}
              className="absolute right-4 top-4 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B]">
                <RefreshCw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#3A0A0F]">
                  Renew Subscription
                </h3>
                <p className="text-xs text-[#7A5B51] font-semibold">{renewBiz.name}</p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                renewMutation.mutate({
                  id: renewBiz.id,
                  payload: renewForm,
                });
              }}
              className="space-y-4 text-xs"
            >
              {/* Duration Selector */}
              <div>
                <label className="block text-[#3A0A0F] font-bold uppercase tracking-wider mb-2">
                  Select Extension Duration *
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { label: '1 Month', months: 1 },
                    { label: '3 Months', months: 3 },
                    { label: '6 Months', months: 6 },
                    { label: '1 Year', months: 12 },
                  ].map((dur) => (
                    <button
                      key={dur.months}
                      type="button"
                      onClick={() => setRenewForm({ ...renewForm, durationMonths: dur.months })}
                      className={cn(
                        'py-2 px-1 text-center font-bold rounded-xl border transition-all text-xs cursor-pointer',
                        renewForm.durationMonths === dur.months
                          ? 'bg-[#5B0F1B] text-white border-[#5B0F1B] shadow-sm'
                          : 'bg-[#FAF4F2] text-[#3A0A0F] border-[#D5C2B1] hover:bg-[#EAD8C0]'
                      )}
                    >
                      {dur.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment Details */}
              <div className="border-t border-[#EAD8C0] pt-3 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[#3A0A0F] font-bold mb-1">
                      Amount Collected (₹) *
                    </label>
                    <input
                      required
                      type="number"
                      min="0"
                      value={renewForm.amount}
                      onChange={(e) =>
                        setRenewForm({
                          ...renewForm,
                          amount: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] font-bold text-sm focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[#3A0A0F] font-bold mb-1">
                      Payment Mode *
                    </label>
                    <select
                      value={renewForm.paymentMethod}
                      onChange={(e) =>
                        setRenewForm({ ...renewForm, paymentMethod: e.target.value as any })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-semibold"
                    >
                      <option value="UPI">UPI / GPay</option>
                      <option value="BANK_TRANSFER">Bank IMPS</option>
                      <option value="CASH">Cash</option>
                      <option value="CHEQUE">Cheque</option>
                    </select>
                  </div>
                </div>

                {renewForm.amount === 0 && (
                  <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    This extends access and creates a ₹0 invoice marked paid. No money is collected.
                  </p>
                )}
                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">
                    Reference Note / UTR (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. UPI-982301923"
                    value={renewForm.referenceNote || ''}
                    onChange={(e) =>
                      setRenewForm({ ...renewForm, referenceNote: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EAD8C0]">
                <button
                  type="button"
                  onClick={() => setRenewBiz(null)}
                  className="px-4 py-2 rounded-xl font-bold text-[#7A5B51] hover:text-[#3A0A0F] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={renewMutation.isPending}
                  className="px-5 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white font-bold shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <RefreshCw className={cn('w-4 h-4', renewMutation.isPending && 'animate-spin')} />
                  <span>
                    {renewMutation.isPending
                      ? 'Extending...'
                      : `Confirm & Extend by ${renewForm.durationMonths} Mo`}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Edit Plan Modal */}
      {editPlanBiz && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white border border-[#EAD8C0] rounded-3xl max-w-md w-full p-6 text-[#3A0A0F] relative shadow-2xl animate-in zoom-in-95 my-auto">
            <button
              onClick={() => setEditPlanBiz(null)}
              className="absolute right-4 top-4 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B]">
                <Edit2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#3A0A0F]">
                  Edit Plan & Dates
                </h3>
                <p className="text-xs text-[#7A5B51] font-semibold">{editPlanBiz.name}</p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateSubMutation.mutate({
                  id: editPlanBiz.id,
                  payload: editForm,
                });
              }}
              className="space-y-4 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">
                    Plan Tier
                  </label>
                  <select
                    value={editForm.planName}
                    onChange={(e) =>
                      setEditForm({ ...editForm, planName: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-semibold"
                  >
                    <option value="STARTER">STARTER</option>
                    <option value="PRO">PRO</option>
                    <option value="ENTERPRISE">ENTERPRISE</option>
                    <option value="CUSTOM">CUSTOM</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">
                    Billing Cycle
                  </label>
                  <select
                    value={editForm.billingCycle}
                    onChange={(e) =>
                      setEditForm({ ...editForm, billingCycle: e.target.value as any })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-semibold"
                  >
                    <option value="MONTHLY">MONTHLY</option>
                    <option value="QUARTERLY">QUARTERLY</option>
                    <option value="YEARLY">YEARLY</option>
                    <option value="CUSTOM">CUSTOM</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={editForm.startDate || ''}
                    onChange={(e) =>
                      setEditForm({ ...editForm, startDate: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>
                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    value={editForm.endDate || ''}
                    onChange={(e) =>
                      setEditForm({ ...editForm, endDate: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EAD8C0]">
                <button
                  type="button"
                  onClick={() => setEditPlanBiz(null)}
                  className="px-4 py-2 rounded-xl font-bold text-[#7A5B51] hover:text-[#3A0A0F] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updateSubMutation.isPending}
                  className="px-5 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white font-bold shadow-md transition-all cursor-pointer"
                >
                  {updateSubMutation.isPending ? 'Saving...' : 'Save Changes'}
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

export default SaaSSubscriptionsPage;
