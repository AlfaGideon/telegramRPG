import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api';
import { ErrorBox, Spinner, StatCard, StatusPill } from '../components/ui';
import { activityIcon, formatNumber, timeAgo } from '../format';
import type { Dashboard } from '../types';

export function DashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api<Dashboard>('/dashboard'));
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 10_000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (!data) {
    return error ? (
      <ErrorBox message={error} onRetry={() => void load()} />
    ) : (
      <Spinner label="Считаю статистику…" />
    );
  }

  const { stats, bot, recent } = data;

  return (
    <div className="grid gap-6">
      <section className="stat-grid">
        <StatCard
          label="Игроки"
          value={formatNumber(stats.players)}
          hint={`${formatNumber(stats.activeToday)} активны сегодня`}
          accent="gold"
        />
        <StatCard
          label="Онлайн"
          value={formatNumber(stats.online)}
          hint="за последние 5 минут"
          accent="green"
        />
        <StatCard
          label="Новые сегодня"
          value={formatNumber(stats.newToday)}
          hint={`${formatNumber(stats.banned)} в бане`}
          accent="violet"
        />
        <StatCard
          label="Золото в мире"
          value={formatNumber(stats.gold)}
          hint="суммарно у всех персонажей"
          accent="red"
        />
      </section>

      <section className="two-col">
        <div className="panel">
          <div className="panel-head">
            <h2>Бот</h2>
            <Link className="btn btn-ghost btn-sm" to="/bot">
              Управление
            </Link>
          </div>

          <div className="bot-summary">
            <StatusPill state={bot.state} />
            <div className="bot-summary-main">
              <div className="bot-summary-name">
                {bot.username ? `@${bot.username}` : 'Токен не задан'}
              </div>
              <div className="muted">
                {bot.state === 'running' && bot.startedAt
                  ? `работает ${timeAgo(bot.startedAt)}`
                  : bot.hasToken
                    ? 'токен сохранён, бот остановлен'
                    : 'введите токен на странице «Бот»'}
              </div>
            </div>
          </div>

          {bot.error ? <div className="form-error">{bot.error}</div> : null}

          <div className="bot-summary-foot">
            <span className={`status-led ${bot.autostart ? 'on' : ''}`} />
            Автозапуск {bot.autostart ? 'включён' : 'выключен'}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Последние события</h2>
            <Link className="btn btn-ghost btn-sm" to="/feed">
              Вся лента
            </Link>
          </div>

          {recent.length === 0 ? (
            <p className="muted">Пока тихо. Как только игроки начнут играть, здесь появятся события.</p>
          ) : (
            <ul className="activity-list">
              {recent.map((event) => (
                <li key={event.id} className="activity-item">
                  <span className="activity-icon">{activityIcon(event.type)}</span>
                  <div className="activity-body">
                    <div className="activity-message">{event.message}</div>
                    <div className="activity-meta">
                      {event.playerName ? <span>{event.playerName}</span> : null}
                      <span>{timeAgo(event.createdAt)}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="quick-grid">
        <Link to="/players" className="quick-card">
          <span>☗</span>
          <strong>Найти игрока</strong>
          <small>Профиль, статы, флаги и правки</small>
        </Link>
        <Link to="/world" className="quick-card">
          <span>✧</span>
          <strong>События мира</strong>
          <small>Боссы и рассылка игрокам</small>
        </Link>
        <Link to="/audit" className="quick-card">
          <span>▤</span>
          <strong>История правок</strong>
          <small>Кто и что менял в мире</small>
        </Link>
      </section>
    </div>
  );
}
