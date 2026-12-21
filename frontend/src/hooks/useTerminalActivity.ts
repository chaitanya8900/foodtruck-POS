import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import apiClient from '@/api/client';
import useAuthStore from '@/store/auth';

const timeout = 30 * 60 * 1000;
const activityKey = 'staff_last_activity';

export function useTerminalActivity() {
  const userId = useAuthStore(state => state.user?.id);
  const pathname = useLocation().pathname;
  const staffPage = /^\/(?:pos|kitchen|admin|super-admin|saas-owner|mobile-orders|table-management)(?:\/|$)/.test(pathname);

  useEffect(() => {
    if (!userId || !staffPage) return;
    const check = () => {
      const last = Number(localStorage.getItem(activityKey));
      if (!last || Date.now() - last >= timeout) {
        useAuthStore.getState().logout();
        return false;
      }
      return true;
    };
    let pending = false;
    const activity = (event: Event) => {
      if (!event.isTrusted || !check() || pending) return;
      const now = Date.now();
      if (now - Number(localStorage.getItem(activityKey)) < 30000) return;
      pending = true;
      void apiClient.post('/auth/activity').then(() => {
        if (useAuthStore.getState().user?.id === userId) localStorage.setItem(activityKey, String(now));
      }).catch(() => {}).finally(() => { pending = false; });
    };
    const syncUser = (event: StorageEvent) => {
      if (event.key === 'user' && event.oldValue !== event.newValue &&
          JSON.parse(event.newValue || 'null')?.id !== userId) window.location.reload();
    };
    check();
    const timer = window.setInterval(check, 10000);
    window.addEventListener('pointerdown', activity);
    window.addEventListener('keydown', activity);
    window.addEventListener('storage', syncUser);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pointerdown', activity);
      window.removeEventListener('keydown', activity);
      window.removeEventListener('storage', syncUser);
    };
  }, [userId, staffPage]);
}
