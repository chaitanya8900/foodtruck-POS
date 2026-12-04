import { Navigate, useOutletContext } from 'react-router-dom';
import type { TableBoardSummaryQuery } from '@/hooks/useTableBoardSummary';
import PostpaidTableBoard from '@/pages/mobile-orders/PostpaidTableBoard';

export default function TableManagementPage() {
  const { postpaid, tableBranch, tableSummary } = useOutletContext<{postpaid: boolean; tableBranch: string; tableSummary: TableBoardSummaryQuery}>();
  if (!postpaid) return <Navigate to="/pos" replace />;
  return <PostpaidTableBoard key={tableBranch} branch={tableBranch} board={tableSummary} management />;
}
