'use client';

import { friendlyRequestError, monitoredFetch, responseJson } from '@/lib/client-diagnostics';

import React, { useState } from 'react';
import { LifeBuoy, CheckCircle2, AlertCircle } from 'lucide-react';

const fetch = monitoredFetch('/support');

export default function SupportPage() {
  const [form, setForm] = useState({
    category: 'OTHER',
    subject: '',
    message: '',
  });
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await responseJson(res, '/support');
      if (!res.ok) {
        setError(friendlyRequestError(data, 'Войдите в аккаунт, чтобы отправить обращение'));
        return;
      }
      setSent(true);
      setForm({ category: 'OTHER', subject: '', message: '' });
    } catch {
      setError('Сетевая ошибка');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="section">
      <div className="container" style={{ maxWidth: 680 }}>
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <LifeBuoy size={26} color="#174D3D" />
            <div>
              <span className="eyebrow" style={{ marginBottom: 2 }}>Служба заботы ДоброСанты</span>
              <h1 className="h2-section" style={{ fontSize: '1.8rem' }}>Поддержка и разрешение споров</h1>
            </div>
          </div>

          <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginBottom: 22 }}>
            Если возникла задержка отправки, истекает срок хранения в ПВЗ, код выдачи не подошёл или
            нужно изменить адрес после закрытия регистрации — напишите нам.
          </p>

          {sent && (
            <div className="alert alert-success" style={{ marginBottom: 18 }}>
              <CheckCircle2 size={18} />
              <span>Обращение зарегистрировано! Модератор рассмотрит его и отправит ответ в личный кабинет.</span>
            </div>
          )}

          {error && (
            <div className="alert alert-error" style={{ marginBottom: 18 }}>
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }}>
            <div className="field">
              <label htmlFor="sup-cat">Категория обращения</label>
              <select
                id="sup-cat"
                className="select"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                <option value="DELAY">Задержка отправки или доставки</option>
                <option value="INVALID_CODE">Проблема с кодом выдачи в ПВЗ</option>
                <option value="DAMAGE">Неподходящий товар или брак</option>
                <option value="DECLINE">Отказ от участия</option>
                <option value="CORPORATE">Вопрос по корпоративной игре / документам</option>
                <option value="OTHER">Другой вопрос</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="sup-subj">Тема *</label>
              <input
                id="sup-subj"
                className="input"
                required
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="Кратко опишите вопрос"
              />
            </div>

            <div className="field">
              <label htmlFor="sup-msg">Подробности *</label>
              <textarea
                id="sup-msg"
                className="textarea"
                required
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                placeholder="Укажите номер игры, ПВЗ и суть ситуации..."
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Отправляем...' : 'Отправить обращение'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
