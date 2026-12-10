import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorMessage } from '../api';
import { useToast } from '../components/Toast';
import { EmptyState, ErrorBox, Spinner } from '../components/ui';
import {
  activityIcon,
  formatDateTime,
  formatNumber,
  rarityLabel,
  timeAgo,
} from '../format';
import type { ItemRow, PlayerDetail } from '../types';

interface FormState {
  level: string;
  xp: string;
  gold: string;
  locationId: string;
  banned: boolean;
  banReason: string;
}

const EMPTY_FORM: FormState = {
  level: '1',
  xp: '0',
  gold: '0',
  locationId: '',
  banned: false,
  banReason: '',
};

export function PlayerPage() {
  const { id } = useParams();
  const playerId = Number(id);
  const { notify } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<PlayerDetail | null>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<ItemRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const [itemId, setItemId] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [flagKey, setFlagKey] = useState('');
  const [flagValue, setFlagValue] = useState('');
  const [location, setLocation] = useState('');

  const load = useCallback(async () => {
    try {
      const result = await api<{ player: PlayerDetail }>(`/players/${playerId}`);
      setData(result.player);
      setForm({
        level: String(result.player.character?.level ?? 1),
        xp: String(result.player.character?.xp ?? 0),
        gold: String(result.player.character?.gold ?? 0),
        locationId: result.player.character?.locationId ?? '',
        banned: result.player.player.banned,
        banReason: result.player.player.banReason ?? '',
      });
      setNotes(result.player.player.notes ?? '');
      setLocation(result.player.character?.locationId ?? '');
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [playerId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void api<{ items: ItemRow[] }>('/items')
      .then((result) => setItems(result.items))
      .catch(() => setItems([]));
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!data) return;

    const level = Number(form.level);
    const xp = Number(form.xp);
    const gold = Number(form.gold);

    if (!Number.isFinite(level) || !Number.isFinite(xp) || !Number.isFinite(gold)) {
      notify('Уровень, XP и золото должны быть числами', 'error');
      return;
    }

    setSaving(true);
    try {
      const result = await api<{ player: PlayerDetail }>(`/players/${playerId}`, {
        method: 'PATCH',
        body: {
          level,
          xp,
          gold,
          locationId: form.locationId,
          banned: form.banned,
          banReason: form.banReason || null,
        },
      });
      setData(result.player);
      notify('Профиль сохранён', 'success');
    } catch (caught) {
      notify(errorMessage(caught), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function runAction(
    action: string,
    body: Record<string, unknown> = {},
    success = 'Готово',
  ): Promise<void> {
    setBusy(action);
    try {
      const result = await api<{ player: PlayerDetail }>(
        `/players/${playerId}/action`,
        { method: 'POST', body: { action, ...body } },
      );
      setData(result.player);
      setNotes(result.player.player.notes ?? '');
      setLocation(result.player.character?.locationId ?? '');
      notify(success, 'success');
    } catch (caught) {
      notify(errorMessage(caught), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function removePlayer(): Promise<void> {
    if (
      !window.confirm(
        'Удалить игрока и весь его прогресс? Это действие нельзя отменить.',
      )
    ) {
      return;
    }
    setBusy('delete');
    try {
      await api(`/players/${playerId}`, { method: 'DELETE' });
      notify('Игрок удалён', 'info');
      navigate('/players');
    } catch (caught) {
      notify(errorMessage(caught), 'error');
      setBusy(null);
    }
  }

  if (!data) {
    return error ? (
      <ErrorBox message={error} onRetry={() => void load()} />
    ) : (
      <Spinner label="Открываю профиль…" />
    );
  }

  const { player, character, stats, flags, inventory, activity } = data;

  return (
    <div className="grid gap-6">
      <Link to="/players" className="back-link">
        ← Ко всем игрокам
      </Link>

      <section className="profile-hero">
        <div className="profile-avatar">
          {(character?.name ?? player.username ?? '?').slice(0, 1).toUpperCase()}
        </div>
        <div className="profile-main">
          <h2>{character?.name ?? 'Без персонажа'}</h2>
          <div className="profile-sub">
            {player.username ? `@${player.username}` : player.telegramId}
            <span className="dot-sep">·</span>
            Telegram ID {player.telegramId}
          </div>
          <div className="profile-badges">
            {character ? (
              <>
                <span className="badge badge-gold">{character.race}</span>
                <span className="badge badge-violet">{character.className}</span>
                <span className="badge badge-muted">{character.level} ур.</span>
              </>
            ) : (
              <span className="badge badge-muted">персонаж не создан</span>
            )}
            {player.banned ? (
              <span className="badge badge-red">забанен</span>
            ) : (
              <span className="badge badge-green">активен</span>
            )}
          </div>
        </div>
        <div className="profile-side">
          <div className="muted small">Последняя активность</div>
          <div>{timeAgo(player.lastSeenAt)}</div>
          <div className="muted small">Создан {formatDateTime(player.createdAt)}</div>
        </div>
      </section>

      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}

      <section className="panel grid gap-4">
        <div className="panel-head">
          <div>
            <h2>Быстрые действия</h2>
            <p className="muted small">
              Всё сразу попадает в аудит и в живую ленту игрока.
            </p>
          </div>
          {player.premium ? (
            <span className="badge badge-gold">Premium</span>
          ) : null}
        </div>

        <div className="quick-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy !== null}
            onClick={() => void runAction('give_gold', { amount: 100 }, 'Выдано 100 золота')}
          >
            +100 золота
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy !== null}
            onClick={() => void runAction('give_gold', { amount: 1000 }, 'Выдано 1000 золота')}
          >
            +1000 золота
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy !== null}
            onClick={() => void runAction('give_xp', { amount: 500 }, 'Выдано 500 XP')}
          >
            +500 XP
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy !== null}
            onClick={() => void runAction('give_xp', { amount: 5000 }, 'Выдано 5000 XP')}
          >
            +5000 XP
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy !== null}
            onClick={() => void runAction('heal', {}, 'HP восстановлено')}
          >
            Вылечить
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy !== null}
            onClick={() =>
              void runAction(
                'premium',
                { enabled: !player.premium },
                player.premium ? 'Premium снят' : 'Premium выдан',
              )
            }
          >
            {player.premium ? 'Снять Premium' : 'Выдать Premium'}
          </button>
          {player.banned ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy !== null}
              onClick={() => void runAction('unban', {}, 'Игрок разбанен')}
            >
              Разбанить
            </button>
          ) : null}
        </div>

        <div className="two-col">
          <div className="grid gap-3">
            <label className="field">
              <span>Личное сообщение в Telegram</span>
              <div className="inline-field">
                <input
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="Мастер мира: …"
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!message.trim() || busy !== null}
                  onClick={() =>
                    void runAction(
                      'message',
                      { text: message.trim() },
                      'Сообщение отправлено',
                    ).then(() => setMessage(''))
                  }
                >
                  Отправить
                </button>
              </div>
            </label>

            <label className="field">
              <span>Заметка мастера</span>
              <textarea
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Видно только администраторам"
              />
            </label>
            <div className="form-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy !== null}
                onClick={() =>
                  void runAction('notes', { notes }, 'Заметка сохранена')
                }
              >
                Сохранить заметку
              </button>
            </div>
          </div>

          <div className="grid gap-3">
            <label className="field">
              <span>Выдать предмет</span>
              <div className="inline-field">
                <select
                  value={itemId}
                  onChange={(event) => setItemId(event.target.value)}
                >
                  <option value="">Выбери предмет…</option>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.id})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={999}
                  className="qty-input"
                  value={itemQty}
                  onChange={(event) => setItemQty(event.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={!itemId || busy !== null}
                  onClick={() =>
                    void runAction(
                      'give_item',
                      { itemId, qty: Number(itemQty) },
                      'Предмет выдан',
                    )
                  }
                >
                  Выдать
                </button>
              </div>
            </label>

            <div className="field-grid">
              <label className="field">
                <span>Флаг</span>
                <input
                  value={flagKey}
                  onChange={(event) => setFlagKey(event.target.value)}
                  placeholder="chapter"
                />
              </label>
              <label className="field">
                <span>Значение</span>
                <input
                  value={flagValue}
                  onChange={(event) => setFlagValue(event.target.value)}
                  placeholder="1"
                />
              </label>
            </div>
            <div className="form-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!flagKey.trim() || busy !== null}
                onClick={() =>
                  void runAction(
                    'set_flag',
                    { key: flagKey.trim(), value: flagValue },
                    'Флаг записан',
                  )
                }
              >
                Записать флаг
              </button>
            </div>

            <label className="field">
              <span>Телепорт в локацию</span>
              <div className="inline-field">
                <input
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  placeholder="chapter1/eldoria_square"
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={!location.trim() || busy !== null}
                  onClick={() =>
                    void runAction(
                      'teleport',
                      { locationId: location.trim() },
                      'Игрок перемещён',
                    )
                  }
                >
                  Переместить
                </button>
              </div>
            </label>
          </div>
        </div>

        <div className="danger-row">
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-warn"
            disabled={busy !== null}
            onClick={() =>
              void runAction(
                'reset_progress',
                {},
                'Прогресс сброшен к прологу',
              )
            }
          >
            Сбросить прогресс
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-warn"
            disabled={busy !== null}
            onClick={() => void removePlayer()}
          >
            {busy === 'delete' ? 'Удаляю…' : 'Удалить игрока'}
          </button>
        </div>
      </section>

      <div className="two-col two-col-wide">
        <form className="panel grid gap-4" onSubmit={save}>
          <div className="panel-head">
            <h2>Правки</h2>
            <span className="muted small">изменения попадут в аудит</span>
          </div>

          <div className="field-grid">
            <label className="field">
              <span>Уровень</span>
              <input
                type="number"
                min={1}
                max={99}
                value={form.level}
                onChange={(event) =>
                  setForm({ ...form, level: event.target.value })
                }
              />
            </label>

            <label className="field">
              <span>XP</span>
              <input
                type="number"
                min={0}
                value={form.xp}
                onChange={(event) => setForm({ ...form, xp: event.target.value })}
              />
            </label>

            <label className="field">
              <span>Золото</span>
              <input
                type="number"
                min={0}
                value={form.gold}
                onChange={(event) =>
                  setForm({ ...form, gold: event.target.value })
                }
              />
            </label>

            <label className="field">
              <span>Локация</span>
              <input
                value={form.locationId}
                onChange={(event) =>
                  setForm({ ...form, locationId: event.target.value })
                }
                placeholder="prologue/village"
              />
            </label>
          </div>

          <div className="ban-box">
            <label className="switch-row">
              <input
                type="checkbox"
                checked={form.banned}
                onChange={(event) =>
                  setForm({ ...form, banned: event.target.checked })
                }
              />
              <span className="switch" />
              <span>Забанить игрока</span>
            </label>

            {form.banned ? (
              <label className="field">
                <span>Причина бана</span>
                <input
                  value={form.banReason}
                  onChange={(event) =>
                    setForm({ ...form, banReason: event.target.value })
                  }
                  placeholder="Например: читы или оскорбления"
                />
              </label>
            ) : null}
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void load()}
              disabled={saving}
            >
              Сбросить
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Сохраняю…' : 'Сохранить изменения'}
            </button>
          </div>
        </form>

        <div className="grid gap-4">
          <div className="panel">
            <div className="panel-head">
              <h2>Характеристики</h2>
              {character ? (
                <span className="muted small">
                  HP {character.hp}/{character.maxHp}
                </span>
              ) : null}
            </div>

            {stats ? (
              <div className="stats-grid">
                <div><span>STR</span><strong>{stats.strength}</strong></div>
                <div><span>AGI</span><strong>{stats.agility}</strong></div>
                <div><span>INT</span><strong>{stats.intellect}</strong></div>
                <div><span>VIT</span><strong>{stats.vitality}</strong></div>
                <div><span>LUK</span><strong>{stats.luck}</strong></div>
              </div>
            ) : (
              <p className="muted">Характеристик пока нет.</p>
            )}
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2>Флаги</h2>
              <span className="muted small">{flags.length}</span>
            </div>
            {flags.length === 0 ? (
              <p className="muted">Флагов нет — персонаж ещё ничего не решил.</p>
            ) : (
              <div className="chips">
                {flags.map((flag) => (
                  <span className="chip" key={flag.key} title={flag.updatedAt}>
                    {flag.key}
                    <b>{flag.value}</b>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="two-col two-col-wide">
        <div className="panel">
          <div className="panel-head">
            <h2>Инвентарь</h2>
            <span className="muted small">{inventory.length} предметов</span>
          </div>

          {inventory.length === 0 ? (
            <EmptyState icon="🎒" title="Инвентарь пуст" />
          ) : (
            <ul className="inventory-list">
              {inventory.map((item) => (
                <li key={item.id}>
                  <div className={`item-gem rarity-${item.rarity}`} />
                  <div className="inventory-main">
                    <div>
                      {item.name}
                      {item.equipped ? (
                        <span className="badge badge-green tiny">надето</span>
                      ) : null}
                    </div>
                    <div className="muted small">
                      {rarityLabel(item.rarity)}
                      {item.description ? ` · ${item.description}` : ''}
                    </div>
                  </div>
                  <div className="mono">×{item.qty}</div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Действия игрока</h2>
          </div>

          {activity.length === 0 ? (
            <EmptyState icon="≋" title="Событий пока нет" />
          ) : (
            <ul className="activity-list">
              {activity.map((event) => (
                <li key={event.id} className="activity-item">
                  <span className="activity-icon">{activityIcon(event.type)}</span>
                  <div className="activity-body">
                    <div className="activity-message">{event.message}</div>
                    <div className="activity-meta">
                      <span>{timeAgo(event.createdAt)}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {character ? (
        <p className="muted small">
          Персонаж создан {formatDateTime(character.createdAt)} · золото{' '}
          {formatNumber(character.gold)} · локация {character.locationId}
        </p>
      ) : null}
    </div>
  );
}
