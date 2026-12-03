'use client';

import { friendlyRequestError, monitoredFetch, responseJson } from '@/lib/client-diagnostics';

import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, Upload, RefreshCw } from 'lucide-react';
import { MAX_PICKUP_QR_BYTES, PICKUP_QR_WARNING, pickupQrTiming } from '@/lib/pickup-time';
import { formatMskDate } from '@/lib/format';

const fetch = monitoredFetch('/account');

export interface PickupViewData {
  pickupCode: string;
  pickupQr: string | null;
  qrExpiresAt: string | null;
  qrExpired: boolean;
  serverTime: string;
}

function useServerClock(serverTime?: string) {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (serverTime) setOffset(Date.parse(serverTime) - Date.now());
  }, [serverTime]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return new Date(now + offset);
}

export function PickupDetailsForm({ assignmentId, onSaved }: { assignmentId: string; onSaved: (message: string) => void }) {
  const [saved, setSaved] = useState<PickupViewData | null>(null);
  const [code, setCode] = useState('');
  const [qr, setQr] = useState<string | null | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const now = useServerClock(saved?.serverTime);
  const expired = Boolean(saved?.qrExpiresAt && new Date(saved.qrExpiresAt) <= now);
  const preview = qr === undefined ? (expired ? null : saved?.pickupQr) : qr;
  const lateUpload = Boolean(qr) && pickupQrTiming(now).isLate;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/assignments/${assignmentId}/pickup-details`, { signal: controller.signal, cache: 'no-store' })
      .then(async res => {
        const data = await responseJson(res, '/account');
        if (!res.ok) throw new Error(friendlyRequestError(data, 'Не удалось загрузить данные получения'));
        setSaved(data); setCode(data.pickupCode);
      }).catch(e => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [assignmentId]);

  async function selectFile(file?: File) {
    if (!file) return;
    setError(null); setWarning(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setError('Выберите PNG, JPG или WebP'); return; }
    if (file.size > MAX_PICKUP_QR_BYTES) { setError('Размер QR-кода не должен превышать 2 МБ'); return; }
    setReading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reader.onabort = () => reject(new Error('Не удалось прочитать изображение'));
        reader.readAsDataURL(file);
      });
      setQr(dataUrl);
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось прочитать изображение'); }
    finally { setReading(false); }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/assignments/${assignmentId}/pickup-details`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pickupCode: code, ...(qr !== undefined ? { pickupQr: qr } : {}) }),
      });
      const data = await responseJson(res, '/account');
      if (!res.ok) throw new Error(friendlyRequestError(data, 'Не удалось сохранить данные получения'));
      setSaved(data); setCode(data.pickupCode); setQr(undefined); setWarning(data.warning);
      onSaved(data.message);
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось сохранить данные получения'); }
    finally { setBusy(false); }
  }

  return <form className="card-frost pickup-details" onSubmit={save} aria-busy={loading || busy || reading}>
    <h4>Данные для получения заказа</h4>
    <p className="pickup-hint">QR-код и код получения необязательны. Их можно добавить сейчас или обновить позже. Получатель увидит их после взаимной проверки доставок.</p>
    {loading ? <p>Загружаем данные…</p> : <>
      <div className="field"><label htmlFor={`${id}-code`}>Код для получения (необязательно)</label><input id={`${id}-code`} className="input" maxLength={200} value={code} onChange={e => setCode(e.target.value)} disabled={busy || !saved} autoComplete="off" placeholder="Например, 123 456" /></div>
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => { void selectFile(e.target.files?.[0]); e.target.value = ''; }} />
      <button type="button" className="btn btn-secondary btn-sm" disabled={busy || reading || !saved} onClick={() => inputRef.current?.click()}><Upload size={16} />{reading ? 'Читаем изображение…' : preview || saved?.qrExpiresAt ? 'Заменить QR-код' : 'Загрузить QR-код'}</button>
      <p className="pickup-hint">PNG, JPG или WebP, до 2 МБ. QR-коды обычно действуют до 00:00 МСК ближайшей ночи.</p>
      {preview && <img className="pickup-qr" src={preview} alt="QR-код для получения заказа" />}
      {qr !== undefined && qr && <p className="pickup-hint">Новый QR-код выбран. Нажмите «Сохранить данные получения».</p>}
      {qr === undefined && saved?.qrExpiresAt && <p className="pickup-hint">{expired ? 'Срок QR-кода истёк. Загрузите актуальный код.' : `QR-код сохранён до ${formatMskDate(saved.qrExpiresAt)}`}</p>}
      {(preview || saved?.qrExpiresAt) && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setQr(null); setWarning(null); }}>Убрать QR-код</button>}
      {(lateUpload || warning) && <div className="alert alert-warning" role="alert"><AlertCircle size={18} /><span>{warning || PICKUP_QR_WARNING}</span></div>}
      <button className="btn btn-primary btn-sm" disabled={busy || reading || !saved}>{busy ? 'Сохраняем…' : 'Сохранить данные получения'}</button>
    </>}
    {error && <div className="alert alert-error" role="alert">{error}</div>}
  </form>;
}

export function PickupDetailsView({ details, onRefresh }: { details: PickupViewData; onRefresh: () => void }) {
  const now = useServerClock(details.serverTime);
  const expired = details.qrExpired || Boolean(details.qrExpiresAt && new Date(details.qrExpiresAt) <= now);
  return <div className="pickup-details">
    {details.pickupCode && <div><strong>Код для получения</strong><p className="pickup-code">{details.pickupCode}</p></div>}
    {details.pickupQr && !expired && <><img className="pickup-qr" src={details.pickupQr} alt="QR-код для получения вашего подарка" /><p className="pickup-hint">QR-код обычно действует до {formatMskDate(details.qrExpiresAt!)}. Если он не подходит, попросите дарителя обновить данные.</p></>}
    {expired && <p className="alert alert-warning">Срок QR-кода истёк. Попросите обновить QR-код и проверьте данные снова.</p>}
    {!details.pickupCode && !details.pickupQr && !expired && <p className="pickup-hint">QR-код и код получения пока не добавлены. Для обмена в офисе они могут не требоваться.</p>}
    <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh}><RefreshCw size={15} />Обновить данные выдачи</button>
  </div>;
}
