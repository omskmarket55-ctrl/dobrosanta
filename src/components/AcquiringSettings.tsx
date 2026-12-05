'use client';

import React, { useEffect, useState } from 'react';
import { CreditCard, Copy, ShieldCheck } from 'lucide-react';
import { TAXATIONS, RECEIPT_TAXES, type AcquiringPublicSettings } from '@/lib/acquiring-contract';
import { friendlyRequestError } from '@/lib/client-diagnostics';

export default function AcquiringSettings() {
  const [settings, setSettings] = useState<AcquiringPublicSettings | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [notice, setNotice] = useState<string | null>(null);
  async function load() {
    setError(null);
    try { const r = await fetch('/api/admin/acquiring-settings', { cache: 'no-store' }); const j = await r.json(); if (!r.ok) throw new Error(friendlyRequestError(j, 'Не удалось загрузить эквайринг')); setSettings(j.settings); }
    catch (e) { setError(e instanceof Error ? e.message : 'Не удалось загрузить настройки'); }
  }
  useEffect(() => { void load(); }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!settings || busy) return; setBusy(true); setError(null); setNotice(null);
    try {
      const { mode, enabled, corporateEnabled, charityEnabled, terminalKey, receiptsEnabled, donationReceipts, taxation, tax } = settings;
      const r = await fetch('/api/admin/acquiring-settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode, enabled, corporateEnabled, charityEnabled, terminalKey, password, receiptsEnabled, donationReceipts, taxation, tax }) });
      const j = await r.json(); if (!r.ok) throw new Error(friendlyRequestError(j, 'Не удалось сохранить эквайринг'));
      setSettings(j.settings); setPassword(''); setNotice('Настройки сохранены и применены. Перезапуск сайта не требуется.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось сохранить настройки'); }
    finally { setBusy(false); }
  }
  if (!settings) return <div className="card">{error ? <><p role="alert">{error}</p><button className="btn btn-secondary" onClick={() => void load()}>Повторить загрузку</button></> : 'Загружаем настройки эквайринга…'}</div>;
  const set = <K extends keyof AcquiringPublicSettings>(key: K, value: AcquiringPublicSettings[K]) => setSettings(s => s ? { ...s, [key]: value } : s);
  return <section className="card acquiring-settings" aria-labelledby="acquiring-title">
    <div><span className="eyebrow"><CreditCard size={16} /> Оплата на сайте</span><h2 className="h3-card" id="acquiring-title">Эквайринг Т‑Банка</h2><p>Введите данные терминала из кабинета Т‑Бизнеса и выберите, какие платежи принимать.</p></div>
    {error && <div className="alert alert-error" role="alert">{error}</div>}{notice && <div className="alert alert-success" role="status">{notice}</div>}
    <form onSubmit={save}>
      <label className="acquiring-check"><input type="checkbox" checked={settings.enabled} onChange={e => set('enabled', e.target.checked)} />Принимать платежи на сайте</label>
      <div className="field"><label htmlFor="acquiring-mode">Режим работы</label><select className="select" id="acquiring-mode" value={settings.mode} onChange={e => set('mode', e.target.value as AcquiringPublicSettings['mode'])}>
        <option value="sandbox">Демонстрация — без обращения в банк</option><option value="test">Тестовый терминал банка — без реальных списаний</option><option value="live">Реальные платежи</option>
      </select></div>
      <p className="acquiring-hint">{settings.mode === 'live' ? 'Покупатель перейдёт на защищённую платёжную страницу Т‑Банка. Оплата подтверждается уведомлением банка.' : settings.mode === 'test' ? 'Используйте тестовый терминал и тестовые карты из кабинета банка.' : 'Оплата имитируется внутри сайта. Банковская карта не нужна.'}</p>
      {settings.mode !== 'sandbox' && <div className="grid-2">
        <div className="field"><label htmlFor="acquiring-key">Ключ терминала (TerminalKey)</label><input id="acquiring-key" className="input" value={settings.terminalKey} maxLength={20} autoComplete="off" spellCheck={false} onChange={e => set('terminalKey', e.target.value)} /><small>Из настроек интернет-эквайринга в Т‑Бизнесе.</small></div>
        <div className="field"><label htmlFor="acquiring-password">Пароль терминала</label><input id="acquiring-password" className="input" type="password" value={password} maxLength={256} autoComplete="new-password" placeholder={settings.hasPassword ? 'Сохранён — оставьте пустым, чтобы не менять' : 'Введите пароль терминала'} onChange={e => setPassword(e.target.value)} /><small>Пароль для API, а не пароль входа в Т‑Бизнес. При смене режима или ключа введите его заново.</small></div>
      </div>}
      <fieldset><legend>Назначение платежей</legend><label className="acquiring-check"><input type="checkbox" checked={settings.corporateEnabled} onChange={e => set('corporateEnabled', e.target.checked)} />Оплата корпоративных тарифов и повышения тарифа</label><label className="acquiring-check"><input type="checkbox" checked={settings.charityEnabled} onChange={e => set('charityEnabled', e.target.checked)} />Добровольные взносы на помощь животным</label><p className="acquiring-hint">Взносы учитываются отдельно от корпоративной выручки.</p></fieldset>
      <fieldset><legend>Электронные чеки</legend><label className="acquiring-check"><input type="checkbox" checked={settings.receiptsEnabled} onChange={e => set('receiptsEnabled', e.target.checked)} />Передавать в кассу банка данные чека за корпоративный тариф</label><label className="acquiring-check"><input type="checkbox" checked={settings.donationReceipts} onChange={e => set('donationReceipts', e.target.checked)} />Передавать данные чека за добровольный взнос</label>
        <p className="acquiring-hint">Включайте передачу чеков, если онлайн-касса подключена к вашему терминалу. Для тарифов используется email компании, для взносов появится поле email для чека. При выключенных опциях сайт не передаёт чек в банк.</p>
        {(settings.receiptsEnabled || settings.donationReceipts) && <div className="grid-2"><div className="field"><label htmlFor="acquiring-taxation">Система налогообложения</label><select id="acquiring-taxation" className="select" required value={settings.taxation} onChange={e => set('taxation', e.target.value)}><option value="">Выберите систему</option>{Object.entries(TAXATIONS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></div><div className="field"><label htmlFor="acquiring-tax">НДС в чеке</label><select id="acquiring-tax" className="select" value={settings.tax} onChange={e => set('tax', e.target.value)}>{Object.entries(RECEIPT_TAXES).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></div></div>}
      </fieldset>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить настройки эквайринга'}</button>
    </form>
    <div className="card-frost"><h3>Уведомления об оплате</h3><p>В настройках терминала укажите адрес уведомлений (NotificationURL) и включите отправку статусов:</p><div className="acquiring-webhook"><code>{settings.notificationUrl}</code><button className="btn btn-secondary btn-sm" type="button" onClick={async () => { try { await navigator.clipboard.writeText(settings.notificationUrl); setNotice('Адрес уведомлений скопирован.'); } catch { setNotice('Выделите и скопируйте адрес вручную.'); } }}><Copy size={15} />Скопировать</button></div><p className="acquiring-hint">Сайт также передаёт этот адрес при создании каждого платежа. Поддерживается одностадийная оплата с автоматическим подтверждением.</p></div>
    <p className="acquiring-hint"><ShieldCheck size={16} /> Пароль хранится зашифрованным. Настройки доступны только суперадминистратору. Возврат покупателя на сайт сам по себе не подтверждает оплату.</p>
  </section>;
}
