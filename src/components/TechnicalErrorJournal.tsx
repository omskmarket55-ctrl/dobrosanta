'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import { ERROR_LABELS, OPERATION_LABELS, PAGE_LABELS, type TechnicalCode, type TechnicalOperation } from '@/lib/technical-error-contract';
import { formatShortMskDate } from '@/lib/format';
interface ErrorRow { id: string; createdAt: string; source: string; operation: TechnicalOperation; method: string; code: TechnicalCode; providerCode: string | null; status: number }
const labels: Record<string, string> = { ...OPERATION_LABELS, ...PAGE_LABELS };
export default function TechnicalErrorJournal() {
  const [rows, setRows] = useState<ErrorRow[]>([]), [total, setTotal] = useState(0), [cursor, setCursor] = useState<string | null>(null);
  const [days, setDays] = useState('1'), [source, setSource] = useState('all'), [operation, setOperation] = useState(''), [code, setCode] = useState(''), [id, setId] = useState(''), [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [notice, setNotice] = useState<string | null>(null);
  const sequence = useRef(0);
  const load = useCallback(async (next?: string, signal?: AbortSignal) => {
    const n = ++sequence.current; setBusy(true); setError(null);
    try {
      const params = new URLSearchParams({ days, source });
      if (operation) params.set('operation', operation); if (code) params.set('code', code); if (id) params.set('id', id); if (next) params.set('cursor', next);
      const res = await fetch(`/api/admin/technical-errors?${params}`, { cache: 'no-store', signal }); const data = await res.json();
      if (signal?.aborted || n !== sequence.current) return;
      if (!res.ok) { if ([401, 403].includes(res.status)) setRows([]); throw new Error(data.error ?? 'Не удалось загрузить журнал'); }
      setRows(prev => next ? [...prev, ...data.rows] : data.rows); setTotal(data.total); setCursor(data.nextCursor);
    } catch (e) { if (!signal?.aborted && n === sequence.current) setError(e instanceof Error ? e.message : 'Не удалось загрузить журнал'); }
    finally { if (!signal?.aborted && n === sequence.current) setBusy(false); }
  }, [days, source, operation, code, id]);
  useEffect(() => { const controller = new AbortController(); setRows([]); void load(undefined, controller.signal); return () => controller.abort(); }, [load]);
  function filterId(e: React.FormEvent) {
    e.preventDefault(); const value = search.trim();
    if (value && !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)) { setError('Введите номер ошибки целиком, в формате UUID.'); return; }
    setId(value); if (value) setDays('30');
  }
  return <section className="card technical-journal" aria-labelledby="technical-journal-title"><div className="technical-journal-heading"><div><h2 className="h3-card" id="technical-journal-title">Технические ошибки</h2><p>Время, раздел и тип сбоя. Журнал не содержит содержимого форм, паролей, кодов подтверждения и QR. В журнале показаны последние 30 дней.</p></div><button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void load()}><RefreshCw size={15} />Обновить журнал</button></div>
    <div className="technical-journal-filters"><label>Период<select className="select" value={days} onChange={e => setDays(e.target.value)}><option value="1">Последние сутки</option><option value="7">7 дней</option><option value="30">30 дней</option></select></label><label>Источник<select className="select" value={source} onChange={e => setSource(e.target.value)}><option value="all">Все источники</option><option value="server">Сервер</option><option value="client">Браузер</option></select></label><label>Раздел<select className="select" value={operation} onChange={e => setOperation(e.target.value)}><option value="">Все разделы</option>{Object.entries(labels).map(([key, name]) => <option key={key} value={key}>{name} · {key}</option>)}</select></label><label>Тип сбоя<select className="select" value={code} onChange={e => setCode(e.target.value)}><option value="">Все типы</option>{Object.entries(ERROR_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label></div>
    <form className="technical-journal-search" onSubmit={filterId}><label htmlFor="technical-reference">Номер ошибки<input className="input" id="technical-reference" value={search} onChange={e => setSearch(e.target.value)} placeholder="Например, номер из сообщения участника" maxLength={36} /></label><button className="btn btn-primary btn-sm" disabled={busy}>Найти</button>{id && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setId(''); setSearch(''); }}>Сбросить номер</button>}</form>
    {error && <div className="alert alert-error" role="alert">{error}</div>}{notice && <p role="status">{notice}</p>}<p className="technical-journal-count" role="status">{busy ? 'Загружаем…' : `Записей по фильтру: ${total}. Показано: ${rows.length}.`}</p>
    <div className="table-wrap"><table className="table"><thead><tr><th>Время МСК</th><th>Раздел</th><th>Источник</th><th>Тип сбоя</th><th>Номер ошибки</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td>{formatShortMskDate(row.createdAt)}</td><td><strong>{labels[row.operation] ?? 'Сервис'}</strong><small>{row.method === 'RENDER' ? 'Страница' : row.method} {row.operation}</small></td><td>{row.source === 'server' ? 'Сервер' : 'Браузер'}{row.status > 0 && <small>HTTP {row.status}</small>}</td><td>{ERROR_LABELS[row.code] ?? 'Непредвиденная ошибка'}{row.providerCode && <small>{row.providerCode}</small>}</td><td><code>{row.id}</code><button type="button" className="btn btn-ghost btn-sm" aria-label={`Скопировать номер ${row.id}`} onClick={async () => { try { await navigator.clipboard.writeText(row.id); setNotice('Номер ошибки скопирован.'); } catch { setNotice('Браузер не разрешил копирование. Выделите номер вручную.'); } }}><Copy size={14} /></button></td></tr>)}</tbody></table></div>
    {!busy && !rows.length && !error && <p className="technical-journal-empty">За выбранный период ошибок по этим условиям нет.</p>}{cursor && <button className="btn btn-secondary" disabled={busy} onClick={() => void load(cursor)}>Показать ещё</button>}
  </section>;
}
