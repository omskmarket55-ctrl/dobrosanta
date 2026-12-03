'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { reportClientError } from '@/lib/client-diagnostics';
import { pageOperation } from '@/lib/technical-error-contract';
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [reference, setReference] = useState<string | null>(null);
  useEffect(() => { void reportClientError(pageOperation(location.pathname), 'CLIENT_RENDER', error).then(setReference); }, [error]);
  return <div className="section container"><div className="card" role="alert"><h1 className="h2-section">Не удалось открыть страницу</h1><p style={{ marginTop: 16 }}>Попробуйте загрузить её снова. Если ошибка повторяется, обратитесь в поддержку.</p>{reference && <p style={{ marginTop: 12, overflowWrap: 'anywhere' }}>Номер ошибки: {reference}</p>}<div className="error-page-actions"><button className="btn btn-primary" onClick={reset}>Попробовать снова</button><Link href="/support" className="btn btn-secondary">Поддержка</Link></div></div></div>;
}
