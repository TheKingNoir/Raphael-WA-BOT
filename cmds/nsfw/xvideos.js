import fetch from 'node-fetch';
import cheerio from 'cheerio';
import sharp from 'sharp';
import { getBuffer } from '#serialize';
import db from '#db';

function sanitizeFileName(name = 'video') {
  return String(name).replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 80) || 'video';
}

export default {
  command: ['xvideos'],
  category: 'nsfw',
  description: 'Buscar y descargar videos de XVideos.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const chat = db.getChat(msg.chat);
    if (!chat?.nsfw) {
      return msg.reply(`ꕥ El contenido *NSFW* está desactivado en este grupo.\n\nUn *administrador* puede activarlo con el comando:\n» *${usedPrefix}nsfw on*`);
    }
    try {
      const query = args.join(' ').trim();
      if (!query) return msg.reply('《✧》 Por favor, ingresa el título o URL del video de XVIDEOS.');
      await msg.react('🕒');
      const isUrl = /xvideos\.com/i.test(query);
      if (isUrl) {
        const res = await xvideosdl(query);
        const { duration, views, likes, deslikes } = res.result;
        const dll = res.result.url;
        if (!dll) throw new Error('No se pudo extraer el enlace de descarga del video.');

        let thumbBuffer2;
        if (res.result.thumb) {
          thumbBuffer2 = await getBuffer(res.result.thumb)
            .then(buf => sharp(buf).resize(300, 300).jpeg({ quality: 80 }).toBuffer())
            .catch(() => undefined);
        }
        const videoBuffer = await getBuffer(dll, { timeout: 60_000 });
        const mensaje = {
          document: videoBuffer,
          mimetype: 'video/mp4',
          fileName: `${sanitizeFileName(res.result.title)}.mp4`,
          ...(thumbBuffer2 ? { jpegThumbnail: thumbBuffer2 } : {}),
          caption: `乂 ¡XVIDEOS - DOWNLOAD! 乂

≡ Título : ${res.result.title || 'Sin título'}
≡ Duración : ${duration || 'Desconocida'}
≡ Likes : ${likes || 'Desconocidos'}
≡ Des-Likes : ${deslikes || 'Desconocidos'}
≡ Vistas : ${views || 'Desconocidas'}`
        };
        await sock.sendMessage(msg.chat, mensaje, { quoted: msg });
        await msg.react('✔️');
        return;
      }
      const res = await search(query);
      if (!res.length) {
        await msg.react('✖️');
        return msg.reply('《✧》 No se encontraron resultados.');
      }
      const list = res.slice(0, 10).map((v, i) => `${i + 1}\n≡ Título : ${v.title}\n≡ Link : ${v.url}`).join('\n\n');
      const caption = `乂 ¡XVIDEOS - SEARCH! 乂\n\n${list}\n\n> » Usa directamente la URL de uno de los vídeos para descargarlo.`;
      await sock.sendMessage(msg.chat, { text: caption }, { quoted: msg });
      await msg.react('✔️');
    } catch (e) {
      await msg.react('✖️');
      return msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e?.message || e}*]`);
    }
  },
};

async function search(query) {
  const url = `https://www.xvideos.com/?k=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`XVideos respondió con estado ${res.status}`);
  const html = await res.text();
  const $ = cheerio.load(html);
  const results = [];
  $('div.mozaique > div').each((index, element) => {
    const a = $(element).find('p.title a');
    const title = a.attr('title') || a.text().trim();
    const href = a.attr('href');
    const quality = $(element).find('span.video-hd-mark').text().trim();
    if (title && href) {
      results.push({ title, url: 'https://www.xvideos.com' + href, quality });
    }
  });
  return results;
}

async function xvideosdl(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`XVideos respondió con estado ${res.status}`);
  const html = await res.text();
  const $ = cheerio.load(html, { xmlMode: false });
  const title = $("meta[property='og:title']").attr('content') || $('title').text().trim();
  const duration = (() => {
    const s = parseInt($('meta[property="og:duration"]').attr('content'), 10) || 0;
    return s >= 3600
      ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ${s % 60}s`
      : s >= 60
        ? `${Math.floor(s / 60)}m ${s % 60}s`
        : `${s}s`;
  })();
  const views = $('span.nb_views').text().trim() || $('strong.mobile-hide').text().trim();
  const likes = $('span.rating-good-nbr').text().trim();
  const deslikes = $('span.rating-bad-nbr').text().trim();
  const thumb = $("meta[property='og:image']").attr('content');

  let videoUrl = $('#html5video > #html5video_base > div > a').attr('href');
  if (!videoUrl) {
    const high = html.match(/html5player\.setVideoUrlHigh\('(.*?)'\)/);
    const low = html.match(/html5player\.setVideoUrlLow\('(.*?)'\)/);
    videoUrl = high?.[1] || low?.[1] || '';
  }

  return { status: 200, result: { title, duration, url: videoUrl, views, likes, deslikes, thumb } };
}
