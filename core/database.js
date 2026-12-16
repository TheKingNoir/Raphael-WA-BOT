import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

const dbDir = path.join(process.cwd(), 'core', 'db');
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
const dbPath = path.join(dbDir, 'database.db');
const db = new Database(dbPath, { fileMustExist: false, timeout: 10000 });
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('cache_size = -65536');
db.pragma('busy_timeout = 5000');
db.pragma('temp_store = MEMORY');
db.pragma('mmap_size = 134217728');

const GLOBAL_CHAT_ID = '__global__';

// Campos de chat_users que ahora son GLOBALES (Economía + Gacha)
const GLOBAL_USER_FIELDS = new Set([
  'coins', 'bank', 'health', 'stamina', 'magic',
  'characters', 'inventory', 'weapons', 'tools',
  'favorite', 'lastrobwaifu', 'robVictims', 'lastRoll', 'lastClaim',
  'lastcrime', 'lastmine', 'lastinvoke', 'lastwork', 'lastslut',
  'laststeal', 'lasthunt', 'lastfish', 'lastcoffer', 'lastdungeon',
  'lastadventure', 'lastdaily', 'lastweekly', 'lastmonthly',
  'lastttt', 'lastcoinflip', 'lastppt', 'lastahorcado', 'lastmath',
  'lastApuesta', 'lastslot', 'lastroulette', 'lastriddle',
  'lastmovie', 'lasttrivia', 'lastflag'
]);

// Campos de chats que ahora son GLOBALES (HaremShop, regalos, intercambios)
const GLOBAL_CHAT_FIELDS = new Set([
  'sales', 'regalosPendientes', 'intercambios', 'timeTrade'
]);

// Unifica claves tipo "120363...@g.us__45" -> "45" para Gacha 100% global
function normalizeCharacterId(id) {
  if (id === null || id === undefined) return id;
  const str = String(id);
  const idx = str.indexOf('__');
  if (idx !== -1) {
    const prefix = str.slice(0, idx);
    if (prefix.includes('@') || prefix === GLOBAL_CHAT_ID) {
      return str.slice(idx + 2);
    }
  }
  return str;
}

const stmts = {};
function stmt(sql) {
  if (!stmts[sql]) stmts[sql] = db.prepare(sql);
  return stmts[sql];
}

class TtlCache {
  map = new Map();
  get(key) {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.ts > entry.ttl) { this.map.delete(key); return undefined; }
    return entry.data;
  }
  set(key, data, ttl) {
    this.map.set(key, { data, ts: Date.now(), ttl });
  }
  delete(key) { this.map.delete(key); }
  deletePrefix(prefix) {
    for (const k of this.map.keys()) if (k.startsWith(prefix)) this.map.delete(k);
  }
  clear() { this.map.clear(); }
  startGC(intervalMs = 180000) {
    const id = setInterval(() => {
      const now = Date.now();
      for (const [k, v] of this.map) if (now - v.ts > v.ttl) this.map.delete(k);
    }, intervalMs);
    id.unref();
    return id;
  }
}

const memCache = new TtlCache();
memCache.startGC();
const USER_CACHE_TTL = 900_000;
const CHAT_CACHE_TTL = 900_000;
const CHATUSER_CACHE_TTL = 900_000;
const SET_CACHE_TTL = 600_000;
const CHAR_CACHE_TTL = 900_000;
const STICKERPACK_CACHE_TTL = 900_000;
const dirtyRows = new Map();
const dirtyTables = {
  chatuser: { table: 'chat_users', keys: ['chat_id', 'user_id'] },
  user: { table: 'users', keys: ['id'] },
  chat: { table: 'chats', keys: ['id'] },
  set: { table: 'settings', keys: ['id'] }
};
const FLUSH_INTERVAL = 5_000;

function markDirty(kind, ids, fields) {
  const dirtyKey = `${kind}:${ids.join(':')}`;
  let row = dirtyRows.get(dirtyKey);
  if (!row) { row = { kind, ids, fields: {} }; dirtyRows.set(dirtyKey, row); }
  Object.assign(row.fields, fields);
  return dirtyKey;
}

function writeDirtyRow(row) {
  const info = dirtyTables[row.kind];
  const cols = Object.keys(row.fields);
  if (!cols.length) return;
  const setClause = cols.map(f => `${f} = ?`).join(', ');
  const vals = cols.map(f => row.fields[f]);
  const whereClause = info.keys.map(k => `${k} = ?`).join(' AND ');
  stmt(`UPDATE ${info.table} SET ${setClause} WHERE ${whereClause}`).run(...vals, ...row.ids);
}

export function flushDirty(dirtyKey) {
  if (dirtyKey) {
    const row = dirtyRows.get(dirtyKey);
    if (!row) return;
    dirtyRows.delete(dirtyKey);
    try { writeDirtyRow(row); } catch (e) { console.error('[flushDirty]', e); }
    return;
  }
  if (dirtyRows.size === 0) return;
  const rows = [...dirtyRows.values()];
  dirtyRows.clear();
  const runAll = db.transaction((batch) => { for (const row of batch) writeDirtyRow(row); });
  try { runAll(rows); } catch (e) { console.error('[flushDirty]', e); }
}

function flushDirtyKind(kind) {
  const rows = [];
  for (const [dirtyKey, row] of dirtyRows) {
    if (row.kind !== kind) continue;
    rows.push(row);
    dirtyRows.delete(dirtyKey);
  }
  if (!rows.length) return;
  const runAll = db.transaction((batch) => { for (const row of batch) writeDirtyRow(row); });
  try { runAll(rows); } catch (e) { console.error('[flushDirtyKind]', e); }
}

const flushInterval = setInterval(() => flushDirty(), FLUSH_INTERVAL);
if (typeof flushInterval?.unref === 'function') flushInterval.unref();
for (const ev of ['beforeExit', 'SIGINT', 'SIGTERM']) {
  process.on(ev, () => { try { flushDirty(); } catch {} });
}

function toStore(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'object') return JSON.stringify(val);
  if (typeof val === 'boolean') return val ? 1 : 0;
  return val;
}

function parseJSON(val, fallback) {
  if (val == null) return fallback;
  if (typeof val !== 'string') return val;
  try { return JSON.parse(val); } catch { return fallback; }
}

function parseChatUserRow(cu) {
  if (!cu) return cu;
  cu.characters = parseJSON(cu.characters, []);
  cu.stats = parseJSON(cu.stats, {});
  cu.warnings = parseJSON(cu.warnings, []);
  cu.inventory = parseJSON(cu.inventory, {});
  cu.weapons = parseJSON(cu.weapons, {});
  cu.tools = parseJSON(cu.tools, {});
  cu.robVictims = parseJSON(cu.robVictims, {});
  return cu;
}

export const defUser = {
  name: '',
  exp: 0,
  level: 0,
  usedcommands: 0,
  pasatiempo: '',
  description: '',
  marry: '',
  genre: '',
  birth: '',
  metadatos: null,
  metadatos2: null,
  minxp: 0,
  maxxp: 0,
  monthlyStreak: 0,
  lastMonthlyGlobal: 0,
  streak: 0,
  lastDailyGlobal: 0,
  weeklyStreak: 0,
  lastWeeklyGlobal: 0,
  jointime: 0,
  pendingInvites: '{}',
  reportCooldown: 0,
  sugCooldown: 0,
  pendingTickets: '{}',
  favorite: '',
  lastVote: 0,
  claimMessage: ''
};

export const defChat = {
  isBanned: 0,
  primaryBot: '',
  welcome: 0,
  goodbye: 0,
  sWelcome: '',
  sGoodbye: '',
  nsfw: 0,
  alerts: 1,
  gacha: 1,
  economy: 1,
  adminonly: 0,
  antilinks: 1,
  antistatus: 0,
  rolls: '{}',
  expulsar: 0,
  warnLimit: 3,
  sales: '{}',
  regalosPendientes: '[]',
  intercambios: '[]',
  timeTrade: 0
};

export const defChatUser = {
  coins: 0,
  bank: 0,
  isMute: 0,
  lastCmd: 0,
  usedTime: null,
  afk: -1,
  afkReason: '',
  health: 100,
  stamina: 100,
  magic: 100,
  characters: '[]',
  stats: '{}',
  warnings: '[]',
  lastcrime: 0,
  lastmine: 0,
  lastinvoke: 0,
  lastwork: 0,
  lastslut: 0,
  laststeal: 0,
  lasthunt: 0,
  lastfish: 0,
  lastcoffer: 0,
  lastdungeon: 0,
  lastadventure: 0,
  lastdaily: 0,
  lastweekly: 0,
  lastmonthly: 0,
  inventory: '{}',
  weapons: '{}',
  tools: '{}',
  lastttt: 0,
  lastcoinflip: 0,
  lastppt: 0,
  lastahorcado: 0,
  lastmath: 0,
  lastApuesta: 0,
  lastslot: 0,
  lastroulette: 0,
  lastriddle: 0,
  lastmovie: 0,
  lasttrivia: 0,
  lastflag: 0,
  favorite: '',
  lastrobwaifu: 0,
  robVictims: '{}',
  lastRoll: 0,
  lastClaim: 0
};

export const defSets = {
  self: 0,
  prefix: '["/","!",".","#"]',
  newsletter_id: '120363314989471034@newsletter',
  nameid: 'ᨳ︪︩፝֟͝    ␥ ⃟𝐑𝐚𝐩𝐡𝐚𝐞𝐥 BOT ᶜʰᵃⁿⁿᵉˡ',
  type: 'Owner',
  link: 'https://raphaelbot.com/',
  banner: 'https://files.catbox.moe/wo3o4r.jpeg',
  currency: 'coins',
  namebot: ' ֺᨳ︪︩፝֟͝    ␥ ⃟𝐑𝐚𝐩𝐡𝐚𝐞𝐥-𝐁𝐎𝐓 🪽',
  botname: ' ֺᨳ︪︩፝֟͝    ␥ ⃟𝐑𝐚𝐩𝐡𝐚𝐞𝐥-𝐁𝐎𝐓 🪽',
  owner: ''
};

export const defStickerPack = {
  packs: '[]'
};

function ensureChatRow(chatId) {
  let row = stmt('SELECT * FROM chats WHERE id = ?').get(chatId);
  if (!row) {
    stmt(`INSERT OR IGNORE INTO chats (id, isBanned, primaryBot, welcome, goodbye, sWelcome, sGoodbye, nsfw, alerts, gacha, economy, adminonly, antilinks, antistatus, rolls, expulsar, warnLimit, sales, regalosPendientes, intercambios, timeTrade) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      chatId, defChat.isBanned, defChat.primaryBot, defChat.welcome, defChat.goodbye, defChat.sWelcome, defChat.sGoodbye,
      defChat.nsfw, defChat.alerts, defChat.gacha, defChat.economy, defChat.adminonly, defChat.antilinks, defChat.antistatus,
      defChat.rolls, defChat.expulsar, defChat.warnLimit, defChat.sales, defChat.regalosPendientes, defChat.intercambios, defChat.timeTrade
    );
    row = stmt('SELECT * FROM chats WHERE id = ?').get(chatId);
  }
  return row;
}

function ensureChatUserRow(chatId, userId) {
  let cu = stmt('SELECT * FROM chat_users WHERE chat_id = ? AND user_id = ?').get(chatId, userId);
  if (!cu) {
    stmt(`INSERT OR IGNORE INTO chat_users (chat_id, user_id, coins, bank, isMute, lastCmd, usedTime, afk, afkReason, health, stamina, magic, characters, stats, warnings, lastcrime, lastmine, lastinvoke, lastwork, lastslut, laststeal, lasthunt, lastfish, lastcoffer, lastdungeon, lastadventure, lastdaily, lastweekly, lastmonthly, inventory, weapons, tools, lastttt, lastcoinflip, lastppt, lastahorcado, lastmath, lastApuesta, lastslot, lastroulette, lastriddle, lastmovie, lasttrivia, lastflag, favorite, lastrobwaifu, robVictims, lastRoll, lastClaim) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      chatId, userId, defChatUser.coins, defChatUser.bank, defChatUser.isMute, defChatUser.lastCmd, defChatUser.usedTime,
      defChatUser.afk, defChatUser.afkReason, defChatUser.health, defChatUser.stamina, defChatUser.magic, defChatUser.characters,
      defChatUser.stats, defChatUser.warnings, defChatUser.lastcrime, defChatUser.lastmine, defChatUser.lastinvoke,
      defChatUser.lastwork, defChatUser.lastslut, defChatUser.laststeal, defChatUser.lasthunt, defChatUser.lastfish,
      defChatUser.lastcoffer, defChatUser.lastdungeon, defChatUser.lastadventure, defChatUser.lastdaily, defChatUser.lastweekly,
      defChatUser.lastmonthly, defChatUser.inventory, defChatUser.weapons, defChatUser.tools, defChatUser.lastttt,
      defChatUser.lastcoinflip, defChatUser.lastppt, defChatUser.lastahorcado, defChatUser.lastmath, defChatUser.lastApuesta,
      defChatUser.lastslot, defChatUser.lastroulette, defChatUser.lastriddle, defChatUser.lastmovie, defChatUser.lasttrivia,
      defChatUser.lastflag, defChatUser.favorite, defChatUser.lastrobwaifu, defChatUser.robVictims, defChatUser.lastRoll, defChatUser.lastClaim
    );
    cu = stmt('SELECT * FROM chat_users WHERE chat_id = ? AND user_id = ?').get(chatId, userId);
  }
  return cu;
}

function mergeCountMaps(target, source) {
  if (!source || typeof source !== 'object') return target;
  for (const [k, v] of Object.entries(source)) {
    const num = Number(v);
    if (Number.isFinite(num)) {
      target[k] = (Number(target[k]) || 0) + num;
    } else if (target[k] === undefined) {
      target[k] = v;
    }
  }
  return target;
}

function migrateToGlobalEconomyAndGacha() {
  db.exec(`CREATE TABLE IF NOT EXISTS db_meta (key TEXT PRIMARY KEY, value TEXT)`);
  const done = stmt(`SELECT value FROM db_meta WHERE key = 'global_economy_gacha_v1'`).get();
  if (done) return;

  const runMigration = db.transaction(() => {
    const rows = stmt(`SELECT * FROM chat_users WHERE chat_id != ?`).all(GLOBAL_CHAT_ID);
    const byUser = new Map();
    const globalClaimedChars = new Set();

    for (const r of rows) {
      const uid = r.user_id;
      if (!uid) continue;
      let acc = byUser.get(uid);
      if (!acc) {
        acc = {
          coins: 0,
          bank: 0,
          health: 100,
          stamina: 100,
          magic: 100,
          characters: [],
          inventory: {},
          weapons: {},
          tools: {},
          favorite: '',
          robVictims: {},
          cooldowns: {}
        };
        byUser.set(uid, acc);
      }

      acc.coins += Number(r.coins) || 0;
      acc.bank += Number(r.bank) || 0;
      acc.health = Math.max(acc.health, Math.min(100, Number(r.health) || 100));
      acc.stamina = Math.max(acc.stamina, Math.min(100, Number(r.stamina) || 100));
      acc.magic = Math.max(acc.magic, Math.min(100, Number(r.magic) || 100));

      mergeCountMaps(acc.inventory, parseJSON(r.inventory, {}));
      mergeCountMaps(acc.weapons, parseJSON(r.weapons, {}));
      mergeCountMaps(acc.tools, parseJSON(r.tools, {}));

      const victims = parseJSON(r.robVictims, {});
      if (victims && typeof victims === 'object') Object.assign(acc.robVictims, victims);

      const chars = parseJSON(r.characters, []);
      if (Array.isArray(chars)) {
        for (const charId of chars) {
          if (!charId) continue;
          const cleanCharId = normalizeCharacterId(charId);
          if (!globalClaimedChars.has(cleanCharId)) {
            globalClaimedChars.add(cleanCharId);
            acc.characters.push(cleanCharId);
          }
        }
      }

      if (!acc.favorite && r.favorite) acc.favorite = normalizeCharacterId(r.favorite);

      for (const field of GLOBAL_USER_FIELDS) {
        if (field.startsWith('last')) {
          acc.cooldowns[field] = Math.max(acc.cooldowns[field] || 0, Number(r[field]) || 0);
        }
      }
    }

    for (const [uid, acc] of byUser.entries()) {
      ensureChatUserRow(GLOBAL_CHAT_ID, uid);
      if (acc.favorite && acc.characters.length && !acc.characters.includes(acc.favorite)) {
        acc.favorite = '';
      }
      const fields = {
        coins: acc.coins,
        bank: acc.bank,
        health: acc.health,
        stamina: acc.stamina,
        magic: acc.magic,
        characters: JSON.stringify(acc.characters),
        inventory: JSON.stringify(acc.inventory),
        weapons: JSON.stringify(acc.weapons),
        tools: JSON.stringify(acc.tools),
        favorite: acc.favorite,
        robVictims: JSON.stringify(acc.robVictims),
        ...acc.cooldowns
      };
      const cols = Object.keys(fields);
      const setClause = cols.map(c => `${c} = ?`).join(', ');
      stmt(`UPDATE chat_users SET ${setClause} WHERE chat_id = ? AND user_id = ?`)
        .run(...cols.map(c => fields[c]), GLOBAL_CHAT_ID, uid);
    }

    const chatRows = stmt(`SELECT id, sales FROM chats WHERE id != ?`).all(GLOBAL_CHAT_ID);
    const mergedSales = {};
    for (const c of chatRows) {
      const salesObj = parseJSON(c.sales, {});
      if (salesObj && typeof salesObj === 'object') {
        for (const [charId, saleData] of Object.entries(salesObj)) {
          const cleanCharId = normalizeCharacterId(charId);
          if (!mergedSales[cleanCharId]) mergedSales[cleanCharId] = saleData;
        }
      }
    }
    ensureChatRow(GLOBAL_CHAT_ID);
    stmt(`UPDATE chats SET sales = ? WHERE id = ?`).run(JSON.stringify(mergedSales), GLOBAL_CHAT_ID);

    stmt(`INSERT OR REPLACE INTO db_meta (key, value) VALUES ('global_economy_gacha_v1', '1')`).run();
  });

  try {
    runMigration();
    console.log('[DB] Migración a Economía y Gacha Global completada correctamente.');
  } catch (e) {
    console.error('[DB] Error migrando a Economía y Gacha Global:', e);
  }
}

function migrateGlobalCharacters() {
  db.exec(`CREATE TABLE IF NOT EXISTS db_meta (key TEXT PRIMARY KEY, value TEXT)`);
  const done = stmt(`SELECT value FROM db_meta WHERE key = 'global_characters_v1'`).get();
  if (done) return;

  const runMigration = db.transaction(() => {
    // 1. Mapa de dueños reales según los harems globales
    const ownerByCharId = new Map();
    const globalUsers = stmt(`SELECT user_id, characters FROM chat_users WHERE chat_id = ?`).all(GLOBAL_CHAT_ID);
    for (const gu of globalUsers) {
      const chars = parseJSON(gu.characters, []);
      if (!Array.isArray(chars)) continue;
      for (const rawId of chars) {
        const cleanId = normalizeCharacterId(rawId);
        if (cleanId && !ownerByCharId.has(cleanId)) {
          ownerByCharId.set(cleanId, gu.user_id);
        }
      }
    }

    // 2. Fusionar todas las filas de characters (chatId__id -> id)
    const allRows = stmt(`SELECT id, data FROM characters`).all();
    const mergedById = new Map();
    const oldKeysToDelete = [];

    for (const row of allRows) {
      const cleanId = normalizeCharacterId(row.id);
      if (row.id !== cleanId) oldKeysToDelete.push(row.id);

      const parsed = parseJSON(row.data, null);
      if (!parsed || typeof parsed !== 'object') {
        if (!mergedById.has(cleanId)) mergedById.set(cleanId, parsed);
        continue;
      }

      const prev = mergedById.get(cleanId);
      if (!prev || typeof prev !== 'object') {
        mergedById.set(cleanId, { ...parsed });
      } else {
        const nextVal = Math.max(Number(prev.value) || 0, Number(parsed.value) || 0);
        const nextVotes = Math.max(Number(prev.votes) || 0, Number(parsed.votes) || 0);
        const nextObj = { ...parsed, ...prev };
        if (nextVal > 0) nextObj.value = nextVal;
        if (nextVotes > 0) nextObj.votes = nextVotes;
        if (!nextObj.name && parsed.name) nextObj.name = parsed.name;
        if (!nextObj.user && parsed.user) nextObj.user = parsed.user;
        mergedById.set(cleanId, nextObj);
      }
    }

    // 3. Garantizar que todo personaje reclamado tenga su dueño global reflejado
    for (const [charId, ownerId] of ownerByCharId.entries()) {
      const existing = mergedById.get(charId);
      if (existing && typeof existing === 'object') {
        existing.user = ownerId;
        if ('claimed' in existing || existing.claimed === undefined) existing.claimed = true;
      } else {
        mergedById.set(charId, { user: ownerId, claimed: true });
      }
    }

    // 4. Guardar filas unificadas y limpiar claves viejas con prefijo de grupo
    const replaceChar = stmt(`REPLACE INTO characters (id, data) VALUES (?, ?)`);
    for (const [cleanId, data] of mergedById.entries()) {
      replaceChar.run(cleanId, toStore(data));
    }

    const deleteOld = stmt(`DELETE FROM characters WHERE id = ?`);
    for (const oldKey of oldKeysToDelete) {
      deleteOld.run(oldKey);
    }

    stmt(`INSERT OR REPLACE INTO db_meta (key, value) VALUES ('global_characters_v1', '1')`).run();
  });

  try {
    runMigration();
    memCache.deletePrefix('char:');
    console.log('[DB] Migración de claves globales de personajes completada correctamente.');
  } catch (e) {
    console.error('[DB] Error migrando claves globales de personajes:', e);
  }
}

export function initDB() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT DEFAULT '',
      exp INTEGER DEFAULT 0,
      level INTEGER DEFAULT 0,
      usedcommands INTEGER DEFAULT 0,
      pasatiempo TEXT DEFAULT '',
      description TEXT DEFAULT '',
      marry TEXT DEFAULT '',
      genre TEXT DEFAULT '',
      birth TEXT DEFAULT '',
      metadatos TEXT,
      metadatos2 TEXT,
      minxp INTEGER DEFAULT 0,
      maxxp INTEGER DEFAULT 0,
      monthlyStreak INTEGER DEFAULT 0,
      lastMonthlyGlobal INTEGER DEFAULT 0,
      streak INTEGER DEFAULT 0,
      lastDailyGlobal INTEGER DEFAULT 0,
      weeklyStreak INTEGER DEFAULT 0,
      lastWeeklyGlobal INTEGER DEFAULT 0,
      jointime INTEGER DEFAULT 0,
      pendingInvites TEXT DEFAULT '{}',
      reportCooldown INTEGER DEFAULT 0,
      sugCooldown INTEGER DEFAULT 0,
      pendingTickets TEXT DEFAULT '{}',
      favorite TEXT DEFAULT '',
      lastVote INTEGER DEFAULT 0,
      claimMessage TEXT DEFAULT '',
    bff TEXT DEFAULT '[]'
    )`);
try { db.exec("ALTER TABLE users ADD COLUMN bff TEXT DEFAULT '[]'"); } catch {}
try { db.exec("ALTER TABLE users ADD COLUMN redes TEXT DEFAULT '{}'"); } catch {}
  db.exec(`
    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      isBanned BOOLEAN DEFAULT 0,
      primaryBot TEXT DEFAULT '',
      welcome BOOLEAN DEFAULT 0,
      goodbye BOOLEAN DEFAULT 0,
      sWelcome TEXT DEFAULT '',
      sGoodbye TEXT DEFAULT '',
      nsfw BOOLEAN DEFAULT 0,
      alerts BOOLEAN DEFAULT 1,
      gacha BOOLEAN DEFAULT 1,
      economy BOOLEAN DEFAULT 1,
      adminonly BOOLEAN DEFAULT 0,
      antilinks BOOLEAN DEFAULT 1,
      antistatus BOOLEAN DEFAULT 0,
      rolls TEXT DEFAULT '{}',
      expulsar BOOLEAN DEFAULT 0,
      warnLimit INTEGER DEFAULT 3,
      sales TEXT DEFAULT '{}',
      regalosPendientes TEXT DEFAULT '[]',
      intercambios TEXT DEFAULT '[]',
      timeTrade INTEGER DEFAULT 0
    )`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS chat_users (
      chat_id TEXT,
      user_id TEXT,
      coins INTEGER DEFAULT 0,
      bank INTEGER DEFAULT 0,
      isMute INTEGER DEFAULT 0,
      lastCmd INTEGER DEFAULT 0,
      usedTime TEXT,
      afk INTEGER DEFAULT -1,
      afkReason TEXT DEFAULT '',
      health INTEGER DEFAULT 100,
      stamina INTEGER DEFAULT 100,
      magic INTEGER DEFAULT 100,
      characters TEXT DEFAULT '[]',
      stats TEXT DEFAULT '{}',
      warnings TEXT DEFAULT '[]',
      lastcrime INTEGER DEFAULT 0,
      lastmine INTEGER DEFAULT 0,
      lastinvoke INTEGER DEFAULT 0,
      lastwork INTEGER DEFAULT 0,
      lastslut INTEGER DEFAULT 0,
      laststeal INTEGER DEFAULT 0,
      lasthunt INTEGER DEFAULT 0,
      lastfish INTEGER DEFAULT 0,
      lastcoffer INTEGER DEFAULT 0,
      lastdungeon INTEGER DEFAULT 0,
      lastadventure INTEGER DEFAULT 0,
      lastdaily INTEGER DEFAULT 0,
      lastweekly INTEGER DEFAULT 0,
      lastmonthly INTEGER DEFAULT 0,
      inventory TEXT DEFAULT '{}',
      weapons TEXT DEFAULT '{}',
      tools TEXT DEFAULT '{}',
      lastttt INTEGER DEFAULT 0,
      lastcoinflip INTEGER DEFAULT 0,
      lastppt INTEGER DEFAULT 0,
      lastahorcado INTEGER DEFAULT 0,
      lastmath INTEGER DEFAULT 0,
      lastApuesta INTEGER DEFAULT 0,
      lastslot INTEGER DEFAULT 0,
      lastroulette INTEGER DEFAULT 0,
      lastriddle INTEGER DEFAULT 0,
      lastmovie INTEGER DEFAULT 0,
      lasttrivia INTEGER DEFAULT 0,
      lastflag INTEGER DEFAULT 0,
      favorite TEXT DEFAULT '',
      lastrobwaifu INTEGER DEFAULT 0,
      robVictims TEXT DEFAULT '{}',
      lastRoll INTEGER DEFAULT 0,
      lastClaim INTEGER DEFAULT 0,
      PRIMARY KEY (chat_id, user_id)
    )`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY,
      self BOOLEAN DEFAULT 0,
      prefix TEXT DEFAULT '["/","!",".","#"]',
      newsletter_id TEXT DEFAULT '120363314989471034@newsletter',
      nameid TEXT DEFAULT 'ᨳ︪︩፝֟͝    ␥ ⃟𝐑𝐚𝐩𝐡𝐚𝐞𝐥 BOT ᶜʰᵃⁿⁿᵉˡ',
      type TEXT DEFAULT 'Owner',
      link TEXT DEFAULT 'https://komodo-host.site',
      banner TEXT DEFAULT 'https://files.yuki-wabot.my.id/cdn/nxjZFw0J.jpeg',
      currency TEXT DEFAULT 'Yenes',
      namebot TEXT DEFAULT 'Raphael',
      botname TEXT DEFAULT 'Raphael',
      owner TEXT DEFAULT ''
    )`);
  db.exec(`CREATE TABLE IF NOT EXISTS characters (id TEXT PRIMARY KEY, data TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS sticker_packs (id TEXT PRIMARY KEY, packs TEXT DEFAULT '[]')`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_chat_users_user ON chat_users(user_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_chat_users_lastCmd ON chat_users(lastCmd)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_users_exp ON users(exp DESC)`);

  migrateToGlobalEconomyAndGacha();
  migrateGlobalCharacters();
}

function getCacheKey(type, id) {
  return `${type}:${id}`;
}

export function getStatsSummary() {
  flushDirtyKind('user');
  const users = stmt('SELECT COUNT(*) AS count, COALESCE(SUM(usedcommands), 0) AS cmds FROM users').get();
  const chats = stmt('SELECT COUNT(*) AS count FROM chats WHERE id != ?').get(GLOBAL_CHAT_ID);
  return {
    usersCount: users?.count || 0,
    totalCommands: users?.cmds || 0,
    chatsCount: chats?.count || 0
  };
}

export function getUser(id, opt = {}) {
  if (!id) {
    const { orderBy, limit = null, desc = true } = opt;
    if (orderBy) {
      const allowedCols = ['exp', 'level', 'usedcommands', 'name'];
      if (!allowedCols.includes(orderBy)) throw new Error('Columna no permitida');
      let q = `SELECT * FROM users ORDER BY ${orderBy} ${desc ? 'DESC' : 'ASC'}`;
      if (limit) q += ` LIMIT ${limit}`;
      return stmt(q).all();
    }
    return stmt('SELECT * FROM users').all();
  }
  const key = getCacheKey('user', id);
  const cached = memCache.get(key);
  if (cached !== undefined) return cached;
  let user = stmt('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) {
    stmt(`INSERT OR IGNORE INTO users (id, name, exp, level, usedcommands, pasatiempo, description, marry, genre, birth, metadatos, metadatos2, minxp, maxxp, monthlyStreak, lastMonthlyGlobal, streak, lastDailyGlobal, weeklyStreak, lastWeeklyGlobal, jointime, pendingInvites, reportCooldown, sugCooldown, pendingTickets, favorite, lastVote, claimMessage) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      id, defUser.name, defUser.exp, defUser.level, defUser.usedcommands, defUser.pasatiempo, defUser.description,
      defUser.marry, defUser.genre, defUser.birth, defUser.metadatos, defUser.metadatos2, defUser.minxp, defUser.maxxp,
      defUser.monthlyStreak, defUser.lastMonthlyGlobal, defUser.streak, defUser.lastDailyGlobal, defUser.weeklyStreak,
      defUser.lastWeeklyGlobal, defUser.jointime, defUser.pendingInvites, defUser.reportCooldown, defUser.sugCooldown,
      defUser.pendingTickets, defUser.favorite, defUser.lastVote, defUser.claimMessage
    );
    user = stmt('SELECT * FROM users WHERE id = ?').get(id);
  }
  if (user.metadatos) { try { user.metadatos = JSON.parse(user.metadatos); } catch {} }
  if (user.metadatos2) { try { user.metadatos2 = JSON.parse(user.metadatos2); } catch {} }
  user.pendingInvites = parseJSON(user.pendingInvites, {});
  user.pendingTickets = parseJSON(user.pendingTickets, {});
  memCache.set(key, user, USER_CACHE_TTL);
  return user;
}

export function setUser(id, field, val) {
  const key = getCacheKey('user', id);
  const cached = memCache.get(key);
  if (!cached) {
    const user = stmt('SELECT id FROM users WHERE id = ?').get(id);
    if (!user) return;
  }
  if (field !== null && typeof field === 'object') {
    const entries = Object.entries(field);
    if (!entries.length) return;
    const fields = {};
    for (const [f, v] of entries) fields[f] = toStore(v);
    markDirty('user', [id], fields);
    if (cached) {
      for (const [f, v] of entries) cached[f] = v === undefined ? null : v;
      memCache.set(key, cached, USER_CACHE_TTL);
    }
    return;
  }
  markDirty('user', [id], { [field]: toStore(val) });
  if (cached) {
    cached[field] = val === undefined ? null : val;
    memCache.set(key, cached, USER_CACHE_TTL);
  }
}

function getGlobalChatState() {
  const gKey = getCacheKey('chat', GLOBAL_CHAT_ID);
  const cached = memCache.get(gKey);
  if (cached !== undefined) return cached;
  const gChat = ensureChatRow(GLOBAL_CHAT_ID);
  gChat.rolls = parseJSON(gChat.rolls, {});
  gChat.sales = parseJSON(gChat.sales, {});
  gChat.regalosPendientes = parseJSON(gChat.regalosPendientes, []);
  gChat.intercambios = parseJSON(gChat.intercambios, []);
  memCache.set(gKey, gChat, CHAT_CACHE_TTL);
  return gChat;
}

export function getChat(id) {
  if (!id) {
    const gChat = getGlobalChatState();
    return stmt('SELECT * FROM chats WHERE id != ?').all(GLOBAL_CHAT_ID).map(c => {
      c.rolls = parseJSON(c.rolls, {});
      c.sales = gChat.sales;
      c.regalosPendientes = gChat.regalosPendientes;
      c.intercambios = gChat.intercambios;
      c.timeTrade = gChat.timeTrade;
      return c;
    });
  }
  if (id === GLOBAL_CHAT_ID) return getGlobalChatState();

  const key = getCacheKey('chat', id);
  const cached = memCache.get(key);
  const gChat = getGlobalChatState();
  if (cached !== undefined) {
    for (const gf of GLOBAL_CHAT_FIELDS) cached[gf] = gChat[gf];
    return cached;
  }

  const chat = ensureChatRow(id);
  chat.rolls = parseJSON(chat.rolls, {});
  chat.sales = gChat.sales;
  chat.regalosPendientes = gChat.regalosPendientes;
  chat.intercambios = gChat.intercambios;
  chat.timeTrade = gChat.timeTrade;
  memCache.set(key, chat, CHAT_CACHE_TTL);
  return chat;
}

export function setChat(id, field, val) {
  const entries = (field !== null && typeof field === 'object')
    ? Object.entries(field)
    : [[field, val]];
  if (!entries.length) return;

  const globalPatch = {};
  const localPatch = {};
  for (const [f, v] of entries) {
    if (GLOBAL_CHAT_FIELDS.has(f)) globalPatch[f] = v;
    else localPatch[f] = v;
  }

  if (Object.keys(globalPatch).length > 0) {
    const gChat = getGlobalChatState();
    const toSave = {};
    for (const [f, v] of Object.entries(globalPatch)) {
      gChat[f] = v === undefined ? null : v;
      toSave[f] = toStore(v);
    }
    memCache.set(getCacheKey('chat', GLOBAL_CHAT_ID), gChat, CHAT_CACHE_TTL);
    markDirty('chat', [GLOBAL_CHAT_ID], toSave);

    for (const [k, entry] of memCache.map.entries()) {
      if (k.startsWith('chat:') && entry?.data) {
        for (const [f, v] of Object.entries(globalPatch)) {
          entry.data[f] = v === undefined ? null : v;
        }
      }
    }
  }

  if (Object.keys(localPatch).length > 0 && id && id !== GLOBAL_CHAT_ID) {
    const key = getCacheKey('chat', id);
    const cached = memCache.get(key);
    if (!cached) ensureChatRow(id);
    const toSave = {};
    for (const [f, v] of Object.entries(localPatch)) {
      if (cached) cached[f] = v === undefined ? null : v;
      toSave[f] = toStore(v);
    }
    if (cached) memCache.set(key, cached, CHAT_CACHE_TTL);
    markDirty('chat', [id], toSave);
  }
}

function getGlobalUserRow(userId) {
  const gKey = getCacheKey('chatuser', `${GLOBAL_CHAT_ID}:${userId}`);
  const cached = memCache.get(gKey);
  if (cached !== undefined) return cached;
  const gRow = parseChatUserRow(ensureChatUserRow(GLOBAL_CHAT_ID, userId));
  memCache.set(gKey, gRow, CHATUSER_CACHE_TTL);
  return gRow;
}

export function getChatUser(chatId, userId, opt = {}) {
  if (!chatId) {
    flushDirtyKind('chatuser');
    const rows = stmt('SELECT * FROM chat_users WHERE chat_id = ?').all(GLOBAL_CHAT_ID);
    return rows.map(parseChatUserRow);
  }

  if (chatId && !userId) {
    flushDirtyKind('chatuser');
    const globalRows = stmt('SELECT * FROM chat_users WHERE chat_id = ?').all(GLOBAL_CHAT_ID);
    const localRows = chatId === GLOBAL_CHAT_ID
      ? []
      : stmt('SELECT * FROM chat_users WHERE chat_id = ?').all(chatId);

    const localMap = new Map();
    for (const lr of localRows) localMap.set(lr.user_id, parseChatUserRow(lr));

    const merged = [];
    const seen = new Set();

    for (const grRaw of globalRows) {
      const gr = parseChatUserRow(grRaw);
      const lr = localMap.get(gr.user_id);
      const item = lr ? { ...lr } : { ...gr, chat_id: chatId, stats: {}, warnings: [], isMute: 0, lastCmd: 0, usedTime: null, afk: -1, afkReason: '' };
      for (const gf of GLOBAL_USER_FIELDS) item[gf] = gr[gf];
      merged.push(item);
      seen.add(gr.user_id);
    }

    for (const [uid, lr] of localMap.entries()) {
      if (!seen.has(uid)) merged.push(lr);
    }

    const { orderBy, limit = null, desc = true } = opt;
    if (orderBy) {
      const allowedCols = ['coins', 'bank', 'lastCmd', 'usedTime', 'afk', 'health', 'stamina', 'magic'];
      if (!allowedCols.includes(orderBy)) throw new Error('Columna no permitida');
      merged.sort((a, b) => {
        const av = Number(a[orderBy]) || 0;
        const bv = Number(b[orderBy]) || 0;
        return desc ? bv - av : av - bv;
      });
    }
    return limit ? merged.slice(0, limit) : merged;
  }

  if (chatId === GLOBAL_CHAT_ID) return getGlobalUserRow(userId);

  const gRow = getGlobalUserRow(userId);
  const key = getCacheKey('chatuser', `${chatId}:${userId}`);
  const cached = memCache.get(key);
  if (cached !== undefined) {
    for (const gf of GLOBAL_USER_FIELDS) cached[gf] = gRow[gf];
    return cached;
  }

  const localRow = parseChatUserRow(ensureChatUserRow(chatId, userId));
  for (const gf of GLOBAL_USER_FIELDS) localRow[gf] = gRow[gf];
  memCache.set(key, localRow, CHATUSER_CACHE_TTL);
  return localRow;
}

export function setChatUser(chatId, userId, field, val) {
  if (!userId) return;
  const entries = (field !== null && typeof field === 'object')
    ? Object.entries(field)
    : [[field, val]];
  if (!entries.length) return;

  const globalPatch = {};
  const localPatch = {};
  for (const [f, v] of entries) {
    if (GLOBAL_USER_FIELDS.has(f)) globalPatch[f] = v;
    else localPatch[f] = v;
  }

  if (Object.keys(globalPatch).length > 0) {
    const gRow = getGlobalUserRow(userId);
    const toSave = {};
    for (const [f, v] of Object.entries(globalPatch)) {
      gRow[f] = v === undefined ? null : v;
      toSave[f] = toStore(v);
    }
    memCache.set(getCacheKey('chatuser', `${GLOBAL_CHAT_ID}:${userId}`), gRow, CHATUSER_CACHE_TTL);
    markDirty('chatuser', [GLOBAL_CHAT_ID, userId], toSave);

    const suffix = `:${userId}`;
    for (const [k, entry] of memCache.map.entries()) {
      if (k.startsWith('chatuser:') && k.endsWith(suffix) && entry?.data) {
        for (const [f, v] of Object.entries(globalPatch)) {
          entry.data[f] = v === undefined ? null : v;
        }
      }
    }
  }

  if (Object.keys(localPatch).length > 0 && chatId && chatId !== GLOBAL_CHAT_ID) {
    const key = getCacheKey('chatuser', `${chatId}:${userId}`);
    const cached = memCache.get(key);
    if (!cached) ensureChatUserRow(chatId, userId);
    const toSave = {};
    for (const [f, v] of Object.entries(localPatch)) {
      if (cached) cached[f] = v === undefined ? null : v;
      toSave[f] = toStore(v);
    }
    if (cached) memCache.set(key, cached, CHATUSER_CACHE_TTL);
    markDirty('chatuser', [chatId, userId], toSave);
  }
}

export function getSettings(id) {
  if (!id) {
    return stmt('SELECT * FROM settings').all().map(row => {
      row.prefix = parseJSON(row.prefix, []);
      return row;
    });
  }
  const key = getCacheKey('set', id);
  const cached = memCache.get(key);
  if (cached !== undefined) return cached;
  let row = stmt('SELECT * FROM settings WHERE id = ?').get(id);
  if (!row) {
    stmt(`INSERT OR IGNORE INTO settings (id, self, prefix, newsletter_id, nameid, type, link, banner, currency, namebot, botname, owner) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      id, defSets.self, defSets.prefix, defSets.newsletter_id, defSets.nameid, defSets.type, defSets.link,
      defSets.banner, defSets.currency, defSets.namebot, defSets.botname, defSets.owner
    );
    row = stmt('SELECT * FROM settings WHERE id = ?').get(id);
  }
  if (row.prefix != null) {
    try { row.prefix = JSON.parse(row.prefix); }
    catch { row.prefix = row.prefix === 'true' || row.prefix === '1' ? true : []; }
  }
  memCache.set(key, row, SET_CACHE_TTL);
  return row;
}

export function setSettings(id, field, val) {
  const key = getCacheKey('set', id);
  const cached = memCache.get(key);
  if (!cached) {
    const setting = stmt('SELECT id FROM settings WHERE id = ?').get(id);
    if (!setting) return;
  }
  if (field !== null && typeof field === 'object') {
    const entries = Object.entries(field);
    if (!entries.length) return;
    const fields = {};
    for (const [f, v] of entries) fields[f] = toStore(v);
    markDirty('set', [id], fields);
    if (cached) {
      for (const [f, v] of entries) cached[f] = v === undefined ? null : v;
      memCache.set(key, cached, SET_CACHE_TTL);
    }
    return;
  }
  markDirty('set', [id], { [field]: toStore(val) });
  if (cached) {
    cached[field] = val === undefined ? null : val;
    memCache.set(key, cached, SET_CACHE_TTL);
  }
}

export function getCharacter(id) {
  const cleanId = id ? normalizeCharacterId(id) : null;
  const key = getCacheKey('char', cleanId || 'all');
  const cached = memCache.get(key);
  if (cached !== undefined) return cached;
  if (!cleanId) {
    const rows = stmt('SELECT id, data FROM characters').all();
    const characters = {};
    for (const row of rows) {
      const cId = normalizeCharacterId(row.id);
      characters[cId] = parseJSON(row.data, row.data);
    }
    memCache.set(key, characters, CHAR_CACHE_TTL);
    return characters;
  }
  const row = stmt('SELECT data FROM characters WHERE id = ?').get(cleanId);
  if (!row) return null;
  const data = parseJSON(row.data, row.data);
  memCache.set(key, data, CHAR_CACHE_TTL);
  return data;
}

export function setCharacter(id, data) {
  const cleanId = normalizeCharacterId(id);
  let payload = data;

  // Preservar value/votes/name si una actualización parcial no los incluye
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const existing = getCharacter(cleanId);
    if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
      payload = { ...payload };
      if (payload.value === undefined && existing.value !== undefined) payload.value = existing.value;
      if (payload.votes === undefined && existing.votes !== undefined) payload.votes = existing.votes;
      if (payload.name === undefined && existing.name !== undefined) payload.name = existing.name;
    }
  }

  memCache.delete(getCacheKey('char', cleanId));
  memCache.delete(getCacheKey('char', 'all'));
  stmt('REPLACE INTO characters (id, data) VALUES (?, ?)').run(cleanId, toStore(payload));
  return true;
}

export function getStickersPack(id) {
  if (!id) return stmt('SELECT * FROM sticker_packs').all();
  const key = getCacheKey('stickerpack', id);
  const cached = memCache.get(key);
  if (cached !== undefined) return cached;
  let stickerPack = stmt('SELECT * FROM sticker_packs WHERE id = ?').get(id);
  if (!stickerPack) {
    stmt(`INSERT OR IGNORE INTO sticker_packs (id, packs) VALUES (?, ?)`).run(id, defStickerPack.packs);
    stickerPack = stmt('SELECT * FROM sticker_packs WHERE id = ?').get(id);
  }
  stickerPack.packs = parseJSON(stickerPack.packs, []);
  memCache.set(key, stickerPack, STICKERPACK_CACHE_TTL);
  return stickerPack;
}

export function setStickersPack(id, field, val) {
  const stickerPack = stmt('SELECT id FROM sticker_packs WHERE id = ?').get(id);
  if (!stickerPack) return;
  memCache.delete(getCacheKey('stickerpack', id));
  return stmt(`UPDATE sticker_packs SET ${field} = ? WHERE id = ?`).run(toStore(val), id);
}

export function deletedb(type, ...ids) {
  if (!type || !ids || ids.length === 0) return false;
  switch (type) {
    case 'user': memCache.delete(getCacheKey('user', ids[0])); dirtyRows.delete(`user:${ids[0]}`); return stmt('DELETE FROM users WHERE id = ?').run(ids[0]).changes > 0;
    case 'chat': memCache.delete(getCacheKey('chat', ids[0])); dirtyRows.delete(`chat:${ids[0]}`); return stmt('DELETE FROM chats WHERE id = ?').run(ids[0]).changes > 0;
    case 'chatuser':
      if (ids.length < 2) return false;
      memCache.delete(getCacheKey('chatuser', `${ids[0]}:${ids[1]}`));
      dirtyRows.delete(`chatuser:${ids[0]}:${ids[1]}`);
      return stmt('DELETE FROM chat_users WHERE chat_id = ? AND user_id = ?').run(ids[0], ids[1]).changes > 0;
    case 'settings': memCache.delete(getCacheKey('set', ids[0])); dirtyRows.delete(`set:${ids[0]}`); return stmt('DELETE FROM settings WHERE id = ?').run(ids[0]).changes > 0;
    case 'character': {
      const cleanId = normalizeCharacterId(ids[0]);
      memCache.delete(getCacheKey('char', cleanId));
      memCache.delete(getCacheKey('char', 'all'));
      return stmt('DELETE FROM characters WHERE id = ?').run(cleanId).changes > 0;
    }
    case 'stickerpack': memCache.delete(getCacheKey('stickerpack', ids[0])); return stmt('DELETE FROM sticker_packs WHERE id = ?').run(ids[0]).changes > 0;
    default: return false;
  }
}

const knownColumns = new Set();
export function setCreate(table, identifier, field, value) {
  const tableConfig = {
    users: { primaryKeys: ['id'], identifierFields: ['id'], jsonFields: ['metadatos', 'metadatos2'] },
    chats: { primaryKeys: ['id'], identifierFields: ['id'], jsonFields: ['rolls'] },
    chat_users: { primaryKeys: ['chat_id', 'user_id'], identifierFields: ['chat_id', 'user_id'], jsonFields: ['characters', 'stats'] },
    settings: { primaryKeys: ['id'], identifierFields: ['id'], jsonFields: ['prefix'] },
    characters: { primaryKeys: ['id'], identifierFields: ['id'], jsonFields: [], isSimpleTable: true },
    sticker_packs: { primaryKeys: ['id'], identifierFields: ['id'], jsonFields: ['packs'] }
  };
  const config = tableConfig[table];
  if (!config) throw new Error(`Tabla '${table}' no soportada`);
  if (config.isSimpleTable) {
    const primaryKey = normalizeCharacterId(identifier);
    let existingData = getCharacter(primaryKey);
    if (!existingData) {
      const newData = { [field]: value };
      setCharacter(primaryKey, newData);
      return value;
    }
    if (existingData[field] === undefined) {
      const updatedData = { ...existingData, [field]: value };
      setCharacter(primaryKey, updatedData);
      return value;
    }
    return existingData[field];
  }
  const columnExists = (tableName, columnName) => {
    const cacheKey = `${tableName}:${columnName}`;
    if (knownColumns.has(cacheKey)) return true;
    try {
      const columns = stmt(`PRAGMA table_info(${tableName})`).all();
      const exists = columns.some(col => col.name === columnName);
      if (exists) knownColumns.add(cacheKey);
      return exists;
    } catch { return false; }
  };
  if (!columnExists(table, field)) {
    const getSQLType = (val) => typeof val === 'number' ? 'INTEGER' : typeof val === 'boolean' ? 'BOOLEAN' : 'TEXT';
    const sqlType = getSQLType(value);
    let defaultValue = 'NULL';
    if (typeof value === 'number') defaultValue = '0';
    else if (typeof value === 'boolean') defaultValue = '0';
    else if (Array.isArray(value)) defaultValue = "'[]'";
    else if (typeof value === 'object' && value !== null) defaultValue = "'{}'";
    else defaultValue = "''";
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${field} ${sqlType} DEFAULT ${defaultValue}`);
    knownColumns.add(`${table}:${field}`);
  }
  if (table === 'chat_users') {
    if (!Array.isArray(identifier) || identifier.length < 2) throw new Error('chat_users requiere [chatId, userId]');
    const [chatId, userId] = identifier;
    let record = getChatUser(chatId, userId);
    if (!record) {
      stmt(`INSERT OR IGNORE INTO chat_users (chat_id, user_id, ${field}) VALUES (?, ?, ?)`).run(chatId, userId, toStore(value));
      clearCache('chatuser', `${chatId}:${userId}`);
      return value;
    }
    if (record[field] === undefined) { setChatUser(chatId, userId, field, value); return value; }
    return record[field];
  } else if (table === 'users') {
    let record = getUser(identifier);
    if (!record) {
      stmt(`INSERT OR IGNORE INTO users (id, ${field}) VALUES (?, ?)`).run(identifier, toStore(value));
      clearCache('user', identifier);
      return value;
    }
    if (record[field] === undefined) { setUser(identifier, field, value); return value; }
    return record[field];
  } else if (table === 'chats') {
    let record = getChat(identifier);
    if (!record) {
      stmt(`INSERT OR IGNORE INTO chats (id, ${field}) VALUES (?, ?)`).run(identifier, toStore(value));
      clearCache('chat', identifier);
      return value;
    }
    if (record[field] === undefined) { setChat(identifier, field, value); return value; }
    return record[field];
  } else if (table === 'settings') {
    let record = getSettings(identifier);
    if (!record) {
      stmt(`INSERT OR IGNORE INTO settings (id, ${field}) VALUES (?, ?)`).run(identifier, toStore(value));
      clearCache('set', identifier);
      return value;
    }
    if (record[field] === undefined) { setSettings(identifier, field, value); return value; }
    return record[field];
  } else if (table === 'sticker_packs') {
    let record = getStickersPack(identifier);
    if (!record) {
      stmt(`INSERT OR IGNORE INTO sticker_packs (id, ${field}) VALUES (?, ?)`).run(identifier, toStore(value));
      clearCache('stickerpack', identifier);
      return value;
    }
    if (record[field] === undefined) { setStickersPack(identifier, field, value); return value; }
    return record[field];
  }
  return value;
}

export function clearCache(type, id) {
  if (type === undefined && id === undefined) { flushDirty(); memCache.clear(); return true; }
  if (id) {
    const cleanId = type === 'char' ? normalizeCharacterId(id) : id;
    flushDirty(`${type}:${cleanId}`);
    memCache.delete(getCacheKey(type, cleanId));
  } else {
    flushDirtyKind(type);
    memCache.deletePrefix(`${type}:`);
  }
}

try {
  const tables = [
    { name: 'users', def: defUser, exclude: ['id'] },
    { name: 'chats', def: defChat, exclude: ['id'] },
    { name: 'chat_users', def: defChatUser, exclude: ['chat_id', 'user_id'] },
    { name: 'settings', def: defSets, exclude: ['id'] },
    { name: 'sticker_packs', def: defStickerPack, exclude: ['id'] }
  ];
  for (const table of tables) {
    if (!stmt(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`).get(table.name)) continue;
    const existingCols = stmt(`PRAGMA table_info(${table.name})`).all();
    const existingNames = existingCols.map(c => c.name);
    const expectedCols = Object.keys(table.def);
    const missingCols = expectedCols.filter(col => !existingNames.includes(col) && !table.exclude.includes(col));
    for (const col of missingCols) {
      let defaultValue = table.def[col];
      let sqlType = 'TEXT';
      if (typeof defaultValue === 'number') sqlType = 'INTEGER';
      else if (typeof defaultValue === 'boolean') sqlType = 'BOOLEAN';
      else if (defaultValue === null) sqlType = 'TEXT';
      const defaultStr = defaultValue === null ? 'NULL' : JSON.stringify(defaultValue);
      db.exec(`ALTER TABLE ${table.name} ADD COLUMN ${col} ${sqlType} DEFAULT ${defaultStr}`);
    }
  }
} catch (e) { console.error('[DB migration error]', e); }

export function clearDB() {
  if (!global.cleardb) {
    global.cleardb = true;
    const INACTIVE_MS = 20 * 86400000;
    const runCleanup = db.transaction(() => {
      flushDirtyKind('chatuser');
      flushDirtyKind('user');
      const cutoff = Date.now() - INACTIVE_MS;
      stmt(`
        DELETE FROM chat_users
        WHERE chat_id != ?
          AND (
            (lastCmd > 0 AND lastCmd < ?)
            OR (
              lastCmd = 0
              AND isMute = 0
              AND (warnings IS NULL OR warnings = '[]')
            )
          )
      `).run(GLOBAL_CHAT_ID, cutoff);
      stmt('DELETE FROM users WHERE exp = 0 AND id NOT IN (SELECT user_id FROM chat_users)').run();
      memCache.deletePrefix('chatuser:');
      memCache.deletePrefix('user:');
    });
    const id = setInterval(() => {
      try {
        runCleanup();
        db.pragma('wal_checkpoint(PASSIVE)');
      } catch (e) { console.error('[clearDB]', e); }
    }, 86400000);
    if (typeof id?.unref === 'function') id.unref();
  }
}

export default {
  initDB, getUser, setUser, getChat, setChat, getChatUser, setChatUser,
  getSettings, setSettings, getCharacter, setCharacter, getStickersPack,
  setStickersPack, deletedb, setCreate, clearCache, clearDB, flushDirty, getStatsSummary, db
};
