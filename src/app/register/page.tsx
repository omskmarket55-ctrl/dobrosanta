'use client';

import { friendlyRequestError, monitoredFetch, responseJson } from '@/lib/client-diagnostics';

import React, { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { localReturnPath } from '@/lib/return-path';
import { Gift, CheckCircle2, AlertCircle } from 'lucide-react';

const fetch = monitoredFetch('/register');

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = localReturnPath(searchParams.get('next'), '');
  const inviteToken = nextUrl.match(/^\/join\/([a-zA-Z0-9_-]+)$/)?.[1];
  const [corporateResult, setCorporateResult] = useState<{ login: string; gameId: string } | null>(null);
  const isCorporate = nextUrl.startsWith('/corporate/new');
  const tierSlug = searchParams.get('tier');

  const [form, setForm] = useState({
    lastName: '',
    firstName: '',
    middleName: '',
    email: '',
    phone: '+7',
    password: '',
    consentPdn: false,
    consentRules: false,
    consentAge18: false,
    consentMarketing: false,
  });

  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [otpCode, setOtpCode] = useState('');
  const [sandboxHint, setSandboxHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [resendAvailableAt, setResendAvailableAt] = useState(0);
  const [resendSeconds, setResendSeconds] = useState(0);

  const startResendCountdown = (seconds = 60) => {
    const delay = Number.isFinite(seconds) ? Math.max(1, Math.ceil(seconds)) : 60;
    setResendSeconds(delay);
    setResendAvailableAt(Date.now() + delay * 1000);
  };

  useEffect(() => {
    if (step !== 'otp' || !resendAvailableAt) return;
    const update = () => setResendSeconds(Math.max(0, Math.ceil((resendAvailableAt - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [step, resendAvailableAt]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(inviteToken ? '/api/auth/register-corporate' : '/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, ...(inviteToken ? { inviteToken } : {}) }),
      });
      const data = await responseJson(res, '/register');
      if (!res.ok) {
        setError(friendlyRequestError(data, 'Ошибка регистрации'));
        return;
      }
      if (inviteToken) { setCorporateResult(data); return; }
      if (data.sandboxOtpCode) {
        setSandboxHint(data.sandboxOtpCode);
      }
      setCodeSent(data.otpSent !== false);
      if (data.otpSent === false) setError(data.otpDeliveryError ?? 'Аккаунт создан, но письмо с кодом не удалось отправить. Запросите новый код через минуту.');
      startResendCountdown(data.retryAfterSeconds ?? 60);
      setStep('otp');
    } catch {
      setError('Сетевая ошибка. Попробуйте ещё раз.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: otpCode }),
      });
      const data = await responseJson(res, '/register');
      if (!res.ok) {
        setError(friendlyRequestError(data, 'Неверный код'));
        return;
      }
      const target = nextUrl || (tierSlug ? `/account?tier=${encodeURIComponent(tierSlug)}` : '/account');
      router.push(target);
      router.refresh();
    } catch {
      setError('Ошибка проверки кода');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (loading || resendSeconds > 0) return;
    setError(null);
    setLoading(true);
    setResending(true);
    try {
      const res = await fetch('/api/auth/resend-otp', { method: 'POST' });
      const data = await responseJson(res, '/register');
      if (data.retryAfterSeconds) startResendCountdown(data.retryAfterSeconds);
      if (!res.ok) {
        if (res.status === 503) setCodeSent(false);
        setError(friendlyRequestError(data, 'Не удалось отправить код. Попробуйте ещё раз.'));
        return;
      }
      if (data.alreadyVerified) {
        router.push(nextUrl || (tierSlug ? `/account?tier=${encodeURIComponent(tierSlug)}` : '/account'));
        router.refresh();
        return;
      }
      setCodeSent(true);
      setOtpCode('');
      setSandboxHint(data.sandboxOtpCode ?? null);
      startResendCountdown(data.retryAfterSeconds ?? 60);
    } catch {
      setError('Не удалось запросить новый код. Проверьте соединение и повторите попытку.');
    } finally {
      setResending(false);
      setLoading(false);
    }
  };

  return (
    <div className="section">
      <div className="container" style={{ maxWidth: 560 }}>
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
              <Gift size={26} color="#174D3D" />
            </div>
            <h1 className="h2-section" style={{ fontSize: '1.85rem' }}>
              {corporateResult ? 'Участие в игре компании' : step === 'form' ? (inviteToken ? 'Участие в закрытой игре компании' : isCorporate ? 'Регистрация организатора компании' : 'Регистрация участника') : 'Подтверждение контактов'}
            </h1>
            <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginTop: 6 }}>
              {step === 'form'
                ? (inviteToken ? 'Телефон и email необязательны. Подтверждение контактов для закрытой игры не требуется.' : isCorporate ? 'Создайте аккаунт организатора. Затем сохраните компанию и выставьте счёт в личном кабинете.' : 'Создайте личный кабинет, чтобы загадать новогоднее желание или присоединиться к игре.')
                : 'Введите 6-значный код для допуска к жеребьёвке.'}
            </p>
          </div>

          {error && (
            <div className="alert alert-error" style={{ marginBottom: 18 }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          {corporateResult ? <div className="card-frost" style={{ display: 'grid', gap: 16 }}>
            <strong>Вы зарегистрированы в игре компании</strong>
            <p>Ваш логин для повторного входа: <strong>{corporateResult.login}</strong></p>
            <p>Используйте выбранный при регистрации пароль. Если забудете его, организатор компании сможет выдать новый.</p>
            <button type="button" className="btn btn-primary" onClick={() => router.push(`/account?gameId=${corporateResult.gameId}`)}>Перейти к игре</button>
          </div> : step === 'form' ? (
            <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }}>
              <div className="grid-2" style={{ gap: 12 }}>
                <div className="field">
                  <label htmlFor="reg-lastName">Фамилия *</label>
                  <input
                    id="reg-lastName"
                    className="input"
                    required
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    placeholder="Снегирёва"
                  />
                </div>
                <div className="field">
                  <label htmlFor="reg-firstName">Имя *</label>
                  <input
                    id="reg-firstName"
                    className="input"
                    required
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                    placeholder="Анна"
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="reg-middleName">Отчество (при наличии)</label>
                <input
                  id="reg-middleName"
                  className="input"
                  value={form.middleName}
                  onChange={(e) => setForm({ ...form, middleName: e.target.value })}
                  placeholder="Александровна"
                />
              </div>

              <div className="grid-2" style={{ gap: 12 }}>
                <div className="field">
                  <label htmlFor="reg-phone">Телефон +7 {inviteToken ? '(необязательно)' : '*'}</label>
                  <input
                    id="reg-phone"
                    className="input"
                    required={!inviteToken}
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+7 900 123-45-67"
                  />
                </div>
                <div className="field">
                  <label htmlFor="reg-email">Email {inviteToken ? '(необязательно)' : '*'}</label>
                  <input
                    id="reg-email"
                    className="input"
                    required={!inviteToken}
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="you@example.ru"
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="reg-password">Пароль (от 8 символов) *</label>
                <input
                  id="reg-password"
                  className="input"
                  required
                  minLength={8}
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Надёжный пароль"
                />
              </div>

              <div
                style={{
                  display: 'grid',
                  gap: 10,
                  padding: 16,
                  borderRadius: 14,
                  background: 'var(--color-frost-light)',
                  fontSize: 13,
                }}
              >
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.consentPdn}
                    onChange={(e) => setForm({ ...form, consentPdn: e.target.checked })}
                    required
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    Даю{' '}
                    <Link href="/legal/pdn-consent" style={{ textDecoration: 'underline', color: 'var(--color-pine)' }}>
                      согласие на обработку персональных данных
                    </Link>{' '}
                    и принимаю{' '}
                    <Link href="/legal/privacy" style={{ textDecoration: 'underline', color: 'var(--color-pine)' }}>
                      Политику конфиденциальности
                    </Link>{' '}
                    *
                  </span>
                </label>

                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.consentRules}
                    onChange={(e) => setForm({ ...form, consentRules: e.target.checked })}
                    required
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    Принимаю{' '}
                    <Link href="/rules" style={{ textDecoration: 'underline', color: 'var(--color-pine)' }}>
                      Правила участия и безопасности
                    </Link>{' '}
                    *
                  </span>
                </label>

                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.consentAge18}
                    onChange={(e) => setForm({ ...form, consentAge18: e.target.checked })}
                    required
                    style={{ marginTop: 3 }}
                  />
                  <span>Подтверждаю, что мне исполнилось 18 лет *</span>
                </label>

                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', color: 'var(--color-ink-muted)' }}>
                  <input
                    type="checkbox"
                    checked={form.consentMarketing}
                    onChange={(e) => setForm({ ...form, consentMarketing: e.target.checked })}
                    style={{ marginTop: 3 }}
                  />
                  <span>Согласен получать праздничные новости и напоминания (необязательно)</span>
                </label>
              </div>

              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? 'Создаём аккаунт...' : 'Зарегистрироваться и продолжить'}
              </button>

              <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--color-ink-muted)' }}>
                Уже есть аккаунт?{' '}
                <Link href={`/login?next=${encodeURIComponent(nextUrl || '/account')}`} style={{ color: 'var(--color-pine)', fontWeight: 700 }}>
                  Войти
                </Link>
              </p>
            </form>
          ) : (
            <form className="otp-confirmation" onSubmit={handleVerifyOtp} style={{ display: 'grid', gap: 16 }}>
              {codeSent && <div className="alert alert-info" role="status">
                <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Код подтверждения отправлен на почту <strong>{form.email.trim()}</strong>.</span>
              </div>}
              <p style={{ fontSize: 14, color: 'var(--color-ink-muted)' }}>
                Если код не пришёл, проверьте папку «Спам». Запросить новый код можно через 1 минуту после отправки.
              </p>
              {sandboxHint && (
                <div className="alert alert-info">
                  <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    <strong>Режим разработки (Sandbox OTP):</strong> ваш код подтверждения —{' '}
                    <strong style={{ letterSpacing: '0.12em' }}>{sandboxHint}</strong>
                  </span>
                </div>
              )}

              <div className="field">
                <label htmlFor="otp-code">Код подтверждения (6 цифр)</label>
                <input
                  id="otp-code"
                  className="input"
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  style={{ textAlign: 'center', letterSpacing: '0.25em', fontSize: 20, fontWeight: 700 }}
                />
              </div>

              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading && !resending ? 'Проверяем...' : 'Подтвердить контакты'}
              </button>

              <button type="button" className="btn btn-secondary btn-sm" disabled={loading || resendSeconds > 0} onClick={() => void handleResendOtp()}>
                {resending ? 'Отправляем код...' : resendSeconds > 0 ? `Запросить новый код через ${Math.floor(resendSeconds / 60)}:${String(resendSeconds % 60).padStart(2, '0')}` : 'Запросить новый код'}
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => router.push(nextUrl || '/account')}
              >
                Подтвердить позже (сохранить черновик)
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="section container">Загрузка...</div>}>
      <RegisterForm />
    </Suspense>
  );
}
