import http from 'http';
import chalk from 'chalk';
import db from '#db';
import {
  cleanNumber,
  getTokenByNumber,
  validateTokenForPairing,
  updateSubbotConfig,
  getSubbotConfig,
  formatRemaining
} from './tokens.js';
import {
  normalizeSubbotPhone,
  startSubbot,
  getActiveSubbots
} from './subbots.js';

const PORT = Number(process.env.WEB_API_PORT || 3005);
const ALLOWED_ORIGIN = process.env.WEB_API_ORIGIN || '*';

// Estado en vivo de vinculaciones iniciadas desde la web
const webPairings = new Map(); // phone -> { status, code, rawCode, message, updatedAt }

let serverInstance = null;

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

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1e6) {
        req.destroy();
        reject(new Error('Payload demasiado grande.'));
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

function syncConfigToSqlite(phone, { botName, prefix, menuImage }) {
  try {
    const botJid = `${cleanNumber(phone)}@s.whatsapp.net`;
    const patch = {};
    if (typeof botName === 'string' && botName.trim()) {
      patch.botname = botName.trim();
      patch.namebot = botName.trim();
    }
    if (typeof prefix === 'string' && prefix.trim()) {
      patch.prefix = prefix.trim();
    }
    if (typeof menuImage === 'string') {
      patch.banner = menuImage.trim();
      patch.menuImage = menuImage.trim();
      patch.icon = menuImage.trim();
    }
    if (Object.keys(patch).length > 0 && typeof db.setSettings === 'function') {
      db.setSettings(botJid, patch);
    }
  } catch {}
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

      return sendJson(res, 200, {
        ok: true,
        phone: clean,
        connected: isPhoneConnected(clean),
        tokenStatus: token.status,
        remaining: formatRemaining(token.expiresAt),
        config: {
          botName: dbCfg.botname || dbCfg.namebot || tokenCfg.botName || 'Raphael Bot',
          prefix: (dbCfg.prefix !== undefined && dbCfg.prefix !== null && dbCfg.prefix !== '')
            ? String(dbCfg.prefix)
            : (tokenCfg.prefix || '!'),
          menuImage: dbCfg.banner || dbCfg.menuImage || tokenCfg.menuImage || ''
        }
      });
    }

    // 6. Guardar personalización (pestaña Personalizar)
    if (req.method === 'POST' && pathname === '/api/subbot/config/save') {
      const { phone, botName, prefix, menuImage } = await readBody(req);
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

      const updated = updateSubbotConfig(token.code, { botName, prefix, menuImage });
      syncConfigToSqlite(clean, updated);

      return sendJson(res, 200, {
        ok: true,
        message: 'Configuración guardada correctamente.',
        config: updated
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
