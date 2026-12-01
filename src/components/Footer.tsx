import React from 'react';
import Link from 'next/link';
import { Logo } from './Logo';
import { getPlatformSettings } from '@/lib/settings';

export async function Footer() {
  const settings = await getPlatformSettings();

  return (
    <footer
      style={{
        background: 'var(--color-pine-deep)',
        color: 'rgba(250, 248, 243, 0.82)',
        padding: '64px 0 36px',
        marginTop: 40,
      }}
    >
      <div className="container">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 36,
            paddingBottom: 40,
            borderBottom: '1px solid rgba(250, 248, 243, 0.12)',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Logo size={40} light showTagline />
            <p style={{ fontSize: 14, lineHeight: 1.6, color: 'rgba(250,248,243,0.72)' }}>
              Новогодняя платформа взаимного обмена подарками, корпоративных игр и прозрачной
              помощи приютам для животных.
            </p>
            <p style={{ fontSize: 12, color: 'rgba(250,248,243,0.52)' }}>
              Сервис не является маркетплейсом и не хранит денежные средства на покупку подарков
              участников.
            </p>
          </div>

          <div>
            <h4
              style={{
                color: '#FAF8F3',
                fontSize: 14,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                marginBottom: 14,
              }}
            >
              Участникам
            </h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10, fontSize: 14 }}>
              <li><Link href="/how-it-works">Как это работает</Link></li>
              <li><Link href="/guides">Гиды по Тайному Санте</Link></li>
              <li><Link href="/rules">Правила и безопасность</Link></li>
              <li><Link href="/register">Загадать подарок</Link></li>
              <li><Link href="/account">Личный кабинет</Link></li>
              <li><Link href="/support">Поддержка и споры</Link></li>
            </ul>
          </div>

          <div>
            <h4
              style={{
                color: '#FAF8F3',
                fontSize: 14,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                marginBottom: 14,
              }}
            >
              Компаниям и добро
            </h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10, fontSize: 14 }}>
              <li><Link href="/corporate">Тарифы для компаний</Link></li>
              <li><Link href="/corporate/office">Тайный Санта в офисе</Link></li>
              <li><Link href="/corporate/remote">Для удалённой команды</Link></li>
              <li><Link href="/corporate/new">Создать корпоративную игру</Link></li>
              <li><Link href="/charity">Подари тепло хвостикам</Link></li>
              <li><Link href="/charity/reports">Отчёты по помощи животным</Link></li>
            </ul>
          </div>

          <div>
            <h4
              style={{
                color: '#FAF8F3',
                fontSize: 14,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                marginBottom: 14,
              }}
            >
              Документы
            </h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10, fontSize: 14 }}>
              <li><Link href="/legal/privacy">Политика конфиденциальности</Link></li>
              <li><Link href="/legal/pdn-consent">Согласие на обработку ПДн</Link></li>
              <li><Link href="/legal/terms">Пользовательское соглашение</Link></li>
              <li><Link href="/legal/corporate-offer">Публичная оферта (компаниям)</Link></li>
              <li><Link href="/legal/charity-offer">Условия помощи животным</Link></li>
            </ul>
          </div>
        </div>

        <div
          style={{
            paddingTop: 24,
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: 12,
            fontSize: 13,
            color: 'rgba(250, 248, 243, 0.58)',
          }}
        >
          <div>
            © 2026 ДоброСанта (dobrosanta.ru). Сезон 2026/2027 • 18+
            {settings.operatorName && (
              <div style={{ fontSize: 12, marginTop: 4, color: 'rgba(250, 248, 243, 0.52)' }}>
                {settings.operatorName}
                {settings.inn ? ` · ИНН ${settings.inn}` : ''}
                {settings.ogrn ? ` · ОГРН(ИП) ${settings.ogrn}` : ''}
                {settings.contactEmail ? ` · ${settings.contactEmail}` : ''}
              </div>
            )}
          </div>
          <span>Все сроки синхронизированы по серверному времени (МСК)</span>
        </div>
      </div>
    </footer>
  );
}
