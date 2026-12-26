import { useSocketEvent } from '@/hooks/useSocket';
import QrModeControl from '@/components/admin/QrModeControl';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Building2,
  Plus,
  Search,
  Filter,
  Edit2,
  CheckCircle2,
  XCircle,
  BarChart3,
  Store,
  Phone,
  MapPin,
  Copy,
  Users,
  Lock,
  HelpCircle,
  Mail,
  PhoneCall,
  ShieldCheck,
  UserPlus,
  Clock,
  UtensilsCrossed,
  ShoppingBag,
  Receipt,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import superAdminApi, { CreateBranchPayload, UpdateBranchPayload } from '@/api/super-admin';
import { BranchSummary, SuperAdminAdminItem } from '@/types';
import { useSuperAdminStore } from '@/store/superAdmin';
import { Modal } from '@/components/ui/Modal';

type BillingMode = 'PREPAID' | 'POSTPAID';

function OrderingModeTiles({value, onChange}: {value?: BillingMode; onChange: (mode: BillingMode) => void}) {
  return <fieldset className="mb-4">
    <legend className="mb-2 text-xs font-bold text-[#3A0A0F]">Branch ordering mode</legend>
    <div className="grid grid-cols-2 gap-3">
      {(['PREPAID', 'POSTPAID'] as const).map(mode => {
        const selected = mode === (value ?? 'PREPAID');
        return <label key={mode} className="relative cursor-pointer">
          <input className="peer sr-only" type="radio" name="billingMode" checked={selected} onChange={() => onChange(mode)} />
          <span className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-bold peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-[#5B0F1B] ${selected ? 'border-[#5B0F1B] bg-[#5B0F1B] text-white' : 'border-[#EAD8C0] bg-white text-[#6B4F48]'}`}>
            {mode === 'PREPAID' ? 'Prepaid' : 'Postpaid'}
            {selected && <CheckCircle2 size={16} aria-hidden="true" />}
          </span>
        </label>;
      })}
    </div>
  </fieldset>;
}

export const SuperAdminBranchesPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  useSocketEvent('ordering_status_changed', () => {
    queryClient.invalidateQueries({ queryKey: ['superAdmin', 'branches'] });
  });
  const { setActiveBranch } = useSuperAdminStore();

  const [requestedMode, setRequestedMode] = useState<BillingMode | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<BranchSummary | null>(null);
  const [branchToDelete, setBranchToDelete] = useState<BranchSummary | null>(null);
  const [deactivateConfirmBranch, setDeactivateConfirmBranch] = useState<BranchSummary | null>(null);
  const [showContactProviderModal, setShowContactProviderModal] = useState(false);

  // Admin assignment mode for Add Modal
  const [addAdminMode, setAddAdminMode] = useState<'none' | 'select' | 'new'>('none');

  // Form states for Add Branch
  const [addForm, setAddForm] = useState<CreateBranchPayload>({
    name: '',
    address: '',
    phone: '',
    gstin: '',
    fssaiNumber: '',
    taxRate: 5,
    tokenPrefix: '',
    tokenResetTime: '04:00',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    receiptHeader: '',
    receiptFooter: '',
    isDineInEnabled: true,
    billingMode: 'PREPAID',
    isTakeawayEnabled: true,
    isActive: true,
    assignedAdminId: '',
    adminName: '',
    adminEmail: '',
    adminPassword: '',
    cloneMenuFromBranchId: '',
  });

  // Admin assignment mode for Edit Modal
  const [editAdminMode, setEditAdminMode] = useState<'current' | 'select' | 'new'>('current');
  const [editNewAdmin, setEditNewAdmin] = useState({ name: '', email: '', password: '' });

  // Form state for Edit Branch
  const [editForm, setEditForm] = useState<UpdateBranchPayload>({
    name: '',
    address: '',
    phone: '',
    gstin: '',
    fssaiNumber: '',
    taxRate: 5,
    tokenPrefix: '',
    tokenResetTime: '04:00',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    receiptHeader: '',
    receiptFooter: '',
    isDineInEnabled: true,
    billingMode: 'PREPAID',
    isTakeawayEnabled: true,
    isActive: true,
    assignedAdminId: '',
  });

  const { data: branches = [], isLoading } = useQuery<BranchSummary[]>({
    queryKey: ['superAdmin', 'branches'],
    queryFn: superAdminApi.getBranches,
    refetchOnWindowFocus: 'always',
    refetchOnMount: 'always',
    refetchInterval: 15000,
  });

  const savedQrMode = branches.find(branch => branch.id === editingBranch?.id)?.qrMode ?? 'open';

  const { data: admins = [] } = useQuery<SuperAdminAdminItem[]>({
    queryKey: ['superAdmin', 'admins'],
    queryFn: superAdminApi.getAdmins,
  });

  const { data: subData } = useQuery({
    queryKey: ['superAdmin', 'subscription'],
    queryFn: superAdminApi.getSubscription,
    refetchInterval: 30 * 1000,
  });

  const maxBranches = subData?.maxBranches ?? 1;
  const currentBranches = branches.length;
  const isLimitReached = currentBranches >= maxBranches;

  // Toggle Branch Status Mutation
  const toggleStatusMutation = useMutation({
    mutationFn: (id: string) => superAdminApi.toggleBranchStatus(id),
    onSuccess: (data) => {
      toast.success(`Branch "${data.name}" is now ${data.isActive ? 'Active' : 'Inactive'}`);
      queryClient.invalidateQueries({ queryKey: ['superAdmin'] });
      setDeactivateConfirmBranch(null);
    },
    onError: (err: any) => {
      const detail = err.response?.data?.details?.[0];
      const msg = detail
        ? `${detail.field ? `${detail.field}: ` : ''}${detail.message}`
        : err.response?.data?.error || err.response?.data?.message || 'Failed to toggle branch status';
      toast.error(msg);
    },
  });

  // Create Branch Mutation
  const createBranchMutation = useMutation({
    mutationFn: (payload: CreateBranchPayload) => superAdminApi.createBranch(payload),
    onSuccess: (data) => {
      toast.success(`Branch "${data.name}" created successfully!`);
      setIsAddModalOpen(false);
      setAddAdminMode('none');
      setAddForm({
        name: '',
        address: '',
        phone: '',
        gstin: '',
        fssaiNumber: '',
        taxRate: 5,
        tokenPrefix: '',
        tokenResetTime: '04:00',
        timezone: 'Asia/Kolkata',
        currency: 'INR',
        receiptHeader: '',
        receiptFooter: '',
        isDineInEnabled: true,
        billingMode: 'PREPAID',
    isTakeawayEnabled: true,
        isActive: true,
        assignedAdminId: '',
        adminName: '',
        adminEmail: '',
        adminPassword: '',
        cloneMenuFromBranchId: '',
      });
      queryClient.invalidateQueries({ queryKey: ['superAdmin'] });
    },
    onError: (err: any) => {
      const detail = err.response?.data?.details?.[0];
      const msg = detail
        ? `${detail.field ? `${detail.field}: ` : ''}${detail.message}`
        : err.response?.data?.error || err.response?.data?.message || 'Failed to create branch';
      toast.error(msg);
    },
  });

  // Update Branch Mutation
  const updateBranchMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateBranchPayload }) =>
      superAdminApi.updateBranch(id, payload),
    onSuccess: (data) => {
      toast.success(`Branch "${data.name}" updated successfully!`);
      setEditingBranch(null);
      queryClient.invalidateQueries({ queryKey: ['tables', 'qr-directory'] });
      queryClient.invalidateQueries({ queryKey: ['superAdmin'] });
    },
    onError: (err: any) => {
      const detail = err.response?.data?.details?.[0];
      const msg = detail
        ? `${detail.field ? `${detail.field}: ` : ''}${detail.message}`
        : err.response?.data?.error || err.response?.data?.message || 'Failed to update branch';
      toast.error(msg);
    },
  });

  // Delete Branch Mutation
  const deleteBranchMutation = useMutation({
    mutationFn: (id: string) => superAdminApi.deleteBranch(id),
    onSuccess: (data: any) => {
      toast.success(data?.message || 'Branch deleted successfully!');
      setBranchToDelete(null);
      setEditingBranch(null);
      queryClient.invalidateQueries({ queryKey: ['superAdmin'] });
    },
    onError: (err: any) => {
      const msg = err.response?.data?.error || err.response?.data?.message || 'Failed to delete branch';
      toast.error(msg);
    },
  });

  const handleOpenEdit = (branch: BranchSummary) => {
    setEditingBranch(branch);
    setEditForm({
      name: branch.name,
      address: branch.address || '',
      phone: branch.phone || '',
      gstin: branch.gstin || '',
      fssaiNumber: branch.fssaiNumber || '',
      taxRate: branch.taxRate ?? 5,
      billPrefix: branch.billPrefix ?? 'Bill-',
      tokenPrefix: branch.tokenPrefix || '',
      tokenResetTime: branch.tokenResetTime || '04:00',
      timezone: branch.timezone || 'Asia/Kolkata',
      currency: branch.currency || 'INR',
      receiptHeader: branch.receiptHeader || '',
      receiptFooter: branch.receiptFooter || '',
      isDineInEnabled: branch.dineInEnabled !== false,
      billingMode: branch.billingMode ?? 'PREPAID',
      isTakeawayEnabled: branch.takeawayEnabled !== false,
      assignedAdminId: branch.assignedAdmin?.id || '',
    });
    setEditAdminMode(branch.assignedAdmin ? 'current' : 'select');
    setEditNewAdmin({ name: '', email: '', password: '' });
  };

  const handleInspectBranchReports = (branch: BranchSummary) => {
    setActiveBranch(branch.id, branch.name);
    navigate('/super-admin/reports');
  };

  const handleCreateBranchSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const sanitized: CreateBranchPayload = {
      name: addForm.name.trim(),
      address: addForm.address?.trim() || undefined,
      phone: addForm.phone?.trim() || undefined,
      gstin: addForm.gstin?.trim() || undefined,
      fssaiNumber: addForm.fssaiNumber?.trim() || undefined,
      taxRate: Number(addForm.taxRate) || 0,
      tokenPrefix: addForm.tokenPrefix?.trim() || undefined,
      tokenResetTime: addForm.tokenResetTime || undefined,
      timezone: addForm.timezone || undefined,
      currency: addForm.currency || undefined,
      receiptHeader: addForm.receiptHeader?.trim() || undefined,
      receiptFooter: addForm.receiptFooter?.trim() || undefined,
      isDineInEnabled: addForm.isDineInEnabled,
      billingMode: addForm.billingMode,
      isTakeawayEnabled: addForm.isTakeawayEnabled,
      isActive: addForm.isActive,
      cloneMenuFromBranchId: addForm.cloneMenuFromBranchId?.trim() || undefined,
    };

    if (addAdminMode === 'select' && addForm.assignedAdminId) {
      sanitized.assignedAdminId = addForm.assignedAdminId;
    } else if (addAdminMode === 'new') {
      if (!addForm.adminEmail?.trim()) {
        toast.error('Admin email is required when creating a new admin.');
        return;
      }
      if (!addForm.adminPassword || addForm.adminPassword.length < 15) {
        toast.error('Admin password must be at least 15 characters.');
        return;
      }
      sanitized.adminName = addForm.adminName?.trim() || `${addForm.name.trim()} Admin`;
      sanitized.adminEmail = addForm.adminEmail.trim().toLowerCase();
      sanitized.adminPassword = addForm.adminPassword;
    }

    createBranchMutation.mutate(sanitized);
  };

  const handleEditBranchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBranch) return;

    const sanitized: UpdateBranchPayload = {
      qrMode: editForm.qrMode,
      name: editForm.name?.trim(),
      address: editForm.address?.trim() || undefined,
      phone: editForm.phone?.trim() || undefined,
      gstin: editForm.gstin?.trim() || undefined,
      fssaiNumber: editForm.fssaiNumber?.trim() || undefined,
      taxRate: Number(editForm.taxRate) || 0,
      ...(editForm.billingMode === 'POSTPAID'
        ? { billPrefix: editForm.billPrefix === editingBranch.billPrefix ? undefined : editForm.billPrefix?.trim() }
        : { tokenPrefix: editForm.tokenPrefix?.trim() || undefined }),
      tokenResetTime: editForm.tokenResetTime || undefined,
      timezone: editForm.timezone || undefined,
      currency: editForm.currency || undefined,
      receiptHeader: editForm.receiptHeader?.trim() || undefined,
      receiptFooter: editForm.receiptFooter?.trim() || undefined,
      isDineInEnabled: editForm.isDineInEnabled,
      billingMode: editForm.billingMode === (editingBranch.billingMode ?? 'PREPAID') ? undefined : editForm.billingMode,
      isTakeawayEnabled: editForm.isTakeawayEnabled,
    };

    if (editAdminMode === 'select') {
      sanitized.assignedAdminId = editForm.assignedAdminId || undefined;
    } else if (editAdminMode === 'new') {
      if (!editNewAdmin.email.trim()) {
        toast.error('Admin email is required to create a new manager.');
        return;
      }
      if (!editNewAdmin.password || editNewAdmin.password.length < 15) {
        toast.error('Admin password must be at least 15 characters.');
        return;
      }
      sanitized.newAdmin = {
        name: editNewAdmin.name.trim() || `${editForm.name || 'Branch'} Admin`,
        email: editNewAdmin.email.trim().toLowerCase(),
        password: editNewAdmin.password,
      };
    }

    updateBranchMutation.mutate({ id: editingBranch.id, payload: sanitized });
  };

  const filteredBranches = branches.filter((b) => {
    const matchesSearch =
      b.name.toLowerCase().includes(search.toLowerCase()) ||
      (b.address && b.address.toLowerCase().includes(search.toLowerCase())) ||
      (b.phone && b.phone.includes(search)) ||
      ((b.billingMode === 'POSTPAID' ? b.billPrefix : b.tokenPrefix) || '').toLowerCase().includes(search.toLowerCase());

    const matchesStatus =
      statusFilter === 'all'
        ? true
        : statusFilter === 'active'
        ? b.isActive
        : !b.isActive;

    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Building2 className="w-6 h-6 text-[#5B0F1B]" />
            <h1 className="text-2xl font-black text-[#3A0A0F] tracking-tight">
              Manage Branches
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#7A5B51] font-semibold mt-0.5">
            Oversee, configure, and assign managers to all {branches.length} branch locations
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {isLimitReached ? (
            <div className="relative group">
              <button
                disabled
                type="button"
                className="px-4 py-2.5 rounded-xl bg-gray-200 border border-gray-300 text-gray-400 text-xs sm:text-sm font-bold cursor-not-allowed flex items-center gap-2 shadow-none select-none transition-all"
                title={`Maximum branch limit reached (${currentBranches}/${maxBranches} allowed). Please contact your software provider to increase your branch limit.`}
              >
                <Lock className="w-4 h-4 text-gray-400" />
                <span>Add New Branch (Limit Reached: {currentBranches}/{maxBranches})</span>
              </button>
            </div>
          ) : (
            <button
              onClick={() => {
                setAddAdminMode('none');
                setIsAddModalOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white text-xs sm:text-sm font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add New Branch ({currentBranches}/{maxBranches} Used)</span>
            </button>
          )}

          {isLimitReached && (
            <button
              onClick={() => setShowContactProviderModal(true)}
              className="p-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 transition-colors"
              title="Request branch limit increase from SaaS provider"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Branch Limit Allowance Banner */}
      {isLimitReached ? (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-sm">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-800 shrink-0 mt-0.5 sm:mt-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <p className="font-bold text-amber-900 text-sm">
                Maximum Branch Limit Reached ({currentBranches} of {maxBranches} Allowed)
              </p>
              <p className="text-amber-700 mt-0.5">
                Your current plan allows up to {maxBranches} active branch{maxBranches === 1 ? '' : 'es'}. The "Add New Branch" button is locked. Contact your software provider to unlock additional branches.
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowContactProviderModal(true)}
            className="px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-bold transition-colors shrink-0 self-start sm:self-auto flex items-center gap-1.5 shadow-sm"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>Contact Provider</span>
          </button>
        </div>
      ) : (
        <div className="px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between shadow-sm">
          <span className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Branch Allowance: <strong>{currentBranches} of {maxBranches}</strong> branches active ({maxBranches - currentBranches} additional branch{maxBranches - currentBranches === 1 ? '' : 'es'} available)
          </span>
          <span className="text-[11px] text-emerald-700 font-mono">Plan: {subData?.plan || 'Active'}</span>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl bg-white border border-[#EAD8C0] shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 absolute left-3 top-3 text-gray-400" />
          <input
            type="text"
            placeholder="Search branches by name, address, prefix..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 focus:border-[#5B0F1B]"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto justify-end">
          <span className="text-xs font-bold text-gray-500 mr-1 flex items-center gap-1">
            <Filter className="w-3.5 h-3.5" />
            Status:
          </span>
          {(['all', 'active', 'inactive'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors ${
                statusFilter === tab
                  ? 'bg-[#3A0A0F] text-white'
                  : 'bg-[#FAF4F2] text-gray-600 hover:bg-[#EAD8C0]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Branches Table / Cards */}
      <div className="rounded-3xl bg-white border border-[#EAD8C0] shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-sm font-bold text-[#7A5B51]">
            Loading branches...
          </div>
        ) : filteredBranches.length === 0 ? (
          <div className="p-12 text-center text-sm text-gray-400">
            No branches found matching your search.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#FAF4F2] border-b border-[#EAD8C0] text-[#7A5B51] font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">Branch Details</th>
                  <th className="py-3 px-4">Location & Contact</th>
                  <th className="py-3 px-4">Assigned Admin</th>
                  <th className="py-3 px-4 text-center">Tax / Prefix</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredBranches.map((branch) => (
                  <tr key={branch.id} className="hover:bg-[#FAF4F2]/50 transition-colors">
                    <td className="py-4 px-4">
                      <div className="flex items-start gap-3">
                        <div className="w-8 h-8 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] flex items-center justify-center text-[#5B0F1B] shrink-0 mt-0.5">
                          <Store className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[#3A0A0F] text-sm">
                              {branch.name}
                            </span>
                            {(branch.billingMode === 'POSTPAID' ? branch.billPrefix : branch.tokenPrefix) && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-mono font-bold">
                                [{branch.billingMode === 'POSTPAID' ? branch.billPrefix : branch.tokenPrefix}]
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-gray-400 font-mono mt-0.5">
                            ID: {branch.id.slice(0, 8)}...
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-4">
                      <div className="space-y-1">
                        {branch.address ? (
                          <div className="flex items-center gap-1.5 text-gray-700">
                            <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                            <span className="truncate max-w-xs">{branch.address}</span>
                          </div>
                        ) : (
                          <span className="text-gray-400 italic">No address provided</span>
                        )}
                        {branch.phone && (
                          <div className="flex items-center gap-1.5 text-gray-500 font-mono text-[11px]">
                            <Phone className="w-3 h-3 text-gray-400 shrink-0" />
                            <span>{branch.phone}</span>
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="py-4 px-4">
                      {branch.assignedAdmin ? (
                        <div>
                          <p className="font-bold text-[#3A0A0F]">{branch.assignedAdmin.name}</p>
                          <p className="text-[11px] text-gray-500">{branch.assignedAdmin.email}</p>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleOpenEdit(branch)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold border border-amber-300 transition-colors cursor-pointer"
                          title="Assign an admin manager to this branch"
                        >
                          <UserPlus className="w-3 h-3 text-amber-700" />
                          <span>Assign Admin</span>
                        </button>
                      )}
                    </td>

                    <td className="py-4 px-4 text-center">
                      <div className="inline-block text-left text-[11px]">
                        <div>Tax: <span className="font-bold">{branch.taxRate}%</span></div>
                        {branch.gstin && <div className="text-gray-400 font-mono">GST: {branch.gstin.slice(0, 6)}...</div>}
                      </div>
                    </td>

                    <td className="py-4 px-4 text-center">
                      <button
                        onClick={() => {
                          if (branch.isActive) {
                            setDeactivateConfirmBranch(branch);
                          } else {
                            toggleStatusMutation.mutate(branch.id);
                          }
                        }}
                        disabled={toggleStatusMutation.isPending}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold transition-all border cursor-pointer ${
                          branch.isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 hover:border-emerald-300'
                            : 'bg-gray-100 text-gray-600 border-gray-300 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200'
                        }`}
                        title={branch.isActive ? 'Click to make this branch Inactive' : 'Click to make this branch Active'}
                      >
                        {branch.isActive ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Active</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-3.5 h-3.5 text-gray-400" />
                            <span>Inactive</span>
                          </>
                        )}
                      </button>
                    </td>

                    <td className="py-4 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleInspectBranchReports(branch)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#FAF4F2] border border-[#EAD8C0] text-[#5B0F1B] hover:bg-[#5B0F1B] hover:text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1"
                          title="View Branch Analytics & Reports"
                        >
                          <BarChart3 className="w-3.5 h-3.5" />
                          <span>Reports</span>
                        </button>
                        <button
                          onClick={() => handleOpenEdit(branch)}
                          className="p-1.5 rounded-lg text-gray-500 hover:text-[#3A0A0F] hover:bg-[#FAF4F2] transition-colors"
                          title="Edit Branch Settings & Manager"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* ADD NEW BRANCH MODAL (Clear, Legible, Scroll-safe)          */}
      {/* ============================================================ */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        maxWidth="3xl"
        contentClassName="p-0 flex flex-col flex-1 min-h-0 overflow-hidden"
        title={
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-[#5B0F1B] flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-[#3A0A0F] leading-tight">Add New Branch</h2>
              <p className="text-xs text-[#7A5B51] font-normal">Configure new branch location & operational parameters</p>
            </div>
          </div>
        }
      >
        <form onSubmit={handleCreateBranchSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Scrollable Form Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            {/* 1. Branch Details & Location */}
            <div>
              <div className="flex items-center gap-2 pb-1.5 mb-3 border-b border-[#EAD8C0]/80">
                <Store className="w-4 h-4 text-[#5B0F1B]" />
                <span className="text-xs font-black uppercase tracking-wider text-[#7A5B51]">
                  Branch Details & Location
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Branch Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. The Gourmet Kitchen - Kokapet Hub"
                    value={addForm.name}
                    onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Address / Location
                  </label>
                  <input
                    type="text"
                    placeholder="Street, Landmark, City, Pincode"
                    value={addForm.address}
                    onChange={(e) => setAddForm({ ...addForm, address: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    placeholder="+91 9876543210"
                    value={addForm.phone}
                    onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Token Prefix (e.g. K)
                  </label>
                  <input
                    type="text"
                    maxLength={5}
                    placeholder="e.g. K"
                    value={addForm.tokenPrefix}
                    onChange={(e) => setAddForm({ ...addForm, tokenPrefix: e.target.value.toUpperCase() })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 uppercase font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    GSTIN (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="36AAAAA0000A1Z"
                    value={addForm.gstin}
                    onChange={(e) => setAddForm({ ...addForm, gstin: e.target.value.toUpperCase() })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 uppercase font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    FSSAI Registration No. (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="14-digit FSSAI Number"
                    value={addForm.fssaiNumber}
                    onChange={(e) => setAddForm({ ...addForm, fssaiNumber: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* 2. Operations, Tax & Channels */}
            <div>
              <div className="flex items-center gap-2 pb-1.5 mb-3 border-b border-[#EAD8C0]/80">
                <Clock className="w-4 h-4 text-[#5B0F1B]" />
                <span className="text-xs font-black uppercase tracking-wider text-[#7A5B51]">
                  Operations, Tax & Channels
                </span>
              </div>
              <OrderingModeTiles value={addForm.billingMode} onChange={mode => setAddForm({...addForm,billingMode:mode})} />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Tax Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={addForm.taxRate}
                    onChange={(e) => setAddForm({ ...addForm, taxRate: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Daily Token Reset Time
                  </label>
                  <input
                    type="time"
                    value={addForm.tokenResetTime || '04:00'}
                    onChange={(e) => setAddForm({ ...addForm, tokenResetTime: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Timezone
                  </label>
                  <input
                    type="text"
                    value={addForm.timezone || 'Asia/Kolkata'}
                    onChange={(e) => setAddForm({ ...addForm, timezone: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-mono text-xs"
                  />
                </div>
              </div>

              {/* Toggles Bar */}
              <div className="p-3 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0] flex flex-wrap items-center gap-5 text-xs sm:text-sm font-bold text-gray-700">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={addForm.isDineInEnabled !== false}
                    onChange={(e) => setAddForm({ ...addForm, isDineInEnabled: e.target.checked })}
                    className="w-4 h-4 rounded text-[#5B0F1B] focus:ring-[#5B0F1B]"
                  />
                  <UtensilsCrossed className="w-4 h-4 text-[#5B0F1B]" />
                  <span>Dine-in</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={addForm.isTakeawayEnabled !== false}
                    onChange={(e) => setAddForm({ ...addForm, isTakeawayEnabled: e.target.checked })}
                    className="w-4 h-4 rounded text-[#5B0F1B] focus:ring-[#5B0F1B]"
                  />
                  <ShoppingBag className="w-4 h-4 text-[#5B0F1B]" />
                  <span>Takeaway</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={addForm.isActive !== false}
                    onChange={(e) => setAddForm({ ...addForm, isActive: e.target.checked })}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Branch Active & Open</span>
                </label>
              </div>
            </div>

            {/* 3. Receipt Notes (Optional) */}
            <div>
              <div className="flex items-center gap-2 pb-1.5 mb-3 border-b border-[#EAD8C0]/80">
                <Receipt className="w-4 h-4 text-[#5B0F1B]" />
                <span className="text-xs font-black uppercase tracking-wider text-[#7A5B51]">
                  Receipt Header & Footer (Optional)
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Receipt Header Note
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Welcome to The Gourmet Kitchen - Kokapet!"
                    value={addForm.receiptHeader || ''}
                    onChange={(e) => setAddForm({ ...addForm, receiptHeader: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Receipt Footer Note
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Thanks for dining! Follow @gourmetkitchen"
                    value={addForm.receiptFooter || ''}
                    onChange={(e) => setAddForm({ ...addForm, receiptFooter: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>
              </div>
            </div>

            {/* 4. Menu Cloning */}
            <div>
              <div className="flex items-center gap-2 pb-1.5 mb-3 border-b border-[#EAD8C0]/80">
                <Copy className="w-4 h-4 text-[#5B0F1B]" />
                <span className="text-xs font-black uppercase tracking-wider text-[#7A5B51]">
                  Clone Menu Categories & Items
                </span>
              </div>
              <select
                value={addForm.cloneMenuFromBranchId || ''}
                onChange={(e) => setAddForm({ ...addForm, cloneMenuFromBranchId: e.target.value })}
                className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-medium"
              >
                <option value="">Do not clone menu (start blank)</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    Clone menu from: {b.name}
                  </option>
                ))}
              </select>
            </div>

            {/* 5. Branch Admin / Manager Assignment */}
            <div>
              <div className="flex items-center justify-between pb-1.5 mb-3 border-b border-[#EAD8C0]/80">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#5B0F1B]" />
                  <span className="text-xs font-black uppercase tracking-wider text-[#7A5B51]">
                    Branch Admin / Manager Assignment
                  </span>
                </div>
                <div className="flex items-center gap-1 bg-[#FAF4F2] p-1 rounded-xl border border-[#EAD8C0]">
                  <button
                    type="button"
                    onClick={() => setAddAdminMode('none')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      addAdminMode === 'none' ? 'bg-[#3A0A0F] text-white shadow-xs' : 'text-gray-600 hover:text-black'
                    }`}
                  >
                    Skip
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddAdminMode('select')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      addAdminMode === 'select' ? 'bg-[#3A0A0F] text-white shadow-xs' : 'text-gray-600 hover:text-black'
                    }`}
                  >
                    Select Existing
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddAdminMode('new')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      addAdminMode === 'new' ? 'bg-[#3A0A0F] text-white shadow-xs' : 'text-gray-600 hover:text-black'
                    }`}
                  >
                    Create New
                  </button>
                </div>
              </div>

              {addAdminMode === 'none' && (
                <p className="text-xs text-gray-500 italic">
                  No manager will be assigned initially. You can assign or create one later anytime.
                </p>
              )}

              {addAdminMode === 'select' && (
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Select Existing Admin User
                  </label>
                  <select
                    value={addForm.assignedAdminId || ''}
                    onChange={(e) => setAddForm({ ...addForm, assignedAdminId: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  >
                    <option value="">-- Choose an admin user --</option>
                    {admins.map((adm) => (
                      <option key={adm.id} value={adm.id}>
                        {adm.name} ({adm.email}) — Currently: {adm.business?.name || 'Unassigned'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {addAdminMode === 'new' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Manager Name *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Rahul Sharma"
                      value={addForm.adminName || ''}
                      onChange={(e) => setAddForm({ ...addForm, adminName: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Manager Email *
                    </label>
                    <input
                      type="email"
                      placeholder="manager@branch.com"
                      value={addForm.adminEmail || ''}
                      onChange={(e) => setAddForm({ ...addForm, adminEmail: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Password * (Min 15)
                    </label>
                    <input
                      type="password"
                      placeholder="Min 15 characters"
                      value={addForm.adminPassword || ''}
                      onChange={(e) => setAddForm({ ...addForm, adminPassword: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sticky Modal Action Footer */}
          <div className="shrink-0 px-6 py-4 border-t border-[#EAD8C0] bg-[#FAF4F2] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-gray-600 hover:bg-[#EAD8C0]/40 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createBranchMutation.isPending}
              className="px-6 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white text-xs sm:text-sm font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {createBranchMutation.isPending ? 'Creating Branch...' : 'Create Branch'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ============================================================ */}
      {/* EDIT BRANCH MODAL (Clear, Legible, Scroll-safe)             */}
      {/* ============================================================ */}
      <Modal
        isOpen={!!editingBranch && !requestedMode}
        onClose={() => setEditingBranch(null)}
        maxWidth="3xl"
        contentClassName="p-0 flex flex-col flex-1 min-h-0 overflow-hidden"
        title={
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-[#5B0F1B] flex items-center justify-center">
              <Edit2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-[#3A0A0F] leading-tight">
                Edit Branch: {editingBranch?.name}
              </h2>
              <p className="text-xs text-[#7A5B51] font-normal">
                Update branch settings, operations, receipts, and assigned admin manager
              </p>
            </div>
          </div>
        }
      >
        <form onSubmit={handleEditBranchSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Scrollable Form Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            {/* 1. Branch Details & Location */}
            <div>
              <div className="flex items-center gap-2 pb-1.5 mb-3 border-b border-[#EAD8C0]/80">
                <Store className="w-4 h-4 text-[#5B0F1B]" />
                <span className="text-xs font-black uppercase tracking-wider text-[#7A5B51]">
                  Branch Details & Location
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Branch Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Kokapet Hub"
                    value={editForm.name || ''}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Address / Location
                  </label>
                  <input
                    type="text"
                    placeholder="Street, Landmark, City, Pincode"
                    value={editForm.address || ''}
                    onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    placeholder="+91 9876543210"
                    value={editForm.phone || ''}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>

                <div>
                  <label htmlFor="edit-branch-prefix" className="block text-xs font-bold text-gray-700 mb-1">
                    {editForm.billingMode === 'POSTPAID' ? 'Bill Prefix' : 'Token Prefix (e.g. K)'}
                  </label>
                  <input
                    id="edit-branch-prefix" type="text"
                    maxLength={editForm.billingMode === 'POSTPAID' ? 10 : 5}
                    placeholder={editForm.billingMode === 'POSTPAID' ? 'e.g. Bill-' : 'e.g. K'}
                    value={(editForm.billingMode === 'POSTPAID' ? editForm.billPrefix : editForm.tokenPrefix) ?? ''}
                    onChange={(e) => setEditForm(editForm.billingMode === 'POSTPAID'
                      ? { ...editForm, billPrefix: e.target.value }
                      : { ...editForm, tokenPrefix: e.target.value.toUpperCase() })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    placeholder="36AAAAA0000A1Z"
                    value={editForm.gstin || ''}
                    onChange={(e) => setEditForm({ ...editForm, gstin: e.target.value.toUpperCase() })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 uppercase font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    FSSAI Registration No.
                  </label>
                  <input
                    type="text"
                    placeholder="14-digit FSSAI Number"
                    value={editForm.fssaiNumber || ''}
                    onChange={(e) => setEditForm({ ...editForm, fssaiNumber: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* 2. Operations, Tax & Channels */}
            <div>
              <div className="flex items-center gap-2 pb-1.5 mb-3 border-b border-[#EAD8C0]/80">
                <Clock className="w-4 h-4 text-[#5B0F1B]" />
                <span className="text-xs font-black uppercase tracking-wider text-[#7A5B51]">
                  Operations, Tax & Channels
                </span>
              </div>
              <OrderingModeTiles value={editForm.billingMode} onChange={setRequestedMode} />
              <QrModeControl
                key={editingBranch?.id}
                mode={editForm.qrMode ?? savedQrMode}
                onChange={qrMode => setEditForm({ ...editForm, qrMode: qrMode === savedQrMode ? undefined : qrMode })}
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Tax Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={editForm.taxRate ?? 5}
                    onChange={(e) => setEditForm({ ...editForm, taxRate: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Daily Token Reset Time
                  </label>
                  <input
                    type="time"
                    value={editForm.tokenResetTime || '04:00'}
                    onChange={(e) => setEditForm({ ...editForm, tokenResetTime: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Timezone
                  </label>
                  <input
                    type="text"
                    value={editForm.timezone || 'Asia/Kolkata'}
                    onChange={(e) => setEditForm({ ...editForm, timezone: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30 font-mono text-xs"
                  />
                </div>
              </div>

              {/* Toggles Bar */}
              <div className="p-3 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0] flex flex-wrap items-center gap-5 text-xs sm:text-sm font-bold text-gray-700">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={editForm.isDineInEnabled !== false}
                    onChange={(e) => setEditForm({ ...editForm, isDineInEnabled: e.target.checked })}
                    className="w-4 h-4 rounded text-[#5B0F1B] focus:ring-[#5B0F1B]"
                  />
                  <UtensilsCrossed className="w-4 h-4 text-[#5B0F1B]" />
                  <span>Dine-in</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={editForm.isTakeawayEnabled !== false}
                    onChange={(e) => setEditForm({ ...editForm, isTakeawayEnabled: e.target.checked })}
                    className="w-4 h-4 rounded text-[#5B0F1B] focus:ring-[#5B0F1B]"
                  />
                  <ShoppingBag className="w-4 h-4 text-[#5B0F1B]" />
                  <span>Takeaway</span>
                </label>


              </div>
            </div>

            {/* 3. Receipt Notes */}
            <div>
              <div className="flex items-center gap-2 pb-1.5 mb-3 border-b border-[#EAD8C0]/80">
                <Receipt className="w-4 h-4 text-[#5B0F1B]" />
                <span className="text-xs font-black uppercase tracking-wider text-[#7A5B51]">
                  Receipt Header & Footer (Optional)
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Receipt Header Note
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Welcome to The Gourmet Kitchen - Kokapet!"
                    value={editForm.receiptHeader || ''}
                    onChange={(e) => setEditForm({ ...editForm, receiptHeader: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Receipt Footer Note
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Thanks for dining! Follow @gourmetkitchen"
                    value={editForm.receiptFooter || ''}
                    onChange={(e) => setEditForm({ ...editForm, receiptFooter: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  />
                </div>
              </div>
            </div>

            {/* 4. Branch Admin / Manager Assignment */}
            <div>
              <div className="flex items-center justify-between pb-1.5 mb-3 border-b border-[#EAD8C0]/80">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#5B0F1B]" />
                  <span className="text-xs font-black uppercase tracking-wider text-[#7A5B51]">
                    Branch Admin / Manager Assignment
                  </span>
                </div>
                <div className="flex items-center gap-1 bg-[#FAF4F2] p-1 rounded-xl border border-[#EAD8C0]">
                  <button
                    type="button"
                    onClick={() => setEditAdminMode('current')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      editAdminMode === 'current' ? 'bg-[#3A0A0F] text-white shadow-xs' : 'text-gray-600 hover:text-black'
                    }`}
                  >
                    Keep Current
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditAdminMode('select')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      editAdminMode === 'select' ? 'bg-[#3A0A0F] text-white shadow-xs' : 'text-gray-600 hover:text-black'
                    }`}
                  >
                    Select Existing
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditAdminMode('new')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      editAdminMode === 'new' ? 'bg-[#3A0A0F] text-white shadow-xs' : 'text-gray-600 hover:text-black'
                    }`}
                  >
                    Create New
                  </button>
                </div>
              </div>

              {editAdminMode === 'current' && (
                <div>
                  {editingBranch?.assignedAdmin ? (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-800 flex items-center justify-between">
                      <span className="font-semibold">
                        Assigned Manager: <strong>{editingBranch.assignedAdmin.name}</strong> ({editingBranch.assignedAdmin.email})
                      </span>
                      <span className="text-[11px] font-bold uppercase tracking-wider bg-emerald-200 text-emerald-900 px-2.5 py-0.5 rounded-full">
                        Active
                      </span>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-800">
                      No manager assigned yet (Created by SaaS Owner or blank). Choose <strong>Select Existing</strong> or <strong>Create New</strong> above.
                    </div>
                  )}
                </div>
              )}

              {editAdminMode === 'select' && (
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Select Admin User from Organization
                  </label>
                  <select
                    value={editForm.assignedAdminId || ''}
                    onChange={(e) => setEditForm({ ...editForm, assignedAdminId: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                  >
                    <option value="">-- Choose an admin user --</option>
                    {admins.map((adm) => (
                      <option key={adm.id} value={adm.id}>
                        {adm.name} ({adm.email}) — Currently: {adm.business?.name || 'Unassigned'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {editAdminMode === 'new' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Manager Name *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Rahul Sharma"
                      value={editNewAdmin.name}
                      onChange={(e) => setEditNewAdmin({ ...editNewAdmin, name: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Manager Email *
                    </label>
                    <input
                      type="email"
                      placeholder="manager@branch.com"
                      value={editNewAdmin.email}
                      onChange={(e) => setEditNewAdmin({ ...editNewAdmin, email: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Password * (Min 15)
                    </label>
                    <input
                      type="password"
                      placeholder="Min 15 characters"
                      value={editNewAdmin.password}
                      onChange={(e) => setEditNewAdmin({ ...editNewAdmin, password: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF4F2] border border-[#EAD8C0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5B0F1B]/30"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sticky Modal Action Footer */}
          <div className="shrink-0 px-6 py-4 border-t border-[#EAD8C0] bg-[#FAF4F2] flex items-center justify-between gap-3">
            <div>
              {!editingBranch?.isParent && (
                <button
                  type="button"
                  onClick={() => setBranchToDelete(editingBranch)}
                  className="px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 text-red-600" />
                  <span>Delete Branch</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setEditingBranch(null)}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-gray-600 hover:bg-[#EAD8C0]/40 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateBranchMutation.isPending}
                className="px-6 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white text-xs sm:text-sm font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {updateBranchMutation.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* ============================================================ */}
      <Modal isOpen={!!requestedMode} maxWidth="sm" title={`Switch to ${requestedMode?.toLowerCase()} ordering?`}
        onClose={() => setRequestedMode(null)}>
        <p className="text-sm leading-relaxed text-[#6B4F48]">After you save, customers at <strong>{editingBranch?.name}</strong> will {requestedMode === 'POSTPAID'
          ? 'place QR orders with their contact details and pay later.'
          : 'pay online or at the counter to confirm their QR orders.'}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" autoFocus className="rounded-xl border border-[#EAD8C0] px-4 py-2 text-sm" onClick={() => setRequestedMode(null)}>Cancel</button>
          <button type="button" className="rounded-xl bg-[#5B0F1B] px-4 py-2 text-sm font-bold text-white"
            onClick={() => {if (requestedMode) setEditForm({...editForm,billingMode:requestedMode}); setRequestedMode(null);}}>Switch mode</button>
        </div>
      </Modal>
      {/* CONFIRM DEACTIVATE BRANCH MODAL                              */}
      {/* ============================================================ */}
      <Modal
        isOpen={!!deactivateConfirmBranch}
        onClose={() => !toggleStatusMutation.isPending && setDeactivateConfirmBranch(null)}
        maxWidth="md"
        title={
          <div className="flex items-center gap-2.5 text-amber-900">
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 border border-amber-300 flex items-center justify-center font-bold shrink-0">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#3A0A0F]">Set Branch to Inactive?</h3>
              <p className="text-xs text-[#7A5B51] font-normal">Temporary suspension of branch operations</p>
            </div>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <p className="text-sm text-gray-700 leading-relaxed">
            Are you sure you want to change the status of{' '}
            <strong className="text-[#3A0A0F] font-black">
              "{deactivateConfirmBranch?.name}"
            </strong>{' '}
            to <span className="font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded border border-red-200">Inactive</span>?
          </p>

          <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200/80 space-y-2.5 text-amber-950">
            <p className="font-bold text-xs flex items-center gap-1.5 text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              What happens when this branch is Inactive:
            </p>
            <ul className="space-y-2 text-[11px] leading-relaxed pl-1">
              <li className="flex items-start gap-2">
                <span className="font-bold text-red-600 shrink-0">✕</span>
                <span>
                  <strong>Staff Login Disabled:</strong> The Branch Admin, cashiers, and kitchen staff of this branch will be blocked from logging into the POS and terminal.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-red-600 shrink-0">✕</span>
                <span>
                  <strong>Operations Paused:</strong> Live counter billing, POS orders, and kitchen display ticket processing for this branch are paused.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-red-600 shrink-0">✕</span>
                <span>
                  <strong>Customer Ordering Closed:</strong> QR mobile menu ordering and dine-in self-ordering for this branch will display as temporarily closed.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-emerald-700 shrink-0">✓</span>
                <span>
                  <strong>Data Remains 100% Safe:</strong> Past orders, sales history, reports, and menu items are preserved and remain accessible in Super Admin analytics.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-bold text-emerald-700 shrink-0">✓</span>
                <span>
                  <strong>Reversible Anytime:</strong> You can reactivate this branch at any moment by clicking "Inactive" to restore all operations immediately.
                </span>
              </li>
            </ul>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#EAD8C0]">
            <button
              type="button"
              disabled={toggleStatusMutation.isPending}
              onClick={() => setDeactivateConfirmBranch(null)}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-gray-600 hover:bg-[#EAD8C0]/40 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={toggleStatusMutation.isPending}
              onClick={() => {
                if (deactivateConfirmBranch) {
                  toggleStatusMutation.mutate(deactivateConfirmBranch.id);
                }
              }}
              className="px-5 py-2.5 rounded-xl bg-[#5B0F1B] hover:bg-[#7A1B28] text-white text-xs sm:text-sm font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <XCircle className="w-4 h-4 text-amber-200" />
              <span>{toggleStatusMutation.isPending ? 'Updating...' : 'Yes, Set to Inactive'}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* ============================================================ */}
      {/* CONFIRM DELETE BRANCH MODAL                                  */}
      {/* ============================================================ */}
      <Modal
        isOpen={!!branchToDelete}
        onClose={() => !deleteBranchMutation.isPending && setBranchToDelete(null)}
        maxWidth="md"
        title={
          <div className="flex items-center gap-2 text-red-700">
            <div className="w-8 h-8 rounded-xl bg-red-100 text-red-800 flex items-center justify-center font-bold">
              <AlertTriangle className="w-4 h-4 text-red-600" />
            </div>
            <span className="font-bold">Delete Branch Confirmation</span>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600 leading-relaxed">
            Are you sure you want to permanently delete the branch{' '}
            <strong className="text-gray-900 font-bold font-mono">
              "{branchToDelete?.name}"
            </strong>?
          </p>

          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              This action cannot be undone!
            </p>
            <p>
              Deleting this branch will permanently remove all associated orders, branch-specific menu items, tables, staff assignments, and token counters.
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#EAD8C0]">
            <button
              type="button"
              disabled={deleteBranchMutation.isPending}
              onClick={() => setBranchToDelete(null)}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-gray-600 hover:bg-[#EAD8C0]/40 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleteBranchMutation.isPending}
              onClick={() => {
                if (branchToDelete) {
                  deleteBranchMutation.mutate(branchToDelete.id);
                }
              }}
              className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" />
              <span>{deleteBranchMutation.isPending ? 'Deleting...' : 'Yes, Delete Branch'}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* ============================================================ */}
      {/* UPGRADE BRANCH ALLOWANCE MODAL                               */}
      {/* ============================================================ */}
      <Modal
        isOpen={showContactProviderModal}
        onClose={() => setShowContactProviderModal(false)}
        maxWidth="md"
        title={
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center font-bold">
              <Lock className="w-4 h-4 text-amber-700" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#3A0A0F]">Upgrade Branch Allowance</h3>
              <p className="text-xs text-[#7A5B51]">Contact your SaaS software provider</p>
            </div>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="p-3.5 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0]">
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-[#7A5B51]">Current Allowance:</span>
              <span className="font-black text-[#3A0A0F] text-sm">{currentBranches} / {maxBranches} Branches</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#7A5B51]">Subscription Plan:</span>
              <span className="font-bold text-amber-800">{subData?.plan || 'Standard'}</span>
            </div>
          </div>

          <p className="text-gray-600 leading-relaxed">
            To increase your branch limit, please reach out directly to the software provider using the contact details below:
          </p>

          <div className="space-y-2">
            <a
              href={`mailto:${subData?.providerContactEmail || 'support@posplatform.com'}?subject=Requesting Branch Limit Increase for ${subData?.businessName || 'Restaurant'}`}
              className="flex items-center gap-3 p-3 rounded-xl bg-white hover:bg-[#FAF4F2] border border-[#EAD8C0] transition-colors text-gray-800 font-semibold"
            >
              <Mail className="w-4 h-4 text-[#5B0F1B]" />
              <span>{subData?.providerContactEmail || 'support@posplatform.com'}</span>
            </a>

            <a
              href={`tel:${subData?.providerContactPhone || '+91 9876543210'}`}
              className="flex items-center gap-3 p-3 rounded-xl bg-white hover:bg-[#FAF4F2] border border-[#EAD8C0] transition-colors text-gray-800 font-semibold"
            >
              <PhoneCall className="w-4 h-4 text-emerald-700" />
              <span>{subData?.providerContactPhone || '+91 9876543210'}</span>
            </a>
          </div>

          <div className="pt-2 text-center text-gray-400 text-[11px]">
            Once updated by the SaaS Owner, your new branch limit will reflect instantly.
          </div>

          <div className="pt-3 border-t border-gray-100 flex justify-end">
            <button
              type="button"
              onClick={() => setShowContactProviderModal(false)}
              className="px-4 py-2 rounded-xl bg-[#3A0A0F] text-white font-bold hover:bg-[#5B0F1B] transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default SuperAdminBranchesPage;
