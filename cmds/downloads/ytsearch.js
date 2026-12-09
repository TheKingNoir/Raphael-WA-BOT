import yts from 'yt-search';
import { getBuffer } from '#serialize';

export default {
  command: ['ytsearch', 'search', 'yts'],
  category: 'downloads',
  description: 'Buscar videos de YouTube.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const query = args.join(' ').trim();
    if (!query) {
      return msg.reply('《✧》 Por favor, ingresa el título de un vídeo.');
    }
    try {
      const ress = await yts(query);
      const armar = (ress?.all || []).slice(0, 10);
      if (!armar.length) {
        return msg.reply(`《✧》 No se encontraron resultados para *${query}*.`);
      }

      const teks2 = armar
        .map((v) => {
          switch (v.type) {
            case 'video':
              return `➩ *Título ›* *${v.title}*\n\n> ⴵ *Duración ›* ${v.timestamp || 'N/A'}\n> ❖ *Subido ›* ${v.ago || 'N/A'}\n> ✿ *Vistas ›* ${(v.views || 0).toLocaleString()}\n> ❒ *Url ›* ${v.url}`.trim();
            case 'channel':
              return `> ❖ Canal › *${v.name}*\n> ❒ Url › ${v.url}\n> ❀ Subscriptores › ${v.subCountLabel || 'N/A'} (${v.subCount || 0})\n> ✿ Videos totales › ${v.videoCount || 0}`.trim();
            default:
              return null;
          }
        })
        .filter(Boolean)
        .join('\n\n╾۪〬─ ┄۫╌ ׄ┄┈۪ ─〬 ׅ┄╌ ۫┈ ─ׄ─۪〬 ┈ ┄۫╌ ─ׄ〬╼\n\n');

      const firstImg = armar.find(v => v.image || v.thumbnail)?.image || armar.find(v => v.thumbnail)?.thumbnail;
      let Ibuff = null;
      if (firstImg) {
        try { Ibuff = await getBuffer(firstImg); } catch {}
      }

      if (Ibuff) {
        await sock.sendMessage(msg.chat, { image: Ibuff, caption: teks2 }, { quoted: msg });
      } else {
        await sock.sendMessage(msg.chat, { text: teks2 }, { quoted: msg });
      }
    } catch (e) {
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  },
};
