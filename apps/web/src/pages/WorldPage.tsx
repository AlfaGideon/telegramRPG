import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api';
import { useToast } from '../components/Toast';
import { ErrorBox, Spinner } from '../components/ui';
import { formatDateTime, formatNumber } from '../format';
import type { WorldEvent, WorldSummary } from '../types';

const AUDIENCES = [
  { value: 'all', label: 'Все незабаненные' },
  { value: 'online', label: 'Онлайн сейчас' },
  { value: 'with_character', label: 'С персонажем' },
  { value: 'premium', label: 'Premium' },
];

export function WorldPage() {
  const { notify } = useToast();
  const [world, setWorld] = useState<WorldSummary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState('all');
  const [result, setResult] = useState<{
    sent: number;
    failed: number;
    total: number;
  } | null>(null);

  const [bossName, setBossName] = useState('Древний дракон Ксар’Тул');
  const [bossHp, setBossHp] = useState('100000');
  const [bossMaxHp, setBossMaxHp] = useState('100000');
  const [bossNote, setBossNote] = useState('');
  const [damage, setDamage] = useState('1000');

  const [eventTitle, setEventTitle] = useState('');
  const [eventMessage, setEventMessage] = useState('');

  const load = useCallback(async () => {
    try {
      setWorld(await api<WorldSummary>('/world'));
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

  async function spawnBoss(event: FormEvent): Promise<void> {
    event.preventDefault();
    await run('boss', async () => {
      await api('/world/boss', {
        method: 'POST',
        body: {
          name: bossName,
          hp: Number(bossHp),
          maxHp: Number(bossMaxHp),
          note: bossNote || undefined,
        },
      });
      await load();
      notify('Мировой босс пробуждён', 'success');
    });
  }

  async function hitBoss(): Promise<void> {
    await run('damage', async () => {
      await api('/world/boss/damage', {
        method: 'POST',
        body: { amount: Number(damage) },
      });
      await load();
      notify('Урон записан', 'success');
    });
  }

  async function endBoss(): Promise<void> {
    if (!window.confirm('Завершить бой и убрать босса из мира?')) return;
    await run('end', async () => {
      await api('/world/boss', { method: 'DELETE' });
      await load();
      notify('Босс завершён', 'info');
    });
  }

  async function send(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!message.trim()) return;
    setResult(null);
    await run('broadcast', async () => {
      const data = await api<{ sent: number; failed: number; total: number }>(
        '/world/broadcast',
        {
          method: 'POST',
          body: { message: message.trim(), audience },
        },
      );
      setResult(data);
      setMessage('');
      notify(`Рассылка завершена: ${data.sent} из ${data.total}`, 'success');
    });
  }

  async function createEvent(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!eventTitle.trim() || !eventMessage.trim()) return;
    await run('event', async () => {
      await api('/world/events', {
        method: 'POST',
        body: { title: eventTitle.trim(), message: eventMessage.trim() },
      });
      setEventTitle('');
      setEventMessage('');
      await load();
      notify('Событие мира создано', 'success');
    });
  }

  async function removeEvent(item: WorldEvent): Promise<void> {
    if (!window.confirm(`Удалить событие «${item.title}»?`)) return;
    await run(`event-${item.id}`, async () => {
      await api(`/world/events/${item.id}`, { method: 'DELETE' });
      await load();
      notify('Событие удалено', 'info');
    });
  }

  if (!world) {
    return error ? (
      <ErrorBox message={error} onRetry={() => void load()} />
    ) : (
      <Spinner label="Смотрю на мир…" />
    );
  }

  const boss = world.boss;

  return (
    <div className="grid gap-6">
      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}

      <section className="world-grid">
        <div className="panel boss-card">
          <div className="boss-orb">✧</div>
          <div className="panel-head">
            <div>
              <div className="eyebrow">Мировой босс</div>
              <h2>{boss?.name ?? 'Ещё не пробуждён'}</h2>
            </div>
            <span className={`badge ${boss ? 'badge-red' : 'badge-muted'}`}>
              {boss ? 'активен' : 'спит'}
            </span>
          </div>

          {boss ? (
            <>
              <div className="boss-hp">
                <div
                  className="boss-hp-fill"
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100),
                    )}%`,
                  }}
                />
              </div>
              <div className="muted small">
                {formatNumber(boss.hp)} / {formatNumber(boss.maxHp)} HP
              </div>
              {boss.note ? <p className="muted small">{boss.note}</p> : null}
              <p className="muted small">
                Пробуждён {formatDateTime(boss.spawnedAt)}
              </p>

              <div className="form-actions">
                <input
                  className="damage-input"
                  type="number"
                  min={1}
                  value={damage}
                  onChange={(event) => setDamage(event.target.value)}
                  placeholder="Урон"
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void hitBoss()}
                  disabled={busy !== null}
                >
                  {busy === 'damage' ? 'Записываю…' : 'Нанести урон'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm btn-warn"
                  onClick={() => void endBoss()}
                  disabled={busy !== null}
                >
                  Завершить бой
                </button>
              </div>
            </>
          ) : (
            <p className="muted">
              Босс спит. Задай имя и HP — игроки увидят его в мире.
            </p>
          )}

          <form className="grid gap-3 boss-form" onSubmit={spawnBoss}>
            <div className="field-grid">
              <label className="field">
                <span>Имя босса</span>
                <input
                  value={bossName}
                  onChange={(event) => setBossName(event.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span>Заметка</span>
                <input
                  value={bossNote}
                  onChange={(event) => setBossNote(event.target.value)}
                  placeholder="Например: появляется на площади"
                />
              </label>
              <label className="field">
                <span>Текущее HP</span>
                <input
                  type="number"
                  min={1}
                  value={bossHp}
                  onChange={(event) => setBossHp(event.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span>Максимум HP</span>
                <input
                  type="number"
                  min={1}
                  value={bossMaxHp}
                  onChange={(event) => setBossMaxHp(event.target.value)}
                  required
                />
              </label>
            </div>
            <div className="form-actions">
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={busy !== null}
              >
                {boss ? 'Пересоздать босса' : 'Пробудить босса'}
              </button>
            </div>
          </form>
        </div>

        <div className="grid gap-4">
          <div className="panel">
            <div className="panel-head">
              <h2>Онлайн</h2>
              <span className="badge badge-green">
                {formatNumber(world.online)} в мире
              </span>
            </div>
            <p className="muted small">
              Активность за последние 5 минут. Мир: {world.settings.worldName}.
            </p>
            <div className="world-metrics">
              <div>
                <span>Локаций</span>
                <strong>{world.locations.length}</strong>
              </div>
              <div>
                <span>Гильдии</span>
                <strong>{world.counts.guilds}</strong>
              </div>
              <div>
                <span>Рынок</span>
                <strong>{world.counts.marketActive} лотов</strong>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2>Локации</h2>
            </div>
            {world.locations.length === 0 ? (
              <p className="muted">Пока нет персонажей.</p>
            ) : (
              <ul className="compact-list">
                {world.locations.map((location) => (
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
        </div>
      </section>

      <section className="panel grid gap-4">
        <div className="panel-head">
          <div>
            <h2>Рассылка игрокам</h2>
            <p className="muted small">
              Отправится через запущенного бота. Можно выбрать аудиторию.
            </p>
          </div>
          <select
            className="select-compact"
            value={audience}
            onChange={(event) => setAudience(event.target.value)}
          >
            {AUDIENCES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <form className="grid gap-3" onSubmit={send}>
          <label className="field">
            <span>Текст сообщения</span>
            <textarea
              rows={4}
              maxLength={1000}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Событие мира: на границе замечен древний дракон…"
            />
          </label>

          <div className="form-actions form-actions-between">
            <span className="muted small">{message.length} / 1000</span>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={busy !== null || !message.trim()}
            >
              {busy === 'broadcast' ? 'Отправляю…' : 'Отправить рассылку'}
            </button>
          </div>
        </form>

        {result ? (
          <div className="result-box">
            Доставлено: {result.sent} · Ошибок: {result.failed} · Всего:{' '}
            {result.total}
          </div>
        ) : null}
      </section>

      <section className="two-col">
        <div className="panel grid gap-4">
          <div className="panel-head">
            <div>
              <h2>Событие мира</h2>
              <p className="muted small">Появится в ленте и у игроков.</p>
            </div>
          </div>
          <form className="grid gap-3" onSubmit={createEvent}>
            <label className="field">
              <span>Заголовок</span>
              <input
                value={eventTitle}
                onChange={(event) => setEventTitle(event.target.value)}
                placeholder="Нашествие на Эльдорию"
                required
              />
            </label>
            <label className="field">
              <span>Текст</span>
              <textarea
                rows={3}
                value={eventMessage}
                onChange={(event) => setEventMessage(event.target.value)}
                placeholder="Что увидели и почувствовали игроки"
                required
              />
            </label>
            <div className="form-actions">
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={busy !== null}
              >
                {busy === 'event' ? 'Создаю…' : 'Создать событие'}
              </button>
            </div>
          </form>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>События</h2>
            <span className="muted small">{world.events.length}</span>
          </div>
          {world.events.length === 0 ? (
            <p className="muted">Событий пока нет.</p>
          ) : (
            <ul className="event-list">
              {world.events.map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>{item.title}</strong>
                    <div className="muted small">{item.message}</div>
                    <div className="muted small">
                      {formatDateTime(item.createdAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Удалить"
                    onClick={() => void removeEvent(item)}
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
    </div>
  );
}
