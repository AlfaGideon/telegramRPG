import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api';
import { useToast } from '../components/Toast';
import { ErrorBox, Spinner } from '../components/ui';
import type { GameSettings } from '../types';

export function SettingsPage() {
  const { notify } = useToast();
  const [settings, setSettings] = useState<GameSettings | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [removed, setRemoved] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ settings: GameSettings }>('/settings');
      setSettings(data.settings);
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!settings) return;
    setBusy('save');
    try {
      const data = await api<{ settings: GameSettings }>('/settings', {
        method: 'PUT',
        body: settings,
      });
      setSettings(data.settings);
      notify('Настройки сохранены', 'success');
    } catch (caught) {
      notify(errorMessage(caught), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function purgeDemo(): Promise<void> {
    if (!window.confirm('Удалить всех демо-игроков (telegram_id demo:*)?')) {
      return;
    }
    setBusy('purge');
    try {
      const data = await api<{ removed: number }>('/players/purge-demo', {
        method: 'POST',
      });
      setRemoved(data.removed);
      notify(`Удалено демо-игроков: ${data.removed}`, 'success');
    } catch (caught) {
      notify(errorMessage(caught), 'error');
    } finally {
      setBusy(null);
    }
  }

  if (!settings) {
    return error ? (
      <ErrorBox message={error} onRetry={() => void load()} />
    ) : (
      <Spinner label="Читаю настройки…" />
    );
  }

  return (
    <div className="grid gap-6">
      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}

      <form className="panel grid gap-4" onSubmit={save}>
        <div className="panel-head">
          <div>
            <h2>Мир и регистрация</h2>
            <p className="muted small">
              Эти настройки читает бот. Изменения вступают сразу.
            </p>
          </div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy !== null}>
            {busy === 'save' ? 'Сохраняю…' : 'Сохранить'}
          </button>
        </div>

        <div className="field-grid">
          <label className="field">
            <span>Название мира</span>
            <input
              value={settings.worldName}
              onChange={(event) =>
                setSettings({ ...settings, worldName: event.target.value })
              }
              maxLength={60}
            />
          </label>
          <label className="field">
            <span>Стартовое золото</span>
            <input
              type="number"
              min={0}
              value={settings.startingGold}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  startingGold: Number(event.target.value),
                })
              }
            />
          </label>
          <label className="field">
            <span>Множитель XP</span>
            <input
              type="number"
              step="0.1"
              min={0.1}
              value={settings.xpRate}
              onChange={(event) =>
                setSettings({ ...settings, xpRate: Number(event.target.value) })
              }
            />
          </label>
          <label className="field">
            <span>Premium, Stars</span>
            <input
              type="number"
              min={0}
              value={settings.premiumStars}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  premiumStars: Number(event.target.value),
                })
              }
            />
          </label>
          <label className="field">
            <span>Premium, дней</span>
            <input
              type="number"
              min={1}
              max={3650}
              value={settings.premiumDays}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  premiumDays: Number(event.target.value),
                })
              }
            />
          </label>
          <label className="field">
            <span>Premium-бонус в день, золото</span>
            <input
              type="number"
              min={0}
              value={settings.premiumDailyGold}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  premiumDailyGold: Number(event.target.value),
                })
              }
            />
          </label>
          <label className="field">
            <span>Ссылка на донаты</span>
            <input
              type="url"
              placeholder="https://…"
              value={settings.donationUrl}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  donationUrl: event.target.value,
                })
              }
            />
          </label>
          <label className="field">
            <span>Создание гильдии, золото</span>
            <input
              type="number"
              min={0}
              value={settings.guildCreateGold}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  guildCreateGold: Number(event.target.value),
                })
              }
            />
          </label>
          <label className="field">
            <span>Налог рынка, %</span>
            <input
              type="number"
              min={0}
              max={50}
              value={settings.marketTaxPercent}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  marketTaxPercent: Number(event.target.value),
                })
              }
            />
          </label>
          <label className="field">
            <span>Кулдаун дуэли, сек</span>
            <input
              type="number"
              min={0}
              max={3600}
              value={settings.duelCooldownSeconds}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  duelCooldownSeconds: Number(event.target.value),
                })
              }
            />
          </label>
        </div>

        <label className="field">
          <span>Сообщение при техработах</span>
          <textarea
            rows={3}
            value={settings.maintenanceMessage}
            onChange={(event) =>
              setSettings({
                ...settings,
                maintenanceMessage: event.target.value,
              })
            }
            maxLength={300}
          />
        </label>

        <div className="switch-grid">
          <label className="switch-row">
            <input
              type="checkbox"
              checked={settings.maintenance}
              onChange={(event) =>
                setSettings({ ...settings, maintenance: event.target.checked })
              }
            />
            <span className="switch" />
            <span>Технические работы</span>
          </label>
          <label className="switch-row">
            <input
              type="checkbox"
              checked={settings.registrationOpen}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  registrationOpen: event.target.checked,
                })
              }
            />
            <span className="switch" />
            <span>Регистрация открыта</span>
          </label>
          <label className="switch-row">
            <input
              type="checkbox"
              checked={settings.pvpEnabled}
              onChange={(event) =>
                setSettings({ ...settings, pvpEnabled: event.target.checked })
              }
            />
            <span className="switch" />
            <span>PvP включён</span>
          </label>
          <label className="switch-row">
            <input
              type="checkbox"
              checked={settings.chatEnabled}
              onChange={(event) =>
                setSettings({ ...settings, chatEnabled: event.target.checked })
              }
            />
            <span className="switch" />
            <span>Чат включён</span>
          </label>
          <label className="switch-row">
            <input
              type="checkbox"
              checked={settings.premiumEnabled}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  premiumEnabled: event.target.checked,
                })
              }
            />
            <span className="switch" />
            <span>Premium включён</span>
          </label>
        </div>

        <p className="muted small">
          Менять настройки и удалять демо-данные может только superadmin.
        </p>
      </form>

      <section className="panel grid gap-4">
        <div className="panel-head">
          <div>
            <h2>Демо-данные</h2>
            <p className="muted small">
              Убирает игроков с Telegram ID <code>demo:*</code>, чтобы в панели
              остались только реальные люди из бота.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-warn"
            onClick={() => void purgeDemo()}
            disabled={busy !== null}
          >
            {busy === 'purge' ? 'Удаляю…' : 'Удалить демо-игроков'}
          </button>
        </div>
        {removed !== null ? (
          <div className="result-box">Удалено: {removed}</div>
        ) : null}
      </section>

      <section className="panel grid gap-3">
        <h2>Подключение бота</h2>
        <p className="muted">
          Токен вводится на странице «Бот». Пока сервер запущен — бот работает.
          Для работы в фоне держи AntiGem запущенным и разреши ему работу без
          ограничений батареи.
        </p>
      </section>
    </div>
  );
}
