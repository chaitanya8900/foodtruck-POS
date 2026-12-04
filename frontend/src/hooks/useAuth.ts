import { isAxiosError } from 'axios';
import { useQuery } from '@tanstack/react-query';
import useAuthStore from '@/store/auth';
import authApi from '@/api/auth';
import { UserRole } from '@/types';

export function useAuth() {
  const { user, business, token, isAuthenticated, login, logout, setUser, setBusiness } = useAuthStore();

  const { isLoading, isError } = useQuery({
    queryKey: ['authProfile', token],
    queryFn: async () => {
      if (!token) return null;
      try {
        const fetchedUser = await authApi.getProfile();
        if (useAuthStore.getState().token === token) setUser(fetchedUser);
        return fetchedUser;
      } catch (err) {
        const status = isAxiosError(err) ? err.response?.status : undefined;
        if ((status === 401 || status === 403) && useAuthStore.getState().token === token) logout();
        throw err;
      }
    },
    enabled: !!token,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const currentUser = user;

  const isAdmin = currentUser?.role === UserRole.ADMIN;
  const isSupervisor = currentUser?.role === UserRole.SUPERVISOR;
  const isCashier = currentUser?.role === UserRole.CASHIER || isSupervisor || isAdmin;
  const isKitchenStaff = currentUser?.role === UserRole.KITCHEN_STAFF || isSupervisor || isAdmin;

  return {
    user: currentUser,
    business,
    token,
    isAuthenticated,
    isLoading,
    isError,
    isAdmin,
    isCashier,
    isKitchenStaff,
    login,
    logout,
    setUser,
    setBusiness,
  };
}

export default useAuth;
