import { create } from 'zustand';

interface SuperAdminState {
  activeBranchId: string; // 'all' or branch UUID
  activeBranchName: string;
  setActiveBranch: (id: string, name?: string) => void;
}

export const useSuperAdminStore = create<SuperAdminState>((set) => {
  const initialId = localStorage.getItem('super_admin_active_branch_id') || 'all';
  const initialName = localStorage.getItem('super_admin_active_branch_name') || 'All Branches (Consolidated)';

  return {
    activeBranchId: initialId,
    activeBranchName: initialName,
    setActiveBranch: (id: string, name?: string) => {
      const resolvedName = name || (id === 'all' ? 'All Branches (Consolidated)' : 'Selected Branch');
      localStorage.setItem('super_admin_active_branch_id', id);
      localStorage.setItem('super_admin_active_branch_name', resolvedName);
      set({ activeBranchId: id, activeBranchName: resolvedName });
    },
  };
});

export default useSuperAdminStore;
