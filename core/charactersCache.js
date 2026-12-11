import { promises as fs } from 'fs';
import path from 'path';

// Ruta absoluta al catálogo principal de personajes
const CHARS_PATH = path.join(process.cwd(), 'core', 'characters.json');

// Intervalo mínimo (en ms) entre verificaciones fs.stat al disco
// Evita tocar el disco si muchos usuarios ejecutan !rw o !harem en el mismo segundo
const STAT_TTL_MS = 3000;

let cache = {
  mtimeMs: 0,
  size: 0,
  lastStatCheck: 0,
  structure: null,
  allCharacters: [],
  byId: new Map(),
  seriesCount: 0,
  charsCount: 0,
};

// Evita lecturas/parseos simultáneos cuando varias peticiones llegan al mismo tiempo
let inFlightLoad = null;

/**
 * Construye los índices en memoria (lista plana y mapa O(1) por ID)
 * a partir del objeto parseado de characters.json.
 */
function buildCacheSnapshot(structure, mtimeMs, size) {
  const safeStructure = structure && typeof structure === 'object' ? structure : {};
  const entries = Object.entries(safeStructure);
  const allCharacters = [];
  const byId = new Map();

  for (const [seriesId, serie] of entries) {
    const chars = Array.isArray(serie?.characters) ? serie.characters : [];
    for (const ch of chars) {
      if (!ch || ch.id === undefined || ch.id === null) continue;
      allCharacters.push(ch);
      byId.set(String(ch.id), ch);
    }
  }

  return {
    mtimeMs,
    size,
    lastStatCheck: Date.now(),
    structure: safeStructure,
    allCharacters,
    byId,
    seriesCount: entries.length,
    charsCount: allCharacters.length,
  };
}

/**
 * Lee y parsea characters.json desde el disco de forma segura.
 * Si el escáner está escribiendo en ese instante y el JSON queda incompleto,
 * devuelve el último snapshot válido en memoria en lugar de fallar.
 */
async function reloadFromDisk(mtimeMs, size) {
  try {
    const raw = await fs.readFile(CHARS_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    cache = buildCacheSnapshot(parsed, mtimeMs, size);
    return cache;
  } catch (err) {
    // Si ya tenemos datos válidos en RAM, los conservamos hasta la próxima lectura
    if (cache.structure) {
      cache.lastStatCheck = Date.now();
      return cache;
    }
    throw err;
  }
}

/**
 * Obtiene el snapshot completo en memoria, recargando desde el disco
 * únicamente si el archivo cambió (mtime/size) o aún no se ha cargado.
 */
export async function getCharactersData() {
  const now = Date.now();

  // Respuesta instantánea en RAM (< 0.01 ms) dentro de la ventana TTL
  if (cache.structure && now - cache.lastStatCheck < STAT_TTL_MS) {
    return cache;
  }

  // Si ya hay una recarga en curso, reutilizamos la misma promesa
  if (inFlightLoad) {
    return inFlightLoad;
  }

  inFlightLoad = (async () => {
    try {
      const stat = await fs.stat(CHARS_PATH);
      const changed =
        !cache.structure ||
        stat.mtimeMs !== cache.mtimeMs ||
        stat.size !== cache.size;

      if (!changed) {
        cache.lastStatCheck = Date.now();
        return cache;
      }

      return await reloadFromDisk(stat.mtimeMs, stat.size);
    } catch (err) {
      // Si el archivo no existe o falló stat pero hay caché previa, devolverla
      if (cache.structure) {
        cache.lastStatCheck = Date.now();
        return cache;
      }
      if (err?.code === 'ENOENT') {
        cache = buildCacheSnapshot({}, 0, 0);
        return cache;
      }
      throw err;
    } finally {
      inFlightLoad = null;
    }
  })();

  return inFlightLoad;
}

/**
 * Reemplazo directo para las funciones loadCharacters() de los comandos Gacha.
 */
export async function loadCharacters() {
  const data = await getCharactersData();
  return data.structure;
}

/**
 * Devuelve todos los personajes en un arreglo plano ya precalculado.
 */
export async function getAllCharacters() {
  const data = await getCharactersData();
  return data.allCharacters;
}

/**
 * Busca un personaje por su ID en tiempo O(1).
 */
export async function getCharacterById(id) {
  const data = await getCharactersData();
  return data.byId.get(String(id)) || null;
}

/**
 * Devuelve el conteo total de series y personajes sin volver a leer el archivo.
 */
export async function getCharactersStats() {
  const data = await getCharactersData();
  return {
    seriesCount: data.seriesCount,
    charsCount: data.charsCount,
  };
}

/**
 * Fuerza una recarga desde disco en la próxima consulta.
 */
export function invalidateCharactersCache() {
  cache.lastStatCheck = 0;
  cache.mtimeMs = 0;
  cache.size = 0;
}

export default {
  getCharactersData,
  loadCharacters,
  getAllCharacters,
  getCharacterById,
  getCharactersStats,
  invalidateCharactersCache,
};
