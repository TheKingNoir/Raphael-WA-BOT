import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

// ==================== CONFIGURACIÓN ====================
const BASE_EMU_URL = 'https://raphaelbot.com/pesta%C3%B1as/juegos.html';
const WEB_REPO_DIR = '/root/Raphael-pag';
const AUTO_GIT_PUSH = true;
const OWNER_NUMBERS = ['584125891414'];
const MAX_ROM_BYTES = 45 * 1024 * 1024; // 45 MB máx. para GitHub Pages
// =======================================================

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
  nintendo: { core: 'nes', console: 'NES' },
  gba: { core: 'gba', console: 'GBA' },
  gb: { core: 'gb', console: 'Game Boy' },
  gbc: { core: 'gbc', console: 'Game Boy Color' },
  snes: { core: 'snes', console: 'SNES' },
  sega: { core: 'segaMD', console: 'Sega Genesis' },
  genesis: { core: 'segaMD', console: 'Sega Genesis' },
  n64: { core: 'n64', console: 'Nintendo 64' },
  nds: { core: 'nds', console: 'Nintendo DS' },
};

const CONSOLE_MAX_ZIP_BYTES = {
  nes: 3 * 1024 * 1024,
  gb: 6 * 1024 * 1024,
  gbc: 6 * 1024 * 1024,
  snes: 10 * 1024 * 1024,
  segaMD: 10 * 1024 * 1024,
  gba: 25 * 1024 * 1024,
  n64: 45 * 1024 * 1024,
  nds: 45 * 1024 * 1024,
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

function formatBytes(bytes = 0) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function cleanGameTitle(rawName = '') {
  return path.basename(rawName, path.extname(rawName))
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectConsoleFromText(text = '') {
  const t = String(text).toLowerCase();
  if (/\b(gba|game\s*boy\s*advance)\b/.test(t)) return { core: 'gba', console: 'GBA' };
  if (/\b(gbc|game\s*boy\s*color)\b/.test(t)) return { core: 'gbc', console: 'Game Boy Color' };
  if (/\b(snes|super\s*nintendo|super\s*famicom|sfc)\b/.test(t)) return { core: 'snes', console: 'SNES' };
  if (/\b(n64|nintendo\s*64)\b/.test(t)) return { core: 'n64', console: 'Nintendo 64' };
  if (/\b(nds|nintendo\s*ds)\b/.test(t)) return { core: 'nds', console: 'Nintendo DS' };
  if (/\b(sega\s*genesis|mega\s*drive|megadrive|genesis)\b/.test(t)) return { core: 'segaMD', console: 'Sega Genesis' };
  if (/\b(nes|famicom|nintendo\s*entertainment\s*system)\b/.test(t)) return { core: 'nes', console: 'NES' };
  if (/\b(gb|game\s*boy)\b/.test(t)) return { core: 'gb', console: 'Game Boy' };
  return null;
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
    signal: AbortSignal.timeout(15_000),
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

async function searchArchiveRoms(rawQuery = '', maxResults = 10) {
  const words = rawQuery
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => (w.length >= 2 || /^[0-9]+$/.test(w)));

  if (!words.length) return [];

  let preferredSystem = null;
  const searchTerms = [];
  for (const w of words) {
    if (!preferredSystem && CONSOLE_ALIASES[w]) {
      preferredSystem = CONSOLE_ALIASES[w];
    } else {
      searchTerms.push(w);
    }
  }
  const effectiveTerms = searchTerms.length ? searchTerms : words;

  const titleQuery = effectiveTerms.map((t) => `title:"${t}"`).join(' AND ');
  const consoleHint = preferredSystem
    ? `"${preferredSystem.console}" OR "${preferredSystem.core}"`
    : 'nes OR snes OR gba OR gbc OR "game boy" OR n64 OR nds OR genesis OR rom';

  const q = `(${titleQuery}) AND (${consoleHint}) AND mediatype:(software OR data)`;
  const searchUrl =
    `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}` +
    `&fl[]=identifier&fl[]=title&rows=25&output=json`;

  const res = await fetch(searchUrl, {
    headers: { 'User-Agent': 'Raphael-WA-BOT/1.0' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Internet Archive respondió ${res.status}`);

  const json = await res.json();
  const docs = json?.response?.docs || [];
  if (!docs.length) return [];

  const metaChecks = await Promise.allSettled(
    docs.slice(0, 20).map(async (doc) => {
      const mRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`, {
        headers: { 'User-Agent': 'Raphael-WA-BOT/1.0' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!mRes.ok) return null;
      const meta = await mRes.json();
      return { doc, meta };
    })
  );

  const candidates = [];
  const seen = new Set();
  const junkFileRegex = /(images|jp2|scans|manual|cover|boxart|soundtrack|ost|music|video|movie|source|src|win32|win64|windows|linux|macos|android|apk|setup|installer|patch|ips|bps)/i;
  const junkItemRegex = /\b(windows|ms-dos|dosbox|android|apk|pc\s*port|fangame|soundtrack|ost|magazine|manual|thingiverse|lithophane|3d|stl|keychain|comb|map pieces)\b/i;

  for (const result of metaChecks) {
    if (result.status !== 'fulfilled' || !result.value) continue;
    const { doc, meta } = result.value;

    if (meta?.metadata?.['access-restricted-item'] === 'true') continue;
    const files = Array.isArray(meta?.files) ? meta.files : [];
    const itemTitle = String(doc.title || meta?.metadata?.title || '');
    const itemSubjects = Array.isArray(meta?.metadata?.subject)
      ? meta.metadata.subject.join(' ')
      : String(meta?.metadata?.subject || '');
    const itemContext = `${doc.identifier} ${itemTitle} ${itemSubjects}`;
    const itemTitleNorm = itemTitle.toLowerCase();
    const zipCount = files.filter((x) => x?.name?.toLowerCase().endsWith('.zip')).length;

    for (const f of files) {
      if (!f?.name || f.private === 'true') continue;
      if (f.source && f.source !== 'original') continue;

      const ext = path.extname(f.name).toLowerCase();
      const baseName = path.basename(f.name);
      const baseNorm = baseName.toLowerCase();

      let system = EXT_TO_CORE[ext] || null;
      const isZip = ext === '.zip';
      if (!system && !isZip) continue;

      if (isZip) {
        if (junkFileRegex.test(baseNorm) || junkItemRegex.test(itemTitle)) continue;
        system = detectConsoleFromText(`${baseName} ${itemContext}`) || preferredSystem;
        if (!system) continue;
      }

      const size = Number(f.size) || 0;
      const maxSize = isZip ? (CONSOLE_MAX_ZIP_BYTES[system.core] || MAX_ROM_BYTES) : MAX_ROM_BYTES;
      if (size < 4096 || size > maxSize) continue;

      const fileMatches = effectiveTerms.every((t) => baseNorm.includes(t));
      const itemMatches = effectiveTerms.every((t) => itemTitleNorm.includes(t));
      if (!fileMatches && !itemMatches) continue;
      if (isZip && !fileMatches && zipCount > 3) continue;

      const cleanTitle = cleanGameTitle(fileMatches ? baseName : itemTitle) || itemTitle || 'Juego Retro';
      const dedupeKey = `${slugify(cleanTitle)}:${system.core}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const encodedPath = f.name.split('/').map(encodeURIComponent).join('/');
      const downloadUrl = `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodedPath}`;

      let score = 0;
      if (!isZip) score += 8;
      if (fileMatches) score += 12;
      if (preferredSystem && system.core === preferredSystem.core) score += 20;
      if (/\(usa\)|\(world\)|\(es\)|\(spain\)|\(europe\)|\(u\)|\(w\)/i.test(baseName)) score += 5;
      if (/hack|beta|proto|demo|sample|mod|kaizo/i.test(`${baseName} ${itemTitle}`)) score -= 8;

      candidates.push({
        title: cleanTitle,
        fileName: baseName,
        ext,
        core: system.core,
        console: system.console,
        size,
        downloadUrl,
        score,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.size - b.size);
  return candidates.slice(0, maxResults);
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

async function saveRomAndPublish({ buffer, title, ext, system }) {
  ensureDirs();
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
  return { slug, num, sync };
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

async function downloadRemoteRom(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Raphael-WA-BOT)' },
    redirect: 'follow',
    signal: AbortSignal.timeout(45_000),
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error('Archivo restringido en el servidor origen (elige otra opción).');
  }
  if (!res.ok) {
    throw new Error(`No se pudo descargar (HTTP ${res.status}).`);
  }
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error('El enlace devolvió una página web en vez de un archivo ROM.');
  }
  const arr = await res.arrayBuffer();
  const buffer = Buffer.from(arr);
  if (buffer.length < 1024) {
    throw new Error('El archivo descargado está vacío o dañado.');
  }
  if (buffer.length > MAX_ROM_BYTES) {
    throw new Error(`El archivo pesa ${formatBytes(buffer.length)} y supera el límite de 45 MB.`);
  }
  return buffer;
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

function registerNumberListener({ sock, msg, max, onSelect }) {
  if (!sock?.ev) return;
  const key = `${msg.chat}:${cleanId(msg.sender)}`;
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
      if (index < 0 || index >= max) continue;

      clearPending(key);
      await onSelect(index, m).catch(() => {});
      return;
    }
  };

  const timer = setTimeout(() => clearPending(key), 60_000);
  pendingSelections.set(key, { sock, listener, timer });
  sock.ev.on('messages.upsert', listener);
}

async function sendGameCard(sock, chat, game, quoted) {
  const caption = `*╭──「 ✦ ${game.name.toUpperCase()} ✦ 」*
│ ❖ Tipo › *${game.tag}*
│ ❖ Plataforma › *Navegador / Móvil*
*╰────────────────*

✎ *Toca el enlace para jugar:*
${game.url}

> 💡 *Recomendación:* pon tu pantalla en forma *vertical* para mayor comodidad.`;

  if (game.cover) {
    try {
      await sock.sendMessage(chat, { image: { url: game.cover }, caption }, { quoted });
      return;
    } catch {}
  }
  await sock.sendMessage(chat, { text: caption }, { quoted });
}

export default {
  command: [
    'retroplay',
    'juegos',
    'buscarrom',
    'addjuego',
    'addurl',
    'portadajuego',
    'deljuego',
    'mapitch',
    'clearitch',
  ],
  category: 'games',
  description: 'Busca, sube y ejecuta juegos retro en el emulador web de Raphael.',
  run: async ({ msg, sock, args = [], usedPrefix, command, isOwner }) => {
    const argList = Array.isArray(args) ? args : [];

    // 1) !buscarrom <nombre del juego> [consola]
    if (command === 'buscarrom') {
      if (!isAllowedOwner(msg, isOwner)) {
        return msg.reply('《✧》 Solo el creador del bot puede buscar e instalar ROMs.');
      }

      const query = argList.join(' ').trim();
      if (!query) {
        return msg.reply(
          `《✧》 Escribe el nombre del juego que quieres buscar.\n> Ejemplo: *${usedPrefix}buscarrom super mario nes*\n> Con consola: *${usedPrefix}buscarrom pokemon gba*`
        );
      }

      await msg.reply(`✎ Buscando ROMs de *${query}* en Internet Archive...`);

      try {
        const results = await searchArchiveRoms(query, 10);
        if (!results.length) {
          return msg.reply(
            `《✧》 No encontré ROMs públicos descargables para *${query}*.\n✎ Prueba agregando la consola (ej. *${usedPrefix}buscarrom super mario nes* o *${usedPrefix}buscarrom pokemon gba*) o súbelo con *${usedPrefix}addjuego* / *${usedPrefix}addurl*.`
          );
        }

        const lines = results
          .map((r, i) => `│ ${i + 1}. *${r.title}* _(${r.console} · ${formatBytes(r.size)})_`)
          .join('\n');

        await msg.reply(
          `*╭──「 ✦ 𝐑𝐎𝐌𝐒 𝐄𝐍𝐂𝐎𝐍𝐓𝐑𝐀𝐃𝐎𝐒 ✦ 」*\n${lines}\n*╰────────────────*\n\n✎ Responde solo con el *número* para descargarlo e instalarlo en tu emulador (60 segundos).`
        );

        registerNumberListener({
          sock,
          msg,
          max: results.length,
          onSelect: async (idx, replyMsg) => {
            const picked = results[idx];
            await sock.sendMessage(
              msg.chat,
              { text: `✎ Descargando e instalando *${picked.title}* (${picked.console} · ${formatBytes(picked.size)})...` },
              { quoted: replyMsg }
            );

            try {
              const buffer = await downloadRemoteRom(picked.downloadUrl);
              const { slug, num, sync } = await saveRomAndPublish({
                buffer,
                title: picked.title,
                ext: picked.ext,
                system: { core: picked.core, console: picked.console },
              });

              await sock.sendMessage(
                msg.chat,
                {
                  text:
                    `《✧》 *${picked.title}* instalado en el emulador.\n` +
                    `│ ❖ Número en ${usedPrefix}retroplay › *#${num}*\n` +
                    `│ ❖ Consola › *${picked.console}*\n` +
                    `│ ❖ Enlace › ${BASE_EMU_URL}?game=${slug}\n` +
                    `│ ❖ Estado › ${sync.note}\n\n` +
                    `✎ Tip: responde a una imagen con *${usedPrefix}portadajuego ${num}* para ponerle portada.`,
                },
                { quoted: replyMsg }
              );
            } catch (err) {
              await sock.sendMessage(
                msg.chat,
                { text: `《✧》 Error al instalar *${picked.title}*: *${err.message}*` },
                { quoted: replyMsg }
              );
            }
          },
        });
      } catch (err) {
        return msg.reply(`《✧》 Error buscando en Internet Archive: *${err.message}*`);
      }
      return;
    }

    // 2) !addurl <URL directa> <Nombre> [| consola]
    if (command === 'addurl') {
      if (!isAllowedOwner(msg, isOwner)) {
        return msg.reply('《✧》 Solo el creador del bot puede agregar juegos.');
      }

      const url = (argList[0] || '').trim();
      if (!/^https?:\/\//i.test(url)) {
        return msg.reply(
          `《✧》 Uso correcto:\n> *${usedPrefix}addurl https://ejemplo.com/mario.nes Super Mario Bros*\n> Si es .zip: *${usedPrefix}addurl https://ejemplo.com/mario.zip Super Mario Bros | nes*`
        );
      }

      const rest = argList.slice(1).join(' ').trim();
      const [rawTitle, rawConsole] = rest.split('|').map((s) => (s || '').trim());
      const cleanUrlPath = url.split('?')[0].split('#')[0];
      const ext = path.extname(cleanUrlPath).toLowerCase();
      const defaultName = cleanGameTitle(decodeURIComponent(path.basename(cleanUrlPath) || 'Juego Retro'));
      const title = (rawTitle || defaultName).trim();

      const system = rawConsole ? CONSOLE_ALIASES[rawConsole.toLowerCase()] : EXT_TO_CORE[ext];
      if (!system || (!EXT_TO_CORE[ext] && ext !== '.zip')) {
        return msg.reply(
          `《✧》 No pude detectar la consola. Indica al final \`| nes\`, \`| gba\`, \`| snes\`, \`| sega\`, \`| n64\` o \`| nds\`.`
        );
      }

      await msg.reply(`✎ Descargando *${title}* (${system.console})...`);
      try {
        const buffer = await downloadRemoteRom(url);
        const { slug, num, sync } = await saveRomAndPublish({ buffer, title, ext, system });
        return msg.reply(
          `《✧》 *${title}* agregado al emulador.\n│ ❖ Número › *#${num}*\n│ ❖ Consola › *${system.console}*\n│ ❖ Enlace › ${BASE_EMU_URL}?game=${slug}\n│ ❖ Estado › ${sync.note}`
        );
      } catch (err) {
        return msg.reply(`《✧》 Error al descargar el ROM: *${err.message}*`);
      }
    }

    // 3) !addjuego <Nombre> [| consola] (respondiendo a documento ROM)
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
        const buffer = await downloadBuffer(found, 'document');
        const { slug, num, sync } = await saveRomAndPublish({ buffer, title, ext, system });
        return msg.reply(
          `《✧》 *${title}* agregado al catálogo.\n│ ❖ Número › *#${num}*\n│ ❖ Consola › *${system.console}*\n│ ❖ Enlace › ${BASE_EMU_URL}?game=${slug}\n│ ❖ Estado › ${sync.note}\n\n✎ Tip: responde a una imagen con *${usedPrefix}portadajuego ${num}* para ponerle portada.`
        );
      } catch (err) {
        return msg.reply(`《✧》 Error al guardar el juego: *${err.message}*`);
      }
    }

    // 4) !portadajuego <número> (respondiendo a una imagen)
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

    // 5) !deljuego <número>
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

    // 6) !clearitch
    if (command === 'clearitch') {
      if (!isAllowedOwner(msg, isOwner)) {
        return msg.reply('《✧》 Solo el creador del bot puede limpiar la lista.');
      }
      saveItchGames([]);
      return msg.reply(`《✧》 Lista de itch.io limpiada. Ahora *${usedPrefix}retroplay* mostrará solo tus juegos del emulador.`);
    }

    // 7) !mapitch [etiqueta]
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
          `《✧》 Se mapearon *${fetched.length} juegos* desde itch.io.\n✎ Usa *${usedPrefix}retroplay* para ver la lista y elegir por número.`
        );
      } catch (err) {
        return msg.reply(`《✧》 No se pudo consultar itch.io: *${err.message}*`);
      }
    }

    // 8) !retroplay -> lista numerada + respuesta rápida de 60 segundos
    const allGames = getAllPlayableList();
    if (!allGames.length) {
      return msg.reply(
        `《✧》 Aún no hay juegos cargados.\n✎ Busca e instala uno con *${usedPrefix}buscarrom super mario nes* o súbelo con *${usedPrefix}addjuego*.`
      );
    }

    const directArg = (argList[0] || '').trim();
    if (/^\d+$/.test(directArg)) {
      const idx = parseInt(directArg, 10) - 1;
      if (idx >= 0 && idx < allGames.length) {
        clearPending(`${msg.chat}:${cleanId(msg.sender)}`);
        return sendGameCard(sock, msg.chat, allGames[idx], msg);
      }
    }

    const lines = allGames.map((g, i) => `│ ${i + 1}. *${g.name}* _(${g.tag})_`).join('\n');
    await msg.reply(
      `*╭──「 ✦ 𝐙𝐎𝐍𝐀 𝐃𝐄 𝐉𝐔𝐄𝐆𝐎𝐒 ✦ 」*\n${lines}\n*╰────────────────*\n\n✎ Responde solo con el *número* del juego para abrirlo (tienes 60 segundos).`
    );

    registerNumberListener({
      sock,
      msg,
      max: allGames.length,
      onSelect: async (idx, replyMsg) => {
        await sendGameCard(sock, msg.chat, allGames[idx], replyMsg);
      },
    });
  },
};
