import TenderPicker, {useTenderSplit} from '@/components/pos/TenderPicker';
import {PaymentMethod} from '@/types';
import { groupTables, useTableCategories } from '@/hooks/useTableCategories';
import AutoPrintKotSwitch from './AutoPrintKotSwitch';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Printer, RefreshCw, Smartphone, Trash2, Utensils } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/api/client';
import PrintQueue from '@/components/pos/PrintQueue';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import type { TableBoardSummaryQuery } from '@/hooks/useTableBoardSummary';
import { useSocketEvent } from '@/hooks/useSocket';
import { formatCurrency, formatTime } from '@/lib/utils';

interface Ticket {
  id: string;
  table_id: string | null;
  customer_name: string | null;
  source: 'QR' | 'POS';
  created_at: string;
  total_amount: string;
  order_type: string;
  special_instructions: string | null;
  print_jobs: { status: string }[];
  items: {
    id: string;
    quantity: number;
    item_name_snapshot: string;
    special_instructions: string | null;
    customization_snapshot: unknown;
  }[];
}
interface Tile {
  key: string;
  tableId: string | null;
  name: string;
  tickets: Ticket[];
}
type Removal =
  | {scope:'table'; tableId:string; ticketIds:string[]}
  | {scope:'ticket'; tableId:string|null; ticketId:string};
type Method = PaymentMethod;
const endpoint = '/mobile-orders/table-board';
const total = (tickets: Ticket[]) =>
  tickets.reduce((sum, t) => sum + Math.round(Number(t.total_amount) * 100), 0) / 100;
const errorMessage = (e: any) =>
  e.response?.data?.message || 'Could not reach the server. Please try again.';

export default function PostpaidTableBoard({ branch, board, management = false }: { management?: boolean; branch: string; board: TableBoardSummaryQuery }) {
  const [selected, setSelected] = useState('');
  const client = useQueryClient();
  const ticketKey = (key: string) => ['postpaid-table-tickets', branch, key];
  const openTable = (key: string) => {
    // A table key is reused by different parties. Never expose the previous visit's bill.
    client.removeQueries({ queryKey: ticketKey(key), exact: true });
    setSelected(key);
  };
  const [review, setReview] = useState<(Tile & {requestId:string}) | null>(null);
  const [method, setMethod] = useState<Method | null>(null);
  const split = useTenderSplit(review ? total(review.tickets) : 0, method);
  const sections = useTableCategories().data ?? [];
  const tiles = board.data ?? [];
  const summary = tiles.find(t => t.key === selected);
  const details = useQuery({
    queryKey: ticketKey(selected),
    gcTime: 0,
    queryFn: async ({signal}) => (await api.get<Ticket[]>(
      `${endpoint}/${summary?.tableId ? 'table' : 'unified'}/${selected}/tickets`, {signal}
    )).data,
    enabled: Boolean(summary),
    refetchOnMount: 'always',
    refetchInterval: 10000
  });
  const refreshDetails = () => { if (summary) void details.refetch(); };
  const refresh = () => { void board.refetch(); refreshDetails(); };
  useSocketEvent('postpaid-table-changed', refreshDetails);
  useSocketEvent('order_updated', refreshDetails);
  useSocketEvent('print-job-update', refreshDetails);
  const category = sections.find(section => section.id === (summary?.section_id ?? ''));
  const tile = summary && {...summary, tickets:details.isSuccess ? details.data : [],
    name: sections.length > 1 && category ? category.name + ' · ' + summary.name : summary.name};
  const kot = useMutation({
    mutationFn: (id: string) => api.post(endpoint + '/' + id + '/kot'),
    onSuccess: () => {
      toast.success('KOT queued for the kitchen');
      refresh();
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      refresh();
    },
  });
  const printBill = useMutation({
    mutationFn: (bill: Tile & {requestId:string}) => api.post(endpoint + '/print-bill', {
      tableId: bill.tableId, ticketIds: bill.tickets.map(ticket => ticket.id), requestId: bill.requestId,
    }),
    onSuccess: () => {
      setReview(null);
      setSelected('');
      setMethod(null);
      toast.success('Bill queued. The table stays open until payment is recorded.');
    },
    onError: (e: any) => {
      toast.error(errorMessage(e));
      if (e.response?.status === 409) setReview(null);
      refresh();
    },
  });
  const checkout = useMutation({
    mutationFn: ({ bill, method, printReceipt }: { bill: Tile; method: Method; printReceipt:boolean }) =>
      api.post<{ orderNumber: string; printQueued:boolean }>(endpoint + '/settle', {
        tableId: bill.tableId,
        ticketIds: bill.tickets.map((t) => t.id),
        split: method === PaymentMethod.MULTI_PAY ? split.lines : undefined,
        receivedPaise: method === PaymentMethod.MULTI_PAY ? undefined : split.receivedPaise,
        paymentMethod: method, printReceipt,
      }),
    onSuccess: ({data}) => {
      setSelected('');
      setReview(null);
      setMethod(null);
      toast.success(data.printQueued ? `Payment recorded. ${data.orderNumber} queued for printing.` : `Payment recorded. ${data.orderNumber} closed.`);
      refresh();
    },
    onError: (e: any) => {
      toast.error(errorMessage(e));
      if (e.response?.status === 409) setReview(null);
      refresh();
    },
  });
  const reviewChanged = review && (!tile || tile.tickets.length !== review.tickets.length ||
    review.tickets.some(ticket => !tile.tickets.some(current =>
      current.id === ticket.id && Number(current.total_amount) === Number(ticket.total_amount))));
  // A bill may cover food already served without a KOT. Never silently skip the kitchen.
  const [servedWithoutKot, setServedWithoutKot] = useState(false);
  const unsent = tile?.tickets.filter(t => t.source === 'QR' && !t.print_jobs.length) ?? [];
  const needsKotReview = unsent.length > 0 && !servedWithoutKot;
  const paymentBusy = checkout.isPending || printBill.isPending;
  const [removal, setRemoval] = useState<Removal|null>(null);
  const remove = useMutation({
    mutationFn:(request:Removal)=>api.post(endpoint+'/remove',request),
    onSuccess:(_,request)=>{
      setRemoval(null);
      if(request.scope==='table') setSelected('');
      toast.success(request.scope==='table'?'Table cleared':'Order deleted');
      refresh();
    },
    onError:(e)=>{
      setRemoval(null);
      toast.error(errorMessage(e));
      refresh();
    }
  });
  const close = () => {
    if (!paymentBusy && !remove.isPending) {
      setRemoval(null);
      setReview(null);
      setSelected('');
      setMethod(null);
    }
  };
  return (
    <section className="flex h-full min-h-0 flex-col text-[#3A0A0F]">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#EAD8C0] bg-[#FDF6EC] px-4 py-3 sm:px-6">
        <h1 className="text-2xl font-bold">{management ? 'Table Management' : 'Mobile Orders'}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {!management && <AutoPrintKotSwitch mode="postpaid" />}
          <PrintQueue branch={branch} />
          <Button variant="outline" size="sm" onClick={refresh} aria-label="Refresh tables">
            <RefreshCw size={16} />
          </Button>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-8 lg:px-10 lg:py-6">
        {board.isLoading && <p>Loading tables…</p>}
        {board.isError && <p role="alert">Couldn’t refresh tables. Use Refresh to try again.</p>}
        {board.isSuccess && !tiles.length && <p>Create a table in Tables &amp; QRs to see it here.</p>}
        {groupTables(tiles,sections).map(group => <section key={group.id} className="mx-auto mb-5 max-w-[85rem]">
          {sections.length > 1 && <h2 className="mb-3 font-bold">{group.name}</h2>}
        <div className="grid grid-cols-2 gap-3 min-[480px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
          {group.rows.map((t) => {
            const awaitingKot = t.awaitingKot;
            return (
              <button
                key={t.key}
                onClick={() => openTable(t.key)}
                className={
                  'aspect-square w-full min-w-0 rounded-2xl border p-3 text-left sm:p-3.5 flex flex-col justify-between shadow-sm focus-visible:ring-2 ' +
                  (!management && awaitingKot ? 'animate-blink-1s !transform-none motion-reduce:!animate-none motion-reduce:ring-2 motion-reduce:ring-red-500 ' : '') +
                  (t.count
                    ? 'bg-[#5B0F1B] border-[#5B0F1B] text-white'
                    : 'bg-[#FFF9F1] border-[#DFC9AF]')
                }
              >
                <div className="flex items-center gap-2">
                  {t.tableId ? <Utensils size={20} /> : <Smartphone size={20} />}
                  {awaitingKot > 0 && <span className="text-xs font-semibold">{awaitingKot} awaiting KOT</span>}
                </div>
                <div>
                  <strong className="block break-words leading-tight">{t.name}</strong>
                  <span className="text-xs">
                    {!t.tableId && 'Unified QR · '}
                    {t.count
                      ? t.count + ' open order' + (t.count === 1 ? '' : 's')
                      : 'Available'}
                  </span>
                </div>
                {t.count > 0 && <strong>{formatCurrency(Number(t.total))}</strong>}
              </button>
            );
          })}
        </div></section>)}
      </div>
      <Modal
        isOpen={Boolean(removal || review || tile)}
        maxWidth={review ? 'xl' : 'lg'}
        onClose={close}
        closeOnOutsideClick={!paymentBusy && !remove.isPending}
        headerAction={!review && !removal && tile && (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" aria-label="Refresh table orders" title="Refresh table orders"
              disabled={details.isFetching} onClick={refresh}>
              <RefreshCw size={15} className={details.isFetching ? 'animate-spin motion-reduce:animate-none' : ''} />
            </Button>
            {tile.tableId && (
          <Button size="sm" variant="outline"
            disabled={!tile.tickets.length || kot.isPending || tile.tickets.some(t=>t.print_jobs.length>0)}
            onClick={()=>setRemoval({scope:'table',tableId:tile.tableId!,ticketIds:tile.tickets.map(t=>t.id)})}>
            Clear table
          </Button>
            )}
          </div>
        )}
        title={removal ? (removal.scope==='table'?'Clear table?':'Delete order?') : review ? 'Collect payment' : tile?.name}
        footer={
          removal ? (
            <>
              <Button variant="outline" disabled={remove.isPending} onClick={()=>setRemoval(null)}>Back</Button>
              <Button variant="danger" isLoading={remove.isPending} onClick={()=>remove.mutate(removal)}>
                {removal.scope==='table'?'Clear table':'Delete order'}
              </Button>
            </>
          ) : review ? (
            <div className="grid w-full grid-cols-[auto_minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,2.1fr)] items-stretch gap-1 sm:flex sm:items-center sm:justify-start sm:gap-2">
              <button type="button" disabled={paymentBusy} onClick={() => setReview(null)}
                className="mr-1 inline-flex items-center gap-1 text-xs font-medium text-[#5B0F1B] hover:underline focus-visible:outline-[#5B0F1B] disabled:opacity-50 sm:mr-3">
                <ArrowLeft size={14} aria-hidden="true" /> Back
              </button>
              <Button className="h-auto min-w-0 !px-1 py-2 text-xs sm:!px-4 sm:text-sm sm:whitespace-nowrap" variant="outline" disabled={paymentBusy || !!reviewChanged} isLoading={printBill.isPending}
                onClick={() => printBill.mutate(review)}>Print Bill</Button>
              <Button className="h-auto min-w-0 !px-1 py-2 text-xs sm:!px-4 sm:text-sm sm:whitespace-nowrap" variant="outline" disabled={!method || paymentBusy || !!reviewChanged || needsKotReview || !split.valid}
                onClick={() => method && checkout.mutate({ bill: review, method, printReceipt: false })}>
                Record payment
              </Button>
              <Button className="h-auto min-w-0 !px-2 py-2 text-xs sm:min-w-max sm:flex-1 sm:!px-5 sm:text-sm sm:whitespace-nowrap" disabled={!method || paymentBusy || !!reviewChanged || needsKotReview || !split.valid}
                onClick={() => method && checkout.mutate({ bill: review, method, printReceipt: true })}>
                Record payment &amp; print bill
              </Button>
            </div>
          ) : tile && tile.tickets.length > 0 ? (
            <div className="flex w-full items-center justify-between gap-2">
              <strong>Total {formatCurrency(total(tile.tickets))}</strong>
              <Button
                leftIcon={<Printer size={16} />}
                onClick={() => {
                  setServedWithoutKot(false);
                  setReview({...tile, requestId: crypto.randomUUID()});
                  split.reset();
                  setMethod(null);
                }}
              >
                Print Bill
              </Button>
            </div>
          ) : undefined
        }
      >
        {removal ? (
          <p>{removal.scope==='table'
            ? `Remove all ${removal.ticketIds.length} open order${removal.ticketIds.length===1?'':'s'} from ${tile?.name ?? 'this table'}?`
            : `Remove this order from ${tile?.name ?? 'this table'}?`}</p>
        ) : review ? (
          <div className="space-y-4">
            <p>
              {review.name} · {review.tickets.length} {review.tickets.length === 1 ? 'order' : 'orders'}
            </p>
            <p className="text-3xl font-bold">{formatCurrency(total(review.tickets))}</p>
            {reviewChanged && <p role="alert" className="text-sm font-semibold text-red-700">
              This bill could not be verified. Go back and check the current table orders.
            </p>}
            {!reviewChanged && unsent.length > 0 && (
              <div role="alert" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                <strong>{unsent.length} QR {unsent.length === 1 ? 'order has' : 'orders have'} no kitchen ticket</strong>
                <ul className="list-disc pl-5">
                  {unsent.map(t => <li key={t.id}>{t.items.map(i => i.quantity + ' × ' + i.item_name_snapshot).join(', ')}</li>)}
                </ul>
                <p>Recording payment closes these orders without sending them to the kitchen. Go back and select Print KOT for each order that still needs preparation.</p>
                <label className="flex items-start gap-2 font-semibold">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#5B0F1B]" checked={servedWithoutKot}
                    disabled={paymentBusy} onChange={e => setServedWithoutKot(e.target.checked)} />
                  These items have already been served.
                </label>
              </div>
            )}
            <p>How did the customer pay?</p>
            <TenderPicker method={method} onChange={setMethod} split={split} disabled={paymentBusy} />
          </div>
        ) : (
          <div className="space-y-3">
            {details.isPending && <p>Loading orders…</p>}
            {details.isError && <button onClick={refreshDetails}>Couldn’t load orders. Retry</button>}
            {details.isSuccess && !tile?.tickets.length && <p>No open orders for this table.</p>}
            {tile?.tickets.some(t => t.print_jobs.length > 0) && (
              <p className="rounded-lg bg-[#FAF4F2] p-3 text-sm text-[#6B4F48]">
                Orders lock when their KOT is queued, even while printing is pending. Only unsent orders can be deleted.
                For corrections, contact the kitchen and your manager before collecting payment.
              </p>
            )}
            {tile?.tickets.map((t) => (
              <article key={t.id} className="rounded-xl border border-[#EAD8C0] p-4">
                <div className="flex justify-between gap-2">
                  <strong>{t.source === 'POS' ? 'Counter POS' : t.customer_name || 'QR order'}</strong>
                  <strong>{formatCurrency(Number(t.total_amount))}</strong>
                </div>
                <p className="text-xs text-[#745751]">
                  {formatTime(t.created_at)} · {t.order_type === 'TAKEAWAY' ? 'Takeaway' : 'Dine-in'}
                </p>
                <ul className="my-3">
                  {t.items.map((i) => (
                    <li key={i.id}>
                      {i.quantity} × {i.item_name_snapshot}
                      {Array.isArray(i.customization_snapshot) && (
                        <small className="block">
                          {i.customization_snapshot
                            .map((m) => m?.option_name || m?.name)
                            .filter(Boolean)
                            .join(', ')}
                        </small>
                      )}
                      {i.special_instructions && (
                        <small className="block">{i.special_instructions}</small>
                      )}
                    </li>
                  ))}
                </ul>
                {t.special_instructions && <p className="mb-2 text-sm">{t.special_instructions}</p>}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!t.print_jobs.length || kot.isPending}
                  onClick={() => kot.mutate(t.id)}
                  leftIcon={<Printer size={14} />}
                >
                  {t.print_jobs.length ? 'KOT · ' + t.print_jobs[0].status.toLowerCase() : 'Print KOT'}
                </Button>
                <Button size="sm" variant="outline" className="ml-2 text-red-700" leftIcon={<Trash2 size={14}/>}
                  disabled={!!t.print_jobs.length || kot.isPending}
                  onClick={()=>setRemoval({scope:'ticket',tableId:t.table_id,ticketId:t.id})}>
                  Delete order
                </Button>
              </article>
            ))}
          </div>
        )}
      </Modal>
    </section>
  );
}
