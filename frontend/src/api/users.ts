import apiClient from './client';
import { User, UserRole } from '@/types';

export interface CreateUserData {
  name: string;
  email: string;
  password?: string;
  role: UserRole;
  isActive?: boolean;
}

export const usersApi = {
  getStaffLimit: async (): Promise<{ maxStaff: number | null }> =>
    (await apiClient.get('/users/staff-limit')).data,

  getUsers: async (): Promise<User[]> => {
    const response = await apiClient.get<User[]>('/users');
    return response.data;
  },

  getUserById: async (id: string): Promise<User> => {
    const response = await apiClient.get<User>(`/users/${id}`);
    return response.data;
  },

  createUser: async (data: CreateUserData): Promise<User> => {
    const response = await apiClient.post<User>('/users', data);
    return response.data;
  },

  updateUser: async (id: string, data: Partial<CreateUserData>): Promise<User> => {
    const response = await apiClient.put<User>(`/users/${id}`, data);
    return response.data;
  },

  deleteUser: async (id: string): Promise<void> => {
    await apiClient.delete(`/users/${id}`);
  },
};

export default usersApi;
