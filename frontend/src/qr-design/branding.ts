import type { RestrictionViewProps } from './RestrictionView';
import { createContext, useContext, type ComponentType } from 'react';
import type { MenuViewProps } from './MenuView';
import type { ModifierViewProps } from './ModifierView';
import type { CartViewProps } from './CartView';
import type { ServiceViewProps } from './ServiceView';
import type { PaymentViewProps } from './PaymentView';
import type { DetailsViewProps } from './DetailsView';
import type { ConfirmationViewProps } from './ConfirmationView';
import type { ShellViewProps } from './ShellView';
import type { NavbarProps } from './Navbar';

export interface QrBrand {
  theme: string;
  restrictionView?: ComponentType<RestrictionViewProps>;
  logoUrl?: string;
  className?: string;
  menuView?: ComponentType<MenuViewProps>;
  modifierView?: ComponentType<ModifierViewProps>;
  cartView?: ComponentType<CartViewProps>;
  serviceView?: ComponentType<ServiceViewProps>;
  paymentView?: ComponentType<PaymentViewProps>;
  detailsView?: ComponentType<DetailsViewProps>;
  confirmationView?: ComponentType<ConfirmationViewProps>;
  shellView?: ComponentType<ShellViewProps>;
  navbar?: ComponentType<NavbarProps>;
}

export interface BranchDesign extends QrBrand {
  branchIds: readonly string[];
}

export const QrDesignContext = createContext<QrBrand | undefined>(undefined);
export const useQrDesign = () => useContext(QrDesignContext);

export function indexDesigns(designs: readonly BranchDesign[]) {
  const index = new Map<string, BranchDesign>();
  for (const design of designs) {
    for (const id of design.branchIds) {
      const key = id.trim().toLowerCase();
      if (!key || index.has(key)) throw new Error(`Invalid or duplicate QR design assignment: ${id}`);
      index.set(key, design);
    }
  }
  return index;
}

const designs = import.meta.glob<BranchDesign>('./branches/*/design.ts', { eager: true, import: 'default' });
const branches = indexDesigns(Object.values(designs));

export function getQrBrand(branchId?: string) {
  return branchId ? branches.get(branchId.toLowerCase()) : undefined;
}
