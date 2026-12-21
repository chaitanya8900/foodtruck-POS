import { useEffect, useRef } from 'react';
import { httpPolling } from '@/store/socket';
import type { Order } from '@/types';

// The initial snapshot (including after a branch switch) is silent. Detect newly
// qualifying orders by ID so a pending order becoming paid can also trigger an alert.
export function usePolledOrders(
  branch: string,
  orders: Order[] | undefined,
  qualifies: (order: Order) => boolean,
  announce: (order: Order) => void,
) {
  const last = useRef<{ branch: string; ids: Set<string> } | null>(null);
  useEffect(() => {
    if (!httpPolling || !orders) {
      last.current = null;
      return;
    }
    const matching = orders.filter(qualifies);
    const previous = last.current;
    last.current = { branch, ids: new Set(matching.map(order => order.id)) };
    if (previous?.branch !== branch) return;
    for (const order of matching) {
      if (!previous.ids.has(order.id)) announce(order);
    }
  }, [branch, orders, qualifies, announce]);
}
