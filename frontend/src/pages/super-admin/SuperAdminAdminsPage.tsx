import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Users,
  Plus,
  Search,
  ArrowRightLeft,
  CheckCircle2,
  XCircle,
  Mail,
  Shield,
  X,
  Store,
} from 'lucide-react';
import superAdminApi, { CreateAdminPayload } from '@/api/super-admin';
import { SuperAdminAdminItem, BranchSummary } from '@/types';

export const SuperAdminAdminsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [reassignAdmin, setReassignAdmin] = useState<SuperAdminAdminItem | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');

  // Add Admin form
  const [addForm, setAddForm] = useState<CreateAdminPayload>({
    name: '',
    email: '',
    password: '',
    branchId: '',
  });

  const { data: admins = [], isLoading: isLoadingAdmins } = useQuery<SuperAdminAdminItem[]>({
    queryKey: ['superAdmin', 'admins'],
    queryFn: superAdminApi.getAdmins,
  });

  const { data: branches = [] } = useQuery<BranchSummary[]>({
    queryKey: ['superAdmin', 'branches'],
    queryFn: superAdminApi.getBranches,
  });

  // Assign Admin mutation
  const assignMutation = useMutation({
    mutationFn: ({ adminId, branchId }: { adminId: string; branchId: string }) =>
      superAdminApi.assignAdmin(adminId, branchId),
    onSuccess: (data) => {
      toast.success(data.message || 'Admin reassigned successfully!');
      setReassignAdmin(null);
      queryClient.invalidateQueries({ queryKey: ['superAdmin'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to reassign admin');
    },
  });

  // Create Admin mutation
  const createAdminMutation = useMutation({
    mutationFn: (payload: CreateAdminPayload) => superAdminApi.createAdmin(payload),
    onSuccess: (data) => {
      toast.success(`Admin "${data.name}" created and assigned!`);
      setIsAddModalOpen(false);
      setAddForm({ name: '', email: '', password: '', branchId: '' });
      queryClient.invalidateQueries({ queryKey: ['superAdmin'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to create admin');
    },
  });

  const handleOpenReassign = (admin: SuperAdminAdminItem) => {
    setReassignAdmin(admin);
    setSelectedBranchId(admin.business?.id || '');
  };

  const filteredAdmins = admins.filter(
    (a) =>
      a.name.toLowerCase().includes(search.toLowerCase()) ||
      a.email.toLowerCase().includes(search.toLowerCase()) ||
      (a.business?.name && a.business.name.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Users className="w-6 h-6 text-[#5B0F1B]" />
            <h1 className="text-2xl font-black text-[#3A0A0F] tracking-tight">
              Branch Admins & Managers
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#7A5B51] font-semibold mt-0.5">
            Assign, reassign, and manage administrator accounts for each food truck branch
          </p>
        </div>

        <button
          onClick={() => {
            if (branches.length > 0 && !addForm.branchId) {
              setAddForm((prev) => ({ ...prev, branchId: branches[0].id }));
            }
            setIsAddModalOpen(true);
          }}
          className="px-4 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white text-xs sm:text-sm font-bold shadow-md transition-all flex items-center gap-2 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Create New Admin</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="p-4 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm flex items-center justify-between">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 absolute left-3 top-3 text-gray-400" />
          <input
            type="text"
            placeholder="Search admins by name, email, or branch..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 focus:border-[#5B0F1B]"
          />
        </div>

        <span className="text-xs font-bold text-gray-500 hidden sm:inline-block">
          Total Admins: <strong className="text-[#3A0A0F]">{admins.length}</strong>
        </span>
      </div>

      {/* Admins Table */}
      <div className="rounded-3xl bg-white border border-[#EAD8C0] shadow-sm overflow-hidden">
        {isLoadingAdmins ? (
          <div className="p-12 text-center text-sm font-bold text-[#7A5B51]">
            Loading administrators...
          </div>
        ) : filteredAdmins.length === 0 ? (
          <div className="p-12 text-center text-sm text-gray-400">
            No branch administrators found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#FAF4F2] border-b border-[#EAD8C0] text-[#7A5B51] font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">Admin Profile</th>
                  <th className="py-3 px-4">Contact Email</th>
                  <th className="py-3 px-4">Assigned Branch</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Assignment Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredAdmins.map((admin) => (
                  <tr key={admin.id} className="hover:bg-[#FAF4F2]/50 transition-colors">
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-xs font-black text-[#5B0F1B]">
                          {admin.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-[#3A0A0F] text-sm">{admin.name}</p>
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-gray-400">
                            <Shield className="w-3 h-3 text-amber-600" />
                            Branch Admin
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-4">
                      <div className="flex items-center gap-1.5 text-gray-700 font-mono text-xs">
                        <Mail className="w-3.5 h-3.5 text-gray-400" />
                        <span>{admin.email}</span>
                      </div>
                    </td>

                    <td className="py-4 px-4">
                      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200/80">
                        <Store className="w-3.5 h-3.5 text-[#5B0F1B] shrink-0" />
                        <span className="font-bold text-[#3A0A0F] text-xs">
                          {admin.business?.name || 'Unassigned'}
                        </span>
                      </div>
                    </td>

                    <td className="py-4 px-4 text-center">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                        admin.isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-gray-100 text-gray-600 border-gray-300'
                      }`}>
                        {admin.isActive ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Active</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-3 h-3 text-gray-400" />
                            <span>Inactive</span>
                          </>
                        )}
                      </span>
                    </td>

                    <td className="py-4 px-4 text-right">
                      <button
                        onClick={() => handleOpenReassign(admin)}
                        className="px-3 py-1.5 rounded-lg bg-[#FAF4F2] border border-[#EAD8C0] text-[#5B0F1B] hover:bg-[#5B0F1B] hover:text-white text-xs font-bold transition-all shadow-sm inline-flex items-center gap-1.5"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        <span>Reassign Branch</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Reassign Branch Modal */}
      {reassignAdmin && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-[#EAD8C0] w-full max-w-md p-6 animate-in fade-in zoom-in-95 my-auto">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-5">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-[#5B0F1B] flex items-center justify-center">
                  <ArrowRightLeft className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#3A0A0F]">Reassign Branch</h3>
                  <p className="text-xs text-gray-500">Change operational branch for this admin</p>
                </div>
              </div>
              <button
                onClick={() => setReassignAdmin(null)}
                className="p-1 text-gray-400 hover:text-gray-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0]">
                <p className="text-xs text-gray-500 font-medium">Administrator</p>
                <p className="font-bold text-[#3A0A0F] text-sm">{reassignAdmin.name}</p>
                <p className="text-xs font-mono text-gray-500">{reassignAdmin.email}</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  Select New Branch Location
                </label>
                <select
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} {b.tokenPrefix ? `[${b.tokenPrefix}]` : ''}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-gray-400 mt-1">
                  The admin will immediately gain access to POS, orders, and reports for this branch.
                </p>
              </div>

              <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setReassignAdmin(null)}
                  className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-gray-600 hover:bg-gray-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={assignMutation.isPending || selectedBranchId === (reassignAdmin.business?.id || '')}
                  onClick={() => {
                    assignMutation.mutate({
                      adminId: reassignAdmin.id,
                      branchId: selectedBranchId,
                    });
                  }}
                  className="px-5 py-2 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white text-xs sm:text-sm font-bold shadow-md transition-all disabled:opacity-50"
                >
                  {assignMutation.isPending ? 'Reassigning...' : 'Confirm Reassignment'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Create New Admin Modal */}
      {isAddModalOpen && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-[#EAD8C0] w-full max-w-md p-6 animate-in fade-in zoom-in-95 my-auto">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-5">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-[#5B0F1B] flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#3A0A0F]">Create Branch Admin</h3>
                  <p className="text-xs text-gray-500">Add credentials and assign to a branch</p>
                </div>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 text-gray-400 hover:text-gray-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createAdminMutation.mutate(addForm);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rahul Sharma"
                  value={addForm.name}
                  onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  placeholder="admin.dlf@foodtruck.com"
                  value={addForm.email}
                  onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Password * (Min 6 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={addForm.password}
                  onChange={(e) => setAddForm({ ...addForm, password: e.target.value })}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Assign to Branch *
                </label>
                <select
                  required
                  value={addForm.branchId}
                  onChange={(e) => setAddForm({ ...addForm, branchId: e.target.value })}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                >
                  <option value="" disabled>Select branch</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-gray-600 hover:bg-gray-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createAdminMutation.isPending}
                  className="px-5 py-2 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white text-xs sm:text-sm font-bold shadow-md transition-all"
                >
                  {createAdminMutation.isPending ? 'Creating...' : 'Create Admin'}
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

export default SuperAdminAdminsPage;
