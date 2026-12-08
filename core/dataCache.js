import fs from 'fs';
import path from 'path';

const CHARS_PATH = path.resolve('./core/characters.json');
const SHARES_PATH = path.resolve('./core/shares.json');

let charStructure = null;
let allCharacters = [];
let charById = new Map();
let seriesByCharId = new Map();
let sharesData = null;

export function loadCharactersCache(force = false) {
  if (charStructure && !force) return getCharactersCache();

  if (!fs.existsSync(CHARS_PATH)) {
    fs.writeFileSync(CHARS_PATH, '{}');
  }

  const raw = fs.readFileSync(CHARS_PATH, 'utf-8');
  charStructure = JSON.parse(raw || '{}');
  allCharacters = [];
  charById = new Map();
  seriesByCharId = new Map();

  for (const [seriesKey, serie] of Object.entries(charStructure)) {
    const seriesName = serie?.name || seriesKey;
    const list = Array.isArray(serie?.characters) ? serie.characters : [];
    for (const c of list) {
      allCharacters.push(c);
      charById.set(String(c.id), c);
      seriesByCharId.set(String(c.id), seriesName);
    }
  }

  return getCharactersCache();
}

export function getCharactersCache() {
  if (!charStructure) return loadCharactersCache();
  return {
    structure: charStructure,
    all: allCharacters,
    byId: charById,
    seriesByCharId,
    getById: (id) => charById.get(String(id)) || null,
    getSeries: (id) => seriesByCharId.get(String(id)) || 'Desconocido',
    find: (query) => {
      const q = String(query || '').toLowerCase().trim();
      if (!q) return null;
      const words = q.split(/\s+/).filter(Boolean);
      return (
        allCharacters.find(c => String(c.name).toLowerCase() === q) ||
        allCharacters.find(
          c =>
            String(c.name).toLowerCase().includes(q) ||
            (Array.isArray(c.tags) && c.tags.some(t => t.toLowerCase().includes(q)))
        ) ||
        allCharacters.find(c =>
          words.some(
            w =>
              String(c.name).toLowerCase().includes(w) ||
              (Array.isArray(c.tags) && c.tags.some(t => t.toLowerCase().includes(w)))
          )
        ) ||
        null
      );
    }
  };
}

export function getSharesCache(force = false) {
  if (sharesData && !force) return sharesData;
  if (!fs.existsSync(SHARES_PATH)) return { sfw: {}, nsfw: {} };
  sharesData = JSON.parse(fs.readFileSync(SHARES_PATH, 'utf-8') || '{"sfw":{},"nsfw":{}}');
  return sharesData;
}
