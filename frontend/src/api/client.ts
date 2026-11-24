import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

export const apiClient = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

// Request interceptor to attach bearer token and super admin active branch header
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = localStorage.getItem('token');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const userJson = localStorage.getItem('user');
    if (userJson) {
      try {
        const u = JSON.parse(userJson);
        if (u.role === 'SUPER_ADMIN') {
          const activeBranchId = localStorage.getItem('super_admin_active_branch_id');
          if (activeBranchId && config.headers && !config.headers['x-branch-id']) {
            config.headers['x-branch-id'] = activeBranchId;
          }
        }
      } catch {
        // Ignore parse error
      }
    }
    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  }
);

// Response interceptor to unwrap { success: true, data: ... } and handle errors
apiClient.interceptors.response.use(
  (response) => {
    if (response.data && response.data.success === true && response.data.data !== undefined) {
      return {
        ...response,
        data: response.data.data,
      };
    }
    return response;
  },
  (error: AxiosError) => {
    if (error.response?.status === 401) {
      const isPublicOrderRoute =
        window.location.pathname.startsWith('/order') ||
        window.location.pathname.startsWith('/checkout') ||
        window.location.pathname === '/login';

      if (!isPublicOrderRoute) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('business');
        localStorage.removeItem('super_admin_active_branch_id');
        localStorage.removeItem('super_admin_active_branch_name');
        if (window.location.pathname !== '/login') {
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

export default apiClient;
