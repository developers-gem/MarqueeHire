'use client';
/** CMS client providers: data cache (TanStack Query), session, toasts/dialogs. */
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './lib/auth.jsx';
import { UiProvider } from './components/ui/index.jsx';

export function AdminProviders({ children }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: (n, e) => n < 1 && ![401, 403, 404].includes(e?.response?.status) } } }));
  return (
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <UiProvider>{children}</UiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
