import Spinner from '@/components/ui/Spinner';
import { preloadLink } from '@/lib/pageLoading';
import React, { useState, useEffect, useRef } from 'react';
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  CreditCard,
  Receipt,
  Bell,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  CheckCircle2,
  ChevronRight,
  Wifi,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import useAuth from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import saasOwnerApi from '@/api/saas-owner';

export const SaaSLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);

  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // Fetch notifications
  const { data: notifData } = useQuery({
    queryKey: ['saasOwner', 'notifications'],
    queryFn: saasOwnerApi.getNotifications,
    refetchInterval: 30 * 1000,
  });

  const alerts = notifData?.alerts || [];
  const urgentCount = alerts.filter(
    (n) => n.type === 'EXPIRED' || n.type === 'EXPIRING_SOON'
  ).length;

  // Close notifications on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        notificationRef.current &&
        !notificationRef.current.contains(event.target as Node)
      ) {
        setNotificationsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navItems = [
    { name: 'Overview', href: '/saas-owner', icon: LayoutDashboard },
    { name: 'Businesses & Branches', href: '/saas-owner/businesses', icon: Building2 },
    { name: 'Subscriptions', href: '/saas-owner/subscriptions', icon: CreditCard },
    { name: 'Payment History', href: '/saas-owner/payments', icon: Receipt },
  ];

  return (
    <div className="flex h-screen bg-[#F8EFE6] text-[#3A0A0F] overflow-hidden font-sans">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/60 lg:hidden backdrop-blur-sm"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* SaaS Owner Sidebar - Consistent Burgundy Palette */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-68 bg-[#2A060A] text-white flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0 lg:static lg:inset-0 shadow-2xl border-r border-[#420A10]',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Brand header */}
        <div className="flex items-center gap-3 px-5 h-16 border-b border-[#420A10] shrink-0 bg-[#220407]">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#7A1B28] to-[#420A10] border border-[#8E2231]/60 flex items-center justify-center text-white font-bold shadow-md">
            <ShieldCheck className="w-5 h-5 text-amber-300" />
          </div>
          <div className="overflow-hidden flex-1">
            <div className="flex items-center gap-1.5">
              <h1 className="font-black text-sm tracking-wide text-white truncate">
                SaaS Provider
              </h1>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-amber-400 text-[#2A060A]">
                Platform
              </span>
            </div>
            <p className="text-[11px] text-white/70 font-semibold tracking-wide truncate">
              Master Admin Console
            </p>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-white/70 hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation items */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
          <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-white/60">
            Platform Operations
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.href;
            return (
              <NavLink
                onPointerEnter={preloadLink}
                onFocus={preloadLink}
                key={item.name}
                to={item.href}
                end={item.href === '/saas-owner'}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  'flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold tracking-wide transition-all group',
                  isActive
                    ? 'bg-[#EAD8C0] text-[#3A0A0F] shadow-sm'
                    : 'text-white/80 hover:bg-[#3D0A11] hover:text-white'
                )}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    className={cn(
                      'w-4 h-4 shrink-0 transition-transform group-hover:scale-110',
                      isActive ? 'text-[#3A0A0F]' : 'text-amber-200/80 group-hover:text-amber-200'
                    )}
                  />
                  <span>{item.name}</span>
                </div>
                {isActive && <ChevronRight className="w-4 h-4 text-[#3A0A0F] opacity-70" />}
              </NavLink>
            );
          })}
        </nav>

        {/* User profile footer */}
        <div className="p-4 border-t border-[#420A10] bg-[#1E0306] shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-500 to-amber-300 border border-amber-200/50 flex items-center justify-center text-xs font-black text-[#2A060A] shrink-0">
                P
              </div>
              <div className="overflow-hidden text-left">
                <p className="text-xs font-bold text-white truncate">
                  {user?.name || 'SaaS Owner'}
                </p>
                <p className="text-[10px] text-amber-300 font-bold font-mono tracking-wide truncate">
                  SOFTWARE PROVIDER
                </p>
              </div>
            </div>
            <button
              onClick={() => logout()}
              title="Logout"
              className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-[#3A0A0F] transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#F8EFE6]">
        {/* Top Header - Matches Admin & Super Admin */}
        <header className="h-16 bg-[#F8EFE6] border-b border-[#EAD8C0] px-4 sm:px-6 flex items-center justify-between shrink-0 z-20">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#3A0A0F] hover:bg-[#EAD8C0]/40"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h2 className="text-lg font-black text-[#3A0A0F] tracking-tight">
                SaaS Provider Console
              </h2>
              <p className="text-xs text-[#7A5B51] font-semibold -mt-0.5 hidden sm:block">
                Client Organizations, Branch Quotas & Subscriptions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Notifications Menu */}
            <div className="relative" ref={notificationRef}>
              <button
                type="button"
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                className="relative p-2 rounded-xl bg-[#FAF4F2] hover:bg-white text-[#3A0A0F] border border-[#D5C2B1] transition-colors cursor-pointer"
                title="Subscription Alerts"
              >
                <Bell className="w-4 h-4 text-[#5B0F1B]" />
                {urgentCount > 0 && (
                  <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-600 text-white animate-pulse">
                    {urgentCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-88 max-h-[440px] bg-white border border-[#EAD8C0] rounded-2xl shadow-2xl z-50 flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
                  <div className="p-3.5 border-b border-gray-100 flex items-center justify-between bg-[#FAF4F2]">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-[#5B0F1B]" />
                      <h3 className="text-xs font-bold text-[#3A0A0F] uppercase tracking-wider">
                        Subscription Alerts ({alerts.length})
                      </h3>
                    </div>
                    {urgentCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                        {urgentCount} Attention
                      </span>
                    )}
                  </div>

                  <div className="overflow-y-auto max-h-[340px] p-2 space-y-2">
                    {alerts.length === 0 ? (
                      <div className="py-6 text-center text-xs text-gray-500">
                        <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto mb-1.5 opacity-80" />
                        All client subscriptions are healthy.
                      </div>
                    ) : (
                      alerts.map((notif, idx) => (
                        <div
                          key={`${notif.businessId}-${idx}`}
                          className={cn(
                            'p-3 rounded-xl border text-xs flex flex-col gap-1',
                            notif.type === 'EXPIRED'
                              ? 'bg-rose-50 border-rose-200 text-rose-900'
                              : 'bg-amber-50 border-amber-200 text-amber-900'
                          )}
                        >
                          <div className="flex items-center justify-between font-bold">
                            <span className="truncate">{notif.businessName}</span>
                            <span
                              className={cn(
                                'text-[10px] px-1.5 py-0.2 rounded font-bold uppercase',
                                notif.type === 'EXPIRED'
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-amber-400 text-slate-900'
                              )}
                            >
                              {notif.type === 'EXPIRED'
                                ? 'Expired'
                                : `${notif.daysRemaining}d left`}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-600">
                            {notif.message}
                          </p>
                          <div className="mt-1 flex items-center justify-between text-[10px] text-gray-500 pt-1 border-t border-gray-200/60">
                            <span>Plan: {notif.plan}</span>
                            <button
                              onClick={() => {
                                setNotificationsOpen(false);
                                navigate('/saas-owner/subscriptions');
                              }}
                              className="text-[#5B0F1B] hover:underline font-bold cursor-pointer"
                            >
                              Renew Plan
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Live Status Pill */}
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#DDF0E4] text-[#1F5A34] border border-[#BCE1C7]">
              <Wifi className="w-3.5 h-3.5 text-[#1F5A34]" />
              <span>Provider Engine Active</span>
            </div>
          </div>
        </header>

        {/* Scrollable page content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-[#F8EFE6]">
          <React.Suspense fallback={<Spinner label="Loading page…" />}>
            <Outlet />
          </React.Suspense>
        </main>
      </div>
    </div>
  );
};

export default SaaSLayout;
