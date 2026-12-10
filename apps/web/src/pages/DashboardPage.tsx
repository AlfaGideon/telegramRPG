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

  const { stats, bot, recent, chart, top, locations, world } = data;
  const chartMax = Math.max(1, ...chart.map((point) => point.count));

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
            <div>
              <h2>Пульс мира</h2>
              <p className="muted small">События за последние 24 часа</p>
            </div>
            <span className="badge badge-gold">
              {formatNumber(chart.reduce((sum, point) => sum + point.count, 0))}
            </span>
          </div>
          <div className="chart">
            {chart.map((point, index) => (
              <div
                className="chart-bar"
                key={point.hour}
                title={`${new Date(point.hour).toLocaleTimeString('ru-RU', {
                  hour: '2-digit',
                  minute: '2-digit',
                })} · ${point.count}`}
              >
                <div
                  className="chart-fill"
                  style={{ height: `${Math.max(4, (point.count / chartMax) * 100)}%` }}
                />
                {index % 4 === 0 ? (
                  <span className="chart-label">
                    {new Date(point.hour).getHours()}:00
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Топ игроков</h2>
            <Link className="btn btn-ghost btn-sm" to="/players?sort=level">
              Все
            </Link>
          </div>
          {top.length === 0 ? (
            <p className="muted">Пока нет персонажей. Бот создаст их на /start.</p>
          ) : (
            <ul className="top-list">
              {top.map((player, index) => (
                <li key={player.id}>
                  <span className="top-rank">{index + 1}</span>
                  <Link to={`/players/${player.id}`} className="top-main">
                    <strong>{player.name}</strong>
                    <span className="muted small">
                      {player.race} · {player.className}
                    </span>
                  </Link>
                  <span className="mono">{player.level} ур.</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="three-col">
        <div className="panel">
          <div className="panel-head">
            <h2>Мировой босс</h2>
            <Link className="btn btn-ghost btn-sm" to="/world">
              Управлять
            </Link>
          </div>
          {world ? (
            <>
              <h3 className="world-name">{world.name}</h3>
              <div className="boss-hp small-bar">
                <div
                  className="boss-hp-fill"
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(100, (world.hp / Math.max(1, world.maxHp)) * 100),
                    )}%`,
                  }}
                />
              </div>
              <div className="muted small">
                {formatNumber(world.hp)} / {formatNumber(world.maxHp)} HP
              </div>
            </>
          ) : (
            <p className="muted">Босс спит. Разбуди его на странице «Мир».</p>
          )}
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Локации</h2>
          </div>
          {locations.length === 0 ? (
            <p className="muted">Пока пусто.</p>
          ) : (
            <ul className="compact-list">
              {locations.map((location) => (
                <li key={location.locationId}>
                  <span className="mono small">{location.locationId}</span>
                  <span className="muted small">
                    {location.players} · {location.online} онлайн
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Подключение игроков</h2>
          </div>
          <p className="muted small">
            Игроки появляются сами: отправь друзьям ссылку на Telegram-бота и
            попроси нажать /start. Бот создаст персонажа и запустит пролог.
          </p>
          <Link className="btn btn-ghost btn-sm" to="/bot">
            Открыть бота
          </Link>
        </div>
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
