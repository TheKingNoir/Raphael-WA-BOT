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
      const content = extractMessageContent(quoted.message || quoted);
      if (!content) {
        await msg.react('✖️');
        return msg.reply('《✧》 No se pudo extraer el contenido.');
      }
      const mediaKey = Object.keys(content).find(k => /^(image|video|audio)Message$/i.test(k));
      if (!mediaKey || !content[mediaKey]) {
        await msg.react('✖️');
        return msg.reply('《✧》 El mensaje citado no contiene una imagen, video o audio compatible.');
      }
      const mediaMessage = content[mediaKey];
      const streamType = mediaKey.replace('Message', '').toLowerCase();
      const stream = await downloadContentFromMessage(mediaMessage, streamType);
      if (!stream) {
        await msg.react('✖️');
        return msg.reply('《✧》 No se pudo descargar el contenido.');
      }
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      const buffer = Buffer.concat(chunks);

      if (streamType === 'video') {
        await sock.sendMessage(msg.chat, { video: buffer, caption: mediaMessage.caption || '', mimetype: 'video/mp4' }, { quoted: msg });
      } else if (streamType === 'image') {
        await sock.sendMessage(msg.chat, { image: buffer, caption: mediaMessage.caption || '' }, { quoted: msg });
      } else if (streamType === 'audio') {
        await sock.sendMessage(msg.chat, { audio: buffer, mimetype: mediaMessage.mimetype || 'audio/ogg; codecs=opus', ptt: Boolean(mediaMessage.ptt) }, { quoted: msg });
      }
      await msg.react('✔️');
    } catch (e) {
      await msg.react('✖️');
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};
