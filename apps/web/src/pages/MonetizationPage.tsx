import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api';
import { useToast } from '../components/Toast';
import { ErrorBox, Spinner } from '../components/ui';
import { formatDateTime, formatNumber } from '../format';
import type { CosmeticKind, MonetizationSummary } from '../types';

const KINDS: Array<{ id: CosmeticKind; label: string }> = [
  { id: 'title', label: 'Титул' },
  { id: 'frame', label: 'Рамка' },
  { id: 'color', label: 'Цвет ника' },
  { id: 'aura', label: 'Аура' },
  { id: 'pet', label: 'Питомец' },
];

export function MonetizationPage() {
  const { notify } = useToast();
  const [data, setData] = useState<MonetizationSummary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const [premiumPlayer, setPremiumPlayer] = useState('');
  const [premiumDays, setPremiumDays] = useState('30');
  const [grantPlayer, setGrantPlayer] = useState('');
  const [grantCosmeticId, setGrantCosmeticId] = useState('');
  const [newCosmetic, setNewCosmetic] = useState({
    id: '',
    name: '',
    kind: 'title' as CosmeticKind,
    priceStars: '50',
    description: '',
    premiumOnly: false,
  });

  const load = useCallback(async () => {
    try {
      setData(await api<MonetizationSummary>('/monetization'));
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

  async function grantPremium(event: FormEvent): Promise<void> {
    event.preventDefault();
    await run('premium', async () => {
      await api('/monetization/premium', {
        method: 'POST',
        body: {
          playerId: Number(premiumPlayer),
          days: Number(premiumDays),
        },
      });
      notify('Premium выдан', 'info');
      setPremiumPlayer('');
      await load();
    });
  }

  async function grantCosmetic(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!grantCosmeticId) {
      notify('Выбери косметику', 'error');
      return;
    }
    await run('grant', async () => {
      await api('/monetization/entitlements', {
        method: 'POST',
        body: {
          playerId: Number(grantPlayer),
          cosmeticId: grantCosmeticId,
        },
      });
      notify('Косметика выдана', 'info');
      setGrantPlayer('');
      await load();
    });
  }

  async function saveCosmetic(event: FormEvent): Promise<void> {
    event.preventDefault();
    await run('save-cosmetic', async () => {
      await api('/monetization/cosmetics', {
        method: 'POST',
        body: {
          id: newCosmetic.id.trim(),
          name: newCosmetic.name.trim(),
          kind: newCosmetic.kind,
          priceStars: Number(newCosmetic.priceStars),
          description: newCosmetic.description,
          premiumOnly: newCosmetic.premiumOnly,
          active: true,
        },
      });
      notify('Косметика сохранена', 'info');
      setNewCosmetic({
        id: '',
        name: '',
        kind: 'title',
        priceStars: '50',
        description: '',
        premiumOnly: false,
      });
      await load();
    });
  }

  async function toggleCosmetic(id: string, active: boolean): Promise<void> {
    await run(`cosmetic-${id}`, async () => {
      await api(`/monetization/cosmetics/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { active },
      });
      await load();
    });
  }

  async function refund(id: number): Promise<void> {
    if (!window.confirm(`Вернуть платёж #${id} и отозвать покупку?`)) return;
    await run(`refund-${id}`, async () => {
      await api(`/monetization/payments/${id}/refund`, { method: 'POST' });
      notify('Возврат оформлен', 'info');
      await load();
    });
  }

  async function revoke(id: number): Promise<void> {
    if (!window.confirm('Отозвать это право?')) return;
    await run(`revoke-${id}`, async () => {
      await api(`/monetization/entitlements/${id}`, { method: 'DELETE' });
      notify('Право отозвано', 'info');
      await load();
    });
  }

  if (!data) {
    return error ? (
      <ErrorBox message={error} onRetry={() => void load()} />
    ) : (
      <Spinner label="Считаю звёзды…" />
    );
  }

  return (
    <div className="grid gap-6">
      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Монетизация</h2>
            <p className="muted small">
              Telegram Stars, Premium, косметика и возвраты. Без боевых статов.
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
            <span>Выручка, ⭐</span>
            <strong>{formatNumber(data.revenueStars)}</strong>
          </div>
          <div>
            <span>За 30 дней</span>
            <strong>{formatNumber(data.revenueStars30d)}</strong>
          </div>
          <div>
            <span>Платежи</span>
            <strong>{formatNumber(data.paidCount)}</strong>
          </div>
          <div>
            <span>Premium активен</span>
            <strong>{formatNumber(data.premiumActive)}</strong>
          </div>
          <div>
            <span>Косметика продана</span>
            <strong>{formatNumber(data.cosmeticsSold)}</strong>
          </div>
          <div>
            <span>Возвраты</span>
            <strong>{formatNumber(data.refundedCount)}</strong>
          </div>
        </div>
      </section>

      <section className="two-col">
        <form className="panel" onSubmit={(event) => void grantPremium(event)}>
          <div className="panel-head">
            <h2>Выдать Premium</h2>
            <span className="badge badge-violet">вручную</span>
          </div>
          <div className="field-grid">
            <label className="field">
              <span>ID игрока</span>
              <input
                type="number"
                min={1}
                required
                value={premiumPlayer}
                onChange={(event) => setPremiumPlayer(event.target.value)}
              />
            </label>
            <label className="field">
              <span>Дней</span>
              <input
                type="number"
                min={1}
                max={3650}
                required
                value={premiumDays}
                onChange={(event) => setPremiumDays(event.target.value)}
              />
            </label>
          </div>
          <div className="form-actions">
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={busy !== null}
            >
              Выдать Premium
            </button>
          </div>
        </form>

        <form className="panel" onSubmit={(event) => void grantCosmetic(event)}>
          <div className="panel-head">
            <h2>Выдать косметику</h2>
            <span className="badge badge-gold">вручную</span>
          </div>
          <div className="field-grid">
            <label className="field">
              <span>ID игрока</span>
              <input
                type="number"
                min={1}
                required
                value={grantPlayer}
                onChange={(event) => setGrantPlayer(event.target.value)}
              />
            </label>
            <label className="field">
              <span>Косметика</span>
              <select
                value={grantCosmeticId}
                onChange={(event) => setGrantCosmeticId(event.target.value)}
              >
                <option value="">— выбери —</option>
                {data.cosmetics.map((cosmetic) => (
                  <option key={cosmetic.id} value={cosmetic.id}>
                    {cosmetic.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-actions">
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={busy !== null}
            >
              Выдать косметику
            </button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Каталог косметики</h2>
          <span className="badge badge-muted">{data.cosmetics.length}</span>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Название</th>
              <th>Тип</th>
              <th>Цена</th>
              <th>Premium</th>
              <th>Статус</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.cosmetics.map((cosmetic) => (
              <tr key={cosmetic.id}>
                <td className="mono muted small">{cosmetic.id}</td>
                <td>
                  <strong>{cosmetic.name}</strong>
                  <div className="muted small">{cosmetic.description}</div>
                </td>
                <td>{KINDS.find((kind) => kind.id === cosmetic.kind)?.label}</td>
                <td className="mono">{cosmetic.priceStars} ⭐</td>
                <td>{cosmetic.premiumOnly ? 'да' : '—'}</td>
                <td>
                  <span
                    className={`badge ${
                      cosmetic.active ? 'badge-green' : 'badge-muted'
                    }`}
                  >
                    {cosmetic.active ? 'в продаже' : 'скрыта'}
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy !== null}
                    onClick={() =>
                      void toggleCosmetic(cosmetic.id, !cosmetic.active)
                    }
                  >
                    {cosmetic.active ? 'Скрыть' : 'Вернуть'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="two-col">
        <form className="panel" onSubmit={(event) => void saveCosmetic(event)}>
          <div className="panel-head">
            <h2>Новая косметика</h2>
          </div>
          <div className="field-grid">
            <label className="field">
              <span>ID</span>
              <input
                required
                placeholder="title/example"
                value={newCosmetic.id}
                onChange={(event) =>
                  setNewCosmetic({ ...newCosmetic, id: event.target.value })
                }
              />
            </label>
            <label className="field">
              <span>Название</span>
              <input
                required
                value={newCosmetic.name}
                onChange={(event) =>
                  setNewCosmetic({ ...newCosmetic, name: event.target.value })
                }
              />
            </label>
            <label className="field">
              <span>Тип</span>
              <select
                value={newCosmetic.kind}
                onChange={(event) =>
                  setNewCosmetic({
                    ...newCosmetic,
                    kind: event.target.value as CosmeticKind,
                  })
                }
              >
                {KINDS.map((kind) => (
                  <option key={kind.id} value={kind.id}>
                    {kind.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Цена, ⭐</span>
              <input
                type="number"
                min={0}
                required
                value={newCosmetic.priceStars}
                onChange={(event) =>
                  setNewCosmetic({
                    ...newCosmetic,
                    priceStars: event.target.value,
                  })
                }
              />
            </label>
            <label className="field">
              <span>Описание</span>
              <input
                value={newCosmetic.description}
                onChange={(event) =>
                  setNewCosmetic({
                    ...newCosmetic,
                    description: event.target.value,
                  })
                }
              />
            </label>
            <label className="switch-row">
              <input
                type="checkbox"
                checked={newCosmetic.premiumOnly}
                onChange={(event) =>
                  setNewCosmetic({
                    ...newCosmetic,
                    premiumOnly: event.target.checked,
                  })
                }
              />
              <span className="switch" />
              <span>Только для Premium</span>
            </label>
          </div>
          <div className="form-actions">
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={busy !== null}
            >
              Сохранить
            </button>
          </div>
        </form>

        <div className="panel">
          <div className="panel-head">
            <h2>Права игроков</h2>
            <span className="badge badge-violet">{data.entitlements.length}</span>
          </div>
          {data.entitlements.length === 0 ? (
            <p className="muted">Пока никому ничего не выдано.</p>
          ) : (
            <ul className="compact-list">
              {data.entitlements.map((entitlement) => (
                <li key={entitlement.id}>
                  <div>
                    <strong>
                      #{entitlement.playerId} {entitlement.playerName ?? '—'}
                    </strong>
                    <div className="muted small">
                      {entitlement.kind === 'premium'
                        ? 'Premium'
                        : entitlement.name ?? entitlement.itemId}
                      {entitlement.equipped ? ' · надето' : ''} ·{' '}
                      {entitlement.source}
                    </div>
                    <div className="muted small">
                      {formatDateTime(entitlement.grantedAt)}
                      {entitlement.expiresAt
                        ? ` · до ${formatDateTime(entitlement.expiresAt)}`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Отозвать право"
                    disabled={busy !== null}
                    onClick={() => void revoke(entitlement.id)}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Платежи</h2>
          <span className="badge badge-gold">{data.payments.length}</span>
        </div>
        {data.payments.length === 0 ? (
          <p className="muted">Платежей ещё не было.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Игрок</th>
                <th>Что</th>
                <th>Звёзды</th>
                <th>Статус</th>
                <th>Дата</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.payments.map((payment) => (
                <tr key={payment.id}>
                  <td className="mono">{payment.id}</td>
                  <td>
                    {payment.playerName ?? '—'}
                    <span className="muted small"> #{payment.playerId}</span>
                  </td>
                  <td>
                    {payment.kind === 'premium'
                      ? 'Premium'
                      : payment.itemId ?? payment.kind}
                  </td>
                  <td className="mono">{payment.stars} ⭐</td>
                  <td>
                    <span
                      className={`badge ${
                        payment.status === 'paid'
                          ? 'badge-green'
                          : payment.status === 'refunded'
                            ? 'badge-muted'
                            : 'badge-red'
                      }`}
                    >
                      {payment.status === 'paid'
                        ? 'оплачен'
                        : payment.status === 'refunded'
                          ? 'возврат'
                          : 'ошибка'}
                    </span>
                  </td>
                  <td className="muted small">
                    {formatDateTime(payment.createdAt)}
                  </td>
                  <td>
                    {payment.status === 'paid' ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busy !== null}
                        onClick={() => void refund(payment.id)}
                      >
                        Вернуть
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
