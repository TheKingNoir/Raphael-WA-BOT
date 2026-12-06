const REPO_OWNER = 'TheKingNoir';
const REPO_NAME = 'Anime-gits';
const BRANCH = 'main';
const BASE_FOLDER = 'Aanime gifs'; // Exacto como está en tu repo
const CACHE_TTL = 6 * 60 * 60 * 1000; // Se actualiza solo cada 6 horas

const MEDIA_EXT = /\.(mp4|gif|webm)$/i;

// Alias en inglés o cortos -> nombre de tu carpeta (normalizado sin tildes)
const ALIASES = {
  kiss: 'beso en la mejilla',
  beso: 'beso en la mejilla',
  pat: 'acariciar',
  cuddle: 'acurrucarse',
  hug: 'acurrucarse',
  clap: 'aplaudir',
  scared: 'asustado',
  dance: 'bailar',
  bath: 'banarse',
  slap: 'bofetada',
  coffee: 'cafe',
  walk: 'caminar',
  sing: 'cantar',
  highfive: 'chocar los cinco',
  cook: 'cocinar',
  eat: 'comer',
  comfort: 'consolar',
  run: 'correr',
  tickle: 'cosquillas',
  draw: 'dibujar',
  sleep: 'dormir',
  drunk: 'ebrio',
  push: 'empujar',
  love: 'enamorado',
  angry: 'enojado',
  spit: 'escupir',
  spy: 'espiar',
  happy: 'feliz',
  smoke: 'fumar',
  punch: 'golpear',
  hit: 'golpear',
  scream: 'gritar',
  wink: 'guino',
  bored: 'aburrido',
  brag: 'presumir'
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

      // Registra el nombre completo de la carpeta
      const mainKey = normalizeKey(folderRaw);
      if (!newMap.has(mainKey)) newMap.set(mainKey, []);
      newMap.get(mainKey).push(rawUrl);

      // Si la carpeta tiene paréntesis ej: "acariciar (pat)", registra ambos por separado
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
    // Búsqueda parcial si no coincide exacto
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
