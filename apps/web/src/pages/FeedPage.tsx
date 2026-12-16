import { useEffect, useMemo, useState } from 'react';
import { apiUrl } from '../api';
import { EmptyState } from '../components/ui';
import { activityIcon, timeAgo } from '../format';
import type { Activity } from '../types';

const FILTERS = [
  { value: 'all', label: 'Все' },
  { value: 'combat', label: 'Бои' },
  { value: 'quest', label: 'Квесты' },
  { value: 'trade', label: 'Торговля' },
  { value: 'admin', label: 'Админ' },
  { value: 'bot', label: 'Бот' },
];

export function FeedPage() {
  const [events, setEvents] = useState<Activity[]>([]);
  const [paused, setPaused] = useState(false);
  const [connected, setConnected] = useState(false);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    if (paused) {
      setConnected(false);
      return;
    }

    // При внешнем API (GitHub Pages) EventSource идёт на его origin
    // и браузер сам прикладывает cookie сессии (credentials: include).
    const source = new EventSource(apiUrl('/feed'), { withCredentials: true });

    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.onmessage = (message) => {
      try {
        const event = JSON.parse(message.data) as Activity;
        setEvents((current) => {
          if (current.some((item) => item.id === event.id)) return current;
          return [event, ...current].slice(0, 200);
        });
      } catch {
        // Игнорируем некорректный пакет.
      }
    };

    return () => {
      source.close();
      setConnected(false);
    };
  }, [paused]);

  const visible = useMemo(() => {
    if (filter === 'all') return events;
    return events.filter((event) => event.type.includes(filter));
  }, [events, filter]);

  return (
    <div className="grid gap-5">
      <div className="toolbar">
        <div className="feed-status">
          <span className={`live-dot ${connected ? 'on' : ''}`} />
          {paused
            ? 'Лента на паузе'
            : connected
              ? 'Подключено в реальном времени'
              : 'Переподключение…'}
        </div>

        <div className="toolbar-actions">
          <div className="segmented">
            {FILTERS.map((item) => (
              <button
                key={item.value}
                type="button"
                className={filter === item.value ? 'is-active' : ''}
                onClick={() => setFilter(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`btn btn-ghost btn-sm ${paused ? 'btn-warn' : ''}`}
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? '▶ Продолжить' : '⏸ Пауза'}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setEvents([])}
          >
            Очистить
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon="≋"
          title={paused ? 'Лента на паузе' : 'События ещё не пришли'}
          description={
            paused
              ? 'Новые события не принимаются, пока лента на паузе.'
              : 'Как только игрок сделает ход, событие появится здесь мгновенно.'
          }
        />
      ) : (
        <div className="panel panel-flush feed-panel">
          <ul className="feed-list">
            {visible.map((event) => (
              <li key={event.id} className="feed-item">
                <div className={`feed-icon feed-${event.type.split('_')[0]}`}>
                  {activityIcon(event.type)}
                </div>
                <div className="feed-body">
                  <div className="feed-message">{event.message}</div>
                  <div className="feed-meta">
                    {event.playerName ? (
                      <span className="feed-player">{event.playerName}</span>
                    ) : null}
                    {event.playerId ? <span>ID {event.playerId}</span> : null}
                    <span className="mono">{event.type}</span>
                    <span>{timeAgo(event.createdAt)}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="muted small">
        Показано {visible.length} из {events.length} событий. Хранятся последние
        200 в браузере.
      </p>
    </div>
  );
}
