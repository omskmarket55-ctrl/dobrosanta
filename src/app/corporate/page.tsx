import { PageStructuredData, StructuredData } from '@/components/StructuredData';
import { absoluteUrl, ORGANIZATION_ID } from '@/lib/seo';
import { pageMetadata } from '@/lib/seo';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Building2, Users, FileText, ShieldCheck, ArrowRight, CheckCircle2 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { formatRubles } from '@/lib/format';

export const metadata: Metadata = pageMetadata('/corporate', 'Тайный Санта для коллег и компаний', 'Организуйте корпоративного Тайного Санту: закрытая игра, приглашения сотрудников, бюджеты подарков, офис или ПВЗ, настройки жеребьёвки. Тариф на 30 дней.');

export const dynamic = 'force-dynamic';

export default async function CorporatePage() {
  const plans = await prisma.plan.findMany({
    where: { isActive: true },
    orderBy: { priceKopecks: 'asc' },
  });

  return (
    <div className="section">
      <div className="container">
        <PageStructuredData path="/corporate" title="Тайный Санта для коллег и компаний" description="Закрытая корпоративная игра с бюджетами, приглашениями и настройками выдачи подарков" breadcrumbs={[{ name: 'Главная', path: '/' }, { name: 'Для компаний', path: '/corporate' }]} />
        <StructuredData data={{ '@context': 'https://schema.org', '@type': 'Service', name: 'Корпоративный Тайный Санта', serviceType: 'Организация закрытой игры по обмену подарками', url: absoluteUrl('/corporate'), provider: { '@id': ORGANIZATION_ID }, offers: plans.map(plan => ({ '@type': 'Offer', name: plan.name, description: `${plan.description} Доступ к игре на 30 дней после оплаты.`, price: plan.priceKopecks / 100, priceCurrency: 'RUB', url: absoluteUrl(`/corporate/new?plan=${plan.code}`) })) }} />
        <div className="grid-2" style={{ alignItems: 'center', gap: 40, marginBottom: 56 }}>
          <div>
            <span className="eyebrow">Для команд и компаний • Доступ на 30 дней</span>
            <h1 className="h1-hero" style={{ marginBottom: 16 }}>
              Закрытый Тайный Санта для вашей команды
            </h1>
            <p className="lead" style={{ marginBottom: 24 }}>
              Изолированное корпоративное пространство, персональная ссылка-приглашение и QR-код,
              оплата картой Т-Банка или безналичный счёт для юрлиц с актом оказанных услуг.
              Сначала сохраните компанию, затем выставьте счёт в кабинете.
              Сотрудники участвуют бесплатно по приглашению. Телефон и email для участия не обязательны.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Link href="/corporate/new" className="btn btn-primary">
                <Building2 size={18} />
                Создать игру для компании
              </Link>
              <Link href="/login" className="btn btn-secondary">
                Войти в кабинет организатора
              </Link>
            </div>
          </div>

          <div
            style={{
              borderRadius: 'var(--radius-xl)',
              overflow: 'hidden',
              boxShadow: 'var(--shadow-lg)',
              border: '1px solid var(--color-border-gold)',
            }}
          >
            <img
              src="/images/corporate-exchange.jpg"
              width={1376} height={768} fetchPriority="high" decoding="async"
              alt="Корпоративный обмен подарками в офисе"
              style={{ width: '100%', height: 'auto', display: 'block' }}
            />
          </div>
        </div>

        <section className="grid-2" style={{ marginBottom: 40 }} aria-label="Форматы игры"><Link href="/corporate/office" className="card card-interactive"><h2 className="h3-card">Тайный Санта в офисе</h2><p>Один бюджет, место встречи и обмен подарками в своей команде — без обязательного ПВЗ.</p></Link><Link href="/corporate/remote" className="card card-interactive"><h2 className="h3-card">Тайный Санта для удалённой команды</h2><p>Коллеги из разных городов, выбранные компанией способы получения и понятные сроки доставки.</p></Link></section>
        <p style={{ marginBottom: 24 }}>Нужен план подготовки? <Link href="/guides/secret-santa-for-colleagues" style={{ textDecoration: 'underline' }}>Читайте пошаговый гид организатора.</Link></p>
        <h2 className="h2-section" style={{ marginBottom: 24 }}>Тарифы за одну игру — 30 дней доступа</h2>
        <div className="grid-3" style={{ marginBottom: 56 }}>
          {plans.map((plan, i) => (
            <div
              key={plan.id}
              className="card card-interactive"
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 20,
                borderColor: i === 1 ? 'var(--color-border-gold)' : 'var(--color-border)',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 className="h3-card">{plan.name}</h3>
                  <span className="badge badge-pine">
                    <Users size={13} />
                    {plan.maxParticipants ? `до ${plan.maxParticipants} чел.` : 'Без лимита'}
                  </span>
                </div>
                <div
                  className="font-serif"
                  style={{ fontSize: '2.2rem', fontWeight: 700, color: 'var(--color-pine)', marginTop: 14 }}
                >
                  {formatRubles(plan.priceKopecks)}
                </div>
                <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginTop: 8 }}>
                  {plan.description}
                </p>
                <ul style={{ listStyle: 'none', padding: 0, margin: '18px 0 0', display: 'grid', gap: 8, fontSize: 14 }}>
                  <li style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <CheckCircle2 size={16} color="#174D3D" /> Без подписки и автопродления
                  </li>
                  <li style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <CheckCircle2 size={16} color="#174D3D" /> Ссылка-приглашение + QR-код
                  </li>
                  <li style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <CheckCircle2 size={16} color="#174D3D" /> Счёт ТС-… и акт ТСА-… для бухгалтерии
                  </li>
                </ul>
              </div>
              <Link
                href={`/corporate/new?plan=${plan.code}`}
                className={i === 1 ? 'btn btn-primary' : 'btn btn-secondary'}
              >
                Оформить тариф
                <ArrowRight size={16} />
              </Link>
            </div>
          ))}
        </div>

        <div className="grid-3">
          <div className="card-frost">
            <ShieldCheck size={22} color="#174D3D" style={{ marginBottom: 10 }} />
            <h3 className="h3-card" style={{ fontSize: '1.1rem', marginBottom: 6 }}>Полная изоляция</h3>
            <p style={{ fontSize: 14, color: 'var(--color-ink-muted)' }}>
              Корпоративные желания не попадают в общий обмен и публичную статистику. Возможен
              фильтр по корпоративному домену email.
            </p>
          </div>
          <div className="card-frost">
            <FileText size={22} color="#174D3D" style={{ marginBottom: 10 }} />
            <h3 className="h3-card" style={{ fontSize: '1.1rem', marginBottom: 6 }}>Документы для юрлиц</h3>
            <p style={{ fontSize: 14, color: 'var(--color-ink-muted)' }}>
              Мгновенное выставление счёта (ТС-00000001) до оплаты и формирование акта (ТСА-0000001)
              после подтверждения платежа и активации игры.
            </p>
          </div>
          <div className="card-frost">
            <Users size={22} color="#174D3D" style={{ marginBottom: 10 }} />
            <h3 className="h3-card" style={{ fontSize: '1.1rem', marginBottom: 6 }}>Прозрачный контроль</h3>
            <p style={{ fontSize: 14, color: 'var(--color-ink-muted)' }}>
              Организатор видит этапы участников и может выгрузить статусы в CSV — без доступа к
              секретам выдачи и личным адресам.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
