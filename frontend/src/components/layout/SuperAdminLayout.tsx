import Spinner from '@/components/ui/Spinner';
import { preloadLink } from '@/lib/pageLoading';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Outlet, NavLink, useLocation } from 'react-router-dom';
import {
  Building2,
  Users,
  BarChart3,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
  Wifi,
  WifiOff,
  Store,
  ShieldCheck,
  CreditCard,
  AlertTriangle,
  Mail,
  Phone,
  Copy,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import useAuth from '@/hooks/useAuth';
import { httpPolling } from '@/store/socket';
import { useApiConnection } from '@/hooks/useApiConnection';
import { useQuery } from '@tanstack/react-query';
import superAdminApi from '@/api/super-admin';
import { BranchSummary } from '@/types';
import toast from 'react-hot-toast';

export const SuperAdminLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);

  const { user, logout } = useAuth();
  const location = useLocation();
  const isConnected = useApiConnection();

  // Fetch branches for branch statistics
  const { data: branches = [] } = useQuery<BranchSummary[]>({
    queryKey: ['superAdmin', 'branches'],
    queryFn: superAdminApi.getBranches,
    staleTime: 60 * 1000,
  });

  // Fetch subscription info
  const { data: subData } = useQuery({
    queryKey: ['superAdmin', 'subscription'],
    queryFn: superAdminApi.getSubscription,
    refetchInterval: 60 * 1000,
  });

  const navigationItems = [
    { name: 'Executive Overview', href: '/super-admin', icon: LayoutDashboard },
    { name: 'Manage Branches', href: '/super-admin/branches', icon: Building2 },
    { name: 'Branch Admins', href: '/super-admin/admins', icon: Users },
    { name: 'Analytics & Reports', href: '/super-admin/reports', icon: BarChart3 },
  ];

  return (
    <div className="flex h-screen bg-[#F8EFE6] overflow-hidden font-sans">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/60 lg:hidden backdrop-blur-sm"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Super Admin Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-68 bg-[#2A060A] text-white flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0 lg:static lg:inset-0 shadow-2xl border-r border-[#420A10]',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Brand header */}
        <div className="flex items-center gap-3 px-5 h-16 border-b border-[#420A10] shrink-0 bg-[#220407]">
          <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center text-white/90 shadow-sm">
            <ShieldCheck className="w-5 h-5 text-white/90" />
          </div>
          <div className="overflow-hidden flex-1">
            <div className="flex items-center gap-1.5">
              <h1 className="font-bold text-sm tracking-wide text-white truncate">
                Restaurant HQ
              </h1>
              <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold uppercase tracking-wider bg-white/10 text-white/80 border border-white/10">
                Super Admin
              </span>
            </div>
            <p className="text-[11px] text-white/50 font-medium tracking-wide truncate">Multi-Branch Operations</p>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-white/60 hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Branch Overview Card */}
        <div className="p-2.5 sm:p-3 mx-3 my-2.5 rounded-xl bg-white/5 border border-white/10 text-xs">
          <div className="flex items-center justify-between text-white/70 text-[11px] font-semibold">
            <span className="flex items-center gap-1.5">
              <Store className="w-3.5 h-3.5 text-white/60" />
              <span>Branch Overview</span>
            </span>
            <span className="px-1.5 py-0.5 rounded bg-white/10 text-white/90 text-[10px] font-medium border border-white/10">
              {branches.length} Branches
            </span>
          </div>
        </div>

        {/* Navigation items */}
        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
          <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/50">
            Headquarters Control
          </div>
          {navigationItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.href;
            return (
              <NavLink
                onPointerEnter={preloadLink}
                onFocus={preloadLink}
                key={item.name}
                to={item.href}
                end={item.href === '/super-admin'}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  'flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold tracking-wide transition-all group',
                  isActive
                    ? 'bg-[#EAD8C0] text-[#3A0A0F] shadow-sm font-bold'
                    : 'text-white/80 hover:bg-white/5 hover:text-white'
                )}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    className={cn(
                      'w-4 h-4 shrink-0 transition-transform stroke-[2.2] group-hover:scale-105',
                      isActive ? 'text-[#3A0A0F]' : 'text-white/60 group-hover:text-white'
                    )}
                  />
                  <span>{item.name}</span>
                </div>
              </NavLink>
            );
          })}
        </nav>

        {/* Subscription Info Card */}
        <div className="p-3 mx-3 my-2 rounded-xl bg-white/5 border border-white/10 text-xs">
          <div className="flex items-center justify-between text-white/60 text-[11px] font-medium mb-1.5">
            <span className="flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-white/60" />
              <span>Subscription</span>
            </span>
            <span className="px-1.5 py-0.2 rounded text-[10px] font-medium uppercase bg-white/10 text-white/80 border border-white/10">
              {subData?.plan || 'Standard'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-white/70">
            <span>Branch Limit:</span>
            <span className="font-semibold text-white/90">
              {branches.length} / {subData?.maxBranches ?? 1}
            </span>
          </div>
          <div className="flex items-center justify-between text-[10px] text-white/50 mt-0.5">
            <span>Validity:</span>
            <span className="text-white/80 font-medium">
              {subData?.status === 'EXPIRED'
                ? 'Expired'
                : subData?.daysRemaining !== null
                ? `${subData?.daysRemaining}d remaining`
                : 'Active'}
            </span>
          </div>
          <button
            onClick={() => setShowContactModal(true)}
            className="w-full mt-2 py-1 px-2 text-[10px] font-medium text-center rounded-lg bg-white/10 hover:bg-white/15 text-white/80 hover:text-white border border-white/10 transition-colors cursor-pointer"
          >
            Subscription Details
          </button>
        </div>

        {/* User profile footer */}
        <div className="p-3.5 border-t border-[#420A10] bg-[#1E0306] shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-white/15 border border-white/10 flex items-center justify-center text-xs font-bold text-white shrink-0">
                {user?.name?.charAt(0).toUpperCase() || 'S'}
              </div>
              <div className="overflow-hidden text-left">
                <p className="text-xs font-bold text-white truncate">{user?.name || 'Company Owner'}</p>
                <p className="text-[10px] text-white/50 font-semibold tracking-wider uppercase truncate">
                  SUPER ADMIN
                </p>
              </div>
            </div>
            <button
              onClick={() => logout()}
              title="Logout"
              className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#F8EFE6]">
        {/* Top Header */}
        <header className="h-16 bg-[#F8EFE6] border-b border-[#EAD8C0] px-4 sm:px-6 flex items-center justify-between shrink-0 z-20">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#3A0A0F] hover:bg-[#EAD8C0]/40"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:block">
              <h2 className="text-lg font-black text-[#3A0A0F] tracking-tight">
                Super Admin Portal
              </h2>
              <p className="text-xs text-[#7A5B51] font-semibold -mt-0.5">
                Multi-Branch Management & Consolidated Performance
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Subscription Status Pill */}
            {subData && (
              <button
                type="button"
                onClick={() => setShowContactModal(true)}
                className={cn(
                  'hidden md:flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer',
                  subData.status === 'EXPIRED'
                    ? 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100'
                    : subData.daysRemaining !== null && subData.daysRemaining <= 7
                    ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                    : 'bg-[#FAF4F2] text-[#3A0A0F] border-[#D5C2B1] hover:bg-[#EAD8C0]'
                )}
                title="Click to view subscription details and provider contact info"
              >
                <CreditCard className="w-3.5 h-3.5 text-[#5B0F1B]" />
                <span>{subData.plan}</span>
                <span className="opacity-40">•</span>
                <span>
                  {subData.status === 'EXPIRED'
                    ? 'Expired'
                    : subData.daysRemaining !== null
                    ? `${subData.daysRemaining}d left`
                    : 'Active'}
                </span>
              </button>
            )}

            {/* Live Socket Status */}
            <div
              className={`hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                isConnected
                  ? 'bg-[#DDF0E4] text-[#1F5A34] border-[#BCE1C7]'
                  : 'bg-[#FAF4F2] text-[#9B1C1C] border-[#EAD8C0]'
              }`}
            >
              {isConnected ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-[#1F5A34]" />
                  <span>{httpPolling ? 'Online' : 'Realtime'}</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-[#9B1C1C]" />
                  <span>Offline</span>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Subscription Expired / Approaching Expiry Banners */}
        {subData?.status === 'EXPIRED' || (subData?.daysRemaining !== null && (subData?.daysRemaining ?? 1) <= 0) ? (
          <div className="bg-red-600 text-white px-4 py-3 text-xs sm:text-sm font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-md shrink-0 border-b border-red-700">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-white animate-pulse" />
              <span>
                <strong>Subscription Expired:</strong> Your software license expired on{' '}
                {subData?.endDate ? new Date(subData.endDate).toLocaleDateString() : 'recent date'}.
                Your business data remains safe and preserved. Contact your software provider for renewal to maintain uninterrupted multi-branch operations.
              </span>
            </div>
            <button
              onClick={() => setShowContactModal(true)}
              className="px-3.5 py-1.5 bg-white text-red-700 font-bold rounded-lg text-xs hover:bg-red-50 transition-colors shrink-0 shadow-sm cursor-pointer self-start sm:self-auto"
            >
              Contact Provider to Renew
            </button>
          </div>
        ) : subData?.daysRemaining !== null && (subData?.daysRemaining ?? 10) <= 7 ? (
          <div className="bg-amber-500 text-slate-900 px-4 py-2.5 text-xs sm:text-sm font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-sm shrink-0 border-b border-amber-600">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-slate-900" />
              <span>
                <strong>Subscription Renewal Notice:</strong> Your {subData?.plan} plan will expire in{' '}
                <span className="underline font-black">{subData?.daysRemaining} day{(subData?.daysRemaining ?? 0) === 1 ? '' : 's'}</span>{' '}
                ({subData?.endDate ? new Date(subData.endDate).toLocaleDateString() : ''}).
                Reach out to your software provider to ensure uninterrupted branch operations.
              </span>
            </div>
            <button
              onClick={() => setShowContactModal(true)}
              className="px-3 py-1 bg-slate-950 text-amber-300 font-bold rounded-lg text-xs hover:bg-black transition-colors shrink-0 cursor-pointer self-start sm:self-auto"
            >
              Contact Provider
            </button>
          </div>
        ) : null}

        {/* Scrollable page content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-[#F8EFE6]">
          <React.Suspense fallback={<Spinner label="Loading page…" />}>
            <Outlet />
          </React.Suspense>
        </main>
      </div>

      {/* Subscription & Provider Details Modal */}
      {showContactModal && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-100 text-[#3A0A0F] relative animate-in zoom-in-95 my-auto">
            <button
              onClick={() => setShowContactModal(false)}
              className="absolute right-4 top-4 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-800">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-gray-900">Subscription & Software Provider</h3>
                <p className="text-xs text-gray-500">Official license and plan renewal info</p>
              </div>
            </div>

            <div className="space-y-3 bg-[#FAF4F2] p-4 rounded-2xl border border-[#EAD8C0] text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-[#EAD8C0]/60">
                <span className="text-gray-500 font-medium">Current Plan:</span>
                <span className="font-bold text-[#5B0F1B] px-2 py-0.5 rounded bg-white border border-[#EAD8C0]">
                  {subData?.plan || 'ENTERPRISE'}
                </span>
              </div>
              <div className="flex items-center justify-between pb-2 border-b border-[#EAD8C0]/60">
                <span className="text-gray-500 font-medium">Branch Limit:</span>
                <span className="font-bold text-gray-800">
                  {branches.length} of {subData?.maxBranches ?? 1} branches active
                </span>
              </div>
              <div className="flex items-center justify-between pb-2 border-b border-[#EAD8C0]/60">
                <span className="text-gray-500 font-medium">Subscription Status:</span>
                <span
                  className={cn(
                    'font-bold px-2 py-0.5 rounded text-[11px]',
                    subData?.status === 'EXPIRED'
                      ? 'bg-red-100 text-red-700'
                      : 'bg-emerald-100 text-emerald-800'
                  )}
                >
                  {subData?.status || 'ACTIVE'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-medium">Expiry Date:</span>
                <span className="font-bold text-gray-800">
                  {subData?.endDate
                    ? new Date(subData.endDate).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })
                    : 'Unlimited / Never'}
                  {subData?.daysRemaining !== null && (
                    <span className="ml-1 text-[11px] text-gray-500">
                      ({subData?.daysRemaining} days left)
                    </span>
                  )}
                </span>
              </div>
            </div>

            <div className="mt-5 space-y-3">
              <p className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                Software Provider Contact Details:
              </p>

              <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50 border border-gray-200">
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <Mail className="w-4 h-4 text-[#5B0F1B] shrink-0" />
                  <div className="truncate">
                    <p className="text-[10px] text-gray-400 font-medium">Official Provider Support</p>
                    <p className="text-xs font-bold text-gray-800 truncate">
                      {subData?.providerContactEmail || 'support@posplatform.com'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(subData?.providerContactEmail || 'support@posplatform.com');
                    toast.success('Email copied to clipboard');
                  }}
                  className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-500 transition-colors"
                  title="Copy email"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50 border border-gray-200">
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <Phone className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div className="truncate">
                    <p className="text-[10px] text-gray-400 font-medium">Direct Provider Phone</p>
                    <p className="text-xs font-bold text-gray-800 truncate">
                      {subData?.providerContactPhone || '+91 9876543210'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(subData?.providerContactPhone || '+91 9876543210');
                    toast.success('Phone copied to clipboard');
                  }}
                  className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-500 transition-colors"
                  title="Copy phone number"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="mt-5 text-[11px] text-gray-500 leading-relaxed bg-amber-50 p-3 rounded-xl border border-amber-200">
              💡 <strong>Notice:</strong> To increase your allowed branch quota or extend your subscription plan, contact your provider via phone or email. All your existing data, orders, and branch configurations are permanently safe.
            </div>

            <button
              onClick={() => setShowContactModal(false)}
              className="w-full mt-5 py-2.5 rounded-xl bg-[#5B0F1B] text-white font-bold text-xs hover:bg-[#7A1B28] transition-colors"
            >
              Close
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default SuperAdminLayout;
