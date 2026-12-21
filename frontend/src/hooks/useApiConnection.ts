import { useQuery } from '@tanstack/react-query';
import useSocketStore, { httpPolling } from '@/store/socket';

// Keep transport state separate. Kitchen uses the real socket state to set its refresh rate.
export function useApiConnection() {
  const connected = useSocketStore(state => state.isConnected);
  const health = useQuery({
    queryKey: ['api-health'],
    enabled: httpPolling,
    retry: false,
    refetchInterval: 30000,
    queryFn: async () => {
      const response = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      return response.ok && (await response.json()).status === 'healthy';
    },
  });
  return httpPolling ? health.isSuccess && !health.isPaused && health.data === true : connected;
}
