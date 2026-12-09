import axios from 'axios';
import db from '#db';

const BANNED_WORDS = [
  '+18', '18+', 'contenido adulto', 'contenido explícito', 'contenido sexual',
  'actriz porno', 'actor porno', 'estrella porno', 'pornstar', 'video xxx', 'xxx', 'x x x',
  'pornhub', 'xvideos', 'xnxx', 'redtube', 'brazzers', 'onlyfans', 'cam4', 'chaturbate',
  'myfreecams', 'bongacams', 'livejasmin', 'spankbang', 'tnaflix', 'hclips', 'fapello',
  'mia khalifa', 'lana rhoades', 'riley reid', 'abella danger', 'brandi love', 'eva elfie',
  'nicole aniston', 'janice griffith', 'alexis texas', 'lela star', 'gianna michaels',
  'adriana chechik', 'asa akira', 'mandy muse', 'kendra lust', 'jordi el niño polla',
  'johnny sins', 'danny d', 'manuel ferrara', 'mark rockwell', 'porno', 'porn', 'sexo',
  'sex', 'desnudo', 'desnuda', 'erótico', 'erotico', 'erotika', 'tetas', 'pechos', 'boobs',
  'boob', 'nalgas', 'culo', 'culos', 'qlos', 'trasero', 'pene', 'verga', 'vergota', 'pito',
  'chocha', 'vagina', 'vaginas', 'coño', 'concha', 'genital', 'genitales', 'masturbar',
  'masturbación', 'masturbacion', 'gemidos', 'gemir', 'orgía', 'orgy', 'trío', 'trio',
  'gangbang', 'creampie', 'facial', 'cum', 'milf', 'incesto', 'incest', 'violación',
  'violacion', 'rape', 'bdsm', 'hentai', 'tentacle', 'tentáculos', 'fetish', 'fetiche',
  'sado', 'sadomaso', 'camgirl', 'camsex', 'camshow', 'playboy', 'playgirl', 'playmate',
  'striptease', 'striptis', 'slut', 'puta', 'putas', 'perra', 'perras', 'whore', 'fuck',
  'fucking', 'fucked', 'cock', 'dick', 'pussy', 'ass', 'shemale', 'explicit', 'hardcore',
  'softcore', 'nudista', 'nudismo', 'nudity', 'deepthroat', 'double penetration',
  'analplay', 'analplug', 'rimjob', 'spank', 'spanking', 'doggystyle', 'reverse cowgirl',
  'cowgirl', 'blowjob', 'handjob', 'p0rn', 's3x', 'v@gina', 'c0ck', 'd1ck', 'fuk', 'fuking',
  'boobz', 'pusy', 'azz', 'cumshot', 'sexcam', 'livecam', 'sexchat', 'sexshow', 'sexvideo',
  'sexvid', 'sexpics', 'sexphoto', 'seximage', 'sexgif', 'pornpic', 'pornimage', 'pornvid',
  'pornvideo', 'only fan', 'only-fans', 'only_fans', 'onlyfans.com'
];

const BANNED_REGEXES = BANNED_WORDS.map(w => {
  const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}([^\\p{L}\\p{N}]|$)`, 'iu');
});

export default {
  command: ['imagen', 'img', 'image'],
  category: 'downloads',
  description: 'Buscar imágenes.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const text = args.join(' ').trim();
    if (!text) {
      return sock.reply(msg.chat, '《✧》 Por favor, ingrese un término de búsqueda.', msg);
    }

    const chat = db.getChat(msg.chat);
    const nsfwEnabled = chat.nsfw === 1;
    if (!nsfwEnabled && BANNED_REGEXES.some(re => re.test(text))) {
      return msg.reply('《✧》 Este comando no *permite* búsquedas de contenido *+18* o *NSFW*.');
    }

    try {
      const results = await getImageSearchResults(text);
      if (!results || results.length === 0) {
        return sock.reply(msg.chat, `《✧》 No se encontraron imágenes para "${text}".`, msg);
      }
      const validResults = await filterValidImages(results.slice(0, 15));
      if (validResults.length < 2) {
        if (validResults.length === 1) {
          const r = validResults[0];
          const caption = `ㅤ۟∩　ׅ　★　ׅ　🅖oogle 🅘mage 🅢earch　ׄᰙ　\n\n${r.title ? `𖣣ֶㅤ֯⌗ ☆  ⬭ *Título* › ${r.title}\n` : ''}𖣣ֶㅤ֯⌗ ☆  ⬭ *Búsqueda* › ${text}`;
          return sock.sendMessage(msg.chat, { image: { url: r.url }, caption }, { quoted: msg });
        }
        return sock.reply(msg.chat, `《✧》 No se encontraron imágenes válidas para "${text}".`, msg);
      }
      const medias = validResults.slice(0, 10).map(r => ({
        type: 'image',
        data: { url: r.url },
        caption: `ㅤ۟∩　ׅ　★　ׅ　🅖oogle 🅘mage 🅢earch　ׄᰙ　\n\n${r.title ? `𖣣ֶㅤ֯⌗ ☆  ⬭ *Título* › ${r.title}\n` : ''}${r.domain ? `𖣣ֶㅤ֯⌗ ☆  ⬭ *Fuente* › ${r.domain}\n` : ''}${r.resolution ? `𖣣ֶㅤ֯⌗ ☆  ⬭ *Resolución* › ${r.resolution}\n` : ''}𖣣ֶㅤ֯⌗ ☆  ⬭ *Búsqueda* › ${text}`
      }));
      await sock.sendAlbumMessage(msg.chat, medias, { quoted: msg });
    } catch (e) {
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};

async function isImageAccessible(url) {
  try {
    const response = await axios.head(url, {
      timeout: 5000,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36' },
      maxRedirects: 3,
      validateStatus: (status) => status < 400
    });
    return (response.headers['content-type'] || '').startsWith('image/');
  } catch {
    try {
      await axios.get(url, {
        timeout: 5000,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36', Range: 'bytes=0-1023' },
        maxRedirects: 3,
        responseType: 'arraybuffer',
        validateStatus: (status) => status < 400 || status === 206
      });
      return true;
    } catch {
      return false;
    }
  }
}

async function filterValidImages(results) {
  const checks = await Promise.allSettled(
    results.map(async (r) => ((await isImageAccessible(r.url)) ? r : null))
  );
  return checks.filter(c => c.status === 'fulfilled' && c.value !== null).map(c => c.value);
}

async function getImageSearchResults(query) {
  if (!global.APIs?.siputzx?.url) return [];
  const apis = [
    {
      endpoint: `${global.APIs.siputzx.url}/api/s/bimg?query=${encodeURIComponent(query)}`,
      extractor: (res) => {
        if (!res.status || !Array.isArray(res.data)) return [];
        return res.data.map(url => ({ url, title: null, domain: null, resolution: null }));
      }
    },
    {
      endpoint: `${global.APIs.siputzx.url}/api/s/brave?query=${encodeURIComponent(query)}`,
      extractor: (res) => {
        if (!res.status || !Array.isArray(res.data?.results)) return [];
        return res.data.results.map(item => ({ url: item.imageUrl, title: item.title || null, domain: null, resolution: null }));
      }
    }
  ];
  for (const { endpoint, extractor } of apis) {
    try {
      const { data } = await axios.get(endpoint, { timeout: 10000 });
      const results = extractor(data);
      if (results && results.length > 0) return results;
    } catch {}
  }
  return [];
}
