import { downloadContentFromMessage, extractMessageContent } from 'baileys';

global.viewOnceCache = global.viewOnceCache || new Map();
const CACHE_TTL = 15 * 60 * 1000; // 15 minutos

export function cacheViewOnce(m) {
  try {
    const id = m?.key?.id;
    const raw = m?.message?.ephemeralMessage?.message || m?.message;
    if (!id || !raw) return;

    if (!JSON.stringify(raw).toLowerCase().includes('viewonce')) return;

    const content = extractMessageContent(raw);
    if (!content) return;

    const mediaKey = Object.keys(content).find(k => /^(image|video|audio)Message$/i.test(k));
    if (!mediaKey || !content[mediaKey]) return;

    const mediaMessage = content[mediaKey];
    if (!mediaMessage.url && !mediaMessage.directPath) return;

    const streamType = mediaKey.replace('Message', '').toLowerCase();

    const downloadPromise = (async () => {
      const stream = await downloadContentFromMessage(mediaMessage, streamType);
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      const buffer = Buffer.concat(chunks);
      console.log(`[ViewOnce Cache] Guardado (${streamType}): ${id}`);
      return {
        buffer,
        streamType,
        caption: mediaMessage.caption || '',
        mimetype: mediaMessage.mimetype || '',
        ptt: Boolean(mediaMessage.ptt)
      };
    })().catch(e => {
      global.viewOnceCache.delete(id);
      console.error('[ViewOnce Cache] Error:', e.message);
      return null;
    });

    global.viewOnceCache.set(id, downloadPromise);
    setTimeout(() => global.viewOnceCache.delete(id), CACHE_TTL);
  } catch (e) {
    console.error('[ViewOnce Cache] Error:', e.message);
  }
}
