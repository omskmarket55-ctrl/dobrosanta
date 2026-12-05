'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Shield,
  Sparkles,
  CheckCircle2,
  XCircle,
  AlertCircle,
  FileText,
  Scale,
  History,
  Mail,
  Send,
  Building2,
  Search,
} from 'lucide-react';
import TechnicalErrorJournal from '@/components/TechnicalErrorJournal';
import AcquiringSettings from '@/components/AcquiringSettings';
import AdminParticipants from '@/components/AdminParticipants';
import AdminCompanies from '@/components/AdminCompanies';
import { formatMskDate, formatRubles } from '@/lib/format';

interface AdminData {
  access: { canViewTechnicalErrors: boolean; canViewParticipants: boolean };
  metrics: {
    usersCount: number;
    gamesCount: number;
    pendingEvidencesCount: number;
    openTicketsCount: number;
    corporateRevenueKopecks: number;
    corporatePaidOrders: number;
    charityCollectedKopecks: number;
    charityDonationsCount: number;
  };
  publicDrawPreview: {
    gameId: string;
    gameTitle: string;
    gameStatus: string;
    totalEligible: number;
    totalExpectedPairs: number;
    totalExpectedWaitlist: number;
    tiers: Array<{
      tierId: string;
      title: string;
      eligibleCount: number;
      expectedPairs: number;
      expectedWaitlist: number;
    }>;
  } | null;
  games: Array<{
    id: string;
    title: string;
    type: string;
    status: string;
    organization?: { name: string } | null;
    _count: { memberships: number; wishes: number; pairs: number };
  }>;
  pendingEvidences: Array<{
    id: string;
    stage: string;
    description: string | null;
    createdAt: string;
    assignment: {
      id: string;
      pair: { id: string; status: string };
      wish: { title: string; budgetTier: { title: string } };
      giftOrder: { provider: string; maskedOrderRef: string; storageUntil: string | null } | null;
      giver: { firstName: string; lastName: string; email: string };
    };
  }>;
  openTickets: Array<{
    id: string;
    category: string;
    subject: string;
    message: string;
    status: string;
    createdAt: string;
    author: { firstName: string; lastName: string; email: string };
    pair: { id: string; status: string } | null;
  }>;
  awaitingTransfers: Array<{
    id: string;
    orderNumber: string;
    amountKopecks: number;
    organization: { name: string; inn: string | null } | null;
    invoices: Array<{ number: string }>;
    game: { title: string } | null;
  }>;
  auditLogs: Array<{
    metadata?: { reason?: string; mode?: string; withoutPayment?: boolean } | null;
    id: string;
    action: string;
    entity: string;
    entityId: string;
    createdAt: string;
    actor: { email: string | null; login: string | null; role: string } | null;
  }>;
}

export default function AdminPage() {
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<'draw' | 'moderation' | 'finance' | 'tickets' | 'email' | 'company' | 'companies' | 'audit' | 'errors' | 'acquiring' | 'participants'>('draw');
  useEffect(() => { const section = new URLSearchParams(window.location.search).get('section'); if (section === 'companies' || section === 'errors' || section === 'acquiring' || section === 'participants') setTab(section); }, []);
  const [busy, setBusy] = useState(false);

  const [smtp, setSmtp] = useState({
    host: 'smtp.yandex.ru',
    port: 465,
    secure: true,
    username: '',
    password: '',
    fromName: 'ДоброСанта',
    fromEmail: 'noreply@dobrosanta.ru',
    enabled: false,
    hasPassword: false,
  });
  const [testEmailTo, setTestEmailTo] = useState('');

  const [company, setCompany] = useState({
    operatorName: '',
    inn: '',
    kpp: '',
    ogrn: '',
    legalAddress: '',
    postalAddress: '',
    contactEmail: 'support@dobrosanta.ru',
    contactPhone: '',
    bankName: '',
    bic: '',
    checkingAccount: '',
    corrAccount: '',
    vatMode: 'Без НДС (УСН)',
    signerTitle: 'Руководитель',
    signerName: '',
    dadataApiKey: '',
    hasDaDataKey: false,
  });
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '' });

  const loadOverview = useCallback(async () => {
    const res = await fetch('/api/admin/overview');
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? 'Нет доступа к админ-панели');
      return;
    }
    setData(json);

    const [smtpRes, compRes] = await Promise.all([
      fetch('/api/admin/email-settings'),
      fetch('/api/admin/platform-settings'),
    ]);
    if (smtpRes.ok) {
      const smtpJson = await smtpRes.json();
      if (smtpJson.settings) {
        setSmtp((prev) => ({ ...prev, ...smtpJson.settings, password: '' }));
      }
    }
    if (compRes.ok) {
      const compJson = await compRes.json();
      if (compJson.settings) {
        setCompany((prev) => ({ ...prev, ...compJson.settings, dadataApiKey: '' }));
      }
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleRunDraw = async (gameId: string) => {
    setBusy(true);
    setNotice(null);
    setError(null);
    const res = await fetch('/api/admin/draw', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? 'Ошибка жеребьёвки');
    } else {
      setNotice(
        json.alreadyExecuted
          ? 'Жеребьёвка уже была проведена ранее (идемпотентный возврат).'
          : `Жеребьёвка успешно выполнена! Пар: ${json.drawRun.pairsCreated}, лист ожидания: ${json.drawRun.waitlistedCount}.`,
      );
      await loadOverview();
    }
    setBusy(false);
  };

  const handleEvidenceDecision = async (evidenceId: string, decision: 'APPROVED' | 'REJECTED') => {
    setBusy(true);
    setNotice(null);
    const res = await fetch('/api/admin/moderation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'verify_evidence',
        evidenceId,
        decision,
        note: decision === 'APPROVED' ? 'Проверено модератором' : 'Требуется уточнение скриншота',
      }),
    });
    const json = await res.json();
    if (res.ok) {
      setNotice(
        json.releaseResult?.released
          ? 'Доставка подтверждена. Оба подарка проверены — данные получения открыты участникам.'
          : `Решение по доказательству сохранено (${decision}).`,
      );
      await loadOverview();
    } else {
      setError(json.error ?? 'Ошибка модерации');
    }
    setBusy(false);
  };

  const handleConfirmTransfer = async (orderId: string) => {
    setBusy(true);
    setNotice(null);
    const res = await fetch('/api/admin/moderation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'confirm_bank_transfer',
        orderId,
        bankTxId: `BANK-TX-${Date.now()}`,
      }),
    });
    const json = await res.json();
    if (res.ok) {
      setNotice(`Оплата по счёту подтверждена! Игра активирована, сформирован акт ${json.act?.number ?? ''}.`);
      await loadOverview();
    } else {
      setError(json.error ?? 'Ошибка подтверждения оплаты');
    }
    setBusy(false);
  };

  const handleResolveTicket = async (ticketId: string) => {
    setBusy(true);
    setNotice(null);
    const res = await fetch('/api/admin/moderation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'resolve_ticket',
        ticketId,
        resolution: 'Вопрос урегулирован модератором, удержание пары снято.',
        releaseHold: true,
      }),
    });
    if (res.ok) {
      setNotice('Обращение закрыто, пользователь уведомлён.');
      await loadOverview();
    }
    setBusy(false);
  };

  if (error && !data) {
    return (
      <div className="section container">
        <div className="alert alert-error">{error}</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="section container">
        <div className="card">Загрузка панели администратора...</div>
      </div>
    );
  }

  return (
    <div className="section" style={{ paddingTop: 36 }}>
      <div className="container">
        <div style={{ marginBottom: 24 }}>
          <span className="eyebrow">
            <Shield size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
            Панель управления • RBAC
          </span>
          <h1 className="h2-section">Администрирование ДоброСанты</h1>
        </div>

        {notice && (
          <div className="alert alert-success" style={{ marginBottom: 18 }}>
            <CheckCircle2 size={18} />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="alert alert-error" style={{ marginBottom: 18 }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {/* Separated Metrics */}
        <div className="grid-4" style={{ marginBottom: 28 }}>
          <div className="card">
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-ink-subtle)' }}>УЧАСТНИКОВ / ИГР</div>
            <div className="font-serif" style={{ fontSize: '1.6rem', fontWeight: 700, marginTop: 6 }}>
              {data.metrics.usersCount} / {data.metrics.gamesCount}
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-ink-subtle)' }}>ВЫРУЧКА КОМПАНИЙ</div>
            <div className="font-serif" style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--color-pine)', marginTop: 6 }}>
              {formatRubles(data.metrics.corporateRevenueKopecks)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>{data.metrics.corporatePaidOrders} оплаченных игр</div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-ink-subtle)' }}>ПОМОЩЬ ЖИВОТНЫМ (ОТДЕЛЬНО)</div>
            <div className="font-serif" style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--color-cranberry)', marginTop: 6 }}>
              {formatRubles(data.metrics.charityCollectedKopecks)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>{data.metrics.charityDonationsCount} взносов</div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-ink-subtle)' }}>ПРОВЕРКИ / СПОРЫ</div>
            <div className="font-serif" style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--color-gold)', marginTop: 6 }}>
              {data.metrics.pendingEvidencesCount} / {data.metrics.openTicketsCount}
            </div>
          </div>
        </div>

        <div className="tabs">
          {data.access?.canViewParticipants && <button type="button" className={`tab-btn ${tab === 'participants' ? 'tab-btn-active' : ''}`} onClick={() => setTab('participants')}>Участники</button>}
          <button type="button" className={`tab-btn ${tab === 'companies' ? 'tab-btn-active' : ''}`} onClick={() => setTab('companies')}>
            <Building2 size={14} style={{ marginRight: 6 }} /> Компании
          </button>
          <button type="button" className={`tab-btn ${tab === 'draw' ? 'tab-btn-active' : ''}`} onClick={() => setTab('draw')}>
            <Sparkles size={14} style={{ marginRight: 6 }} /> Жеребьёвка
          </button>
          <button type="button" className={`tab-btn ${tab === 'moderation' ? 'tab-btn-active' : ''}`} onClick={() => setTab('moderation')}>
            <CheckCircle2 size={14} style={{ marginRight: 6 }} /> Модерация ({data.pendingEvidences.length})
          </button>
          <button type="button" className={`tab-btn ${tab === 'finance' ? 'tab-btn-active' : ''}`} onClick={() => setTab('finance')}>
            <FileText size={14} style={{ marginRight: 6 }} /> Сверка счетов ({data.awaitingTransfers.length})
          </button>
          <button type="button" className={`tab-btn ${tab === 'tickets' ? 'tab-btn-active' : ''}`} onClick={() => setTab('tickets')}>
            <Scale size={14} style={{ marginRight: 6 }} /> Споры ({data.openTickets.length})
          </button>
          <button type="button" className={`tab-btn ${tab === 'email' ? 'tab-btn-active' : ''}`} onClick={() => setTab('email')}>
            <Mail size={14} style={{ marginRight: 6 }} /> Почта (SMTP)
          </button>
          <button type="button" className={`tab-btn ${tab === 'company' ? 'tab-btn-active' : ''}`} onClick={() => setTab('company')}>
            <Building2 size={14} style={{ marginRight: 6 }} /> Реквизиты оператора и DaData
          </button>
          {data.access?.canViewTechnicalErrors && <button type="button" className={`tab-btn ${tab === 'errors' ? 'tab-btn-active' : ''}`} onClick={() => setTab('errors')}><AlertCircle size={14} style={{ marginRight: 6 }} />Технические ошибки</button>}
          {data.access?.canViewTechnicalErrors && <button type="button" className={`tab-btn ${tab === 'acquiring' ? 'tab-btn-active' : ''}`} onClick={() => setTab('acquiring')}>Эквайринг Т‑Банка</button>}
          <button type="button" className={`tab-btn ${tab === 'audit' ? 'tab-btn-active' : ''}`} onClick={() => setTab('audit')}>
            <History size={14} style={{ marginRight: 6 }} /> Аудит
          </button>
        </div>

        {tab === 'companies' && <AdminCompanies />}
        {tab === 'participants' && data.access?.canViewParticipants && <AdminParticipants />}
        {tab === 'errors' && data.access?.canViewTechnicalErrors && <TechnicalErrorJournal />}
        {tab === 'acquiring' && data.access?.canViewTechnicalErrors && <AcquiringSettings />}


        {tab === 'draw' && data.publicDrawPreview && (
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16, marginBottom: 20 }}>
              <div>
                <h2 className="h3-card">{data.publicDrawPreview.gameTitle}</h2>
                <p style={{ fontSize: 14, color: 'var(--color-ink-muted)' }}>
                  Предварительный расчёт без раскрытия пар • Статус: <strong>{data.publicDrawPreview.gameStatus}</strong>
                </p>
              </div>
              <button
                type="button"
                className="btn btn-cranberry"
                disabled={busy}
                onClick={() => handleRunDraw(data.publicDrawPreview!.gameId)}
              >
                <Sparkles size={16} />
                {data.publicDrawPreview.gameStatus === 'DRAWN'
                  ? 'Повторный безопасный вызов (идемпотентность)'
                  : 'Запустить жеребьёвку A ↔ B'}
              </button>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Диапазон стоимости</th>
                    <th>Допущено желаний</th>
                    <th>Взаимных пар</th>
                    <th>Лист ожидания (нечётные)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.publicDrawPreview.tiers.map((t) => (
                    <tr key={t.tierId}>
                      <td><strong>{t.title}</strong></td>
                      <td>{t.eligibleCount}</td>
                      <td>{t.expectedPairs}</td>
                      <td>{t.expectedWaitlist}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'moderation' && (
          <div style={{ display: 'grid', gap: 14 }}>
            {data.pendingEvidences.length === 0 ? (
              <div className="card">Очередь проверки доказательств пуста.</div>
            ) : (
              data.pendingEvidences.map((ev) => (
                <div key={ev.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                  <div>
                    <span className="badge badge-gold">{ev.stage}</span>
                    <h3 style={{ fontSize: 16, fontWeight: 700, marginTop: 8 }}>{ev.assignment.wish.title}</h3>
                    <p style={{ fontSize: 13, color: 'var(--color-ink-muted)', marginTop: 4 }}>
                      Даритель: {ev.assignment.giver.firstName} {ev.assignment.giver.lastName} ({ev.assignment.giver.email}) • Заказ:{' '}
                      {ev.assignment.giftOrder?.maskedOrderRef ?? '—'}
                    </p>
                    <p style={{ fontSize: 14, marginTop: 6 }}>{ev.description}</p>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => handleEvidenceDecision(ev.id, 'APPROVED')}
                    >
                      <CheckCircle2 size={15} /> Подтвердить
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busy}
                      onClick={() => handleEvidenceDecision(ev.id, 'REJECTED')}
                    >
                      <XCircle size={15} /> Отклонить
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'finance' && (
          <div className="card">
            <h2 className="h3-card" style={{ marginBottom: 14 }}>Счета, ожидающие банковского поступления</h2>
            {data.awaitingTransfers.length === 0 ? (
              <p style={{ fontSize: 14, color: 'var(--color-ink-muted)' }}>Нет неоплаченных счетов в очереди.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Счёт / Заказ</th>
                      <th>Организация</th>
                      <th>Сумма</th>
                      <th>Действие</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.awaitingTransfers.map((o) => (
                      <tr key={o.id}>
                        <td><strong>{o.invoices[0]?.number ?? o.orderNumber}</strong></td>
                        <td>{o.organization?.name ?? '—'} (ИНН {o.organization?.inn ?? '—'})</td>
                        <td>{formatRubles(o.amountKopecks)}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busy}
                            onClick={() => handleConfirmTransfer(o.id)}
                          >
                            Подтвердить поступление и выдать акт
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'tickets' && (
          <div style={{ display: 'grid', gap: 14 }}>
            {data.openTickets.length === 0 ? (
              <div className="card">Открытых споров и обращений нет.</div>
            ) : (
              data.openTickets.map((t) => (
                <div key={t.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                  <div>
                    <span className="badge badge-cranberry">{t.category}</span>
                    <h3 style={{ fontSize: 16, fontWeight: 700, marginTop: 6 }}>{t.subject}</h3>
                    <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginTop: 4 }}>{t.message}</p>
                    <p style={{ fontSize: 12, color: 'var(--color-ink-subtle)', marginTop: 4 }}>
                      Автор: {t.author.firstName} {t.author.lastName} ({t.author.email})
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={() => handleResolveTicket(t.id)}
                  >
                    Закрыть спор и возобновить обмен
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'email' && (
          <div className="grid-2" style={{ alignItems: 'start' }}>
            <div className="card">
              <h2 className="h3-card" style={{ marginBottom: 8 }}>Настройки почтового ящика (SMTP)</h2>
              <p style={{ fontSize: 13, color: 'var(--color-ink-muted)', marginBottom: 16 }}>
                Пароль шифруется AES-256-GCM и хранится в базе данных в зашифрованном виде.
              </p>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSmtp({ ...smtp, host: 'smtp.yandex.ru', port: 465, secure: true })}
                >
                  Яндекс 360 / Почта
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSmtp({ ...smtp, host: 'smtp.mail.ru', port: 465, secure: true })}
                >
                  Mail.ru
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSmtp({ ...smtp, host: 'smtp.beget.com', port: 465, secure: true })}
                >
                  Beget
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSmtp({ ...smtp, host: 'smtp.spaceweb.ru', port: 465, secure: true })}
                >
                  SpaceWeb
                </button>
              </div>
              <p style={{ fontSize: 12, color: 'var(--color-ink-subtle)', marginTop: -8, marginBottom: 14 }}>
                Для SpaceWeb: <code>smtp.spaceweb.ru</code>, порт <code>465</code> (SSL) или <code>2525</code> (без SSL).
              </p>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setNotice(null);
                  setError(null);
                  const res = await fetch('/api/admin/email-settings', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(smtp),
                  });
                  const json = await res.json();
                  if (!res.ok) {
                    setError(json.error ?? 'Ошибка сохранения SMTP');
                  } else {
                    setSmtp((prev) => ({ ...prev, ...json.settings, password: '' }));
                    setNotice('Настройки почтового ящика сохранены!');
                  }
                  setBusy(false);
                }}
                style={{ display: 'grid', gap: 14 }}
              >
                <div className="grid-2" style={{ gap: 12 }}>
                  <div className="field">
                    <label htmlFor="smtp-host">SMTP-сервер *</label>
                    <input
                      id="smtp-host"
                      className="input"
                      required
                      value={smtp.host}
                      onChange={(e) => setSmtp({ ...smtp, host: e.target.value })}
                      placeholder="smtp.yandex.ru"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="smtp-port">Порт *</label>
                    <input
                      id="smtp-port"
                      className="input"
                      type="number"
                      required
                      value={smtp.port}
                      onChange={(e) => setSmtp({ ...smtp, port: Number(e.target.value) })}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="smtp-user">Логин ящика (email) *</label>
                  <input
                    id="smtp-user"
                    className="input"
                    required
                    value={smtp.username}
                    onChange={(e) => setSmtp({ ...smtp, username: e.target.value })}
                    placeholder="noreply@dobrosanta.ru"
                  />
                </div>

                <div className="field">
                  <label htmlFor="smtp-pass">
                    Пароль или пароль приложения {smtp.hasPassword ? '(уже задан — оставьте пустым, чтобы не менять)' : '*'}
                  </label>
                  <input
                    id="smtp-pass"
                    className="input"
                    type="password"
                    required={!smtp.hasPassword}
                    value={smtp.password}
                    onChange={(e) => setSmtp({ ...smtp, password: e.target.value })}
                    placeholder={smtp.hasPassword ? '••••••••••••' : 'Введите пароль от ящика'}
                  />
                </div>

                <div className="grid-2" style={{ gap: 12 }}>
                  <div className="field">
                    <label htmlFor="smtp-from-name">Имя отправителя</label>
                    <input
                      id="smtp-from-name"
                      className="input"
                      value={smtp.fromName}
                      onChange={(e) => setSmtp({ ...smtp, fromName: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="smtp-from-email">Email отправителя *</label>
                    <input
                      id="smtp-from-email"
                      className="input"
                      type="email"
                      required
                      value={smtp.fromEmail}
                      onChange={(e) => setSmtp({ ...smtp, fromEmail: e.target.value })}
                    />
                  </div>
                </div>

                <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={smtp.secure}
                    onChange={(e) => setSmtp({ ...smtp, secure: e.target.checked })}
                  />
                  <span>Использовать SSL/TLS (рекомендуется для порта 465)</span>
                </label>

                <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={smtp.enabled}
                    onChange={(e) => setSmtp({ ...smtp, enabled: e.target.checked })}
                  />
                  <span><strong>Включить реальную отправку писем</strong></span>
                </label>

                <button type="submit" className="btn btn-primary" disabled={busy}>
                  Сохранить настройки почты
                </button>
              </form>
            </div>

            <div className="card">
              <h2 className="h3-card" style={{ marginBottom: 8 }}>Проверка отправки</h2>
              <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginBottom: 16 }}>
                После сохранения настроек отправьте тестовое письмо, чтобы убедиться, что логин,
                пароль и порт приняты почтовым сервером.
              </p>
              <div className="field" style={{ marginBottom: 14 }}>
                <label htmlFor="smtp-test-to">Куда отправить тестовое письмо</label>
                <input
                  id="smtp-test-to"
                  className="input"
                  type="email"
                  value={testEmailTo}
                  onChange={(e) => setTestEmailTo(e.target.value)}
                  placeholder="your-email@yandex.ru"
                />
              </div>
              <button
                type="button"
                className="btn btn-cranberry"
                disabled={busy || !testEmailTo}
                onClick={async () => {
                  setBusy(true);
                  setNotice(null);
                  setError(null);
                  const res = await fetch('/api/admin/email-settings', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ to: testEmailTo }),
                  });
                  const json = await res.json();
                  if (!res.ok) {
                    setError(json.error ?? 'Не удалось отправить тестовое письмо');
                  } else {
                    setNotice(`Тестовое письмо успешно отправлено на ${testEmailTo}!`);
                  }
                  setBusy(false);
                }}
              >
                <Send size={16} />
                Отправить тестовое письмо
              </button>
            </div>
          </div>
        )}

        {tab === 'company' && (
          <div className="card">
            <h2 className="h3-card" style={{ marginBottom: 8 }}>Реквизиты вашей компании и интеграция DaData</h2>
            <p style={{ fontSize: 13, color: 'var(--color-ink-muted)', marginBottom: 20 }}>
              Эти реквизиты автоматически подставляются в подвал сайта, Политику ПДн, Согласие на
              обработку ПДн, Публичную оферту, счета (ТС-…) и акты (ТСА-…).
            </p>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setNotice(null);
                setError(null);
                const res = await fetch('/api/admin/platform-settings', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(company),
                });
                const json = await res.json();
                if (!res.ok) {
                  setError(json.error ?? 'Ошибка сохранения реквизитов');
                } else {
                  setCompany((prev) => ({ ...prev, ...json.settings, dadataApiKey: '' }));
                  setNotice('Реквизиты компании и ключ DaData сохранены и применены ко всем документам!');
                }
                setBusy(false);
              }}
              style={{ display: 'grid', gap: 16 }}
            >
              <div className="card-frost" style={{ display: 'grid', gap: 10 }}>
                <div className="field">
                  <label htmlFor="dadata-key">
                    API-ключ DaData {company.hasDaDataKey ? '(уже задан — оставьте пустым, чтобы не менять)' : ''}
                  </label>
                  <input
                    id="dadata-key"
                    className="input"
                    type="password"
                    value={company.dadataApiKey}
                    onChange={(e) => setCompany({ ...company, dadataApiKey: e.target.value })}
                    placeholder={company.hasDaDataKey ? '••••••••••••••••••••' : 'Вставьте API-ключ из кабинета dadata.ru'}
                  />
                </div>
                <span style={{ fontSize: 12, color: 'var(--color-ink-subtle)' }}>
                  После сохранения ключа DaData автозаполнение по ИНН заработает и здесь, и на странице создания корпоративной игры <code>/corporate/new</code>.
                </span>
              </div>

              <div className="grid-3" style={{ gap: 12, alignItems: 'end' }}>
                <div className="field">
                  <label htmlFor="op-inn">ИНН вашей компании / ИП</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      id="op-inn"
                      className="input"
                      value={company.inn}
                      onChange={(e) => setCompany({ ...company, inn: e.target.value.replace(/\D/g, '') })}
                      maxLength={12}
                      placeholder="10 или 12 цифр"
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError(null);
                        setNotice(null);
                        const res = await fetch('/api/dadata/party', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ inn: company.inn }),
                        });
                        const j = await res.json();
                        if (!res.ok) {
                          setError(j.error ?? 'Ошибка поиска по ИНН');
                        } else if (j.party) {
                          setCompany((prev) => ({
                            ...prev,
                            operatorName: j.party.fullName || j.party.name || prev.operatorName,
                            kpp: j.party.kpp || prev.kpp,
                            ogrn: j.party.ogrn || prev.ogrn,
                            legalAddress: j.party.legalAddress || prev.legalAddress,
                            signerTitle: j.party.signerTitle || prev.signerTitle,
                            signerName: j.party.contactName || prev.signerName,
                          }));
                          setNotice(`Найдено через DaData: ${j.party.name}`);
                        }
                        setBusy(false);
                      }}
                    >
                      <Search size={14} /> По ИНН
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="op-kpp">КПП</label>
                  <input
                    id="op-kpp"
                    className="input"
                    value={company.kpp}
                    onChange={(e) => setCompany({ ...company, kpp: e.target.value.replace(/\D/g, '') })}
                    maxLength={9}
                  />
                </div>
                <div className="field">
                  <label htmlFor="op-ogrn">ОГРН / ОГРНИП</label>
                  <input
                    id="op-ogrn"
                    className="input"
                    value={company.ogrn}
                    onChange={(e) => setCompany({ ...company, ogrn: e.target.value.replace(/\D/g, '') })}
                    maxLength={15}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="op-name">Полное наименование (ООО / ИП)</label>
                <input
                  id="op-name"
                  className="input"
                  value={company.operatorName}
                  onChange={(e) => setCompany({ ...company, operatorName: e.target.value })}
                  placeholder="ИП Иванов Иван Иванович / ООО «...»"
                />
              </div>

              <div className="field">
                <label htmlFor="op-addr">Юридический адрес</label>
                <input
                  id="op-addr"
                  className="input"
                  value={company.legalAddress}
                  onChange={(e) => setCompany({ ...company, legalAddress: e.target.value })}
                />
              </div>

              <div className="grid-2" style={{ gap: 12 }}>
                <div className="field">
                  <label htmlFor="op-email">Email для обращений и ПДн</label>
                  <input
                    id="op-email"
                    className="input"
                    type="email"
                    value={company.contactEmail}
                    onChange={(e) => setCompany({ ...company, contactEmail: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="op-phone">Контактный телефон</label>
                  <input
                    id="op-phone"
                    className="input"
                    value={company.contactPhone}
                    onChange={(e) => setCompany({ ...company, contactPhone: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid-2" style={{ gap: 12 }}>
                <div className="field">
                  <label htmlFor="op-bank">Наименование банка</label>
                  <input
                    id="op-bank"
                    className="input"
                    value={company.bankName}
                    onChange={(e) => setCompany({ ...company, bankName: e.target.value })}
                    placeholder="АО «ТБанк»"
                  />
                </div>
                <div className="field">
                  <label htmlFor="op-bic">БИК</label>
                  <input
                    id="op-bic"
                    className="input"
                    value={company.bic}
                    onChange={(e) => setCompany({ ...company, bic: e.target.value.replace(/\D/g, '') })}
                    maxLength={9}
                  />
                </div>
              </div>

              <div className="grid-2" style={{ gap: 12 }}>
                <div className="field">
                  <label htmlFor="op-acc">Расчётный счёт</label>
                  <input
                    id="op-acc"
                    className="input"
                    value={company.checkingAccount}
                    onChange={(e) => setCompany({ ...company, checkingAccount: e.target.value.replace(/\D/g, '') })}
                    maxLength={20}
                  />
                </div>
                <div className="field">
                  <label htmlFor="op-corr">Корреспондентский счёт</label>
                  <input
                    id="op-corr"
                    className="input"
                    value={company.corrAccount}
                    onChange={(e) => setCompany({ ...company, corrAccount: e.target.value.replace(/\D/g, '') })}
                    maxLength={20}
                  />
                </div>
              </div>

              <div className="grid-3" style={{ gap: 12 }}>
                <div className="field">
                  <label htmlFor="op-vat">Налоговый режим / НДС</label>
                  <input
                    id="op-vat"
                    className="input"
                    value={company.vatMode}
                    onChange={(e) => setCompany({ ...company, vatMode: e.target.value })}
                    placeholder="Без НДС (УСН)"
                  />
                </div>
                <div className="field">
                  <label htmlFor="op-signer-title">Должность подписанта</label>
                  <input
                    id="op-signer-title"
                    className="input"
                    value={company.signerTitle}
                    onChange={(e) => setCompany({ ...company, signerTitle: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="op-signer-name">ФИО подписанта</label>
                  <input
                    id="op-signer-name"
                    className="input"
                    value={company.signerName}
                    onChange={(e) => setCompany({ ...company, signerName: e.target.value })}
                  />
                </div>
              </div>

              <button type="submit" className="btn btn-primary" disabled={busy}>
                Сохранить реквизиты и настройки DaData
              </button>
            </form>

            <div style={{ marginTop: 32, paddingTop: 24, borderTop: '1px solid var(--color-border)' }}>
              <h3 className="h3-card" style={{ fontSize: '1.15rem', marginBottom: 10 }}>
                Смена пароля администратора
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setNotice(null);
                  setError(null);
                  const res = await fetch('/api/auth/change-password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(pwdForm),
                  });
                  const j = await res.json();
                  if (!res.ok) {
                    setError(j.error ?? 'Не удалось сменить пароль');
                  } else {
                    setPwdForm({ currentPassword: '', newPassword: '' });
                    setNotice('Пароль администратора успешно обновлён!');
                  }
                  setBusy(false);
                }}
                style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}
              >
                <div className="field" style={{ flex: 1, minWidth: 200 }}>
                  <label htmlFor="adm-cur-pwd">Текущий пароль</label>
                  <input
                    id="adm-cur-pwd"
                    className="input"
                    type="password"
                    required
                    value={pwdForm.currentPassword}
                    onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
                  />
                </div>
                <div className="field" style={{ flex: 1, minWidth: 200 }}>
                  <label htmlFor="adm-new-pwd">Новый пароль (от 8 символов)</label>
                  <input
                    id="adm-new-pwd"
                    className="input"
                    type="password"
                    required
                    minLength={8}
                    value={pwdForm.newPassword}
                    onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                  />
                </div>
                <button type="submit" className="btn btn-secondary" disabled={busy}>
                  Сменить пароль
                </button>
              </form>
            </div>
          </div>
        )}

        {tab === 'audit' && (
          <div className="card">
            <h2 className="h3-card" style={{ marginBottom: 14 }}>Журнал аудита</h2>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Время (МСК)</th>
                    <th>Действие</th>
                    <th>Сущность</th>
                    <th>Инициатор</th>
                    <th>Причина / режим</th>
                  </tr>
                </thead>
                <tbody>
                  {data.auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td>{formatMskDate(log.createdAt)}</td>
                      <td><strong>{log.action}</strong></td>
                      <td>{log.entity} ({log.entityId.slice(0, 8)})</td>
                      <td>{log.actor ? `${log.actor.email ?? log.actor.login ?? 'Без контактов'} (${log.actor.role})` : 'system'}</td>
                      <td>{log.metadata?.reason ?? log.metadata?.mode ?? '—'}{log.metadata?.withoutPayment && ' · без оплаты'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
