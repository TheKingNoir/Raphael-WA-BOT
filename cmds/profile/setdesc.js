import db from '#db';

export default {
  command: ['setdescription', 'setdesc'],
  category: 'profile',
  description: 'Establecer tu descripción de perfil.',
  run: async ({ msg, args, usedPrefix, command }) => {
    const input = args.join(' ').trim();
    if (!input) {
      return msg.reply(`《✧》 Debes especificar una descripción válida para tu perfil.\n\n> ✐ Ejemplo » *${usedPrefix + command} Hola, uso WhatsApp!*`);
    }
    if (input.length > 200) {
      return msg.reply('《✧》 La descripción no puede superar los 200 caracteres.');
    }
    db.setUser(msg.sender, 'description', input);
    return msg.reply(`✎ Se ha establecido tu descripción, puedes revisarla con ${usedPrefix}profile ฅ^•ﻌ•^ฅ`);
  },
};
