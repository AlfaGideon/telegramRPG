import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api';
import { useToast } from '../components/Toast';
import { ErrorBox, Spinner } from '../components/ui';
import { formatDateTime, formatNumber } from '../format';
import type {
  SocialGuildMember,
  SocialOverview,
} from '../types';

export function SocialPage() {
  const { notify } = useToast();
  const [data, setData] = useState<SocialOverview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [members, setMembers] = useState<Record<number, SocialGuildMember[]>>({});

  const load = useCallback(async () => {
    try {
      setData(await api<SocialOverview>('/social'));
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, action: () => Promise<void>): Promise<void> {
    setBusy(key);
    try {
      await action();
    } catch (caught) {
      notify(errorMessage(caught), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function removeMessage(id: number): Promise<void> {
    if (!window.confirm('Удалить сообщение из чата?')) return;
    await run(`chat-${id}`, async () => {
      await api(`/social/chat/${id}`, { method: 'DELETE' });
      await load();
      notify('Сообщение удалено', 'info');
    });
  }

  async function cancelListing(id: number): Promise<void> {
    if (!window.confirm(`Снять лот #${id} и вернуть предмет продавцу?`)) return;
    await run(`market-${id}`, async () => {
      await api(`/social/market/${id}`, { method: 'DELETE' });
      await load();
      notify('Лот снят, предмет возвращён', 'info');
    });
  }

  async function toggleMembers(id: number): Promise<void> {
    if (members[id]) {
      setMembers((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      return;
    }
    await run(`guild-${id}`, async () => {
      const result = await api<{ members: SocialGuildMember[] }>(
        `/social/guilds/${id}`,
      );
      setMembers((current) => ({ ...current, [id]: result.members }));
    });
  }

  if (!data) {
    return error ? (
      <ErrorBox message={error} onRetry={() => void load()} />
    ) : (
      <Spinner label="Слушаю улицы…" />
    );
  }

  const online = data.locations.reduce((sum, item) => sum + item.online, 0);

  return (
    <div className="grid gap-6">
      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Социум</h2>
            <p className="muted small">
              Локации, чат, гильдии, рынок и арена в реальном времени.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void load()}
            disabled={busy !== null}
          >
            Обновить
          </button>
        </div>
        <div className="world-metrics">
          <div>
            <span>Онлайн</span>
            <strong>{formatNumber(online)}</strong>
          </div>
          <div>
            <span>Гильдии</span>
            <strong>{formatNumber(data.guilds.length)}</strong>
          </div>
          <div>
            <span>Лоты</span>
            <strong>{formatNumber(data.marketStats.active)}</strong>
          </div>
          <div>
            <span>Оборот рынка</span>
            <strong>{formatNumber(data.marketStats.volume)}</strong>
          </div>
        </div>
      </section>

      <section className="two-col">
        <div className="panel">
          <div className="panel-head">
            <h2>Локации</h2>
            <span className="badge badge-muted">{data.locations.length}</span>
          </div>
          <ul className="compact-list">
            {data.locations.map((location) => (
              <li key={location.id}>
                <div>
                  <strong>{location.name}</strong>
                  <div className="muted small">
                    {location.region} · ур. {location.minLevel}+ ·{' '}
                    {location.pvp ? 'PvP' : 'безопасно'}
                  </div>
                  <div className="muted small">
                    Пути: {location.exits.length}
                  </div>
                </div>
                <span
                  className={`badge ${
                    location.online > 0 ? 'badge-green' : 'badge-muted'
                  }`}
                >
                  {location.online} онлайн
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Чат</h2>
            <span className="badge badge-violet">{data.chat.length}</span>
          </div>
          {data.chat.length === 0 ? (
            <p className="muted">Пока никто не писал.</p>
          ) : (
            <ul className="compact-list">
              {data.chat.slice().reverse().map((message) => (
                <li key={message.id}>
                  <div>
                    <div className="muted small">
                      {message.channel === 'global'
                        ? '🌍 мировой'
                        : `✧ ${message.locationName ?? 'локация'}`}{' '}
                      · {formatDateTime(message.createdAt)}
                    </div>
                    <div>
                      <strong>{message.playerName}:</strong> {message.text}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Удалить сообщение"
                    onClick={() => void removeMessage(message.id)}
                    disabled={busy !== null}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="two-col">
        <div className="panel">
          <div className="panel-head">
            <h2>Гильдии</h2>
            <span className="badge badge-gold">{data.guilds.length}</span>
          </div>
          {data.guilds.length === 0 ? (
            <p className="muted">Гильдий пока нет.</p>
          ) : (
            <ul className="compact-list">
              {data.guilds.map((guild) => (
                <li key={guild.id} className="guild-row">
                  <div>
                    <strong>
                      [{guild.tag}] {guild.name}
                    </strong>
                    <div className="muted small">
                      Лидер: {guild.leaderName} · {guild.members}/50 · казна{' '}
                      {formatNumber(guild.bankGold)}
                    </div>
                    {members[guild.id] ? (
                      <div className="muted small">
                        {members[guild.id]
                          .map(
                            (member) =>
                              `${member.name} (${member.level}, ${member.role})`,
                          )
                          .join(' · ')}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void toggleMembers(guild.id)}
                    disabled={busy !== null}
                  >
                    {members[guild.id] ? 'Скрыть' : 'Состав'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Рынок</h2>
            <span className="badge badge-gold">
              {data.marketStats.active} активных
            </span>
          </div>
          {data.market.length === 0 ? (
            <p className="muted">Рынок пуст.</p>
          ) : (
            <ul className="compact-list">
              {data.market.map((listing) => (
                <li key={listing.id}>
                  <div>
                    <strong>
                      #{listing.id} {listing.itemName} ×{listing.qty}
                    </strong>
                    <div className="muted small">
                      {formatNumber(listing.total)} з. ({listing.price} за шт.)
                      · продавец {listing.sellerName}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Снять лот"
                    onClick={() => void cancelListing(listing.id)}
                    disabled={busy !== null}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="two-col">
        <div className="panel">
          <div className="panel-head">
            <h2>Арена</h2>
            <span className="badge badge-muted">
              {data.pvp.length} в рейтинге
            </span>
          </div>
          {data.pvp.length === 0 ? (
            <p className="muted">Ещё никто не дрался.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Герой</th>
                  <th>Рейтинг</th>
                  <th>П / П</th>
                </tr>
              </thead>
              <tbody>
                {data.pvp.map((row, index) => (
                  <tr key={row.playerId}>
                    <td>{index + 1}</td>
                    <td>
                      {row.guildTag ? `[${row.guildTag}] ` : ''}
                      {row.name}
                      <span className="muted small"> · {row.level} ур.</span>
                    </td>
                    <td className="mono">{row.rating}</td>
                    <td className="muted small">
                      {row.wins} / {row.losses}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Последние бои</h2>
            <span className="badge badge-red">{data.battles.length}</span>
          </div>
          {data.battles.length === 0 ? (
            <p className="muted">Пока тихо.</p>
          ) : (
            <ul className="compact-list">
              {data.battles.map((battle) => (
                <li key={battle.id}>
                  <div>
                    <strong>{battle.winnerName}</strong> победил(а){' '}
                    {battle.attackerName === battle.winnerName
                      ? battle.defenderName
                      : battle.attackerName}
                  </div>
                  <span className="muted small">
                    {battle.rounds} раундов · {formatDateTime(battle.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
