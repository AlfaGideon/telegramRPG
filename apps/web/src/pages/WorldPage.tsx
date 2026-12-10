import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api';
import { useToast } from '../components/Toast';
import { ErrorBox, Spinner } from '../components/ui';
import { formatNumber } from '../format';
import type { WorldSummary } from '../types';

interface BossInfo {
  name?: string;
  hp?: number;
  maxHp?: number;
  spawnedAt?: string;
}

function asBoss(value: unknown): BossInfo | null {
  if (!value || typeof value !== 'object') return null;
  return value as BossInfo;
}

export function WorldPage() {
  const { notify } = useToast();
  const [world, setWorld] = useState<WorldSummary | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{
    sent: number;
    failed: number;
    total: number;
  } | null>(null);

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

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!message.trim()) return;

    setSending(true);
    setResult(null);
    try {
      const data = await api<{ sent: number; failed: number; total: number }>(
        '/world/broadcast',
        { method: 'POST', body: { message: message.trim() } },
      );
      setResult(data);
      setMessage('');
      notify(`Рассылка завершена: ${data.sent} из ${data.total}`, 'success');
    } catch (caught) {
      notify(errorMessage(caught), 'error');
    } finally {
      setSending(false);
    }
  }

  if (!world) {
    return error ? (
      <ErrorBox message={error} onRetry={() => void load()} />
    ) : (
      <Spinner label="Смотрю на мир…" />
    );
  }

  const boss = asBoss(world.boss);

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
                    width: `${
                      boss.maxHp && boss.hp
                        ? Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100))
                        : 100
                    }%`,
                  }}
                />
              </div>
              <div className="muted small">
                {formatNumber(boss.hp ?? 0)} / {formatNumber(boss.maxHp ?? 0)} HP
              </div>
            </>
          ) : (
            <p className="muted">
              Мировые боссы появятся вместе с MMO-слоем. Здесь будет общее HP,
              вклад игроков и награды.
            </p>
          )}

          <div className="form-actions">
            <button type="button" className="btn btn-ghost" disabled>
              Пробудить (скоро)
            </button>
            <button type="button" className="btn btn-ghost" disabled>
              Завершить бой (скоро)
            </button>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Онлайн</h2>
            <span className="badge badge-green">
              {formatNumber(world.online)} в мире
            </span>
          </div>
          <p className="muted">
            Онлайн считается по активности за последние 5 минут. Данные общие
            для всех локаций.
          </p>
          <div className="world-metrics">
            <div>
              <span>Локации</span>
              <strong>скоро</strong>
            </div>
            <div>
              <span>Гильдии</span>
              <strong>скоро</strong>
            </div>
            <div>
              <span>Рынок</span>
              <strong>скоро</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="panel grid gap-4">
        <div className="panel-head">
          <div>
            <h2>Рассылка игрокам</h2>
            <p className="muted small">
              Отправится всем незабаненным игрокам через запущенного бота.
            </p>
          </div>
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
              disabled={sending || !message.trim()}
            >
              {sending ? 'Отправляю…' : 'Отправить рассылку'}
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
    </div>
  );
}
