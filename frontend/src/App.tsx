import { useTerminalActivity } from '@/hooks/useTerminalActivity';
import { useQuery } from '@tanstack/react-query';
import publicApi from '@/api/public';
import Spinner from '@/components/ui/Spinner';
import React from 'react';
import { Routes, Route, Navigate, useSearchParams, useParams } from 'react-router-dom';

import { preloadPage, staffPage } from '@/lib/pageLoading';

// Layouts
const AdminLayout = React.lazy(() => import('@/components/layout/AdminLayout'));
const POSLayout = React.lazy(() => import('@/components/layout/POSLayout'));
const SuperAdminLayout = React.lazy(() => import('@/components/layout/SuperAdminLayout'));
const SaaSLayout = React.lazy(() => import('@/components/layout/SaaSLayout'));

// Auth Pages
const LoginPage = React.lazy(() => import('@/pages/LoginPage'));

// SaaS Owner Pages
const SaaSDashboardPage = staffPage('/saas-owner', () => import('@/pages/saas/SaaSDashboardPage'));
const SaaSBusinessesPage = staffPage('/saas-owner/businesses', () => import('@/pages/saas/SaaSBusinessesPage'));
const SaaSSubscriptionsPage = staffPage('/saas-owner/subscriptions', () => import('@/pages/saas/SaaSSubscriptionsPage'));
const SaaSPaymentsPage = staffPage('/saas-owner/payments', () => import('@/pages/saas/SaaSPaymentsPage'));

// Super Admin Pages
const SuperAdminDashboardPage = staffPage('/super-admin', () => import('@/pages/super-admin/SuperAdminDashboardPage'));
const SuperAdminBranchesPage = staffPage('/super-admin/branches', () => import('@/pages/super-admin/SuperAdminBranchesPage'));
const SuperAdminAdminsPage = staffPage('/super-admin/admins', () => import('@/pages/super-admin/SuperAdminAdminsPage'));
const SuperAdminReportsPage = staffPage('/super-admin/reports', () => import('@/pages/super-admin/SuperAdminReportsPage'));

// POS & Staff Pages
const POSPage = staffPage('/pos', () => import('@/pages/pos/POSPage'));
const TableManagementPage = staffPage('/table-management', () => import('@/pages/pos/TableManagementPage'));
const MobileOrdersPage = staffPage('/mobile-orders', () => import('@/pages/mobile-orders/MobileOrdersPage'));
const PickupDisplay = React.lazy(() => import('@/pages/customer/PickupDisplay'));
const KitchenPage = staffPage('/kitchen', () => import('@/pages/kitchen/KitchenPage'));

// Admin Pages
const DashboardPage = staffPage('/admin', () => import('@/pages/admin/DashboardPage'));
const CategoriesPage = staffPage('/admin/categories', () => import('@/pages/admin/CategoriesPage'));
const MenuItemsPage = staffPage('/admin/items', () => import('@/pages/admin/MenuItemsPage'));
const TablesPage = staffPage('/admin/tables', () => import('@/pages/admin/TablesPage'));
const OrdersPage = staffPage('/admin/orders', () => import('@/pages/admin/OrdersPage'));
const ReportsPage = staffPage('/admin/reports', () => import('@/pages/admin/ReportsPage'));
const UsersPage = staffPage('/admin/users', () => import('@/pages/admin/UsersPage'));
const SettingsPage = staffPage('/admin/settings', () => import('@/pages/admin/SettingsPage'));

// Customer Flow
const CustomerOrderRouter = React.lazy(() => import('@/pages/customer/CustomerOrderRouter'));
const CustomerMenuPage = React.lazy(() => import('@/pages/customer/CustomerMenuPage'));
const CustomerCartPage = React.lazy(() => import('@/pages/customer/CustomerCartPage'));
const OrderTypeSelectPage = React.lazy(() => import('@/pages/customer/OrderTypeSelectPage'));
const CustomerDetailsPage = React.lazy(() => import('@/pages/customer/CustomerDetailsPage'));
const PaymentSelectPage = React.lazy(() => import('@/pages/customer/PaymentSelectPage'));
const OrderConfirmationPage = React.lazy(() => import('@/pages/customer/OrderConfirmationPage'));

const PhonePeCheckoutPage = React.lazy(() => import('@/pages/customer/PhonePeCheckoutPage'));
import ScrollToTop from '@/components/common/ScrollToTop';

import useAuth from '@/hooks/useAuth';
import { useLocation } from 'react-router-dom';

const RootRedirect: React.FC = () => {
  const { user, isAuthenticated } = useAuth();
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role === 'SAAS_OWNER') return <Navigate to="/saas-owner" replace />;
  if (user.role === 'SUPER_ADMIN') return <Navigate to="/super-admin" replace />;
  if (user.role === 'ADMIN') return <Navigate to="/admin" replace />;
  if (user.role === 'KITCHEN_STAFF') return <Navigate to="/kitchen" replace />;
  return <Navigate to="/pos" replace />;
};

const QrRedirect: React.FC = () => {
  const [searchParams] = useSearchParams();
  const qr = searchParams.get('qr') || searchParams.get('token');
  if (qr) {
    return <Navigate to={`/order/t/${qr}`} replace />;
  }
  return <Navigate to="/" replace />;
};

interface ProtectedRouteProps {
  allowedRoles?: string[];
  children: React.ReactNode;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ allowedRoles, children }) => {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    if (user.role === 'SAAS_OWNER') return <Navigate to="/saas-owner" replace />;
    if (user.role === 'SUPER_ADMIN') return <Navigate to="/super-admin" replace />;
    if (user.role === 'CASHIER' || user.role === 'SUPERVISOR') return <Navigate to="/pos" replace />;
    if (user.role === 'KITCHEN_STAFF') return <Navigate to="/kitchen" replace />;
    return <Navigate to="/admin" replace />;
  }

  return <>{children}</>;
};

const LegacyConfirmationRedirect: React.FC = () => {
  const { orderId } = useParams<{ orderId: string }>();
  const { data, isLoading } = useQuery({
    queryKey: ['publicOrderStatus', orderId],
    queryFn: () => publicApi.getOrderStatus(orderId!),
    enabled: !!orderId,
  });
  if (isLoading) return <Spinner label="Loading order..." />;
  if (!data?.qrTokenId) return <p>Order unavailable.</p>;
  return <Navigate to={`/order/t/${data.qrTokenId}/confirmation/${orderId}`} replace />;
};

export const App: React.FC = () => {
  useTerminalActivity();
  const { pathname } = useLocation();
  // Start the page download alongside its layout on direct entry.
  React.useEffect(() => {
    if (/^\/order\/t\/[^/]+\/?$/.test(pathname)) {
      void import('@/pages/customer/CustomerMenuPage').catch(() => {});
    } else {
      preloadPage(pathname);
    }
  }, [pathname]);
  return (
    <>
      <ScrollToTop />
      <React.Suspense fallback={<Spinner label="Loading page…" />}>
      <Routes>
      {/* Root redirect based on role */}
      <Route path="/" element={<RootRedirect />} />

      {/* QR Query Redirect */}
      <Route path="/order" element={<QrRedirect />} />
      <Route path="/order/main" element={<Navigate to="/order/t/main" replace />} />

      {/* PhonePe UPI Simulation Checkout */}
      <Route path="/checkout/pay" element={<PhonePeCheckoutPage />} />
      <Route path="/order/confirmation/:orderId" element={<LegacyConfirmationRedirect />} />
      <Route path="/order/:orderId/status" element={<LegacyConfirmationRedirect />} />

      <Route path="/pickup/:token" element={<PickupDisplay />} />

      {/* Login */}
      <Route path="/login" element={<LoginPage />} />

      {/* Customer QR Ordering Routes (Public) */}
      <Route path="/order/t/:qrToken" element={<CustomerOrderRouter />}>
        <Route index element={<CustomerMenuPage />} />
        <Route path="cart" element={<CustomerCartPage />} />
        <Route path="order-type" element={<OrderTypeSelectPage />} />
        <Route path="details" element={<CustomerDetailsPage />} />
        <Route path="payment" element={<PaymentSelectPage />} />
        <Route path="confirmation/:orderId" element={<OrderConfirmationPage />} />
      </Route>

      {/* Staff Counter POS (Protected: Cashier, Admin & Kitchen) */}
      <Route
        element={
          <ProtectedRoute allowedRoles={['ADMIN', 'SUPERVISOR', 'CASHIER', 'KITCHEN_STAFF']}>
            <POSLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/pos" element={<ProtectedRoute allowedRoles={['ADMIN', 'SUPERVISOR', 'CASHIER']}><POSPage /></ProtectedRoute>} />
        <Route path="/mobile-orders" element={<ProtectedRoute allowedRoles={['ADMIN', 'SUPERVISOR', 'CASHIER']}><MobileOrdersPage /></ProtectedRoute>} />
        <Route path="/table-management" element={<ProtectedRoute allowedRoles={['ADMIN', 'SUPERVISOR', 'CASHIER']}><TableManagementPage /></ProtectedRoute>} />
        <Route path="/kitchen" element={<ProtectedRoute allowedRoles={['ADMIN', 'SUPERVISOR', 'KITCHEN_STAFF']}><KitchenPage /></ProtectedRoute>} />
      </Route>

      {/* SaaS Owner Platform Master (Protected: SaaS Owner Only) */}
      <Route
        path="/saas-owner"
        element={
          <ProtectedRoute allowedRoles={['SAAS_OWNER']}>
            <SaaSLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<SaaSDashboardPage />} />
        <Route path="businesses" element={<SaaSBusinessesPage />} />
        <Route path="subscriptions" element={<SaaSSubscriptionsPage />} />
        <Route path="payments" element={<SaaSPaymentsPage />} />
      </Route>

      {/* Super Admin Multi-Branch Management (Protected: Super Admin Only) */}
      <Route
        path="/super-admin"
        element={
          <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
            <SuperAdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<SuperAdminDashboardPage />} />
        <Route path="branches" element={<SuperAdminBranchesPage />} />
        <Route path="admins" element={<SuperAdminAdminsPage />} />
        <Route path="reports" element={<SuperAdminReportsPage />} />
      </Route>

      {/* Admin Management (Protected: Admin Only) */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']}>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="categories" element={<CategoriesPage />} />
        <Route path="items" element={<MenuItemsPage />} />
        <Route path="tables" element={<TablesPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      {/* Catch-all Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </React.Suspense>
    </>
  );
};

export default App;
