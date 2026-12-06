const REPO_OWNER = 'TheKingNoir';
const REPO_NAME = 'Anime-gits';
const BRANCH = 'main';
const BASE_FOLDER = 'Aanime gifs';
const CACHE_TTL = 6 * 60 * 60 * 1000;

const MEDIA_EXT = /\.(mp4|gif|webm)$/i;

// Mapeo exacto a tus 70 carpetas en Anime-gits (normalizado sin tildes)
const ALIASES = {
  smug: 'presumir',
  brag: 'presumir',
  bonk: 'zape',
  golpe: 'zape',
  bored: 'aburrido',
  aburrida: 'aburrido',
  pat: 'acariciar',
  cuddle: 'acurrucarse',
  snuggle: 'acurrucarse',
  acurrucar: 'acurrucarse',
  clap: 'aplaudir',
  scared: 'asustado',
  asustada: 'asustado',
  dance: 'bailar',
  bath: 'banarse',
  kisscheek: 'beso en la mejilla',
  meh: 'bleh',
  slap: 'bofetada',
  coffee: 'cafe',
  heat: 'calor',
  walk: 'caminar',
  sing: 'cantar',
  highfive: 'chocar los cinco',
  chocar: 'chocar los cinco',
  cook: 'cocinar',
  eat: 'comer',
  nom: 'comer',
  comfort: 'consolar',
  run: 'correr',
  tickle: 'cosquillas',
  curious: 'curiosidad',
  curioso: 'curiosidad',
  curiosa: 'curiosidad',
  draw: 'dibujar',
  sleep: 'dormir',
  dramatic: 'drama',
  drunk: 'ebrio',
  ebria: 'ebrio',
  impregnate: 'embarazar',
  preg: 'embarazar',
  prenar: 'embarazar',
  push: 'empujar',
  love: 'enamorado',
  enamorada: 'enamorado',
  amor: 'enamorado',
  angry: 'enojado',
  enojada: 'enojado',
  spit: 'escupir',
  peek: 'espiar',
  spy: 'espiar',
  happy: 'feliz',
  smoke: 'fumar',
  punch: 'golpear',
  hit: 'golpear',
  scream: 'gritar',
  wink: 'guino',
  guinar: 'guino',
  abrazar: 'hug',
  abrazo: 'hug',
  cringe: 'incomodo',
  incomoda: 'incomodo',
  avergonzarse: 'incomodo',
  asco: 'incomodo',
  gaming: 'jugar videojuegos',
  jugar: 'jugar videojuegos',
  beso: 'kiss',
  besar: 'kiss',
  muak: 'kiss',
  lick: 'lamer',
  blowkiss: 'lanzar beso',
  besito: 'lanzar beso',
  call: 'llamar',
  cry: 'llorar',
  kill: 'matar',
  stare: 'mirar',
  bully: 'molestar',
  bite: 'morder',
  nope: 'negarse',
  nop: 'negarse',
  sniff: 'oler',
  facepalm: 'palmada',
  think: 'pensar',
  thinkhard: 'pensar',
  lewd: 'pervertido',
  pervertida: 'pervertido',
  poke: 'pinchar',
  picar: 'pinchar',
  step: 'pisar',
  psycho: 'psicopata',
  loco: 'psicopata',
  loca: 'psicopata',
  pout: 'puchero',
  pucheros: 'puchero',
  mueca: 'puchero',
  laugh: 'reirse',
  reir: 'reirse',
  jump: 'saltar',
  wave: 'saludar',
  greet: 'saludar',
  hola: 'saludar',
  seduce: 'seducir',
  smile: 'sonreir',
  blush: 'sonrojado',
  sonrojarse: 'sonrojado',
  sonrojada: 'sonrojado',
  cold: 'tener frio',
  frio: 'tener frio',
  shy: 'timido',
  timida: 'timido',
  handhold: 'tomar de la mano',
  tomar: 'tomar de la mano',
  sad: 'triste',
  trip: 'tropezar'
};

let cacheMap = new Map();
let lastFetch = 0;
let loadingPromise = null;

function normalizeKey(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function encodeGitHubPath(filePath) {
  return filePath.split('/').map(encodeURIComponent).join('/');
}

export async function loadAnimeGifs(force = false) {
  if (!force && cacheMap.size > 0 && Date.now() - lastFetch < CACHE_TTL) {
    return cacheMap;
  }
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const apiUrl = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/git/trees/${BRANCH}?recursive=1`;
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'Raphael-WA-BOT' }
    });
    if (!res.ok) throw new Error(`GitHub API respondió ${res.status}`);

    const data = await res.json();
    const newMap = new Map();
    const prefix = `${BASE_FOLDER}/`;

    for (const item of data.tree || []) {
      if (item.type !== 'blob') continue;
      if (!item.path.startsWith(prefix)) continue;
      if (!MEDIA_EXT.test(item.path)) continue;

      const relative = item.path.slice(prefix.length);
      const parts = relative.split('/');
      if (parts.length < 2) continue;

      const folderRaw = parts[0];
      const rawUrl = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${BRANCH}/${encodeGitHubPath(item.path)}`;

      const mainKey = normalizeKey(folderRaw);
      if (!newMap.has(mainKey)) newMap.set(mainKey, []);
      newMap.get(mainKey).push(rawUrl);

      const parenMatch = folderRaw.match(/^(.+?)\s*\((.+?)\)$/);
      if (parenMatch) {
        for (const sub of [parenMatch[1], parenMatch[2]]) {
          const k = normalizeKey(sub);
          if (!newMap.has(k)) newMap.set(k, []);
          newMap.get(k).push(rawUrl);
        }
      }
    }

    cacheMap = newMap;
    lastFetch = Date.now();
    return cacheMap;
  })().finally(() => {
    loadingPromise = null;
  });

  return loadingPromise;
}

export async function getRandomAnimeGif(commandName) {
  await loadAnimeGifs();
  const key = normalizeKey(commandName);
  const resolvedKey = ALIASES[key] || key;

  let list = cacheMap.get(resolvedKey);
  if (!list || list.length === 0) {
    for (const [folderKey, urls] of cacheMap.entries()) {
      if (folderKey.includes(resolvedKey) || resolvedKey.includes(folderKey)) {
        list = urls;
        break;
      }
    }
  }

  if (!list || list.length === 0) return null;
  const url = list[Math.floor(Math.random() * list.length)];
  return {
    url,
    isVideo: /\.(mp4|webm)$/i.test(url)
  };
}

export async function listAnimeCategories() {
  await loadAnimeGifs();
  return [...cacheMap.keys()].sort();
}
