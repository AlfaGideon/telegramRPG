export type AdminRole = 'superadmin' | 'admin' | 'moderator';

export interface Admin {
  id: number;
  username: string;
  role: AdminRole;
}

export interface AuthState {
  needsSetup: boolean;
  authenticated: boolean;
  admin: Admin | null;
}

export type BotState = 'stopped' | 'starting' | 'running' | 'error';

export interface BotStatus {
  state: BotState;
  username: string | null;
  error: string | null;
  startedAt: string | null;
  hasToken: boolean;
  autostart: boolean;
  tokenHint?: string | null;
}

export interface Activity {
  id: number;
  playerId: number | null;
  playerName: string | null;
  type: string;
  message: string;
  createdAt: string;
  data?: unknown;
}

export interface Dashboard {
  stats: {
    players: number;
    online: number;
    activeToday: number;
    newToday: number;
    banned: number;
    gold: number;
  };
  recent: Activity[];
  bot: BotStatus;
}

export interface PlayerListRow {
  id: number;
  telegramId: string;
  username: string | null;
  displayName: string | null;
  banned: boolean;
  banReason: string | null;
  createdAt: string;
  lastSeenAt: string;
  characterName: string | null;
  race: string | null;
  className: string | null;
  level: number | null;
  gold: number | null;
  locationId: string | null;
}

export interface PlayerDetail {
  player: PlayerListRow;
  character: {
    id: number;
    name: string;
    race: string;
    className: string;
    level: number;
    xp: number;
    gold: number;
    locationId: string;
    hp: number;
    maxHp: number;
    createdAt: string;
  } | null;
  stats: {
    strength: number;
    agility: number;
    intellect: number;
    vitality: number;
    luck: number;
  } | null;
  flags: Array<{ key: string; value: string; updatedAt: string }>;
  inventory: Array<{
    id: number;
    itemId: string;
    name: string;
    rarity: string;
    description: string | null;
    qty: number;
    equipped: boolean;
  }>;
  activity: Activity[];
}

export interface AuditRow {
  id: number;
  adminUsername: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  details: unknown;
  createdAt: string;
}

export interface WorldSummary {
  online: number;
  boss: unknown;
}
