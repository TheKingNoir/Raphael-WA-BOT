import { findCharacterSmart as findCharShared } from '../../core/gachaSearch.js';
import { loadCharacters as loadCharactersCached } from '../../core/charactersCache.js';
import axios from 'axios';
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

function formatTag(tag) {
  return String(tag).trim().toLowerCase().replace(/\s+/g, '_');
}

function getRefererForUrl(url) {
  if (url.includes('safebooru.org')) return 'https://safebooru.org/';
  if (url.includes('danbooru.donmai.us')) return 'https://danbooru.donmai.us/';
  if (url.includes('gelbooru.com')) return 'https://gelbooru.com/';
  return '';
}

/*async function buscarImagenDelirius(tag) {
  const query = formatTag(tag);
  const sources = [
    { url: `https://safebooru.org/index.php?page=dapi&s=post&q=index&json=1&tags=${query}&limit=100`, extract: (data) => {
        const posts = Array.isArray(data) ? data : data?.post || [];
        return posts.map(i => i?.file_url || (i?.directory && i?.image ? `https://safebooru.org/images/${i.directory}/${i.image}` : null)).filter(Boolean);
    }},
    { url: `https://danbooru.donmai.us/posts.json?tags=${query}&limit=100`, extract: (data) => {
        const posts = Array.isArray(data) ? data : [];
        return posts.map(i => i?.file_url || i?.large_file_url).filter(u => typeof u === 'string' && /\.(jpe?g|png)(\?.*)?$/i.test(u));
    }},
    { url: `https://gelbooru.com/index.php?page=dapi&s=post&q=index&json=1&tags=${query}&limit=100&api_key=98f554258c88c44f4dd28ccde0c28f36682b2a992490ab35ebcc7baf7e196a86d7550b174bce577b8cc3f544e9b3ad0f6aeb09ad63bf89a9141cc3eddb6fbfd2&user_id=1917269`, extract: (data) => {
        const posts = Array.isArray(data) ? data : data?.post || data?.data || [];
        return posts.map(i => i?.file_url).filter(u => typeof u === 'string' && /\.(jpe?g|png)(\?.*)?$/i.test(u));
    }}
  ];
  const results = await Promise.allSettled(sources.map(async (source) => {
      const res = await axios.get(source.url, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' }, timeout: 8000 });
      return source.extract(res.data);
    }));
  const allUrls = results.filter(r => r.status === 'fulfilled' && r.value.length > 0).flatMap(r => r.value);
  return [...new Set(allUrls)];
}*/
async function buscarImagenDelirius(tag) {
  const query = formatTag(tag);
  const urls = [`https://safebooru.org/index.php?page=dapi&s=post&q=index&json=1&tags=${query}`, `https://danbooru.donmai.us/posts.json?tags=${query}`, `https://gelbooru.com/index.php?page=dapi&s=post&q=index&json=1&tags=${query}&api_key=98f554258c88c44f4dd28ccde0c28f36682b2a992490ab35ebcc7baf7e196a86d7550b174bce577b8cc3f544e9b3ad0f6aeb09ad63bf89a9141cc3eddb6fbfd2&user_id=1917269`];  
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' }});
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !type.includes('json')) continue;      
      const json = await res.json();
      const data = Array.isArray(json) ? json : json?.post || json?.data || [];
      const valid = data.map(i => i?.file_url || i?.large_file_url || i?.image || i?.media_asset?.variants?.[0]?.url).filter(u => typeof u === 'string' && /\.(jpe?g|png)$/.test(u));      
      if (valid.length) return valid;
    } catch {}
  }
  return [];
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

export default {
  command: ['charimage', 'waifuimage', 'cimage', 'wimage'],
  category: 'gacha',
  description: 'Ver una imagen aleatoria de un personaje.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    try {
      const chat = db.getChat(msg.chat);
      if (chat.adminonly || !chat.gacha) {
        return msg.reply(`ꕥ Los comandos de *Gacha* están desactivados en este grupo.\n\nUn *administrador* puede activarlos con el comando:\n» *${usedPrefix}gacha on*`);
      }
      if (!args.length) {
        return msg.reply(`❀ Por favor, proporciona el nombre de un personaje.\n> Ejemplo » *${usedPrefix + command} Anya Alstreim*`);
      }
      const dbChars = await loadCharacters();
      const allCharacters = flattenCharacters(dbChars);
      const nameQuery = args.join(' ').toLowerCase().trim();
      const character = findCharShared(allCharacters, nameQuery);
      if (!character) {
        return msg.reply(`ꕥ No se encontró el personaje *${nameQuery}*.`);
      }
      const tag = Array.isArray(character.tags) ? character.tags[0] : null;
      if (!tag) {
        return msg.reply(`ꕥ El personaje *${character.name}* no tiene un tag válido para buscar imágenes.`);
      }
      const mediaList = await buscarImagenDelirius(tag);
      const media = mediaList[Math.floor(Math.random() * mediaList.length)];
      if (!media) {
        return msg.reply(`ꕥ No se encontraron imágenes para *${character.name}* con el tag *${tag}*.`);
      }
      const source = getSeriesNameByCharacter(dbChars, character.id);
      const caption = `❀ Nombre » *${character.name}*\n⚥ Género » *${character.gender || 'Desconocido'}*\n❖ Fuente » *${source}*\u206c`;
      const imgRes = await axios.get(media, { responseType: 'arraybuffer', timeout: 15000, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', 'Referer': getRefererForUrl(media) }});
      const buffer = Buffer.from(imgRes.data);
      await sock.sendMessage(msg.chat, { image: buffer, caption: caption }, { quoted: msg });
    } catch (e) {
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};
