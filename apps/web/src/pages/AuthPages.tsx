import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api';

function AuthFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="auth-screen">
      <div className="auth-glow auth-glow-one" />
      <div className="auth-glow auth-glow-two" />

      <div className="auth-panel">
        <div className="auth-lore">
          <div className="brand brand-large">
            <div className="brand-mark">⚔</div>
            <div>
              <div className="brand-title">TELEGRAM RPG</div>
              <div className="brand-sub">панель мастера</div>
            </div>
          </div>

          <h2>Держи руку на пульсе своего мира</h2>
          <p>
            Игроки бродят по локациям, сражаются и принимают решения. Здесь видно
            каждое действие, каждый бросок и каждый выбор — в реальном времени.
          </p>

          <ul className="auth-points">
            <li>Живая лента событий</li>
            <li>Профили игроков и правки без SQL</li>
            <li>Запуск бота и рассылки из панели</li>
          </ul>

          <div className="auth-rune">ᛉ</div>
        </div>

        <div className="auth-form-side">
          <h1>{title}</h1>
          <p className="auth-sub">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
}

export function LoginPage({ onDone }: { onDone: () => Promise<void> }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/auth/login', {
        method: 'POST',
        body: { username, password },
      });
      await onDone();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame
      title="Вход"
      subtitle="Введите данные администратора, чтобы открыть панель."
    >
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Логин</span>
          <input
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="master"
            required
          />
        </label>

        <label className="field">
          <span>Пароль</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
            required
          />
        </label>

        {error ? <div className="form-error">{error}</div> : null}

        <button type="submit" className="btn btn-primary btn-wide" disabled={busy}>
          {busy ? 'Проверяю…' : 'Войти в панель'}
        </button>
      </form>
    </AuthFrame>
  );
}

export function SetupPage({ onDone }: { onDone: () => Promise<void> }) {
  const [username, setUsername] = useState('master');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');

    if (!/^[A-Za-z0-9_]{3,32}$/.test(username)) {
      setError('Логин: 3–32 символа, латиница, цифры и подчёркивание');
      return;
    }
    if (password.length < 8) {
      setError('Пароль должен быть не короче 8 символов');
      return;
    }
    if (password !== confirm) {
      setError('Пароли не совпадают');
      return;
    }

    setBusy(true);
    try {
      await api('/auth/setup', {
        method: 'POST',
        body: { username, password },
      });
      await onDone();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame
      title="Первый запуск"
      subtitle="Создайте аккаунт супер-админа. Он сможет менять токен бота и управлять миром."
    >
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Логин</span>
          <input
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="master"
            required
          />
        </label>

        <label className="field">
          <span>Пароль</span>
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Минимум 8 символов"
            required
          />
        </label>

        <label className="field">
          <span>Повторите пароль</span>
          <input
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            placeholder="Ещё раз"
            required
          />
        </label>

        {error ? <div className="form-error">{error}</div> : null}

        <button type="submit" className="btn btn-primary btn-wide" disabled={busy}>
          {busy ? 'Создаю…' : 'Создать админа и войти'}
        </button>
      </form>
    </AuthFrame>
  );
}
