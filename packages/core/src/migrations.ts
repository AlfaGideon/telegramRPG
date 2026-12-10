import type { DatabaseSync } from 'node:sqlite';

const migrations: string[] = [
  `
  CREATE TABLE IF NOT EXISTS players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_id TEXT NOT NULL UNIQUE,
    username TEXT,
    display_name TEXT,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    banned INTEGER NOT NULL DEFAULT 0,
    ban_reason TEXT
  );

  CREATE TABLE IF NOT EXISTS characters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id INTEGER NOT NULL UNIQUE REFERENCES players(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    race TEXT NOT NULL,
    class TEXT NOT NULL,
    level INTEGER NOT NULL DEFAULT 1,
    xp INTEGER NOT NULL DEFAULT 0,
    gold INTEGER NOT NULL DEFAULT 0,
    location_id TEXT NOT NULL DEFAULT 'prologue/village',
    hp INTEGER NOT NULL DEFAULT 100,
    max_hp INTEGER NOT NULL DEFAULT 100,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS character_stats (
    character_id INTEGER PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
    strength INTEGER NOT NULL DEFAULT 5,
    agility INTEGER NOT NULL DEFAULT 5,
    intellect INTEGER NOT NULL DEFAULT 5,
    vitality INTEGER NOT NULL DEFAULT 5,
    luck INTEGER NOT NULL DEFAULT 5
  );

  CREATE TABLE IF NOT EXISTS flags (
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (player_id, key)
  );

  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    rarity TEXT NOT NULL DEFAULT 'common',
    description TEXT
  );

  CREATE TABLE IF NOT EXISTS inventory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL REFERENCES items(id),
    qty INTEGER NOT NULL DEFAULT 1,
    equipped INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id INTEGER,
    type TEXT NOT NULL,
    message TEXT NOT NULL,
    data_json TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log(created_at);

  CREATE TABLE IF NOT EXISTS admin_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    totp_secret TEXT,
    created_at TEXT NOT NULL,
    last_login_at TEXT
  );

  CREATE TABLE IF NOT EXISTS admin_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    csrf TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON admin_sessions(expires_at);

  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    details_json TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS world_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  `,
  `
  ALTER TABLE players ADD COLUMN premium INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE players ADD COLUMN premium_until TEXT;
  ALTER TABLE players ADD COLUMN notes TEXT;

  CREATE INDEX IF NOT EXISTS idx_players_last_seen ON players(last_seen_at);
  CREATE INDEX IF NOT EXISTS idx_players_created ON players(created_at);
  CREATE INDEX IF NOT EXISTS idx_characters_level ON characters(level);
  CREATE INDEX IF NOT EXISTS idx_inventory_character ON inventory(character_id);

  CREATE TABLE IF NOT EXISTS world_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'event',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_world_events_created ON world_events(created_at);

  INSERT OR IGNORE INTO items (id, name, rarity, description) VALUES
    ('weapon/rusty_sword', 'Ржавый меч', 'common', 'Помнит больше боёв, чем ты.'),
    ('weapon/dawn_blade', 'Клинок рассвета', 'rare', 'Тёплый свет на лезвии не гаснет даже в подземельях.'),
    ('armor/leather_vest', 'Кожаный жилет', 'common', 'Пахнет дёгтем и дорогой.'),
    ('armor/wanderer_cloak', 'Мантия странника', 'uncommon', 'Пахнет дорожной пылью и дождём.'),
    ('potion/heal_small', 'Зелье лечения', 'common', 'Возвращает 40 HP.'),
    ('ring/moon_ring', 'Кольцо луны', 'epic', 'Показывает путь в темноте.'),
    ('trinket/old_coin', 'Старая монета', 'common', 'На одной стороне — корона, на другой — трещина.'),
    ('material/glow_herb', 'Светящаяся трава', 'common', 'Слабо мерцает в темноте.');
  `,
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const rows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{
    version: number;
  }>;
  const applied = new Set(rows.map((row) => row.version));

  for (let index = 0; index < migrations.length; index += 1) {
    const version = index + 1;
    if (applied.has(version)) continue;

    db.exec('BEGIN');
    try {
      db.exec(migrations[index]);
      db.prepare(
        'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
      ).run(version, new Date().toISOString());
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}
