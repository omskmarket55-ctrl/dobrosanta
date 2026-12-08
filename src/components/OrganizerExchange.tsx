'use client';

import { friendlyRequestError, monitoredFetch, responseJson } from '@/lib/client-diagnostics';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeftRight, ArrowRight, Bell, Check, Clock, Download, FileText, Gift, Grid2X2, List, Lock, MapPin, Package, QrCode, RefreshCw, Search, Users, X } from 'lucide-react';
import { ASSIGNMENT_STATUS_LABELS, formatMskDate, formatShortMskDate } from '@/lib/format';
import { PROVIDER_NAMES } from '@/lib/corporate-options';
import { countLabel, csvCell, exchangeStats, finishedPair, pairIssues, pairLabel, pairMatchesFilter, qrExpired, receivedGift, reminderForGift, shippedGift, type ExchangeFilter, type ExchangeGift, type ExchangePair, type ExchangePayload } from '@/lib/organizer-exchange';
import './organizer-exchange.css';
import type { CorporateRedrawPreview } from '@/lib/corporate-redraw';

const fetch = monitoredFetch('/org/[id]');

const filters: Array<[ExchangeFilter, string]> = [['all', 'Все пары'], ['attention', 'Требуют внимания'], ['notshipped', 'Не отправлены'], ['ready', 'Готовы к выдаче'], ['completed', 'Обмен завершён']];
const displayDate = (date: string | null) => date ? formatMskDate(date) : 'Пока не указано';
const number = (pair: ExchangePair) => String(pair.number).padStart(2, '0');
function pickupStatus(gift: ExchangeGift, now: Date) {
  if (receivedGift(gift)) return 'Получение подтверждено';
  if (gift.pickup?.revoked) return 'Данные отозваны';
  if (qrExpired(gift, now)) return 'QR истёк';
  return gift.pickup?.hasQr ? 'QR до 00:00 МСК' : 'QR не добавлен';
}
function Provider({ gift, full = false }: { gift: ExchangeGift; full?: boolean }) {
  const provider = gift.pickupPoint?.provider ?? gift.order?.provider;
  const config = ({ OZON: ['ozon', 'OZ'], WILDBERRIES: ['wb', 'WB'], YANDEX_MARKET: ['yandex', 'Я'], CORPORATE_OFFLINE: ['office', 'ОФ'] } as Record<string, string[]>)[provider ?? ''];
  return <div className="place"><span className={`provider ${config?.[0] ?? 'office'}`}>{config?.[1] ?? '—'}</span><div><strong>{provider ? PROVIDER_NAMES[provider] ?? provider : 'Способ не указан'}</strong><small>{full ? 'Способ получения подарка' : [gift.pickupPoint?.city, gift.pickupPoint?.address].filter(Boolean).join(' · ') || 'Адрес не указан'}</small></div></div>;
}
function GiftState({ gift, now, paused = false }: { gift: ExchangeGift; now: Date; paused?: boolean }) {
  const late = !shippedGift(gift) && ['ACCEPTED', 'ORDERED'].includes(gift.status) && new Date(gift.shipDeadlineAt) <= now;
  const color = paused || late || ['DECLINED', 'EXPIRED'].includes(gift.status) ? 'red' : receivedGift(gift) || gift.status === 'RELEASED' ? 'green' : shippedGift(gift) ? 'blue' : 'gray';
  return <span className={`state ${color}`}><span className="state-dot" /><span>{paused ? 'Выдача приостановлена' : late ? 'Отправка просрочена' : ASSIGNMENT_STATUS_LABELS[gift.status] ?? gift.status}{late && <><br /><small>Не подтверждена</small></>}</span></span>;
}
function safeLink(raw: string) { try { const url = new URL(raw); return ['http:', 'https:'].includes(url.protocol) ? url.href : null; } catch { return null; } }

export default function OrganizerExchange({ gameId, adminMode, onRedrawn }: { gameId: string; adminMode: string; onRedrawn?: (message: string) => Promise<void> }) {
  const api = `/api/org/games/${gameId}/exchange?adminMode=${adminMode}`;
  const [data, setData] = useState<ExchangePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [offset, setOffset] = useState(0);
  const [clock, setClock] = useState(Date.now());
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ExchangeFilter>('all');
  const [budget, setBudget] = useState('all');
  const [sort, setSort] = useState('attention');
  const [view, setView] = useState<'pairs' | 'people'>('pairs');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [giftId, setGiftId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const redrawDialog = useRef<HTMLDialogElement>(null);
  const redrawPending = useRef(false);
  const [redrawConfirmation, setRedrawConfirmation] = useState<CorporateRedrawPreview | null>(null);
  const [redrawing, setRedrawing] = useState(false);
  const [redrawError, setRedrawError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const load = useCallback(async (signal?: AbortSignal) => {
    setRefreshing(true);
    try {
      const res = await fetch(api, { signal, cache: 'no-store' });
      const json = await responseJson(res, '/org/[id]');
      if (!res.ok) {
        if ([401, 403, 404].includes(res.status)) { setData(null); setSelectedId(null); }
        throw new Error(friendlyRequestError(json, 'Не удалось загрузить обмены'));
      }
      if (!signal?.aborted) { setData(json); setOffset(Date.parse(json.serverTime) - Date.now()); setClock(Date.now()); setError(null); }
    } catch (e) { if (!signal?.aborted) setError(e instanceof Error ? e.message : 'Не удалось загрузить обмены'); }
    finally { if (!signal?.aborted) setRefreshing(false); }
  }, [api]);
  useEffect(() => {
    const controller = new AbortController(); void load(controller.signal);
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(controller.signal); }, 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [load]);
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 15_000); return () => window.clearInterval(timer); }, []);
  const now = useMemo(() => new Date(clock + offset), [clock, offset]);
  const pairs = useMemo(() => data?.pairs ?? [], [data]);
  const stats = useMemo(() => exchangeStats(pairs, now), [pairs, now]);
  const budgets = useMemo(() => [...new Map(pairs.map(p => [p.budget.id, p.budget.title])).entries()], [pairs]);
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('ru');
    return pairs.filter(p => pairMatchesFilter(p, filter, now) && (budget === 'all' || p.budget.id === budget) && (!term || JSON.stringify(p).toLocaleLowerCase('ru').includes(term))).sort((a, b) => sort === 'name' ? (a.assignments[0]?.giver.name ?? '').localeCompare(b.assignments[0]?.giver.name ?? '', 'ru') : sort === 'number' ? a.number - b.number : Number(pairIssues(b, now).length > 0) - Number(pairIssues(a, now).length > 0) || a.number - b.number);
  }, [pairs, filter, budget, query, sort, now]);
  const selected = pairs.find(p => p.id === selectedId);
  const gift = selected?.assignments.find(g => g.id === giftId) ?? selected?.assignments[0];
  const selectedExists = Boolean(selected);
  useEffect(() => {
    const el = dialog.current;
    if (!selectedId || !selectedExists) { if (el?.open) el.close(); return; }
    if (el && !el.open) el.showModal();
    const old = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = old; };
  }, [selectedId, selectedExists]); // Keep the dialog open when polling replaces the DTO.
  function open(pair: ExchangePair, id?: string) { setFeedback(null); setSelectedId(pair.id); setGiftId(id ?? pair.assignments[0]?.id ?? null); if (dialog.current) dialog.current.scrollTop = 0; }
  function reset() { setQuery(''); setFilter('all'); setBudget('all'); }
  function confirmRedraw() {
    if (!data?.access.canEdit || !data.redraw?.available || redrawing) return;
    setRedrawConfirmation(data.redraw); setRedrawError(null);
    redrawDialog.current?.showModal();
  }
  async function repeatDraw() {
    if (!redrawConfirmation?.previousDrawRunId || redrawPending.current) return;
    redrawPending.current = true; setRedrawing(true); setRedrawError(null);
    try {
      const res = await fetch(`/api/org/games/${gameId}?adminMode=${adminMode}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'repeat_draw', previousDrawRunId: redrawConfirmation.previousDrawRunId, confirmed: true }),
      });
      const json = await responseJson(res, '/org/[id]');
      if (!res.ok) throw new Error(friendlyRequestError(json, 'Не удалось повторить жеребьёвку'));
      const text = `Повторная жеребьёвка завершена. Пар: ${json.drawRun.pairsCreated}, в ожидании: ${json.drawRun.waitlistedCount}. Участникам отправлены новые назначения.`;
      redrawDialog.current?.close(); setSelectedId(null); reset();
      setFeedback({ text }); await load();
      await onRedrawn?.(text);
    } catch (e) { setRedrawError(e instanceof Error ? e.message : 'Не удалось повторить жеребьёвку'); await load(); }
    finally { redrawPending.current = false; setRedrawing(false); }
  }
  function exportCsv() {
    const header = ['Пара', 'Даритель', 'Email дарителя', 'Логин дарителя', 'Телефон дарителя', 'Получатель', 'Email получателя', 'Логин получателя', 'Телефон получателя', 'Желание', 'Описание желания', 'Бюджет', 'Способ получения из заявки', 'Способ отправки от дарителя', 'Город', 'Адрес', 'Заказ / маска номера', 'Статус', 'Срок подтверждения', 'Срок отправки', 'Участие подтверждено', 'Отправлено', 'Прибыло', 'Доставка проверена', 'Данные открыты', 'Получено', 'Срок хранения', 'Наличие QR', 'Срок QR', 'Наличие текстового кода', 'Замечания'];
    const rows = filtered.flatMap(pair => pair.assignments.map(g => [number(pair), g.giver.name, g.giver.email ?? '', g.giver.login ?? '', g.giver.phone ?? '', g.recipient.name, g.recipient.email ?? '', g.recipient.login ?? '', g.recipient.phone ?? '', g.wish.title, g.wish.description, pair.budget.title, PROVIDER_NAMES[g.pickupPoint?.provider ?? g.order?.provider ?? ''] ?? '', PROVIDER_NAMES[g.order?.provider ?? ''] ?? '', g.pickupPoint?.city ?? '', g.pickupPoint?.address ?? '', g.order?.maskedOrderRef ?? '', ASSIGNMENT_STATUS_LABELS[g.status] ?? g.status, displayDate(g.acceptDeadlineAt), displayDate(g.shipDeadlineAt), ...[g.acceptedAt, g.shippedAt, g.arrivedAt, g.verifiedAt, g.releasedAt, g.receivedAt, g.pickup?.storageUntil ?? g.order?.storageUntil ?? null].map(displayDate), pickupStatus(g, now), g.pickup?.qrExpiresAt ? displayDate(g.pickup.qrExpiresAt) : '', g.pickup?.hasCode ? 'Добавлен' : 'Не указан', pairIssues(pair, now).join(' · ')]));
    const csv = '\uFEFF' + [header, ...rows].map(row => row.map(csvCell).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `dobrosanta-exchange-${gameId.slice(0, 8)}.csv`; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    setFeedback({ text: `Выгружены детали подарков: ${rows.length}.` });
  }
  async function remind(g: ExchangeGift) {
    setSending(true); setFeedback(null);
    try {
      const res = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ assignmentId: g.id }) });
      const json = await responseJson(res, '/org/[id]'); if (!res.ok) throw new Error(friendlyRequestError(json, 'Не удалось отправить напоминание'));
      setFeedback({ text: json.message });
    } catch (e) { setFeedback({ text: e instanceof Error ? e.message : 'Ошибка отправки', error: true }); }
    finally { setSending(false); }
  }
  async function copy(g: ExchangeGift, pair: ExchangePair) {
    const text = `${g.giver.name} → ${g.recipient.name}\nЖелание: ${g.wish.title}\nБюджет: ${pair.budget.title}\nПВЗ: ${[PROVIDER_NAMES[g.order?.provider ?? g.pickupPoint?.provider ?? ''], g.pickupPoint?.city, g.pickupPoint?.address].filter(Boolean).join(', ')}\nСтатус: ${ASSIGNMENT_STATUS_LABELS[g.status] ?? g.status}\nЗаказ: ${g.order?.maskedOrderRef ?? 'Не указан'}\nОтправка: ${displayDate(g.shippedAt)}\nСрок хранения: ${displayDate(g.pickup?.storageUntil ?? g.order?.storageUntil ?? null)}`;
    try { await navigator.clipboard.writeText(text); setFeedback({ text: 'Сводка подарка скопирована.' }); }
    catch { setFeedback({ text: 'Браузер не разрешил копирование. Можно выгрузить детали в CSV.', error: true }); }
  }
  if (!data) return <div className="ox"><div className={error ? 'alert alert-error' : 'detail-card'} role={error ? 'alert' : 'status'}>{error ?? 'Загружаем результаты жеребьёвки…'}{error && <button className="btn" onClick={() => void load()}>Повторить</button>}</div></div>;
  const reminder = gift && reminderForGift(gift, now);
  return <section className="ox" aria-label="Жеребьёвка и доставка">
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {feedback && !selected && <div className={`alert ${feedback.error ? 'alert-error' : 'alert-success'}`} role="status">{feedback.text}</div>}
    <div className="exchange-toolbar"><div>{data.game.drawAt ? <><span className="badge green"><Check size={12} />Жеребьёвка проведена</span><span className="draw-date">{formatShortMskDate(data.game.drawAt)}</span></> : <span className="badge gray">Жеребьёвка ещё не проведена</span>}</div><div className="exchange-actions"><button className="btn quiet" onClick={() => void load()} disabled={refreshing || redrawing} aria-label="Обновить детали обмена"><RefreshCw size={15} />{refreshing ? 'Обновляем…' : 'Обновить'}</button>{data.game.drawAt && data.access.canEdit && <button className="btn" disabled={!data.redraw?.available || redrawing} aria-describedby={data.redraw?.reason ? 'redraw-unavailable' : undefined} onClick={confirmRedraw}><RefreshCw size={15} />Повторить жеребьёвку</button>}<button className="btn" onClick={exportCsv} disabled={!pairs.length}><Download />Выгрузить детали обмена</button></div></div>
    {data.game.drawAt && data.access.canEdit && data.redraw?.reason && <p id="redraw-unavailable" className="redraw-hint">{data.redraw.reason}</p>}
    <div className="stats">
      <div className="stat"><div className="stat-top">Участники в обмене<Users /></div><div className="stat-value">{stats.participants}<em>{countLabel(stats.participants, 'сотрудник', 'сотрудника', 'сотрудников')}</em></div><div className="stat-note">{pairs.length} {countLabel(pairs.length, 'пара', 'пары', 'пар')} · {data.waiting.length} в ожидании</div></div>
      <div className="stat"><div className="stat-top">Подтвердили отправку<Package /></div><div className="stat-value">{stats.shipped}<em>/ {stats.total} подарков</em></div><div className="bar"><span style={{ width: `${stats.total ? stats.shipped / stats.total * 100 : 0}%` }} /></div></div>
      <div className="stat"><div className="stat-top">Подарки получены<Gift /></div><div className="stat-value">{stats.received}<em>/ {stats.total} подарков</em></div><div className="bar"><span style={{ width: `${stats.total ? stats.received / stats.total * 100 : 0}%`, background: '#c2a66f' }} /></div></div>
      <div className="stat attn"><div className="stat-top">Требуют внимания<AlertCircle /></div><div className="stat-value">{stats.attention}<em>{countLabel(stats.attention, 'пара', 'пары', 'пар')}</em></div><div className="stat-note">Сроки, QR-коды и обращения</div></div>
    </div>
    {stats.attention > 0 && <aside className="notice"><div className="note-content"><Clock /><span><strong>Есть важные обновления.</strong> {pairIssues(pairs.find(p => pairIssues(p, now).length)!, now)[0]}{stats.attention > 1 ? ` · всего пар, требующих внимания: ${stats.attention}` : ''}.</span></div><button onClick={() => { setFilter('attention'); heading.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}>Посмотреть<ArrowRight /></button></aside>}
    {data.waiting.length > 0 && <div className="detail-card waiting"><strong>Лист ожидания · {data.waiting.length}</strong><p>{data.waiting.map(w => `${w.name} — ${w.budget}`).join('; ')}.</p><p>Для этих участников пара пока не сформирована.</p></div>}
    <div className="section-title"><div><h2 ref={heading}>{view === 'pairs' ? 'Пары и движение подарков' : 'Участники и детали обмена'}</h2><p>Каждое направление обмена — под вашим контролем</p></div><div className="view-toggle" aria-label="Вид списка"><button className={view === 'pairs' ? 'active' : ''} aria-pressed={view === 'pairs'} onClick={() => setView('pairs')}><Grid2X2 />По парам</button><button className={view === 'people' ? 'active' : ''} aria-pressed={view === 'people'} onClick={() => setView('people')}><List />По участникам</button></div></div>
    <div className="toolbar"><label className="search"><Search /><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Найти сотрудника, желание, ПВЗ или номер заказа…" aria-label="Поиск по участникам и заказам" /></label><select aria-label="Бюджет подарка" value={budget} onChange={e => setBudget(e.target.value)}><option value="all">Все бюджеты</option>{budgets.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select><select aria-label="Сортировка" value={sort} onChange={e => setSort(e.target.value)}><option value="attention">Сначала требуют внимания</option><option value="name">По имени сотрудника</option><option value="number">По номеру пары</option></select></div>
    <div className="filters">{filters.map(([key, label]) => <button key={key} className={`filter ${filter === key ? 'active' : ''}`} onClick={() => setFilter(key)} aria-pressed={filter === key}>{label}<i>{pairs.filter(p => pairMatchesFilter(p, key, now)).length}</i></button>)}</div>
    <div className="results-note"><span>{view === 'pairs' ? `Показано пар: ${filtered.length} из ${pairs.length}` : `Показано направлений: ${filtered.reduce((n, p) => n + p.assignments.length, 0)}`}</span><span>Обновлено: {formatShortMskDate(data.serverTime)}</span></div>
    {!filtered.length ? <div className="empty"><p>{!pairs.length ? 'После жеребьёвки здесь появятся пары, адреса получения и статусы подарков.' : 'По этим условиям ничего не найдено.'}</p>{pairs.length > 0 && <button className="btn" onClick={reset}>Сбросить фильтры</button>}</div> : view === 'pairs' ? <div className="pair-list">{filtered.map(pair => {
      const label = pairLabel(pair, now), issues = pairIssues(pair, now);
      return <article className={`pair ${issues.length ? 'attention' : ''}`} key={pair.id}><header className="pair-head"><div className="pair-identity"><span className="pair-number">ПАРА {number(pair)}</span><div className="pair-names">{pair.assignments[0]?.giver.name ?? 'Нет назначения'}<ArrowLeftRight />{pair.assignments[0]?.recipient.name ?? 'Нет назначения'}</div></div><div className="pair-head-right"><span className="budget">{pair.budget.title}</span><span className={`badge ${label.tone}`}>{label.text}</span></div></header>{pair.assignments.map(g => <div className="gift-row" key={g.id}><div><div className="gift-title">{g.wish.title}</div><div className="gift-recipient">{g.giver.name}<ArrowRight />{g.recipient.name}</div></div><Provider gift={g} /><GiftState gift={g} now={now} paused={pair.status === 'HOLD' || pair.openTicketsCount > 0} /><span className={`qrstate ${qrExpired(g, now) || g.pickup?.revoked ? 'warn' : ''}`}><QrCode />{pickupStatus(g, now)}</span></div>)}<footer className="pair-bottom"><p className={issues.length ? 'warn' : ''}>{issues.length ? <AlertCircle /> : finishedPair(pair) ? <Check /> : <Clock />}<span>{issues[0] ?? (finishedPair(pair) ? 'Оба участника подтвердили получение подарков' : 'Сроки и история доступны в подробностях пары')}</span></p><button className="details-btn" onClick={() => open(pair)}>Подробнее<ArrowRight /></button></footer></article>;
    })}</div> : <div className="table-wrap"><table className="participants-table"><thead><tr><th>ДАРИТЕЛЬ → ПОЛУЧАТЕЛЬ</th><th>ЖЕЛАНИЕ</th><th>ПУНКТ ПОЛУЧЕНИЯ</th><th>ОТПРАВКА / ПОЛУЧЕНИЕ</th><th>ДЕТАЛИ</th></tr></thead><tbody>{filtered.flatMap(pair => pair.assignments.map(g => <tr key={g.id}><td><strong>{g.giver.name}</strong><small>→ {g.recipient.name}</small></td><td>{g.wish.title}<small>{pair.budget.title}</small></td><td><Provider gift={g} /><small>{g.pickupPoint?.address ?? 'Адрес не указан'}</small></td><td><GiftState gift={g} now={now} paused={pair.status === 'HOLD' || pair.openTicketsCount > 0} /><small>{g.shippedAt ? `Отправлен ${formatShortMskDate(g.shippedAt)}` : 'Отправка не подтверждена'}</small></td><td><button className="details-btn" onClick={() => open(pair, g.id)}>Открыть<ArrowRight /></button></td></tr>))}</tbody></table></div>}
    <p className="footnote"><Lock />Полные данные обмена доступны организатору этой компании. Действия с получением подарка остаются за участниками.</p>
    <dialog ref={redrawDialog} className="redraw-dialog" aria-labelledby="redraw-title" onCancel={e => { if (redrawing) e.preventDefault(); }}>
      <h2 id="redraw-title">Провести жеребьёвку заново?</h2>
      <p>Все действующие заявки, включая лист ожидания, будут случайно распределены по новым парам в своих бюджетах.</p>
      {redrawConfirmation && <p className="redraw-counts">Участников с заявками: <strong>{redrawConfirmation.totalEligible}</strong> · Пар: <strong>{redrawConfirmation.expectedPairs}</strong> · В ожидании: <strong>{redrawConfirmation.expectedWaitlist}</strong></p>}
      <p>Прежние назначения и подтверждения участия будут отменены. Старые коды и QR перестанут действовать в сервисе. Участники получат уведомления и должны будут заново подтвердить участие; сроки начнутся с момента новой жеребьёвки.</p>
      <p>Имена получателей могут частично совпасть с прежними. В группе из двух человек пара останется прежней.</p>
      <p className="redraw-hint">Используйте эту возможность, пока никто не оформил и не отправил подарок. История предыдущей жеребьёвки сохранится.</p>
      {redrawError && <p className="alert alert-error" role="alert">{redrawError}</p>}
      <div className="redraw-buttons"><button type="button" className="btn" disabled={redrawing} onClick={() => redrawDialog.current?.close()}>Оставить текущие пары</button><button type="button" className="btn primary" disabled={redrawing} onClick={() => void repeatDraw()}>{redrawing ? 'Распределяем…' : 'Подтвердить повторную жеребьёвку'}</button></div>
    </dialog>
    <dialog ref={dialog} aria-labelledby="exchange-detail-title" onClose={() => { setSelectedId(null); setFeedback(null); }} onClick={e => { if (e.target !== e.currentTarget) return; const rect = e.currentTarget.getBoundingClientRect(); if (e.clientX < rect.left || e.clientX > rect.right) e.currentTarget.close(); }}>
      {selected && gift && <><header className="drawer-top"><div className="drawer-title-row"><span className="drawer-eyebrow">ПАРА {number(selected)} · ПОДРОБНОСТИ ОБМЕНА</span><button className="icon-btn" aria-label="Закрыть подробности" onClick={() => dialog.current?.close()}><X /></button></div><h2 id="exchange-detail-title">{selected.assignments[0]?.giver.name}<span>↔</span>{selected.assignments[0]?.recipient.name}</h2><div className="drawer-meta"><span className={`badge ${pairLabel(selected, now).tone}`}>{pairLabel(selected, now).text}</span><span>{selected.budget.title}</span><span>{selected.assignments.length} {countLabel(selected.assignments.length, 'подарок', 'подарка', 'подарков')}</span></div></header><div className="drawer-body">
        <div className="direction-toggle" aria-label="Направление обмена">{selected.assignments.map(g => <button key={g.id} className={gift.id === g.id ? 'active' : ''} aria-pressed={gift.id === g.id} onClick={() => { setGiftId(g.id); setFeedback(null); }}>{g.giver.name}<ArrowRight />{g.recipient.name}</button>)}</div>
        {pairIssues(selected, now).length > 0 && <div className="delivery-note danger"><AlertCircle /><div>{pairIssues(selected, now).map(issue => <p key={issue}>{issue}</p>)}</div></div>}
        <section className="detail-card"><div className="detail-label"><Gift />ЖЕЛАНИЕ ПОЛУЧАТЕЛЯ</div><div className="gift-big"><span className="gift-illustration"><Gift /></span><div><h3>{gift.wish.title}</h3><p>{selected.budget.title} · {gift.recipient.name}</p></div></div><p className="wish-description">{gift.wish.description}</p>{gift.wish.interests && <p className="wish-description">Интересы: {gift.wish.interests}</p>}{gift.wish.dislikes && <p className="wish-description">Нежелательно: {gift.wish.dislikes}</p>}{gift.wish.productLinks.map((raw, i) => { const href = safeLink(raw); return href ? <a key={`${raw}-${i}`} className="product-link" href={href} target="_blank" rel="noopener noreferrer">Ссылка на пример подарка {i + 1}</a> : null; })}<div className="people-line"><span>Дарит <strong>{gift.giver.name}</strong></span><ArrowRight /><span>получает <strong>{gift.recipient.name}</strong></span></div></section>
        <section className="detail-card"><div className="detail-label"><MapPin />ПУНКТ ПОЛУЧЕНИЯ ИЗ ЗАЯВКИ</div><Provider gift={gift} full /><p className="address">{[gift.pickupPoint?.region, gift.pickupPoint?.city, gift.pickupPoint?.address].filter(Boolean).join(', ') || 'Адрес получения не указан'}</p>{gift.pickupPoint?.externalId && <p className="address-foot">Идентификатор ПВЗ: {gift.pickupPoint.externalId}</p>}{gift.pickupPoint?.altAddress && <p className="address-foot">Альтернативный адрес: {gift.pickupPoint.altAddress}</p>}<dl className="data-grid"><div><dt>Способ отправки от дарителя</dt><dd>{gift.order ? PROVIDER_NAMES[gift.order.provider] ?? gift.order.provider : 'Пока не указан'}</dd></div><div><dt>Заказ / маска номера</dt><dd>{gift.order?.maskedOrderRef ?? 'Не указан'}</dd></div><div><dt>Срок хранения / получения</dt><dd>{displayDate(gift.pickup?.storageUntil ?? gift.order?.storageUntil ?? null)}</dd></div><div><dt>Отправку подтвердил</dt><dd>{shippedGift(gift) ? gift.giver.name : 'Пока не подтверждена'}</dd></div><div><dt>Дата отправки</dt><dd>{displayDate(gift.shippedAt)}</dd></div><div><dt>Срок принятия желания</dt><dd>{displayDate(gift.acceptDeadlineAt)}</dd></div><div><dt>Срок отправки</dt><dd>{displayDate(gift.shipDeadlineAt)}</dd></div>{gift.order?.estimatedArrival && <div><dt>Ожидаемое прибытие</dt><dd>{displayDate(gift.order.estimatedArrival)}</dd></div>}</dl></section>
        <section className="detail-card"><div className="detail-label"><List />ИСТОРИЯ ЭТОГО ПОДАРКА</div><ol className="timeline">{([
          ['Участие подтверждено', gift.acceptedAt, `До ${displayDate(gift.acceptDeadlineAt)}`], ['Отправка подтверждена', gift.shippedAt, `До ${displayDate(gift.shipDeadlineAt)}`], ['Прибытие подтверждено', gift.arrivedAt, 'Подарок ещё не отмечен как прибывший'], ['Доставка проверена', gift.verifiedAt, 'Ожидает проверки подтверждения прибытия'], ['Данные получения открыты', gift.releasedAt, 'После взаимной проверки обеих доставок'], ['Получение подтверждено', gift.receivedAt, 'Получатель ещё не отметил получение'],
        ] as Array<[string, string | null, string]>).map(([label, at, pending]) => <li key={label}><span className={`step ${at ? '' : 'pending'}`}>{at && <Check />}</span><div><strong className={at ? '' : 'pending-text'}>{label}</strong><p>{at ? formatShortMskDate(at) : pending}</p></div></li>)}</ol></section>
        <section className="detail-card"><div className="detail-label"><QrCode />ДАННЫЕ ДЛЯ ПОЛУЧЕНИЯ</div><div className="qr-line"><div><strong>QR-код</strong><p>{gift.pickup?.qrExpiresAt ? `Срок: ${displayDate(gift.pickup.qrExpiresAt)}` : 'Участник пока не загрузил изображение'}</p>{gift.pickup?.qrUploadedAt && <p>Загружен: {formatShortMskDate(gift.pickup.qrUploadedAt)}</p>}</div><span className={`badge ${qrExpired(gift, now) || gift.pickup?.revoked ? 'red' : gift.pickup?.hasQr ? 'green' : 'gray'}`}>{gift.pickup?.revoked ? 'Отозван' : qrExpired(gift, now) ? 'Истёк' : gift.pickup?.hasQr ? 'Добавлен' : 'Не добавлен'}</span></div><div className="qr-line"><div><strong>Текстовый код</strong><p>Необязательное поле участника</p></div><span className={`badge ${gift.pickup?.hasCode ? 'green' : 'gray'}`}>{gift.pickup?.hasCode ? 'Добавлен' : 'Не указан'}</span></div></section>
        {gift.evidences.length > 0 && <section className="detail-card"><div className="detail-label"><FileText />ПОДТВЕРЖДЕНИЯ И ПРОВЕРКИ</div>{gift.evidences.map(e => <div className="evidence" key={e.id}><strong>{e.stage === 'ARRIVAL_PROOF' ? 'Прибытие подарка' : 'Отправка заказа'}</strong><span className={`badge ${e.verification === 'APPROVED' ? 'green' : e.verification === 'REJECTED' ? 'red' : 'amber'}`}>{({ APPROVED: 'Проверено', REJECTED: 'Отклонено', PENDING: 'На проверке' } as Record<string, string>)[e.verification] ?? e.verification}</span><p>{e.description}</p>{e.moderatorNote && <p>Комментарий проверки: {e.moderatorNote}</p>}<small>{formatShortMskDate(e.createdAt)}{e.verifiedAt && ` · проверено ${formatShortMskDate(e.verifiedAt)}`}</small></div>)}</section>}
        <section className="detail-card"><div className="detail-label"><Users />УЧАСТНИКИ</div>{[['Даритель', gift.giver], ['Получатель', gift.recipient]].map(([label, person]) => typeof person !== 'string' && <p className="contact-line" key={person.id}><strong>{String(label)}: {person.name}</strong><br />Email: {person.email ?? 'Не указан'} · Логин: {person.login ?? 'Не указан'}<br />Телефон: {person.phone ?? 'Не указан'}</p>)}</section>
        {reminder && <button className="btn primary drawer-action" disabled={!data.access.canEdit || sending || !['ACTIVE', 'RELEASED'].includes(selected.status) || selected.openTicketsCount > 0} onClick={() => void remind(gift)}><Bell />{sending ? 'Отправляем…' : reminder.label}</button>}
        <button className="btn drawer-action" onClick={() => void copy(gift, selected)} style={{ marginTop: 9 }}><FileText />Скопировать сводку этого подарка</button>
        {feedback && <div className={`alert ${feedback.error ? 'alert-error' : 'alert-success'}`} role="status" style={{ marginTop: 12 }}>{feedback.text}</div>}
        <p className="drawer-footnote">Все даты указаны по московскому времени.<br />Изображение QR и сам код здесь не раскрываются; видны их наличие и актуальность.</p>
      </div></>}
    </dialog>
  </section>;
}
