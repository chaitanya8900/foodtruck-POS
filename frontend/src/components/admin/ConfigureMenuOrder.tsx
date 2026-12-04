import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpDown, CircleAlert } from 'lucide-react';
import toast from 'react-hot-toast';
import menuApi from '@/api/menu';
import type { MenuItem } from '@/types';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { formatCurrency } from '@/lib/utils';
import { resolvePositions } from '@/utils/orderUtils';

type Mode = 'pos' | 'qr';
type Draft = Record<string, Record<string, string>>;
type Group = { scope: string; orders: { id: string; position: number }[] };

function positionOf(item: MenuItem, mode: Mode, scope: string) {
  if (mode === 'pos') return item.posDisplayOrder ?? 0;
  return (scope === 'featured' ? item.starredOrder : item.displayOrder) ?? 0;
}

function inTab(item: MenuItem, tab: string) {
  if (tab === 'all') return true;
  return tab === 'featured' ? item.isStarred : item.categoryId === tab;
}

export default function ConfigureMenuOrder({ mode, initialCategoryId, label }: {
  mode: Mode; initialCategoryId?: string; label?: string;
}) {
  const client = useQueryClient();
  const items = useQuery({ queryKey: ['menuItems'], queryFn: () => menuApi.getItems(), staleTime: 60000 });
  const categories = useQuery({ queryKey: ['categories'], queryFn: menuApi.getCategories, staleTime: 60000 });
  const [snapshot, setSnapshot] = useState<MenuItem[] | null>(null);
  const [tab, setTab] = useState('');
  const [draft, setDraft] = useState<Draft>({});
  const [problem, setProblem] = useState('');
  const conflictDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = conflictDialog.current;
    if (!problem || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [problem]);
  const pos = mode === 'pos';
  const tabs = [pos ? { id: 'all', name: 'All Categories' } : { id: 'featured', name: '★ Featured Items' }, ...(categories.data ?? [])];
  const scope = pos ? 'all' : tab;
  const visible = (snapshot ?? []).filter(item => inTab(item, tab)).sort((a, b) =>
    (positionOf(a, mode, scope) || Infinity) - (positionOf(b, mode, scope) || Infinity) || a.name.localeCompare(b.name)
  );

  function edit(changes: Record<string, string>) {
    setDraft(previous => ({ ...previous, [scope]: { ...previous[scope], ...changes } }));
  }

  const save = useMutation({
    mutationFn: async (groups: Group[]) => {
      if (pos) {
        await menuApi.updatePosOrder(groups[0].orders.map(({ id, position }) => ({ id, posDisplayOrder: position })));
      } else {
        await menuApi.updateQrGroups(groups);
      }
    },
    onSuccess: (_, groups) => {
      const updates = new Map<string, Partial<MenuItem>>();
      for (const group of groups) {
        for (const { id, position } of group.orders) {
          const fields = pos ? { posDisplayOrder: position, pos_display_order: position }
            : group.scope === 'featured' ? { starredOrder: position, starred_order: position }
            : { displayOrder: position, display_order: position };
          updates.set(id, { ...updates.get(id), ...fields });
        }
      }
      client.setQueryData<MenuItem[]>(['menuItems'], rows => rows?.map(item =>
        updates.has(item.id) ? { ...item, ...updates.get(item.id) } : item
      ));
      if (!pos) void client.invalidateQueries({ queryKey: ['publicMenu'] });
      toast.success(pos ? 'POS order saved' : 'QR menu order saved');
      setSnapshot(null);
    },
    onError: (error: any) => toast.error(error.response?.data?.message || 'Could not save the positions. Please try again.')
  });

  function saveDraft() {
    const groups: Group[] = [];
    for (const [group, edits] of Object.entries(draft)) {
      const members = (snapshot ?? []).filter(item => inTab(item, group));
      if (!members.length) continue;
      try {
        const positions = resolvePositions(members.map(item => ({
          id: item.id, name: item.name, position: positionOf(item, mode, group)
        })), edits);
        groups.push({ scope: group, orders: members.map(({ id }) => ({ id, position: positions[id] })) });
      } catch (error) {
        if (!pos) setTab(group);
        setProblem((error as Error).message);
        return;
      }
    }
    if (groups.length) save.mutate(groups);
    else setSnapshot(null);
  }

  const close = () => {
    if (!problem && !save.isPending) setSnapshot(null);
  };

  return <>
    <Button type="button" variant="outline" size={label ? 'sm' : 'md'} leftIcon={<ArrowUpDown size={16} />}
      disabled={!items.data || !categories.data}
      onClick={() => {
        setTab(initialCategoryId || tabs[0].id);
        setDraft({});
        setProblem('');
        setSnapshot(items.data ?? []);
      }}>
      {label ?? (pos ? 'Configure POS Order' : 'Configure QR Order')}
    </Button>
    <Modal isOpen={snapshot !== null} onClose={close} fixedHeight maxWidth="2xl"
      closeOnOutsideClick={!save.isPending && !problem} showCloseButton={!save.isPending}
      title={pos ? 'Configure POS Item Order' : 'Configure QR Menu Order'}
      description={pos ? 'Positions apply across all POS categories.' : 'Each category and the featured list have their own order.'}
      footer={<>
        <Button variant="ghost" onClick={close} disabled={save.isPending}>Cancel</Button>
        <Button onClick={saveDraft} isLoading={save.isPending}>{pos ? 'Save POS Order' : 'Save QR Order'}</Button>
      </>}>
        <fieldset disabled={save.isPending} className="flex h-full min-w-0 flex-col gap-4">
          <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-[#EAD8C0] pb-2">
            {tabs.map(category => <button key={category.id} type="button" aria-pressed={category.id === tab}
              onClick={() => setTab(category.id)}
              className={'whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ' + (category.id === tab ? 'bg-[#3A0A0F] text-white' : 'bg-stone-100')}>
              {category.name}
            </button>)}
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#EAD8C0] bg-[#FAF4F2] p-3 text-xs">
            <p>Enter the final positions you want, then save. Other ranked items shift to fill the spaces. Leave a position blank for the default order.</p>
            <button type="button" className="shrink-0 font-bold text-[#5B0F1B] hover:underline"
              onClick={() => edit(Object.fromEntries(visible.map(item => [item.id, ''])))}>
              {pos ? 'Clear Filtered' : 'Clear Category Positions'}
            </button>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
            {!visible.length && <p className="p-4 text-sm text-stone-500">
              {tab === 'featured' ? 'Star a menu item to include it here.' : 'No items in this category.'}
            </p>}
            {visible.map(item => <div key={item.id} className="flex items-center gap-3 rounded-xl border-b border-neutral-100 p-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">{item.name}</div>
                <div className="text-xs text-[#6B4F48]">{formatCurrency(item.price)}{pos && item.category?.name && ' · ' + item.category.name}</div>
              </div>
              <button type="button" className="rounded-lg border border-[#EAD8C0] px-2 py-1 text-xs font-bold"
                onClick={() => edit({ [item.id]: '1' })}>Make #1</button>
              <input type="number" min={1} step={1} inputMode="numeric" aria-label={item.name + ' position'} placeholder={pos ? 'Pos #' : '#QR Pos'}
                className="w-20 [&::-webkit-inner-spin-button]:opacity-100 rounded-lg border border-[#EAD8C0] bg-white p-1.5 text-center font-mono text-sm"
                value={draft[scope]?.[item.id] ?? (positionOf(item, mode, scope) || '')}
                onChange={event => edit({ [item.id]: event.target.value })} />
            </div>)}
          </div>
        </fieldset>
    </Modal>
    <dialog ref={conflictDialog} aria-label="Check item positions"
      onCancel={event => { event.preventDefault(); setProblem(''); }}
      className="fixed inset-0 m-auto w-[min(24rem,calc(100%-2rem))] rounded-2xl border border-[#EAD8C0] bg-[#FDF6EC] p-5 text-[#3A0A0F] shadow-2xl backdrop:bg-black/25">
      <div className="flex items-center gap-3">
        <CircleAlert size={20} aria-hidden="true" className="shrink-0 text-[#924B20]" />
        <h2 className="text-lg font-bold">Check item positions</h2>
      </div>
      <p role="alert" className="mt-3 text-sm leading-relaxed text-[#6B4F48]">{problem}</p>
      <div className="mt-5 flex justify-end">
        <Button autoFocus onClick={() => setProblem('')}>Go back</Button>
      </div>
    </dialog>
  </>;
}
