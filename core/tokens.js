import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export const GLOBAL_OWNERS = ['584125891414', '351924452859'];

const DATA_DIR = path.join(process.cwd(), 'data');
const TOKENS_FILE = path.join(DATA_DIR, 'tokens.json');

const DEFAULT_CONFIG = {
  botName: 'Raphael Bot',
  menuImage: '',
  prefix: '!',
  menuCmdIcon: '✨',
  menuDescIcon: '☞︎',
  menuSeparator: '┄꯭ׄ┄꯭┄꯭ׄ┄꯭┄꯭ׄ┄┄꯭ׄ┄꯭──︦͟─┄┄꯭ׄ ┄꯭┄꯭ׄ┄꯭ׄ┄꯭ ─︦┄꯭ׄ ┄꯭┄'
};

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(TOKENS_FILE)) {
    fs.writeFileSync(TOKENS_FILE, JSON.stringify({ tokens: {} }, null, 2));
  }
}

function readStore() {
  ensureStore();
  try {
    const raw = fs.readFileSync(TOKENS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.tokens !== 'object') return { tokens: {} };
    return parsed;
  } catch {
    return { tokens: {} };
  }
}

function writeStore(data) {
  ensureStore();
  const tmpFile = `${TOKENS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2));
  fs.renameSync(tmpFile, TOKENS_FILE);
}

export function cleanNumber(input) {
  return String(input || '').replace(/[^0-9]/g, '');
}

export function isGlobalOwner(jidOrNum) {
  const num = cleanNumber(String(jidOrNum || '').split('@')[0].split(':')[0]);
  return GLOBAL_OWNERS.includes(num);
}

export function parseDuration(str) {
  const s = String(str || '').trim().toLowerCase();
  if (!s || s === 'perm' || s === 'permanente' || s === '0') return null; // Permanente
  const match = s.match(/^(\d+)\s*(m|h|d|w)$/);
  if (!match) return undefined; // Formato inválido
  const amount = parseInt(match[1], 10);
  if (!Number.isFinite(amount) || amount <= 0) return undefined;
  const unit = match[2];
  const mult = {
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
    w: 7 * 24 * 60 * 60 * 1000
  };
  return amount * mult[unit];
}

export function formatRemaining(expiresAt) {
  if (!expiresAt) return 'Permanente';
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'Expirado';
  const days = Math.floor(diff / (24 * 60 * 60 * 1000));
  const hours = Math.floor((diff % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  const mins = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000));
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = crypto.randomBytes(4);
  for (let i = 0; i < 4; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `RAPH-BOT-${suffix}`;
}

export function createToken(durationStr = '30d', createdBy = '584125891414') {
  const durationMs = parseDuration(durationStr);
  if (durationMs === undefined) {
    throw new Error('Duración inválida. Usa formatos como: 24h, 7d, 30d, 1w o perm.');
  }

  const store = readStore();
  let code = generateCode();
  while (store.tokens[code]) code = generateCode();

  const tokenData = {
    code,
    status: 'libre', // libre | activo | expirado | revocado
    durationMs,
    createdAt: Date.now(),
    activatedAt: null,
    expiresAt: null,
    createdBy: cleanNumber(createdBy),
    boundNumber: null,
    config: { ...DEFAULT_CONFIG }
  };

  store.tokens[code] = tokenData;
  writeStore(store);
  return tokenData;
}

export function getToken(code) {
  const key = String(code || '').trim().toUpperCase();
  const store = readStore();
  const token = store.tokens[key];
  if (!token) return null;

  if (token.status === 'activo' && token.expiresAt && Date.now() >= token.expiresAt) {
    token.status = 'expirado';
    store.tokens[key] = token;
    writeStore(store);
  }
  return token;
}

export function getTokenByNumber(phoneNumber) {
  const num = cleanNumber(phoneNumber);
  if (!num) return null;
  const store = readStore();
  let changed = false;
  const matches = [];

  for (const token of Object.values(store.tokens)) {
    if (token.boundNumber === num) {
      if (token.status === 'activo' && token.expiresAt && Date.now() >= token.expiresAt) {
        token.status = 'expirado';
        changed = true;
      }
      matches.push(token);
    }
  }
  if (changed) writeStore(store);
  if (matches.length === 0) return null;

  const active = matches
    .filter(t => t.status === 'activo')
    .sort((a, b) => (b.activatedAt || b.createdAt || 0) - (a.activatedAt || a.createdAt || 0));
  if (active.length > 0) return active[0];

  matches.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return matches[0];
}

export function validateTokenForPairing(code, phoneNumber = null) {
  const token = getToken(code);
  if (!token) return { valid: false, reason: 'El token no existe.' };
  if (token.status === 'revocado') return { valid: false, reason: 'Este token fue revocado.' };
  if (token.status === 'expirado') return { valid: false, reason: 'Este token ya expiró.' };

  if (phoneNumber && token.boundNumber) {
    const clean = cleanNumber(phoneNumber);
    if (token.boundNumber !== clean) {
      return { valid: false, reason: `Este token ya está vinculado a otro número (+${token.boundNumber}).` };
    }
  }

  return { valid: true, token };
}

export function activateToken(code, phoneNumber) {
  const key = String(code || '').trim().toUpperCase();
  const num = cleanNumber(phoneNumber);
  const store = readStore();
  const token = store.tokens[key];
  if (!token) throw new Error('Token no encontrado.');

  if (!token.activatedAt) {
    token.activatedAt = Date.now();
    token.expiresAt = token.durationMs ? token.activatedAt + token.durationMs : null;
  }
  token.boundNumber = num;
  token.status = 'activo';

  store.tokens[key] = token;
  writeStore(store);
  return token;
}

export function updateSubbotConfig(code, partialConfig = {}) {
  const key = String(code || '').trim().toUpperCase();
  const store = readStore();
  const token = store.tokens[key];
  if (!token) throw new Error('Token no encontrado.');

  const next = { ...DEFAULT_CONFIG, ...(token.config || {}) };
  if (typeof partialConfig.botName === 'string' && partialConfig.botName.trim()) {
    next.botName = partialConfig.botName.trim().slice(0, 40);
  }
  if (typeof partialConfig.menuImage === 'string') {
    next.menuImage = partialConfig.menuImage.trim();
  }
  if (typeof partialConfig.prefix === 'string' && partialConfig.prefix.trim()) {
    next.prefix = partialConfig.prefix.trim().slice(0, 3);
  }
  if (typeof partialConfig.menuCmdIcon === 'string' && partialConfig.menuCmdIcon.trim()) {
    next.menuCmdIcon = partialConfig.menuCmdIcon.trim().slice(0, 16);
  }
  if (typeof partialConfig.menuDescIcon === 'string' && partialConfig.menuDescIcon.trim()) {
    next.menuDescIcon = partialConfig.menuDescIcon.trim().slice(0, 16);
  }
  if (typeof partialConfig.menuSeparator === 'string') {
    next.menuSeparator = partialConfig.menuSeparator.trim().slice(0, 120);
  }

  token.config = next;
  store.tokens[key] = token;
  writeStore(store);
  return token.config;
}

export function getSubbotConfig(phoneNumber) {
  const token = getTokenByNumber(phoneNumber);
  return { ...DEFAULT_CONFIG, ...(token?.config || {}) };
}

export function revokeToken(code) {
  const key = String(code || '').trim().toUpperCase();
  const store = readStore();
  const token = store.tokens[key];
  if (!token) return null;

  token.status = 'revocado';
  store.tokens[key] = token;
  writeStore(store);
  return token;
}

export function deleteToken(code) {
  const key = String(code || '').trim().toUpperCase();
  const store = readStore();
  const token = store.tokens[key];
  if (!token) return null;

  delete store.tokens[key];
  writeStore(store);
  return token;
}

export function renewToken(code, durationStr) {
  const durationMs = parseDuration(durationStr);
  if (durationMs === undefined) {
    throw new Error('Duración inválida. Usa formatos como: 24h, 7d, 30d, 1w o perm.');
  }

  const key = String(code || '').trim().toUpperCase();
  const store = readStore();
  const token = store.tokens[key];
  if (!token) return null;

  if (durationMs === null) {
    token.durationMs = null;
    token.expiresAt = null;
  } else if (!token.activatedAt) {
    token.durationMs = (token.durationMs || 0) + durationMs;
  } else {
    const base = token.expiresAt && token.expiresAt > Date.now() ? token.expiresAt : Date.now();
    token.expiresAt = base + durationMs;
  }

  token.status = token.boundNumber ? 'activo' : 'libre';
  store.tokens[key] = token;
  writeStore(store);
  return token;
}

export function listTokens() {
  const store = readStore();
  let changed = false;
  const list = Object.values(store.tokens).map(t => {
    if (t.status === 'activo' && t.expiresAt && Date.now() >= t.expiresAt) {
      t.status = 'expirado';
      changed = true;
    }
    return t;
  });
  if (changed) writeStore(store);
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export function changeTokenNumber(oldP, newP, code = null) {
  const oldN = cleanNumber(oldP), newN = cleanNumber(newP);
  if (!oldN || !newN || newN.length < 8) throw new Error('Número inválido.');
  if (oldN === newN) throw new Error('El número nuevo debe ser diferente al actual.');
  const store = readStore();
  let key = code ? String(code).trim().toUpperCase() : null;
  let tok = key ? store.tokens[key] : null;
  if (!tok && !key) {
    for (const [k, v] of Object.entries(store.tokens)) {
      if (v && cleanNumber(v.boundNumber) === oldN && v.status !== 'revocado' && v.status !== 'expirado' && !(v.expiresAt && Date.now() > v.expiresAt)) {
        key = k; tok = v; break;
      }
    }
  }
  if (!tok) throw new Error('Token o licencia no encontrada.');
  if (tok.status === 'revocado' || tok.status === 'expirado' || (tok.expiresAt && Date.now() > tok.expiresAt)) throw new Error('La licencia no está activa.');
  if (cleanNumber(tok.boundNumber) !== oldN) throw new Error('Ese código no corresponde a este número.');
  for (const [k, v] of Object.entries(store.tokens)) {
    if (k !== key && v && v.status !== 'revocado' && v.status !== 'expirado' && !(v.expiresAt && Date.now() > v.expiresAt) && cleanNumber(v.boundNumber) === newN) throw new Error('El número nuevo ya tiene otra licencia activa.');
  }
  tok.boundNumber = newN; store.tokens[key] = tok; writeStore(store);
  return { code: key, ...tok };
}
