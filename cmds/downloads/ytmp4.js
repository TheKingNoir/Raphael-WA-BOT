import yts from 'yt-search';
import fetch from 'node-fetch';
import { getBuffer } from '#serialize';
import sharp from 'sharp';

export default {
  command: ['play2', 'mp4', 'ytmp4', 'ytvideo', 'playvideo'],
  category: 'downloads',
  description: 'Descargar un vídeo de YouTube.',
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
        const search = await yts(query);
        if (search?.all?.length) {
          const videoInfo = videoMatch
            ? search.videos.find(v => v.videoId === videoMatch[1]) || search.all[0]
            : search.all[0];
          if (videoInfo) {
            url = videoInfo.url;
            title = videoInfo.title;
            try { thumbBuffer = await getBuffer(videoInfo.image); } catch {}
            const vistas = (videoInfo.views || 0).toLocaleString();
            const canal = videoInfo.author?.name || 'Desconocido';
            const duracion = videoInfo.timestamp || "0:00";
        const rawAgo = String(videoInfo.ago || "").trim();
        const mAgo = rawAgo.match(/(\d+)\s*(years?|yrs?|y|months?|mos?|mo|weeks?|wks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/i);
        const uKey = mAgo ? mAgo[2].toLowerCase() : "";
        const uMap = { y: ["año", "años"], yr: ["año", "años"], yrs: ["año", "años"], year: ["año", "años"], years: ["año", "años"], mo: ["mes", "meses"], mos: ["mes", "meses"], month: ["mes", "meses"], months: ["mes", "meses"], w: ["semana", "semanas"], wk: ["semana", "semanas"], wks: ["semana", "semanas"], week: ["semana", "semanas"], weeks: ["semana", "semanas"], d: ["día", "días"], day: ["día", "días"], days: ["día", "días"], h: ["hora", "horas"], hr: ["hora", "horas"], hrs: ["hora", "horas"], hour: ["hora", "horas"], hours: ["hora", "horas"], m: ["minuto", "minutos"], min: ["minuto", "minutos"], mins: ["minuto", "minutos"], minute: ["minuto", "minutos"], minutes: ["minuto", "minutos"], s: ["segundo", "segundos"], sec: ["segundo", "segundos"], secs: ["segundo", "segundos"], second: ["segundo", "segundos"], seconds: ["segundo", "segundos"] };
        const publicado = mAgo && uMap[uKey] ? "Hace " + mAgo[1] + " " + uMap[uKey][mAgo[1] === "1" ? 0 : 1] + "." : (rawAgo || "Desconocido");
        const tamano = videoInfo.seconds ? ((videoInfo.seconds * 40) / 1024).toFixed(1) : "5.0";
        const infoMessage = `╭┈──̇─̇─̇──────────̇─̇─̇──◯◝
┊「 *Descargando Video 🪽* 」
┊───────✧₊∘℘∘₊✧───────
┊ *🔊 DESCRIPCIÓN:*
┊  ${title}
┊┈─────̇─̇─̇───────────◯◝
┊ *👤 CANAL:* ${canal}
┊ *👁️ VISTAS:* ${vistas}
┊ *⬆️ PUBLICADO:* ${publicado}
┊ *🕓 DURACION:* ${duracion} minutos.
┊ *💾 TAMAÑO:* ${tamano} Mgbs.
┊ *🔗 ENLACE:* ${url}
┊ ───────✧₊∘℘∘₊✧───────
╰────────────────────╯
                ᨳ︪︩፝֟͝    ␥ ⃟𝐑𝐚𝐩𝐡𝐚𝐞𝐥 ²⁰²⁶ ©`;
            if (thumbBuffer) {
              await sock.sendMessage(msg.chat, { image: thumbBuffer, caption: infoMessage }, { quoted: msg });
            } else {
              await sock.sendMessage(msg.chat, { text: infoMessage }, { quoted: msg });
            }
          }
        }
      } catch {}

      const video = await getVideoFromApis(url);
      if (!video?.url) {
        await msg.react('✖️');
        return msg.reply('《✧》 No se pudo descargar el *video*, intenta más tarde.');
      }

      const videoBuffer = await getBuffer(video.url);
      const safeTitle = String(title || 'video').replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'video';
      const enviarComoDocumento = Math.random() < 0.4 && Boolean(thumbBuffer && title);

      let mensaje;
      if (enviarComoDocumento) {
        let thumbBuffer2;
        try {
          thumbBuffer2 = await sharp(thumbBuffer).resize(300, 300).jpeg({ quality: 80 }).toBuffer();
        } catch {}
        mensaje = {
          document: videoBuffer,
          mimetype: 'video/mp4',
          fileName: `${safeTitle}.mp4`,
          ...(thumbBuffer2 ? { jpegThumbnail: thumbBuffer2 } : {})
        };
      } else {
        mensaje = { video: videoBuffer, fileName: `${safeTitle}.mp4`, mimetype: 'video/mp4' };
      }

      await sock.sendMessage(msg.chat, mensaje, { quoted: msg });
      await msg.react('✔️');
    } catch (e) {
      await msg.react('✖️');
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};

async function getVideoFromApis(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 90000);
  try {
    const r = await fetch(`http://127.0.0.1:5158/api/ytmp4?url=${encodeURIComponent(url)}&quality=480&apikey=arcane-master-2026`, { signal: c.signal }).then(x => x.json());
    if (r?.status && r.result?.dl) return { url: r.result.dl };
  } catch {} finally { clearTimeout(t); }
  return null;
}
