import '@/lib/cryptoPolyfill';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';

import App from './App';
import ErrorBoundary from '@/components/ui/ErrorBoundary';
import { queryClient } from '@/lib/queryClient';
import './index.css';

if (import.meta.env.DEV) {
  const showError = (message: string) => {
    let panel = document.getElementById('debug-error');
    if (!panel) {
      panel = document.createElement('pre');
      panel.id = 'debug-error';
      panel.className = 'fixed inset-x-0 top-0 z-[999999] bg-red-50 p-4 text-xs text-red-800 whitespace-pre-wrap';
      document.body.appendChild(panel);
    }
    panel.append(document.createTextNode(message + '\n'));
  };
  window.addEventListener('error', event => showError(event.message));
  window.addEventListener('unhandledrejection', event => showError(String(event.reason?.message ?? event.reason)));
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3500,
            style: {
              background: '#0f172a',
              color: '#ffffff',
              fontSize: '13px',
              borderRadius: '12px',
              padding: '12px 16px',
            },
            success: {
              iconTheme: {
                primary: '#10b981',
                secondary: '#ffffff',
              },
            },
          }}
        />
      </BrowserRouter>
    </QueryClientProvider>
  </ErrorBoundary>
</React.StrictMode>
);
