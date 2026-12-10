import { useCallback, useEffect, useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { api, errorMessage } from './api';
import { Shell } from './components/Shell';
import { ToastProvider } from './components/Toast';
import { AdminsPage } from './pages/AdminsPage';
import { AuditPage } from './pages/AuditPage';
import { LoginPage, SetupPage } from './pages/AuthPages';
import { BotPage } from './pages/BotPage';
import { DashboardPage } from './pages/DashboardPage';
import { FeedPage } from './pages/FeedPage';
import { PlayerPage } from './pages/PlayerPage';
import { PlayersPage } from './pages/PlayersPage';
import { MonetizationPage } from './pages/MonetizationPage';
import { SettingsPage } from './pages/SettingsPage';
import { SocialPage } from './pages/SocialPage';
import { WorldPage } from './pages/WorldPage';
import type { AuthState } from './types';

function Boot({ text }: { text: string }) {
  return (
    <div className="boot">
      <div className="boot-mark">⚔</div>
      <div className="boot-text">{text}</div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="empty">
      <div className="empty-icon">✧</div>
      <h3>Страница не найдена</h3>
      <p>Похоже, этот путь ещё не проложен.</p>
      <Link className="btn btn-primary" to="/">
        Вернуться к обзору
      </Link>
    </div>
  );
}

export default function App() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [error, setError] = useState('');

  const loadAuth = useCallback(async () => {
    try {
      setAuth(await api<AuthState>('/auth/state'));
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, []);

  useEffect(() => {
    void loadAuth();
  }, [loadAuth]);

  if (!auth) {
    return error ? (
      <div className="boot boot-error">
        <div className="boot-mark">⚠</div>
        <div className="boot-text">{error}</div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setError('');
            void loadAuth();
          }}
        >
          Повторить
        </button>
      </div>
    ) : (
      <Boot text="Открываю панель…" />
    );
  }

  if (auth.needsSetup) {
    return <SetupPage onDone={loadAuth} />;
  }

  if (!auth.authenticated || !auth.admin) {
    return <LoginPage onDone={loadAuth} />;
  }

  const admin = auth.admin;

  async function logout(): Promise<void> {
    await api('/auth/logout', { method: 'POST' });
    await loadAuth();
  }

  return (
    <ToastProvider>
      <Routes>
        <Route
          element={<Shell admin={admin} onLogout={logout} />}
        >
          <Route index element={<DashboardPage />} />
          <Route path="players" element={<PlayersPage />} />
          <Route path="players/:id" element={<PlayerPage />} />
          <Route path="feed" element={<FeedPage />} />
          <Route path="world" element={<WorldPage />} />
          <Route path="social" element={<SocialPage />} />
          <Route path="money" element={<MonetizationPage />} />
          <Route path="bot" element={<BotPage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="admins" element={<AdminsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </ToastProvider>
  );
}
