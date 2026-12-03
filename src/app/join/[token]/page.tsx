'use client';

import { friendlyRequestError, monitoredFetch, responseJson } from '@/lib/client-diagnostics';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Pause, Play, RotateCcw } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { InvitationGlobe } from '@/components/InvitationGlobe';
import styles from './invitation.module.css';

const fetch = monitoredFetch('/join/[token]');

interface InviteGame {
  id: string;
  title: string;
  welcomeText: string | null;
  seasonTitle: string;
  organizationName: string;
  currentParticipants: number;
  maxParticipants: number | null;
  registrationEndsAt: string;
  allowedEmailDomain: string | null;
  isMember: boolean;
  canJoin: boolean;
  unavailableReason: string | null;
}

function deadline(value: string) {
  const date = new Date(value);
  return {
    day: new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long' }).format(date),
    details: new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', year: 'numeric' }).format(date).replace(/\s*г\.$/, '') + ' · ' + new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' }).format(date) + ' МСК',
  };
}

export default function JoinCorporatePage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [game, setGame] = useState<InviteGame | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [paused, setPaused] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const returnToInvite = `/join/${encodeURIComponent(token)}`;

  useEffect(() => {
    const controller = new AbortController();
    setGame(null);
    setError(null);
    fetch(`/api/join/${encodeURIComponent(token)}`, { signal: controller.signal, cache: 'no-store' })
      .then(async res => {
        const data = await responseJson(res, '/join/[token]');
        if (!res.ok) throw new Error(friendlyRequestError(data, 'Не удалось открыть приглашение'));
        setGame(data.game);
      })
      .catch(e => {
        if (e.name !== 'AbortError') setError(e instanceof TypeError || e instanceof SyntaxError ? 'Не удалось проверить приглашение. Попробуйте ещё раз.' : e instanceof Error ? e.message : 'Не удалось проверить приглашение');
      });
    return () => controller.abort();
  }, [token, attempt]);

  async function handleJoin() {
    if (!game || joining) return;
    if (game.isMember) {
      router.push(`/account?gameId=${game.id}`);
      return;
    }
    if (!game.canJoin) return;
    setJoining(true);
    setError(null);
    try {
      const res = await fetch(`/api/games/${game.id}/join`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inviteToken: token }),
      });
      if (res.status === 401) {
        router.push(`/register?next=${encodeURIComponent(returnToInvite)}`);
        return;
      }
      const json = await responseJson(res, '/join/[token]');
      if (!res.ok) throw new Error(friendlyRequestError(json, 'Не удалось вступить в игру'));
      router.push(`/account?gameId=${game.id}`);
    } catch (e) {
      setError(e instanceof TypeError || e instanceof SyntaxError ? 'Не удалось подключиться. Попробуйте ещё раз.' : e instanceof Error ? e.message : 'Не удалось подключиться. Попробуйте ещё раз.');
    } finally {
      setJoining(false);
    }
  }

  const closes = game ? deadline(game.registrationEndsAt) : null;
  const companyInitial = game ? Array.from(game.organizationName.replace(/^(ООО|АО|ПАО|ИП)\s+/iu, '').replace(/^[\s«»"'“”]+/u, ''))[0]?.toLocaleUpperCase('ru-RU') || 'К' : 'К';
  return <div className={`${styles.page} ${paused ? styles.paused : ''}`}>
    <header className={styles['site-head']}>
      <Link href="/" aria-label="ДоброСанта — на главную"><Logo light size={38} showTagline /></Link>
      <span className={styles['private-badge']}>Закрытая игра · Только ваша команда</span>
    </header>
    <section className={styles['night-scene']} aria-labelledby="invitation-heading">
      <div className={styles['night-copy']}>
        <p className={styles.eyebrow}>{game ? `Личное приглашение от ${game.organizationName}` : 'Ваша новогодняя история'}</p>
        <h1 id="invitation-heading">{!game && error ? 'Не удалось открыть приглашение.' : <>Ваша команда.<span>Ваше маленькое<br />новогоднее чудо.</span></>}</h1>
        <p className={styles.intro}>{!game && error ? 'Проверьте ссылку или попробуйте открыть её ещё раз.' : game?.welcomeText || 'Кто-то из коллег станет вашим Тайным Сантой.\nА для кого-то чудо сотворите вы.'}</p>
        {!game && !error && <p className={styles.status} role="status">Проверяем приглашение…</p>}
        {game && <>
          <div className={styles['night-company']} data-initial={companyInitial}>{game.title}</div>
          <div className={styles['night-meta']}>
            <div><span className={styles['meta-label']}>Собираем команду</span>
              <strong>{game.maxParticipants !== null ? `${game.currentParticipants} из ${game.maxParticipants} коллег` : `Участников: ${game.currentParticipants}`}</strong>
              <small>{game.maxParticipants === null ? 'Без ограничения количества участников' : 'Каждому достанется немного тепла'}</small>
            </div>
            <div><span className={styles['meta-label']}>Приём желаний до</span><strong>{closes!.day}</strong><small>{closes!.details}</small></div>
          </div>
          {game.allowedEmailDomain && <p className={styles.status}>Для этой игры требуется корпоративный email @{game.allowedEmailDomain}. Подтверждение контактов не нужно.</p>}
          {game.unavailableReason && !game.isMember && <p className={styles.status} role="status">{game.unavailableReason}</p>}
        </>}
        {error && <div className={`${styles.status} ${styles.error}`} role="alert">
          <p>{error}</p>
          {!game && <button className={styles.retry} type="button" onClick={() => setAttempt(n => n + 1)}><RotateCcw size={12} aria-hidden="true" /> Попробовать ещё раз</button>}
        </div>}
        {game && <>
          <button type="button" className={styles.cta} disabled={joining || (!game.canJoin && !game.isMember)} onClick={handleJoin}
            aria-label={game.isMember ? 'Открыть мой обмен' : game.canJoin ? 'Вступить в корпоративную игру' : 'Вступление в игру недоступно'} aria-busy={joining}>
            {joining ? 'Присоединяемся…' : game.isMember ? 'Открыть мой обмен' : game.canJoin ? 'Я с вами. Хочу дарить чудо.' : 'Вступление недоступно'}
            <ArrowRight aria-hidden="true" />
          </button>
          <p className={styles.fine}>{game.isMember ? 'Вы уже в команде. Ваше желание ждёт в личном кабинете.' : game.canJoin ? 'Без подтверждения контактов · Только ваша команда' : <>Уже участвуете? <Link href={`/login?next=${encodeURIComponent(returnToInvite)}`}>Войдите в свой аккаунт</Link></>}</p>
        </>}
        {!game && error && <Link href="/" className={styles.retry} style={{ display: 'inline-block' }}>На главную</Link>}
      </div>
      <InvitationGlobe />
    </section>
    <button className={styles.motion} type="button" onClick={() => setPaused(p => !p)} aria-pressed={paused}>
      {paused ? <Play size={11} aria-hidden="true" /> : <Pause size={11} aria-hidden="true" />} {paused ? 'Включить анимацию' : 'Остановить анимацию'}
    </button>
    <footer className={styles['site-foot']}>
      <span>ДоброСанта{game ? ` · ${game.seasonTitle}` : ''}</span>
      <span><Link href="/rules">Правила игры</Link> · <Link href="/support">Нужна помощь?</Link></span>
    </footer>
  </div>;
}
