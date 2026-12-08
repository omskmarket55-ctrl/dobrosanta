'use client';

import { friendlyRequestError, monitoredFetch, responseJson } from '@/lib/client-diagnostics';

import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AdminCompanyEditor } from '@/components/AdminCompanies';
import CompanyGameSettings from '@/components/CompanyGameSettings';
import OrganizerExchange from '@/components/OrganizerExchange';
import { csvCell } from '@/lib/organizer-exchange';
import QRCode from 'qrcode';
import {
  Copy,
  Home,
  Settings2,
  ArrowLeftRight,
  RefreshCw,
  Download,
  FileText,
  Sparkles,
  Users,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  ASSIGNMENT_STATUS_LABELS,
  WISH_STATUS_LABELS,
  formatMskDate,
  formatRubles,
} from '@/lib/format';

const fetch = monitoredFetch('/org/[id]');

interface OrgGameData {
  cardPaymentsAvailable: boolean;
  access: { isAdmin: boolean; canEdit: boolean };
  game: {
    id: string;
    title: string;
    welcomeText: string | null;
    status: string;
    deliveryMode: string;
    planCodeSnapshot: string | null;
    maxParticipants: number | null;
    inviteTokenPreview: string | null;
    registrationEndsAt: string;
    drawScheduledAt: string;
    tariffExpiresAt: string | null;
    organization: { id: string; name: string; inn: string | null } | null;
  };
  participants: Array<{
    membershipId: string;
    userId: string;
    name: string;
    email: string | null;
    login: string | null;
    canResetPassword: boolean;
    wishId: string | null;
    isOrganizer: boolean;
    wishStatus: string;
    budgetTier: string | null;
    exchangeStatus: string | null;
  }>;
  orders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    amountKopecks: number;
    invoices: Array<{ id: string; number: string; status: string }>;
    acts: Array<{ id: string; number: string; signingStatus: string }>;
  }>;
  drawPreview: {
    totalEligible: number;
    totalExpectedPairs: number;
    totalExpectedWaitlist: number;
  };
}

export default function OrgGameDashboardPage() {
  const params = useParams<{ id: string }>();
  const gameId = params.id;
  const mode = useSearchParams().get('adminMode') === 'edit' ? 'edit' : 'view';
  const gameApi = `/api/org/games/${gameId}?adminMode=${mode}`;

  const [data, setData] = useState<OrgGameData | null>(null);
  const [section, setSection] = useState<'overview' | 'participants' | 'exchange' | 'settings' | 'documents' | null>(null);
  const [qrSvg, setQrSvg] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [newCredentials, setNewCredentials] = useState<{ login: string; password: string } | null>(null);
  const [participantBusy, setParticipantBusy] = useState(false);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [paymentLoading, setPaymentLoading] = useState(false);

  async function handleCardPayment() {
    if (paymentLoading) return;
    setPaymentLoading(true); setError(null);
    try { const r = await fetch(`/api/org/games/${gameId}/payment`, { method: 'POST' }); const j = await responseJson(r, '/org/[id]'); if (!r.ok) throw new Error(friendlyRequestError(j, 'Не удалось открыть оплату')); window.location.href = j.paymentUrl; }
    catch (e) { setError(e instanceof Error ? e.message : 'Не удалось открыть оплату'); }
    finally { setPaymentLoading(false); }
  }

  async function participantAction(action: 'delete_wish' | 'reset_password', id: string) {
    if (!window.confirm(action === 'delete_wish' ? 'Удалить заявку? Сотрудник сможет подать новую. После жеребьёвки удаление недоступно.' : 'Выдать сотруднику новый пароль? Его текущие сеансы будут завершены.')) return;
    setParticipantBusy(true); setError(null); setNewCredentials(null);
    try {
      const r = await fetch(gameApi, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action === 'delete_wish' ? { action, wishId: id } : { action, membershipId: id }) });
      const j = await responseJson(r, '/org/[id]'); if (!r.ok) throw new Error(j.error);
      if (action === 'reset_password') setNewCredentials({ login: j.login, password: j.password });
      else { setNotice('Заявка удалена. Сотрудник может подать новую.'); await loadData(); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось выполнить действие'); } finally { setParticipantBusy(false); }
  }

  const handleInvoice = async () => {
    setError(null);
    setNotice(null);
    setInvoiceLoading(true);
    try {
      const res = await fetch(`/api/org/games/${gameId}/invoice`, { method: 'POST' });
      const json = await responseJson(res, '/org/[id]');
      if (!res.ok) {
        setError(friendlyRequestError(json, 'Не удалось сформировать счёт'));
        return;
      }
      window.location.assign(`/documents/${json.invoice.id}?type=invoice`);
    } catch {
      setError('Не удалось получить счёт. Компания сохранена — попробуйте ещё раз.');
    } finally {
      setInvoiceLoading(false);
    }
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await fetch(gameApi);
    const json = await responseJson(res, '/org/[id]');
    if (!res.ok) {
      setError(friendlyRequestError(json, 'Нет доступа к кабинету организатора'));
      setLoading(false);
      return;
    }
    setData(json);
    if (json.game?.inviteTokenPreview && typeof window !== 'undefined') {
      const inviteUrl = `${window.location.origin}/join/${json.game.inviteTokenPreview}`;
      const svg = await QRCode.toString(inviteUrl, { type: 'svg', margin: 1, width: 168 });
      setQrSvg(svg);
    }
    setLoading(false);
  }, [gameApi]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const inviteUrl =
    typeof window !== 'undefined' && data?.game.inviteTokenPreview
      ? `${window.location.origin}/join/${data.game.inviteTokenPreview}`
      : '';

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setNotice('Ссылка-приглашение скопирована!');
  };

  const handleRotateInvite = async () => {
    setNotice(null);
    const res = await fetch(gameApi, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'rotate_invite' }),
    });
    if (res.ok) {
      setNotice('Токен приглашения обновлён. Старая ссылка больше не действует.');
      await loadData();
    }
  };

  const handleRunDraw = async () => {
    setNotice(null);
    setError(null);
    const res = await fetch(gameApi, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'run_draw' }),
    });
    const json = await responseJson(res, '/org/[id]');
    if (!res.ok) {
      setError(friendlyRequestError(json, 'Не удалось запустить жеребьёвку'));
      return;
    }
    setNotice(
      `Жеребьёвка завершена! Сформировано пар: ${json.drawRun.pairsCreated}, в ожидании: ${json.drawRun.waitlistedCount}.`,
    );
    setSection('exchange');
    await loadData();
  };

  const handleExportCsv = () => {
    if (!data) return;
    const header = ['Участник', 'Email / логин', 'Статус желания', 'Бюджет', 'Статус обмена'];
    const rows = data.participants.map((p) => [
      p.name,
      p.email ?? p.login ?? '',
      WISH_STATUS_LABELS[p.wishStatus] ?? p.wishStatus,
      p.budgetTier ?? '—',
      p.exchangeStatus ? ASSIGNMENT_STATUS_LABELS[p.exchangeStatus] ?? p.exchangeStatus : '—',
    ]);
    const csv = [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dobrosanta-org-${gameId.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="section container">
        <div className="card">Загрузка кабинета организатора...</div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="section container">
        <div className="alert alert-error">{error}</div>
      </div>
    );
  }

  if (!data) return null;
  const activeSection = section ?? (['DRAWN', 'COMPLETED'].includes(data.game.status) ? 'exchange' : 'overview');
  const gameStatus = ({ DRAFT: 'Черновик', AWAITING_PAYMENT: 'Ожидает активации тарифа', OPEN: 'Приём заявок открыт', LOCKED: 'Приём заявок закрыт', DRAWN: 'Жеребьёвка проведена', COMPLETED: 'Обмен завершён', CANCELLED: 'Игра отменена' } as Record<string, string>)[data.game.status] ?? data.game.status;

  return (
    <div className="section" style={{ paddingTop: 36 }}>
      <div className="container">
        {data.access.isAdmin && <div className="alert alert-info" style={{ marginBottom: 18 }}>
          <div><strong>Администратор · {data.access.canEdit ? 'режим редактирования' : 'только просмотр'}</strong>
            <p>Вы работаете под своим аккаунтом. Действия администратора записываются в аудит.</p>
            <Link href="/admin?section=companies">← Вернуться к списку компаний</Link>
          </div>
        </div>}
        <p style={{ marginBottom: 18 }}>Тариф действует до: <strong>{data.game.tariffExpiresAt ? formatMskDate(data.game.tariffExpiresAt) : data.game.status === 'AWAITING_PAYMENT' ? 'Не активирован' : 'Срок ранее не задан'}</strong>
          {data.game.tariffExpiresAt && new Date(data.game.tariffExpiresAt) <= new Date() && ' — срок истёк, доступно продление у администратора'}
        </p>
        {data.access.isAdmin && data.access.canEdit && data.game.organization && <AdminCompanyEditor companyId={data.game.organization.id} gameId={gameId} onSaved={loadData} />}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 16,
            marginBottom: 24,
          }}
        >
          <div>
            <span className="eyebrow">{data.game.organization?.name ?? 'Корпоративная игра'}</span>
            <h1 className="h2-section">{data.game.title}</h1>
            <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginTop: 4 }}>
              Статус: <strong>{gameStatus}</strong> • Тариф: <strong>{({ TEAM: 'Команда', BUSINESS: 'Бизнес', UNLIMITED: 'Безлимит' } as Record<string, string>)[data.game.planCodeSnapshot ?? ''] ?? data.game.planCodeSnapshot}</strong> •
              Участников: <strong>{data.participants.length}</strong>
              {data.game.maxParticipants ? ` / ${data.game.maxParticipants}` : ' (без лимита)'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {activeSection === 'participants' && <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportCsv}>
              <Download size={15} /> Список сотрудников CSV
            </button>}
            <Link href={`/account?gameId=${data.game.id}`} className="btn btn-primary btn-sm">
              Участвовать как игрок
            </Link>
            {!data.access.isAdmin && data.game.status === 'OPEN' && data.game.planCodeSnapshot !== 'UNLIMITED' && (
              <button
                type="button"
                className="btn btn-cranberry btn-sm"
                onClick={async () => {
                  const nextPlan = data.game.planCodeSnapshot === 'TEAM' ? 'BUSINESS' : 'UNLIMITED';
                  const res = await fetch(`/api/org/games/${data.game.id}/upgrade`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ targetPlanCode: nextPlan, paymentMethod: 'TBANK_CARD' }),
                  });
                  const j = await responseJson(res, '/org/[id]');
                  if (j.paymentUrl) {
                    window.location.href = j.paymentUrl;
                  } else {
                    setError(friendlyRequestError(j, 'Ошибка повышения тарифа'));
                  }
                }}
              >
                Повысить тариф ({data.game.planCodeSnapshot === 'TEAM' ? 'до 50' : 'Безлимит'})
              </button>
            )}
          </div>
        </div>

        <nav className="org-section-tabs" aria-label="Разделы кабинета компании">
          {([
            ['overview', 'Обзор', Home], ['participants', 'Участники', Users], ['exchange', 'Жеребьёвка и доставка', ArrowLeftRight], ['settings', 'Настройки игры', Settings2], ['documents', 'Документы', FileText],
          ] as const).map(([key, title, Icon]) => <button key={key} type="button" aria-pressed={activeSection === key} className={activeSection === key ? 'active' : ''} onClick={() => setSection(key)}><Icon size={16} />{title}{key === 'participants' && <span>{data.participants.length}</span>}</button>)}
        </nav>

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

        {!data.access.isAdmin && data.game.status === 'AWAITING_PAYMENT' && (
          <div className="alert alert-warning" style={{ marginBottom: 22 }}>
            <AlertCircle size={18} />
            <div>
              <strong>Компания зарегистрирована.</strong> Оплатите тариф картой или выставьте счёт, когда будете готовы.
              После поступления оплаты по счёту или
              подтверждения платежа Т-Банком игра автоматически откроется
              для вступления сотрудников.
              <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                {data.cardPaymentsAvailable && <button type="button" className="btn btn-primary" onClick={() => void handleCardPayment()} disabled={paymentLoading || invoiceLoading}>{paymentLoading ? 'Открываем оплату…' : 'Оплатить картой'}</button>}
                <button type="button" className="btn btn-secondary" onClick={handleInvoice} disabled={invoiceLoading || paymentLoading}>
                  <FileText size={17} /> {invoiceLoading ? 'Формируем счёт...' : 'Выставить счёт'}
                </button>
              </div>
            </div>
          </div>
        )}

        {activeSection === 'overview' && (<>
        <div className="grid-2" style={{ marginBottom: 24 }}>
          {/* Invite Link & QR */}
          <div className="card" style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
            {qrSvg && (
              <div
                style={{
                  padding: 10,
                  background: '#fff',
                  borderRadius: 14,
                  border: '1px solid var(--color-border)',
                  flexShrink: 0,
                }}
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            )}
            <div style={{ flex: 1, minWidth: 220 }}>
              <h2 className="h3-card" style={{ fontSize: '1.15rem', marginBottom: 6 }}>
                Приглашение сотрудников
              </h2>
              <p style={{ fontSize: 13, color: 'var(--color-ink-muted)', marginBottom: 12 }}>
                Отправьте закрытую ссылку или QR-код коллегам. Ссылка не является авторизацией.
              </p>
              <input className="input" readOnly value={inviteUrl} style={{ fontSize: 13, marginBottom: 10 }} />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleCopyInvite}>
                  <Copy size={14} /> Скопировать
                </button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={!data.access.canEdit} onClick={handleRotateInvite}>
                  <RefreshCw size={14} /> Ротация токена
                </button>
              </div>
            </div>
          </div>

          {/* Draw Status & Control */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
            <div>
              <h2 className="h3-card" style={{ fontSize: '1.15rem', marginBottom: 6 }}>
                Жеребьёвка корпоративной игры
              </h2>
              <p style={{ fontSize: 13, color: 'var(--color-ink-muted)' }}>
                Запланирована: {formatMskDate(data.game.drawScheduledAt)}
              </p>
              <div style={{ display: 'flex', gap: 16, marginTop: 14, fontSize: 14 }}>
                <span>Допущено желаний: <strong>{data.drawPreview.totalEligible}</strong></span>
                <span>Пар: <strong>{data.drawPreview.totalExpectedPairs}</strong></span>
                <span>Ожидание: <strong>{data.drawPreview.totalExpectedWaitlist}</strong></span>
              </div>
            </div>

            {data.game.status === 'OPEN' && (
              <button
                type="button"
                className="btn btn-cranberry btn-sm"
                disabled={!data.access.canEdit || data.drawPreview.totalEligible < 2}
                onClick={handleRunDraw}
              >
                <Sparkles size={15} />
                Провести жеребьёвку сейчас
              </button>
            )}
          </div>
        </div>

        </>)}

        {activeSection === 'settings' && <CompanyGameSettings api={gameApi} editable={data.access.canEdit && !['DRAWN', 'COMPLETED', 'CANCELLED'].includes(data.game.status)} onSaved={loadData} />}
        {activeSection === 'exchange' && <OrganizerExchange key={gameId} gameId={gameId} adminMode={mode} onRedrawn={async text => { setNotice(text); await loadData(); }} />}
        {activeSection === 'participants' && (<>
        {newCredentials && <div className="alert alert-info" style={{ marginBottom: 18 }}><div>
          <strong>Новый доступ сотрудника — сохраните и передайте лично</strong>
          <p>Логин: <code>{newCredentials.login}</code></p><p>Новый пароль: <code>{newCredentials.password}</code></p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setNewCredentials(null)}>Скрыть пароль</button>
        </div></div>}

        {/* Participants Table (no addresses, no pickup secrets!) */}
        <div className="card" style={{ marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Users size={18} color="#174D3D" />
            <h2 className="h3-card">Участники и заявки</h2>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Сотрудник</th>
                  <th>Email / логин</th>
                  {data.access.canEdit && <th>Действия</th>}
                  <th>Желание</th>
                  <th>Диапазон</th>
                  <th>Этап обмена</th>
                </tr>
              </thead>
              <tbody>
                {data.participants.map((p) => (
                  <tr key={p.membershipId}>
                    <td>
                      <strong>{p.name}</strong> {p.isOrganizer && <span className="badge badge-gold">Организатор</span>}
                    </td>
                    <td>{p.email ?? p.login ?? 'Не указан'}</td>
                    {data.access.canEdit && <td><div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {p.wishId && !['DRAWN', 'COMPLETED', 'CANCELLED'].includes(data.game.status) && <button type="button" className="btn btn-secondary btn-sm" disabled={participantBusy} onClick={() => participantAction('delete_wish', p.wishId!)}>Удалить заявку</button>}
                      {p.canResetPassword && <button type="button" className="btn btn-secondary btn-sm" disabled={participantBusy} onClick={() => participantAction('reset_password', p.membershipId)}>Сбросить пароль</button>}
                    </div></td>}
                    <td>{WISH_STATUS_LABELS[p.wishStatus] ?? p.wishStatus}</td>
                    <td>{p.budgetTier ?? '—'}</td>
                    <td>{p.exchangeStatus ? ASSIGNMENT_STATUS_LABELS[p.exchangeStatus] ?? p.exchangeStatus : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        </>)}
        {activeSection === 'documents' && (<>
        {/* Financial Documents (ТС-00000001 / ТСА-0000001) */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <FileText size={18} color="#174D3D" />
            <h2 className="h3-card">Финансовые документы</h2>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Заказ</th>
                  <th>Сумма</th>
                  <th>Статус</th>
                  <th>Счёт / Акт</th>
                </tr>
              </thead>
              <tbody>
                {data.orders.map((ord) => (
                  <tr key={ord.id}>
                    <td><strong>{ord.orderNumber}</strong></td>
                    <td>{formatRubles(ord.amountKopecks)}</td>
                    <td>{ord.status}</td>
                    <td style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {ord.invoices.map((inv) => (
                        <Link
                          key={inv.id}
                          href={`/documents/${inv.id}?type=invoice`}
                          className="btn btn-secondary btn-sm"
                        >
                          Счёт {inv.number}
                        </Link>
                      ))}
                      {ord.acts.map((act) => (
                        <Link
                          key={act.id}
                          href={`/documents/${act.id}?type=act`}
                          className="btn btn-primary btn-sm"
                        >
                          Акт {act.number}
                        </Link>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </>)}
      </div>
    </div>
  );
}
