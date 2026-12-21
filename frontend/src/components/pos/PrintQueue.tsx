import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import printJobsApi from '@/api/print-jobs';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';

export default function PrintQueue({ branch, readOnly = false }: { branch: string; readOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const jobs = useQuery({
    queryKey: ['print-history', branch],
    queryFn: printJobsApi.history,
    enabled: open,
    refetchInterval: open ? 3000 : false,
  });
  const agent = useQuery({
    queryKey: ['printerStatus', branch],
    queryFn: printJobsApi.getPrinterStatus,
    enabled: open && branch !== 'all',
    refetchInterval: open && branch !== 'all' ? 10000 : false,
  });
  const retry = useMutation({
    mutationFn: ({ id, checked }: { id: string; checked: boolean }) => printJobsApi.retryJob(id, checked),
    onSuccess: () => jobs.refetch(),
    onError: () => toast.error('Job could not be retried. Refresh its status.'),
  });
  const confirm = useMutation({
    mutationFn: printJobsApi.confirmPaper,
    onSuccess: () => jobs.refetch(),
    onError: () => toast.error('Could not confirm this job. Refresh its status.'),
  });
  const copy = useMutation({
    mutationFn: ({
      orderId,
      type,
    }: {
      orderId: string;
      type: Parameters<typeof printJobsApi.reprintOrder>[1];
    }) => printJobsApi.reprintOrder(orderId, type),
    onSuccess: () => jobs.refetch(),
    onError: () => toast.error('Could not queue a copy.'),
  });
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        Print queue
      </Button>
      <Modal
        title={branch === 'all' ? 'Business print queues' : 'Branch print queue'}
        isOpen={open}
        onClose={() => setOpen(false)}
      >
        {branch !== 'all' && agent.data && (
          <p>
            {agent.data.connected
              ? 'Agent online · Printer connection and paper output are unverified'
              : 'Agent offline · pending jobs will wait for reconnection'}
          </p>
        )}
        {jobs.isLoading && <p>Loading print jobs…</p>}
        {jobs.isError && <p>Could not load the print queue.</p>}
        {jobs.data?.length === 0 && <p>No print jobs yet.</p>}
        {jobs.data?.map((job) => (
          <div className="border-b py-3 text-sm" key={job.id}>
            <strong>
              {branch === 'all' && job.order.business.name + ' · '}
              {job.order.order_number} · {job.document_type === 'KOT' ? 'Kitchen ticket' : 'Customer token'}
            </strong>
            <p>
              {job.status === 'SUBMITTED' ? 'Sent to printer · paper output unconfirmed' : job.status}
              {job.is_reprint ? ' · Reprint' : ''}
            </p>
            {job.failure_reason && <p>{job.failure_reason}</p>}
            {job.status === 'FAILED' && job.failure_reason === 'Printer connection timed out.' && (
              <p className="mt-1 text-xs text-red-700">
                Check printer power, network, IP address and port. Test the physical printer before retrying.
              </p>
            )}
            {!readOnly && ['PRINTED', 'SIMULATED', 'SUBMITTED'].includes(job.status) && (
              <Button
                disabled={copy.isPending}
                size="sm"
                variant="outline"
                onClick={() => {
                  if (window.confirm('Queue a marked reprint for this order?'))
                    copy.mutate({ orderId: job.order.id, type: job.document_type });
                }}
              >
                Reprint {job.document_type === 'KOT' ? 'full KOT' : 'token'}
              </Button>
            )}
            {!readOnly && job.status === 'UNKNOWN' && (
              <Button
                disabled={confirm.isPending}
                size="sm"
                variant="outline"
                onClick={() => {
                  if (window.confirm('Have you seen the complete document on paper?')) confirm.mutate(job.id);
                }}
              >
                Confirm paper received
              </Button>
            )}
            {!readOnly && ['FAILED', 'UNKNOWN'].includes(job.status) && (
              <Button
                disabled={retry.isPending}
                size="sm"
                variant="outline"
                onClick={() => {
                  const checked = job.status === 'UNKNOWN';
                  if (
                    !checked ||
                    window.confirm(
                      'The previous job may have printed. Have you checked the paper and confirmed another copy is needed?',
                    )
                  )
                    retry.mutate({ id: job.id, checked });
                }}
              >
                Retry
              </Button>
            )}
          </div>
        ))}
      </Modal>
    </>
  );
}
