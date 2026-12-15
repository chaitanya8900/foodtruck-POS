import type { ComponentType } from 'react';
import type { MenuViewProps } from './MenuView';

export interface QrBrand {
  /** Matches the data-qr-brand selector in theme.css. */
  theme: string;
  /** Imported image or public asset URL. Omit to show the utensils icon. */
  logoUrl?: string;
  menuView?: ComponentType<MenuViewProps>;
}

// Keys are branch UUIDs (public table response: business.id).
const branchBrands: Readonly<Record<string, QrBrand>> = {};

export function getQrBrand(branchId?: string): QrBrand | undefined {
  return branchId ? branchBrands[branchId] : undefined;
}
