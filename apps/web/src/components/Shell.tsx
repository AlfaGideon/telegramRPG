import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { roleLabel } from '../format';
import type { Admin } from '../types';

const NAV = [
  { to: '/', label: 'Обзор', icon: '◈', end: true },
  { to: '/players', label: 'Игроки', icon: '☗' },
  { to: '/feed', label: 'Живая лента', icon: '≋' },
  { to: '/world', label: 'Мир', icon: '✧' },
  { to: '/social', label: 'Социум', icon: '⚔' },
  { to: '/money', label: 'Монетизация', icon: '⭐' },
  { to: '/bot', label: 'Бот', icon: '⚙' },
  { to: '/audit', label: 'Аудит', icon: '▤' },
  { to: '/admins', label: 'Админы', icon: '♜' },
  { to: '/settings', label: 'Настройки', icon: '⚒' },
];

function pageTitle(pathname: string): { title: string; subtitle: string } {
  if (pathname.startsWith('/players/')) {
    return { title: 'Профиль игрока', subtitle: 'Данные персонажа и правки' };
  }
  if (pathname.startsWith('/players')) {
    return { title: 'Игроки', subtitle: 'Все, кто когда-либо заходил в мир' };
  }
  if (pathname.startsWith('/feed')) {
    return { title: 'Живая лента', subtitle: 'Что происходит прямо сейчас' };
  }
  if (pathname.startsWith('/world')) {
    return { title: 'Мир', subtitle: 'Боссы, события и рассылки' };
  }
  if (pathname.startsWith('/social')) {
    return { title: 'Социум', subtitle: 'Локации, чат, гильдии, рынок и арена' };
  }
  if (pathname.startsWith('/money')) {
    return { title: 'Монетизация', subtitle: 'Stars, Premium, косметика и возвраты' };
  }
  if (pathname.startsWith('/bot')) {
    return { title: 'Бот', subtitle: 'Токен, запуск и состояние' };
  }
  if (pathname.startsWith('/audit')) {
    return { title: 'Аудит', subtitle: 'История действий администраторов' };
  }
  if (pathname.startsWith('/admins')) {
    return { title: 'Админы', subtitle: 'Роли, доступы и пароли' };
  }
  if (pathname.startsWith('/settings')) {
    return { title: 'Настройки', subtitle: 'Мир, регистрация и демо-данные' };
  }
  return { title: 'Обзор', subtitle: 'Пульс мира и игроков' };
}

export function Shell({
  admin,
  onLogout,
}: {
  admin: Admin;
  onLogout: () => Promise<void>;
}) {
  const location = useLocation();
  const heading = pageTitle(location.pathname);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">⚔</div>
          <div>
            <div className="brand-title">TELEGRAM RPG</div>
            <div className="brand-sub">панель мастера</div>
          </div>
        </div>

        <nav className="nav">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `nav-item${isActive ? ' is-active' : ''}`
              }
            >
              <span className="nav-icon">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="admin-avatar">{admin.username.slice(0, 1).toUpperCase()}</div>
          <div className="admin-meta">
            <div className="admin-name">{admin.username}</div>
            <div className="admin-role">{roleLabel(admin.role)}</div>
          </div>
          <button
            type="button"
            className="icon-btn"
            title="Выйти"
            onClick={() => void onLogout()}
          >
            ⏻
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <h1>{heading.title}</h1>
            <p>{heading.subtitle}</p>
          </div>
          <div className="topbar-side">
            <span className="live-dot" />
            <span className="live-label">панель активна</span>
          </div>
        </header>

        <div className="content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
