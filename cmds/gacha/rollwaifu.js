import axios from 'axios';
import { promises as fs } from 'fs';
import db from '#db';

const FILE_PATH = './core/characters.json';
const rollLocks = new Map();

function cleanOldLocks() {
  const now = Date.now();
  for (const [userId, lockTime] of rollLocks.entries()) {
    if (now - lockTime > 30000) rollLocks.delete(userId);
  }
}

async function loadCharacters() {
  try { await fs.access(FILE_PATH); } catch { await fs.writeFile(FILE_PATH, '{}'); }
  const raw = await fs.readFile(FILE_PATH, 'utf-8');
  return JSON.parse(raw);
}

function flattenCharacters(chars) {
  return Object.values(chars).flatMap(s => Array.isArray(s.characters) ? s.characters : []);
}

function getSeriesNameByCharacter(chars, id) {
  return Object.entries(chars).find(([, serie]) => Array.isArray(serie.characters) && serie.characters.some(c => String(c.id) === String(id)))?.[1]?.name || 'Desconocido';
}

function formatTag(tag) {
  return String(tag).trim().toLowerCase().replace(/\s+/g, '_');
}

function getRefererForUrl(url) {
  if (url.includes('safebooru.org')) return 'https://safebooru.org/';
  if (url.includes('danbooru.donmai.us')) return 'https://danbooru.donmai.us/';
  if (url.includes('gelbooru.com')) return 'https://gelbooru.com/';
  return '';
}

async function buscarImagenDelirius(tag) {
  const query = encodeURIComponent(formatTag(tag));
  const urls = [
    `https://safebooru.org/index.php?page=dapi&s=post&q=index&json=1&tags=${query}`,
    `https://danbooru.donmai.us/posts.json?tags=${query}`,
    `https://gelbooru.com/index.php?page=dapi&s=post&q=index&json=1&tags=${query}&api_key=98f554258c88c44f4dd28ccde0c28f36682b2a992490ab35ebcc7baf7e196a86d7550b174bce577b8cc3f544e9b3ad0f6aeb09ad63bf89a9141cc3eddb6fbfd2&user_id=1917269`
  ];
  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' },
        signal: controller.signal
      }).finally(() => clearTimeout(timer));
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !type.includes('json')) continue;
      const json = await res.json();
      const data = Array.isArray(json) ? json : json?.post || json?.data || [];
      const valid = data
        .map(i => i?.file_url || i?.large_file_url || i?.image || i?.media_asset?.variants?.[0]?.url)
        .filter(u => typeof u === 'string' && /\.(jpe?g|png)(\?.*)?$/i.test(u));
      if (valid.length) return valid;
    } catch {}
  }
  return [];
}

export default {
  command: ['rollwaifu', 'rw', 'roll'],
  category: 'gacha',
  description: 'Waifu o husbando aleatorio.',
  run: async ({ msg, sock, usedPrefix, command }) => {
    const userId = msg.sender;
    const chatId = msg.chat;
    cleanOldLocks();
    if (rollLocks.has(userId)) {
      const lockTime = rollLocks.get(userId);
      if (Date.now() - lockTime < 15000) return;
      rollLocks.delete(userId);
    }

    const chat = db.getChat(chatId);
    if (chat.adminonly || !chat.gacha) {
      return msg.reply(`ꕥ Los comandos de *Gacha* están desactivados en este grupo.\n\nUn *administrador* puede activarlos con el comando:\n» *${usedPrefix}gacha on*`);
    }

    const me = db.getChatUser(chatId, userId);
    const now = Date.now();
    const cooldown = 15 * 60 * 1000;
    if (me.lastRoll && now < me.lastRoll) {
      const r = Math.ceil((me.lastRoll - now) / 1000);
      const min = Math.floor(r / 60);
      const sec = r % 60;
      let timeText = '';
      if (min > 0) timeText += `${min} minuto${min !== 1 ? 's' : ''} `;
      if (sec > 0 || timeText === '') timeText += `${sec} segundo${sec !== 1 ? 's' : ''}`;
      return msg.reply(`ꕥ Debes esperar *${timeText.trim()}* para usar *${usedPrefix + 'rw'}* de nuevo.`);
    }

    rollLocks.set(userId, now);
    try {
      const chars = await loadCharacters();
      const all = flattenCharacters(chars);
      if (!all.length) {
        return msg.reply('ꕥ No hay personajes cargados en la base de datos.');
      }

      const selected = all[Math.floor(Math.random() * all.length)];
      const id = String(selected.id);
      const source = getSeriesNameByCharacter(chars, selected.id);
      const baseTag = formatTag(selected.tags?.[0] || '');
      const mediaList = baseTag ? await buscarImagenDelirius(baseTag) : [];
      const media = mediaList[Math.floor(Math.random() * mediaList.length)];
      if (!media) {
        return msg.reply(`ꕥ No se encontraron imágenes para el personaje *${selected.name}*.`);
      }

      const charKey = chatId + '__' + id;
      db.setCreate('characters', charKey, 'name', String(selected.name || 'Sin nombre'));
      const globalChar = db.getCharacter(id) || {};
      const chatChar = db.getCharacter(charKey) || {};
      chatChar.name = String(selected.name || 'Sin nombre');
      chatChar.value = typeof globalChar.value === 'number' ? globalChar.value : (Number(selected.value) || 100);
      chatChar.votes = Number(chatChar.votes || globalChar.votes || 0);
      chatChar.reservedBy = userId;
      chatChar.reservedUntil = now + 20000;
      chatChar.expiresAt = now + 60000;
      db.setCharacter(charKey, chatChar);

      const claimedBy = chatChar.user || null;
      const owner = claimedBy ? (db.getUser(claimedBy)?.name || claimedBy.split('@')[0]) : 'desconocido';
      const caption = `❀ Nombre » *${chatChar.name}*\n⚥ Género » *${selected.gender || 'Desconocido'}*\n✰ Valor » *${chatChar.value.toLocaleString()}*\n♡ Estado » *${claimedBy ? `Reclamado por ${owner}` : 'Libre'}*\n❖ Fuente » *${source}*\u206c`;

      const imgRes = await axios.get(media, {
        responseType: 'arraybuffer',
        timeout: 15000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Referer': getRefererForUrl(media)
        }
      });
      const buffer = Buffer.from(imgRes.data);
      const sent = await sock.sendMessage(chatId, { image: buffer, caption }, { quoted: msg });

      if (!chat.rolls || typeof chat.rolls !== 'object') chat.rolls = {};
      for (const [rollMsgId, rollEntry] of Object.entries(chat.rolls)) {
        if (!rollEntry?.expiresAt || now > rollEntry.expiresAt + 120000) {
          delete chat.rolls[rollMsgId];
        }
      }

      if (sent?.key?.id) {
        chat.rolls[sent.key.id] = {
          id,
          charKey,
          name: chatChar.name,
          expiresAt: chatChar.expiresAt,
          reservedBy: userId,
          reservedUntil: chatChar.reservedUntil
        };
      }
      db.setChat(chatId, 'rolls', chat.rolls);
      db.setChatUser(chatId, userId, 'lastRoll', now + cooldown);
    } catch (e) {
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    } finally {
      rollLocks.delete(userId);
    }
  }
};
