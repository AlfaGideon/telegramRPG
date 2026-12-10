import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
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
import type { PlayerDetail } from '../types';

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

  const [data, setData] = useState<PlayerDetail | null>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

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
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [playerId]);

  useEffect(() => {
    void load();
  }, [load]);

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
