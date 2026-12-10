import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api';
import { useToast } from '../components/Toast';
import { ErrorBox, Spinner, StatusPill } from '../components/ui';
import { botStateLabel, timeAgo } from '../format';
import type { BotStatus } from '../types';

export function BotPage() {
  const { notify } = useToast();
  const [status, setStatus] = useState<BotStatus | null>(null);
  const [error, setError] = useState('');
  const [token, setToken] = useState('');
  const [changeToken, setChangeToken] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await api<BotStatus>('/bot/status'));
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function run(
    key: string,
    action: () => Promise<void>,
  ): Promise<void> {
    setBusy(key);
    try {
      await action();
    } catch (caught) {
      notify(errorMessage(caught), 'error');
    } finally {
      setBusy(null);
    }
  }

  function check(): Promise<void> {
    return run('check', async () => {
      const result = await api<{ username: string; name: string }>(
        '/bot/check',
        { method: 'POST', body: { token } },
      );
      notify(`Токен рабочий: @${result.username} (${result.name})`, 'success');
    });
  }

  function save(): Promise<void> {
    return run('save', async () => {
      await api('/bot/token', { method: 'PUT', body: { token } });
      setToken('');
      setChangeToken(false);
      await load();
      notify('Токен сохранён и зашифрован', 'success');
    });
  }

  function start(): Promise<void> {
    return run('start', async () => {
      await api('/bot/start', { method: 'POST' });
      await load();
      notify('Бот запускается', 'success');
    });
  }

  function stop(): Promise<void> {
    return run('stop', async () => {
      await api('/bot/stop', { method: 'POST' });
      await load();
      notify('Бот остановлен', 'info');
    });
  }

  async function toggleAutostart(enabled: boolean): Promise<void> {
    await run('autostart', async () => {
      await api('/bot/autostart', { method: 'PUT', body: { enabled } });
      await load();
      notify(enabled ? 'Автозапуск включён' : 'Автозапуск выключен', 'success');
    });
  }

  if (!status) {
    return error ? (
      <ErrorBox message={error} onRetry={() => void load()} />
    ) : (
      <Spinner label="Проверяю бота…" />
    );
  }

  const running = status.state === 'running' || status.state === 'starting';
  const showInput = !status.hasToken || changeToken;

  return (
    <div className="grid gap-6">
      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}

      <section className="bot-hero">
        <div className="bot-hero-glow" />
        <div className="bot-hero-top">
          <div>
            <div className="eyebrow">Telegram Bot API</div>
            <h2>{status.username ? `@${status.username}` : 'Бот не подключён'}</h2>
            <p className="muted">
              {status.state === 'running' && status.startedAt
                ? `Работает с ${timeAgo(status.startedAt)}`
                : status.hasToken
                  ? 'Токен сохранён в зашифрованном виде'
                  : 'Введите токен от @BotFather, чтобы подключить бота'}
            </p>
          </div>
          <StatusPill state={status.state} />
        </div>

        <div className="bot-hero-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void start()}
            disabled={!status.hasToken || running || busy !== null}
          >
            {busy === 'start' ? 'Запускаю…' : 'Запустить бота'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void stop()}
            disabled={!running || busy !== null}
          >
            {busy === 'stop' ? 'Останавливаю…' : 'Остановить'}
          </button>
          <div className="bot-autostart">
            <label className="switch-row">
              <input
                type="checkbox"
                checked={status.autostart}
                onChange={(event) => void toggleAutostart(event.target.checked)}
                disabled={busy !== null}
              />
              <span className="switch" />
              <span>Автозапуск при старте сервера</span>
            </label>
          </div>
        </div>

        {status.error ? <div className="form-error">{status.error}</div> : null}
      </section>

      <section className="panel grid gap-4">
        <div className="panel-head">
          <div>
            <h2>Токен</h2>
            <p className="muted small">
              Хранится зашифрованным (AES-256-GCM) и никогда не попадает в логи.
            </p>
          </div>
          {status.hasToken && !changeToken ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setChangeToken(true)}
              disabled={running}
            >
              Сменить токен
            </button>
          ) : null}
        </div>

        {!showInput && status.tokenHint ? (
          <div className="token-hint">
            <span className="token-key">сохранён</span>
            <code>{status.tokenHint}</code>
          </div>
        ) : (
          <>
            <label className="field">
              <span>Токен от @BotFather</span>
              <input
                type="password"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder="123456789:AAH…"
                autoComplete="off"
                spellCheck={false}
              />
            </label>

            <div className="form-actions form-actions-start">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void check()}
                disabled={!token || busy !== null}
              >
                {busy === 'check' ? 'Проверяю…' : 'Проверить'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void save()}
                disabled={!token || busy !== null}
              >
                {busy === 'save' ? 'Сохраняю…' : 'Сохранить токен'}
              </button>
              {status.hasToken && changeToken ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setChangeToken(false);
                    setToken('');
                  }}
                  disabled={busy !== null}
                >
                  Отмена
                </button>
              ) : null}
            </div>
          </>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Как это работает</h2>
        </div>
        <ul className="notes">
          <li>
            Бот живёт внутри процесса админ-панели. Пока сервер запущен — бот
            работает.
          </li>
          <li>
            Закрытие вкладки браузера бота не останавливает. Остановка сервера —
            останавливает.
          </li>
          <li>
            После смены токена его нужно сохранить, затем нажать «Запустить
            бота».
          </li>
          <li>
            Автозапуск поднимает бота сам после перезапуска сервера, если токен
            уже сохранён.
          </li>
        </ul>
      </section>

      <p className="muted small">
        Текущее состояние: {botStateLabel(status.state)}.
      </p>
    </div>
  );
}
