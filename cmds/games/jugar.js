import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

// ==================== CONFIGURA ESTO UNA SOLA VEZ ====================
const BASE_EMU_URL = 'https://raphaelbot.com/pesta%C3%B1as/juegos.html'; // Verifica que sea tu dominio exacto
const WEB_REPO_DIR = '/root/Raphael-pag';                                // Ruta del repo web clonado en el VPS
const AUTO_GIT_PUSH = true;                                              // Sube los juegos solos a GitHub
const OWNER_NUMBERS = ['584125891414'];                                  // Números autorizados para gestionar juegos
// =====================================================================

const WEB_PESTANAS_DIR = path.join(WEB_REPO_DIR, 'pestañas');
const GAMES_DIR = path.join(WEB_PESTANAS_DIR, 'juegos');
const ROMS_DIR = path.join(GAMES_DIR, 'roms');
const COVERS_DIR = path.join(GAMES_DIR, 'covers');
const CATALOG_FILE = path.join(GAMES_DIR, 'games.json');
const ITCH_CACHE = path.join(process.cwd(), 'itch_games.json');

const EXT_TO_CORE = {
  '.nes': { core: 'nes', console: 'NES' },
  '.gba': { core: 'gba', console: 'GBA' },
  '.gb':  { core: 'gb', console: 'Game Boy' },
  '.gbc': { core: 'gbc', console: 'Game Boy Color' },
  '.sfc': { core: 'snes', console: 'SNES' },
  '.smc': { core: 'snes', console: 'SNES' },
  '.md':  { core: 'segaMD', console: 'Sega Genesis' },
  '.gen': { core: 'segaMD', console: 'Sega Genesis' },
  '.n64': { core: 'n64', console: 'Nintendo 64' },
  '.z64': { core: 'n64', console: 'Nintendo 64' },
  '.nds': { core: 'nds', console: 'Nintendo DS' },
};

const CONSOLE_ALIASES = {
  nes: { core: 'nes', console: 'NES' },
  gba: { core: 'gba', console: 'GBA' },
  gb: { core: 'gb', console: 'Game Boy' },
  gbc: { core: 'gbc', console: 'Game Boy Color' },
  snes: { core: 'snes', console: 'SNES' },
  sega: { core: 'segaMD', console: 'Sega Genesis' },
  genesis: { core: 'segaMD', console: 'Sega Genesis' },
  n64: { core: 'n64', console: 'Nintendo 64' },
  nds: { core: 'nds', console: 'Nintendo DS' },
};

const pendingSelections = new Map();
const cleanId = (id = '') => String(id).split('@')[0].split(':')[0].replace(/\D/g, '');

function isAllowedOwner(msg, isOwnerFlag) {
  if (isOwnerFlag || msg.key?.fromMe) return true;
  const senderIds = [msg.sender, msg.key?.participant, msg.key?.participantAlt]
    .filter(Boolean)
    .map(cleanId);

  const globalOwners = Array.isArray(global.owner)
    ? global.owner.map((o) => cleanId(Array.isArray(o) ? o[0] : o))
    : [];

  const allowed = new Set([...OWNER_NUMBERS.map(cleanId), ...globalOwners].filter(Boolean));
  return senderIds.some((id) => allowed.has(id));
}

function slugify(text = '') {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `juego-${Date.now()}`;
}

function decodeHtml(str = '') {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function ensureDirs() {
  fs.mkdirSync(ROMS_DIR, { recursive: true });
  fs.mkdirSync(COVERS_DIR, { recursive: true });
}

function loadCatalog() {
  try {
    if (!fs.existsSync(CATALOG_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCatalog(catalog) {
  ensureDirs();
  fs.writeFileSync(CATALOG_FILE, JSON.stringify(catalog, null, 2), 'utf8');
}

function loadItchGames() {
  try {
    if (!fs.existsSync(ITCH_CACHE)) return [];
    const data = JSON.parse(fs.readFileSync(ITCH_CACHE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function saveItchGames(list) {
  fs.writeFileSync(ITCH_CACHE, JSON.stringify(list, null, 2), 'utf8');
}

async function fetchItchFeed(tag = '', limit = 15) {
  const cleanTag = tag.toLowerCase().replace(/[^a-z0-9-]/g, '');
  const feedUrl = cleanTag
    ? `https://itch.io/games/free/platform-web/tag-${cleanTag}.xml`
    : 'https://itch.io/games/free/platform-web.xml';

  const res = await fetch(feedUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Raphael-WA-BOT)' },
  });
  if (!res.ok) throw new Error(`itch.io respondió con estado ${res.status}`);

  const xml = await res.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
  const games = [];

  for (const match of items) {
    if (games.length >= limit) break;
    const block = match[1];
    const titleRaw = (block.match(/<plainTitle>([\s\S]*?)<\/plainTitle>/) || block.match(/<title>([\s\S]*?)<\/title>/))?.[1];
    const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/)?.[1];
    const imgRaw = block.match(/<imageurl>([\s\S]*?)<\/imageurl>/)?.[1]
      || block.match(/<img[^>]+src="([^"]+)"/i)?.[1]
      || '';

    const name = decodeHtml(titleRaw || '').replace(/\s*\[[^\]]*\]\s*$/g, '').trim();
    const url = decodeHtml(linkRaw || '');
    if (!name || !url) continue;

    games.push({
      id: `itch-${games.length + 1}`,
      isEmulator: false,
      name,
      tag: cleanTag ? `Web · ${cleanTag}` : 'Web · itch.io',
      url,
      cover: decodeHtml(imgRaw),
    });
  }

  return games;
}

async function syncGitIfEnabled(commitMsg) {
  if (!AUTO_GIT_PUSH) return { ok: true, note: 'Disponible al instante en tu VPS.' };
  const safeMsg = commitMsg.replace(/"/g, '');
  try {
    await execAsync(
      `git add -A "pestañas/juegos" && (git diff --cached --quiet || git commit -m "${safeMsg}") && git pull --rebase --autostash && git push`,
      { cwd: WEB_REPO_DIR, timeout: 45_000 }
    );
    return { ok: true, note: 'Subido a GitHub (tu web se actualiza en ~1 minuto).' };
  } catch (err) {
    return {
      ok: false,
      note: `Guardado localmente, pero falló git push: ${err.stderr?.trim() || err.message}`,
    };
  }
}

function extractMedia(msg, type) {
  const candidates = [msg.quoted, msg].filter(Boolean);
  for (const c of candidates) {
    const inner = c.message?.ephemeralMessage?.message || c.message || {};
    if (type === 'document') {
      const doc =
        inner?.documentWithCaptionMessage?.message?.documentMessage ||
        inner?.documentMessage ||
        (c.mtype === 'documentMessage' ? c.msg : null);
      if (doc) return { source: c, media: doc, fileName: doc.fileName || c.fileName || '' };
    } else if (type === 'image') {
      const img =
        inner?.imageMessage ||
        (c.mtype === 'imageMessage' ? c.msg : null);
      if (img) return { source: c, media: img };
    }
  }
  return null;
}

async function downloadBuffer(found, mediaType) {
  if (typeof found.source?.download === 'function') {
    return await found.source.download();
  }
  let baileys;
  try {
    baileys = await import('@whiskeysockets/baileys');
  } catch {
    baileys = await import('baileys');
  }
  const fn = baileys.downloadContentFromMessage || baileys.default?.downloadContentFromMessage;
  const stream = await fn(found.media, mediaType);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function getAllPlayableList() {
  const baseUrlDir = BASE_EMU_URL.replace(/[^/]+$/, '');
  const emuList = Object.entries(loadCatalog()).map(([key, g]) => ({
    key,
    isEmulator: true,
    name: g.title,
    tag: `${g.console} · Emulador`,
    url: `${BASE_EMU_URL}?game=${encodeURIComponent(key)}`,
    cover: g.cover
      ? (g.cover.startsWith('http') ? g.cover : baseUrlDir + g.cover.replace(/^\.\//, ''))
      : '',
  }));

  return [...emuList, ...loadItchGames()];
}

function clearPending(key) {
  const active = pendingSelections.get(key);
  if (!active) return;
  clearTimeout(active.timer);
  active.sock.ev.off('messages.upsert', active.listener);
  pendingSelections.delete(key);
}

async function sendGameCard(sock, chat, game, quoted) {
  const caption = `*╭──「 ✦ ${game.name.toUpperCase()} ✦ 」*
│ ❖ Tipo › *${game.tag}*
│ ❖ Plataforma › *Navegador / Móvil*
*╰────────────────*

✎ *Toca el enlace para jugar:*
${game.url}`;

  if (game.cover) {
    try {
      await sock.sendMessage(chat, { image: { url: game.cover }, caption }, { quoted });
      return;
    } catch {}
  }
  await sock.sendMessage(chat, { text: caption }, { quoted });
}

export default {
  command: ['jugar', 'juegos', 'addjuego', 'portadajuego', 'deljuego', 'mapitch'],
  category: 'games',
  description: 'Gestiona ROMs del emulador, mapea itch.io y permite abrir juegos por número.',
  run: async ({ msg, sock, args = [], usedPrefix, command, isOwner }) => {
    const argList = Array.isArray(args) ? args : [];

    // 1) !addjuego <Nombre> [| consola]
    if (command === 'addjuego') {
      if (!isAllowedOwner(msg, isOwner)) {
        return msg.reply('《✧》 Solo el creador del bot puede agregar juegos.');
      }

      const found = extractMedia(msg, 'document');
      if (!found) {
        return msg.reply(
          `《✧》 Responde a un archivo ROM (enviado como *Documento*) con:\n> *${usedPrefix}addjuego Super Mario Bros*\n\nSi el archivo es *.zip*, indica la consola:\n> *${usedPrefix}addjuego Pokémon Esmeralda | gba*`
        );
      }

      const rawText = argList.join(' ').trim();
      const [rawTitle, rawConsole] = rawText.split('|').map((s) => (s || '').trim());
      const ext = path.extname(found.fileName || '').toLowerCase();
      const defaultName = path.basename(found.fileName || 'Juego Retro', ext);
      const title = (rawTitle || defaultName).trim();

      const system = rawConsole ? CONSOLE_ALIASES[rawConsole.toLowerCase()] : EXT_TO_CORE[ext];
      if (!system) {
        if (ext === '.zip') {
          return msg.reply(
            `《✧》 Como subiste un *.zip*, indícame la consola al final:\n> *${usedPrefix}addjuego ${title} | nes*\n\nConsolas válidas: \`nes, gba, gb, gbc, snes, sega, n64, nds\``
          );
        }
        return msg.reply(
          `《✧》 Extensión *${ext || 'desconocida'}* no soportada.\nFormatos válidos: \`.nes, .gba, .gb, .gbc, .sfc, .smc, .md, .n64, .z64, .nds, .zip\``
        );
      }

      await msg.reply(`✎ Guardando *${title}* (${system.console})...`);

      try {
        ensureDirs();
        const buffer = await downloadBuffer(found, 'document');
        const slug = slugify(title);
        const finalFile = `${slug}${ext}`;

        fs.writeFileSync(path.join(ROMS_DIR, finalFile), buffer);

        const catalog = loadCatalog();
        catalog[slug] = {
          title: title.toUpperCase(),
          console: system.console,
          core: system.core,
          rom: `./juegos/roms/${finalFile}`,
          desc: `Clásico de ${system.console}. Controles táctiles y guardado local.`,
          cover: catalog[slug]?.cover || '',
        };
        saveCatalog(catalog);

        const sync = await syncGitIfEnabled(`Agregar juego ${title}`);
        const num = Object.keys(catalog).indexOf(slug) + 1;
        return msg.reply(
          `《✧》 *${title}* agregado al catálogo.\n│ ❖ Número › *#${num}*\n│ ❖ Consola › *${system.console}*\n│ ❖ Enlace › ${BASE_EMU_URL}?game=${slug}\n│ ❖ Estado › ${sync.note}\n\n✎ Tip: responde a una imagen con *${usedPrefix}portadajuego ${num}* para ponerle portada.`
        );
      } catch (err) {
        return msg.reply(`《✧》 Error al guardar el juego: *${err.message}*`);
      }
    }

    // 2) !portadajuego <número> (respondiendo a una imagen)
    if (command === 'portadajuego') {
      if (!isAllowedOwner(msg, isOwner)) {
        return msg.reply('《✧》 Solo el creador del bot puede editar portadas.');
      }

      const index = parseInt(argList[0], 10) - 1;
      const catalog = loadCatalog();
      const keys = Object.keys(catalog);
      if (isNaN(index) || index < 0 || index >= keys.length) {
        return msg.reply(`《✧》 Indica un número válido de juego del emulador (del *1* al *${keys.length}*).`);
      }

      const foundImg = extractMedia(msg, 'image');
      if (!foundImg) {
        return msg.reply(`《✧》 Responde a una *imagen* con *${usedPrefix}portadajuego ${index + 1}*.`);
      }

      try {
        ensureDirs();
        const slug = keys[index];
        const buffer = await downloadBuffer(foundImg, 'image');
        const coverFile = `${slug}.jpg`;
        fs.writeFileSync(path.join(COVERS_DIR, coverFile), buffer);

        catalog[slug].cover = `./juegos/covers/${coverFile}`;
        saveCatalog(catalog);

        const sync = await syncGitIfEnabled(`Portada para ${catalog[slug].title}`);
        return msg.reply(`《✧》 Portada actualizada para *${catalog[slug].title}*.\n> ${sync.note}`);
      } catch (err) {
        return msg.reply(`《✧》 Error al guardar la portada: *${err.message}*`);
      }
    }

    // 3) !deljuego <número>
    if (command === 'deljuego') {
      if (!isAllowedOwner(msg, isOwner)) {
        return msg.reply('《✧》 Solo el creador del bot puede eliminar juegos.');
      }

      const index = parseInt(argList[0], 10) - 1;
      const catalog = loadCatalog();
      const keys = Object.keys(catalog);
      if (isNaN(index) || index < 0 || index >= keys.length) {
        return msg.reply(`《✧》 Número inválido. Solo puedes borrar juegos del emulador (del *1* al *${keys.length}*).`);
      }

      const slug = keys[index];
      const removed = catalog[slug];
      const romPath = path.join(WEB_PESTANAS_DIR, removed.rom.replace(/^\.\//, ''));
      if (fs.existsSync(romPath)) fs.unlinkSync(romPath);
      if (removed.cover?.startsWith('./')) {
        const covPath = path.join(WEB_PESTANAS_DIR, removed.cover.replace(/^\.\//, ''));
        if (fs.existsSync(covPath)) fs.unlinkSync(covPath);
      }

      delete catalog[slug];
      saveCatalog(catalog);

      const sync = await syncGitIfEnabled(`Eliminar juego ${removed.title}`);
      return msg.reply(`《✧》 Se eliminó *${removed.title}* del catálogo.\n> ${sync.note}`);
    }

    // 4) !mapitch [etiqueta] -> mapea juegos web gratis de itch.io
    if (command === 'mapitch') {
      const tag = (argList[0] || '').trim();
      await msg.reply(`✎ Mapeando juegos web gratis de itch.io${tag ? ` (*${tag}*)` : ''}...`);

      try {
        const fetched = await fetchItchFeed(tag, 15);
        if (!fetched.length) {
          return msg.reply('《✧》 No se encontraron juegos con esa etiqueta. Prueba con *retro*, *arcade* o sin etiqueta.');
        }

        saveItchGames(fetched);
        return msg.reply(
          `《✧》 Se mapearon *${fetched.length} juegos* desde itch.io.\n✎ Usa *${usedPrefix}jugar* para ver la lista y elegir por número.`
        );
      } catch (err) {
        return msg.reply(`《✧》 No se pudo consultar itch.io: *${err.message}*`);
      }
    }

    // 5) !jugar -> lista numerada + respuesta rápida de 60 segundos
    const allGames = getAllPlayableList();
    if (!allGames.length) {
      return msg.reply(
        `《✧》 Aún no hay juegos cargados.\n✎ Sube un ROM con *${usedPrefix}addjuego* o mapea juegos web con *${usedPrefix}mapitch*.`
      );
    }

    const key = `${msg.chat}:${cleanId(msg.sender)}`;
    const directArg = (argList[0] || '').trim();

    if (/^\d+$/.test(directArg)) {
      const idx = parseInt(directArg, 10) - 1;
      if (idx >= 0 && idx < allGames.length) {
        clearPending(key);
        return sendGameCard(sock, msg.chat, allGames[idx], msg);
      }
    }

    const lines = allGames.map((g, i) => `│ ${i + 1}. *${g.name}* _(${g.tag})_`).join('\n');
    await msg.reply(
      `*╭──「 ✦ 𝐙𝐎𝐍𝐀 𝐃𝐄 𝐉𝐔𝐄𝐆𝐎𝐒 ✦ 」*\n${lines}\n*╰────────────────*\n\n✎ Responde solo con el *número* del juego para abrirlo (tienes 60 segundos).`
    );

    if (!sock?.ev) return;
    clearPending(key);

    const targetIds = new Set(
      [msg.sender, msg.key?.participant, msg.key?.participantAlt]
        .filter(Boolean)
        .map(cleanId)
    );

    const listener = async ({ messages }) => {
      for (const m of messages || []) {
        if (!m?.message || m.key?.fromMe) continue;
        if (m.key?.remoteJid !== msg.chat) continue;

        const incomingSender = m.key?.participant || m.key?.remoteJid;
        const incomingIds = [incomingSender, m.key?.participantAlt]
          .filter(Boolean)
          .map(cleanId);

        if (!incomingIds.some((id) => targetIds.has(id))) continue;

        const inner = m.message?.ephemeralMessage?.message || m.message;
        const text = (
          inner?.conversation ||
          inner?.extendedTextMessage?.text ||
          ''
        ).trim();

        if (!/^\d+$/.test(text)) continue;

        const index = parseInt(text, 10) - 1;
        if (index < 0 || index >= allGames.length) continue;

        clearPending(key);
        await sendGameCard(sock, msg.chat, allGames[index], m).catch(() => {});
        return;
      }
    };

    const timer = setTimeout(() => clearPending(key), 60_000);
    pendingSelections.set(key, { sock, listener, timer });
    sock.ev.on('messages.upsert', listener);
  },
};
