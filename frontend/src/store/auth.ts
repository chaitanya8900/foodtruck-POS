import authApi from '@/api/auth';
import { create } from 'zustand';
import { Business, User } from '@/types';
import { queryClient } from '@/lib/queryClient';
import { useSocketStore } from '@/store/socket';
import { useSuperAdminStore } from '@/store/superAdmin';

interface AuthState {
  user: User | null;
  business: Business | null;
  isAuthenticated: boolean;
  login: (user: User, business?: Business) => void;
  logout: () => void;
  setUser: (user: User) => void;
  setBusiness: (business: Business) => void;
}

// Login, profile refreshes and previously saved sessions can carry the API's snake_case field.
function normalizeSessionUser(user: User & { business_id?: string }): User {
  return { ...user, businessId: user.business_id ?? user.businessId };
}

// Only display metadata is persisted. Express owns the HttpOnly session cookie.
const legacySession = localStorage.getItem('token') !== null;
localStorage.removeItem('token');
if (legacySession) {
  localStorage.removeItem('user');
  localStorage.removeItem('business');
}
let storedUser: User | null = null;
let storedBusiness: Business | null = null;
try {
  const cached = JSON.parse(localStorage.getItem('user') || 'null');
  if (cached) storedUser = normalizeSessionUser(cached);
  storedBusiness = JSON.parse(localStorage.getItem('business') || 'null');
} catch { /* A fresh sign-in restores the display metadata. */ }

export const useAuthStore = create<AuthState>((set) => ({
  user: storedUser,
  business: storedBusiness,
  isAuthenticated: Boolean(storedUser),

  login: (sessionUser: User, business?: Business) => {
    const user = normalizeSessionUser(sessionUser);
    // Clear query cache to ensure no stale data from any previous user/branch session
    queryClient.clear();
    // Disconnect any existing socket to force re-connection under the new user token
    useSocketStore.getState().disconnect();

    // Reset super admin active branch if not a SUPER_ADMIN
    if (user.role !== 'SUPER_ADMIN') {
      localStorage.removeItem('super_admin_active_branch_id');
      localStorage.removeItem('super_admin_active_branch_name');
      useSuperAdminStore.getState().setActiveBranch('all', 'All Branches (Consolidated)');
    }

    localStorage.setItem('staff_last_activity', String(Date.now()));
    localStorage.setItem('user', JSON.stringify(user));
    if (business) {
      localStorage.setItem('business', JSON.stringify(business));
    }
    set({
      user,
      business: business || null,
      isAuthenticated: true,
    });
  },

  logout: () => {
    void authApi.logout();
    // Invalidate and clear all queries in cache immediately
    queryClient.clear();
    // Disconnect active socket session
    useSocketStore.getState().disconnect();

    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('business');
    localStorage.removeItem('super_admin_active_branch_id');
    localStorage.removeItem('super_admin_active_branch_name');
    useSuperAdminStore.getState().setActiveBranch('all', 'All Branches (Consolidated)');

    set({
      user: null,
      business: null,
      isAuthenticated: false,
    });
  },

  setUser: (sessionUser: User) => {
    const user = normalizeSessionUser(sessionUser);
    localStorage.setItem('user', JSON.stringify(user));
    set({ user });
  },

  setBusiness: (business: Business) => {
    localStorage.setItem('business', JSON.stringify(business));
    set({ business });
  },
}));

export default useAuthStore;
