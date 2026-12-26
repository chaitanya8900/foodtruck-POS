import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Store, Lock, Mail, Eye, EyeOff } from 'lucide-react';
import toast from 'react-hot-toast';

import authApi, { loginErrorMessage } from '@/api/auth';
import useAuthStore from '@/store/auth';
import { UserRole } from '@/types';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';

const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(4, 'Password must be at least 4 characters'),
});

type LoginFormData = z.infer<typeof loginSchema>;

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, user, isAuthenticated } = useAuthStore();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  React.useEffect(() => {
    if (isAuthenticated && user) {
      const from = (location.state as any)?.from?.pathname;
      if (from) {
        navigate(from, { replace: true });
        return;
      }
      if (user.role === UserRole.SAAS_OWNER) navigate('/saas-owner', { replace: true });
      else if (user.role === UserRole.SUPER_ADMIN) navigate('/super-admin', { replace: true });
      else if (user.role === UserRole.ADMIN) navigate('/admin', { replace: true });
      else if (user.role === UserRole.KITCHEN_STAFF) navigate('/kitchen', { replace: true });
      else navigate('/pos', { replace: true });
    }
  }, [isAuthenticated, user, navigate, location]);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const [filling, setFilling] = useState(false);
  const quickFill = async (email: string) => {
    setFilling(true);
    setServerError(null);
    try {
      const { readDemoPassword } = await import('@/lib/demoAccounts');
      const password = await readDemoPassword(email);
      setShowPassword(false);
      setValue('email', email, { shouldValidate: true });
      setValue('password', password, { shouldValidate: true });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setValue('password', '');
      setServerError('Could not read this account. Select the role again and choose Restaurant-POS-Owner.txt.');
    } finally {
      setFilling(false);
    }
  };

  const onSubmit = async (data: LoginFormData) => {
    setServerError(null);
    try {
      const response = await authApi.login(data);
      login(response.user, response.business);
      toast.success(`Welcome back, ${response.user.name}!`);

      // Determine redirect location
      const from = (location.state as any)?.from?.pathname;
      if (from) {
        navigate(from, { replace: true });
        return;
      }

      switch (response.user.role) {
        case UserRole.SAAS_OWNER:
          navigate('/saas-owner', { replace: true });
          break;
        case UserRole.SUPER_ADMIN:
          navigate('/super-admin', { replace: true });
          break;
        case UserRole.ADMIN:
          navigate('/admin', { replace: true });
          break;
        case UserRole.KITCHEN_STAFF:
          navigate('/kitchen', { replace: true });
          break;
        case UserRole.CASHIER:
        default:
          navigate('/pos', { replace: true });
          break;
      }
    } catch (err) {
      const msg = loginErrorMessage(err);
      setServerError(msg);
      toast.error(msg);
    }
  };

  return (
    <div className="min-h-screen bg-[#3A0A0F] flex flex-col items-center justify-center p-4 relative overflow-hidden font-sans">
      {/* Background Subtle Warm Gradient Blobs */}
      <div className="absolute top-1/4 -left-20 w-80 h-80 bg-[#5B0F1B]/50 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-20 w-80 h-80 bg-[#EAD8C0]/15 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-[#FDF6EC] rounded-3xl shadow-2xl p-8 sm:p-10 border border-[#EAD8C0] z-10">
        {/* Brand Header */}
        <div className="text-center space-y-2 mb-8">
          <div className="w-14 h-14 rounded-2xl bg-[#3A0A0F] text-white flex items-center justify-center mx-auto shadow-xl shadow-[#3A0A0F]/30">
            <Store className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-black text-[#3A0A0F] tracking-tight">Restaurant POS</h1>
          <p className="text-xs text-[#6B4F48]">
            Sign in to access counter terminal & management
          </p>
        </div>

        {/* Server Error Alert */}
        {serverError && (
          <div className="mb-6 p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
            {serverError}
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <Input
            label="Staff Email"
            type="email"
            placeholder="staff@restaurant.com"
            leftIcon={<Mail className="w-4 h-4 text-[#6B4F48]" />}
            error={errors.email?.message}
            {...register('email')}
          />

          <div className="relative">
            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              placeholder="••••••••"
              leftIcon={<Lock className="w-4 h-4 text-[#6B4F48]" />}
              rightIcon={
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-[#6B4F48] hover:text-[#3A0A0F] focus:outline-none pointer-events-auto"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              }
              error={errors.password?.message}
              {...register('password')}
            />
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            isLoading={isSubmitting}
            disabled={filling || isSubmitting}
            className="w-full font-bold shadow-lg shadow-[#3A0A0F]/20 text-base mt-2"
          >
            Sign In to Terminal
          </Button>
        </form>

        {/* Quick Demo Credentials */}
        {import.meta.env.DEV && typeof window !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) && (
        <div className="mt-5 pt-4 border-t border-[#EAD8C0]">
          <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2 text-center">
            Quick Fill Demo Accounts
          </p>
          <p className="mb-2 text-center text-[11px] text-[#6B4F48]">
            Choose a role. If prompted, select <strong>Restaurant-POS-Owner.txt</strong> from your home folder.
          </p>
          <fieldset disabled={filling || isSubmitting} className="space-y-2">
            <button
              type="button"
              onClick={() => quickFill('saasowner@posplatform.com')}
              className="w-full p-2.5 rounded-xl bg-[#FAF4F2] hover:bg-[#EAD8C0] border border-[#D5C2B1] text-[#3A0A0F] font-bold text-left transition-colors flex items-center justify-between"
            >
              <div>
                <span className="flex items-center gap-1.5 text-xs text-[#3A0A0F]">
                  <span>🛡️</span>
                  <span>SaaS Owner (Software Provider)</span>
                </span>
                <span className="block text-[10px] font-normal text-[#7A5B51] mt-0.5">
                  Platform Admin • Branch limits & client subscriptions
                </span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded font-bold bg-[#EAD8C0] text-[#3A0A0F] border border-[#D5C2B1]">
                Provider
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => quickFill('superadmin@foodtruck.com')}
                className="p-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-[#2A060A] font-bold text-left transition-colors"
              >
                👑 Super Admin
                <span className="block text-[10px] font-normal text-amber-900 mt-0.5">Company Owner</span>
              </button>
              <button
                type="button"
                onClick={() => quickFill('admin@foodtruck.com')}
                className="p-2.5 rounded-xl bg-[#FAF4F2] hover:bg-[#EAD8C0] border border-[#EAD8C0] text-[#3A0A0F] font-bold text-left transition-colors"
              >
                🏬 Branch Admin
                <span className="block text-[10px] font-normal text-gray-500 mt-0.5">Madhapur Branch</span>
              </button>
              <button
                type="button"
                onClick={() => quickFill('branch2@foodtruck.com')}
                className="p-2.5 rounded-xl bg-[#FAF4F2] hover:bg-[#EAD8C0] border border-[#EAD8C0] font-bold text-left"
              >
                Branch 2 Admin
              </button>
            </div>
          </fieldset>
          <button type="button" disabled={filling || isSubmitting} className="block mx-auto mt-2 text-[11px] text-[#6B4F48] underline"
            onClick={async () => {
              const { forgetAccounts } = await import('@/lib/demoAccounts');
              await forgetAccounts();
              setValue('password', '');
              toast.success('File disconnected. Choose a role to select another file.');
            }}>
            Disconnect local file
          </button>
        </div>
        )}

        {/* Footer info */}
        <div className="mt-8 text-center text-[11px] text-[#6B4F48] border-t border-[#EAD8C0] pt-4">
          Restaurant POS & QR Self-Ordering Platform
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
