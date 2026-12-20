import { downloadContentFromMessage, extractMessageContent } from 'baileys';

export default {
  command: ['readviewonce', 'read', 'readvo'],
  category: 'utils',
  description: 'Convertir imagen/video de una vista a contenido.',
  run: async ({ msg, sock, usedPrefix, command }) => {
    const quoted = msg.quoted;
    if (!quoted) {
      return msg.reply('《✧》 Por favor, responde a un mensaje "ViewOnce" para ver su contenido.');
    }

    try {
      await msg.react('🕒');

      const quotedId =
        quoted.id ||
        quoted.key?.id ||
        msg.message?.extendedTextMessage?.contextInfo?.stanzaId;

      let buffer, streamType, caption = '', mimetype = '', ptt = false;

      // 1. Buscar primero el archivo ya descargado en caché
      const cached = quotedId ? await global.viewOnceCache?.get(quotedId) : null;

      if (cached) {
        ({ buffer, streamType, caption, mimetype, ptt } = cached);
      } else {
        // 2. Si no está en caché, intentar descarga directa desde la cita
        const content = extractMessageContent(quoted.message || quoted);
        if (!content) {
          await msg.react('❌');
          return msg.reply('《✧》 No se pudo extraer el contenido.');
        }

        const mediaKey = Object.keys(content).find(k => /^(image|video|audio)Message$/i.test(k));
        if (!mediaKey || !content[mediaKey]) {
          await msg.react('❌');
          return msg.reply('《✧》 El mensaje citado no contiene una imagen, video o audio compatible.');
        }

        const mediaMessage = content[mediaKey];
        if (!mediaMessage.url && !mediaMessage.directPath) {
          await msg.react('❌');
          return msg.reply('《✧》 WhatsApp bloqueó la descarga de esta cita y el archivo no está en caché (solo se guardan ViewOnce nuevos por 15 min).');
        }

        streamType = mediaKey.replace('Message', '').toLowerCase();
        caption = mediaMessage.caption || '';
        mimetype = mediaMessage.mimetype || '';
        ptt = Boolean(mediaMessage.ptt);

        const stream = await downloadContentFromMessage(mediaMessage, streamType);
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        buffer = Buffer.concat(chunks);
      }

      if (streamType === 'video') {
        await sock.sendMessage(msg.chat, { video: buffer, caption, mimetype: 'video/mp4' }, { quoted: msg });
      } else if (streamType === 'image') {
        await sock.sendMessage(msg.chat, { image: buffer, caption }, { quoted: msg });
      } else if (streamType === 'audio') {
        await sock.sendMessage(msg.chat, { audio: buffer, mimetype: mimetype || 'audio/ogg; codecs=opus', ptt }, { quoted: msg });
      }

      await msg.react('✔️');
    } catch (e) {
      await msg.react('❌');
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};
