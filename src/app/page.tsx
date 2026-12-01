import { pageMetadata, absoluteUrl } from '@/lib/seo';
import { StructuredData } from '@/components/StructuredData';
import { FAQ_ITEMS } from '@/lib/home-faq';
import { SEO_GUIDES } from '@/lib/seo-guides';
import React from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { formatRubles } from '@/lib/format';
import { CountdownTimer } from '@/components/CountdownTimer';
import { Reveal } from '@/components/Reveal';
import { CharityQuickSelector, FaqAccordion } from '@/components/HomeClient';
import { HeroGiftsArt, MiniGiftArt, CharityPetsArt } from '@/components/HolidayArt';

export const metadata = pageMetadata('/', 'Тайный Санта онлайн — обмен подарками', 'Играйте в Тайного Санту онлайн: выберите бюджет, загадайте подарок и получите взаимную пару. Для коллег — закрытые игры с приглашениями и настройками.');
export const dynamic = 'force-dynamic';

async function getHomeData() {
  const season = await prisma.season.findFirst({
    orderBy: { createdAt: 'desc' },
    include: {
      budgetTiers: {
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
      },
    },
  });

  const publicGame = season
    ? await prisma.game.findFirst({
        where: { seasonId: season.id, type: 'PUBLIC' },
      })
    : null;

  const isAfterClose = publicGame
    ? ['LOCKED', 'DRAWN', 'COMPLETED'].includes(publicGame.status)
    : false;

  const tiers = await Promise.all(
    (season?.budgetTiers ?? []).map(async (tier) => {
      const count = publicGame
        ? await prisma.wish.count({
            where: {
              gameId: publicGame.id,
              budgetTierId: tier.id,
              status: isAfterClose
                ? { in: ['LOCKED', 'MATCHED', 'WAITLISTED', 'COMPLETED'] }
                : 'ACTIVE',
              user: {
                status: 'ACTIVE',
                isTestAccount: false,
                emailVerifiedAt: { not: null },
                phoneVerifiedAt: { not: null },
              },
              pickupPoint: { is: { confirmed: true } },
            },
          })
        : 0;
      return { ...tier, activeWishes: count };
    }),
  );

  const [confirmedDonations, refundedDonations, confirmedAllocations, plans] = await Promise.all([
    prisma.donation.aggregate({
      where: { status: 'CONFIRMED' },
      _sum: { amountKopecks: true },
      _count: { id: true },
    }),
    prisma.donation.aggregate({
      where: { status: 'REFUNDED' },
      _sum: { amountKopecks: true },
    }),
    prisma.allocation.aggregate({
      where: { status: 'CONFIRMED' },
      _sum: { amountKopecks: true },
    }),
    prisma.plan.findMany({ where: { isActive: true }, orderBy: { priceKopecks: 'asc' } }),
  ]);

  const collected =
    (confirmedDonations._sum.amountKopecks ?? 0) - (refundedDonations._sum.amountKopecks ?? 0);
  const transferred = confirmedAllocations._sum.amountKopecks ?? 0;

  return {
    serverNowIso: new Date().toISOString(),
    season,
    publicGame,
    isAfterClose,
    tiers,
    totalActiveWishes: tiers.reduce((s, t) => s + t.activeWishes, 0),
    charity: {
      collected,
      transferred,
      donationsCount: confirmedDonations._count.id,
    },
    plans,
  };
}

const TIER_STYLES = [
  { subtitle: 'Маленькое чудо', cardClass: 'budget-card', color: '#B47C4C', ribbon: '#F3D8A1' },
  { subtitle: 'Тёплый подарок', cardClass: 'budget-card budget-card-sage', color: '#4B8068', ribbon: '#E5BF74' },
  { subtitle: 'Большое чудо', cardClass: 'budget-card budget-card-blush', color: '#AD4155', ribbon: '#EFD8A9' },
];

const STEPS = [
  {
    num: '01.',
    title: 'Загадай подарок',
    desc: 'Зарегистрируйся, выбери бюджет и расскажи о своём желании. Укажи удобный пункт выдачи.',
  },
  {
    num: '02.',
    title: 'Найди своего Санту',
    desc: '19 декабря система случайно сформирует взаимные пары с одинаковым бюджетом.',
  },
  {
    num: '03.',
    title: 'Подари чудо',
    desc: 'Прими обязательство за 24 часа, выбери подарок и оформи отправку в течение трёх дней.',
  },
  {
    num: '04.',
    title: 'Получи подарок',
    desc: 'После проверки готовности обоих подарков откроются разрешённые данные для получения.',
  },
];

export default async function HomePage() {
  const data = await getHomeData();
  const drawIso =
    data.season?.drawScheduledAt.toISOString() ?? '2026-12-18T21:00:00.000Z';

  return (
    <div className="container">
      <StructuredData data={{ '@context': 'https://schema.org', '@type': 'FAQPage', '@id': `${absoluteUrl()}#faq`, mainEntity: FAQ_ITEMS.map(item => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })) }} />
      {/* 1. ROUNDED FLOATING EMERALD-PINE HERO CARD */}
      <section className="hero-card">
        <div className="hero-card-copy">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 11,
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.16em',
              color: '#E5C785',
            }}
          >
            <span>✦</span> Большой новогодний обмен · 2026
          </div>

          <h1>
            Тайный Санта{' '}<br />
            онлайн — <em>подари чудо.</em>
          </h1>

          <p
            style={{
              color: '#E0E9DF',
              maxWidth: 460,
              fontSize: 17,
              lineHeight: 1.7,
            }}
          >
            Выбери бюджет и загадай новогодний подарок. Участвуй в общем обмене или закрытой игре для коллег — почувствуй магию
            настоящего Нового года.
          </p>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '28px 0 26px' }}>
            <Link href="/register" className="btn btn-cream" id="hero-cta-wish">
              Загадать подарок <span>↗</span>
            </Link>
            <Link href="/corporate" className="btn btn-gold-outline" id="hero-cta-corporate">
              Для компании
            </Link>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              color: '#C3D5CA',
              fontSize: 13,
            }}
          >
            <ShieldCheck size={18} color="#E5C785" />
            <span>Бесплатное участие · Обмен в равном бюджете</span>
          </div>
        </div>

        <div className="hero-card-art">
          <HeroGiftsArt />
        </div>
      </section>

      {/* 2. HORIZONTAL COUNTDOWN BAR */}
      <CountdownTimer
        targetIso={drawIso}
        serverNowIso={data.serverNowIso}
        label={
          data.isAfterClose
            ? 'Желания собраны — идёт обмен'
            : 'До новогодней жеребьёвки'
        }
      />

      {/* 3. PASTEL-TINTED BUDGET TIER CARDS */}
      <section className="section" id="tiers" style={{ paddingBottom: 0 }}>
        <Reveal>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              flexWrap: 'wrap',
              gap: 24,
              marginBottom: 28,
            }}
          >
            <div>
              <div className="eyebrow">✦ Выбери свой бюджет</div>
              <h2 className="h2-section" style={{ fontSize: 'clamp(34px, 4.2vw, 56px)', lineHeight: 1.04 }}>
                {data.isAfterClose ? 'Желания собраны' : 'Чудо доступно каждому'}
              </h2>
            </div>
            <p style={{ maxWidth: 380, color: 'var(--color-ink-muted)', fontSize: 15 }}>
              Три категории подарков. Жеребьёвка объединяет участников только внутри выбранного
              диапазона.
            </p>
          </div>
        </Reveal>

        <div className="grid-3" style={{ gap: 16 }}>
          {data.tiers.map((tier, idx) => {
            const st = TIER_STYLES[idx] ?? TIER_STYLES[0];
            return (
              <Reveal key={tier.id} delayMs={idx * 80}>
                <article className={st.cardClass}>
                  <MiniGiftArt color={st.color} ribbon={st.ribbon} />
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      letterSpacing: '0.12em',
                      textTransform: 'uppercase',
                      color: 'var(--color-ink-subtle)',
                    }}
                  >
                    {st.subtitle}
                  </div>
                  <h3 style={{ fontSize: 28, margin: '6px 0 6px', lineHeight: 1.12 }}>
                    {tier.title}
                  </h3>
                  <p style={{ maxWidth: '72%', fontSize: 13, color: 'var(--color-ink-muted)', minHeight: 42 }}>
                    {tier.description}
                  </p>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginTop: 'auto',
                      paddingTop: 22,
                    }}
                  >
                    <div>
                      <b style={{ fontSize: 26, letterSpacing: '-0.04em', display: 'block', lineHeight: 1 }}>
                        {tier.activeWishes}
                      </b>
                      <small style={{ fontSize: 11, color: 'var(--color-ink-subtle)' }}>
                        активных желаний
                      </small>
                    </div>
                    <Link
                      href={`/register?tier=${tier.slug}`}
                      className="arrow-circle-btn"
                      aria-label={`Участвовать: ${tier.title}`}
                    >
                      ↗
                    </Link>
                  </div>
                </article>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* 4. HOW IT WORKS (4 EDITORIAL COLUMNS) + FAIR EXCHANGE BAR */}
      <section className="section" id="how-it-works" style={{ paddingBottom: 0 }}>
        <Reveal>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              flexWrap: 'wrap',
              gap: 24,
              marginBottom: 30,
            }}
          >
            <div>
              <div className="eyebrow">✦ Немного волшебства</div>
              <h2 className="h2-section" style={{ fontSize: 'clamp(34px, 4.2vw, 56px)', lineHeight: 1.04 }}>
                Как это работает
              </h2>
            </div>
            <p style={{ maxWidth: 380, color: 'var(--color-ink-muted)', fontSize: 15 }}>
              Не нужно искать партнёра самостоятельно. Мы проведём жеребьёвку, а вы подарите друг
              другу радость.
            </p>
          </div>
        </Reveal>

        <div className="grid-4" style={{ gap: 18 }}>
          {STEPS.map((step, i) => (
            <Reveal key={step.num} delayMs={i * 70}>
              <article style={{ borderTop: '1px solid #C8CFC4', padding: '22px 4px 0' }}>
                <div style={{ fontWeight: 700, color: 'var(--color-cranberry)', fontSize: 28 }}>
                  {step.num}
                </div>
                <h3 style={{ fontSize: 20, margin: '10px 0 8px' }}>{step.title}</h3>
                <p style={{ color: 'var(--color-ink-muted)', fontSize: 14, lineHeight: 1.6 }}>
                  {step.desc}
                </p>
              </article>
            </Reveal>
          ))}
        </div>

        <Reveal delayMs={100}>
          <div
            style={{
              marginTop: 32,
              borderRadius: 18,
              background: 'var(--color-frost)',
              display: 'flex',
              gap: 18,
              alignItems: 'center',
              padding: '22px 26px',
            }}
          >
            <div
              style={{
                flex: 'none',
                background: '#D3E2D3',
                width: 48,
                height: 48,
                display: 'grid',
                placeItems: 'center',
                borderRadius: '50%',
              }}
            >
              <ShieldCheck size={24} color="#174D3D" />
            </div>
            <div>
              <strong style={{ fontSize: 16 }}>Честный обмен — наше главное правило</strong>
              <p style={{ fontSize: 13, color: '#52685B', marginTop: 4 }}>
                Данные для получения открываются одновременно после подтверждения обоих подарков
                (READY_VERIFIED → RELEASED). Сайт не управляет физической выдачей маркетплейсов.
              </p>
            </div>
          </div>
        </Reveal>
      </section>

      {/* 5. WARM BLUSH CHARITY BANNER WITH PUPPY & CAT ART */}
      <section className="section" id="charity" style={{ paddingBottom: 0 }}>
        <Reveal>
          <div className="charity-banner">
            <div className="charity-petart">
              <CharityPetsArt />
            </div>
            <div style={{ padding: '42px 44px' }}>
              <div className="eyebrow">✦ Добро без границ</div>
              <h2
                className="h2-section"
                style={{ fontSize: 'clamp(34px, 3.8vw, 50px)', lineHeight: 1.06, margin: '8px 0 16px' }}
              >
                Подари тепло
                <br />
                хвостикам.
              </h2>
              <p style={{ color: '#635F55', maxWidth: 520, marginBottom: 22 }}>
                У животных в приютах тоже может быть новогоднее чудо. Выбери сумму помощи — вместе
                мы сможем подарить им корм, тепло и заботу.
              </p>

              <CharityQuickSelector
                collectedLabel={formatRubles(data.charity.collected)}
                transferredLabel={formatRubles(data.charity.transferred)}
                donationsCount={data.charity.donationsCount}
              />
            </div>
          </div>
        </Reveal>
      </section>

      {/* 6. CORPORATE TARIFFS (PINE FEATURED MIDDLE CARD) */}
      <section className="section" id="corporate" style={{ paddingBottom: 0 }}>
        <Reveal>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              flexWrap: 'wrap',
              gap: 24,
              marginBottom: 28,
            }}
          >
            <div>
              <div className="eyebrow">✦ Праздник для вашей команды</div>
              <h2 className="h2-section" style={{ fontSize: 'clamp(34px, 4.2vw, 56px)', lineHeight: 1.04 }}>
                Корпоративный Санта
              </h2>
            </div>
            <p style={{ maxWidth: 380, color: 'var(--color-ink-muted)', fontSize: 15 }}>
              Создайте закрытую игру для сотрудников за несколько минут. Сервис организует жеребьёвку
              и поможет следить за прогрессом.
            </p>
          </div>
        </Reveal>

        <div className="grid-3" style={{ gap: 16 }}>
          {data.plans.map((plan, idx) => {
            const featured = idx === 1;
            return (
              <Reveal key={plan.id} delayMs={idx * 80}>
                <article className={`price-card ${featured ? 'price-card-featured' : ''}`} style={{ height: '100%' }}>
                  {featured && (
                    <span
                      style={{
                        position: 'absolute',
                        right: 22,
                        top: 24,
                        color: '#ECD398',
                        fontSize: 10,
                        fontWeight: 800,
                        letterSpacing: '0.11em',
                        textTransform: 'uppercase',
                      }}
                    >
                      Для растущих команд
                    </span>
                  )}
                  <h3 style={{ fontSize: 25 }}>{plan.name}</h3>
                  <div
                    style={{
                      fontSize: 44,
                      fontWeight: 800,
                      letterSpacing: '-0.05em',
                      marginTop: 16,
                      lineHeight: 1.08,
                    }}
                  >
                    {formatRubles(plan.priceKopecks)}
                  </div>
                  <span style={{ fontSize: 13, color: featured ? '#D5E4D7' : 'var(--color-ink-subtle)' }}>
                    За одну игру
                  </span>

                  <ul
                    style={{
                      listStyle: 'none',
                      padding: '16px 0',
                      margin: '14px 0 18px',
                      borderTop: '1px solid rgba(196, 203, 189, 0.35)',
                      color: featured ? '#D5E4D7' : '#4F6257',
                      fontSize: 14,
                      flex: 1,
                      display: 'grid',
                      gap: 7,
                    }}
                  >
                    <li>
                      <span style={{ color: '#C49B54', fontWeight: 700, marginRight: 8 }}>✓</span>
                      <strong>
                        {plan.maxParticipants ? `До ${plan.maxParticipants} участников` : 'Без ограничения участников'}
                      </strong>
                    </li>
                    <li>
                      <span style={{ color: '#C49B54', fontWeight: 700, marginRight: 8 }}>✓</span>
                      Закрытая игра и ссылка-приглашение
                    </li>
                    <li>
                      <span style={{ color: '#C49B54', fontWeight: 700, marginRight: 8 }}>✓</span>
                      Автоматическая жеребьёвка
                    </li>
                    <li>
                      <span style={{ color: '#C49B54', fontWeight: 700, marginRight: 8 }}>✓</span>
                      Кабинет организатора
                    </li>
                    <li>
                      <span style={{ color: '#C49B54', fontWeight: 700, marginRight: 8 }}>✓</span>
                      Счёт ТС-… и акт ТСА-… для компании
                    </li>
                  </ul>

                  <Link
                    href={`/corporate/new?plan=${plan.code}`}
                    className={featured ? 'btn btn-cream' : 'btn btn-secondary'}
                    style={{ width: '100%' }}
                  >
                    Создать игру ↗
                  </Link>
                </article>
              </Reveal>
            );
          })}
        </div>

        <p style={{ textAlign: 'center', marginTop: 18, color: 'var(--color-ink-subtle)', fontSize: 13 }}>
          Разовая оплата за игру · Т-Банк или счёт для организации · Акт после предоставления доступа
        </p>
      </section>

      <section className="seo-home-guides" aria-labelledby="guides-title"><span className="eyebrow">Перед началом игры</span><h2 className="h2-section" id="guides-title">Как организовать Тайного Санту и выбрать подарок</h2><p>Практические материалы для участников и организаторов: правила распределения, идеи по бюджету и форматы для команды.</p><div className="grid-3">{SEO_GUIDES.filter(g => g.path.startsWith('/guides/')).map(g => <Link href={g.path} className="card card-interactive" key={g.path}><h3 className="h3-card">{g.title}</h3><p>{g.description}</p><span className="seo-read-more">Читать гид ↗</span></Link>)}</div></section>

      {/* 7. 2-COLUMN EDITORIAL FAQ */}
      <section className="section" id="faq" style={{ paddingBottom: 0 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            gap: 48,
            alignItems: 'start',
          }}
        >
          <Reveal>
            <div>
              <div className="eyebrow">✦ Всё по порядку</div>
              <h2 className="h2-section" style={{ fontSize: 'clamp(34px, 4.2vw, 54px)', lineHeight: 1.05 }}>
                Частые
                <br />
                вопросы
              </h2>
              <p style={{ color: 'var(--color-ink-muted)', fontSize: 14, marginTop: 14 }}>
                Магия — в подарках, а правила — прозрачные.
              </p>
            </div>
          </Reveal>

          <FaqAccordion />
        </div>
      </section>

      {/* 8. DEEP PINE FINAL CTA */}
      <Reveal>
        <section
          style={{
            background: '#10382E',
            color: '#FFF8E9',
            borderRadius: 24,
            marginTop: 72,
            padding: '36px 40px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 24,
          }}
        >
          <div>
            <h2 style={{ color: '#FFF8E9', fontSize: 'clamp(28px, 3.2vw, 40px)', lineHeight: 1.1 }}>
              Время делать добро.
            </h2>
            <p style={{ marginTop: 8, color: '#C4D6CA', fontSize: 15 }}>
              В этом году стань причиной чьей-то улыбки.
            </p>
          </div>
          <Link href="/register" className="btn btn-cream">
            Стать Тайным Сантой ↗
          </Link>
        </section>
      </Reveal>
    </div>
  );
}
