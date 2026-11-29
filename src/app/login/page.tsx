'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { LogIn, AlertCircle, Sparkles } from 'lucide-react';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get('next') ?? '/account';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const performLogin = async (loginEmail: string, loginPass: string, redirect = nextUrl) => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Ошибка входа');
        return;
      }
      router.push(redirect);
      router.refresh();
    } catch {
      setError('Сетевая ошибка');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLogin(email, password);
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
              <label htmlFor="login-email">Email</label>
              <input
                id="login-email"
                className="input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.ru"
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
            <Link href="/register" style={{ color: 'var(--color-pine)', fontWeight: 700 }}>
              Зарегистрироваться
            </Link>
          </p>

          {/* Staging / Demo quick-login panel */}
          <div
            style={{
              marginTop: 24,
              paddingTop: 20,
              borderTop: '1px solid var(--color-border)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
                color: 'var(--color-ink-subtle)',
                marginBottom: 10,
              }}
            >
              <Sparkles size={14} color="#C49B54" />
              Быстрый вход для проверки (Sandbox)
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={loading}
                onClick={() => performLogin('anna@dobrosanta.local', 'DobroSanta2026!', '/account')}
              >
                Участник (Анна Снегирёва)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={loading}
                onClick={() => performLogin('organizer@dobrosanta.local', 'DobroSanta2026!', '/account')}
              >
                Организатор компании (Студия Север)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={loading}
                onClick={() => performLogin('admin@dobrosanta.local', 'DobroSanta2026!', '/admin')}
              >
                Суперадмин (Жеребьёвка и модерация)
              </button>
            </div>
          </div>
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
