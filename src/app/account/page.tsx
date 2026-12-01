'use client';

import { PROVIDER_NAMES } from '@/lib/corporate-options';
import React, { useEffect, useState, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Gift,
  Package,
  Bell,
  Building2,
  Heart,
  CheckCircle2,
  AlertCircle,
  Lock,
  Unlock,
  MapPin,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import {
  ASSIGNMENT_STATUS_LABELS,
  PROVIDER_LABELS,
  WISH_STATUS_LABELS,
  formatMskDate,
  formatRubles,
} from '@/lib/format';
import { GiftBoxReveal, ConfettiBurst } from '@/components/GiftBoxReveal';

interface MePayload {
  user: {
    id: string;
    email: string | null;
    phone: string | null;
    login: string | null;
    corporateOnly: boolean;
    firstName: string;
    lastName: string;
    middleName: string | null;
    role: string;
    emailVerifiedAt: string | null;
    phoneVerifiedAt: string | null;
  } | null;
  memberships: Array<{
    id: string;
    gameId: string;
    isOrganizer: boolean;
    game: {
      id: string;
      type: string;
      status: string;
      title: string;
      organization?: { id: string; name: string } | null;
    };
  }>;
  notifications: Array<{
    id: string;
    title: string;
    body: string;
    createdAt: string;
  }>;
  organizations: Array<{
    id: string;
    name: string;
    games: Array<{
      id: string;
      title: string;
      status: string;
      planCodeSnapshot: string | null;
      maxParticipants: number | null;
      _count: { memberships: number };
    }>;
  }>;
  donations: Array<{
    id: string;
    amountKopecks: number;
    status: string;
    createdAt: string;
  }>;
}

interface DashboardPayload {
  serverTime: string;
  game: {
    id: string;
    type: string;
    status: string;
    title: string;
    welcomeText: string | null;
    deliveryMode: string;
    allowedProviders: string[];
    officeAddress: string | null;
    registrationEndsAt: string;
    drawScheduledAt: string;
  };
  budgetTiers: Array<{
    id: string;
    slug: string;
    title: string;
    description: string;
  }>;
  myWish: {
    id: string;
    budgetTierId: string;
    title: string;
    description: string;
    interests: string | null;
    dislikes: string | null;
    productLinks: string[];
    status: string;
    budgetTier: { id: string; title: string; slug: string };
    pickupPoint: {
      city: string;
      region: string;
      provider: string;
      address: string;
      externalId: string | null;
      altAddress: string | null;
    } | null;
  } | null;
  giving: {
    id: string;
    status: string;
    acceptDeadlineAt: string;
    shipDeadlineAt: string;
    pair: { id: string; status: string; holdReason: string | null };
    wish: {
      title: string;
      description: string;
      interests: string | null;
      dislikes: string | null;
      productLinks: string[];
      budgetTier: { title: string };
      pickupPoint: { city: string; region: string; provider: string; address: string } | null;
    };
    giftOrder: { provider: string; maskedOrderRef: string; storageUntil: string | null } | null;
  } | null;
  receiving: {
    id: string;
    status: string;
    canViewPickupSecret: boolean;
    pair: { id: string; status: string; holdReason: string | null };
    giftOrder: { provider: string; estimatedArrival: string | null; storageUntil: string | null } | null;
  } | null;
}

function AccountContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedGameId = searchParams.get('gameId');
  const requestedTierSlug = searchParams.get('tier');

  const [me, setMe] = useState<MePayload | null>(null);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(requestedGameId);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [tab, setTab] = useState<'exchange' | 'notifications' | 'corporate' | 'donations'>('exchange');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Interactive Gift Box reveal & confetti
  const [boxOpened, setBoxOpened] = useState(false);
  const [celebrate, setCelebrate] = useState(false);

  // Inline OTP verification state
  const [otpInput, setOtpInput] = useState('');
  const [otpSandboxHint, setOtpSandboxHint] = useState<string | null>(null);

  // Pickup Secret modal/reveal
  const [pickupReveal, setPickupReveal] = useState<{
    pickupCode: string;
    instructions: string | null;
    storageUntil: string;
    provider: string | null;
  } | null>(null);

  // 4-step Wish Wizard state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [wishForm, setWishForm] = useState({
    budgetTierId: '',
    title: '',
    description: '',
    interests: '',
    dislikes: '',
    link1: '',
    city: '',
    region: '',
    provider: 'OZON',
    address: '',
    externalId: '',
    altAddress: '',
  });

  // Shipping & Arrived forms
  const [shipForm, setShipForm] = useState({
    provider: 'OZON',
    maskedOrderRef: '',
    estimatedArrival: '',
    evidenceNote: '',
  });
  const [arrivedForm, setArrivedForm] = useState({
    storageUntil: '',
    pickupCode: '',
    instructions: '',
    evidenceNote: '',
  });

  const loadMe = useCallback(async () => {
    const res = await fetch('/api/me');
    const data = (await res.json()) as MePayload;
    if (!data.user) {
      router.push('/login?next=/account');
      return;
    }
    setMe(data);

    // Determine active game (either requested, user's first membership, or public game from /api/public/stats)
    if (!selectedGameId) {
      if (data.memberships.length > 0) {
        setSelectedGameId(data.memberships[0].gameId);
      } else if (!data.user.corporateOnly) {
        const statsRes = await fetch('/api/public/stats');
        const stats = await statsRes.json();
        if (stats.publicGame?.id) {
          setSelectedGameId(stats.publicGame.id);
        }
      }
    }
    setLoading(false);
  }, [router, selectedGameId]);

  const loadDashboard = useCallback(
    async (gameId: string) => {
      const res = await fetch(`/api/games/${gameId}/dashboard`);
      if (!res.ok) return;
      const data = (await res.json()) as DashboardPayload;
      setDashboard(data);
      setShipForm(prev => ({ ...prev, provider: data.giving?.wish.pickupPoint?.provider ?? data.game.allowedProviders[0] }));

      if (data.giving && data.giving.status !== 'ASSIGNED') {
        setBoxOpened(true);
      }

      if (data.myWish) {
        setWishForm({
          budgetTierId: data.myWish.budgetTierId,
          title: data.myWish.title,
          description: data.myWish.description,
          interests: data.myWish.interests ?? '',
          dislikes: data.myWish.dislikes ?? '',
          link1: data.myWish.productLinks[0] ?? '',
          city: data.myWish.pickupPoint?.city ?? '',
          region: data.myWish.pickupPoint?.region ?? '',
          provider: data.myWish.pickupPoint?.provider ?? data.game.allowedProviders[0],
          address: data.myWish.pickupPoint?.address ?? '',
          externalId: data.myWish.pickupPoint?.externalId ?? '',
          altAddress: data.myWish.pickupPoint?.altAddress ?? '',
        });
      } else if (data.budgetTiers.length > 0) {
        const preselected = data.budgetTiers.find((t) => t.slug === requestedTierSlug);
        setWishForm((prev) => ({
          ...prev,
          budgetTierId: preselected?.id ?? data.budgetTiers[0].id,
          provider: data.game.allowedProviders[0],
          city: data.game.allowedProviders[0] === 'CORPORATE_OFFLINE' ? 'Офис' : '',
          region: data.game.allowedProviders[0] === 'CORPORATE_OFFLINE' ? 'Компания' : '',
          address: data.game.allowedProviders[0] === 'CORPORATE_OFFLINE' ? data.game.officeAddress || 'Офис компании' : '',
        }));
      }
    },
    [requestedTierSlug],
  );

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  useEffect(() => {
    if (selectedGameId) {
      loadDashboard(selectedGameId);
    }
  }, [selectedGameId, loadDashboard]);

  const handleSaveWish = async (saveAsDraft = false) => {
    if (!selectedGameId) return;
    setMessage(null);
    const productLinks = wishForm.link1.trim() ? [wishForm.link1.trim()] : [];
    const res = await fetch(`/api/games/${selectedGameId}/wish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        budgetTierId: wishForm.budgetTierId,
        title: wishForm.title,
        description: wishForm.description,
        interests: wishForm.interests,
        dislikes: wishForm.dislikes,
        productLinks,
        saveAsDraft,
        pickupPoint: wishForm.address || wishForm.provider === 'CORPORATE_OFFLINE'
          ? {
              city: wishForm.city,
              region: wishForm.region,
              provider: wishForm.provider,
              address: wishForm.address,
              externalId: wishForm.externalId,
              altAddress: wishForm.altAddress,
            }
          : undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: 'error', text: data.error ?? 'Не удалось сохранить желание' });
      return;
    }
    setMessage({ type: 'success', text: data.notice ?? 'Желание сохранено!' });
    setWizardOpen(false);
    await loadDashboard(selectedGameId);
    await loadMe();
  };

  const handleAssignmentAction = async (assignmentId: string, body: Record<string, unknown>) => {
    setMessage(null);
    const res = await fetch(`/api/assignments/${assignmentId}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: 'error', text: data.error ?? 'Ошибка обновления статуса' });
      return;
    }
    if (body.action === 'received') {
      setCelebrate(true);
      window.setTimeout(() => setCelebrate(false), 1800);
    }
    setMessage({
      type: 'success',
      text: data.message ?? 'Статус успешно обновлён!',
    });
    if (selectedGameId) await loadDashboard(selectedGameId);
  };

  const handleRevealPickupSecret = async (assignmentId: string) => {
    setMessage(null);
    const res = await fetch(`/api/assignments/${assignmentId}/pickup`);
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: 'error', text: data.error ?? 'Данные выдачи ещё закрыты' });
      return;
    }
    setPickupReveal(data);
  };

  if (loading || !me?.user) {
    return (
      <div className="section container">
        <div className="card">Загружаем ваш личный кабинет...</div>
      </div>
    );
  }

  const isVerified = dashboard?.game.type === 'CORPORATE' || Boolean(me.user.emailVerifiedAt && me.user.phoneVerifiedAt);
  const canOwnCompanies = !me.user.corporateOnly && (me.user.role !== 'USER' || me.organizations.length > 0 || !me.memberships.some(m => m.game.type === 'CORPORATE' && !m.isOrganizer));

  // Compute progress step 1..5
  let progressStep = 1;
  if (dashboard?.myWish?.status === 'ACTIVE') progressStep = 2;
  if (dashboard?.giving) progressStep = 3;
  if (
    dashboard?.giving &&
    ['SHIPPED', 'ARRIVED', 'READY_VERIFIED'].includes(dashboard.giving.status)
  ) {
    progressStep = 4;
  }
  if (
    dashboard?.receiving &&
    ['RELEASED', 'RECEIVED', 'COMPLETED'].includes(dashboard.receiving.status)
  ) {
    progressStep = 5;
  }

  return (
    <div className="section" style={{ paddingTop: 36 }}>
      <ConfettiBurst active={celebrate} />

      <div className="container">
        {/* Top Profile Greeting */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 16,
            marginBottom: 24,
          }}
        >
          <div>
            <span className="eyebrow">Личный кабинет участника</span>
            <h1 className="h2-section">
              Здравствуйте, {me.user.firstName} {me.user.lastName}
            </h1>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {me.memberships.length > 1 && (
              <select
                className="select"
                style={{ width: 'auto', minWidth: 240 }}
                value={selectedGameId ?? ''}
                onChange={(e) => {
                  setSelectedGameId(e.target.value);
                  setPickupReveal(null);
                  setBoxOpened(false);
                }}
                aria-label="Выбор активной игры"
              >
                {me.memberships.map((m) => (
                  <option key={m.gameId} value={m.gameId}>
                    {m.game.type === 'CORPORATE' ? '🏢 ' : '🎄 '}
                    {m.game.title}
                  </option>
                ))}
              </select>
            )}
            <Link href="/support" className="btn btn-secondary btn-sm">
              Поддержка
            </Link>
          </div>
        </div>

        {!isVerified && !me.user.corporateOnly && (
          <div className="alert alert-warning" style={{ marginBottom: 20, flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Контакты не подтверждены.</strong> Вы можете сохранить черновик желания, но
                для допуска к жеребьёвке необходимо подтвердить email и телефон +7.
              </div>
            </div>
            {otpSandboxHint && (
              <div style={{ fontSize: 13 }}>
                Sandbox код: <strong>{otpSandboxHint}</strong>
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                className="input"
                style={{ width: 140, minHeight: 38, padding: '6px 12px' }}
                placeholder="Код 6 цифр"
                maxLength={6}
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={async () => {
                  const res = await fetch('/api/auth/verify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ code: otpInput }),
                  });
                  const d = await res.json();
                  if (!res.ok) {
                    setMessage({ type: 'error', text: d.error ?? 'Неверный код' });
                    return;
                  }
                  setMessage({ type: 'success', text: 'Контакты подтверждены!' });
                  await loadMe();
                }}
              >
                Подтвердить
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  const res = await fetch('/api/auth/resend-otp', { method: 'POST' });
                  const d = await res.json();
                  if (!res.ok) {
                    setMessage({ type: 'error', text: d.error ?? 'Ошибка отправки кода' });
                    return;
                  }
                  if (d.sandboxOtpCode) setOtpSandboxHint(d.sandboxOtpCode);
                  setMessage({ type: 'success', text: 'Новый код подтверждения отправлен!' });
                }}
              >
                Отправить код повторно
              </button>
            </div>
          </div>
        )}

        {message && (
          <div
            className={`alert ${message.type === 'success' ? 'alert-success' : 'alert-error'}`}
            style={{ marginBottom: 20 }}
          >
            {message.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
            <span>{message.text}</span>
          </div>
        )}

        {/* Tabs */}
        <div className="tabs" role="tablist">
          <button
            type="button"
            className={`tab-btn ${tab === 'exchange' ? 'tab-btn-active' : ''}`}
            onClick={() => setTab('exchange')}
          >
            <Gift size={15} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Мой обмен
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'notifications' ? 'tab-btn-active' : ''}`}
            onClick={() => setTab('notifications')}
          >
            <Bell size={15} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Уведомления ({me.notifications.length})
          </button>
          {canOwnCompanies && <>
          <button
            type="button"
            className={`tab-btn ${tab === 'corporate' ? 'tab-btn-active' : ''}`}
            onClick={() => setTab('corporate')}
          >
            <Building2 size={15} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Мои компании ({me.organizations.length})
          </button>
          </>}
          <button
            type="button"
            className={`tab-btn ${tab === 'donations' ? 'tab-btn-active' : ''}`}
            onClick={() => setTab('donations')}
          >
            <Heart size={15} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Помощь животным ({me.donations.length})
          </button>
        </div>

        {/* TAB 1: EXCHANGE */}
        {tab === 'exchange' && dashboard && (
          <div style={{ display: 'grid', gap: 24 }}>
            {/* Current game & 1..5 progress bar */}
            <div className="card">
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  marginBottom: 18,
                }}
              >
                <div>
                  <span className="badge badge-pine">
                    {dashboard.game.type === 'CORPORATE' ? 'Корпоративная игра' : 'Общий обмен'}
                  </span>
                  <h2 className="h3-card" style={{ marginTop: 8 }}>
                    {dashboard.game.title}
                  </h2>
                </div>
                <div style={{ textAlign: 'right', fontSize: 13, color: 'var(--color-ink-muted)' }}>
                  <div>Приём до: <strong>{formatMskDate(dashboard.game.registrationEndsAt)}</strong></div>
                  <div>Жеребьёвка: <strong>{formatMskDate(dashboard.game.drawScheduledAt)}</strong></div>
                </div>
              </div>

              {/* 5-step progress indicator */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
                  gap: 8,
                }}
              >
                {['Регистрация', 'Желание', 'Назначение', 'Отправка', 'Получение'].map((label, i) => {
                  const active = i + 1 <= progressStep;
                  return (
                    <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 99,
                          background: active ? 'var(--color-pine)' : 'var(--color-frost)',
                          transition: 'background-color 300ms ease',
                        }}
                      />
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: active ? 700 : 500,
                          color: active ? 'var(--color-pine)' : 'var(--color-ink-subtle)',
                        }}
                      >
                        {i + 1}. {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* MY WISH CARD OR 4-STEP WIZARD */}
            <div className="card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                  marginBottom: 16,
                }}
              >
                <div>
                  <h2 className="h3-card">Моё новогоднее желание</h2>
                  <p style={{ fontSize: 14, color: 'var(--color-ink-muted)' }}>
                    До закрытия приёма желание и адрес ПВЗ можно свободно редактировать.
                  </p>
                </div>
                {dashboard.game.status === 'OPEN' && !wizardOpen && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setWizardStep(1);
                      setWizardOpen(true);
                    }}
                  >
                    {dashboard.myWish ? 'Редактировать желание' : 'Загадать подарок'}
                  </button>
                )}
              </div>

              {wizardOpen ? (
                <div style={{ display: 'grid', gap: 18 }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {[1, 2, 3, 4].map((s) => (
                      <span
                        key={s}
                        className={wizardStep === s ? 'badge badge-pine' : 'badge badge-neutral'}
                      >
                        Шаг {s} из 4
                      </span>
                    ))}
                  </div>

                  {wizardStep === 1 && (
                    <div style={{ display: 'grid', gap: 12 }}>
                      <h3 style={{ fontSize: 16, fontWeight: 700 }}>Выберите диапазон стоимости подарка</h3>
                      <div className="grid-3">
                        {dashboard.budgetTiers.map((tier) => {
                          const selected = wishForm.budgetTierId === tier.id;
                          return (
                            <button
                              key={tier.id}
                              type="button"
                              onClick={() => setWishForm({ ...wishForm, budgetTierId: tier.id })}
                              className="card"
                              style={{
                                textAlign: 'left',
                                cursor: 'pointer',
                                padding: 18,
                                borderColor: selected ? 'var(--color-pine)' : 'var(--color-border)',
                                background: selected ? 'var(--color-frost-light)' : 'var(--color-surface)',
                              }}
                            >
                              <div className="font-serif" style={{ fontSize: '1.25rem', fontWeight: 700 }}>
                                {tier.title}
                              </div>
                              <p style={{ fontSize: 13, color: 'var(--color-ink-muted)', marginTop: 6 }}>
                                {tier.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setWizardOpen(false)}>
                          Отмена
                        </button>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => setWizardStep(2)}>
                          Далее: о желании
                        </button>
                      </div>
                    </div>
                  )}

                  {wizardStep === 2 && (
                    <div style={{ display: 'grid', gap: 14 }}>
                      <div className="field">
                        <label htmlFor="wish-title">Заголовок желания *</label>
                        <input
                          id="wish-title"
                          className="input"
                          value={wishForm.title}
                          onChange={(e) => setWishForm({ ...wishForm, title: e.target.value })}
                          placeholder="Например: Керамическая кружка и зимний травяной чай"
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="wish-desc">Описание для вашего Санты *</label>
                        <textarea
                          id="wish-desc"
                          className="textarea"
                          value={wishForm.description}
                          onChange={(e) => setWishForm({ ...wishForm, description: e.target.value })}
                          placeholder="Расскажите, что вас порадует, какие цвета/вкусы/жанры нравятся..."
                        />
                      </div>
                      <div className="grid-2" style={{ gap: 12 }}>
                        <div className="field">
                          <label htmlFor="wish-interests">Интересы и хобби</label>
                          <input
                            id="wish-interests"
                            className="input"
                            value={wishForm.interests}
                            onChange={(e) => setWishForm({ ...wishForm, interests: e.target.value })}
                            placeholder="Книги, настольные игры, уют"
                          />
                        </div>
                        <div className="field">
                          <label htmlFor="wish-dislikes">Что лучше не дарить</label>
                          <input
                            id="wish-dislikes"
                            className="input"
                            value={wishForm.dislikes}
                            onChange={(e) => setWishForm({ ...wishForm, dislikes: e.target.value })}
                            placeholder="Аллергии, резкий парфюм..."
                          />
                        </div>
                      </div>
                      <div className="field">
                        <label htmlFor="wish-link1">Ссылка на пример товара (необязательно)</label>
                        <input
                          id="wish-link1"
                          className="input"
                          type="url"
                          value={wishForm.link1}
                          onChange={(e) => setWishForm({ ...wishForm, link1: e.target.value })}
                          placeholder="https://www.ozon.ru/product/..."
                        />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setWizardStep(1)}>
                          Назад
                        </button>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => setWizardStep(3)}>
                          Далее: пункт выдачи
                        </button>
                      </div>
                    </div>
                  )}

                  {wizardStep === 3 && (
                    <div style={{ display: 'grid', gap: 14 }}>
                      {wishForm.provider !== 'CORPORATE_OFFLINE' && <>
                      <div className="grid-2" style={{ gap: 12 }}>
                        <div className="field">
                          <label htmlFor="pvz-city">Город *</label>
                          <input
                            id="pvz-city"
                            className="input"
                            value={wishForm.city}
                            onChange={(e) => setWishForm({ ...wishForm, city: e.target.value })}
                            placeholder="Москва"
                          />
                        </div>
                        <div className="field">
                          <label htmlFor="pvz-region">Регион *</label>
                          <input
                            id="pvz-region"
                            className="input"
                            value={wishForm.region}
                            onChange={(e) => setWishForm({ ...wishForm, region: e.target.value })}
                            placeholder="Московская область"
                          />
                        </div>
                      </div>

                      </>}
                      <div className="field">
                        <label htmlFor="pvz-provider">Маркетплейс / способ получения *</label>
                        <select
                          id="pvz-provider"
                          className="select"
                          value={wishForm.provider}
                          onChange={(e) => setWishForm({ ...wishForm, provider: e.target.value, ...(e.target.value === 'CORPORATE_OFFLINE' ? { city: 'Офис', region: 'Компания', address: dashboard.game.officeAddress || 'Офис компании' } : { city: '', region: '', address: '' }) })}
                        >
                          {dashboard.game.allowedProviders.map(p => <option key={p} value={p}>{PROVIDER_NAMES[p]}</option>)}
                        </select>
                      </div>

                      <div className="field">
                        <label htmlFor="pvz-address">{wishForm.provider === 'CORPORATE_OFFLINE' ? 'Место получения в офисе' : 'Точный адрес ПВЗ *'}</label>
                        <input
                          id="pvz-address"
                          className="input"
                          value={wishForm.address}
                          onChange={(e) => setWishForm({ ...wishForm, address: e.target.value })}
                          placeholder="ул. Покровка, д. 28, стр. 2 (ПВЗ Ozon)"
                        />
                      </div>

                      {wishForm.provider !== 'CORPORATE_OFFLINE' && <>
                      <div className="field">
                        <label htmlFor="pvz-alt">Альтернативный ПВЗ (необязательно)</label>
                        <input
                          id="pvz-alt"
                          className="input"
                          value={wishForm.altAddress}
                          onChange={(e) => setWishForm({ ...wishForm, altAddress: e.target.value })}
                          placeholder="Запасной адрес ПВЗ рядом"
                        />
                      </div>

                      </>}
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setWizardStep(2)}>
                          Назад
                        </button>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => setWizardStep(4)}>
                          Далее: проверка
                        </button>
                      </div>
                    </div>
                  )}

                  {wizardStep === 4 && (
                    <div style={{ display: 'grid', gap: 16 }}>
                      <div className="card-frost">
                        <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 10 }}>Проверьте карточку желания</h3>
                        <p style={{ fontSize: 14 }}><strong>Заголовок:</strong> {wishForm.title || '—'}</p>
                        <p style={{ fontSize: 14, marginTop: 6 }}><strong>Описание:</strong> {wishForm.description || '—'}</p>
                        <p style={{ fontSize: 14, marginTop: 6 }}>
                          <strong>ПВЗ:</strong> {wishForm.city}, {wishForm.address} ({PROVIDER_LABELS[wishForm.provider]})
                        </p>
                      </div>

                      <div className="alert alert-info">
                        <Sparkles size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                        <span>
                          Подтверждая участие, вы обязуетесь после жеребьёвки принять назначение за 24
                          часа и отправить предоплаченный подарок в выбранном диапазоне в течение 72 часов.
                        </span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setWizardStep(3)}>
                          Назад
                        </button>
                        <div style={{ display: 'flex', gap: 10 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleSaveWish(true)}
                          >
                            Сохранить черновик
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleSaveWish(false)}
                          >
                            Подтвердить и участвовать
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : dashboard.myWish ? (
                <div className="card-frost" style={{ display: 'grid', gap: 10 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    <span className="badge badge-pine">{dashboard.myWish.budgetTier.title}</span>
                    <span className="badge badge-gold">
                      {WISH_STATUS_LABELS[dashboard.myWish.status] ?? dashboard.myWish.status}
                    </span>
                  </div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>{dashboard.myWish.title}</h3>
                  <p style={{ fontSize: 14, color: 'var(--color-ink-muted)' }}>{dashboard.myWish.description}</p>
                  {dashboard.myWish.pickupPoint && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--color-ink-muted)' }}>
                      <MapPin size={15} color="#174D3D" />
                      <span>
                        {PROVIDER_LABELS[dashboard.myWish.pickupPoint.provider]}: {dashboard.myWish.pickupPoint.city},{' '}
                        {dashboard.myWish.pickupPoint.address}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="alert alert-info">
                  <Gift size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Вы ещё не загадали желание в этой игре. Нажмите «Загадать подарок», чтобы присоединиться!</span>
                </div>
              )}
            </div>

            {/* TWO MUTUAL EXCHANGE CARDS: "Я ДАРЮ" & "МНЕ ДАРЯТ" */}
            {(dashboard.giving || dashboard.receiving) && (
              <div className="grid-2">
                {/* CARD A: Я ДАРЮ */}
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="badge badge-cranberry">
                      <Gift size={14} /> Я дарю
                    </span>
                    {dashboard.giving && (
                      <span className="badge badge-neutral">
                        {ASSIGNMENT_STATUS_LABELS[dashboard.giving.status] ?? dashboard.giving.status}
                      </span>
                    )}
                  </div>

                  {dashboard.giving && !boxOpened ? (
                    <GiftBoxReveal
                      tierTitle={dashboard.giving.wish.budgetTier.title}
                      onOpened={() => setBoxOpened(true)}
                    />
                  ) : dashboard.giving ? (
                    <>
                      <div className="card-frost" style={{ display: 'grid', gap: 8 }}>
                        <h3 className="h3-card" style={{ fontSize: '1.15rem' }}>
                          {dashboard.giving.wish.title}
                        </h3>
                        <p style={{ fontSize: 14, color: 'var(--color-ink-muted)' }}>
                          {dashboard.giving.wish.description}
                        </p>
                        {dashboard.giving.wish.interests && (
                          <p style={{ fontSize: 13 }}>
                            <strong>Интересы:</strong> {dashboard.giving.wish.interests}
                          </p>
                        )}
                        {dashboard.giving.wish.dislikes && (
                          <p style={{ fontSize: 13 }}>
                            <strong>Нежелательно:</strong> {dashboard.giving.wish.dislikes}
                          </p>
                        )}
                        {dashboard.giving.wish.pickupPoint && (
                          <div style={{ fontSize: 13, marginTop: 4, paddingTop: 8, borderTop: '1px solid var(--color-border)' }}>
                            <strong>Пункт выдачи получателя:</strong>{' '}
                            {PROVIDER_LABELS[dashboard.giving.wish.pickupPoint.provider]},{' '}
                            {dashboard.giving.wish.pickupPoint.city},{' '}
                            {dashboard.giving.wish.pickupPoint.address}
                          </div>
                        )}
                      </div>

                      {dashboard.giving.pair.status === 'HOLD' && (
                        <div className="alert alert-warning">
                          <AlertCircle size={18} />
                          <span>Пара на удержании (HOLD): {dashboard.giving.pair.holdReason}</span>
                        </div>
                      )}

                      {dashboard.giving.status === 'ASSIGNED' && (
                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() =>
                              handleAssignmentAction(dashboard.giving!.id, { action: 'accept' })
                            }
                          >
                            Желание будет исполнено
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              handleAssignmentAction(dashboard.giving!.id, {
                                action: 'decline',
                                reason: 'Отказ до покупки',
                              })
                            }
                          >
                            Отказаться
                          </button>
                        </div>
                      )}

                      {dashboard.giving.status === 'ACCEPTED' && (
                        <div style={{ display: 'grid', gap: 12 }}>
                          <h4 style={{ fontSize: 14, fontWeight: 700, margin: 0 }}>
                            Отметить покупку и отправку (до {formatMskDate(dashboard.giving.shipDeadlineAt)})
                          </h4>
                          <select
                            className="select"
                            value={shipForm.provider}
                            onChange={(e) => setShipForm({ ...shipForm, provider: e.target.value })}
                          >
                            {dashboard.game.allowedProviders.map(p => <option key={p} value={p}>{PROVIDER_NAMES[p]}</option>)}
                          </select>
                          <input
                            className="input"
                            placeholder="Номер или маска заказа (например, 482910-001)"
                            value={shipForm.maskedOrderRef}
                            onChange={(e) => setShipForm({ ...shipForm, maskedOrderRef: e.target.value })}
                          />
                          <input
                            className="input"
                            placeholder="Подтверждение предоплаты / комментарий к заказу"
                            value={shipForm.evidenceNote}
                            onChange={(e) => setShipForm({ ...shipForm, evidenceNote: e.target.value })}
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() =>
                              handleAssignmentAction(dashboard.giving!.id, {
                                action: 'shipped',
                                ...shipForm,
                              })
                            }
                          >
                            Подтвердить отправку подарка
                          </button>
                        </div>
                      )}

                      {dashboard.giving.status === 'SHIPPED' && (
                        <div style={{ display: 'grid', gap: 12 }}>
                          <h4 style={{ fontSize: 14, fontWeight: 700, margin: 0 }}>
                            Подарок прибыл в ПВЗ? Зашифруйте данные выдачи
                          </h4>
                          <div className="field">
                            <label>Срок хранения в ПВЗ до:</label>
                            <input
                              type="date"
                              className="input"
                              value={arrivedForm.storageUntil}
                              onChange={(e) => setArrivedForm({ ...arrivedForm, storageUntil: e.target.value })}
                            />
                          </div>
                          <input
                            className="input"
                            placeholder="Допустимый код выдачи заказа (будет зашифрован AES-256)"
                            value={arrivedForm.pickupCode}
                            onChange={(e) => setArrivedForm({ ...arrivedForm, pickupCode: e.target.value })}
                          />
                          <input
                            className="input"
                            placeholder="Подтверждение статуса «Готов к выдаче» в ПВЗ"
                            value={arrivedForm.evidenceNote}
                            onChange={(e) => setArrivedForm({ ...arrivedForm, evidenceNote: e.target.value })}
                          />
                          <button
                            type="button"
                            className="btn btn-cranberry btn-sm"
                            onClick={() =>
                              handleAssignmentAction(dashboard.giving!.id, {
                                action: 'arrived',
                                ...arrivedForm,
                              })
                            }
                          >
                            Подарок в ПВЗ — отправить на проверку
                          </button>
                        </div>
                      )}
                    </>
                  ) : null}
                </div>

                {/* CARD B: МНЕ ДАРЯТ */}
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="badge badge-pine">
                      <Package size={14} /> Мне дарят
                    </span>
                    {dashboard.receiving && (
                      <span className="badge badge-gold">
                        {ASSIGNMENT_STATUS_LABELS[dashboard.receiving.status] ?? dashboard.receiving.status}
                      </span>
                    )}
                  </div>

                  {dashboard.receiving ? (
                    <>
                      <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', lineHeight: 1.6 }}>
                        Ваш ДоброСанта готовит для вас подарок. Личность дарителя скрыта, а данные
                        для получения откроются автоматически, как только оба подарка в паре пройдут
                        проверку.
                      </p>

                      {dashboard.receiving.canViewPickupSecret ? (
                        <div style={{ display: 'grid', gap: 12 }}>
                          {pickupReveal ? (
                            <div
                              style={{
                                padding: 20,
                                borderRadius: 16,
                                background: 'var(--color-gold-soft)',
                                border: '1px solid var(--color-border-gold)',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                                <Unlock size={18} color="#174D3D" />
                                Данные для получения в ПВЗ
                              </div>
                              <div
                                className="font-serif"
                                style={{
                                  fontSize: '1.65rem',
                                  fontWeight: 700,
                                  letterSpacing: '0.08em',
                                  marginTop: 8,
                                  color: 'var(--color-pine)',
                                }}
                              >
                                {pickupReveal.pickupCode}
                              </div>
                              <p style={{ fontSize: 13, marginTop: 6, color: 'var(--color-ink-muted)' }}>
                                Хранение до: {formatMskDate(pickupReveal.storageUntil)}
                              </p>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-primary"
                              onClick={() => handleRevealPickupSecret(dashboard.receiving!.id)}
                            >
                              <Unlock size={17} />
                              Показать данные выдачи
                            </button>
                          )}

                          {dashboard.receiving.status === 'RELEASED' && (
                            <button
                              type="button"
                              className="btn btn-cranberry"
                              onClick={() =>
                                handleAssignmentAction(dashboard.receiving!.id, {
                                  action: 'received',
                                  thankYouNote: 'Огромное спасибо за новогоднее чудо!',
                                })
                              }
                            >
                              <CheckCircle2 size={17} />
                              Подарок получен!
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="alert alert-info">
                          <Lock size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                          <span>
                            Данные выдачи закрыты до взаимного подтверждения обеих доставок
                            (READY_VERIFIED → RELEASED).
                          </span>
                        </div>
                      )}
                    </>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: NOTIFICATIONS */}
        {tab === 'notifications' && (
          <div style={{ display: 'grid', gap: 12 }}>
            {me.notifications.length === 0 ? (
              <div className="card">Пока нет уведомлений.</div>
            ) : (
              me.notifications.map((n) => (
                <div key={n.id} className="card" style={{ padding: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <strong>{n.title}</strong>
                    <span style={{ fontSize: 12, color: 'var(--color-ink-subtle)' }}>
                      {formatMskDate(n.createdAt)}
                    </span>
                  </div>
                  <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginTop: 6 }}>{n.body}</p>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 3: CORPORATE */}
        {canOwnCompanies && tab === 'corporate' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="h3-card">Ваши корпоративные игры</h2>
              <Link href="/corporate/new" className="btn btn-primary btn-sm">
                Создать новую игру
              </Link>
            </div>
            {me.organizations.length === 0 ? (
              <div className="card">
                У вас пока нет корпоративных игр. Создайте закрытый обмен для команды от 799 ₽.
              </div>
            ) : (
              me.organizations.map((org) =>
                org.games.map((g) => (
                  <div
                    key={g.id}
                    className="card"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 16,
                    }}
                  >
                    <div>
                      <span className="badge badge-pine">{org.name}</span>
                      <h3 className="h3-card" style={{ marginTop: 6 }}>{g.title}</h3>
                      <p style={{ fontSize: 13, color: 'var(--color-ink-muted)', marginTop: 4 }}>
                        Статус: {g.status} • Тариф: {g.planCodeSnapshot} • Участников: {g._count.memberships}
                        {g.maxParticipants ? ` / ${g.maxParticipants}` : ''}
                      </p>
                    </div>
                    <Link href={`/org/${g.id}`} className="btn btn-secondary btn-sm">
                      Кабинет организатора
                      <ExternalLink size={15} />
                    </Link>
                  </div>
                )),
              )
            )}
          </div>
        )}

        {/* TAB 4: DONATIONS */}
        {tab === 'donations' && (
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 className="h3-card">История помощи животным</h2>
              <Link href="/charity" className="btn btn-cranberry btn-sm">
                Помочь приютам
              </Link>
            </div>
            {me.donations.length === 0 ? (
              <p style={{ fontSize: 14, color: 'var(--color-ink-muted)' }}>
                У вас пока нет взносов в этом аккаунте.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Дата</th>
                      <th>Сумма</th>
                      <th>Статус</th>
                    </tr>
                  </thead>
                  <tbody>
                    {me.donations.map((d) => (
                      <tr key={d.id}>
                        <td>{formatMskDate(d.createdAt)}</td>
                        <td><strong>{formatRubles(d.amountKopecks)}</strong></td>
                        <td>{d.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<div className="section container">Загрузка кабинета...</div>}>
      <AccountContent />
    </Suspense>
  );
}
