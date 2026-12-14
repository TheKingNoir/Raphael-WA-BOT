import { findCharacterSmart as findCharShared } from '../../core/gachaSearch.js';
import axios from 'axios';
import { loadCharacters as loadCharactersCached } from '../../core/charactersCache.js';
import { promises as fs } from 'fs';
import db from '#db';

const FILE_PATH = './core/characters.json';

async function loadCharacters() {
  return await loadCharactersCached();
}

function flattenCharacters(db) {
  return Object.values(db).flatMap(s => Array.isArray(s.characters) ? s.characters : []);
}

function getSeriesNameByCharacter(db, id) {
  return Object.entries(db).find(([, serie]) => Array.isArray(serie.characters) && serie.characters.some(c => String(c.id) === String(id)))?.[1]?.name || 'Desconocido';
}

function formatElapsed(ms) {
  if (!ms || ms <= 0) return '—';
  const sec = Math.floor(ms / 1000);
  const w = Math.floor(sec / 604800);
  const d = Math.floor((sec % 604800) / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const parts = [];
  if (w > 0) parts.push(`${w}w`);
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0) parts.push(`${s}s`);
  return parts.join(' ');
}


function normSearchText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findCharacterSmart(allCharacters, rawQuery) {
  const qNorm = normSearchText(rawQuery);
  if (!qNorm) return null;
  const tokens = qNorm.split(' ').filter(Boolean);

  const indexed = allCharacters.map(c => {
    const nameNorm = normSearchText(c.name);
    const tagsNorm = Array.isArray(c.tags) ? c.tags.map(normSearchText) : [];
    const nameWords = nameNorm.split(' ').filter(Boolean);
    const haystack = [nameNorm, ...tagsNorm].join(' ');
    return { c, nameNorm, tagsNorm, nameWords, haystack };
  });

  // 1. Coincidencia exacta
  const exact = indexed.find(x => x.nameNorm === qNorm || x.tagsNorm.includes(qNorm));
  if (exact) return exact.c;

  // 2. Mismas palabras en cualquier orden
  if (tokens.length > 1) {
    const sameWords = indexed.find(x =>
      x.nameWords.length === tokens.length && tokens.every(t => x.nameWords.includes(t))
    );
    if (sameWords) return sameWords.c;
  }

  // 3. Frase completa contenida en nombre o tags
  const phraseMatches = indexed
    .filter(x => x.nameNorm.includes(qNorm) || x.tagsNorm.some(t => t.includes(qNorm)))
    .sort((a, b) => a.nameNorm.length - b.nameNorm.length);
  if (phraseMatches.length) return phraseMatches[0].c;

  // 4. Todas las palabras presentes en cualquier orden (ej: "geto suguru" -> "Suguru Getou")
  const allTokenMatches = indexed
    .filter(x => tokens.every(t => x.haystack.includes(t)))
    .map(x => {
      let score = 0;
      if (tokens.every(t => x.nameNorm.includes(t))) score += 20;
      for (const t of tokens) {
        if (x.nameWords.includes(t)) score += 10;
        else if (x.nameWords.some(w => w.startsWith(t))) score += 6;
        else if (x.nameNorm.includes(t)) score += 3;
      }
      return { x, score };
    })
    .sort((a, b) => b.score - a.score || a.x.nameNorm.length - b.x.nameNorm.length);
  if (allTokenMatches.length) return allTokenMatches[0].x.c;

  // 5. Mejor coincidencia parcial (más palabras coincidentes)
  const partial = indexed
    .map(x => {
      let matched = 0;
      let score = 0;
      for (const t of tokens) {
        if (x.haystack.includes(t)) {
          matched++;
          if (x.nameWords.includes(t)) score += 10;
          else if (x.nameWords.some(w => w.startsWith(t))) score += 6;
          else score += 2;
        }
      }
      return { x, matched, score };
    })
    .filter(r => r.matched > 0)
    .sort((a, b) => b.matched - a.matched || b.score - a.score || a.x.nameNorm.length - b.x.nameNorm.length);

  return partial.length ? partial[0].x.c : null;
}


function formatTagWinfo(tag) {
  return String(tag || '').trim().toLowerCase().replace(/\s+/g, '_');
}

function getRefererForUrlWinfo(url) {
  if (url.includes('safebooru.org')) return 'https://safebooru.org/';
  if (url.includes('danbooru.donmai.us')) return 'https://danbooru.donmai.us/';
  if (url.includes('gelbooru.com')) return 'https://gelbooru.com/';
  return '';
}

async function buscarImagenWinfo(tag) {
  const query = formatTagWinfo(tag);
  const urls = [`https://safebooru.org/index.php?page=dapi&s=post&q=index&json=1&tags=${query}`, `https://danbooru.donmai.us/posts.json?tags=${query}`, `https://gelbooru.com/index.php?page=dapi&s=post&q=index&json=1&tags=${query}&api_key=98f554258c88c44f4dd28ccde0c28f36682b2a992490ab35ebcc7baf7e196a86d7550b174bce577b8cc3f544e9b3ad0f6aeb09ad63bf89a9141cc3eddb6fbfd2&user_id=1917269`];
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' } });
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !type.includes('json')) continue;
      const json = await res.json();
      const data = Array.isArray(json) ? json : json?.post || json?.data || [];
      const valid = data
        .map(i => i?.file_url || i?.large_file_url || (i?.directory && i?.image ? `https://safebooru.org/images/${i.directory}/${i.image}` : i?.image) || i?.media_asset?.variants?.[0]?.url)
        .filter(u => typeof u === 'string' && /^https?:\/\//i.test(u) && /\.(jpe?g|png)(\?.*)?$/i.test(u));
      if (valid.length) return valid;
    } catch {}
  }
  return [];
}

export default {
  command: ['charinfo', 'winfo', 'waifuinfo'],
  category: 'gacha',
  description: 'Ver información de un personaje.',
  run: async ({ msg, sock, args, usedPrefix, command, text }) => {
    try {
      const chat = db.getChat(msg.chat);
      if (chat.adminonly || !chat.gacha) {
        return msg.reply(`ꕥ Los comandos de *Gacha* están desactivados en este grupo.\n\nUn *administrador* puede activarlos con el comando:\n» *${usedPrefix}gacha on*`);
      }      
      if (!args.length) {
        return msg.reply(`❀ Por favor, proporciona el nombre de un personaje.\n> Ejemplo » *${usedPrefix + command} Anya Alstreim*`);
      }      
      const structure = await loadCharacters();
      const allCharacters = flattenCharacters(structure);
      const nameQuery = args.join(' ').toLowerCase().trim();      
      const character = findCharShared(allCharacters, nameQuery);
      if (!character) {
        return msg.reply(`ꕥ No se encontró el personaje *${nameQuery}*.`);
      }      
      const source = getSeriesNameByCharacter(structure, character.id);
      let characterData = db.getCharacter(character.id);
      if (!characterData) {
        characterData = { name: character.name, value: Number(character.value) || 100, votes: 0 };
        db.setCharacter(character.id, characterData);
      }      
      const allChatUsers = db.getChatUser(msg.chat);
      for (const u of allChatUsers) {
        if (u.characters && typeof u.characters === 'string') {
          try { u.characters = JSON.parse(u.characters); } catch { u.characters = []; }
        }
      }      
      const userEntry = allChatUsers.find(u => Array.isArray(u.characters) && u.characters.includes(character.id));      
      let ownerName = 'Desconocido';
      let claimedDateLine = '';      
      if (userEntry) {
        const ownerGlobal = db.getUser(userEntry.user_id);
        ownerName = ownerGlobal?.name?.trim() || userEntry.user_id.split('@')[0];
        const claimedChar = db.getCharacter(msg.chat + '__' + character.id);
        if (claimedChar?.claimedAt) {
          claimedDateLine = `\nⴵ Fecha de reclamo » *${new Date(claimedChar.claimedAt).toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}*`;
        }
      }      
      const lastVoteAgo = typeof characterData.lastVotedAt === 'number' ? `hace *${formatElapsed(Date.now() - characterData.lastVotedAt)}*` : '*Nunca*';
      const allCharacters_data = [];
      for (const c of allCharacters) {
        const charData = db.getCharacter(c.id);
        if (charData?.value) {
          allCharacters_data.push({ name: c.name, value: charData.value });
        }
      }      
      const sorted = allCharacters_data.sort((a, b) => b.value - a.value);
      const rank = sorted.findIndex(c => c.name === character.name) + 1 || '—';     
      const caption = `❀ Nombre » *${characterData.name}*
⚥ Género » *${character.gender || 'Desconocido'}*
✰ Valor » *${characterData.value.toLocaleString()}*
♡ Estado » ${userEntry ? `Reclamado por *${ownerName}*` : '*Libre*'}${claimedDateLine}
❖ Fuente » *${source}*
❏ Puesto » *#${rank}*
ⴵ Último voto » ${lastVoteAgo}`.trim();     
      let imgBuffer = null;
      try {
        const tag = (Array.isArray(character.tags) && character.tags[0]) ? character.tags[0] : character.name;
        const mediaList = await buscarImagenWinfo(tag);
        const candidates = [...mediaList].sort(() => Math.random() - 0.5).slice(0, 3);
        for (const media of candidates) {
          try {
            const imgRes = await axios.get(media, {
              responseType: 'arraybuffer',
              timeout: 12000,
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Referer': getRefererForUrlWinfo(media)
              }
            });
            if (imgRes.data && imgRes.data.byteLength > 1000) {
              imgBuffer = Buffer.from(imgRes.data);
              break;
            }
          } catch {}
        }
      } catch {}

      if (imgBuffer) {
        await sock.sendMessage(msg.chat, { image: imgBuffer, caption: caption }, { quoted: msg });
      } else {
        await sock.sendMessage(msg.chat, { text: caption }, { quoted: msg });
      }     
    } catch (e) {
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};