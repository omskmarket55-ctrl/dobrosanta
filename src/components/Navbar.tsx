'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, X, User as UserIcon, Shield, LogOut } from 'lucide-react';
import { Logo } from './Logo';

interface NavUser {
  id: string;
  firstName: string;
  lastName: string;
  role: string;
}

const NAV_ITEMS = [
  { href: '/how-it-works', label: 'Как это работает' },
  { href: '/corporate', label: 'Для компаний' },
  { href: '/charity', label: 'Помощь животным' },
  { href: '/guides', label: 'Гиды' },
  { href: '/rules', label: 'Правила' },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<NavUser | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    let mounted = true;
    fetch('/api/me')
      .then((r) => r.json())
      .then((d) => {
        if (mounted) setUser(d.user ?? null);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [pathname]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setMobileOpen(false);
    router.push('/');
    router.refresh();
  };

  const isAdmin = user && ['MODERATOR', 'FINANCE', 'SUPERADMIN'].includes(user.role);

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link href="/" aria-label="ДоброСанта — на главную" onClick={() => setMobileOpen(false)}>
          <Logo size={38} />
        </Link>

        <nav className="nav-links nav-links-desktop" aria-label="Основная навигация">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-link ${active ? 'nav-link-active' : ''}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="nav-links nav-links-desktop">
          {user ? (
            <>
              {isAdmin && (
                <Link href="/admin" className="btn btn-ghost btn-sm">
                  <Shield size={16} />
                  Админка
                </Link>
              )}
              <Link href="/account" className="btn btn-primary btn-sm">
                <UserIcon size={16} />
                {user.firstName}
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="btn btn-ghost btn-sm"
                aria-label="Выйти из аккаунта"
                title="Выйти"
              >
                <LogOut size={16} />
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm">
                Войти
              </Link>
              <Link href="/register" className="btn btn-primary btn-sm">
                Загадать подарок
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="btn btn-ghost btn-sm mobile-menu-btn"
          aria-label={mobileOpen ? 'Закрыть меню' : 'Открыть меню'}
          onClick={() => setMobileOpen((v) => !v)}
        >
          {mobileOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {mobileOpen && (
        <div
          style={{
            borderTop: '1px solid var(--color-border)',
            background: 'var(--color-snow)',
            padding: '16px 24px 24px',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="nav-link"
                onClick={() => setMobileOpen(false)}
              >
                {item.label}
              </Link>
            ))}
            <div style={{ height: 1, background: 'var(--color-border)', margin: '8px 0' }} />
            {user ? (
              <>
                <Link
                  href="/account"
                  className="btn btn-primary"
                  onClick={() => setMobileOpen(false)}
                >
                  <UserIcon size={16} />
                  Личный кабинет ({user.firstName})
                </Link>
                {isAdmin && (
                  <Link
                    href="/admin"
                    className="btn btn-secondary"
                    onClick={() => setMobileOpen(false)}
                  >
                    <Shield size={16} />
                    Панель администратора
                  </Link>
                )}
                <button type="button" onClick={handleLogout} className="btn btn-ghost">
                  Выйти
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="btn btn-secondary"
                  onClick={() => setMobileOpen(false)}
                >
                  Войти
                </Link>
                <Link
                  href="/register"
                  className="btn btn-primary"
                  onClick={() => setMobileOpen(false)}
                >
                  Загадать подарок
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
