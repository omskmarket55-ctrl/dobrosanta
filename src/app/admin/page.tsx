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
} from 'lucide-react';
import { formatMskDate, formatRubles } from '@/lib/format';

interface AdminData {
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
    id: string;
    action: string;
    entity: string;
    entityId: string;
    createdAt: string;
    actor: { email: string; role: string } | null;
  }>;
}

export default function AdminPage() {
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<'draw' | 'moderation' | 'finance' | 'tickets' | 'email' | 'audit'>('draw');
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

  const loadOverview = useCallback(async () => {
    const res = await fetch('/api/admin/overview');
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? 'Нет доступа к админ-панели');
      return;
    }
    setData(json);

    const smtpRes = await fetch('/api/admin/email-settings');
    if (smtpRes.ok) {
      const smtpJson = await smtpRes.json();
      if (smtpJson.settings) {
        setSmtp((prev) => ({ ...prev, ...smtpJson.settings, password: '' }));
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
          ? 'Доказательство подтверждено! Обе стороны READY_VERIFIED — данные выдачи атомарно открыты!'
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
          <button type="button" className={`tab-btn ${tab === 'audit' ? 'tab-btn-active' : ''}`} onClick={() => setTab('audit')}>
            <History size={14} style={{ marginRight: 6 }} /> Аудит
          </button>
        </div>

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
                    Закрыть спор и снять HOLD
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
                  </tr>
                </thead>
                <tbody>
                  {data.auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td>{formatMskDate(log.createdAt)}</td>
                      <td><strong>{log.action}</strong></td>
                      <td>{log.entity} ({log.entityId.slice(0, 8)})</td>
                      <td>{log.actor ? `${log.actor.email} (${log.actor.role})` : 'system'}</td>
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
