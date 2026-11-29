'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Building2, Users, AlertCircle, CheckCircle2 } from 'lucide-react';
import { formatMskDate } from '@/lib/format';

interface InviteGame {
  id: string;
  title: string;
  welcomeText: string | null;
  status: string;
  organizationName: string;
  currentParticipants: number;
  maxParticipants: number | null;
  registrationEndsAt: string;
  allowedEmailDomain: string | null;
}

export default function JoinCorporatePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params.token;

  const [game, setGame] = useState<InviteGame | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    fetch(`/api/join/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? 'Приглашение недействительно');
          return;
        }
        setGame(data.game);
      })
      .catch(() => setError('Не удалось проверить приглашение'));
  }, [token]);

  const handleJoin = async () => {
    if (!game) return;
    setJoining(true);
    setError(null);
    const res = await fetch(`/api/games/${game.id}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inviteToken: token }),
    });
    if (res.status === 401) {
      router.push(`/register?next=${encodeURIComponent(`/join/${token}`)}`);
      return;
    }
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? 'Не удалось вступить в игру');
      setJoining(false);
      return;
    }
    router.push(`/account?gameId=${game.id}`);
  };

  return (
    <div className="section">
      <div className="container" style={{ maxWidth: 560 }}>
        <div className="card" style={{ textAlign: 'center' }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 18,
              background: 'var(--color-frost)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 14,
            }}
          >
            <Building2 size={28} color="#174D3D" />
          </div>

          {error && (
            <div className="alert alert-error" style={{ textAlign: 'left', marginBottom: 16 }}>
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          {game ? (
            <>
              <span className="eyebrow">Приглашение от {game.organizationName}</span>
              <h1 className="h2-section" style={{ fontSize: '1.85rem', marginBottom: 12 }}>
                {game.title}
              </h1>
              {game.welcomeText && (
                <p style={{ fontSize: 15, color: 'var(--color-ink-muted)', marginBottom: 18 }}>
                  {game.welcomeText}
                </p>
              )}

              <div className="card-frost" style={{ textAlign: 'left', display: 'grid', gap: 8, marginBottom: 22, fontSize: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Users size={16} color="#174D3D" />
                  <span>
                    Участников: <strong>{game.currentParticipants}</strong>
                    {game.maxParticipants ? ` из ${game.maxParticipants}` : ' (без лимита)'}
                  </span>
                </div>
                <div>Приём желаний до: <strong>{formatMskDate(game.registrationEndsAt)}</strong></div>
                {game.allowedEmailDomain && (
                  <div>Требуется корпоративный email: <strong>@{game.allowedEmailDomain}</strong></div>
                )}
              </div>

              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={joining || game.status !== 'OPEN'}
                onClick={handleJoin}
              >
                <CheckCircle2 size={18} />
                {joining ? 'Присоединяемся...' : 'Вступить в корпоративную игру'}
              </button>

              <p style={{ fontSize: 13, color: 'var(--color-ink-subtle)', marginTop: 12 }}>
                Если у вас ещё нет аккаунта, вы сможете быстро зарегистрироваться и вернуться сюда.
              </p>
            </>
          ) : !error ? (
            <p>Проверяем приглашение...</p>
          ) : (
            <Link href="/" className="btn btn-secondary btn-sm">На главную</Link>
          )}
        </div>
      </div>
    </div>
  );
}
