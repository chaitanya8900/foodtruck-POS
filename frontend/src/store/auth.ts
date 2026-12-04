import authApi from '@/api/auth';
import { create } from 'zustand';
import { Business, User } from '@/types';
import { queryClient } from '@/lib/queryClient';
import { useSocketStore } from '@/store/socket';
import { useSuperAdminStore } from '@/store/superAdmin';

interface AuthState {
  user: User | null;
  business: Business | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (user: User, token: string, business?: Business) => void;
  logout: () => void;
  setUser: (user: User) => void;
  setBusiness: (business: Business) => void;
}

// Login, profile refreshes and previously saved sessions can carry the API's snake_case field.
function normalizeSessionUser(user: User & { business_id?: string }): User {
  return { ...user, businessId: user.business_id ?? user.businessId };
}

function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.exp && Date.now() >= payload.exp * 1000) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

let storedToken = localStorage.getItem('token') || null;
let storedUser: User | null = null;
let storedBusiness: Business | null = null;

if (storedToken && !isTokenValid(storedToken)) {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  localStorage.removeItem('business');
  storedToken = null;
}

try {
  const userJson = localStorage.getItem('user');
  if (userJson) {
    const parsed = JSON.parse(userJson);
    if (!storedToken) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      localStorage.removeItem('business');
    } else {
      storedUser = normalizeSessionUser(parsed);
    }
  }
  const businessJson = localStorage.getItem('business');
  if (businessJson && storedUser) {
    storedBusiness = JSON.parse(businessJson);
  }
} catch {
  // Ignore parsing errors
}

export const useAuthStore = create<AuthState>((set) => ({
  user: storedUser,
  business: storedBusiness,
  token: storedToken,
  isAuthenticated: Boolean(storedToken && storedUser && isTokenValid(storedToken)),

  login: (sessionUser: User, token: string, business?: Business) => {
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

    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
    if (business) {
      localStorage.setItem('business', JSON.stringify(business));
    }
    set({
      user,
      token,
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
      token: null,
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
