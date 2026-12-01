'use client';
import { useEffect, useState } from 'react';
import { formatMskDate } from '@/lib/format';

type Game = {
  id: string; title: string; status: string; planCodeSnapshot: string | null; tariffExpiresAt: string | null;
  welcomeText: string | null; deliveryMode: string; allowedEmailDomain: string | null;
  registrationEndsAt: string; drawScheduledAt: string; _count: { memberships: number };
};
type Company = {
  id: string; name: string; inn: string | null; kpp: string | null; legalAddress: string | null;
  docsEmail: string | null; contactName: string | null; contactPhone: string | null; createdAt: string;
  owner: { email: string; firstName: string; lastName: string }; games: Game[];
};
const plans: Record<string, string> = { TEAM: 'Команда', BUSINESS: 'Бизнес', UNLIMITED: 'Безлимит' };
const statuses: Record<string, string> = { DRAFT: 'Черновик', AWAITING_PAYMENT: 'Ожидает активации', OPEN: 'Открыта', LOCKED: 'Регистрация закрыта', DRAWN: 'Жеребьёвка проведена', COMPLETED: 'Завершена', CANCELLED: 'Отменена' };
const termStatus = (g: Game) => ['COMPLETED', 'CANCELLED'].includes(g.status) ? 'closed' : ['DRAFT', 'AWAITING_PAYMENT'].includes(g.status) ? 'pending' : g.tariffExpiresAt && new Date(g.tariffExpiresAt) <= new Date() ? 'expired' : g.tariffExpiresAt ? 'active' : 'unspecified';

export default function AdminCompanies() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    fetch('/api/admin/companies').then(async res => {
      const json = await res.json(); if (!res.ok) throw new Error(json.error);
      setCompanies(json.companies); setCanEdit(json.canEdit);
    }).catch(e => setError(e instanceof Error ? e.message : 'Ошибка загрузки')).finally(() => setLoading(false));
  }, []);
  async function open(org: Company, game: Game, mode: string) {
    setOpening(true); setError('');
    try {
      const res = await fetch(`/api/admin/companies/${org.id}/access`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gameId: game.id, mode }) });
      const json = await res.json(); if (!res.ok) throw new Error(json.error);
      window.location.assign(json.url);
    } catch (e) { setError(e instanceof Error ? e.message : 'Ошибка открытия'); }
    finally { setOpening(false); }
  }
  const visible = companies.filter(c => `${c.name} ${c.inn} ${c.owner.email} ${c.docsEmail}`.toLowerCase().includes(query.toLowerCase()) && (filter === 'all' || c.games.some(g => termStatus(g) === filter)));
  return <div style={{ display: 'grid', gap: 18 }}>
    <h2 className="h3-card">Компании ({companies.length})</h2>
    <p>Тариф и срок действия указаны для каждой корпоративной игры. Продление без оплаты не создаёт выручку или платёжные документы.</p>
    <div className="grid-2">
      <input className="input" aria-label="Поиск компании" placeholder="Компания, ИНН или email организатора" value={query} onChange={e => setQuery(e.target.value)} />
      <select className="select" aria-label="Статус тарифа" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="all">Все компании</option><option value="pending">Ожидают активации</option><option value="active">С действующим доступом</option><option value="expired">Тариф истёк</option><option value="unspecified">Срок не задан</option><option value="closed">Завершены / отменены</option>
      </select>
    </div>
    {error && <div role="alert" className="alert alert-error">{error}</div>}
    {loading ? <p>Загрузка компаний...</p> : visible.length === 0 ? <div className="card">Компании не найдены.</div> : visible.map(c => <div className="card" key={c.id}>
      <h3 className="h3-card">{c.name}</h3>
      <p>ИНН: {c.inn || '—'} • Зарегистрирована: {formatMskDate(c.createdAt)}</p>
      <p>Организатор: {c.owner.firstName} {c.owner.lastName} · {c.owner.email}</p>
      <p>Для документов: {c.docsEmail || '—'} · {c.contactPhone || 'Телефон не указан'}</p>
      {c.games.length === 0 && <p>Корпоративных игр пока нет.</p>}
      {c.games.map(g => <div key={g.id} style={{ borderTop: '1px solid var(--color-border)', paddingTop: 16, marginTop: 16 }}>
        <strong>{g.title}</strong><p>{statuses[g.status] ?? g.status} · Тариф: {plans[g.planCodeSnapshot ?? ''] ?? 'Не выбран'} · Участников: {g._count.memberships}</p>
        <p>Действует до: <strong>{g.tariffExpiresAt ? formatMskDate(g.tariffExpiresAt) : termStatus(g) === 'pending' ? 'Не активирован' : 'Срок ранее не задан'}</strong>{termStatus(g) === 'expired' && ' — срок истёк'}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
          <button type="button" className="btn btn-secondary btn-sm" disabled={opening} onClick={() => open(c, g, 'view')}>Открыть для просмотра</button>
          {canEdit && <button type="button" className="btn btn-primary btn-sm" disabled={opening} onClick={() => open(c, g, 'edit')}>Редактировать / продлить</button>}
        </div>
      </div>)}
    </div>)}
  </div>;
}

export function AdminCompanyEditor({ companyId, gameId, onSaved }: { companyId: string; gameId: string; onSaved: () => void }) {
  const [company, setCompany] = useState<Company | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [reason, setReason] = useState('');
  const [plan, setPlan] = useState('TEAM');
  const [until, setUntil] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch('/api/admin/companies').then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); const c: Company | undefined = j.companies.find((o: Company) => o.id === companyId); const g = c?.games.find(x => x.id === gameId); if (!c || !g) throw new Error('Компания не найдена'); setCompany(c); setGame(g); setPlan(g.planCodeSnapshot ?? 'TEAM'); setUntil(new Date(new Date(g.tariffExpiresAt ?? Date.now() + 30 * 86400000).getTime() + 3 * 3600000).toISOString().slice(0, 10)); }).catch(e => setMessage(e.message));
  }, [companyId, gameId]);
  async function save(action: string) {
    if (!company || !game) return;
    if (reason.trim().length < 3) { setMessage('Укажите причину изменения (минимум 3 символа).'); return; }
    if (action === 'grant_tariff' && !until) { setMessage('Укажите дату окончания тарифа.'); return; }
    setBusy(true); setMessage('');
    try {
      let body: object;
      if (action === 'organization') body = { action, reason, name: company.name, inn: company.inn ?? '', kpp: company.kpp ?? '', legalAddress: company.legalAddress ?? '', docsEmail: company.docsEmail ?? '', contactName: company.contactName ?? '', contactPhone: company.contactPhone ?? '' };
      else if (action === 'grant_tariff') body = { action, reason, gameId, planCode: plan, expiresAt: new Date(`${until}T23:59:59+03:00`).toISOString() };
      else body = { action, reason, gameId, title: game.title, welcomeText: game.welcomeText ?? '', deliveryMode: game.deliveryMode, allowedEmailDomain: game.allowedEmailDomain ?? '', registrationEndsAt: game.registrationEndsAt, drawScheduledAt: game.drawScheduledAt };
      const r = await fetch(`/api/admin/companies/${companyId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      setMessage(action === 'grant_tariff' ? 'Тариф предоставлен без оплаты. Изменение записано в аудит.' : 'Изменения сохранены и записаны в аудит.');
      onSaved();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Не удалось сохранить'); } finally { setBusy(false); }
  }
  if (!company || !game) return <div className="card">{message || 'Загрузка настроек компании...'}</div>;
  const companyFields = [['name', 'Название компании'], ['inn', 'ИНН'], ['kpp', 'КПП'], ['legalAddress', 'Юридический адрес'], ['docsEmail', 'Email документов'], ['contactName', 'Контактное лицо'], ['contactPhone', 'Телефон']] as const;
  return <div className="card" style={{ marginBottom: 24, display: 'grid', gap: 16 }}>
    <h2 className="h3-card">Административное редактирование компании</h2>
    <label className="field">Причина изменения (обязательно для аудита)<input className="input" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} /></label>
    {message && <div role="status" className="alert alert-info">{message}</div>}
    <fieldset disabled={busy} style={{ border: 0, padding: 0, display: 'grid', gap: 16 }}>
      <div className="grid-2">{companyFields.map(([key, label]) => <label className="field" key={key}>{label}<input className="input" value={company[key] ?? ''} onChange={e => setCompany({ ...company, [key]: e.target.value })} /></label>)}</div>
      <button type="button" className="btn btn-secondary" onClick={() => save('organization')}>Сохранить реквизиты компании</button>
      <h3 className="h3-card">Настройки игры</h3>
      <label className="field">Название игры<input className="input" value={game.title} onChange={e => setGame({ ...game, title: e.target.value })} /></label>
      <label className="field">Приветствие<textarea className="input" value={game.welcomeText ?? ''} onChange={e => setGame({ ...game, welcomeText: e.target.value })} /></label>
      <div className="grid-2">
        <label className="field">Формат выдачи<select className="select" value={game.deliveryMode} onChange={e => setGame({ ...game, deliveryMode: e.target.value })}><option value="HYBRID">Гибридный</option><option value="PICKUP_POINT">ПВЗ</option><option value="CORPORATE_OFFLINE">Офис</option></select></label>
        <label className="field">Домен сотрудников<input className="input" placeholder="company.ru" value={game.allowedEmailDomain ?? ''} onChange={e => setGame({ ...game, allowedEmailDomain: e.target.value })} /></label>
      </div>
      <div className="grid-2">{([['registrationEndsAt', 'Окончание регистрации'], ['drawScheduledAt', 'Жеребьёвка']] as const).map(([key, label]) => <label className="field" key={key}>{label} (МСК)<input type="datetime-local" className="input" value={new Date(new Date(game[key]).getTime() + 3 * 3600000).toISOString().slice(0, 16)} onChange={e => { if (e.target.value) setGame({ ...game, [key]: new Date(`${e.target.value}+03:00`).toISOString() }); }} /></label>)}</div>
      <button type="button" className="btn btn-secondary" onClick={() => save('game')}>Сохранить настройки игры</button>
      <h3 className="h3-card">Предоставить / продлить тариф без оплаты</h3>
      <div className="grid-2"><label className="field">Тариф<select className="select" value={plan} onChange={e => setPlan(e.target.value)}>{Object.entries(plans).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
        <label className="field">Действует по дату включительно (МСК)<input type="date" className="input" value={until} onChange={e => setUntil(e.target.value)} /></label></div>
      <p>Оплата, счёт и акт не создаются. Даты регистрации и жеребьёвки меняются отдельно.</p>
      <button type="button" className="btn btn-primary" onClick={() => save('grant_tariff')}>Предоставить тариф без оплаты</button>
    </fieldset>
  </div>;
}
