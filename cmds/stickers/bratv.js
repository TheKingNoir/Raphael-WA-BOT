// cmds/stickers/bratv.js
import axios from 'axios';
import db from '#db';

const fetchStickerVideo = async (text) => {
  const response = await axios.get('https://skyzxu-brat.hf.space/brat-animated', {
    params: { text },
    responseType: 'arraybuffer',
    timeout: 30000
  });
  if (!response.data) throw new Error('Error al obtener el video de la API.');
  return Buffer.from(response.data);
};

export default {
  command: ['bratv'],
  category: 'stickers',
  description: 'Crear un video-sticker estilo brat.',
  run: async ({ msg, sock, usedPrefix, command, text }) => {
    try {
      const content = msg.quoted?.text || text;
      if (!content) {
        return sock.reply(msg.chat, '《✧》 Por favor, responde a un mensaje o ingresa un texto para crear el Sticker.', msg);
      }
      await msg.react('🕒');
      const user = db.getUser(msg.sender) || {};
      const name = user.name || msg.pushName || msg.sender.split('@')[0];
      const meta1 = user.metadatos ? String(user.metadatos).trim() : '';
      const meta2 = user.metadatos2 ? String(user.metadatos2).trim() : '';
      const texto1 = meta1 || 'Raphael Wᴀʙᴏᴛ';
      const texto2 = meta1 ? (meta2 || '') : `@${name}`;
      const videoBuffer = await fetchStickerVideo(content);
      await sock.sendVideoAsSticker(msg.chat, videoBuffer, msg, { packname: texto1, author: texto2 });
      await msg.react('✔️');
    } catch (e) {
      await msg.react('✖️');
      return msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};
