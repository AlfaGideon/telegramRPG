import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../api';
import { EmptyState, ErrorBox, Spinner } from '../components/ui';
import { formatNumber, timeAgo } from '../format';
import type { PlayerListRow } from '../types';

function isOnline(iso: string): boolean {
  return Date.now() - new Date(iso).getTime() < 5 * 60 * 1000;
}

const STATUS_OPTIONS = [
  { value: 'all', label: 'Все игроки' },
  { value: 'online', label: 'Онлайн' },
  { value: 'active', label: 'Не в бане' },
  { value: 'banned', label: 'В бане' },
  { value: 'no_character', label: 'Без персонажа' },
];

const SORT_OPTIONS = [
  { value: 'last_seen', label: 'По активности' },
  { value: 'level', label: 'По уровню' },
  { value: 'gold', label: 'По золоту' },
  { value: 'created', label: 'По регистрации' },
];

export function PlayersPage() {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('last_seen');
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(0);
  const pageSize = 50;
  const [players, setPlayers] = useState<PlayerListRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(search);
      setPage(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        search: debounced,
        status,
        sort,
        order,
        limit: String(pageSize),
        offset: String(page * pageSize),
      });
      const data = await api<{ players: PlayerListRow[]; total: number }>(
        `/players?${params.toString()}`,
      );
      setPlayers(data.players);
      setTotal(data.total);
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [debounced, status, sort, order, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="grid gap-5">
      <div className="toolbar toolbar-wrap">
        <label className="search">
          <span>⌕</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Имя, username или Telegram ID"
          />
        </label>

        <div className="toolbar-actions">
          <select
            className="select-compact"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(0);
            }}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <select
            className="select-compact"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(0);
            }}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setOrder(order === 'desc' ? 'asc' : 'desc')}
            title="Направление сортировки"
          >
            {order === 'desc' ? '↓' : '↑'}
          </button>

          <div className="toolbar-info">
            {players ? `${formatNumber(total)} найдено` : '…'}
          </div>
        </div>
      </div>

      {error ? (
        <ErrorBox message={error} onRetry={() => void load()} />
      ) : players === null ? (
        <Spinner label="Загружаю игроков…" />
      ) : players.length === 0 ? (
        <EmptyState
          icon="☗"
          title="Пока никого нет"
          description="Игроки появятся, как только бот начнёт принимать /start. Открой страницу «Бот», вставь токен и запусти его."
        />
      ) : (
        <div className="panel panel-flush">
          <table className="table">
            <thead>
              <tr>
                <th>Игрок</th>
                <th>Персонаж</th>
                <th>Уровень</th>
                <th>Локация</th>
                <th>Золото</th>
                <th>Статус</th>
                <th>Был(а)</th>
              </tr>
            </thead>
            <tbody>
              {players.map((player) => (
                <tr
                  key={player.id}
                  className="table-row-click"
                  onClick={() => navigate(`/players/${player.id}`)}
                >
                  <td>
                    <div className="player-cell">
                      <div className="player-avatar">
                        {(player.characterName ?? player.username ?? '?')
                          .slice(0, 1)
                          .toUpperCase()}
                      </div>
                      <div>
                        <Link
                          to={`/players/${player.id}`}
                          className="player-link"
                          onClick={(event) => event.stopPropagation()}
                        >
                          {player.characterName ?? 'Без персонажа'}
                        </Link>
                        <div className="muted small">
                          {player.username
                            ? `@${player.username}`
                            : player.telegramId}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="small">
                      {player.race ?? '—'} · {player.className ?? '—'}
                    </div>
                  </td>
                  <td className="mono">{player.level ?? '—'}</td>
                  <td className="mono small">{player.locationId ?? '—'}</td>
                  <td className="mono">{formatNumber(player.gold ?? 0)}</td>
                  <td>
                    <div className="badge-row">
                      {player.banned ? (
                        <span className="badge badge-red">бан</span>
                      ) : isOnline(player.lastSeenAt) ? (
                        <span className="badge badge-green">онлайн</span>
                      ) : (
                        <span className="badge badge-muted">офлайн</span>
                      )}
                      {player.premium ? (
                        <span className="badge badge-gold">premium</span>
                      ) : null}
                    </div>
                  </td>
                  <td className="muted small">{timeAgo(player.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > pageSize ? (
        <div className="pagination">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={page === 0}
            onClick={() => setPage((value) => Math.max(0, value - 1))}
          >
            ← Назад
          </button>
          <span className="muted small">
            Страница {page + 1} из {pages}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={page + 1 >= pages}
            onClick={() => setPage((value) => value + 1)}
          >
            Вперёд →
          </button>
        </div>
      ) : null}
    </div>
  );
}
