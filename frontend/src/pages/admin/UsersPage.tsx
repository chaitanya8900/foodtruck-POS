import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit2, Trash2, Users } from 'lucide-react';
import toast from 'react-hot-toast';

import settingsApi from '@/api/settings';
import useSuperAdminStore from '@/store/superAdmin';
import usersApi, { CreateUserData } from '@/api/users';
import { User, UserRole } from '@/types';
import useAuthStore from '@/store/auth';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import EmptyState from '@/components/ui/EmptyState';
import Spinner from '@/components/ui/Spinner';
import { formatDateTime } from '@/lib/utils';

export const UsersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((state) => state.user);

  const branch = useSuperAdminStore(state => state.activeBranchId);
  const { data: services } = useQuery({
    queryKey: ['pos-service-types', currentUser?.id, branch],
    queryFn: settingsApi.getOrderServices,
  });
  const postpaid = services?.billingMode === 'POSTPAID';

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(UserRole.CASHIER);
  const [isActive, setIsActive] = useState(true);

  // Fetch users
  const { data: staffData, isLoading, isError, refetch } = useQuery({
    queryKey: ['usersList', currentUser?.id, branch],
    queryFn: () => Promise.all([usersApi.getUsers(), usersApi.getStaffLimit()]),
    refetchOnWindowFocus: 'always',
  });
  const users = staffData?.[0] ?? [];
  const maxStaff = staffData?.[1].maxStaff;
  const activeStaff = users.filter(u => u.isActive && u.role !== UserRole.SUPER_ADMIN && u.role !== UserRole.SAAS_OWNER).length;
  const atLimit = maxStaff != null && activeStaff >= maxStaff;

  // Role hierarchy isolation:
  // - SAAS_OWNER is NEVER exposed in the branch staff list.
  // - ADMIN can NEVER see SUPER_ADMIN or SAAS_OWNER accounts.
  const visibleUsers = useMemo(() => {
    return users.filter((u) => {
      if (u.role === UserRole.SAAS_OWNER) return false;
      if (currentUser?.role === UserRole.ADMIN && u.role === UserRole.SUPER_ADMIN) return false;
      return true;
    });
  }, [users, currentUser?.role]);

  const canEditUser = (targetUser: User) => {
    if (targetUser.role === UserRole.SAAS_OWNER) return currentUser?.role === UserRole.SAAS_OWNER;
    if (targetUser.role === UserRole.SUPER_ADMIN) {
      return currentUser?.role === UserRole.SUPER_ADMIN || currentUser?.role === UserRole.SAAS_OWNER;
    }
    return true;
  };

  const canDeleteUser = (targetUser: User) => {
    if (targetUser.id === currentUser?.id) return false; // Cannot delete self
    if (targetUser.role === UserRole.SAAS_OWNER) return false;
    if (targetUser.role === UserRole.SUPER_ADMIN) return false;
    return true;
  };

  const availableRoleOptions = useMemo(() => {
    const options = [
      { value: UserRole.CASHIER, label: postpaid ? 'Cashier (Counter POS, Mobile Orders & Table Management)' : 'Cashier (Counter POS & Mobile Orders)' },
      { value: UserRole.SUPERVISOR, label: postpaid ? 'Supervisor (Counter POS, Table Management, Mobile Orders & Kitchen KOT)' : 'Supervisor (Counter POS, Mobile Orders & Kitchen KOT)' },
      { value: UserRole.KITCHEN_STAFF, label: 'Kitchen Staff (KOT Display only)' },
    ];
    // ADMIN and above can assign ADMIN role
    if (
      currentUser?.role === UserRole.ADMIN ||
      currentUser?.role === UserRole.SUPER_ADMIN ||
      currentUser?.role === UserRole.SAAS_OWNER
    ) {
      options.push({ value: UserRole.ADMIN, label: 'Admin (Full Management & Reporting)' });
    }
    return options;
  }, [currentUser?.role, postpaid]);

  const handleOpenModal = (user?: User) => {
    if (user) {
      if (!canEditUser(user)) {
        toast.error('You do not have permission to edit this account.');
        return;
      }
      setEditingUser(user);
      setName(user.name);
      setEmail(user.email);
      setPassword('');
      setRole(user.role);
      setIsActive(user.isActive ?? (user as any).is_active ?? true);
    } else {
      setEditingUser(null);
      setName('');
      setEmail('');
      setPassword('');
      setRole(UserRole.CASHIER);
      setIsActive(true);
    }
    setIsModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (data: CreateUserData) => {
      if (editingUser) {
        return usersApi.updateUser(editingUser.id, data);
      }
      return usersApi.createUser(data);
    },
    onSuccess: () => {
      toast.success(editingUser ? 'User updated' : 'Staff user created');
      setIsModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['usersList'] });
    },
    onError: (err: any) => {
      if (err.response?.status === 409) void refetch();
      toast.error(err.response?.data?.message || 'Failed to save user account');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => usersApi.deleteUser(id),
    onSuccess: () => {
      toast.success('User account removed');
      setDeleteConfirmId(null);
      queryClient.invalidateQueries({ queryKey: ['usersList'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to delete user');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      toast.error('Name and email are required');
      return;
    }
    if ((!editingUser || password) && Array.from(password).length < 15) {
      toast.error('Password must be at least 15 characters');
      return;
    }

    saveMutation.mutate({
      name: name.trim(),
      email: email.trim(),
      password: password || undefined,
      role,
      isActive,
    });
  };

  const getRoleBadge = (r: UserRole) => {
    switch (r) {
      case UserRole.SAAS_OWNER:
        return 'bg-blue-900 text-blue-100 font-bold border-blue-800';
      case UserRole.SUPER_ADMIN:
        return 'bg-purple-900 text-purple-100 font-bold border-purple-800';
      case UserRole.ADMIN:
        return 'bg-[#3A0A0F] text-white font-bold border-[#5B0F1B]';
      case UserRole.KITCHEN_STAFF:
        return 'bg-[#FAF4F2] text-[#3A0A0F] border-[#EAD8C0]';
      case UserRole.CASHIER:
      default:
        return 'bg-[#EAD8C0] text-[#3A0A0F] border-[#EAD8C0]';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-[#3A0A0F] tracking-tight">Staff & User Management</h1>
          <p className="text-xs text-[#6B4F48]">
            Control terminal logins and assign role-based permissions (Admin, Cashier, Kitchen Staff)
          </p>
        </div>
        <div className="flex flex-col gap-1.5 sm:items-end">
          <Button
            type="button"
            variant="primary"
            leftIcon={<Plus className="w-4 h-4" />}
            aria-describedby={atLimit ? 'staff-limit-message' : undefined}
            disabled={!staffData || atLimit}
            onClick={() => handleOpenModal()}
            className="font-bold shadow-md shadow-[#3A0A0F]/20 disabled:grayscale disabled:shadow-none"
          >
            Add Staff Member
          </Button>
          {atLimit && (
            <p id="staff-limit-message" role="status" className="max-w-sm text-sm font-medium text-red-700 sm:text-right">
              <strong>Staff limit reached ({activeStaff}/{maxStaff}).</strong>{' '}
              Contact your Super Admin to request more staff profiles from the provider.
            </p>
          )}
        </div>
      </div>

      {isError && !staffData ? (
        <p role="alert">Could not load staff profiles. <button onClick={() => void refetch()} className="underline">Try again</button></p>
      ) : isLoading && visibleUsers.length === 0 ? (
        <div className="py-20 flex justify-center">
          <Spinner label="Loading staff accounts..." />
        </div>
      ) : visibleUsers.length === 0 ? (
        <EmptyState
          icon={<Users className="w-8 h-8 text-[#3A0A0F]" />}
          title="No Staff Accounts Found"
          description="Create your first staff user to grant counter and kitchen terminal access."
          action={
            <Button variant="primary" disabled={!staffData || atLimit} onClick={() => handleOpenModal()}>
              Add First User
            </Button>
          }
        />
      ) : (
        <div className="bg-[#FDF6EC] rounded-2xl border border-[#EAD8C0] overflow-hidden shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF4F2] border-b border-[#EAD8C0] text-[#3A0A0F] uppercase font-bold">
              <tr>
                <th className="py-3.5 px-4">Staff Member</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Account Status</th>
                <th className="py-3.5 px-4">Registered Date</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAD8C0]/60">
              {visibleUsers.map((u) => {
                const isSelf = u.id === currentUser?.id;
                const canEdit = canEditUser(u);
                const canDelete = canDeleteUser(u);

                return (
                  <tr key={u.id} className="hover:bg-[#FAF4F2] transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-[#EAD8C0] text-[#3A0A0F] flex items-center justify-center font-bold text-xs uppercase">
                          {u.name.charAt(0)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-[#3A0A0F]">{u.name}</p>
                            {isSelf && (
                              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300">
                                You
                              </span>
                            )}
                          </div>
                          <p className="text-[#6B4F48] text-[11px]">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${getRoleBadge(
                          u.role
                        )}`}
                      >
                        {u.role.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                          (u.isActive ?? (u as any).is_active ?? true)
                            ? 'bg-[#DDF0E4] text-[#1F5A34] border border-[#BCE1C7]'
                            : 'bg-red-50 text-red-700 border border-red-200'
                        }`}
                      >
                        {(u.isActive ?? (u as any).is_active ?? true) ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[#6B4F48] font-mono">
                      {formatDateTime(u.createdAt || (u as any).created_at)}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleOpenModal(u)}
                            className="p-1.5 rounded-lg text-[#6B4F48] hover:text-[#3A0A0F] hover:bg-[#EAD8C0]/40 transition-colors"
                            title="Edit User"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete ? (
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(u.id)}
                            className="p-1.5 rounded-lg text-[#6B4F48] hover:text-[#5B0F1B] hover:bg-red-50 transition-colors"
                            title="Delete User"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : isSelf ? (
                          <span className="text-[10px] text-gray-400 italic px-1">Cannot delete self</span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit User Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingUser ? 'Edit Staff Account' : 'Create Staff Member'}
        description="Configure login credentials and system access permissions"
      >
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <Input
            label="Full Name *"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. John Doe"
            required
          />

          <Input
            label="Email Address *"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="e.g. cashier1@example.com"
            required
          />

          <Input
            label={editingUser ? 'New Password (Leave blank to keep unchanged)' : 'Password *'}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required={!editingUser}
          />

          <div>
            <Select
              label="Role & Access Permission *"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              options={availableRoleOptions}
              disabled={editingUser?.id === currentUser?.id}
            />
            {editingUser?.id === currentUser?.id && (
              <p className="text-[11px] text-amber-800 mt-1">
                You cannot change your own role. Saving changes to your profile signs you out. Sign in again to continue.
              </p>
            )}
          </div>

          <div className="flex items-center gap-3 pt-2">
            <input
              type="checkbox"
              id="isActiveUser"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              disabled={editingUser?.id === currentUser?.id}
              className="w-4 h-4 text-[#3A0A0F] accent-[#3A0A0F] rounded border-[#EAD8C0] focus:ring-[#3A0A0F]"
            />
            <label htmlFor="isActiveUser" className="text-sm font-medium text-[#3A0A0F] select-none">
              Account Active & Enabled for Sign In
              {editingUser?.id === currentUser?.id && ' (Cannot deactivate your own account)'}
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#EAD8C0]">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsModalOpen(false)}
              disabled={saveMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={saveMutation.isPending}
              className="font-bold"
            >
              {editingUser ? 'Save Changes' : 'Create Account'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteConfirmId}
        onClose={() => setDeleteConfirmId(null)}
        title="Delete User Account?"
        description="Are you sure you want to delete this staff account? They will immediately lose access to the system."
        maxWidth="sm"
      >
        <div className="flex items-center justify-end gap-3 pt-4">
          <Button variant="ghost" onClick={() => setDeleteConfirmId(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => deleteConfirmId && deleteMutation.mutate(deleteConfirmId)}
            isLoading={deleteMutation.isPending}
            className="font-bold"
          >
            Yes, Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
};

export default UsersPage;
