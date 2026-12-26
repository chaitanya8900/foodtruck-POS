import Spinner from '@/components/ui/Spinner';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Receipt,
  Plus,
  Search,
  X,
  IndianRupee,
} from 'lucide-react';
import saasOwnerApi, { RecordManualPaymentPayload } from '@/api/saas-owner';
import { cn } from '@/lib/utils';

export const SaaSPaymentsPage: React.FC = () => {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [filterMethod, setFilterMethod] = useState<string>('all');
  const [isAddPaymentModalOpen, setIsAddPaymentModalOpen] = useState(false);

  // Form for recording payment
  const [paymentForm, setPaymentForm] = useState<RecordManualPaymentPayload>({
    businessId: '',
    amount: 15000,
    paymentMethod: 'UPI',
    paymentStatus: 'PAID',
    referenceNote: '',
    periodStart: new Date().toISOString().split('T')[0],
    periodEnd: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
  });

  // Query payments
  const { data: payments = [], isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ['saasOwner', 'payments'],
    queryFn: saasOwnerApi.getPayments,
  });

  // Query businesses for dropdown
  const { data: businesses = [] } = useQuery({
    queryKey: ['saasOwner', 'businesses'],
    queryFn: saasOwnerApi.getBusinesses,
  });

  // Record Payment Mutation
  const recordPaymentMutation = useMutation({
    mutationFn: (payload: RecordManualPaymentPayload) => saasOwnerApi.recordPayment(payload),
    onSuccess: (rec) => {
      toast.success(`Payment recorded for ₹${rec.amount} (Receipt: ${rec.invoiceNumber || 'Saved'})`);
      queryClient.invalidateQueries({ queryKey: ['saasOwner'] });
      setIsAddPaymentModalOpen(false);
      setPaymentForm({
        businessId: '',
        amount: 15000,
        paymentMethod: 'UPI',
        paymentStatus: 'PAID',
        referenceNote: '',
        periodStart: new Date().toISOString().split('T')[0],
        periodEnd: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to record payment');
    },
  });


  const filteredPayments = payments.filter((p) => {
    const matchesSearch =
      p.businessName.toLowerCase().includes(search.toLowerCase()) ||
      (p.invoiceNumber && p.invoiceNumber.toLowerCase().includes(search.toLowerCase())) ||
      (p.referenceNote && p.referenceNote.toLowerCase().includes(search.toLowerCase()));

    const matchesMethod =
      filterMethod === 'all' ? true : p.paymentMethod.toUpperCase() === filterMethod.toUpperCase();

    return matchesSearch && matchesMethod;
  });

  const totalCollected = filteredPayments.reduce(
    (sum, p) => p.paymentStatus === 'PAID' ? sum + Number(p.amount) : sum, 0
  );
  if (isPending) return <Spinner label="Loading payments…" />;
  if (isError) return <p role="alert">Could not load payments. <button className="underline" onClick={() => void refetch()}>Retry</button></p>;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      {isFetching && <p role="status" className="text-sm font-semibold text-[#7A5B51]">Refreshing payments…</p>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Receipt className="w-6 h-6 text-[#5B0F1B]" />
            <h1 className="text-2xl font-black text-[#3A0A0F] tracking-tight">
              Payment History & Receipts
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#7A5B51] font-semibold mt-0.5">
            Audit trail of subscription transactions and offline renewals
          </p>
        </div>

        <button
          onClick={() => {
            if (businesses.length > 0 && !paymentForm.businessId) {
              setPaymentForm((prev) => ({ ...prev, businessId: businesses[0].id }));
            }
            setIsAddPaymentModalOpen(true);
          }}
          className="px-4 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white text-xs sm:text-sm font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Record Payment</span>
        </button>
      </div>

      {/* KPI Cards Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-[#7A5B51] uppercase tracking-wider">
              Collected from matching invoices
            </span>
            <p className="text-2xl font-black text-[#1F5A34] mt-1">
              ₹{totalCollected.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#DDF0E4] border border-[#BCE1C7] flex items-center justify-center text-[#1F5A34]">
            <IndianRupee className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-[#7A5B51] uppercase tracking-wider">
              Matching invoices
            </span>
            <p className="text-2xl font-black text-[#3A0A0F] mt-1">{filteredPayments.length}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B]">
            <Receipt className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Search & Method Filter */}
      <div className="bg-white p-3.5 rounded-2xl border border-[#EAD8C0] flex flex-col sm:flex-row items-center justify-between gap-3 shadow-sm">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3 top-3 text-[#7A5B51]" />
          <input
            type="text"
            placeholder="Search receipt, business, or ref..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-[#FAF4F2] border border-[#D5C2B1] rounded-xl text-xs text-[#3A0A0F] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto">
          <span className="text-xs font-semibold text-[#7A5B51]">Method:</span>
          {['all', 'UPI', 'BANK_TRANSFER', 'CASH', 'CHEQUE'].map((m) => (
            <button
              key={m}
              onClick={() => setFilterMethod(m)}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs font-bold transition-all uppercase whitespace-nowrap cursor-pointer',
                filterMethod === m
                  ? 'bg-[#5B0F1B] text-white shadow-sm'
                  : 'bg-[#FAF4F2] text-[#7A5B51] hover:text-[#3A0A0F] border border-[#D5C2B1]'
              )}
            >
              {m === 'all' ? 'All' : m.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Payments Table */}
      <div className="bg-white border border-[#EAD8C0] rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF4F2] text-[#7A5B51] border-b border-[#EAD8C0] uppercase tracking-wider text-[11px] font-bold">
              <tr>
                <th className="py-3 px-5">Invoice / Receipt</th>
                <th className="py-3 px-5">Date</th>
                <th className="py-3 px-5">Business</th>
                <th className="py-3 px-5">Amount</th>
                <th className="py-3 px-5">Payment Method</th>
                <th className="py-3 px-5">Reference</th>
                <th className="py-3 px-5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAD8C0]/50">
              {filteredPayments.map((p) => (
                <tr key={p.id} className="hover:bg-[#FAF4F2]/50 transition-colors">
                  <td className="py-3.5 px-5">
                    <span className="font-mono text-[#5B0F1B] font-bold">
                      {p.invoiceNumber || p.id.slice(0, 8)}
                    </span>
                  </td>
                  <td className="py-3.5 px-5 text-[#3A0A0F] font-medium">
                    {new Date(p.paymentDate).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </td>
                  <td className="py-3.5 px-5 font-bold text-[#3A0A0F] text-sm">
                    {p.businessName}
                  </td>
                  <td className="py-3.5 px-5 font-black text-[#1F5A34] text-sm">
                    ₹{p.amount.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3.5 px-5 text-[#3A0A0F] font-semibold">
                    {p.paymentMethod}
                  </td>
                  <td className="py-3.5 px-5 text-[#7A5B51] font-mono text-[11px]">
                    {p.referenceNote || 'N/A'}
                  </td>
                  <td className="py-3.5 px-5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#DDF0E4] text-[#1F5A34] border border-[#BCE1C7]">
                      {p.paymentStatus}
                    </span>
                  </td>
                </tr>
              ))}
              {filteredPayments.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-gray-500">
                    No payment records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Payment Modal */}
      {isAddPaymentModalOpen && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white border border-[#EAD8C0] rounded-3xl max-w-md w-full p-6 text-[#3A0A0F] relative shadow-2xl animate-in zoom-in-95 my-auto">
            <button
              onClick={() => setIsAddPaymentModalOpen(false)}
              className="absolute right-4 top-4 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B]">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#3A0A0F]">Record Payment</h3>
                <p className="text-xs text-[#7A5B51] font-semibold">
                  Log offline payment and receipt
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                recordPaymentMutation.mutate(paymentForm);
              }}
              className="space-y-4 text-xs"
            >
              <div>
                <label className="block text-[#3A0A0F] font-bold mb-1">
                  Client Business *
                </label>
                <select
                  required
                  value={paymentForm.businessId}
                  onChange={(e) => setPaymentForm({ ...paymentForm, businessId: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-semibold"
                >
                  <option value="">Select business</option>
                  {businesses.map((biz) => (
                    <option key={biz.id} value={biz.id}>
                      {biz.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={paymentForm.amount}
                    onChange={(e) =>
                      setPaymentForm({
                        ...paymentForm,
                        amount: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] font-bold text-sm focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>

                <div>
                  <label className="block text-[#3A0A0F] font-bold mb-1">
                    Payment Method *
                  </label>
                  <select
                    value={paymentForm.paymentMethod}
                    onChange={(e) =>
                      setPaymentForm({ ...paymentForm, paymentMethod: e.target.value as any })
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

              <div>
                <label className="block text-[#3A0A0F] font-bold mb-1">
                  Reference Note / Transaction ID
                </label>
                <input
                  type="text"
                  placeholder="e.g. UPI-320918091823"
                  value={paymentForm.referenceNote || ''}
                  onChange={(e) =>
                    setPaymentForm({ ...paymentForm, referenceNote: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D5C2B1] rounded-xl text-[#3A0A0F] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EAD8C0]">
                <button
                  type="button"
                  onClick={() => setIsAddPaymentModalOpen(false)}
                  className="px-4 py-2 rounded-xl font-bold text-[#7A5B51] hover:text-[#3A0A0F] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recordPaymentMutation.isPending}
                  className="px-5 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white font-bold shadow-md transition-all cursor-pointer"
                >
                  {recordPaymentMutation.isPending ? 'Recording...' : 'Record Payment'}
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

export default SaaSPaymentsPage;
