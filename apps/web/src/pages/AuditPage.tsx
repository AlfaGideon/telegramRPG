import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api';
import { EmptyState, ErrorBox, Spinner } from '../components/ui';
import { formatDateTime } from '../format';
import type { AuditRow } from '../types';

export function AuditPage() {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await api<{ audit: AuditRow[] }>('/audit');
      setRows(data.audit);
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!rows) {
    return error ? (
      <ErrorBox message={error} onRetry={() => void load()} />
    ) : (
      <Spinner label="Читаю журнал…" />
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon="▤"
        title="Журнал пуст"
        description="Здесь появятся входы, правки игроков, запуск бота и рассылки."
      />
    );
  }

  return (
    <div className="grid gap-5">
      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}

      <div className="panel panel-flush">
        <table className="table">
          <thead>
            <tr>
              <th>Когда</th>
              <th>Админ</th>
              <th>Действие</th>
              <th>Объект</th>
              <th>Детали</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="muted small nowrap">
                  {formatDateTime(row.createdAt)}
                </td>
                <td>{row.adminUsername ?? '—'}</td>
                <td className="mono small">{row.action}</td>
                <td className="muted small">
                  {row.targetType ?? '—'}
                  {row.targetId ? ` #${row.targetId}` : ''}
                </td>
                <td className="details-cell">
                  {row.details ? (
                    <details>
                      <summary>показать</summary>
                      <pre>{JSON.stringify(row.details, null, 2)}</pre>
                    </details>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
