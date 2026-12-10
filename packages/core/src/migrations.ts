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
  `
  CREATE TABLE IF NOT EXISTS locations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT 'Эльдория',
    description TEXT NOT NULL,
    min_level INTEGER NOT NULL DEFAULT 1,
    pvp INTEGER NOT NULL DEFAULT 0,
    safe INTEGER NOT NULL DEFAULT 1,
    exits_json TEXT NOT NULL DEFAULT '[]',
    sort INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    channel TEXT NOT NULL DEFAULT 'local',
    location_id TEXT,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_chat_created ON chat_messages(created_at);
  CREATE INDEX IF NOT EXISTS idx_chat_location ON chat_messages(location_id, created_at);

  CREATE TABLE IF NOT EXISTS guilds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    tag TEXT NOT NULL UNIQUE COLLATE NOCASE,
    leader_player_id INTEGER NOT NULL REFERENCES players(id),
    description TEXT,
    bank_gold INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS guild_members (
    guild_id INTEGER NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
    player_id INTEGER NOT NULL UNIQUE REFERENCES players(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member',
    joined_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, player_id)
  );

  CREATE TABLE IF NOT EXISTS market_listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL REFERENCES items(id),
    qty INTEGER NOT NULL,
    price INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    buyer_player_id INTEGER,
    created_at TEXT NOT NULL,
    sold_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_market_status ON market_listings(status, created_at);

  CREATE TABLE IF NOT EXISTS market_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id TEXT NOT NULL,
    qty INTEGER NOT NULL,
    price INTEGER NOT NULL,
    tax INTEGER NOT NULL DEFAULT 0,
    seller_player_id INTEGER,
    buyer_player_id INTEGER,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pvp_ratings (
    player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL DEFAULT 1000,
    wins INTEGER NOT NULL DEFAULT 0,
    losses INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS battles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    attacker_player_id INTEGER NOT NULL,
    defender_player_id INTEGER NOT NULL,
    winner_player_id INTEGER NOT NULL,
    rounds INTEGER NOT NULL,
    log_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_battles_created ON battles(created_at);

  CREATE TABLE IF NOT EXISTS cooldowns (
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    until_at TEXT NOT NULL,
    PRIMARY KEY (player_id, key)
  );

  INSERT OR IGNORE INTO locations
    (id, name, region, description, min_level, pvp, safe, exits_json, sort) VALUES
    ('prologue/village', 'Деревня Эльдория', 'Приграничье',
     'Деревня, которая так и не научилась спать спокойно. Пахнет дымом и мокрой соломой.', 1, 0, 1,
     '["eldoria/square"]', 10),
    ('eldoria/square', 'Площадь Эльдории', 'Эльдория',
     'Сердце города: доска объявлений, фонтан без воды и стража, которая слишком внимательно смотрит.', 1, 0, 1,
     '["prologue/village","eldoria/temple","eldoria/forge","road/north","capital/gate"]', 20),
    ('eldoria/temple', 'Заколоченный храм', 'Эльдория',
     'Ладан, холодный камень и икона с выжженным лицом. Здесь лечат — и здесь помнят.', 1, 0, 1,
     '["eldoria/square"]', 30),
    ('eldoria/forge', 'Кузница', 'Эльдория',
     'Жар, сажа и молот, который не спрашивает, зачем тебе клинок.', 1, 0, 1,
     '["eldoria/square"]', 40),
    ('road/north', 'Северный тракт', 'Тракт',
     'Дорога в столицу. На обочинах — свежие кресты, у крестов — свежие вороны.', 1, 1, 0,
     '["eldoria/square","forest/whisper","ruins/ash","capital/gate"]', 50),
    ('forest/whisper', 'Шепчущий лес', 'Приграничье',
     'Лес, который повторяет твои слова чужим голосом. Здесь легко заблудиться и легко стать добычей.', 2, 1, 0,
     '["road/north","ruins/ash"]', 60),
    ('ruins/ash', 'Пепельные руины', 'Пепельные земли',
     'Остатки крепости, сгоревшей вместе с гарнизоном. Ветер носит пепел, как снег.', 3, 1, 0,
     '["road/north","forest/whisper"]', 70),
    ('capital/gate', 'Ворота столицы', 'Столица',
     'Стены выше облаков, а стража молчит так, будто уже знает твоё имя.', 4, 0, 1,
     '["road/north","eldoria/square"]', 80),
    ('arena', 'Арена', 'Эльдория',
     'Круг песка, трибуны и правила, которые действуют только внутри круга.', 2, 1, 0,
     '["eldoria/square"]', 90);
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
