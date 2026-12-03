'use client';
import React from 'react';
import { ArrowRight, Check, Clock, Sparkles } from 'lucide-react';
import { formatMskDate } from '@/lib/format';
import { EXCHANGE_STAGES, type ParticipantNextStep } from '@/lib/participant-guidance';
export function ParticipantNextAction({ step, onAction, busy }: { step: ParticipantNextStep; onAction: () => void; busy: boolean }) {
  return <section className={`participant-next participant-next-${step.tone}`} aria-labelledby="participant-next-title"><span className="participant-next-icon"><Sparkles size={23} /></span><div className="participant-next-copy"><span className="participant-next-eyebrow">Ваш следующий шаг</span><h2 id="participant-next-title">{step.title}</h2><p>{step.text}</p>{step.deadline && <p className="participant-next-deadline"><Clock size={13} />Срок: {formatMskDate(step.deadline)}</p>}</div>{step.action && <button className="btn btn-primary btn-sm" onClick={onAction} disabled={busy}>{busy ? 'Загружаем…' : step.button}<ArrowRight size={15} /></button>}</section>;
}
export function ParticipantProgress({ step, complete }: { step: number; complete: boolean }) {
  return <div className="participant-progress"><p className="participant-progress-caption">{complete ? 'Все этапы обмена завершены' : `Этап ${step} из 5 · ${EXCHANGE_STAGES[step - 1]}`}</p><ol aria-label="Этапы обмена">{EXCHANGE_STAGES.map((label, index) => { const done = complete || index + 1 < step, current = !complete && index + 1 === step; return <li key={label} className={`${done ? 'done' : ''} ${current ? 'current' : ''}`} aria-current={current ? 'step' : undefined}><span className="participant-stage-number">{done ? <Check size={15} aria-hidden="true" /> : index + 1}</span><span className="participant-stage-label">{label}</span><span className="visually-hidden">{done ? 'Завершено' : current ? 'Текущий этап' : 'Впереди'}</span></li>; })}</ol></div>;
}
