import apiClient from './client';
import { LoginRequest, LoginResponse, User } from '@/types';
function loadSupabase() {
  return import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
    ? import('@/lib/supabaseClient').then(module => module.supabase)
    : Promise.resolve(null);
}

export const authApi = {
  login: async (credentials: LoginRequest): Promise<LoginResponse> => {
    const response = await apiClient.post<any>('/auth/login', { ...credentials, sessionTransport: 'bearer' });
    const data = response.data?.data || response.data;

    // All application APIs use the session issued by /auth/login.
    return data;
  },

  logout: async (): Promise<void> => {
    try {
      await apiClient.post('/auth/logout');
      const supabase = await loadSupabase();
      if (supabase) {
        await supabase.auth.signOut({ scope: 'local' });
      }
    } catch {
      // Local sign-out also works while the server is offline.
    }
  },

  getProfile: async (): Promise<User> => {
    const response = await apiClient.get<User>('/auth/me');
    return response.data;
  },
};

export default authApi;
