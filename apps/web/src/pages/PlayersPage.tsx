import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../api';
import { EmptyState, ErrorBox, Spinner } from '../components/ui';
import { formatNumber, timeAgo } from '../format';
import type { PlayerListRow } from '../types';

function isOnline(iso: string): boolean {
  return Date.now() - new Date(iso).getTime() < 5 * 60 * 1000;
}

export function PlayersPage() {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [players, setPlayers] = useState<PlayerListRow[] | null>(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    try {
      const data = await api<{ players: PlayerListRow[] }>(
        `/players?search=${encodeURIComponent(debounced)}`,
      );
      setPlayers(data.players);
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [debounced]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="grid gap-5">
      <div className="toolbar">
        <label className="search">
          <span>⌕</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Имя персонажа, username или Telegram ID"
          />
        </label>
        <div className="toolbar-info">
          {players ? `${formatNumber(players.length)} найдено` : '…'}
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
          description="Игроки появятся, как только бот начнёт принимать первые /start. Для демонстрации можно выполнить pnpm seed:demo."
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
                    {player.banned ? (
                      <span className="badge badge-red">бан</span>
                    ) : isOnline(player.lastSeenAt) ? (
                      <span className="badge badge-green">онлайн</span>
                    ) : (
                      <span className="badge badge-muted">офлайн</span>
                    )}
                  </td>
                  <td className="muted small">{timeAgo(player.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
