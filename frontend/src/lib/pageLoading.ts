import { lazy, type ComponentType, type SyntheticEvent } from 'react';

type PageLoader = () => Promise<{ default: ComponentType }>;
const pages = new Map<string, PageLoader>();

// Only preload the JS/CSS. ProtectedRoute and the mounted screen still own
// authorization and all data requests, including branch-specific queries.
export function staffPage(path: string, load: PageLoader) {
  pages.set(path, load);
  return lazy(load);
}

export function preloadPage(pathname: string) {
  const load = pages.get(pathname.replace(/\/$/, ''));
  // A speculative download failure must not interrupt the current screen.
  if (load) void load().catch(() => {});
}

export function preloadLink(event: SyntheticEvent<HTMLAnchorElement>) {
  preloadPage(event.currentTarget.pathname);
}
