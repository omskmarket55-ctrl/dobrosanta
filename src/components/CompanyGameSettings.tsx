'use client';
import { useEffect, useState } from 'react';
import { allowedProviders, PROVIDERS, PROVIDER_NAMES } from '@/lib/corporate-options';
type Settings = { title: string; welcomeText: string; allowedTierSlugs: string[]; allowedProviders: string[]; officeAddress: string; registrationEndsAt: string; drawScheduledAt: string };
const msk = (value: string) => new Date(new Date(value).getTime() + 3 * 3600000).toISOString().slice(0, 16);
export default function CompanyGameSettings({ api, editable, onSaved }: { api: string; editable: boolean; onSaved: () => void }) {
  const [form, setForm] = useState<Settings | null>(null);
  const [tiers, setTiers] = useState<Array<{ slug: string; title: string }>>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(api, { signal: controller.signal }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); const g = j.game;
      setTiers(j.budgetTiers); setForm({ title: g.title, welcomeText: g.welcomeText ?? '', allowedTierSlugs: g.allowedTierSlugs.length ? g.allowedTierSlugs : j.budgetTiers.map((t: { slug: string }) => t.slug), allowedProviders: allowedProviders({ ...g, type: 'CORPORATE' }), officeAddress: g.officeAddress ?? '', registrationEndsAt: g.registrationEndsAt, drawScheduledAt: g.drawScheduledAt });
    }).catch(e => { if (e.name !== 'AbortError') setMessage(e.message); });
    return () => controller.abort();
  }, [api]);
  const toggle = (field: 'allowedTierSlugs' | 'allowedProviders', value: string) => {
    setForm(prev => prev ? { ...prev, [field]: prev[field].includes(value) ? prev[field].filter(x => x !== value) : [...prev[field], value] } : prev);
  };
  async function save() {
    if (!form) return;
    if (!form.allowedTierSlugs.length || !form.allowedProviders.length) { setMessage('Выберите хотя бы один бюджет и один способ получения.'); return; }
    setBusy(true); setMessage('');
    try {
      const r = await fetch(api, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'configure_game', ...form }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      setMessage('Настройки игры сохранены.'); onSaved();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Ошибка сохранения'); } finally { setBusy(false); }
  }
  return <section className="card" style={{ marginBottom: 24 }}>
    <h2 className="h3-card" style={{ marginBottom: 16 }}>Настройки корпоративной игры</h2>
    {message && <div role="status" className="alert alert-info">{message}</div>}
    {!form ? <p>Загрузка настроек...</p> : <fieldset disabled={!editable || busy} style={{ border: 0, padding: 0, display: 'grid', gap: 18 }}>
      <label className="field">Название игры<input className="input" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></label>
      <label className="field">Приветствие для сотрудников<textarea className="input" value={form.welcomeText} onChange={e => setForm({ ...form, welcomeText: e.target.value })} /></label>
      <div><h3 className="h3-card">Бюджет подарка</h3><p>Можно оставить один диапазон или разрешить несколько.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginTop: 10 }}>{tiers.map(t => <label key={t.slug}><input type="checkbox" checked={form.allowedTierSlugs.includes(t.slug)} onChange={() => toggle('allowedTierSlugs', t.slug)} /> {t.title}</label>)}</div>
      </div>
      <div><h3 className="h3-card">Разрешённые способы получения</h3><p>Оставьте только офис, только ПВЗ или нужное сочетание.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginTop: 10 }}>{PROVIDERS.map(p => <label key={p}><input type="checkbox" checked={form.allowedProviders.includes(p)} onChange={() => toggle('allowedProviders', p)} /> {PROVIDER_NAMES[p]}</label>)}</div>
      </div>
      {form.allowedProviders.includes('CORPORATE_OFFLINE') && <label className="field">Место обмена в офисе<input className="input" placeholder="Адрес офиса, комната или место встречи" value={form.officeAddress} onChange={e => setForm({ ...form, officeAddress: e.target.value })} /></label>}
      <div className="grid-2">{([['registrationEndsAt', 'Принимать заявки до'], ['drawScheduledAt', 'Дата и время жеребьёвки']] as const).map(([field, label]) => <label className="field" key={field}>{label} (МСК)<input type="datetime-local" className="input" value={msk(form[field])} onChange={e => { if (e.target.value) setForm({ ...form, [field]: new Date(`${e.target.value}+03:00`).toISOString() }); }} /></label>)}</div>
      <p>После закрытия приёма сотрудники не смогут подавать и менять заявки. Настройки фиксируются после жеребьёвки.</p>
      {editable && <button type="button" className="btn btn-primary" onClick={save}>Сохранить настройки игры</button>}
    </fieldset>}
  </section>;
}
