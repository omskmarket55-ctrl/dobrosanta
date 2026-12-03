'use client';

import { friendlyRequestError, monitoredFetch, responseJson } from '@/lib/client-diagnostics';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { localReturnPath } from '@/lib/return-path';
import { LogIn, AlertCircle } from 'lucide-react';

const fetch = monitoredFetch('/login');

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = localReturnPath(searchParams.get('next'));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await responseJson(res, '/login');
      if (!res.ok) {
        setError(friendlyRequestError(data, 'Ошибка входа'));
        return;
      }
      router.push(nextUrl);
      router.refresh();
    } catch {
      setError('Сетевая ошибка');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="section">
      <div className="container" style={{ maxWidth: 480 }}>
        <div className="card">
          <div style={{ textAlign: 'center', marginBottom: 24 }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 16,
                background: 'var(--color-frost)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 12,
              }}
            >
              <LogIn size={24} color="#174D3D" />
            </div>
            <h1 className="h2-section" style={{ fontSize: '1.85rem' }}>Вход в ДоброСанту</h1>
            <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginTop: 6 }}>
              Вернитесь к своему желанию, корпоративной игре или статусу доставки.
            </p>
          </div>

          {error && (
            <div className="alert alert-error" style={{ marginBottom: 16 }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }}>
            <div className="field">
              <label htmlFor="login-email">Email или логин</label>
              <input
                id="login-email"
                className="input"
                type="text"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email или выданный логин"
              />
            </div>

            <div className="field">
              <label htmlFor="login-password">Пароль</label>
              <input
                id="login-password"
                className="input"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Входим...' : 'Войти'}
            </button>
          </form>

          <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--color-ink-muted)', marginTop: 18 }}>
            Ещё нет аккаунта?{' '}
            <Link href={`/register?next=${encodeURIComponent(nextUrl)}`} style={{ color: 'var(--color-pine)', fontWeight: 700 }}>
              Зарегистрироваться
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="section container">Загрузка...</div>}>
      <LoginForm />
    </Suspense>
  );
}
