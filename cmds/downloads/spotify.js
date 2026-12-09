import fetch from 'node-fetch';
import sharp from 'sharp';
import { getBuffer } from '#serialize';

export default {
  command: ['spotify', 'sp'],
  category: 'downloads',
  description: 'Descargar una canción de Spotify.',
  run: async ({ msg, sock, usedPrefix, command, text }) => {
    try {
      if (!text?.trim()) return sock.reply(msg.chat, '❀ Por favor, ingresa el nombre de la canción o artista.', msg);
      const isUrl = /https?:\/\/(open\.)?spotify\.com\/track\/[a-zA-Z0-9]+/i.test(text);
      await msg.react('🕒');

      const query = text.trim();
      const track = isUrl ? { url: query } : await searchSpotify(query);
      if (!track?.url) {
        await msg.react('✖️');
        return msg.reply('ꕥ No se encontraron resultados.');
      }

      const info = await getSpotifyInfo(track.url);
      if (!info?.download) {
        await msg.react('✖️');
        return msg.reply('⚠ No se pudo obtener el audio.');
      }

      const data = {
        url: track.url,
        title: info.title || track.title || 'Spotify Audio',
        artist: info.artist || track.artist || 'Desconocido',
        album: info.album || track.album || null,
        duration: info.duration ?? track.duration ?? null,
        popularity: info.popularity ?? track.popularity ?? null,
        release: info.release || track.release || null,
        image: info.image || track.image || null,
        download: info.download
      };

      const durStr = (() => {
        const d = data.duration;
        if (!d) return null;
        if (typeof d === 'string' && d.includes(':')) return d;
        const secs = Math.floor(Number(d) / 1000);
        if (!Number.isFinite(secs) || secs <= 0) return null;
        return `${Math.floor(secs / 60)}:${(secs % 60).toString().padStart(2, '0')}`;
      })();

      const caption =
        `「✦」Descargando *<${data.title}>*\n\n` +
        `> ꕥ Autor › *${data.artist}*\n` +
        `${data.album ? `> ❖ Álbum › *${data.album}*\n` : ''}` +
        `${durStr ? `> ⴵ Duración › *${durStr}*\n` : ''}` +
        `${data.popularity != null ? `> ❀ Popularidad › *${data.popularity}%*\n` : ''}` +
        `${data.release ? `> ✩ Publicado › *${data.release}*\n` : ''}` +
        `> ❒ Enlace › ${data.url}`;

      let thumbBuffer = null;
      if (data.image) {
        try { thumbBuffer = await getBuffer(data.image); } catch {}
      }

      if (thumbBuffer) {
        await sock.sendMessage(msg.chat, { image: thumbBuffer, caption }, { quoted: msg });
      } else {
        await sock.sendMessage(msg.chat, { text: caption }, { quoted: msg });
      }

      const audioBuffer = await getBuffer(info.download);
      const safeTitle = String(data.title).replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'spotify';
      const envioComoDoc = Math.random() < 0.3 && Boolean(thumbBuffer);

      let mensaje;
      if (envioComoDoc) {
        let thumbBuffer2;
        try {
          thumbBuffer2 = await sharp(thumbBuffer).resize(300, 300).jpeg({ quality: 80 }).toBuffer();
        } catch {}
        mensaje = {
          document: audioBuffer,
          mimetype: 'audio/mpeg',
          fileName: `${safeTitle}.mp3`,
          ...(thumbBuffer2 ? { jpegThumbnail: thumbBuffer2 } : {})
        };
      } else {
        mensaje = { audio: audioBuffer, fileName: `${safeTitle}.mp3`, mimetype: 'audio/mpeg' };
      }

      await sock.sendMessage(msg.chat, mensaje, { quoted: msg });
      await msg.react('✔️');
    } catch (e) {
      await msg.react('✖️');
      return msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};

async function searchSpotify(query) {
  const apis = [];
  if (global.APIs?.evogb?.url) {
    apis.push({
      endpoint: `${global.APIs.evogb.url}/search/spotify?query=${encodeURIComponent(query)}&key=${global.APIs.evogb.key || ''}`,
      extractor: (res) => {
        if (!res.status || !Array.isArray(res.result) || !res.result.length) return null;
        const r = res.result[0];
        return r?.link ? { url: r.link, title: r.title, artist: r.artist, album: null, duration: null, popularity: null, release: null, image: r.image } : null;
      }
    });
  }
  return await fetchFromApis(apis);
}

async function getSpotifyInfo(url) {
  const apis = [];
  if (global.APIs?.yuki?.url) {
    apis.push(
      {
        endpoint: `${global.APIs.yuki.url}/dl/spotifyv2?url=${encodeURIComponent(url)}&key=${global.APIs.yuki.key || ''}`,
        extractor: (res) => {
          const dl = res?.data?.dl?.mp3 || res?.data?.dl;
          if (!res.status || !dl) return null;
          const d = res.data;
          return { title: d.title, artist: d.artist, album: d.album, image: d.coverHd || d.cover, duration: d.duration ?? null, popularity: null, release: d.year ?? null, download: dl };
        }
      },
      {
        endpoint: `${global.APIs.yuki.url}/dl/spotify?url=${encodeURIComponent(url)}&key=${global.APIs.yuki.key || ''}`,
        extractor: (res) => {
          if (!res.status || !res.data?.mp3) return null;
          const d = res.data;
          return { title: d.name, artist: d.artist, album: d.album, image: d.cover, duration: d.duration ?? null, popularity: d.popularity ?? null, release: d.year ?? null, download: d.mp3 };
        }
      }
    );
  }
  return await fetchFromApis(apis);
}

async function fetchFromApis(apis) {
  for (const { endpoint, extractor } of apis) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(endpoint, { signal: controller.signal }).then(r => r.json());
      const result = extractor(res);
      if (result) return result;
    } catch {} finally {
      clearTimeout(timeout);
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return null;
}
