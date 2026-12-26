import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Save,
  Store,
  Receipt,
  Sliders,
  Clock,
  Smartphone,
  Printer,
  Wifi,
  Usb,
  Terminal,
  CheckCircle2,
  HelpCircle,
  RefreshCw,
  Flame,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';

import settingsApi from '@/api/settings';
import printJobsApi from '@/api/print-jobs';
import useSuperAdminStore from '@/store/superAdmin';
import useAuthStore from '@/store/auth';
import {
  Business,
  MobileOrderingSchedule,
  PrinterConfig,
  DEFAULT_PRINTER_CONFIG,
  DocumentType,
} from '@/types';
import {
  normalizeOperatingHours,
  evaluateOrderingStatus,
  formatTime12Hour,
  DEFAULT_SCHEDULE
} from '@/lib/operatingHours';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card';
import Spinner from '@/components/ui/Spinner';

const DAYS = [
  { key: 'MON', label: 'M', full: 'Mon' },
  { key: 'TUE', label: 'T', full: 'Tue' },
  { key: 'WED', label: 'W', full: 'Wed' },
  { key: 'THU', label: 'T', full: 'Thu' },
  { key: 'FRI', label: 'F', full: 'Fri' },
  { key: 'SAT', label: 'S', full: 'Sat' },
  { key: 'SUN', label: 'S', full: 'Sun' },
];

function formatRepeatSummary(days: string[]): string {
  if (!days || days.length === 0) return 'Never (All days closed)';
  if (days.length === 7) return 'Every day';
  const isWeekdays = days.length === 5 && ['MON', 'TUE', 'WED', 'THU', 'FRI'].every((d) => days.includes(d));
  if (isWeekdays) return 'Weekdays (Mon–Fri)';
  const isWeekends = days.length === 2 && days.includes('SAT') && days.includes('SUN');
  if (isWeekends) return 'Weekends (Sat–Sun)';
  const map: Record<string, string> = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' };
  return days.map((d) => map[d] || d).join(', ');
}

export const SettingsPage: React.FC = () => {
  const account = useAuthStore(state=>state.user);
  const selectedBranch = useSuperAdminStore(state=>state.activeBranchId);
  const scope = account?.role==='SUPER_ADMIN' ? selectedBranch : account?.businessId;
  return <BranchSettings key={scope} scope={scope} />;
};

const BranchSettings = ({ scope }: { scope?: string | null }) => {
  const queryClient = useQueryClient();
  const setAuthBusiness = useAuthStore((state) => state.setBusiness);

  // Form State
  const [formData, setFormData] = useState<Partial<Business>>({
    name: '',
    address: '',
    phone: '',
    email: '',
    gstin: '',
    fssaiNumber: '',
    receiptHeader: '',
    receiptFooter: '',
    taxRate: 5,
    tokenPrefix: '',
    tokenResetTime: '04:00',
  });

  const [schedule, setSchedule] = useState<MobileOrderingSchedule>(DEFAULT_SCHEDULE);

  // Printer Configuration State
  const printerKey = ['printerConfig', scope];
  const printerQuery = useQuery({
    queryKey: printerKey,
    queryFn: settingsApi.getPrinterConfig,
    staleTime: 5 * 60 * 1000,
  });
  const [printerDraft, setPrinterConfig] = useState<PrinterConfig | null>(null);
  const savedPrinter = printerQuery.data;
  const printerConfig = printerDraft ?? {
    ...DEFAULT_PRINTER_CONFIG,
    ...savedPrinter,
    counterPrinter: { ...DEFAULT_PRINTER_CONFIG.counterPrinter, ...savedPrinter?.counterPrinter },
    kitchenPrinter: { ...DEFAULT_PRINTER_CONFIG.kitchenPrinter, ...savedPrinter?.kitchenPrinter },
  };
  const savePrinter = useMutation({
    mutationFn: settingsApi.updatePrinterConfig,
    onSuccess: (saved, submitted) => {
      queryClient.setQueryData(printerKey, saved);
      setPrinterConfig(current => current === submitted ? null : current);
      toast.success('Printer settings saved');
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Could not save printer settings'),
  });
  const [isTestingPrinter, setIsTestingPrinter] = useState<'all' | 'counter' | 'kitchen' | null>(null);
  const [usbDevices, setUsbDevices] = useState<Array<{id:string; label:string}>>([]);
  const [probeMessage, setProbeMessage] = useState('');
  const checkConnection = async () => {
    setProbeMessage('Checking connection…');
    try { setProbeMessage((await printJobsApi.probe(printerConfig)).message); }
    catch (err:any) { setProbeMessage(err.response?.data?.message || 'Printer check failed'); }
  };
  const discoverUsb = async () => {
    try {
      const devices = await printJobsApi.listUsb();
      setUsbDevices(devices);
      if (!devices.length) toast.error('No USB printer-class devices found on the branch agent.');
    } catch (err:any) { toast.error(err.response?.data?.message || 'USB discovery failed'); }
  };
  const [showSetupGuide, setShowSetupGuide] = useState(true);
  const [showFeaturesGuide, setShowFeaturesGuide] = useState(false);

  // Live Printer Status Query
  const {
    data: printerStatus,
    refetch: refetchPrinterStatus,
    isFetching: isCheckingPrinter,
  } = useQuery({
    queryKey: ['printerStatus',scope],
    queryFn: printJobsApi.getPrinterStatus,
    refetchInterval: 12000,
  });

  const { data: business, isLoading } = useQuery({
    queryKey: ['settings',scope],
    queryFn: settingsApi.getSettings,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (business) {
      setFormData({
        name: business.name || '',
        address: business.address || '',
        phone: business.phone || '',
        email: (business as any).email || '',
        gstin: business.gstin || '',
        fssaiNumber: business.fssaiNumber ?? (business as any).fssai_number ?? '',
        receiptHeader: business.receiptHeader ?? (business as any).receipt_header ?? '',
        receiptFooter: business.receiptFooter ?? (business as any).receipt_footer ?? '',
        taxRate: Number(business.taxRate ?? (business as any).tax_rate ?? 5),
        billPrefix: business.billPrefix,
        tokenPrefix: business.tokenPrefix ?? (business as any).token_prefix ?? '',
        tokenResetTime: business.tokenResetTime ?? (business as any).token_reset_time ?? '04:00',
      });
      const hoursToNormalize = business.operatingHours || (business as any).operating_hours;
      if (hoursToNormalize) {
        setSchedule(normalizeOperatingHours(hoursToNormalize));
      }

    }
  }, [business]);

  const toggleDay = (dayKey: string) => {
    setSchedule((prev) => {
      const exists = prev.days.includes(dayKey);
      const nextDays = exists ? prev.days.filter((d) => d !== dayKey) : [...prev.days, dayKey];
      return { ...prev, days: nextDays };
    });
  };

  const currentStatus = evaluateOrderingStatus(
    schedule,
    (business as any)?.timezone || 'Asia/Kolkata'
  );

  const handleTestPrint = async (target: 'all' | 'counter' | 'kitchen' = 'all') => {
    setIsTestingPrinter(target);
    try {
      const docType = target === 'kitchen' ? DocumentType.KOT : DocumentType.CUSTOMER_RECEIPT;
      const res = await printJobsApi.testPrint(target, docType, printerConfig);
      toast.success(res.message || 'Test slip command sent to thermal printer!');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to dispatch test print.');
    } finally {
      setIsTestingPrinter(null);
    }
  };

  const customerDocument = business?.billing_mode === 'POSTPAID' ? 'Bill' : 'Token';
  const updateMutation = useMutation({
    mutationFn: settingsApi.updateSettings,
    onSuccess: (updated) => {
      toast.success('Business settings successfully saved');
      setAuthBusiness(updated);
      queryClient.setQueryData(['settings',scope], updated);
      queryClient.invalidateQueries({ queryKey: ['settings',scope] });
      const updatedHours = updated.operatingHours || (updated as any).operating_hours;
      if (updatedHours) {
        setSchedule(normalizeOperatingHours(updatedHours));
      }

    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update settings');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Number(formData.taxRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      toast.error('Tax rate must be between 0 and 100%.');
      return;
    }
    const finalSchedule = {
      ...schedule,
      manualClosed: Boolean(schedule.manualClosed),
      manualClosedDate: schedule.manualClosed
        ? (schedule.manualClosedDate || new Date().toISOString().split('T')[0])
        : '',
    };
    updateMutation.mutate({
      name: formData.name?.trim() || '',
      address: formData.address?.trim() || '',
      phone: formData.phone?.trim() || '',
      email: formData.email?.trim() || '',
      gstin: formData.gstin?.trim() || '',
      fssaiNumber: formData.fssaiNumber !== undefined ? String(formData.fssaiNumber).trim() : '',
      taxRate: rate,
      receiptHeader: formData.receiptHeader !== undefined ? String(formData.receiptHeader).trim() : '',
      receiptFooter: formData.receiptFooter !== undefined ? String(formData.receiptFooter).trim() : '',
      ...(business?.billing_mode === 'POSTPAID' ? { billPrefix: formData.billPrefix === business.billPrefix ? undefined : formData.billPrefix }
        : { tokenPrefix: formData.tokenPrefix?.trim() ?? '' }),
      tokenResetTime: formData.tokenResetTime ?? '04:00',
      operatingHours: finalSchedule,
    });
  };

  if (isLoading && !business) {
    return (
      <div className="py-24 flex items-center justify-center">
        <Spinner size="lg" label="Loading business settings..." />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl pb-32">
      <div>
        <h1 className="text-2xl font-black text-[#3A0A0F] tracking-tight">Business Configuration</h1>
        <p className="text-xs text-[#6B4F48]">
          Manage brand details, tax compliance, receipts, and order numbering rules
        </p>
      </div>

      <form id="settings-form" onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Business Profile */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Store className="w-5 h-5 text-[#5B0F1B]" />
              <CardTitle>Business Profile & Location</CardTitle>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Business Name *"
                value={formData.name || ''}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
              />
              <Input
                label="Primary Phone Number"
                value={formData.phone || ''}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 gap-4">
              <Input
                label="Official Email"
                type="email"
                value={formData.email || ''}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#3A0A0F]">Business Address</label>
              <textarea
                rows={2}
                value={formData.address || ''}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                className="w-full text-sm rounded-lg border border-[#EAD8C0] bg-[#FAF4F2] text-[#3A0A0F] p-2.5 focus:border-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#3A0A0F]/15"
              />
            </div>
          </CardBody>
        </Card>

        {/* Section 2: Mobile QR Ordering Schedule */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between w-full flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-[#5B0F1B]" />
                <CardTitle>Mobile Ordering Hours & Schedule</CardTitle>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold border flex items-center gap-1.5 ${currentStatus.isOpen
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : 'bg-rose-50 text-rose-800 border-rose-300'
                  }`}
              >
                <span className={`w-2 h-2 rounded-full ${currentStatus.isOpen ? 'bg-emerald-600' : 'bg-rose-600'}`} />
                <span>{currentStatus.isOpen ? 'Accepting Orders' : 'Currently Closed'}</span>
              </span>
            </div>
          </CardHeader>
          <CardBody className="space-y-6">
            {/* Toggles Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0]">
              {/* Automated Schedule Master Toggle */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#3A0A0F]">Automated Schedule</p>
                  <p className="text-xs text-[#6B4F48] mt-0.5">
                    Automatically open and close mobile ordering on scheduled days and hours
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    checked={schedule.enabled}
                    onChange={(e) => setSchedule({ ...schedule, enabled: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[#EAD8C0] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-[#EAD8C0] after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#3A0A0F]"></div>
                </label>
              </div>

              {/* Manual Close Today Override */}
              <div className="flex items-start justify-between gap-3 md:border-l md:border-[#EAD8C0] md:pl-4">
                <div>
                  <p className="text-sm font-bold text-[#8C232C]">Close for Today (Manual Override)</p>
                  <p className="text-xs text-[#6B4F48] mt-0.5">
                    Turn off ordering today immediately. Customers see &ldquo;We are sorry, we are closed for today&rdquo;.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    checked={Boolean(schedule.manualClosed)}
                    onChange={(e) =>
                      setSchedule({
                        ...schedule,
                        manualClosed: e.target.checked,
                        manualClosedDate: e.target.checked
                          ? (schedule.manualClosedDate || new Date().toISOString().split('T')[0])
                          : '',
                      })
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[#EAD8C0] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-[#EAD8C0] after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#8C232C]"></div>
                </label>
              </div>
            </div>

            {/* Days of Week Selector */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-sm font-bold text-[#3A0A0F]">
                  Operating Days
                </label>
                <span className="text-xs font-bold text-[#5B0F1B] bg-[#EAD8C0]/40 px-2.5 py-1 rounded-full border border-[#EAD8C0]">
                  {formatRepeatSummary(schedule.days)}
                </span>
              </div>

              <div className="flex items-center justify-between sm:justify-start gap-2 pt-1">
                {DAYS.map((d) => {
                  const isSelected = schedule.days.includes(d.key);
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => toggleDay(d.key)}
                      className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full font-bold text-sm transition-all flex flex-col items-center justify-center shadow-xs cursor-pointer select-none ${isSelected
                          ? 'bg-[#3A0A0F] text-white shadow-md shadow-[#3A0A0F]/20 scale-105 ring-2 ring-[#3A0A0F]/20'
                          : 'bg-[#FAF4F2] border border-[#EAD8C0] text-[#6B4F48] hover:border-[#3A0A0F]'
                        }`}
                    >
                      <span className="leading-tight">{d.label}</span>
                      <span className="text-[9px] opacity-80 leading-none">{d.full}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-[#6B4F48]">
                Select the days mobile ordering is active. Customers can view the menu anytime, but can only order on active days.
              </p>
            </div>

            {/* Daily Hours Pickers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#3A0A0F] flex items-center justify-between">
                  <span>Daily Opening Time</span>
                  <span className="text-xs font-bold text-[#5B0F1B] font-mono">
                    {formatTime12Hour(schedule.openTime)}
                  </span>
                </label>
                <input
                  type="time"
                  value={schedule.openTime}
                  onChange={(e) => setSchedule({ ...schedule, openTime: e.target.value })}
                  className="w-full text-sm rounded-xl border border-[#EAD8C0] bg-[#FAF4F2] text-[#3A0A0F] p-2.5 focus:border-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#3A0A0F]/15 font-mono font-bold"
                />
                <p className="text-[11px] text-[#6B4F48]">Default: 17:00 (5:00 PM)</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#3A0A0F] flex items-center justify-between">
                  <span>Daily Closing Time</span>
                  <span className="text-xs font-bold text-[#5B0F1B] font-mono">
                    {formatTime12Hour(schedule.closeTime)}
                  </span>
                </label>
                <input
                  type="time"
                  value={schedule.closeTime}
                  onChange={(e) => setSchedule({ ...schedule, closeTime: e.target.value })}
                  className="w-full text-sm rounded-xl border border-[#EAD8C0] bg-[#FAF4F2] text-[#3A0A0F] p-2.5 focus:border-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#3A0A0F]/15 font-mono font-bold"
                />
                <p className="text-[11px] text-[#6B4F48]">Default: 22:00 (10:00 PM)</p>
              </div>
            </div>

            {/* Custom Closed Message */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#3A0A0F]">
                Closed Message (Shown when the business is closed for the day)
              </label>
              <Input
                value={schedule.manualClosedMessage || ''}
                onChange={(e) => setSchedule({ ...schedule, manualClosedMessage: e.target.value })}
                placeholder="We are sorry, we are closed for today"
              />
            </div>

            {/* Live Customer Preview Card */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-[#FAF4F2] to-[#FDF6EC] border border-[#EAD8C0] space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#3A0A0F]">
                <Smartphone className="w-4 h-4 text-[#5B0F1B]" />
                <span>Live Customer Mobile Preview</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="bg-white/80 p-3 rounded-xl border border-[#EAD8C0]">
                  <p className="text-[11px] text-[#6B4F48] font-semibold mb-1">Customer Cart Button</p>
                  {currentStatus.isOpen ? (
                    <span className="inline-block bg-[#3A0A0F] text-white px-3 py-1.5 rounded-full font-bold text-xs shadow-xs">
                      Proceed to Order Type &rarr;
                    </span>
                  ) : (
                    <span className="inline-block bg-[#A86B6B] text-white px-3 py-1.5 rounded-full font-bold text-xs shadow-xs cursor-not-allowed">
                      {currentStatus.closedButtonText}
                    </span>
                  )}
                </div>

                <div className="bg-white/80 p-3 rounded-xl border border-[#EAD8C0]">
                  <p className="text-[11px] text-[#6B4F48] font-semibold mb-1">Customer Top Alert Banner</p>
                  <p className="text-xs text-[#3A0A0F] font-medium leading-snug">
                    {currentStatus.bannerText}
                  </p>
                </div>
              </div>
            </div>
          </CardBody>
        </Card>

        {/* Section 3: Taxation & Statutory */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Sliders className="w-5 h-5 text-[#5B0F1B]" />
              <CardTitle>Tax & Compliance</CardTitle>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="GSTIN (Optional)"
                value={formData.gstin || ''}
                onChange={(e) => setFormData({ ...formData, gstin: e.target.value })}
                placeholder="36AAAAA0000A1Z5"
              />
              <Input
                label="FSSAI License Number"
                value={formData.fssaiNumber || ''}
                onChange={(e) => setFormData({ ...formData, fssaiNumber: e.target.value })}
                placeholder="10018022007890"
              />
              <Input
                label="GST / Tax Rate (%)"
                type="number"
                step="0.01" min="0" max="100"
                value={formData.taxRate ?? 5}
                onChange={(e) =>
                  setFormData({ ...formData, taxRate: parseFloat(e.target.value) || 0 })
                }
                helperText="Standard restaurant tax is 5%"
              />
            </div>
          </CardBody>
        </Card>

        {/* Section 3: Receipt & KOT Slips */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Receipt className="w-5 h-5 text-[#5B0F1B]" />
              <CardTitle>Customer {customerDocument}</CardTitle>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Receipt Header Subtitle"
                value={formData.receiptHeader || ''}
                onChange={(e) => setFormData({ ...formData, receiptHeader: e.target.value })}
                placeholder="e.g. Best Gourmet Burgers in Town"
              />
              <Input
                label="Receipt Footer Message"
                value={formData.receiptFooter || ''}
                onChange={(e) => setFormData({ ...formData, receiptFooter: e.target.value })}
                placeholder="e.g. Thank you! Visit us again."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              {business?.billing_mode === 'POSTPAID' ?
                <Input label="Bill prefix" maxLength={10} value={formData.billPrefix ?? ''}
                  onChange={e => setFormData({ ...formData, billPrefix: e.target.value })}
                  helperText="Use letters, dashes or underscores at the end of the prefix." />
              : <Input
                label="Token Prefix (Optional)"
                value={formData.tokenPrefix || ''}
                onChange={(e) => setFormData({ ...formData, tokenPrefix: e.target.value })}
                placeholder="e.g. A (for A001, A002)"
                helperText="Leave blank for numeric tokens (001, 002...)"
              />}
              <div className="space-y-1.5">
                <label htmlFor="sequence-reset-time" className="text-sm font-medium text-[#3A0A0F] flex items-center justify-between">
                  <span>Token Sequence Daily Reset Time</span>
                  <span className="text-xs font-bold text-[#5B0F1B] font-mono">
                    {formatTime12Hour(formData.tokenResetTime || '04:00')}
                  </span>
                </label>
                <input
                  id="sequence-reset-time" type="time" required
                  value={formData.tokenResetTime || '04:00'}
                  onChange={(e) => setFormData({ ...formData, tokenResetTime: e.target.value })}
                  className="w-full text-sm rounded-xl border border-[#EAD8C0] bg-[#FAF4F2] text-[#3A0A0F] p-2.5 focus:border-[#3A0A0F] focus:outline-none focus:ring-2 focus:ring-[#3A0A0F]/15 font-mono font-bold"
                />
                <p className="text-[11px] text-[#6B4F48]">The {business?.billing_mode === 'POSTPAID' ? 'bill' : 'token'} sequence restarts at 001 at this time in the branch’s timezone.</p>
              </div>
            </div>

          </CardBody>
        </Card>
      </form>

      <form aria-label="Printer settings" onSubmit={event => {
        event.preventDefault();
        if (savedPrinter && !savePrinter.isPending) savePrinter.mutate(printerConfig);
      }}>
        <fieldset disabled={!savedPrinter} className="min-w-0">
        {/* Section 5: Connect a Printer (Thermal Bill & KOT Hardware Setup) */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between w-full flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-[#5B0F1B]" />
                <CardTitle>Connect a Printer (Thermal {customerDocument} &amp; KOT)</CardTitle>
              </div>

              {/* Live Connection Status & Refresh */}
              <div className="flex items-center gap-2">
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold border flex items-center gap-1.5 ${printerStatus?.connected
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-amber-50 text-amber-800 border-amber-300'
                    }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${printerStatus?.connected
                        ? 'bg-emerald-600 animate-pulse'
                        : 'bg-amber-600'
                      }`}
                  />
                  <span>
                    {printerStatus?.connected
                      ? 'Thermal Print Agent Online'
                      : 'Print Agent Standby / Offline'}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() => refetchPrinterStatus()}
                  disabled={isCheckingPrinter}
                  title="Check live printer connection status"
                  className="p-1.5 rounded-lg border border-[#EAD8C0] text-[#6B4F48] hover:text-[#3A0A0F] hover:bg-[#FAF4F2] transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isCheckingPrinter ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
          </CardHeader>

          <CardBody className="space-y-6">
            <p className="text-xs text-[#6B4F48]">
              Easily connect your thermal printer for customer {customerDocument.toLowerCase()} and kitchen order ticket (KOT) printing. You can connect <strong>1 printer for both customer {customerDocument.toLowerCase()} &amp; KOT</strong>, or connect <strong>2 different printers</strong> for counter and kitchen.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" onClick={checkConnection}>Check printer connection</Button>
              <span role="status" className="text-sm">{probeMessage}</span>
            </div>
            {(['counterPrinter','kitchenPrinter'] as const).filter(key =>
              (key === 'counterPrinter' || printerConfig.setupMode === 'dual') && printerConfig[key].interfaceType === 'usb'
            ).map(key => <div key={key} className="flex flex-wrap items-center gap-3">
              <label>{key === 'counterPrinter' ? 'Counter' : 'Kitchen'} USB device
                <select value={printerConfig[key].usbId || ''} onChange={e=>setPrinterConfig({...printerConfig,
                  [key]:{...printerConfig[key], usbId:e.target.value}})}>
                  <option value="">Auto-select a single attached printer</option>
                  {printerConfig[key].usbId && !usbDevices.some(d=>d.id===printerConfig[key].usbId) &&
                    <option>{printerConfig[key].usbId}</option>}
                  {usbDevices.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </label>
              <Button type="button" variant="outline" onClick={discoverUsb}>Find USB printers</Button>
            </div>)}

            {/* Mode Selector (1 Printer vs 2 Separate Printers) */}
            <div className="space-y-2">
              <label className="text-sm font-bold text-[#3A0A0F]">Choose Printer Setup Mode</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 1 Printer (Unified) */}
                <button
                  type="button"
                  onClick={() => setPrinterConfig({ ...printerConfig, setupMode: 'single' })}
                  className={`p-4 rounded-xl border text-left transition-all relative flex flex-col justify-between ${printerConfig.setupMode === 'single'
                      ? 'bg-[#3A0A0F] text-white border-[#3A0A0F] shadow-md shadow-[#3A0A0F]/15 ring-2 ring-[#3A0A0F]/20'
                      : 'bg-[#FAF4F2] text-[#3A0A0F] border-[#EAD8C0] hover:border-[#3A0A0F]/40'
                    }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <Receipt className={`w-5 h-5 ${printerConfig.setupMode === 'single' ? 'text-amber-300' : 'text-[#5B0F1B]'}`} />
                        <span className="font-bold text-sm">1 Printer ({customerDocument} &amp; KOT)</span>
                      </div>
                      <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${printerConfig.setupMode === 'single'
                          ? 'bg-amber-400/20 text-amber-200 border border-amber-300/30'
                          : 'bg-[#EAD8C0]/50 text-[#5B0F1B]'
                        }`}>
                        Recommended
                      </span>
                    </div>
                    <p className={`text-xs leading-relaxed ${printerConfig.setupMode === 'single' ? 'text-white/80' : 'text-[#6B4F48]'}`}>
                      Single thermal printer prints both the customer {customerDocument.toLowerCase()} and Kitchen Order Ticket (KOT) sequentially on the same device.
                    </p>
                  </div>
                  <div className={`mt-3 pt-2 text-[11px] font-semibold border-t flex items-center gap-1.5 ${printerConfig.setupMode === 'single' ? 'border-white/15 text-white/90' : 'border-[#EAD8C0] text-[#5B0F1B]'
                    }`}>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Best for Restaurants, Cafés &amp; Single Counter Stalls</span>
                  </div>
                </button>

                {/* 2 Separate Printers (Dual) */}
                <button
                  type="button"
                  onClick={() => setPrinterConfig({ ...printerConfig, setupMode: 'dual' })}
                  className={`p-4 rounded-xl border text-left transition-all relative flex flex-col justify-between ${printerConfig.setupMode === 'dual'
                      ? 'bg-[#3A0A0F] text-white border-[#3A0A0F] shadow-md shadow-[#3A0A0F]/15 ring-2 ring-[#3A0A0F]/20'
                      : 'bg-[#FAF4F2] text-[#3A0A0F] border-[#EAD8C0] hover:border-[#3A0A0F]/40'
                    }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <Printer className={`w-5 h-5 ${printerConfig.setupMode === 'dual' ? 'text-amber-300' : 'text-[#5B0F1B]'}`} />
                        <span className="font-bold text-sm">2 Separate Printers</span>
                      </div>
                      <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${printerConfig.setupMode === 'dual'
                          ? 'bg-amber-400/20 text-amber-200 border border-amber-300/30'
                          : 'bg-[#EAD8C0]/50 text-[#5B0F1B]'
                        }`}>
                        Dual Stations
                      </span>
                    </div>
                    <p className={`text-xs leading-relaxed ${printerConfig.setupMode === 'dual' ? 'text-white/80' : 'text-[#6B4F48]'}`}>
                      Send customer {customerDocument.toLowerCase()}s to the counter printer and KOTs to the kitchen printer.
                    </p>
                  </div>
                  <div className={`mt-3 pt-2 text-[11px] font-semibold border-t flex items-center gap-1.5 ${printerConfig.setupMode === 'dual' ? 'border-white/15 text-white/90' : 'border-[#EAD8C0] text-[#5B0F1B]'
                    }`}>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Best for Kitchens with a separate cooking station</span>
                  </div>
                </button>
              </div>
            </div>

            {/* Hardware Configuration Area */}
            {printerConfig.setupMode === 'single' ? (
              /* Single Printer Configuration */
              <div className="p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0] space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#EAD8C0]">
                  <div className="flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-[#5B0F1B]" />
                    <h3 className="text-sm font-bold text-[#3A0A0F]">
                      All-in-One Thermal Printer ({customerDocument} + KOT)
                    </h3>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isTestingPrinter !== null}
                    onClick={() => handleTestPrint('counter')}
                    leftIcon={<Printer className="w-3.5 h-3.5" />}
                    className="text-xs font-bold"
                  >
                    {isTestingPrinter === 'counter' ? 'Sending Test...' : 'Test Print Slip'}
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Printer Name / Device Label"
                    value={printerConfig.counterPrinter.name}
                    onChange={(e) =>
                      setPrinterConfig({
                        ...printerConfig,
                        counterPrinter: { ...printerConfig.counterPrinter, name: e.target.value },
                      })
                    }
                    placeholder="e.g. Counter Receipt &amp; Token Printer"
                  />

                  {/* Interface Type */}
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-[#3A0A0F]">Connection Interface</label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'network', label: 'LAN / Wi-Fi', icon: Wifi },
                        { id: 'usb', label: 'USB Cable', icon: Usb },
                        { id: 'console', label: 'Simulator', icon: Terminal },
                      ].map((type) => {
                        const Icon = type.icon;
                        const isSel = printerConfig.counterPrinter.interfaceType === type.id;
                        return (
                          <button
                            key={type.id}
                            type="button"
                            onClick={() =>
                              setPrinterConfig({
                                ...printerConfig,
                                counterPrinter: {
                                  ...printerConfig.counterPrinter,
                                  interfaceType: type.id as any,
                                },
                              })
                            }
                            className={`p-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${isSel
                                ? 'bg-[#3A0A0F] text-white border-[#3A0A0F] shadow-xs'
                                : 'bg-white border-[#EAD8C0] text-[#6B4F48] hover:border-[#3A0A0F]'
                              }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{type.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* If Network selected: IP and Port */}
                {printerConfig.counterPrinter.interfaceType === 'network' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3 rounded-xl bg-white border border-[#EAD8C0]">
                    <Input
                      label="Printer IP Address *"
                      value={printerConfig.counterPrinter.ip}
                      onChange={(e) =>
                        setPrinterConfig({
                          ...printerConfig,
                          counterPrinter: { ...printerConfig.counterPrinter, ip: e.target.value },
                        })
                      }
                      placeholder="e.g. 192.168.1.100"
                      helperText="Printer's IP on your local Wi-Fi router (found via self-test slip)"
                    />
                    <Input
                      label="RAW Socket Port"
                      type="number"
                      value={printerConfig.counterPrinter.port}
                      onChange={(e) =>
                        setPrinterConfig({
                          ...printerConfig,
                          counterPrinter: {
                            ...printerConfig.counterPrinter,
                            port: parseInt(e.target.value, 10) || 9100,
                          },
                        })
                      }
                      placeholder="9100"
                      helperText="Standard port 9100 for almost all ESC/POS thermal printers"
                    />
                  </div>
                )}

                {/* Paper Roll Width and Auto-Cutter */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-1">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-[#3A0A0F]">Paper Roll Width</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPrinterConfig({
                            ...printerConfig,
                            counterPrinter: { ...printerConfig.counterPrinter, paperWidth: 80 },
                          })
                        }
                        className={`p-2 rounded-lg border text-xs font-bold transition-all text-center ${printerConfig.counterPrinter.paperWidth === 80
                            ? 'bg-[#3A0A0F] text-white border-[#3A0A0F]'
                            : 'bg-white border-[#EAD8C0] text-[#6B4F48]'
                          }`}
                      >
                        80mm (3-Inch Standard)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPrinterConfig({
                            ...printerConfig,
                            counterPrinter: { ...printerConfig.counterPrinter, paperWidth: 58 },
                          })
                        }
                        className={`p-2 rounded-lg border text-xs font-bold transition-all text-center ${printerConfig.counterPrinter.paperWidth === 58
                            ? 'bg-[#3A0A0F] text-white border-[#3A0A0F]'
                            : 'bg-white border-[#EAD8C0] text-[#6B4F48]'
                          }`}
                      >
                        58mm (2-Inch Compact)
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 sm:pt-6">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={printerConfig.counterPrinter.autoCut}
                        onChange={(e) =>
                          setPrinterConfig({
                            ...printerConfig,
                            counterPrinter: {
                              ...printerConfig.counterPrinter,
                              autoCut: e.target.checked,
                            },
                          })
                        }
                        className="w-4 h-4 text-[#3A0A0F] accent-[#3A0A0F] rounded border-[#EAD8C0]"
                      />
                      <span className="text-xs font-semibold text-[#3A0A0F]">
                        Enable Auto-Cutter (Cut paper after ticket)
                      </span>
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              /* Dual Printers Configuration (2 Separate Printers) */
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Printer 1: Counter / Customer Bill */}
                  <div className="p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0] space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-[#EAD8C0]">
                      <div className="flex items-center gap-1.5">
                        <Receipt className="w-4 h-4 text-[#5B0F1B]" />
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#3A0A0F]">
                          Printer 1: Customer {customerDocument}
                        </h4>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isTestingPrinter !== null}
                        onClick={() => handleTestPrint('counter')}
                        leftIcon={<Printer className="w-3.5 h-3.5" />}
                        className="text-xs font-bold h-7 px-2.5"
                      >
                        {isTestingPrinter === 'counter' ? 'Testing...' : `Test ${customerDocument}`}
                      </Button>
                    </div>

                    <Input
                      label="Counter Printer Name"
                      value={printerConfig.counterPrinter.name}
                      onChange={(e) =>
                        setPrinterConfig({
                          ...printerConfig,
                          counterPrinter: { ...printerConfig.counterPrinter, name: e.target.value },
                        })
                      }
                      placeholder="e.g. Counter Thermal Printer"
                    />

                    {/* Interface */}
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#3A0A0F]">Interface</label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { id: 'network', label: 'LAN/Wi-Fi' },
                          { id: 'usb', label: 'USB' },
                          { id: 'console', label: 'Simulator' },
                        ].map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() =>
                              setPrinterConfig({
                                ...printerConfig,
                                counterPrinter: {
                                  ...printerConfig.counterPrinter,
                                  interfaceType: t.id as any,
                                },
                              })
                            }
                            className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold text-center transition-all ${printerConfig.counterPrinter.interfaceType === t.id
                                ? 'bg-[#3A0A0F] text-white border-[#3A0A0F]'
                                : 'bg-white border-[#EAD8C0] text-[#6B4F48]'
                              }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {printerConfig.counterPrinter.interfaceType === 'network' && (
                      <div className="grid grid-cols-3 gap-2">
                        <div className="col-span-2">
                          <Input
                            label="IP Address"
                            value={printerConfig.counterPrinter.ip}
                            onChange={(e) =>
                              setPrinterConfig({
                                ...printerConfig,
                                counterPrinter: { ...printerConfig.counterPrinter, ip: e.target.value },
                              })
                            }
                            placeholder="192.168.1.100"
                          />
                        </div>
                        <div>
                          <Input
                            label="Port"
                            type="number"
                            value={printerConfig.counterPrinter.port}
                            onChange={(e) =>
                              setPrinterConfig({
                                ...printerConfig,
                                counterPrinter: {
                                  ...printerConfig.counterPrinter,
                                  port: parseInt(e.target.value, 10) || 9100,
                                },
                              })
                            }
                            placeholder="9100"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPrinterConfig({
                              ...printerConfig,
                              counterPrinter: { ...printerConfig.counterPrinter, paperWidth: 80 },
                            })
                          }
                          className={`px-2 py-1 rounded text-[11px] font-bold border ${printerConfig.counterPrinter.paperWidth === 80
                              ? 'bg-[#3A0A0F] text-white border-[#3A0A0F]'
                              : 'bg-white text-[#6B4F48] border-[#EAD8C0]'
                            }`}
                        >
                          80mm
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPrinterConfig({
                              ...printerConfig,
                              counterPrinter: { ...printerConfig.counterPrinter, paperWidth: 58 },
                            })
                          }
                          className={`px-2 py-1 rounded text-[11px] font-bold border ${printerConfig.counterPrinter.paperWidth === 58
                              ? 'bg-[#3A0A0F] text-white border-[#3A0A0F]'
                              : 'bg-white text-[#6B4F48] border-[#EAD8C0]'
                            }`}
                        >
                          58mm
                        </button>
                      </div>

                      <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={printerConfig.counterPrinter.autoCut}
                          onChange={(e) =>
                            setPrinterConfig({
                              ...printerConfig,
                              counterPrinter: {
                                ...printerConfig.counterPrinter,
                                autoCut: e.target.checked,
                              },
                            })
                          }
                          className="w-3.5 h-3.5 text-[#3A0A0F] accent-[#3A0A0F] rounded"
                        />
                        <span className="text-[11px] font-medium text-[#3A0A0F]">Auto-Cut</span>
                      </label>
                    </div>
                  </div>

                  {/* Printer 2: Kitchen KOT Printer */}
                  <div className="p-4 rounded-2xl bg-[#FAF4F2] border border-[#EAD8C0] space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-[#EAD8C0]">
                      <div className="flex items-center gap-1.5">
                        <Flame className="w-4 h-4 text-[#8C232C]" />
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#3A0A0F]">
                          Printer 2: Kitchen KOT Tickets
                        </h4>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isTestingPrinter !== null}
                        onClick={() => handleTestPrint('kitchen')}
                        leftIcon={<Printer className="w-3.5 h-3.5" />}
                        className="text-xs font-bold h-7 px-2.5"
                      >
                        {isTestingPrinter === 'kitchen' ? 'Testing...' : 'Test KOT'}
                      </Button>
                    </div>

                    <Input
                      label="Kitchen Printer Name"
                      value={printerConfig.kitchenPrinter.name}
                      onChange={(e) =>
                        setPrinterConfig({
                          ...printerConfig,
                          kitchenPrinter: { ...printerConfig.kitchenPrinter, name: e.target.value },
                        })
                      }
                      placeholder="e.g. Kitchen KOT Printer"
                    />

                    {/* Interface */}
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#3A0A0F]">Interface</label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { id: 'network', label: 'LAN/Wi-Fi' },
                          { id: 'usb', label: 'USB' },
                          { id: 'console', label: 'Simulator' },
                        ].map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() =>
                              setPrinterConfig({
                                ...printerConfig,
                                kitchenPrinter: {
                                  ...printerConfig.kitchenPrinter,
                                  interfaceType: t.id as any,
                                },
                              })
                            }
                            className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold text-center transition-all ${printerConfig.kitchenPrinter.interfaceType === t.id
                                ? 'bg-[#3A0A0F] text-white border-[#3A0A0F]'
                                : 'bg-white border-[#EAD8C0] text-[#6B4F48]'
                              }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {printerConfig.kitchenPrinter.interfaceType === 'network' && (
                      <div className="grid grid-cols-3 gap-2">
                        <div className="col-span-2">
                          <Input
                            label="IP Address"
                            value={printerConfig.kitchenPrinter.ip}
                            onChange={(e) =>
                              setPrinterConfig({
                                ...printerConfig,
                                kitchenPrinter: { ...printerConfig.kitchenPrinter, ip: e.target.value },
                              })
                            }
                            placeholder="192.168.1.101"
                          />
                        </div>
                        <div>
                          <Input
                            label="Port"
                            type="number"
                            value={printerConfig.kitchenPrinter.port}
                            onChange={(e) =>
                              setPrinterConfig({
                                ...printerConfig,
                                kitchenPrinter: {
                                  ...printerConfig.kitchenPrinter,
                                  port: parseInt(e.target.value, 10) || 9100,
                                },
                              })
                            }
                            placeholder="9100"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPrinterConfig({
                              ...printerConfig,
                              kitchenPrinter: { ...printerConfig.kitchenPrinter, paperWidth: 80 },
                            })
                          }
                          className={`px-2 py-1 rounded text-[11px] font-bold border ${printerConfig.kitchenPrinter.paperWidth === 80
                              ? 'bg-[#3A0A0F] text-white border-[#3A0A0F]'
                              : 'bg-white text-[#6B4F48] border-[#EAD8C0]'
                            }`}
                        >
                          80mm
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPrinterConfig({
                              ...printerConfig,
                              kitchenPrinter: { ...printerConfig.kitchenPrinter, paperWidth: 58 },
                            })
                          }
                          className={`px-2 py-1 rounded text-[11px] font-bold border ${printerConfig.kitchenPrinter.paperWidth === 58
                              ? 'bg-[#3A0A0F] text-white border-[#3A0A0F]'
                              : 'bg-white text-[#6B4F48] border-[#EAD8C0]'
                            }`}
                        >
                          58mm
                        </button>
                      </div>

                      <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={printerConfig.kitchenPrinter.autoCut}
                          onChange={(e) =>
                            setPrinterConfig({
                              ...printerConfig,
                              kitchenPrinter: {
                                ...printerConfig.kitchenPrinter,
                                autoCut: e.target.checked,
                              },
                            })
                          }
                          className="w-3.5 h-3.5 text-[#3A0A0F] accent-[#3A0A0F] rounded"
                        />
                        <span className="text-[11px] font-medium text-[#3A0A0F]">Auto-Cut</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Simultaneous test button */}
                <div className="flex justify-end pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isTestingPrinter !== null}
                    onClick={() => handleTestPrint('all')}
                    leftIcon={<Printer className="w-4 h-4" />}
                    className="font-bold text-xs"
                  >
                    {isTestingPrinter === 'all' ? 'Testing Both Printers...' : 'Test Both Printers'}
                  </Button>
                </div>
              </div>
            )}

            {/* Printing Behavior & Triggers */}
            <div className="p-4 rounded-2xl bg-white border border-[#EAD8C0] space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#3A0A0F]">
                Automated Printing Rules
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printerConfig.autoPrintReceipt}
                    onChange={(e) =>
                      setPrinterConfig({ ...printerConfig, autoPrintReceipt: e.target.checked })
                    }
                    className="mt-0.5 w-4 h-4 text-[#3A0A0F] accent-[#3A0A0F] rounded border-[#EAD8C0]"
                  />
                  <div>
                    <span className="font-bold text-[#3A0A0F]">Auto-print Customer {customerDocument}</span>
                    <p className="text-[#6B4F48] text-[11px]">
                      Prints one customer {customerDocument.toLowerCase()} with ordered items and payment details when an order is confirmed.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printerConfig.autoPrintKOT}
                    onChange={(e) =>
                      setPrinterConfig({ ...printerConfig, autoPrintKOT: e.target.checked })
                    }
                    className="mt-0.5 w-4 h-4 text-[#3A0A0F] accent-[#3A0A0F] rounded border-[#EAD8C0]"
                  />
                  <div>
                    <span className="font-bold text-[#3A0A0F]">Auto-print Kitchen KOT</span>
                    <p className="text-[#6B4F48] text-[11px]">
                      Automatically prints ticket to kitchen as soon as order is confirmed.
                    </p>
                  </div>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <Button type="submit" isLoading={savePrinter.isPending} disabled={!savedPrinter}
                leftIcon={<Save className="h-4 w-4" />}>
                Save Printer Settings
              </Button>
            </div>

            {/* Step-by-Step Instructions Collapsible */}
            <div className="rounded-2xl border border-[#EAD8C0] overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setShowSetupGuide(!showSetupGuide)}
                className="w-full p-4 text-left flex items-center justify-between bg-[#FAF4F2] hover:bg-[#FDF6EC] transition-colors"
              >
                <div className="flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-[#5B0F1B]" />
                  <span className="font-bold text-sm text-[#3A0A0F]">
                    How to Connect Your Printer in 4 Easy Steps
                  </span>
                </div>
                <div className="flex items-center gap-1 text-xs text-[#5B0F1B] font-bold">
                  <span>{showSetupGuide ? 'Hide Instructions' : 'View Instructions'}</span>
                  {showSetupGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </div>
              </button>

              {showSetupGuide && (
                <div className="p-4 space-y-4 text-xs text-[#3A0A0F] bg-white border-t border-[#EAD8C0]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Step 1 */}
                    <div className="p-3 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] space-y-1">
                      <div className="flex items-center gap-2 font-bold text-sm text-[#5B0F1B]">
                        <span className="w-5 h-5 rounded-full bg-[#3A0A0F] text-white flex items-center justify-center text-xs">1</span>
                        <span>Start the branch agent</span>
                      </div>
                      <p className="text-[11px] text-[#6B4F48] leading-relaxed">
                        Run the paired Print Agent on the branch computer. Connect USB directly to that computer, or connect the network printer to a network the agent can reach.
                      </p>
                    </div>

                    {/* Step 2 */}
                    <div className="p-3 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] space-y-1">
                      <div className="flex items-center gap-2 font-bold text-sm text-[#5B0F1B]">
                        <span className="w-5 h-5 rounded-full bg-[#3A0A0F] text-white flex items-center justify-center text-xs">2</span>
                        <span>Select the connection</span>
                      </div>
                      <p className="text-[11px] text-[#6B4F48] leading-relaxed">
                        For USB, select Find USB printers. For LAN or Wi-Fi, use the IP and raw printing port from the printer configuration sheet. Select Simulator to preview receipts on the agent computer.
                      </p>
                    </div>

                    {/* Step 3 */}
                    <div className="p-3 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] space-y-1">
                      <div className="flex items-center gap-2 font-bold text-sm text-[#5B0F1B]">
                        <span className="w-5 h-5 rounded-full bg-[#3A0A0F] text-white flex items-center justify-center text-xs">3</span>
                        <span>Choose paper and routing</span>
                      </div>
                      <p className="text-[11px] text-[#6B4F48] leading-relaxed">
                        Choose one or two printers, select the paper width on each device and enable the cutter if fitted. Use Check printer connection before testing.
                      </p>
                    </div>

                    {/* Step 4 */}
                    <div className="p-3 rounded-xl bg-[#FAF4F2] border border-[#EAD8C0] space-y-1">
                      <div className="flex items-center gap-2 font-bold text-sm text-[#5B0F1B]">
                        <span className="w-5 h-5 rounded-full bg-[#3A0A0F] text-white flex items-center justify-center text-xs">4</span>
                        <span>Run Test Print</span>
                      </div>
                      <p className="text-[11px] text-[#6B4F48] leading-relaxed">
                        Click the <strong>&ldquo;Test Print Slip&rdquo;</strong> button above. Check the paper or simulator preview, then click <strong>Save Printer Settings</strong>.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Hardware Features & Buying Guide Checklist */}
            <div className="rounded-2xl border border-[#EAD8C0] overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setShowFeaturesGuide(!showFeaturesGuide)}
                className="w-full p-4 text-left flex items-center justify-between bg-[#FAF4F2] hover:bg-[#FDF6EC] transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#5B0F1B]" />
                  <span className="font-bold text-sm text-[#3A0A0F]">
                    What Features Should Your Thermal Printer Have? (Compatibility Checklist)
                  </span>
                </div>
                <div className="flex items-center gap-1 text-xs text-[#5B0F1B] font-bold">
                  <span>{showFeaturesGuide ? 'Hide Checklist' : 'View Checklist'}</span>
                  {showFeaturesGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </div>
              </button>

              {showFeaturesGuide && (
                <div className="p-4 space-y-3 text-xs text-[#3A0A0F] bg-white border-t border-[#EAD8C0]">
                  <p className="text-xs text-[#6B4F48]">
                    Check the specifications for your exact printer model.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl border border-[#EAD8C0] bg-[#FAF4F2]/60">
                      <span className="font-bold text-[#3A0A0F] block mb-0.5">1. ESC/POS Protocol Support</span>
                      <p className="text-[11px] text-[#6B4F48]">
                        The printer needs ESC/POS command support. Direct USB also needs a printer-class interface and driver access on the agent computer.
                      </p>
                    </div>

                    <div className="p-3 rounded-xl border border-[#EAD8C0] bg-[#FAF4F2]/60">
                      <span className="font-bold text-[#3A0A0F] block mb-0.5">2. Network LAN (Ethernet) or Wi-Fi</span>
                      <p className="text-[11px] text-[#6B4F48]">
                        Ethernet RJ-45 or Wi-Fi 2.4GHz is highly recommended because any tablet, phone, or computer can print wirelessly without being physically tethered.
                      </p>
                    </div>

                    <div className="p-3 rounded-xl border border-[#EAD8C0] bg-[#FAF4F2]/60">
                      <span className="font-bold text-[#3A0A0F] block mb-0.5">3. Port 9100 RAW Socket</span>
                      <p className="text-[11px] text-[#6B4F48]">
                        Direct RAW TCP socket communication without requiring proprietary cloud printer subscriptions or recurring fees.
                      </p>
                    </div>

                    <div className="p-3 rounded-xl border border-[#EAD8C0] bg-[#FAF4F2]/60">
                      <span className="font-bold text-[#3A0A0F] block mb-0.5">4. Auto-Cutter (Guillotine)</span>
                      <p className="text-[11px] text-[#6B4F48]">
                        Recommended for high-speed operation. Automatically cuts customer bills and chef tickets neatly without tearing paper.
                      </p>
                    </div>

                    <div className="p-3 rounded-xl border border-[#EAD8C0] bg-[#FAF4F2]/60">
                      <span className="font-bold text-[#3A0A0F] block mb-0.5">5. 80mm or 58mm Direct Thermal Paper</span>
                      <p className="text-[11px] text-[#6B4F48]">
                        Direct thermal paper rolls. Requires no ink, toner, or ribbon cartridges. (80mm standard recommended for full items &amp; add-ons).
                      </p>
                    </div>

                    <div className="p-3 rounded-xl border border-[#EAD8C0] bg-[#FAF4F2]/60">
                      <span className="font-bold text-[#3A0A0F] block mb-0.5">Model verification</span>
                      <p className="text-[11px] text-[#6B4F48]">
                        Verify character support, cutter operation and paper width with a test slip on your own device.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </CardBody>
        </Card>
        </fieldset>
        {printerQuery.isError && <Button type="button" variant="outline" onClick={() => printerQuery.refetch()}>
          Reload printer settings
        </Button>}
      </form>

      {/* Fixed Bottom Save Box - Stuck flush to the very bottom of the screen, matching setting cards width & styling */}
      <div className="fixed bottom-0 left-0 lg:left-64 right-0 px-4 sm:px-6 lg:px-8 pointer-events-none z-30">
        <div className="max-w-4xl w-full pointer-events-auto bg-[#FDF6EC]/95 backdrop-blur-md border-t border-x border-[#EAD8C0] rounded-t-2xl p-4 sm:px-6 sm:py-4 shadow-[0_-4px_20px_rgba(58,10,15,0.08)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#5B0F1B] shrink-0" />
            <p className="text-xs text-[#6B4F48]">
              <span className="font-bold text-[#3A0A0F]">Business Settings:</span>
              <span className="hidden sm:inline"> Click &ldquo;Save All Settings&rdquo; to apply your changes across POS &amp; Mobile QR ordering.</span>
              <span className="sm:hidden"> Tap Save to apply changes.</span>
            </p>
          </div>
          <div className="flex items-center justify-end shrink-0">
            <Button
              type="submit"
              form="settings-form"
              variant="primary"
              size="lg"
              isLoading={updateMutation.isPending}
              leftIcon={<Save className="w-5 h-5" />}
              className="font-bold shadow-lg shadow-[#3A0A0F]/25 px-6 sm:px-8 text-sm sm:text-base whitespace-nowrap"
            >
              Save All Settings
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsPage;
