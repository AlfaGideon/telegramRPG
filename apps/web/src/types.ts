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
  chart: Array<{ hour: string; count: number }>;
  top: TopPlayer[];
  locations: LocationStat[];
  world: WorldBoss | null;
}

export interface TopPlayer {
  id: number;
  name: string;
  className: string;
  race: string;
  level: number;
  xp: number;
  gold: number;
}

export interface LocationStat {
  locationId: string;
  players: number;
  online: number;
}

export interface PlayerListRow {
  id: number;
  telegramId: string;
  username: string | null;
  displayName: string | null;
  banned: boolean;
  banReason: string | null;
  premium: boolean;
  premiumUntil: string | null;
  notes: string | null;
  createdAt: string;
  lastSeenAt: string;
  characterId: number | null;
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

export interface WorldBoss {
  name: string;
  hp: number;
  maxHp: number;
  spawnedAt: string;
  note?: string;
}

export interface WorldEvent {
  id: number;
  title: string;
  message: string;
  kind: string;
  createdAt: string;
}

export interface GameSettings {
  worldName: string;
  maintenance: boolean;
  maintenanceMessage: string;
  registrationOpen: boolean;
  startingGold: number;
  xpRate: number;
  pvpEnabled: boolean;
  chatEnabled: boolean;
  premiumEnabled: boolean;
  premiumStars: number;
  premiumDays: number;
  premiumDailyGold: number;
  donationUrl: string;
  guildCreateGold: number;
  marketTaxPercent: number;
  duelCooldownSeconds: number;
}

export interface WorldSummary {
  online: number;
  boss: WorldBoss | null;
  events: WorldEvent[];
  locations: LocationStat[];
  counts: {
    guilds: number;
    marketActive: number;
    marketVolume: number;
    battles: number;
  };
  settings: GameSettings;
}

export interface SocialLocation {
  id: string;
  name: string;
  region: string;
  description: string;
  minLevel: number;
  pvp: boolean;
  safe: boolean;
  exits: string[];
  online: number;
}

export interface SocialChat {
  id: number;
  playerId: number;
  playerName: string;
  channel: 'local' | 'global';
  locationId: string | null;
  locationName: string | null;
  text: string;
  createdAt: string;
}

export interface SocialGuild {
  id: number;
  name: string;
  tag: string;
  leaderPlayerId: number;
  leaderName: string;
  description: string | null;
  bankGold: number;
  members: number;
  createdAt: string;
}

export interface SocialGuildMember {
  playerId: number;
  name: string;
  level: number;
  role: 'leader' | 'officer' | 'member';
  joinedAt: string;
}

export interface SocialMarket {
  id: number;
  sellerPlayerId: number;
  sellerName: string;
  itemId: string;
  itemName: string;
  rarity: string;
  qty: number;
  price: number;
  total: number;
  createdAt: string;
}

export interface SocialPvp {
  playerId: number;
  name: string;
  level: number;
  rating: number;
  wins: number;
  losses: number;
  guildTag: string | null;
}

export interface SocialBattle {
  id: number;
  attackerName: string;
  defenderName: string;
  winnerName: string;
  rounds: number;
  createdAt: string;
}

export interface SocialOverview {
  locations: SocialLocation[];
  chat: SocialChat[];
  guilds: SocialGuild[];
  market: SocialMarket[];
  pvp: SocialPvp[];
  battles: SocialBattle[];
  marketStats: { active: number; volume: number };
}

export type CosmeticKind = 'frame' | 'title' | 'color' | 'aura' | 'pet';

export interface Cosmetic {
  id: string;
  name: string;
  kind: CosmeticKind;
  description: string;
  priceStars: number;
  premiumOnly: boolean;
  active: boolean;
  sort: number;
}

export type PaymentProvider = 'stars' | 'manual' | 'donate';
export type PaymentKind = 'premium' | 'cosmetic' | 'donation';
export type PaymentStatus = 'paid' | 'refunded' | 'failed';

export interface Payment {
  id: number;
  playerId: number | null;
  playerName: string | null;
  provider: PaymentProvider;
  kind: PaymentKind;
  itemId: string | null;
  stars: number;
  status: PaymentStatus;
  telegramPaymentChargeId: string | null;
  payload: string | null;
  note: string | null;
  createdAt: string;
  refundedAt: string | null;
}

export interface Entitlement {
  id: number;
  playerId: number;
  playerName: string | null;
  kind: 'cosmetic' | 'premium';
  itemId: string | null;
  name: string | null;
  source: 'stars' | 'manual' | 'promo';
  paymentId: number | null;
  equipped: boolean;
  grantedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
}

export interface MonetizationSummary {
  revenueStars: number;
  revenueStars30d: number;
  paidCount: number;
  refundedCount: number;
  premiumActive: number;
  cosmeticsSold: number;
  cosmetics: Cosmetic[];
  payments: Payment[];
  entitlements: Entitlement[];
}

export interface AdminRow {
  id: number;
  username: string;
  role: AdminRole;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface ItemRow {
  id: string;
  name: string;
  rarity: string;
  description: string | null;
}
