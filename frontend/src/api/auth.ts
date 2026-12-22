import { isAxiosError } from 'axios';
import apiClient from './client';
import { LoginRequest, LoginResponse, User, UserRole } from '@/types';

export function loginErrorMessage(error: unknown): string {
  const unavailable = 'Sign-in is temporarily unavailable. Please try again in a moment.';
  if (!isAxiosError(error)) return unavailable;
  if (!error.response) return 'Could not reach the server. Check your connection and try again.';

  const { status, data } = error.response;
  // Gateways can return HTML or a nested error object instead of an API message.
  if (status >= 500) return unavailable;
  for (const message of [data?.message, data?.error]) {
    if (typeof message === 'string' && message.trim()) return message;
  }
  return status === 401 ? 'Invalid email or password' : unavailable;
}

function loadSupabase() {
  return import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
    ? import('@/lib/supabaseClient').then(module => module.supabase)
    : Promise.resolve(null);
}

export const authApi = {
  login: async (credentials: LoginRequest): Promise<LoginResponse> => {
    // apiClient unwraps the success envelope. Never persist an invalid session.
    const { data } = await apiClient.post<LoginResponse>('/auth/login', { ...credentials, sessionTransport: 'cookie' });
    if (!data?.user?.id || !Object.values(UserRole).includes(data.user.role)) {
      throw new Error('Invalid sign-in response');
    }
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
