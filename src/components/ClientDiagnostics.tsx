'use client';
import { useEffect } from 'react';
import { alreadyReported, reportClientError } from '@/lib/client-diagnostics';
import { pageOperation } from '@/lib/technical-error-contract';
export default function ClientDiagnostics() {
  useEffect(() => {
    const error = (event: ErrorEvent) => {
      if (!event.error || alreadyReported(event.error)) return;
      if (event.filename) { try { const url = new URL(event.filename); if (url.origin !== location.origin || !url.pathname.startsWith('/_next/')) return; } catch { return; } }
      void reportClientError(pageOperation(location.pathname), 'CLIENT_RUNTIME', event.error);
    };
    const rejection = (event: PromiseRejectionEvent) => {
      if (alreadyReported(event.reason) || event.reason?.name === 'AbortError') return;
      void reportClientError(pageOperation(location.pathname), 'CLIENT_RUNTIME', event.reason);
    };
    window.addEventListener('error', error); window.addEventListener('unhandledrejection', rejection);
    return () => { window.removeEventListener('error', error); window.removeEventListener('unhandledrejection', rejection); };
  }, []);
  return null;
}
