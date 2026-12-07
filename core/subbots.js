import makeWASocket, {
  Browsers,
  makeCacheableSignalKeyStore,
  fetchLatestBaileysVersion,
  jidDecode,
  DisconnectReason,
  isJidBroadcast,
  isJidStatusBroadcast,
  isJidNewsletter,
  useSqliteAuthState,
  proto
} from 'baileys';
import pino from 'pino';
import chalk from 'chalk';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import NodeCache from 'node-cache';
import { Boom } from '@hapi/boom';
import main from '#main';
import events from '#events';
import {
  smsg,
  deleteCachedMeta,
  createMessageCache,
  patchGroupMetadata,
  getRawMeta
} from '#serialize';
import {
  cleanNumber,
  validateTokenForPairing,
  activateToken,
  getToken,
  getSubbotConfig,
  listTokens,
  formatRemaining
} from './tokens.js';

const SUBBOTS_DIR = path.join(process.cwd(), 'Sessions', 'SubBots');
const logger = pino({ level: 'silent' });
const activeSubbots = new Map();
const pendingPairings = new Map();

let versionCache = { value: null, expiresAt: 0 };
let watcherInterval = null;

if (!Array.isArray(global.conns)) global.conns = [];

const log = {
  info: (msg) => console.log(chalk.bgCyan.black.bold('[ SUB-BOT ]'), chalk.white(msg)),
  ok: (msg) => console.log(chalk.bgGreen.black.bold('[ SUB-BOT ✔ ]'), chalk.greenBright(msg)),
  warn: (msg) => console.log(chalk.bgYellow.black.bold('[ SUB-BOT ⚠ ]'), chalk.yellow(msg)),
  err: (msg) => console.log(chalk.bgRed.white.bold('[ SUB-BOT ✘ ]'), chalk.redBright(msg))
};

function generateCustomPairingCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = crypto.randomBytes(4);
  for (let i = 0; i < 4; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `RAPH${suffix}`;
}

export async function sendCopyButton(sock, jid, {
  title = '',
  body = '',
  footer = 'Raphael Bot • Sistema Premium',
  buttonText = '📋 Copiar',
  copyCode = '',
  quoted = undefined
}) {
  const fullBody = [title ? `*${title}*` : '', body].filter(Boolean).join('\n\n');
  try {
    const waMsg = proto.Message.fromObject({
      viewOnceMessage: {
        message: {
          messageContextInfo: {
            deviceListMetadata: {},
            deviceListMetadataVersion: 2
          },
          interactiveMessage: {
            body: { text: fullBody },
            footer: { text: footer },
            nativeFlowMessage: {
              buttons: [
                {
                  name: 'cta_copy',
                  buttonParamsJson: JSON.stringify({
                    display_text: buttonText,
                    id: 'copy_code',
                    copy_code: String(copyCode)
                  })
                }
              ]
            }
          }
        }
      }
    });

    await sock.relayMessage(jid, waMsg, {
      additionalNodes: [
        {
          tag: 'biz',
          attrs: {},
          content: [
            {
              tag: 'interactive',
              attrs: { type: 'native_flow', v: '1' },
              content: [
                {
                  tag: 'native_flow',
                  attrs: { v: '9', name: 'mixed' }
                }
              ]
            }
          ]
        }
      ]
    });
    return true;
  } catch (err) {
    await sock.sendMessage(jid, { text: fullBody }, { quoted });
    if (copyCode) {
      await sock.sendMessage(jid, { text: String(copyCode) });
    }
    return false;
  }
}

export function normalizeSubbotPhone(input) {
  let s = cleanNumber(input);
  if (!s) return '';
  if (s.startsWith('0')) s = s.replace(/^0+/, '');
  if (s.length === 10 && s.startsWith('3')) s = '57' + s;
  if (s.startsWith('52') && !s.startsWith('521') && s.length >= 12) s = '521' + s.slice(2);
  if (s.startsWith('54') && !s.startsWith('549') && s.length >= 11) s = '549' + s.slice(2);
  return s;
}

async function getBaileysVersion(forceRefresh = false) {
  if (!forceRefresh && versionCache.value && Date.now() < versionCache.expiresAt) {
    return versionCache.value;
  }
  try {
    const latest = await fetchLatestBaileysVersion();
    versionCache.value = latest.version;
    versionCache.expiresAt = Date.now() + 60 * 60 * 1000;
  } catch {
    if (!versionCache.value) versionCache.value = [2, 3000, 1033105955];
  }
  return versionCache.value;
}

function syncGlobalConns() {
  global.conns = [];
  for (const entry of activeSubbots.values()) {
    if (entry.ready && entry.sock) global.conns.push(entry.sock);
  }
}

function destroySocket(sock) {
  if (!sock) return;
  try { sock.ev.removeAllListeners(); } catch {}
  try { sock.ws?.close(); } catch {}
  try { sock.end?.(new Error('subbot_closed')); } catch {}
  try { sock.msgRetryCounterCache?.close(); } catch {}
}

function removeSessionDir(phone) {
  const dir = path.join(SUBBOTS_DIR, phone);
  try {
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  } catch {}
}

export async function stopSubbot(phone, { deleteSession = false } = {}) {
  const clean = normalizeSubbotPhone(phone);
  const entry = activeSubbots.get(clean);
  if (entry) {
    entry.stopping = true;
    if (entry.pairingTimer) clearTimeout(entry.pairingTimer);
    if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
    destroySocket(entry.sock);
    try { entry.authClose?.(); } catch {}
    activeSubbots.delete(clean);
    syncGlobalConns();
  }
  if (deleteSession) removeSessionDir(clean);
}

export async function startSubbot({
  phone,
  tokenCode,
  isPairing = false,
  onCode = null,
  onOpen = null,
  onFail = null,
  retries = 0,
  forceVersionRefresh = false
}) {
  const clean = normalizeSubbotPhone(phone);
  if (!clean || clean.length < 10 || clean.length > 15) {
    throw new Error('Número inválido. Incluye el código de país (ej: 584121234567).');
  }

  const check = validateTokenForPairing(tokenCode, clean);
  if (!check.valid) throw new Error(check.reason);

  if (isPairing) {
    await stopSubbot(clean, { deleteSession: true });
  } else if (activeSubbots.has(clean)) {
    await stopSubbot(clean, { deleteSession: false });
  }

  const sessionDir = path.join(SUBBOTS_DIR, clean);
  fs.mkdirSync(sessionDir, { recursive: true });

  const { state, saveCreds, close } = await useSqliteAuthState({
    dbPath: path.join(sessionDir, 'creds.db')
  });

  const version = await getBaileysVersion(forceVersionRefresh);
  const msgCache = createMessageCache(2000);
  const msgRetryCounterCache = new NodeCache({ stdTTL: 3600, checkperiod: 600, useClones: false });

  const sock = makeWASocket({
    version,
    logger,
    browser: Browsers.macOS('Chrome'),
    printQRInTerminal: false,
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    fireInitQueries: false,
    generateHighQualityLinkPreview: false,
    shouldIgnoreJid: (jid) => isJidBroadcast(jid) || isJidStatusBroadcast(jid) || isJidNewsletter(jid),
    keepAliveIntervalMs: 15000,
    connectTimeoutMs: 20000,
    defaultQueryTimeoutMs: 20000,
    retryRequestDelayMs: 1500,
    transactionOpts: { maxCommitRetries: 10, delayBetweenTriesMs: 3000 },
    emitOwnEvents: false,
    msgRetryCounterCache,
    cachedGroupMetadata: async (jid) => getRawMeta(jid) ?? undefined,
    getMessage: msgCache.getMessage
  });

  sock.isMainBot = false;
  sock.isSubBot = true;
  sock.subbotNumber = clean;
  sock.subbotToken = check.token.code;
  sock.getSubbotConfig = () => getSubbotConfig(clean);
  sock.msgRetryCounterCache = msgRetryCounterCache;

  patchGroupMetadata(sock);
  msgCache.bind(sock.ev);

  sock.sendText = (jid, text, quoted = '', options) =>
    sock.sendMessage(jid, { text, ...options }, { quoted });

  sock.decodeJid = (jid) => {
    if (!jid) return jid;
    if (/:\d+@/gi.test(jid)) {
      const decode = jidDecode(jid) || {};
      return (decode.user && decode.server && decode.user + '@' + decode.server) || jid;
    }
    return jid;
  };

  const entry = {
    phone: clean,
    tokenCode: check.token.code,
    sock,
    authClose: close,
    bootTime: Date.now(),
    ready: false,
    stopping: false,
    closedHandled: false,
    isPairingPending: isPairing,
    notifiedResult: false,
    retries,
    pairingTimer: null,
    reconnectTimer: null
  };

  activeSubbots.set(clean, entry);
  sock.ev.on('creds.update', saveCreds);

  const notifyFailOnce = async (reasonText) => {
    if (entry.notifiedResult) return;
    entry.notifiedResult = true;
    if (typeof onFail === 'function') {
      try { await onFail(reasonText); } catch {}
    }
  };

  if (isPairing && !state.creds.registered) {
    setTimeout(async () => {
      try {
        if (entry.stopping || state.creds.registered) return;
        const customCode = generateCustomPairingCode();
        const rawCode = await sock.requestPairingCode(clean, customCode);
        const cleanCode = String(rawCode || customCode).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        const formatted = cleanCode.match(/.{1,4}/g)?.join(' - ') || cleanCode;
        log.info(`Código generado para +${clean}: ${formatted}`);
        if (typeof onCode === 'function') await onCode(formatted, cleanCode);
      } catch (err) {
        log.err(`Error generando código para +${clean}: ${err?.message || err}`);
        await notifyFailOnce(`No se pudo generar el código: ${err?.message || err}`);
        await stopSubbot(clean, { deleteSession: true });
      }
    }, 3000);

    entry.pairingTimer = setTimeout(async () => {
      if (!entry.ready && !entry.stopping) {
        log.warn(`Tiempo de vinculación expirado para +${clean}`);
        await notifyFailOnce('Se agotó el tiempo de espera (2 minutos) sin vincular el dispositivo.');
        await stopSubbot(clean, { deleteSession: true });
      }
    }, 2 * 60 * 1000);
  }

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (!entry.ready || entry.stopping) return;
    if (type !== 'notify') return;
    for (const msg of messages) {
      try {
        if (!msg?.message || msg.key?.remoteJid === 'status@broadcast') continue;
        if ((msg.messageTimestamp * 1000) < entry.bootTime) continue;
        if (msg.message.ephemeralMessage) msg.message = msg.message.ephemeralMessage.message;
        const m = await smsg(sock, msg, msgCache);
        if (typeof main === 'function') {
          main(sock, m, messages).catch(err =>
            log.err(`Main +${clean} » ${err?.message || err}`)
          );
        }
      } catch (err) {
        log.err(`Upsert +${clean} » ${err?.message || err}`);
      }
    }
  });

  sock.ev.on('group-participants.update', ({ id }) => deleteCachedMeta(id));
  sock.ev.on('groups.update', (updates) => {
    for (const u of updates) deleteCachedMeta(u.id);
  });

  try { await events(sock); } catch (err) { log.err(`Events +${clean} » ${err?.message || err}`); }

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect } = update;

    if (connection === 'open') {
      if (entry.pairingTimer) {
        clearTimeout(entry.pairingTimer);
        entry.pairingTimer = null;
      }
      entry.bootTime = entry.isPairingPending ? Date.now() : (Date.now() - 8000);
      entry.retries = 0;
      entry.ready = true;
      entry.isPairingPending = false;

      const updatedToken = activateToken(entry.tokenCode, clean);
      syncGlobalConns();

      const name = sock.user?.name || `+${clean}`;
      log.ok(`Conectado: ${name} (+${clean}) | Token: ${updatedToken.code}`);
      if (!entry.notifiedResult && typeof onOpen === 'function') {
        entry.notifiedResult = true;
        try { await onOpen(sock, updatedToken); } catch {}
      }
    }

    if (connection === 'close') {
      if (entry.stopping || entry.closedHandled) return;
      entry.closedHandled = true;
      entry.ready = false;
      syncGlobalConns();
      destroySocket(sock);
      try { entry.authClose?.(); } catch {}

      const reason = new Boom(lastDisconnect?.error)?.output?.statusCode || 0;
      const tokenNow = getToken(entry.tokenCode);

      if (!tokenNow || tokenNow.status === 'expirado' || tokenNow.status === 'revocado') {
        log.warn(`+${clean} detenido porque su token está ${tokenNow?.status || 'inválido'}.`);
        await notifyFailOnce(`El token está ${tokenNow?.status || 'inválido'}.`);
        activeSubbots.delete(clean);
        return;
      }

      if ([
        DisconnectReason.loggedOut,
        DisconnectReason.forbidden,
        DisconnectReason.multideviceMismatch,
        DisconnectReason.badSession
      ].includes(reason)) {
        log.warn(`+${clean} desvinculado (${reason}), limpiando sesión.`);
        if (entry.isPairingPending) {
          await notifyFailOnce(`La vinculación fue rechazada o cancelada (código ${reason}).`);
        }
        activeSubbots.delete(clean);
        removeSessionDir(clean);
        return;
      }

      if (reason === DisconnectReason.connectionReplaced) {
        log.warn(`+${clean} reemplazado por otra conexión.`);
        if (entry.isPairingPending) {
          await notifyFailOnce('La conexión fue reemplazada por otra sesión.');
        }
        activeSubbots.delete(clean);
        return;
      }

      if (entry.isPairingPending && reason === DisconnectReason.restartRequired) {
        log.info(`+${clean} completando vinculación (reinicio requerido)...`);
        entry.reconnectTimer = setTimeout(() => {
          if (entry.stopping) return;
          startSubbot({
            phone: clean,
            tokenCode: entry.tokenCode,
            isPairing: false,
            onOpen,
            onFail
          }).catch(async (e) => {
            log.err(`Error completando vinculación +${clean}: ${e?.message || e}`);
            await notifyFailOnce(`Error al finalizar la conexión: ${e?.message || e}`);
          });
        }, 1500);
        return;
      }

      const nextRetries = entry.retries + 1;
      if (entry.isPairingPending && nextRetries > 6) {
        log.err(`+${clean} superó los reintentos máximos de vinculación.`);
        await notifyFailOnce('Se superó el límite de reintentos al intentar conectar.');
        activeSubbots.delete(clean);
        return;
      }

      const needRefreshVersion = reason === 405;
      if (needRefreshVersion) versionCache.expiresAt = 0;

      const delayMs = Math.min(2500 * Math.max(1, nextRetries), 15000);
      log.warn(`+${clean} desconectado (${reason}), reconectando en ${(delayMs / 1000).toFixed(1)}s...`);

      entry.reconnectTimer = setTimeout(() => {
        if (entry.stopping) return;
        startSubbot({
          phone: clean,
          tokenCode: entry.tokenCode,
          isPairing: false,
          onOpen: entry.isPairingPending ? onOpen : null,
          onFail: entry.isPairingPending ? onFail : null,
          retries: nextRetries,
          forceVersionRefresh: needRefreshVersion
        }).catch(e =>
          log.err(`Error reconectando +${clean}: ${e?.message || e}`)
        );
      }, delayMs);
    }
  });

  return entry;
}

export async function autoReconnectSubbots() {
  const tokens = listTokens().filter(t => t.status === 'activo' && t.boundNumber);
  if (tokens.length === 0) return 0;

  let started = 0;
  for (const t of tokens) {
    const credsPath = path.join(SUBBOTS_DIR, t.boundNumber, 'creds.db');
    if (!fs.existsSync(credsPath)) continue;
    try {
      await startSubbot({ phone: t.boundNumber, tokenCode: t.code, isPairing: false });
      started++;
      await new Promise(r => setTimeout(r, 1500));
    } catch (e) {
      log.err(`No se pudo reconectar +${t.boundNumber}: ${e?.message || e}`);
    }
  }
  if (started > 0) log.ok(`Sub-Bots reconectados automáticamente: ${started}`);
  return started;
}

export function startExpirationWatcher() {
  if (watcherInterval) return;
  watcherInterval = setInterval(async () => {
    for (const [phone, entry] of activeSubbots.entries()) {
      const token = getToken(entry.tokenCode);
      if (!token || token.status === 'expirado' || token.status === 'revocado') {
        log.warn(`Desconectando +${phone} (token ${token?.status || 'eliminado'}).`);
        await stopSubbot(phone, { deleteSession: false });
      }
    }
  }, 60 * 1000);
  if (typeof watcherInterval.unref === 'function') watcherInterval.unref();
}

export function shutdownSubbots() {
  for (const entry of activeSubbots.values()) {
    entry.stopping = true;
    if (entry.pairingTimer) clearTimeout(entry.pairingTimer);
    if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
    destroySocket(entry.sock);
    try { entry.authClose?.(); } catch {}
  }
  activeSubbots.clear();
  syncGlobalConns();
}

export function getActiveSubbots() {
  const list = [];
  for (const entry of activeSubbots.values()) {
    if (!entry.ready) continue;
    const token = getToken(entry.tokenCode);
    list.push({
      phone: entry.phone,
      name: entry.sock?.user?.name || 'Sub-Bot',
      tokenCode: entry.tokenCode,
      remaining: token ? formatRemaining(token.expiresAt) : 'Desconocido',
      config: getSubbotConfig(entry.phone)
    });
  }
  return list;
}

export function setPendingPairing(chat, sender, tokenCode) {
  const key = `${chat}|${sender}`;
  pendingPairings.set(key, {
    tokenCode: String(tokenCode).trim().toUpperCase(),
    expiresAt: Date.now() + 3 * 60 * 1000
  });
}

export async function handlePendingPairing(sock, m) {
  if (!m || m.fromMe) return false;
  const key = `${m.chat}|${m.sender}`;
  const pending = pendingPairings.get(key);
  if (!pending) return false;

  if (Date.now() > pending.expiresAt) {
    pendingPairings.delete(key);
    return false;
  }

  const text = String(m.text || m.body || '').trim();
  if (!text) return false;

  if (/^(cancelar|cancel|salir)$/i.test(text)) {
    pendingPairings.delete(key);
    await m.reply('《✧》 Proceso de vinculación cancelado.');
    return true;
  }

  if (/^[!./#]/.test(text)) return false;

  const phone = normalizeSubbotPhone(text);
  if (phone.length < 10 || phone.length > 15) {
    await m.reply('《✧》 Número inválido. Escríbelo con código de país (ej: `584121234567`) o escribe `cancelar`.');
    return true;
  }

  pendingPairings.delete(key);
  await startPairingFlow({ sock, msg: m, tokenCode: pending.tokenCode, phone });
  return true;
}

export async function startPairingFlow({ sock, msg, tokenCode, phone }) {
  const clean = normalizeSubbotPhone(phone);
  const check = validateTokenForPairing(tokenCode, clean);
  if (!check.valid) {
    return msg.reply(`《✧》 ${check.reason}`);
  }

  await msg.reply(`《✧》 Token validado. Generando código de vinculación para *+${clean}*...`);

  try {
    await startSubbot({
      phone: clean,
      tokenCode: check.token.code,
      isPairing: true,
      onCode: async (formattedCode, rawCode) => {
        await sendCopyButton(sock, msg.chat, {
          title: '《✧》 Código de Vinculación',
          body:
            `1. Abre WhatsApp en *+${clean}*\n` +
            `2. Ve a *Dispositivos vinculados → Vincular dispositivo*\n` +
            `3. Elige *Vincular con el número de teléfono*\n` +
            `4. Ingresa este código:\n\n` +
            `*${formattedCode}*\n\n` +
            `Toca el botón de abajo para copiarlo.`,
          footer: 'Expira en 2 minutos',
          buttonText: '📋 Copiar código',
          copyCode: rawCode,
          quoted: msg
        });
      },
      onOpen: async (subSock, tokenData) => {
        const botName = subSock.user?.name || `+${clean}`;
        await sock.sendMessage(msg.chat, {
          text:
            `《✧》 *¡Sub-Bot conectado correctamente!*\n\n` +
            `• *Cuenta:* ${botName}\n` +
            `• *Número:* +${clean}\n` +
            `• *Token:* \`${tokenData.code}\`\n` +
            `• *Tiempo activo:* ${formatRemaining(tokenData.expiresAt)}`
        });
      },
      onFail: async (reasonText) => {
        await sock.sendMessage(msg.chat, {
          text:
            `《✧》 *La vinculación falló*\n\n` +
            `• *Número:* +${clean}\n` +
            `• *Motivo:* ${reasonText}\n\n` +
            `_Tu token sigue disponible, puedes intentarlo nuevamente._`
        });
      }
    });
  } catch (err) {
    await msg.reply(`《✧》 *La vinculación falló:* ${err?.message || err}`);
  }
}
