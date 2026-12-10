import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api';
import { useToast } from '../components/Toast';
import { ErrorBox, Spinner } from '../components/ui';
import { formatDateTime, roleLabel } from '../format';
import type { AdminRole, AdminRow } from '../types';

const ROLES: Array<{ value: AdminRole; label: string }> = [
  { value: 'superadmin', label: 'Супер-админ' },
  { value: 'admin', label: 'Админ' },
  { value: 'moderator', label: 'Модератор' },
];

export function AdminsPage() {
  const { notify } = useToast();
  const [admins, setAdmins] = useState<AdminRow[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AdminRole>('admin');

  const load = useCallback(async () => {
    try {
      const data = await api<{ admins: AdminRow[] }>('/admins');
      setAdmins(data.admins);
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

  async function create(event: FormEvent): Promise<void> {
    event.preventDefault();
    await run('create', async () => {
      await api('/admins', {
        method: 'POST',
        body: { username, password, role },
      });
      setUsername('');
      setPassword('');
      setRole('admin');
      await load();
      notify('Администратор создан', 'success');
    });
  }

  async function changeRole(admin: AdminRow, next: AdminRole): Promise<void> {
    await run(`role-${admin.id}`, async () => {
      await api(`/admins/${admin.id}`, {
        method: 'PATCH',
        body: { role: next },
      });
      await load();
      notify('Роль обновлена', 'success');
    });
  }

  async function resetPassword(admin: AdminRow): Promise<void> {
    const next = window.prompt(
      `Новый пароль для ${admin.username} (минимум 8 символов):`,
    );
    if (!next) return;
    await run(`pass-${admin.id}`, async () => {
      await api(`/admins/${admin.id}`, {
        method: 'PATCH',
        body: { password: next },
      });
      notify('Пароль обновлён', 'success');
    });
  }

  async function remove(admin: AdminRow): Promise<void> {
    if (!window.confirm(`Удалить администратора ${admin.username}?`)) return;
    await run(`del-${admin.id}`, async () => {
      await api(`/admins/${admin.id}`, { method: 'DELETE' });
      await load();
      notify('Администратор удалён', 'info');
    });
  }

  if (!admins) {
    return error ? (
      <ErrorBox message={error} onRetry={() => void load()} />
    ) : (
      <Spinner label="Читаю список админов…" />
    );
  }

  return (
    <div className="grid gap-6">
      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}

      <section className="panel grid gap-4">
        <div className="panel-head">
          <div>
            <h2>Новый администратор</h2>
            <p className="muted small">
              Superadmin видит всё. Админ правит игроков и мир. Модератор —
              только смотрит и банит.
            </p>
          </div>
        </div>

        <form className="grid gap-3" onSubmit={create}>
          <div className="field-grid">
            <label className="field">
              <span>Логин</span>
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="master"
                autoComplete="off"
                required
              />
            </label>
            <label className="field">
              <span>Пароль</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Минимум 8 символов"
                autoComplete="new-password"
                required
              />
            </label>
            <label className="field">
              <span>Роль</span>
              <select
                value={role}
                onChange={(event) => setRole(event.target.value as AdminRole)}
              >
                {ROLES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy !== null}>
              {busy === 'create' ? 'Создаю…' : 'Создать админа'}
            </button>
          </div>
        </form>
      </section>

      <div className="panel panel-flush">
        <table className="table">
          <thead>
            <tr>
              <th>Логин</th>
              <th>Роль</th>
              <th>Создан</th>
              <th>Последний вход</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {admins.map((admin) => (
              <tr key={admin.id}>
                <td>
                  <strong>{admin.username}</strong>
                </td>
                <td>
                  <select
                    className="select-compact"
                    value={admin.role}
                    onChange={(event) =>
                      void changeRole(admin, event.target.value as AdminRole)
                    }
                    disabled={busy !== null}
                  >
                    {ROLES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="muted small">{formatDateTime(admin.createdAt)}</td>
                <td className="muted small">
                  {admin.lastLoginAt ? formatDateTime(admin.lastLoginAt) : '—'}
                </td>
                <td>
                  <div className="badge-row">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void resetPassword(admin)}
                      disabled={busy !== null}
                    >
                      Пароль
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm btn-warn"
                      onClick={() => void remove(admin)}
                      disabled={busy !== null}
                    >
                      Удалить
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="muted small">
        Роли: {ROLES.map((item) => roleLabel(item.value)).join(' · ')}.
      </p>
    </div>
  );
}
