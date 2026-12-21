import { httpPolling } from '@/store/socket';
import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/api/client';
import { useSocketEvent } from './useSocket';

import type { TableSummary } from '@/types';

export function applyTableSummary(client: QueryClient, branch: string, summary: TableSummary) {
  client.setQueryData<TableSummary[]>(['postpaid-table-summary', branch], current =>
    current?.map(table => table.key === summary.key ? {...table,...summary} : table)
  );
}

export function useTableBoardSummary(branch: string, enabled: boolean) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['postpaid-table-summary', branch],
    queryFn: async ({signal}) => (await api.get<TableSummary[]>('/mobile-orders/table-board/summary', {signal})).data,
    enabled: enabled && Boolean(branch),
    refetchInterval: httpPolling ? 5000 : 10000,
    refetchOnMount: 'always',
  });
  const refresh = () => { if (enabled && branch) void query.refetch(); };
  useSocketEvent<TableSummary | undefined>('postpaid-table-changed', summary => {
    if (!enabled || !branch) return;
    if (summary) applyTableSummary(client, branch, summary);
    refresh();
  });
  useSocketEvent('order_updated', refresh);
  useSocketEvent('connect', refresh);
  return query;
}

export type TableBoardSummaryQuery = ReturnType<typeof useTableBoardSummary>;
