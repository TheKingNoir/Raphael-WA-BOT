import sharp from 'sharp';
import db from '#db';

async function resizeImage(media) {
  return sharp(media)
    .resize(720, 720, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer();
}

export default {
  command: ['setimage', 'setpfp'],
  category: 'socket',
  description: 'Cambiar la imagen de perfil del bot.',
  run: async ({ msg, sock, args, isROwner }) => {
    if (!isROwner) return msg.reply(global.mess.socket);
    const idBot = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
    const config = (idBot ? db.getSettings(idBot) : null) || {};
    const q = msg.quoted || msg;
    const mime = (q.content || q).mimetype || q.mediaType || '';
    if (!/image/i.test(mime)) {
      return msg.reply('✐ Debes enviar o citar una imagen para cambiar la foto de perfil del bot.');
    }
    try {
      const media = await q.download();
      if (!media) return msg.reply('✎ No se pudo descargar la imagen.');
      const isFull = args.some(a => a.toLowerCase() === 'full');
      if (isFull) {
        const img = await resizeImage(media);
        await sock.query({
          tag: 'iq',
          attrs: { to: idBot, type: 'set', xmlns: 'w:profile:picture' },
          content: [{ tag: 'picture', attrs: { type: 'image' }, content: img }]
        });
      } else {
        await sock.updateProfilePicture(idBot, media);
      }
      return msg.reply(`✿ Se ha actualizado la foto de perfil de *${config.namebot || config.botname || 'Bot'}*!`);
    } catch (e) {
      return msg.reply(`《✧》 No se pudo actualizar la foto de perfil.\n> [Error: *${e.message}*]`);
    }
  },
};
