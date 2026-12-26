import { groupTables, useTableCategories } from '@/hooks/useTableCategories';
import { useSocketEvent } from '@/hooks/useSocket';
import QrModeControl from '@/components/admin/QrModeControl';
import ConfigureMenuOrder from '@/components/admin/ConfigureMenuOrder';
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { Plus, Download, Layers, Edit2, Trash2, QrCode, ExternalLink, Copy } from 'lucide-react';
import toast from 'react-hot-toast';

import useSuperAdminStore from '@/store/superAdmin';
import useAuthStore from '@/store/auth';
import tablesApi from '@/api/tables';
import menuApi from '@/api/menu';
import { apiClient } from '@/api/client';
import { Table } from '@/types';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import EmptyState from '@/components/ui/EmptyState';
import Spinner from '@/components/ui/Spinner';

export const TablesPage: React.FC = () => {
  const queryClient = useQueryClient();
  useSocketEvent('ordering_status_changed', () => {
    queryClient.invalidateQueries({ queryKey: ['tables', 'qr-directory'] });
  });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<Table | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Form State
  const [tableNumber, setTableNumber] = useState('');
  const [tableName, setTableName] = useState('');
  const [isActive, setIsActive] = useState(true);

  // Fetch tables
  const userId = useAuthStore(state => state.user?.id);
  const activeBranchId = useSuperAdminStore(state => state.activeBranchId);
  const directoryKey = ['tables', 'qr-directory', userId, activeBranchId];
  const { data: directory, isLoading, isError, refetch } = useQuery({
    queryKey: directoryKey,
    queryFn: tablesApi.getQrDirectory,
    refetchOnWindowFocus: 'always',
    refetchOnMount: 'always',
    refetchInterval: 15000,
    staleTime: 60 * 1000,
  });

  const qrModeMutation = useMutation({
    mutationFn: tablesApi.updateQrMode,
    onSuccess: (_, qrMode) => {
      queryClient.setQueryData<typeof directory>(directoryKey, current => current && { ...current, qrMode });
      void refetch();
      queryClient.invalidateQueries({ queryKey: ['superAdmin'] });
      toast.success('QR menu availability updated');
    },
    onError: () => toast.error('Could not update QR menu availability')
  });
  const paymentMutation = useMutation({
    mutationFn: tablesApi.updateQrPayment,
    onSuccess: (_, { field, enabled }) => {
      queryClient.setQueryData<typeof directory>(directoryKey, current => current && {
        ...current, paymentMethods: { ...current.paymentMethods, [field]: enabled }
      });
      void refetch();
      toast.success('QR payment methods updated');
    },
    onError: () => {
      toast.error('Could not save QR payment methods');
      void refetch();
    }
  });
  const contactMutation = useMutation({
    mutationFn: tablesApi.updateOnlineContact,
    onSuccess: (_, { field, enabled }) => {
      queryClient.setQueryData<typeof directory>(directoryKey, current => current && {
        ...current, onlineContact: { ...current.onlineContact, [field]: enabled }
      });
      void refetch();
    },
    onError: () => toast.error('Could not save customer detail settings')
  });
  const serviceMutation = useMutation({
    mutationFn: tablesApi.updateQrService,
    onSuccess: (_, { service, enabled }) => {
      queryClient.setQueryData<typeof directory>(directoryKey, current => current && {
        ...current,
        services: { ...current.services, [service]: { ...current.services[service], enabled: enabled && current.services[service].branchEnabled } }
      });
      void refetch();
      toast.success('QR service updated');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Could not update QR service');
      void refetch();
    }
  });
  const tables = directory?.tables ?? [];
  const maxTables = directory?.maxTables;
  const atTableLimit = maxTables != null && tables.length >= maxTables;

  const postpaid = directory?.billingMode === 'POSTPAID';
  const sectionsQuery = useTableCategories(postpaid);
  const sections = postpaid ? sectionsQuery.data ?? [] : [];
  const [sectionId,setSectionId] = useState('');
  const [filterId, setFilterId] = useState<string | null>(null);
  const activeCategory = sections.find(category => category.id === filterId);
  const tableGroups = groupTables(postpaid ? tables : tables.map(t => ({...t, section_id:null})), sections);
  const visibleGroups = activeCategory ? tableGroups.filter(group => group.id === activeCategory.id) : tableGroups;
  const [categoryEditor, setCategoryEditor] = useState<{id?:string} | null>(null);
  const [categoryName,setCategoryName] = useState('');
  const [checkedMenuIds, setCheckedMenuIds] = useState<string[] | null>(null);
  const menuCategories = useQuery({
    queryKey: ['categories', userId, activeBranchId],
    queryFn: menuApi.getCategories,
    enabled: categoryEditor?.id !== undefined,
  });
  const options = menuCategories.data ?? [];
  const saveCategory = useMutation({
    mutationFn: tablesApi.saveCategory,
    onSuccess: () => {
      queryClient.invalidateQueries({queryKey:['table-categories']});
      setCategoryEditor(null);
      toast.success('Table category saved');
    },
    onError: (e:any) => toast.error(e.response?.data?.message || 'Could not save category')
  });
  function selectSection(id:string) {
    setSectionId(id);
    if (editingTable && isModalOpen) return;
    const taken = new Set(tables.filter(t => (t.section_id ?? '') === id).map(t => Number(t.tableNumber)));
    let next = postpaid ? 1 : tables.length + 1;
    while (taken.has(next)) next++;
    const number = String(next).padStart(2,'0');
    setTableNumber(number);
    setTableName('Table ' + number);
  }

  // Fetch local network IP for mobile testing
  const { data: networkInfo } = useQuery<{ localIp: string; port: number }>({
    queryKey: ['network-info'],
    queryFn: async () => {
      const res = await apiClient.get('/public/network-info');
      return res.data;
    },
    staleTime: 60000,
  });

  const handleOpenModal = (table?: Table) => {
    if (table) {
      setEditingTable(table);
      setSectionId(table.section_id ?? '');
      setTableNumber(table.tableNumber);
      setTableName(table.tableName);
      setIsActive(table.isActive);
    } else {
      setEditingTable(null);
      selectSection(activeCategory?.id ?? '');
      setIsActive(true);
    }
    setIsModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (data: { tableNumber: string; tableName: string; isActive?: boolean; sectionId?: string | null }) => {
      if (editingTable) {
        return tablesApi.updateTable(editingTable.id, data);
      }
      return tablesApi.createTable(data);
    },
    onSuccess: () => {
      toast.success(editingTable ? 'Table updated' : 'Table registered');
      setIsModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      queryClient.invalidateQueries({ queryKey: ['postpaid-table-summary'] });
    },
    onError: (err: any) => {
      if (err.response?.status === 409) void refetch();
      toast.error(err.response?.data?.message || 'Failed to save table');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => tablesApi.deleteTable(id),
    onSuccess: () => {
      toast.success('Table deleted');
      setDeleteConfirmId(null);
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      queryClient.invalidateQueries({ queryKey: ['postpaid-table-summary'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to delete table');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableName.trim() || !tableNumber.trim()) {
      toast.error('Table name and number are required');
      return;
    }
    saveMutation.mutate({
      ...(postpaid ? {sectionId:sectionId || null} : {}),
      tableNumber: tableNumber.trim(),
      tableName: tableName.trim(),
      isActive,
    });
  };

  const getQRUrl = (token: string) => {
    // If accessing via localhost on computer, encode the local Wi-Fi IP so phones scanning can connect directly!
    if ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && networkInfo?.localIp) {
      return `http://${networkInfo.localIp}:${window.location.port || '3000'}/order/t/${token}`;
    }
    return `${window.location.origin}/order/t/${token}`;
  };

  const mainQRUrl = directory && getQRUrl(directory.unifiedToken);

  const handleDownloadMainQR = () => {
    const svg = document.getElementById('main-qr-svg');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      canvas.width = img.width + 40;
      canvas.height = img.height + 80;
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 20, 20);
        ctx.fillStyle = '#3A0A0F';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Main Ordering QR', canvas.width / 2, canvas.height - 25);
      }
      const pngFile = canvas.toDataURL('image/png');
      const downloadLink = document.createElement('a');
      downloadLink.download = `Main_QR_${directory?.unifiedToken}.png`;
      downloadLink.href = pngFile;
      downloadLink.click();
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
  };

  const handleDownloadQR = (table: Table) => {
    const svg = document.getElementById(`qr-svg-${table.id}`);
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      canvas.width = img.width + 40;
      canvas.height = img.height + 80;
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 20, 20);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(table.tableName, canvas.width / 2, canvas.height - 25);
      }
      const pngFile = canvas.toDataURL('image/png');
      const downloadLink = document.createElement('a');
      downloadLink.download = `${table.tableName.replace(/\s+/g, '_')}_QR.png`;
      downloadLink.href = pngFile;
      downloadLink.click();
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
  };

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-[#3A0A0F] tracking-tight">Tables & QR Codes</h1>
            <p className="text-sm text-[#6B4F48] mt-0.5">
              Generate and print unique table QR codes for customer self-ordering
            </p>
          </div>
          <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:gap-2.5 lg:shrink-0">
            <ConfigureMenuOrder mode="qr" />
            <Button
              type="button"
              disabled={!directory || atTableLimit}
              aria-describedby={atTableLimit ? 'table-limit-message' : undefined}
              variant="primary"
              leftIcon={<Plus className="w-4 h-4 stroke-[3]" />}
              onClick={() => handleOpenModal()}
              className="font-bold shadow-md shadow-[#3A0A0F]/20 bg-[#3A0A0F] hover:bg-[#5B0F1B] rounded-xl text-white sm:px-5"
            >
              Add New Table
            </Button>
          </div>
        </div>
        {atTableLimit && <p id="table-limit-message" role="status" className="text-sm font-medium text-red-700 lg:ml-auto lg:max-w-sm lg:text-right">
          <strong>Table limit reached ({tables.length}/{maxTables}).</strong> Contact your Super Admin to request more tables from the provider.
        </p>}
      </header>

      {directory && <QrModeControl mode={directory.qrMode} onChange={mode => qrModeMutation.mutate(mode)} disabled={qrModeMutation.isPending} />}
      {directory?.services && (
        <section className="rounded-2xl border border-[#EAD8C0] bg-white p-4 text-[#3A0A0F]">
          <h3 className="text-sm font-bold">QR order types</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {([['dineIn', 'Dine-in'], ['takeaway', 'Takeaway']] as const).map(([service, label]) => {
              const { enabled, branchEnabled } = directory.services[service];
              const lockMessage = `Your super admin has disabled ${label} for this branch. They must enable it before you can offer it on the QR menu.`;
              return (
                <div key={service} className="rounded-xl border border-[#EAD8C0] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold">{label}</span>
                    <button type="button" role="switch" aria-label={`QR ${label}`} aria-checked={enabled}
                      aria-disabled={!branchEnabled || serviceMutation.isPending}
                      aria-describedby={!branchEnabled ? `qr-lock-${service}` : undefined}
                      onClick={() => {
                        if (!branchEnabled) return toast.error(lockMessage);
                        if (!serviceMutation.isPending) serviceMutation.mutate({ service, enabled: !enabled });
                      }}
                      className={`w-12 rounded-full p-1 transition-colors ${enabled ? 'bg-emerald-700' : 'bg-stone-500'} ${!branchEnabled ? 'opacity-60 cursor-not-allowed' : ''}`}>
                      <span className={`block h-5 w-5 rounded-full bg-white transition-transform ${enabled ? 'translate-x-5' : ''}`} />
                    </button>
                  </div>
                  {!branchEnabled && <p id={`qr-lock-${service}`} className="mt-2 text-xs text-stone-600">{lockMessage}</p>}
                </div>
              );
            })}
          </div>
        </section>
      )}
      {directory?.billingMode === 'PREPAID' && directory.paymentMethods && (
        <section className="rounded-2xl border border-[#EAD8C0] bg-white p-4 text-[#3A0A0F]">
          <h3 className="text-sm font-bold">QR payment methods</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {([['online_upi', 'Online Payment (UPI)'], ['pay_at_counter', 'Pay at Counter']] as const).map(([field, label]) => {
              const enabled = directory.paymentMethods[field];
              return (
                <div key={field} className="flex items-center justify-between gap-3 rounded-xl border border-[#EAD8C0] p-3">
                  <span className="text-sm font-semibold">{label}</span>
                  <button type="button" role="switch" aria-label={label} aria-checked={enabled}
                    disabled={paymentMutation.isPending}
                    onClick={() => paymentMutation.mutate({ field, enabled: !enabled })}
                    className={`w-12 shrink-0 rounded-full p-1 transition-colors disabled:cursor-wait ${enabled ? 'bg-emerald-700' : 'bg-stone-500'}`}>
                    <span className={`block h-5 w-5 rounded-full bg-white transition-transform ${enabled ? 'translate-x-5' : ''}`} />
                  </button>
                </div>
              );
            })}
          </div>
          {!directory.paymentMethods.online_upi && !directory.paymentMethods.pay_at_counter && (
            <p role="status" className="mt-2 text-xs font-semibold text-red-700">Both methods are off. Customers can browse the QR menu but cannot place orders.</p>
          )}
        </section>
      )}
      {directory?.billingMode === 'PREPAID' && (
        <section className="rounded-2xl border border-[#EAD8C0] bg-white p-4 text-[#3A0A0F]">
          <h3 className="text-sm font-bold">Customer details for online QR payments</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {([['name', 'Ask for customer name'], ['phone', 'Ask for customer phone number']] as const).map(([field, label]) => (
              <label key={field} className="flex items-center justify-between gap-3 rounded-xl border border-[#EAD8C0] p-3 text-sm font-semibold">
                {label}
                <input type="checkbox" className="h-5 w-5 accent-[#5B0F1B]" checked={directory.onlineContact[field]}
                  disabled={contactMutation.isPending} onChange={event => contactMutation.mutate({ field, enabled: event.target.checked })} />
              </label>
            ))}
          </div>
        </section>
      )}
      {mainQRUrl && (
        <div className="bg-[#FAF4F2] border-2 border-[#EAD8C0] rounded-2xl p-5 sm:p-6 shadow-sm">
          <div className="flex flex-col md:flex-row items-center md:items-start justify-between gap-6">
            <div className="flex-1 space-y-3 text-center md:text-left">
              <div className="flex items-center justify-center md:justify-start gap-2.5 flex-wrap">
                <span className="p-2 rounded-xl bg-[#3A0A0F] text-white shadow-xs">
                  <QrCode className="w-5 h-5 text-white" />
                </span>
                <h2 className="text-xl font-black text-[#3A0A0F] tracking-tight">Main QR</h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider bg-[#DDF0E4] text-[#1F5A34] border border-[#BCE1C7]">
                  {postpaid ? 'Browse only' : 'Unified (No Tables)'}
                </span>
              </div>
              <p className="text-sm text-[#6B4F48] leading-relaxed max-w-xl">
                {postpaid
                  ? 'Customers can browse the menu at base prices. To order and see the prices for their table, they must scan its table QR.'
                  : 'Customers can browse, customize items and order without an assigned table for counter service, takeaway or open seating.'}
              </p>
              <div className="flex items-center justify-center md:justify-start gap-3 pt-1 flex-wrap">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Download className="w-4 h-4" />}
                  onClick={handleDownloadMainQR}
                  className="font-bold bg-[#3A0A0F] hover:bg-[#5B0F1B] rounded-xl text-white px-4"
                >
                  Download Main QR
                </Button>
                <a
                  href={mainQRUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5B0F1B] hover:text-[#3A0A0F] bg-white hover:bg-[#EAD8C0]/30 border border-[#EAD8C0] px-4 py-2 rounded-xl transition-colors shadow-xs"
                >
                  <span>Test in Browser</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="p-3 bg-white border-2 border-[#EAD8C0] rounded-2xl shadow-xs shrink-0 flex flex-col items-center">
              <QRCodeSVG
                id="main-qr-svg"
                value={mainQRUrl}
                size={130}
                level="H"
                includeMargin={false}
              />
              <span className="text-[10px] font-extrabold text-[#3A0A0F] mt-2 tracking-wider uppercase">
                Main QR Scan
              </span>
            </div>
          </div>

          {/* Link at the bottom of Main QR card */}
          <div className="mt-5 pt-4 border-t border-[#EAD8C0] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-[#3A0A0F]">Main QR Link:</span>
              <span className="font-mono font-bold text-xs bg-white text-[#3A0A0F] px-3 py-1.5 rounded-xl border border-[#EAD8C0] shadow-xs break-all">
                {mainQRUrl}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(mainQRUrl);
                toast.success('Main QR link copied to clipboard!');
              }}
              className="text-xs font-bold text-[#5B0F1B] hover:text-[#3A0A0F] bg-white hover:bg-[#EAD8C0]/30 border border-[#EAD8C0] px-3.5 py-1.5 rounded-xl transition-colors flex items-center gap-1.5 shadow-xs shrink-0 self-end sm:self-auto cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Link</span>
            </button>
          </div>
        </div>
      )}

      {postpaid && <section aria-labelledby="table-categories-heading" className="overflow-hidden rounded-2xl border border-[#EAD8C0] bg-[#FFF9F1] text-[#3A0A0F]">
        <div className="flex items-center justify-between gap-3 border-b border-[#EAD8C0] px-4 py-3 sm:px-5">
          <h2 id="table-categories-heading" className="font-bold">Table categories</h2>
          <Button variant="outline" size="sm" leftIcon={<Plus size={14} />} onClick={() => {
            setCategoryName('');
            setCategoryEditor({});
          }}>Add category</Button>
        </div>
        <div role="group" aria-label="Filter tables by category" className="flex flex-wrap gap-2 p-4 sm:px-5">
          {[{id:null, name:'All tables'}, ...sections].map(category => {
            const selected = (activeCategory?.id ?? null) === category.id;
            const count = category.id === null ? tables.length : tableGroups.find(g => g.id === category.id)?.rows.length ?? 0;
            return <div key={category.id ?? 'all'} className={`inline-flex max-w-full items-stretch rounded-xl border ${selected ? 'border-[#5B0F1B] bg-[#5B0F1B] text-white' : 'border-[#EAD8C0] bg-white'}`}>
              <button type="button" aria-pressed={selected} onClick={() => setFilterId(category.id)}
                className="flex min-w-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold hover:underline">
                <span className="break-words">{category.name}</span>
                <span className={`rounded-md px-1.5 text-xs tabular-nums ${selected ? 'bg-white/15' : 'bg-[#F8EFE6]'}`}>{count}</span>
              </button>
              {category.id !== null && <button type="button" aria-label={`Edit ${category.name} category`} title={`Edit ${category.name} category`}
                className="my-1 rounded-r-xl border-l border-current/20 px-2.5 hover:bg-current/10"
                onClick={() => {setCategoryName(category.name);
                  setCheckedMenuIds(sections.find(section => section.id === category.id)?.menuCategoryIds ?? null);
                  setCategoryEditor({id:category.id!});}}>
                <Edit2 size={14} />
              </button>}
            </div>;
          })}
        </div>
      </section>}
      <Modal isOpen={!!categoryEditor} onClose={() => setCategoryEditor(null)}
        maxWidth={categoryEditor?.id !== undefined ? 'md' : 'sm'}
        title={<span className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-[#5B0F1B] text-[#FDF6EC]"><Layers size={18} aria-hidden="true" /></span>
          {categoryEditor?.id !== undefined ? 'Edit table category' : 'Add table category'}
        </span>}
        footer={<>
          <Button variant="ghost" onClick={() => setCategoryEditor(null)} disabled={saveCategory.isPending}>Cancel</Button>
          <Button type="submit" form="table-category-form" disabled={!categoryName.trim() || (categoryEditor?.id !== undefined && !menuCategories.isSuccess)} isLoading={saveCategory.isPending}>Save category</Button>
        </>}>
        <form id="table-category-form" className="space-y-5" onSubmit={e => {
          e.preventDefault();
          const selected = options.filter(option => checkedMenuIds === null || checkedMenuIds.includes(option.id));
          const menuCategoryIds = selected.length === options.length && (options.length > 0 || checkedMenuIds === null)
            ? null : selected.map(option => option.id);
          saveCategory.mutate({...(categoryEditor?.id !== undefined ? {menuCategoryIds} : {}), name:categoryName.trim(), renameDefault:categoryEditor?.id === '', categoryId:categoryEditor?.id || undefined});
        }}>
          <Input label="Category name" autoFocus required maxLength={60} value={categoryName} onChange={e=>setCategoryName(e.target.value)} placeholder="e.g. AC"/>
          {categoryEditor?.id !== undefined && <fieldset className="min-w-0 border-t border-[#EAD8C0] pt-3">
            <legend className="pr-3 text-sm font-semibold text-[#3A0A0F]">Menu categories served here</legend>
            {menuCategories.isError ? <button type="button" className="text-sm underline" onClick={() => menuCategories.refetch()}>Couldn’t load categories. Try again</button>
              : menuCategories.isPending ? <p className="text-sm">Loading menu categories…</p>
              : !options.length ? <p className="text-sm text-[#6B4F48]">No menu categories yet.</p>
              : <div className="grid max-h-64 gap-2 overflow-y-auto p-1 sm:grid-cols-2">
                {options.map(option => <label key={option.id} className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border border-[#EAD8C0] bg-white px-3 py-3 text-sm font-medium text-[#6B4F48] hover:border-[#AF8B7F] has-[:checked]:border-[#B68980] has-[:checked]:bg-[#F6E9E1] has-[:checked]:text-[#5B0F1B] focus-within:ring-2 focus-within:ring-[#5B0F1B]/40">
                  <input type="checkbox" className="size-4 shrink-0 accent-[#5B0F1B]"
                    checked={checkedMenuIds === null || checkedMenuIds.includes(option.id)}
                    onChange={e => {
                      const ids = checkedMenuIds ?? options.map(c => c.id);
                      setCheckedMenuIds(e.target.checked ? [...ids,option.id] : ids.filter(id => id !== option.id));
                    }} />
                  <span className="min-w-0 break-words">{option.name}</span>
                </label>)}
              </div>}
          </fieldset>}
        </form>
      </Modal>

      {isLoading && tables.length === 0 ? (
        <div className="py-20 flex justify-center">
          <Spinner label="Loading tables..." />
        </div>
      ) : isError && !directory ? (
        <EmptyState
          title="Could not load branch QR codes"
          action={<Button onClick={() => refetch()}>Try again</Button>}
        />
      ) : visibleGroups.length === 0 ? (
        <EmptyState
          icon={<QrCode className="w-8 h-8 text-[#5B0F1B]" />}
          title={activeCategory ? `No tables in ${activeCategory.name}` : "No Tables Configured"}
          description="Add table numbers to generate scannable QR codes for your diners."
          action={
            <Button variant="primary" disabled={atTableLimit} onClick={() => handleOpenModal()}>
              Create First Table
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">{visibleGroups.map(group => <section key={group.id}>
          {postpaid && !activeCategory && sections.length > 1 && <h3 className="mb-3 font-bold">{group.name}</h3>}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {group.rows.map((table: any) => {
            const qrToken = table.qrToken || table.qr_token || '';
            const tableName = table.tableName || table.table_name || 'Table';
            const tableNumber = table.tableNumber || table.table_number || (tableName.match(/\d+/)?.[0] ?? '1');
            const isActive = table.isActive !== undefined ? table.isActive : (table.is_active !== undefined ? table.is_active : true);
            const qrUrl = getQRUrl(qrToken);

            return (
              <div
                key={table.id}
                className="bg-[#FDF6EC] rounded-2xl border border-[#EAD8C0] p-6 shadow-xs hover:border-[#3A0A0F] transition-all flex flex-col items-center text-center justify-between"
              >
                <div className="w-full flex items-center justify-between pb-3">
                  <span className="font-mono text-xs font-bold text-[#3A0A0F] bg-[#EAD8C0] px-2.5 py-0.5 rounded-lg">
                    #{tableNumber}
                  </span>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                      isActive
                        ? 'bg-[#DDF0E4] text-[#1F5A34] border border-[#BCE1C7]'
                        : 'bg-[#FAF4F2] text-[#9B1C1C] border border-[#EAD8C0]'
                    }`}
                  >
                    {isActive ? 'Active' : 'Disabled'}
                  </span>
                </div>

                <div className="p-3.5 bg-white border border-[#EAD8C0] rounded-2xl shadow-xs my-2 hover:border-[#3A0A0F] transition-colors">
                  <QRCodeSVG
                    id={`qr-svg-${table.id}`}
                    value={qrUrl}
                    size={135}
                    level="H"
                    includeMargin={false}
                  />
                </div>

                <h3 className="font-black text-lg text-[#3A0A0F] mt-2 tracking-tight">{tableName}</h3>
                {qrToken ? (
                  <a
                    href={qrUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-[#5B0F1B] hover:text-[#3A0A0F] font-semibold flex items-center gap-1 mt-1 transition-colors"
                  >
                    <span>Test Ordering Link</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="text-xs text-[#92400E] font-medium mt-1">Token generating...</span>
                )}

                {/* Actions */}
                <div className="pt-4 mt-3 border-t border-[#EAD8C0] w-full flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Download className="w-3.5 h-3.5" />}
                    onClick={() => handleDownloadQR({ ...table, tableName: postpaid && sections.length > 1 ? group.name + ' · ' + tableName : tableName })}
                    className="text-xs flex-1 border-[#EAD8C0] bg-white text-[#3A0A0F] hover:bg-[#EAD8C0]/30"
                  >
                    Download QR
                  </Button>
                  <button
                    type="button"
                    onClick={() => handleOpenModal({ ...table, tableName, tableNumber, isActive })}
                    className="p-1.5 rounded-lg text-[#5B0F1B] hover:text-[#3A0A0F] hover:bg-[#EAD8C0]/50 transition-colors"
                    title="Edit Table"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmId(table.id)}
                    className="p-1.5 rounded-lg text-[#5B0F1B] hover:text-red-700 hover:bg-[#EAD8C0]/50 transition-colors"
                    title="Delete Table"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
          </div></section>)}</div>
      )}

      {/* Add / Edit Table Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingTable ? 'Edit Table' : 'Add New Table'}
        description="Configure table identity to generate a unique self-ordering QR token"
      >
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {postpaid && sections.length > 1 && <label className="block text-sm font-bold">Table category
            <select className="mt-1 w-full rounded-lg border bg-white p-2" value={sectionId} onChange={e=>selectSection(e.target.value)}>
              {sections.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>}
          <Input
            label="Table Number (Short code) *"
            value={tableNumber}
            onChange={(e) => setTableNumber(e.target.value)}
            placeholder="e.g. 01, 02, T3"
            required
          />

          <Input
            label="Display Table Name *"
            value={tableName}
            onChange={(e) => setTableName(e.target.value)}
            placeholder="e.g. Table 01, Patio High Top"
            required
          />

          <div className="flex items-center gap-3 pt-2">
            <input
              type="checkbox"
              id="isActiveTable"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 text-[#3A0A0F] rounded border-[#EAD8C0] focus:ring-[#5B0F1B]"
            />
            <label htmlFor="isActiveTable" className="text-sm font-medium text-slate-700 select-none">
              Active & Accepting QR Orders
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsModalOpen(false)}
              disabled={saveMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!editingTable && atTableLimit}
              isLoading={saveMutation.isPending}
              className="font-bold"
            >
              {editingTable ? 'Save Table' : 'Generate Table & QR'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteConfirmId}
        onClose={() => setDeleteConfirmId(null)}
        title="Delete Table?"
        description="Are you sure you want to remove this table? Any existing printed QR codes for this table will no longer work."
        maxWidth="sm"
      >
        <div className="flex items-center justify-end gap-3 pt-4">
          <Button variant="ghost" onClick={() => setDeleteConfirmId(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => deleteConfirmId && deleteMutation.mutate(deleteConfirmId)}
            isLoading={deleteMutation.isPending}
            className="font-bold"
          >
            Yes, Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
};

export default TablesPage;
