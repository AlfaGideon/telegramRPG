import type { AdminRole, BotState } from './types';

export function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60_000);

  if (minutes < 1) return 'только что';
  if (minutes < 60) return `${minutes} мин назад`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ч назад`;

  const days = Math.floor(hours / 24);
  if (days === 1) return 'вчера';
  if (days < 7) return `${days} дн назад`;

  return formatDate(iso);
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function formatNumber(value: number): string {
  return value.toLocaleString('ru-RU');
}

export function roleLabel(role: AdminRole): string {
  if (role === 'superadmin') return 'Супер-админ';
  if (role === 'moderator') return 'Модератор';
  return 'Админ';
}

export function botStateLabel(state: BotState): string {
  if (state === 'running') return 'Онлайн';
  if (state === 'starting') return 'Запускается';
  if (state === 'error') return 'Ошибка';
  return 'Остановлен';
}

export function activityIcon(type: string): string {
  if (type.includes('bot')) return '⚙️';
  if (type.includes('admin')) return '🛠';
  if (type.includes('combat') || type.includes('battle')) return '⚔️';
  if (type.includes('quest')) return '📜';
  if (type.includes('trade') || type.includes('market')) return '🪙';
  if (type.includes('death')) return '💀';
  if (type.includes('broadcast')) return '📣';
  return '✦';
}

export function rarityLabel(rarity: string): string {
  const map: Record<string, string> = {
    common: 'обычный',
    uncommon: 'необычный',
    rare: 'редкий',
    epic: 'эпический',
    legendary: 'легендарный',
  };
  return map[rarity] ?? rarity;
}
