import subAiFs from 'fs';
const SUB_AI_FILE = './data/subbot_ai.json';
const loadSubAI = () => { try { const d = JSON.parse(subAiFs.readFileSync(SUB_AI_FILE, 'utf8')); return { disabled: d.disabled || {}, profiles: d.profiles || {} }; } catch { return { disabled: {}, profiles: {} }; } };
const saveSubAI = (d) => { try { subAiFs.mkdirSync('./data', { recursive: true }); } catch {} subAiFs.writeFileSync(SUB_AI_FILE, JSON.stringify(d, null, 2)); };

import http from 'http';
import fs from 'fs';
import path from 'path';
import chalk from 'chalk';
import db from '#db';
import {
  getTokenByNumber,
  validateTokenForPairing,
  updateSubbotConfig,
  getSubbotConfig,
  formatRemaining,
  changeTokenNumber,
} from './tokens.js';
import {
  normalizeSubbotPhone,
  startSubbot,
  getActiveSubbots,
  stopSubbot,
} from './subbots.js';

const DEFAULT_SEPARATOR = '┄꯭ׄ┄꯭┄꯭ׄ┄꯭┄꯭ׄ┄┄꯭ׄ┄꯭──︦͟─┄┄꯭ׄ ┄꯭┄꯭ׄ┄꯭ׄ┄꯭ ─︦┄꯭ׄ ┄꯭┄';
const PORT = Number(process.env.WEB_API_PORT || 3005);
const ALLOWED_ORIGIN = process.env.WEB_API_ORIGIN || '*';
const UPLOADS_DIR = path.resolve('./uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Estado en vivo de vinculaciones iniciadas desde la web
const webPairings = new Map(); // phone -> { status, code, rawCode, message, updatedAt }
const PAIRING_TTL = 30 * 60 * 1000;

const prunePairingsInterval = setInterval(() => {
  const now = Date.now();
  for (const [phone, entry] of webPairings) {
    if (now - (entry.updatedAt || 0) > PAIRING_TTL) {
      webPairings.delete(phone);
    }
  }
}, 10 * 60 * 1000);
if (typeof prunePairingsInterval?.unref === 'function') prunePairingsInterval.unref();

let serverInstance = null;

const MIME_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
};

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res, statusCode, payload) {
  setCors(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > maxBytes) {
        req.destroy();
        reject(new Error('El archivo o payload es demasiado grande (máx. 5 MB).'));
      }
    });
    req.on('end', () => {
      if (!data.trim()) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('JSON inválido.'));
      }
    });
    req.on('error', reject);
  });
}

function cleanOldSubbotUploads(cleanPhone) {
  try {
    const prefix = `subbot_${cleanPhone}_`;
    for (const file of fs.readdirSync(UPLOADS_DIR)) {
      if (file.startsWith(prefix)) {
        try { fs.unlinkSync(path.join(UPLOADS_DIR, file)); } catch {}
      }
    }
  } catch {}
}

function syncConfigToSqlite(phone, { botName, prefix, menuImage }) {
  try {
    const clean = normalizeSubbotPhone(phone);
    if (!clean) return;
    const botJid = `${clean}@s.whatsapp.net`;

    if (typeof db.getSettings === 'function') {
      db.getSettings(botJid);
    }

    const patch = {};
    if (typeof botName === 'string' && botName.trim()) {
      patch.botname = botName.trim();
      patch.namebot = botName.trim();
    }
    if (typeof prefix === 'string' && prefix.trim()) {
      patch.prefix = [prefix.trim()];
    }
    if (typeof menuImage === 'string') {
      patch.banner = menuImage.trim();
    }

    if (Object.keys(patch).length > 0 && typeof db.setSettings === 'function') {
      db.setSettings(botJid, patch);
      if (typeof db.flushDirty === 'function') {
        db.flushDirty(`set:${botJid}`);
      }
    }
  } catch (err) {
    console.error('[syncConfigToSqlite]', err);
  }
}

function isPhoneConnected(phone) {
  const clean = normalizeSubbotPhone(phone);
  return getActiveSubbots().some((b) => b.phone === clean);
}

async function handleRequest(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  try {
    // 0. Servir imágenes subidas
    if (req.method === 'GET' && pathname.startsWith('/uploads/')) {
      const fileName = path.basename(pathname.slice('/uploads/'.length));
      const filePath = path.join(UPLOADS_DIR, fileName);
      if (!fileName || !fs.existsSync(filePath)) {
        return sendJson(res, 404, { ok: false, message: 'Imagen no encontrada.' });
      }
      const ext = path.extname(fileName).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000'
      });
      return fs.createReadStream(filePath).pipe(res);
    }

    // 1. Salud del servidor
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        activeSubbots: getActiveSubbots().length
      });
    }

    // 2. Validar token (pestaña Vincular)
    if (req.method === 'POST' && pathname === '/api/token/validate') {
      const { token, phone } = await readBody(req);
      const check = validateTokenForPairing(token, phone || null);
      if (!check.valid) {
        return sendJson(res, 400, { ok: false, valid: false, message: check.reason });
      }
      const t = check.token;
      return sendJson(res, 200, {
        ok: true,
        valid: true,
        token: {
          code: t.code,
          status: t.status,
          boundNumber: t.boundNumber,
          remaining: t.status === 'libre'
            ? (t.durationMs ? `${Math.round(t.durationMs / 86400000)}d al activar` : 'Permanente')
            : formatRemaining(t.expiresAt)
        }
      });
    }

    // 3. Iniciar vinculación y devolver código RAPH - XXXX (pestaña Vincular)
    if (req.method === 'POST' && pathname === '/api/subbot/pair') {
      const { token, phone } = await readBody(req);
      const clean = normalizeSubbotPhone(phone);
      if (!clean || clean.length < 10 || clean.length > 15) {
        return sendJson(res, 400, {
          ok: false,
          message: 'Número inválido. Incluye el código de país (ej: 584121234567).'
        });
      }

      const check = validateTokenForPairing(token, clean);
      if (!check.valid) {
        return sendJson(res, 400, { ok: false, message: check.reason });
      }

      webPairings.set(clean, {
        status: 'generating',
        code: null,
        rawCode: null,
        message: 'Generando código de vinculación...',
        updatedAt: Date.now()
      });

      const pairingResult = await new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            reject(new Error('Tiempo agotado esperando el código de WhatsApp. Intenta de nuevo.'));
          }
        }, 25000);

        startSubbot({
          phone: clean,
          tokenCode: check.token.code,
          isPairing: true,
          onCode: async (formattedCode, rawCode) => {
            webPairings.set(clean, {
              status: 'waiting',
              code: formattedCode,
              rawCode,
              message: 'Código generado. Ingresa el código en WhatsApp.',
              updatedAt: Date.now()
            });
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve({ formattedCode, rawCode });
            }
          },
          onOpen: async (subSock, tokenData) => {
            webPairings.set(clean, {
              status: 'connected',
              code: null,
              rawCode: null,
              message: `Sub-Bot conectado correctamente (${subSock.user?.name || '+' + clean}).`,
              remaining: formatRemaining(tokenData.expiresAt),
              updatedAt: Date.now()
            });
          },
          onFail: async (reasonText) => {
            webPairings.set(clean, {
              status: 'failed',
              code: null,
              rawCode: null,
              message: reasonText || 'La vinculación falló.',
              updatedAt: Date.now()
            });
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              reject(new Error(reasonText || 'No se pudo generar el código.'));
            }
          }
        }).catch((err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(err);
          }
        });
      });

      return sendJson(res, 200, {
        ok: true,
        phone: clean,
        code: pairingResult.formattedCode,
        rawCode: pairingResult.rawCode,
        status: 'waiting'
      });
    }

    // 4. Consultar estado de vinculación / conexión en vivo
    if (req.method === 'GET' && pathname === '/api/subbot/status') {
      const phone = normalizeSubbotPhone(url.searchParams.get('phone') || '');
      if (!phone) return sendJson(res, 400, { ok: false, message: 'Falta el parámetro phone.' });

      const connected = isPhoneConnected(phone);
      const live = webPairings.get(phone) || null;
      const token = getTokenByNumber(phone);

      return sendJson(res, 200, {
        ok: true,
        phone,
        connected,
        pairingStatus: connected ? 'connected' : (live?.status || 'idle'),
        message: connected ? 'Sub-Bot conectado y activo.' : (live?.message || ''),
        tokenStatus: token?.status || null,
        remaining: token ? formatRemaining(token.expiresAt) : null
      });
    }

    // 5. Entrar a Personalizar solo con el número del bot (pestaña Personalizar)
    if ((req.method === 'POST' || req.method === 'GET') && pathname === '/api/subbot/config') {
      const rawPhone = req.method === 'GET'
        ? url.searchParams.get('phone')
        : (await readBody(req)).phone;

      const clean = normalizeSubbotPhone(rawPhone);
      if (!clean) {
        return sendJson(res, 400, { ok: false, message: 'Ingresa el número del sub-bot.' });
      }

      const token = getTokenByNumber(clean);
      if (!token) {
        return sendJson(res, 404, {
          ok: false,
          message: 'No se encontró ningún sub-bot registrado con ese número.'
        });
      }
      if (token.status === 'revocado' || token.status === 'expirado') {
        return sendJson(res, 403, {
          ok: false,
          message: `La licencia de este sub-bot está ${token.status}.`
        });
      }

      const botJid = `${clean}@s.whatsapp.net`;
      const dbCfg = db.getSettings(botJid) || {};
      const tokenCfg = getSubbotConfig(clean);
        const subAiRead = loadSubAI();
        const aiProf = subAiRead.profiles[clean] || {};

      const dbPrefix = Array.isArray(dbCfg.prefix)
        ? (dbCfg.prefix[0] || '')
        : (typeof dbCfg.prefix === 'string' ? dbCfg.prefix : '');

      return sendJson(res, 200, {
        ok: true,
        phone: clean,
        connected: isPhoneConnected(clean),
        tokenStatus: token.status,
        remaining: formatRemaining(token.expiresAt),
        config: {
          botName: dbCfg.botname || dbCfg.namebot || tokenCfg.botName || 'Raphael Bot',
          prefix: dbPrefix || tokenCfg.prefix || '!',
          menuImage: dbCfg.banner || tokenCfg.menuImage || '',
          menuCmdIcon: tokenCfg.menuCmdIcon || '✨',
          menuDescIcon: tokenCfg.menuDescIcon || '☞︎',
          menuSeparator: tokenCfg.menuSeparator !== undefined ? tokenCfg.menuSeparator : DEFAULT_SEPARATOR,
                aiName: aiProf.name || '',
                aiPrompt: aiProf.prompt || '',
                aiDisabled: Boolean(subAiRead.disabled[clean])
        }
      });
    }

    // 6. Subir imagen desde el dispositivo (pestaña Personalizar)
    if (req.method === 'POST' && pathname === '/api/upload') {
      const { phone, imageBase64 } = await readBody(req);
      const clean = normalizeSubbotPhone(phone);
      if (!clean) {
        return sendJson(res, 400, { ok: false, message: 'Falta el número del sub-bot.' });
      }

      const token = getTokenByNumber(clean);
      if (!token || token.status === 'revocado' || token.status === 'expirado') {
        return sendJson(res, 403, { ok: false, message: 'Sub-bot no autorizado para subir imágenes.' });
      }

      const match = String(imageBase64 || '').match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i);
      if (!match) {
        return sendJson(res, 400, { ok: false, message: 'Formato no válido. Usa JPG, PNG, WEBP o GIF.' });
      }

      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 5 * 1024 * 1024) {
        return sendJson(res, 400, { ok: false, message: 'La imagen supera el límite de 5 MB.' });
      }

      cleanOldSubbotUploads(clean);
      const fileName = `subbot_${clean}_${Date.now()}.${ext}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, fileName), buffer);

      const proto = req.headers['x-forwarded-proto'] || 'https';
      const host = req.headers.host || 'api.raphaelbot.com';
      const publicUrl = `${proto}://${host}/uploads/${fileName}`;

      return sendJson(res, 200, { ok: true, url: publicUrl });
    }

    // 7. Guardar personalización (pestaña Personalizar)
    if (req.method === 'POST' && pathname === '/api/subbot/change-number') {
  const { oldPhone, newPhone, pin, code } = await readBody(req);
  const oldC = normalizeSubbotPhone(oldPhone), newC = normalizeSubbotPhone(newPhone), p = String(pin || code || '').trim();
  if (!oldC || !newC) return sendJson(res, 400, { ok: false, message: 'Ingresa ambos números con código de país.' });
  if (!p) return sendJson(res, 400, { ok: false, message: 'Ingresa tu PIN de 4 dígitos o Token.' });
  try {
    let tokenCode = p;
    if (/^\d{4}$/.test(p)) {
      const r = await fetch('https://pin.raphaelbot.com/pin/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: oldC, pin: p }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.message || 'PIN de 4 dígitos incorrecto.');
      tokenCode = null;
    }
    const up = changeTokenNumber(oldC, newC, tokenCode);
    await stopSubbot(oldC, { deleteSession: true }).catch(() => {});
    webPairings.delete(oldC);
            const subAiMove = loadSubAI();
            let aiMoved = false;
            if (subAiMove.profiles[oldC]) { subAiMove.profiles[newC] = subAiMove.profiles[oldC]; delete subAiMove.profiles[oldC]; aiMoved = true; }
            if (subAiMove.disabled[oldC]) { subAiMove.disabled[newC] = subAiMove.disabled[oldC]; delete subAiMove.disabled[oldC]; aiMoved = true; }
            if (aiMoved) saveSubAI(subAiMove);
    return sendJson(res, 200, { ok: true, oldPhone: oldC, newPhone: newC, remaining: formatRemaining(up.expiresAt), message: 'Número cambiado conservando tu PIN, tiempo y personalización.' });
  } catch (e) { return sendJson(res, 400, { ok: false, message: e.message || 'Error al cambiar número.' }); }
}
      if (req.method === 'POST' && pathname === '/api/subbot/config/save') {
      const {
        phone,
        botName,
        prefix,
        menuImage,
        menuCmdIcon,
        menuDescIcon,
        menuSeparator,
            aiName,
            aiPrompt
      } = await readBody(req);
      const clean = normalizeSubbotPhone(phone);
      if (!clean) {
        return sendJson(res, 400, { ok: false, message: 'Falta el número del sub-bot.' });
      }

      const token = getTokenByNumber(clean);
      if (!token) {
        return sendJson(res, 404, {
          ok: false,
          message: 'No se encontró ningún sub-bot registrado con ese número.'
        });
      }
      if (token.status === 'revocado' || token.status === 'expirado') {
        return sendJson(res, 403, {
          ok: false,
          message: `No puedes editar porque la licencia está ${token.status}.`
        });
      }

      const updated = updateSubbotConfig(token.code, {
        botName,
        prefix,
        menuImage,
        menuCmdIcon,
        menuDescIcon,
        menuSeparator
      });
      syncConfigToSqlite(clean, updated);
        const subAiSave = loadSubAI();
        if (aiName !== undefined || aiPrompt !== undefined) {
            const cleanAiName = String(aiName ?? (subAiSave.profiles[clean]?.name || '')).trim().slice(0, 30);
            const cleanAiPrompt = String(aiPrompt ?? (subAiSave.profiles[clean]?.prompt || '')).trim().slice(0, 500);
            if (!cleanAiName && !cleanAiPrompt) delete subAiSave.profiles[clean];
            else subAiSave.profiles[clean] = { name: cleanAiName, prompt: cleanAiPrompt };
            saveSubAI(subAiSave);
        }
        const savedAi = subAiSave.profiles[clean] || {};

      return sendJson(res, 200, {
        ok: true,
        message: 'Configuración guardada correctamente.',
        config: { ...updated, aiName: savedAi.name || '', aiPrompt: savedAi.prompt || '', aiDisabled: Boolean(subAiSave.disabled[clean]) }
      });
    }

    return sendJson(res, 404, { ok: false, message: 'Ruta no encontrada.' });
  } catch (err) {
    return sendJson(res, 500, { ok: false, message: err?.message || 'Error interno del servidor.' });
  }
}

export function startWebApi() {
  if (serverInstance) return serverInstance;
  serverInstance = http.createServer(handleRequest);
  serverInstance.on('error', (err) => {
    console.error(chalk.bgRed.white.bold('[ WEB API ✘ ]'), chalk.redBright(err?.message || err));
  });
  serverInstance.listen(PORT, '0.0.0.0', () => {
    console.log(chalk.bgMagenta.white.bold('[ WEB API ]'), chalk.cyanBright(`Escuchando en http://0.0.0.0:${PORT}`));
  });
  return serverInstance;
}

export function stopWebApi() {
  if (serverInstance) {
    try { serverInstance.close(); } catch {}
    serverInstance = null;
  }
}
