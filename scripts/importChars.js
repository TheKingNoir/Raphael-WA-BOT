import { promises as fs } from 'fs';
import path from 'path';

const FILE_PATH = path.join(process.cwd(), 'core', 'characters.json');
const BACKUP_PATH = path.join(process.cwd(), 'core', 'characters.json.bak');
const ANILIST_URL = 'https://graphql.anilist.co';
const USER_AGENT = 'RaphaelBotImporter/1.0 (Node.js)';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const opts = {
    pages: 3,        // 3 páginas x 20 animes = 60 animes top
    startPage: 1,    // Página inicial de AniList
    perAnime: 0,     // 0 = TODOS los personajes de cada anime
    anime: '',       // Opcional: importar solo un anime específico
    minPosts: 5,     // Mínimo de imágenes en Danbooru para aceptar el tag
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--pages' && argv[i + 1]) opts.pages = Math.max(1, parseInt(argv[++i], 10) || 3);
    else if (a === '--start' && argv[i + 1]) opts.startPage = Math.max(1, parseInt(argv[++i], 10) || 1);
    else if (a === '--per-anime' && argv[i + 1]) opts.perAnime = Math.max(0, parseInt(argv[++i], 10) || 0);
    else if (a === '--anime' && argv[i + 1]) opts.anime = argv[++i];
    else if (a === '--min-posts' && argv[i + 1]) opts.minPosts = Math.max(1, parseInt(argv[++i], 10) || 5);
  }
  return opts;
}

function normalizeText(str = '') {
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toTagPart(str = '') {
  return normalizeText(str).replace(/\s+/g, '_');
}

function mapGender(g) {
  const s = String(g || '').toLowerCase();
  if (s === 'female') return 'Mujer';
  if (s === 'male') return 'Hombre';
  return 'Desconocido';
}

function computeValue(favourites = 0) {
  const fav = Math.max(0, Number(favourites) || 0);
  const base = Math.round(1500 + Math.sqrt(fav) * 55);
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(15000, Math.max(1500, base + jitter));
}

function makeShortSeriesTag(name) {
  const words = normalizeText(name).split(' ').filter(Boolean);
  if (words.length >= 2) return words.map((w) => w[0]).join('').toUpperCase().slice(0, 6);
  return (words[0] || 'ANIME').slice(0, 6).toUpperCase();
}

async function fetchJson(url, options = {}, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, {
        ...options,
        headers: {
          'User-Agent': USER_AGENT,
          'Accept': 'application/json',
          ...(options.headers || {}),
        },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.status === 429) {
        const waitMs = (parseInt(res.headers.get('retry-after'), 10) || 10) * 1000;
        console.log(`  [429] Límite de peticiones, esperando ${Math.ceil(waitMs / 1000)}s...`);
        await sleep(waitMs);
        continue;
      }
      if (!res.ok) {
        if (attempt < retries) { await sleep(1500 * attempt); continue; }
        return null;
      }
      return await res.json();
    } catch {
      clearTimeout(timer);
      if (attempt < retries) await sleep(1500 * attempt);
    }
  }
  return null;
}

async function queryAniList(query, variables) {
  const data = await fetchJson(ANILIST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return data?.data || null;
}

async function fetchTopAnimePage(page) {
  const query = `
    query ($page: Int, $perPage: Int) {
      Page(page: $page, perPage: $perPage) {
        media(type: ANIME, sort: POPULARITY_DESC) {
          id
          title { romaji english }
          synonyms
          characters(sort: FAVOURITES_DESC, page: 1, perPage: 25) {
            pageInfo { hasNextPage }
            nodes {
              id
              name { full }
              gender
              favourites
            }
          }
        }
      }
    }
  `;
  const data = await queryAniList(query, { page, perPage: 20 });
  return data?.Page?.media || [];
}

async function fetchSingleAnime(search) {
  const query = `
    query ($search: String) {
      Media(type: ANIME, search: $search, sort: POPULARITY_DESC) {
        id
        title { romaji english }
        synonyms
        characters(sort: FAVOURITES_DESC, page: 1, perPage: 25) {
          pageInfo { hasNextPage }
          nodes {
            id
            name { full }
            gender
            favourites
          }
        }
      }
    }
  `;
  const data = await queryAniList(query, { search });
  return data?.Media ? [data.Media] : [];
}

async function fetchRemainingCharacters(mediaId, limit = 0) {
  const extra = [];
  let page = 2;
  let hasNext = true;

  const query = `
    query ($id: Int, $page: Int) {
      Media(id: $id, type: ANIME) {
        characters(sort: FAVOURITES_DESC, page: $page, perPage: 25) {
          pageInfo { hasNextPage }
          nodes {
            id
            name { full }
            gender
            favourites
          }
        }
      }
    }
  `;

  while (hasNext && (limit === 0 || extra.length < limit)) {
    await sleep(700);
    const data = await queryAniList(query, { id: mediaId, page });
    const conn = data?.Media?.characters;
    if (!conn?.nodes?.length) break;
    extra.push(...conn.nodes);
    hasNext = Boolean(conn.pageInfo?.hasNextPage);
    page++;
  }
  return limit > 0 ? extra.slice(0, limit) : extra;
}

async function searchDanbooruTags(pattern) {
  const url = `https://danbooru.donmai.us/tags.json?search[name_matches]=${encodeURIComponent(pattern)}&search[category]=4&search[order]=count&limit=10`;
  const json = await fetchJson(url);
  return Array.isArray(json) ? json : [];
}

async function verifyTagHasImage(tag) {
  const query = encodeURIComponent(tag);
  const urls = [
    `https://safebooru.org/index.php?page=dapi&s=post&q=index&json=1&limit=5&tags=${query}`,
    `https://danbooru.donmai.us/posts.json?limit=5&tags=${query}`,
  ];
  for (const url of urls) {
    const json = await fetchJson(url, {}, 2);
    if (!json) continue;
    const list = Array.isArray(json) ? json : json?.post || json?.data || [];
    const ok = list.some((i) => {
      const u = i?.file_url || i?.large_file_url || i?.image || i?.media_asset?.variants?.[0]?.url;
      return typeof u === 'string' && /\.(jpe?g|png)(\?.*)?$/i.test(u);
    });
    if (ok) return true;
  }
  return false;
}

async function resolveCharacterTag(charName, seriesNames, minPosts) {
  const words = normalizeText(charName).split(' ').filter(Boolean);
  if (!words.length) return null;

  const seriesKeywords = new Set();
  for (const s of seriesNames) {
    for (const w of normalizeText(s).split(' ')) {
      if (w.length >= 3 && !['the', 'and', 'for', 'season', 'part', 'movie'].includes(w)) {
        seriesKeywords.add(w);
      }
    }
  }

  const patterns = [];
  if (words.length >= 2) {
    const firstLast = `${words[0]}_${words[words.length - 1]}`;
    const lastFirst = `${words[words.length - 1]}_${words[0]}`;
    patterns.push(`${lastFirst}*`, `${firstLast}*`);
  } else {
    const primarySeries = toTagPart(seriesNames[0] || '');
    if (primarySeries) patterns.push(`${words[0]}_(${primarySeries.split('_')[0]}*`);
    patterns.push(`${words[0]}_*`);
  }

  const candidates = new Map();
  for (const pat of patterns) {
    const tags = await searchDanbooruTags(pat);
    await sleep(300);
    for (const t of tags) {
      if (!t?.name || (Number(t.post_count) || 0) < minPosts) continue;
      candidates.set(t.name, Number(t.post_count) || 0);
    }
    if (candidates.size > 0 && words.length >= 2) break;
  }

  if (!candidates.size) return null;

  let bestTag = null;
  let bestScore = -1;

  for (const [tagName, postCount] of candidates.entries()) {
    const hasParens = tagName.includes('_(');
    const parenPart = hasParens ? tagName.slice(tagName.indexOf('_(')) : '';
    let matchesSeries = false;
    for (const kw of seriesKeywords) {
      if (parenPart.includes(kw)) {
        matchesSeries = true;
        break;
      }
    }

    if (words.length === 1 && !matchesSeries) continue;

    const isVariant = /_\((cosplay|swimsuit|bikini|school|casual|pajamas|maid|bunny)/.test(tagName);
    let score = Math.log10(postCount + 1) * 100;
    if (matchesSeries) score += 400;
    if (!hasParens && words.length >= 2) score += 250;
    if (isVariant) score -= 200;

    if (score > bestScore) {
      bestScore = score;
      bestTag = tagName;
    }
  }

  if (!bestTag) return null;

  const hasImg = await verifyTagHasImage(bestTag);
  await sleep(250);
  return hasImg ? bestTag : null;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  console.log('=== Importador Masivo de Personajes (Raphael-WA-BOT) ===');
  console.log('Opciones:', opts);

  let data = {};
  try {
    const raw = await fs.readFile(FILE_PATH, 'utf-8');
    data = JSON.parse(raw);
    await fs.writeFile(BACKUP_PATH, raw, 'utf-8');
    console.log(`Respaldo creado en: ${BACKUP_PATH}`);
  } catch {
    console.log('No se encontró characters.json previo, se creará uno nuevo.');
  }

  const seriesByNormName = new Map();
  const usedCharIds = new Set();
  const usedCharNames = new Set();
  const usedCharTags = new Set();
  let maxId = 900000;

  for (const [seriesId, serie] of Object.entries(data)) {
    const numSid = parseInt(seriesId, 10);
    if (Number.isFinite(numSid) && numSid > maxId) maxId = numSid;
    if (serie?.name) seriesByNormName.set(normalizeText(serie.name), seriesId);

    for (const c of Array.isArray(serie?.characters) ? serie.characters : []) {
      if (c?.id) {
        usedCharIds.add(String(c.id));
        const numCid = parseInt(c.id, 10);
        if (Number.isFinite(numCid) && numCid > maxId) maxId = numCid;
      }
      if (c?.name) usedCharNames.add(normalizeText(c.name));
      for (const t of Array.isArray(c?.tags) ? c.tags : []) {
        usedCharTags.add(String(t).toLowerCase());
      }
    }
  }

  const nextUniqueId = (preferred) => {
    const prefStr = preferred ? String(preferred) : '';
    if (prefStr && !usedCharIds.has(prefStr) && !data[prefStr]) {
      usedCharIds.add(prefStr);
      return prefStr;
    }
    maxId += 1;
    while (usedCharIds.has(String(maxId)) || data[String(maxId)]) maxId += 1;
    usedCharIds.add(String(maxId));
    return String(maxId);
  };

  const mediaList = [];
  if (opts.anime) {
    console.log(`\nBuscando anime específico: "${opts.anime}"...`);
    const found = await fetchSingleAnime(opts.anime);
    mediaList.push(...found);
  } else {
    for (let p = opts.startPage; p < opts.startPage + opts.pages; p++) {
      console.log(`\nDescargando página ${p} del Top Animes de AniList...`);
      const list = await fetchTopAnimePage(p);
      mediaList.push(...list);
      await sleep(800);
    }
  }

  console.log(`\nTotal de animes a procesar: ${mediaList.length}\n`);
  let totalAdded = 0;
  let totalSkipped = 0;

  for (let i = 0; i < mediaList.length; i++) {
    const anime = mediaList[i];
    const seriesName = anime.title?.romaji || anime.title?.english || `Anime ${anime.id}`;
    const seriesNames = [anime.title?.romaji, anime.title?.english, ...(anime.synonyms || [])].filter(Boolean);
    const normSeries = normalizeText(seriesName);

    let seriesKey = seriesByNormName.get(normSeries);
    if (!seriesKey) {
      seriesKey = String(anime.id);
      if (data[seriesKey]) seriesKey = nextUniqueId();
      data[seriesKey] = {
        name: seriesName,
        tags: [makeShortSeriesTag(seriesName)],
        characters: [],
      };
      seriesByNormName.set(normSeries, seriesKey);
    }

    let nodes = [...(anime.characters?.nodes || [])];
    if (anime.characters?.pageInfo?.hasNextPage && (opts.perAnime === 0 || nodes.length < opts.perAnime)) {
      const needed = opts.perAnime > 0 ? Math.max(0, opts.perAnime - nodes.length) : 0;
      const more = await fetchRemainingCharacters(anime.id, needed);
      nodes.push(...more);
    }
    if (opts.perAnime > 0) nodes = nodes.slice(0, opts.perAnime);

    console.log(`[${i + 1}/${mediaList.length}] ${seriesName} (${nodes.length} personajes)`);
    let addedInSeries = 0;

    for (const ch of nodes) {
      const charName = String(ch?.name?.full || '').trim();
      if (!charName) continue;
      const normChar = normalizeText(charName);

      if (usedCharNames.has(normChar)) {
        totalSkipped++;
        continue;
      }

      const tag = await resolveCharacterTag(charName, seriesNames, opts.minPosts);
      if (!tag) {
        totalSkipped++;
        continue;
      }

      if (usedCharTags.has(tag.toLowerCase())) {
        totalSkipped++;
        continue;
      }

      const charId = nextUniqueId(ch.id);
      data[seriesKey].characters.push({
        id: charId,
        name: charName,
        gender: mapGender(ch.gender),
        tags: [tag],
        value: computeValue(ch.favourites),
      });

      usedCharNames.add(normChar);
      usedCharTags.add(tag.toLowerCase());
      totalAdded++;
      addedInSeries++;
      console.log(`   + ${charName} [${tag}]`);
    }

    if (data[seriesKey].characters.length === 0) {
      delete data[seriesKey];
      seriesByNormName.delete(normSeries);
    } else if (addedInSeries > 0) {
      await fs.writeFile(FILE_PATH, JSON.stringify(data, null, 2), 'utf-8');
    }
  }

  console.log(`\n=== COMPLETADO ===`);
  console.log(`Personajes agregados: ${totalAdded}`);
  console.log(`Omitidos (duplicados o sin tag válido): ${totalSkipped}`);
  console.log(`Archivo actualizado: ${FILE_PATH}`);
}

main().catch((err) => {
  console.error('Error fatal en importChars:', err);
  process.exit(1);
});
