import yts from 'yt-search';
import fetch from 'node-fetch';
import { getBuffer } from '#serialize';

async function getVideoInfo(query, videoMatch) {
  const search = await yts(query);
  if (!search?.all?.length) return null;
  const videoInfo = videoMatch
    ? search.videos.find(v => v.videoId === videoMatch[1]) || search.all[0]
    : (search.videos?.[0] || search.all[0]);
  return videoInfo || null;
}

async function getAudioFromApis(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 90000);
  try {
    const r = await fetch(`http://127.0.0.1:5158/api/ytmp3?url=${encodeURIComponent(url)}&apikey=arcane-master-2026`, { signal: c.signal }).then(x => x.json());
    if (r?.status && r.result?.dl) return { url: r.result.dl, title: r.result.title };
  } catch {} finally { clearTimeout(t); }
  return null;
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
      let title = 'audio';
      let videoInfo = null;

      for (let i = 0; i < 2 && !videoInfo; i++) {
      try {
        videoInfo = await getVideoInfo(query, videoMatch);
        if (videoInfo) {
          url = videoInfo.url || query;
          title = videoInfo.title || "audio";
        }
      } catch (e) {
        console.error("[YTS RETRY " + (i + 1) + "]", e.message);
      }
    }

      // Lanzar la descarga de la API EN PARALELO mientras se envía la portada
      const audioPromise = getAudioFromApis(url);

      if (videoInfo) {
        try {
          let thumbBuffer = null;
          try { thumbBuffer = await getBuffer(videoInfo.image); } catch {}
          const vistas = (videoInfo.views || 0).toLocaleString();
          const canal = videoInfo.author?.name || 'Desconocido';
          const duracion = videoInfo.timestamp || "0:00";
        const rawAgo = String(videoInfo.ago || "").trim();
        const mAgo = rawAgo.match(/(\d+)\s*(years?|yrs?|y|months?|mos?|mo|weeks?|wks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/i);
        const uKey = mAgo ? mAgo[2].toLowerCase() : "";
        const uMap = { y: ["año", "años"], yr: ["año", "años"], yrs: ["año", "años"], year: ["año", "años"], years: ["año", "años"], mo: ["mes", "meses"], mos: ["mes", "meses"], month: ["mes", "meses"], months: ["mes", "meses"], w: ["semana", "semanas"], wk: ["semana", "semanas"], wks: ["semana", "semanas"], week: ["semana", "semanas"], weeks: ["semana", "semanas"], d: ["día", "días"], day: ["día", "días"], days: ["día", "días"], h: ["hora", "horas"], hr: ["hora", "horas"], hrs: ["hora", "horas"], hour: ["hora", "horas"], hours: ["hora", "horas"], m: ["minuto", "minutos"], min: ["minuto", "minutos"], mins: ["minuto", "minutos"], minute: ["minuto", "minutos"], minutes: ["minuto", "minutos"], s: ["segundo", "segundos"], sec: ["segundo", "segundos"], secs: ["segundo", "segundos"], second: ["segundo", "segundos"], seconds: ["segundo", "segundos"] };
        const publicado = mAgo && uMap[uKey] ? "Hace " + mAgo[1] + " " + uMap[uKey][mAgo[1] === "1" ? 0 : 1] + "." : (rawAgo || "Desconocido");
        const tamano = videoInfo.seconds ? ((videoInfo.seconds * 16) / 1024).toFixed(1) : "1.0";
        const infoMessage = `╭┈──̇─̇─̇──────────̇─̇─̇──◯◝
┊「 *Descargando Audio 🪽* 」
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
          let sent = false;
        if (thumbBuffer) {
          try {
            await sock.sendMessage(msg.chat, { image: thumbBuffer, caption: infoMessage }, { quoted: msg });
            sent = true;
          } catch (imgErr) {
            console.error("[YT CARD IMG ERROR]", imgErr.message);
          }
        }
        if (!sent) {
          await sock.sendMessage(msg.chat, { text: infoMessage }, { quoted: msg });
        }
      } catch (cardErr) {
        console.error("[YT CARD ERROR]", cardErr.message);
      }
      }

      const audio = await audioPromise;
      if (!audio?.url) {
        await msg.react('❌');
        return msg.reply('❌ No se pudo descargar el audio. Intenta de nuevo.');
      }

      const audioBuffer = await getBuffer(audio.url);
      const safeTitle = (audio.title || title).replace(/[\\/:*?"<>|]/g, '').slice(0, 60);

      await sock.sendMessage(msg.chat, {
        audio: audioBuffer,
        fileName: `${safeTitle}.ogg`,
        mimetype: 'audio/ogg; codecs=opus'
      }, { quoted: msg });

      await msg.react('✔️');
    } catch (e) {
      await msg.react('❌');
      await msg.reply(`> An unexpected error occurred while executing command ${usedPrefix + command}. Please try again or contact support if the issue persists.\n> [Error: ${e.message}]`);
    }
  }
};
