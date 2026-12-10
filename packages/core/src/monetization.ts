import { getGameSettings } from './admin';
import { logActivity } from './activity';
import { getDb } from './db';
import { getCharacter, grantGold } from './game';
import { getPlayer } from './players';
import { nowIso } from './util';
import { cooldownRemainingMs, startCooldown } from './world';

/* ------------------------------------------------------------------ */
/* Косметика                                                           */
/* ------------------------------------------------------------------ */

export type CosmeticKind = 'frame' | 'title' | 'color' | 'aura' | 'pet';

export const COSMETIC_KINDS: CosmeticKind[] = [
  'title',
  'frame',
  'color',
  'aura',
  'pet',
];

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

interface CosmeticRow {
  id: string;
  name: string;
  kind: string;
  description: string;
  price_stars: number;
  premium_only: number;
  active: number;
  sort: number;
}

function mapCosmetic(row: CosmeticRow): Cosmetic {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind as CosmeticKind,
    description: row.description,
    priceStars: row.price_stars,
    premiumOnly: row.premium_only === 1,
    active: row.active === 1,
    sort: row.sort,
  };
}

function isCosmeticKind(value: string): value is CosmeticKind {
  return (COSMETIC_KINDS as string[]).includes(value);
}

export function listCosmetics(includeInactive = false): Cosmetic[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM cosmetics ${includeInactive ? '' : 'WHERE active = 1'}
       ORDER BY sort, price_stars, name`,
    )
    .all() as unknown as CosmeticRow[];
  return rows.map(mapCosmetic);
}

export function getCosmetic(id: string): Cosmetic | null {
  const row = getDb()
    .prepare('SELECT * FROM cosmetics WHERE id = ?')
    .get(id) as CosmeticRow | undefined;
  return row ? mapCosmetic(row) : null;
}

export interface CosmeticInput {
  id: string;
  name: string;
  kind: CosmeticKind;
  description?: string;
  priceStars: number;
  premiumOnly?: boolean;
  active?: boolean;
  sort?: number;
}

export function saveCosmetic(input: CosmeticInput): Cosmetic | null {
  const id = input.id.trim();
  const name = input.name.trim();
  if (!id || !name || !isCosmeticKind(input.kind)) return null;
  const priceStars = Math.max(0, Math.min(100_000, Math.trunc(input.priceStars)));
  getDb()
    .prepare(
      `INSERT INTO cosmetics
        (id, name, kind, description, price_stars, premium_only, active, sort)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         kind = excluded.kind,
         description = excluded.description,
         price_stars = excluded.price_stars,
         premium_only = excluded.premium_only,
         active = excluded.active,
         sort = excluded.sort`,
    )
    .run(
      id,
      name,
      input.kind,
      (input.description ?? '').slice(0, 500),
      priceStars,
      input.premiumOnly ? 1 : 0,
      input.active === false ? 0 : 1,
      Math.trunc(input.sort ?? 100),
    );
  return getCosmetic(id);
}

export function setCosmeticActive(id: string, active: boolean): boolean {
  const info = getDb()
    .prepare('UPDATE cosmetics SET active = ? WHERE id = ?')
    .run(active ? 1 : 0, id);
  return info.changes > 0;
}

/* ------------------------------------------------------------------ */
/* Платежи и права                                                     */
/* ------------------------------------------------------------------ */

export type PaymentProvider = 'stars' | 'manual' | 'donate';
export type PaymentKind = 'premium' | 'cosmetic' | 'donation';
export type PaymentStatus = 'paid' | 'refunded' | 'failed';
export type EntitlementSource = 'stars' | 'manual' | 'promo';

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

interface PaymentRow {
  id: number;
  player_id: number | null;
  player_name: string | null;
  provider: string;
  kind: string;
  item_id: string | null;
  stars: number;
  status: string;
  telegram_payment_charge_id: string | null;
  payload: string | null;
  note: string | null;
  created_at: string;
  refunded_at: string | null;
}

function mapPayment(row: PaymentRow): Payment {
  return {
    id: row.id,
    playerId: row.player_id,
    playerName: row.player_name,
    provider: row.provider as PaymentProvider,
    kind: row.kind as PaymentKind,
    itemId: row.item_id,
    stars: row.stars,
    status: row.status as PaymentStatus,
    telegramPaymentChargeId: row.telegram_payment_charge_id,
    payload: row.payload,
    note: row.note,
    createdAt: row.created_at,
    refundedAt: row.refunded_at,
  };
}

export function recordPayment(input: {
  playerId: number | null;
  provider?: PaymentProvider;
  kind: PaymentKind;
  itemId?: string | null;
  stars: number;
  status?: PaymentStatus;
  telegramPaymentChargeId?: string | null;
  providerPaymentChargeId?: string | null;
  payload?: string | null;
  note?: string | null;
}): Payment {
  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO payments
        (player_id, provider, kind, item_id, stars, status,
         telegram_payment_charge_id, provider_payment_charge_id, payload, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.playerId,
      input.provider ?? 'stars',
      input.kind,
      input.itemId ?? null,
      Math.max(0, Math.trunc(input.stars)),
      input.status ?? 'paid',
      input.telegramPaymentChargeId ?? null,
      input.providerPaymentChargeId ?? null,
      input.payload ?? null,
      input.note ?? null,
      nowIso(),
    );
  return getPayment(Number(info.lastInsertRowid))!;
}

export function getPayment(id: number): Payment | null {
  const row = getDb()
    .prepare(
      `SELECT p.*, c.name AS player_name
       FROM payments p
       LEFT JOIN characters c ON c.player_id = p.player_id
       WHERE p.id = ?`,
    )
    .get(id) as PaymentRow | undefined;
  return row ? mapPayment(row) : null;
}

export function listPayments(
  options: { limit?: number; playerId?: number; status?: PaymentStatus } = {},
): Payment[] {
  const limit = Math.min(200, Math.max(1, options.limit ?? 50));
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (options.playerId !== undefined) {
    where.push('p.player_id = ?');
    params.push(options.playerId);
  }
  if (options.status) {
    where.push('p.status = ?');
    params.push(options.status);
  }
  const rows = getDb()
    .prepare(
      `SELECT p.*, c.name AS player_name
       FROM payments p
       LEFT JOIN characters c ON c.player_id = p.player_id
       ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT ?`,
    )
    .all(...params, limit) as unknown as PaymentRow[];
  return rows.map(mapPayment);
}

export interface Entitlement {
  id: number;
  playerId: number;
  playerName: string | null;
  kind: 'cosmetic' | 'premium';
  itemId: string | null;
  name: string | null;
  source: EntitlementSource;
  paymentId: number | null;
  equipped: boolean;
  grantedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
}

interface EntitlementRow {
  id: number;
  player_id: number;
  player_name: string | null;
  kind: string;
  item_id: string | null;
  item_name: string | null;
  source: string;
  payment_id: number | null;
  equipped: number;
  granted_at: string;
  expires_at: string | null;
  revoked_at: string | null;
}

function mapEntitlement(row: EntitlementRow): Entitlement {
  return {
    id: row.id,
    playerId: row.player_id,
    playerName: row.player_name,
    kind: row.kind === 'premium' ? 'premium' : 'cosmetic',
    itemId: row.item_id,
    name: row.item_name,
    source: row.source as EntitlementSource,
    paymentId: row.payment_id,
    equipped: row.equipped === 1,
    grantedAt: row.granted_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
  };
}

function activeEntitlementClause(alias = 'e'): string {
  return `${alias}.revoked_at IS NULL AND (${alias}.expires_at IS NULL OR ${alias}.expires_at > '${nowIso()}')`;
}

export function listEntitlements(
  options: { playerId?: number; limit?: number; includeRevoked?: boolean } = {},
): Entitlement[] {
  const limit = Math.min(200, Math.max(1, options.limit ?? 100));
  const where: string[] = [];
  const params: number[] = [];
  if (options.playerId !== undefined) {
    where.push('e.player_id = ?');
    params.push(options.playerId);
  }
  if (!options.includeRevoked) {
    where.push('e.revoked_at IS NULL');
  }
  const rows = getDb()
    .prepare(
      `SELECT e.*, c.name AS player_name, co.name AS item_name
       FROM entitlements e
       LEFT JOIN characters c ON c.player_id = e.player_id
       LEFT JOIN cosmetics co ON co.id = e.item_id
       ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY e.granted_at DESC, e.id DESC
       LIMIT ?`,
    )
    .all(...params, limit) as unknown as EntitlementRow[];
  return rows.map(mapEntitlement);
}

export function getActiveEntitlements(playerId: number): Entitlement[] {
  const rows = getDb()
    .prepare(
      `SELECT e.*, c.name AS player_name, co.name AS item_name
       FROM entitlements e
       LEFT JOIN characters c ON c.player_id = e.player_id
       LEFT JOIN cosmetics co ON co.id = e.item_id
       WHERE e.player_id = ? AND ${activeEntitlementClause('e')}
       ORDER BY e.granted_at DESC, e.id DESC`,
    )
    .all(playerId) as unknown as EntitlementRow[];
  return rows.map(mapEntitlement);
}

export function ownsCosmetic(playerId: number, cosmeticId: string): boolean {
  const row = getDb()
    .prepare(
      `SELECT 1 FROM entitlements
       WHERE player_id = ? AND kind = 'cosmetic' AND item_id = ?
         AND revoked_at IS NULL
         AND (expires_at IS NULL OR expires_at > ?)
       LIMIT 1`,
    )
    .get(playerId, cosmeticId, nowIso());
  return Boolean(row);
}

export function grantCosmetic(
  playerId: number,
  cosmeticId: string,
  source: EntitlementSource = 'manual',
  paymentId: number | null = null,
): Entitlement | null {
  const cosmetic = getCosmetic(cosmeticId);
  if (!cosmetic) return null;
  if (ownsCosmetic(playerId, cosmeticId)) {
    const existing = getDb()
      .prepare(
        `SELECT e.*, c.name AS player_name, co.name AS item_name
         FROM entitlements e
         LEFT JOIN characters c ON c.player_id = e.player_id
         LEFT JOIN cosmetics co ON co.id = e.item_id
         WHERE e.player_id = ? AND e.kind = 'cosmetic' AND e.item_id = ?
           AND e.revoked_at IS NULL
         ORDER BY e.id DESC LIMIT 1`,
      )
      .get(playerId, cosmeticId) as EntitlementRow | undefined;
    return existing ? mapEntitlement(existing) : null;
  }
  const info = getDb()
    .prepare(
      `INSERT INTO entitlements
        (player_id, kind, item_id, source, payment_id, equipped, granted_at)
       VALUES (?, 'cosmetic', ?, ?, ?, 0, ?)`,
    )
    .run(playerId, cosmeticId, source, paymentId, nowIso());
  const row = getDb()
    .prepare(
      `SELECT e.*, c.name AS player_name, co.name AS item_name
       FROM entitlements e
       LEFT JOIN characters c ON c.player_id = e.player_id
       LEFT JOIN cosmetics co ON co.id = e.item_id
       WHERE e.id = ?`,
    )
    .get(Number(info.lastInsertRowid)) as unknown as EntitlementRow;
  const character = getCharacter(playerId);
  logActivity(
    playerId,
    'cosmetic_grant',
    `${character?.name ?? 'Игрок'} получил(а) косметику «${cosmetic.name}»`,
    { cosmeticId, source },
  );
  return mapEntitlement(row);
}

export type EquipResult =
  | { ok: true; entitlement: Entitlement; cosmetic: Cosmetic }
  | { ok: false; error: string };

export function equipCosmetic(playerId: number, cosmeticId: string): EquipResult {
  const cosmetic = getCosmetic(cosmeticId);
  if (!cosmetic) return { ok: false, error: 'Такой косметики нет.' };
  if (!cosmetic.active) return { ok: false, error: 'Эта косметика снята с продажи.' };
  if (!ownsCosmetic(playerId, cosmeticId)) {
    return { ok: false, error: 'Сначала приобрети эту косметику: /shop' };
  }
  const db = getDb();
  db.prepare(
    `UPDATE entitlements SET equipped = 0
     WHERE player_id = ? AND kind = 'cosmetic' AND revoked_at IS NULL
       AND item_id IN (SELECT id FROM cosmetics WHERE kind = ?)`,
  ).run(playerId, cosmetic.kind);
  db.prepare(
    `UPDATE entitlements SET equipped = 1
     WHERE player_id = ? AND kind = 'cosmetic' AND item_id = ? AND revoked_at IS NULL`,
  ).run(playerId, cosmeticId);
  const entitlement = getActiveEntitlements(playerId).find(
    (item) => item.itemId === cosmeticId,
  );
  if (!entitlement) return { ok: false, error: 'Не удалось надеть косметику.' };
  return { ok: true, entitlement: { ...entitlement, equipped: true }, cosmetic };
}

export function unequipCosmetic(playerId: number, kind: CosmeticKind): boolean {
  const info = getDb()
    .prepare(
      `UPDATE entitlements SET equipped = 0
       WHERE player_id = ? AND kind = 'cosmetic' AND revoked_at IS NULL
         AND item_id IN (SELECT id FROM cosmetics WHERE kind = ?)`,
    )
    .run(playerId, kind);
  return info.changes > 0;
}

export type EquippedCosmetics = Partial<Record<CosmeticKind, Cosmetic>>;

export function getEquippedCosmetics(playerId: number): EquippedCosmetics {
  const rows = getDb()
    .prepare(
      `SELECT co.*
       FROM entitlements e
       JOIN cosmetics co ON co.id = e.item_id
       WHERE e.player_id = ? AND e.kind = 'cosmetic' AND e.equipped = 1
         AND e.revoked_at IS NULL
         AND (e.expires_at IS NULL OR e.expires_at > ?)`,
    )
    .all(playerId, nowIso()) as unknown as CosmeticRow[];
  const result: EquippedCosmetics = {};
  for (const row of rows) result[row.kind as CosmeticKind] = mapCosmetic(row);
  return result;
}

export function revokeEntitlement(id: number): boolean {
  const info = getDb()
    .prepare(
      'UPDATE entitlements SET revoked_at = ?, equipped = 0 WHERE id = ? AND revoked_at IS NULL',
    )
    .run(nowIso(), id);
  return info.changes > 0;
}

export function refundPayment(id: number, note?: string): boolean {
  const db = getDb();
  const payment = getPayment(id);
  if (!payment || payment.status !== 'paid') return false;
  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE payments SET status = 'refunded', refunded_at = ?, note = COALESCE(?, note) WHERE id = ?`,
    ).run(nowIso(), note?.slice(0, 500) ?? null, id);
    db.prepare(
      'UPDATE entitlements SET revoked_at = ?, equipped = 0 WHERE payment_id = ? AND revoked_at IS NULL',
    ).run(nowIso(), id);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* Premium                                                             */
/* ------------------------------------------------------------------ */

export interface PremiumInfo {
  active: boolean;
  until: string | null;
  daysLeft: number;
}

export function getPremiumInfo(playerId: number): PremiumInfo {
  const row = getDb()
    .prepare('SELECT premium, premium_until FROM players WHERE id = ?')
    .get(playerId) as
    | { premium: number; premium_until: string | null }
    | undefined;
  if (!row || row.premium !== 1) {
    return { active: false, until: null, daysLeft: 0 };
  }
  if (!row.premium_until) {
    return { active: true, until: null, daysLeft: 0 };
  }
  const active = row.premium_until > nowIso();
  const daysLeft = active
    ? Math.max(
        0,
        Math.ceil(
          (new Date(row.premium_until).getTime() - Date.now()) /
            (24 * 60 * 60 * 1000),
        ),
      )
    : 0;
  return { active, until: row.premium_until, daysLeft };
}

export function grantPremium(
  playerId: number,
  days: number,
  source: EntitlementSource = 'manual',
  paymentId: number | null = null,
): PremiumInfo {
  const info = getPremiumInfo(playerId);
  const base =
    info.active && info.until ? new Date(info.until).getTime() : Date.now();
  const until = new Date(base + Math.max(1, days) * 24 * 60 * 60 * 1000);
  const db = getDb();
  db.exec('BEGIN');
  try {
    db.prepare(
      'UPDATE players SET premium = 1, premium_until = ? WHERE id = ?',
    ).run(until.toISOString(), playerId);
    db.prepare(
      `INSERT INTO entitlements
        (player_id, kind, item_id, source, payment_id, equipped, granted_at, expires_at)
       VALUES (?, 'premium', NULL, ?, ?, 0, ?, ?)`,
    ).run(playerId, source, paymentId, nowIso(), until.toISOString());
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  const character = getCharacter(playerId);
  logActivity(
    playerId,
    'premium_grant',
    `${character?.name ?? 'Игрок'} получил(а) Premium на ${days} дн.`,
    { days, source, until: until.toISOString() },
  );
  return getPremiumInfo(playerId);
}

export function revokePremium(playerId: number): void {
  const db = getDb();
  db.exec('BEGIN');
  try {
    db.prepare(
      'UPDATE players SET premium = 0, premium_until = NULL WHERE id = ?',
    ).run(playerId);
    db.prepare(
      `UPDATE entitlements SET revoked_at = ?
       WHERE player_id = ? AND kind = 'premium' AND revoked_at IS NULL`,
    ).run(nowIso(), playerId);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export type DailyBonusResult =
  | { ok: true; gold: number; premium: true }
  | { ok: false; error: string; remainingMs?: number };

export function claimDailyBonus(playerId: number): DailyBonusResult {
  const premium = getPremiumInfo(playerId);
  if (!premium.active) {
    return { ok: false, error: 'Ежедневный бонус доступен только с Premium.' };
  }
  const remaining = cooldownRemainingMs(playerId, 'daily');
  if (remaining > 0) {
    const hours = Math.floor(remaining / (60 * 60 * 1000));
    const minutes = Math.ceil((remaining % (60 * 60 * 1000)) / (60 * 1000));
    return {
      ok: false,
      error: `Бонус уже получен. Следующий через ${hours} ч ${minutes} мин.`,
      remainingMs: remaining,
    };
  }
  const settings = getGameSettings();
  const gold = Math.max(0, Math.trunc(settings.premiumDailyGold));
  if (gold > 0) grantGold(playerId, gold);
  startCooldown(playerId, 'daily', 20 * 60 * 60);
  const character = getCharacter(playerId);
  logActivity(
    playerId,
    'daily_bonus',
    `${character?.name ?? 'Игрок'} получил(а) ежедневный Premium-бонус: ${gold} золота`,
    { gold },
  );
  return { ok: true, gold, premium: true };
}

/* ------------------------------------------------------------------ */
/* Сводка для админки                                                  */
/* ------------------------------------------------------------------ */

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

export function getMonetizationSummary(): MonetizationSummary {
  const db = getDb();
  const revenue = db
    .prepare(
      `SELECT COALESCE(SUM(stars), 0) AS value FROM payments WHERE status = 'paid'`,
    )
    .get() as { value: number };
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const revenue30 = db
    .prepare(
      `SELECT COALESCE(SUM(stars), 0) AS value FROM payments
       WHERE status = 'paid' AND created_at >= ?`,
    )
    .get(since) as { value: number };
  const paid = db
    .prepare("SELECT COUNT(*) AS value FROM payments WHERE status = 'paid'")
    .get() as { value: number };
  const refunded = db
    .prepare("SELECT COUNT(*) AS value FROM payments WHERE status = 'refunded'")
    .get() as { value: number };
  const premium = db
    .prepare(
      `SELECT COUNT(*) AS value FROM players
       WHERE premium = 1 AND (premium_until IS NULL OR premium_until > ?)`,
    )
    .get(nowIso()) as { value: number };
  const sold = db
    .prepare(
      `SELECT COUNT(*) AS value FROM entitlements
       WHERE kind = 'cosmetic' AND revoked_at IS NULL`,
    )
    .get() as { value: number };

  return {
    revenueStars: revenue.value,
    revenueStars30d: revenue30.value,
    paidCount: paid.value,
    refundedCount: refunded.value,
    premiumActive: premium.value,
    cosmeticsSold: sold.value,
    cosmetics: listCosmetics(true),
    payments: listPayments({ limit: 50 }),
    entitlements: listEntitlements({ limit: 80 }),
  };
}

/* ------------------------------------------------------------------ */
/* Покупки из бота                                                     */
/* ------------------------------------------------------------------ */

export type CosmeticPurchaseResult =
  | { ok: true; payment: Payment; entitlement: Entitlement; cosmetic: Cosmetic }
  | { ok: false; error: string };

export function purchaseCosmeticWithStars(
  playerId: number,
  cosmeticId: string,
  options: {
    chargeId?: string | null;
    payload?: string | null;
    stars?: number;
  } = {},
): CosmeticPurchaseResult {
  const cosmetic = getCosmetic(cosmeticId);
  if (!cosmetic) return { ok: false, error: 'Такой косметики нет.' };
  if (!cosmetic.active) return { ok: false, error: 'Косметика снята с продажи.' };
  if (ownsCosmetic(playerId, cosmeticId)) {
    return { ok: false, error: 'У тебя уже есть эта косметика.' };
  }
  if (cosmetic.premiumOnly && !getPremiumInfo(playerId).active) {
    return { ok: false, error: 'Эта косметика доступна только с Premium.' };
  }
  const payment = recordPayment({
    playerId,
    provider: 'stars',
    kind: 'cosmetic',
    itemId: cosmeticId,
    stars:
      options.stars !== undefined
        ? Math.max(0, Math.trunc(options.stars))
        : cosmetic.priceStars,
    telegramPaymentChargeId: options.chargeId ?? null,
    payload: options.payload ?? null,
  });
  const entitlement = grantCosmetic(playerId, cosmeticId, 'stars', payment.id);
  if (!entitlement) return { ok: false, error: 'Не удалось выдать косметику.' };
  return { ok: true, payment, entitlement, cosmetic };
}

export function purchasePremiumWithStars(
  playerId: number,
  options: {
    chargeId?: string | null;
    payload?: string | null;
    stars?: number;
  } = {},
): { payment: Payment; premium: PremiumInfo; days: number } {
  const settings = getGameSettings();
  const days = Math.max(1, Math.trunc(settings.premiumDays));
  const payment = recordPayment({
    playerId,
    provider: 'stars',
    kind: 'premium',
    stars:
      options.stars !== undefined
        ? Math.max(0, Math.trunc(options.stars))
        : Math.max(0, Math.trunc(settings.premiumStars)),
    telegramPaymentChargeId: options.chargeId ?? null,
    payload: options.payload ?? null,
  });
  const premium = grantPremium(playerId, days, 'stars', payment.id);
  return { payment, premium, days };
}
