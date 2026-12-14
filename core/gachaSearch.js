export const normSearchText = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[_-]+/g, ' ').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const fold = s => normSearchText(s).replace(/ou/g, 'o').replace(/uu/g, 'u').replace(/oo/g, 'o');

export function findCharacterSmart(list, q, { strict = false } = {}) {
  if (!Array.isArray(list) || !list.length) return null;
  const qn = normSearchText(q), qf = fold(q);
  if (!qn) return null;
  const tf = qf.split(' ').filter(Boolean);
  const idx = list.map(c => {
    const nn = normSearchText(c?.name), nf = fold(c?.name);
    const tn = Array.isArray(c?.tags) ? c.tags.map(normSearchText) : [];
    const tfTags = Array.isArray(c?.tags) ? c.tags.map(fold) : [];
    const wf = nf.split(' ').filter(Boolean);
    return { c, nn, nf, tn, tfTags, wf, hay: [nf, ...tfTags].join(' ') };
  });
  let hit = idx.find(x => x.nn === qn || x.nf === qf || x.tn.includes(qn) || x.tfTags.includes(qf));
  if (hit) return hit.c;
  if (tf.length > 1) {
    hit = idx.find(x => x.wf.length === tf.length && tf.every(t => x.wf.includes(t)));
    if (hit) return hit.c;
  }
  const phr = idx.filter(x => x.nn.includes(qn) || x.nf.includes(qf) || x.tn.some(t => t.includes(qn)) || x.tfTags.some(t => t.includes(qf))).sort((a, b) => a.nn.length - b.nn.length);
  if (phr.length) return phr[0].c;
  const allT = idx.filter(x => tf.every(t => x.hay.includes(t))).map(x => {
    let sc = tf.every(t => x.nf.includes(t)) ? 20 : 0;
    for (const t of tf) sc += x.wf.includes(t) ? 10 : x.wf.some(w => w.startsWith(t)) ? 6 : x.nf.includes(t) ? 3 : 0;
    return { x, sc };
  }).sort((a, b) => b.sc - a.sc || a.x.nn.length - b.x.nn.length);
  if (allT.length) return allT[0].x.c;
  if (strict) return null;
  const part = idx.map(x => {
    let m = 0, sc = 0;
    for (const t of tf) if (x.hay.includes(t)) { m++; sc += x.wf.includes(t) ? 10 : x.wf.some(w => w.startsWith(t)) ? 6 : 2; }
    return { x, m, sc };
  }).filter(r => r.m > 0).sort((a, b) => b.m - a.m || b.sc - a.sc || a.x.nn.length - b.x.nn.length);
  return part[0]?.x.c || null;
}

export function findSaleIdSmart(sales, q) {
  if (!sales || typeof sales !== 'object') return null;
  const list = Object.entries(sales).map(([id, d]) => ({ id, name: d?.name || '', tags: d?.tags || [] }));
  return findCharacterSmart(list, q, { strict: true })?.id || null;
}

export function extractQuotedCharacterName(msg) {
  const q = msg?.quoted;
  if (!q) return '';
  const raw = q.text || q.body || q.caption || q.msg?.caption || q.msg?.text || q.message?.imageMessage?.caption || q.message?.extendedTextMessage?.text || q.message?.conversation || '';
  const m = raw.match(/Nombre\s*[»:]\s*\*?([^*\n\r]+?)\*?(?:\r?\n|$)/i);
  if (m) return m[1].trim();
  return /(Valor|Género|Genero|Fuente|Reclamado|Libre)/i.test(raw) ? (raw.match(/^[^\n\r]*?[*_]([^*_\n\r]+)[*_]/)?.[1]?.trim() || '') : '';
}
