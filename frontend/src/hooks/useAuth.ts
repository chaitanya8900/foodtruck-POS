import { isAxiosError } from 'axios';
import { useQuery } from '@tanstack/react-query';
import useAuthStore from '@/store/auth';
import authApi from '@/api/auth';
import { UserRole } from '@/types';

export function useAuth() {
  const { user, business, isAuthenticated, login, logout, setUser, setBusiness } = useAuthStore();

  const userId = user?.id;
  const { isLoading, isError } = useQuery({
    queryKey: ['authProfile', userId],
    queryFn: async () => {
      if (!userId) return null;
      try {
        const fetchedUser = await authApi.getProfile();
        if (useAuthStore.getState().user?.id === userId) setUser(fetchedUser);
        return fetchedUser;
      } catch (err) {
        const status = isAxiosError(err) ? err.response?.status : undefined;
        if ((status === 401 || status === 403) && useAuthStore.getState().user?.id === userId) logout();
        throw err;
      }
    },
    enabled: !!userId,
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
