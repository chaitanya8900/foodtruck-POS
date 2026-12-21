import { httpPolling } from '@/store/socket';
import type { MenuItem } from '@/types';

// Refetch at the first scheduled restock, even if the page stays open overnight.
export function stockRefreshInterval(items: MenuItem[] = []) {
  let earliest = httpPolling ? Date.now() + 30000 : Infinity;
  for (const item of items) {
    if (item.unavailable_until) earliest = Math.min(earliest, Date.parse(item.unavailable_until));
  }
  return Number.isFinite(earliest) ? Math.max(1000, earliest - Date.now() + 100) : false;
}
