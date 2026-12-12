import yts from 'yt-search';
import fetch from 'node-fetch';
import { getBuffer } from '#serialize';
import sharp from 'sharp';

async function getVideoInfo(query, videoMatch) {
  const search = await yts(query);
  if (!search?.all?.length) return null;
  const videoInfo = videoMatch
    ? search.videos.find(v => v.videoId === videoMatch[1]) || search.all[0]
    : search.all[0];
  return videoInfo || null;
}

export default {
  command: ['play', 'musica', 'mp3', 'ytmp3', 'ytaudio', 'playaudio'],
  category: 'downloads',
  description: 'Descargar una canción de YouTube.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    try {
      const input = args.join(' ').trim();
      if (!input) {
        return msg.reply('《✧》 Por favor, menciona el nombre o URL del video que deseas descargar.');
      }

      await msg.react('🕒');
      const videoMatch = input.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/|v\/))([a-zA-Z0-9_-]{11})/);
      const query = videoMatch ? 'https://youtu.be/' + videoMatch[1] : input;
      let url = query;
      let title = null;
      let thumbBuffer = null;

      try {
        const videoInfo = await getVideoInfo(query, videoMatch);
        if (videoInfo) {
          url = videoInfo.url;
          title = videoInfo.title;
          try { thumbBuffer = await getBuffer(videoInfo.image); } catch {}
          const vistas = (videoInfo.views || 0).toLocaleString();
          const canal = videoInfo.author?.name || 'Desconocido';
          const infoMessage = `➩ Descargando › ${title}\n\n> ❖ Canal › *${canal}*\n> ⴵ Duración › *${videoInfo.timestamp || 'Desconocido'}*\n> ❀ Vistas › *${vistas}*\n> ✩ Publicado › *${videoInfo.ago || 'Desconocido'}*\n> ❒ Enlace › *${url}*`;
          if (thumbBuffer) {
            await sock.sendMessage(msg.chat, { image: thumbBuffer, caption: infoMessage }, { quoted: msg });
          } else {
            await sock.sendMessage(msg.chat, { text: infoMessage }, { quoted: msg });
          }
        }
      } catch {}

      const audio = await getAudioFromApis(url);
      if (!audio?.url) {
        await msg.react('✖️');
        return msg.reply('《✧》 No se pudo descargar el *audio*, intenta más tarde.');
      }

      const audioBuffer = await getBuffer(audio.url);
      const safeTitle = String(title || 'audio').replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'audio';
      const enviarComoDoc = Math.random() < 0.4 && Boolean(thumbBuffer && title);

      let mensaje;
      if (enviarComoDoc) {
        let thumbBuffer2;
        try {
          thumbBuffer2 = await sharp(thumbBuffer).resize(300, 300).jpeg({ quality: 80 }).toBuffer();
        } catch {}
        mensaje = {
          audio: audioBuffer, ptt: true,
          mimetype: 'audio/mp4',
          fileName: `${safeTitle}.m4a`,
          ...(thumbBuffer2 ? { jpegThumbnail: thumbBuffer2 } : {})
        };
      } else {
        mensaje = { audio: audioBuffer, ptt: true, fileName: `${safeTitle}.m4a`, mimetype: 'audio/mp4' };
      }

      await sock.sendMessage(msg.chat, mensaje, { quoted: msg });
      await msg.react('✔️');
    } catch (e) {
      await msg.react('✖️');
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};

async function getAudioFromApis(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 90000);
  try {
    const r = await fetch(`http://127.0.0.1:5158/api/ytmp3?url=${encodeURIComponent(url)}&apikey=arcane-master-2026`, { signal: c.signal }).then(x => x.json());
    if (r?.status && r.result?.dl) return { url: r.result.dl };
  } catch {} finally { clearTimeout(t); }
  return null;
}
