import { getDb, logActivity, nowIso } from '../packages/core/src/index';

const db = getDb();
const now = Date.now();
const ago = (ms: number) => new Date(now - ms).toISOString();
const min = 60 * 1000;
const hour = 60 * min;
const day = 24 * hour;

const items = [
  ['weapon/dawn_blade', 'Клинок рассвета', 'rare', 'Тёплый свет на лезвии не гаснет даже в подземельях.'],
  ['potion/heal_small', 'Зелье лечения', 'common', 'Возвращает 40 HP.'],
  ['armor/wanderer_cloak', 'Мантия странника', 'uncommon', 'Пахнет дорожной пылью и дождём.'],
  ['ring/moon_ring', 'Кольцо луны', 'epic', 'Показывает путь в темноте.'],
  ['material/glow_herb', 'Светящаяся трава', 'common', 'Слабо мерцает в темноте.'],
];

const insertItem = db.prepare(
  'INSERT OR IGNORE INTO items (id, name, rarity, description) VALUES (?, ?, ?, ?)',
);
for (const item of items) insertItem.run(...item);

interface Demo {
  telegramId: string;
  username: string;
  displayName: string;
  name: string;
  race: string;
  className: string;
  level: number;
  xp: number;
  gold: number;
  location: string;
  lastSeen: string;
  banned?: number;
  banReason?: string | null;
  stats: [number, number, number, number, number];
  flags: Array<[string, string]>;
  inventory: Array<[string, number, number]>;
  events: Array<[string, string, number]>;
}

const demos: Demo[] = [
  {
    telegramId: 'demo:1001',
    username: 'ariel_star',
    displayName: 'Ариэль',
    name: 'Ариэль',
    race: 'Эльф',
    className: 'Маг',
    level: 12,
    xp: 4200,
    gold: 1840,
    location: 'chapter1/eldoria_square',
    lastSeen: ago(1 * min),
    stats: [4, 9, 16, 7, 11],
    flags: [
      ['met_guard', 'true'],
      ['saved_village', 'true'],
      ['faction', 'observatory'],
    ],
    inventory: [
      ['weapon/dawn_blade', 1, 0],
      ['potion/heal_small', 4, 0],
      ['armor/wanderer_cloak', 1, 1],
    ],
    events: [
      ['session', 'Ариэль вошла в Эльдорию', 2 * min],
      ['scene', 'Прочитала предупреждение на воротах', 90 * 1000],
      ['trade', 'Купила 2 зелья лечения у травницы', 40 * 1000],
    ],
  },
  {
    telegramId: 'demo:1002',
    username: 'kai_blade',
    displayName: 'Кай',
    name: 'Кай',
    race: 'Человек',
    className: 'Рыцарь',
    level: 9,
    xp: 2300,
    gold: 920,
    location: 'chapter1/forest_edge',
    lastSeen: ago(3 * min),
    stats: [14, 8, 5, 13, 7],
    flags: [
      ['met_guard', 'true'],
      ['saved_village', 'false'],
    ],
    inventory: [
      ['potion/heal_small', 2, 0],
      ['armor/wanderer_cloak', 1, 1],
    ],
    events: [
      ['combat', 'Кай победил гоблина-разведчика', 6 * min],
      ['scene', 'Выбрал путь через тёмный лес', 5 * min],
    ],
  },
  {
    telegramId: 'demo:1003',
    username: 'lira_shadow',
    displayName: 'Лира',
    name: 'Лира',
    race: 'Зверолюд',
    className: 'Разбойник',
    level: 15,
    xp: 7100,
    gold: 3100,
    location: 'chapter2/ruins_gate',
    lastSeen: ago(3 * hour),
    stats: [9, 17, 7, 9, 13],
    flags: [
      ['shadow_pact', 'true'],
      ['met_guard', 'true'],
    ],
    inventory: [
      ['ring/moon_ring', 1, 1],
      ['potion/heal_small', 1, 0],
      ['material/glow_herb', 6, 0],
    ],
    events: [
      ['quest', 'Взяла контракт на «тихое» дело', 3 * hour],
      ['combat', 'Ушла из боя с волчьей стаей', 3 * hour + 5 * min],
    ],
  },
  {
    telegramId: 'demo:1004',
    username: 'thorn_hammer',
    displayName: 'Торн',
    name: 'Торн',
    race: 'Дварф',
    className: 'Жрец',
    level: 7,
    xp: 1200,
    gold: 130,
    location: 'prologue/village',
    lastSeen: ago(2 * day),
    banned: 1,
    banReason: 'Оскорбления в общем чате',
    stats: [11, 6, 9, 14, 5],
    flags: [['met_guard', 'true']],
    inventory: [['potion/heal_small', 3, 0]],
    events: [
      ['moderation', 'Торн получил мут на 24 часа', 2 * day],
      ['death', 'Погиб в шахте и возродился в храме', 2 * day + hour],
    ],
  },
  {
    telegramId: 'demo:1005',
    username: 'selene_moon',
    displayName: 'Селена',
    name: 'Селена',
    race: 'Эльф',
    className: 'Разбойник',
    level: 18,
    xp: 11200,
    gold: 5400,
    location: 'chapter2/ruins_gate',
    lastSeen: ago(4 * min),
    stats: [10, 18, 11, 10, 16],
    flags: [
      ['found_ruins', 'true'],
      ['betrayed_ally', 'true'],
      ['met_guard', 'true'],
    ],
    inventory: [
      ['weapon/dawn_blade', 1, 1],
      ['ring/moon_ring', 1, 0],
      ['potion/heal_small', 6, 0],
    ],
    events: [
      ['quest', 'Завершила главу 2: «Цена союзников»', 10 * min],
      ['combat', 'Победила стража руин', 12 * min],
      ['scene', 'Сделала выбор, о котором пожалеет', 15 * min],
    ],
  },
  {
    telegramId: 'demo:1006',
    username: 'ray_spark',
    displayName: 'Рэй',
    name: 'Рэй',
    race: 'Человек',
    className: 'Маг',
    level: 4,
    xp: 320,
    gold: 75,
    location: 'prologue/village',
    lastSeen: ago(1 * day),
    stats: [5, 7, 12, 6, 6],
    flags: [],
    inventory: [['potion/heal_small', 1, 0]],
    events: [['session', 'Рэй прошёл пролог', 1 * day]],
  },
];

const insertPlayer = db.prepare(
  `INSERT INTO players
   (telegram_id, username, display_name, created_at, last_seen_at, banned, ban_reason)
   VALUES (?, ?, ?, ?, ?, ?, ?)`,
);
const insertCharacter = db.prepare(
  `INSERT INTO characters
   (player_id, name, race, class, level, xp, gold, location_id, hp, max_hp, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);
const insertStats = db.prepare(
  `INSERT INTO character_stats
   (character_id, strength, agility, intellect, vitality, luck)
   VALUES (?, ?, ?, ?, ?, ?)`,
);
const insertFlag = db.prepare(
  `INSERT OR REPLACE INTO flags (player_id, key, value, updated_at)
   VALUES (?, ?, ?, ?)`,
);
const insertInventory = db.prepare(
  `INSERT INTO inventory (character_id, item_id, qty, equipped)
   VALUES (?, ?, ?, ?)`,
);

let created = 0;

for (const demo of demos) {
  const existing = db
    .prepare('SELECT id FROM players WHERE telegram_id = ?')
    .get(demo.telegramId) as { id: number } | undefined;
  if (existing) continue;

  const playerInfo = insertPlayer.run(
    demo.telegramId,
    demo.username,
    demo.displayName,
    ago(3 * day),
    demo.lastSeen,
    demo.banned ?? 0,
    demo.banReason ?? null,
  );
  const playerId = Number(playerInfo.lastInsertRowid);

  const characterInfo = insertCharacter.run(
    playerId,
    demo.name,
    demo.race,
    demo.className,
    demo.level,
    demo.xp,
    demo.gold,
    demo.location,
    100 + demo.level * 10,
    100 + demo.level * 10,
    ago(3 * day),
  );
  const characterId = Number(characterInfo.lastInsertRowid);

  insertStats.run(characterId, ...demo.stats);

  for (const [key, value] of demo.flags) {
    insertFlag.run(playerId, key, value, ago(day));
  }

  for (const [itemId, qty, equipped] of demo.inventory) {
    insertInventory.run(characterId, itemId, qty, equipped);
  }

  for (const [type, message, offset] of demo.events) {
    const createdAt = ago(offset);
    db.prepare(
      `INSERT INTO activity_log (player_id, type, message, created_at)
       VALUES (?, ?, ?, ?)`,
    ).run(playerId, type, message, createdAt);
  }

  created += 1;
}

db.prepare(
  `INSERT INTO world_state (key, value, updated_at)
   VALUES ('world_boss', ?, ?)
   ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
).run(
  JSON.stringify({
    name: "Древний дракон Ксар'Тул",
    hp: 64000,
    maxHp: 100000,
    spawnedAt: ago(2 * hour),
  }),
  nowIso(),
);

logActivity(null, 'seed', `Демо-данные загружены: ${created} новых игроков`);

console.log(`Демо-данные готовы. Добавлено игроков: ${created}.`);
