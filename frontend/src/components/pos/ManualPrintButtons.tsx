import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import printJobsApi from '@/api/print-jobs';
import Button from '@/components/ui/Button';
import { DocumentType, Order } from '@/types';

export default function ManualPrintButtons({ order }: { order: Order }) {
  const [requested, setRequested] = useState<DocumentType[]>([]);
  const print = useMutation({
    mutationFn: (type: DocumentType) => printJobsApi.queueOriginal(order.id, type),
    onSuccess: (_, type) => {
      setRequested(current => [...current, type]);
      toast.success('Print request saved');
    },
    onError: () => toast.error('Could not queue the document')
  });
  const documents = order.manualPrintDocuments?.filter(type => !requested.includes(type));
  if (!documents?.length) return null;
  return <div className="flex justify-center gap-2">
    {documents.map(type =>
      <Button key={type} type="button" size="sm" variant="outline" disabled={print.isPending}
        onClick={() => print.mutate(type)}>
        {type === DocumentType.KOT ? 'Print KOT' : order.billing_mode === 'POSTPAID' ? 'Print Bill' : 'Print Token'}
      </Button>
    )}
  </div>;
}
