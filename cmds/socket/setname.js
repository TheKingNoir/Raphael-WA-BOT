import db from '#db';

export default {
  command: ['setbotname', 'setname'],
  category: 'socket',
  description: 'Cambiar el nombre del bot.',
  run: async ({ msg, sock, args, usedPrefix, command, isROwner }) => {
    if (!isROwner) return msg.reply(global.mess.socket);
    const idBot = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
    const value = args.join(' ').trim();
    if (!value) {
      return msg.reply(`✐ Debes escribir un nombre corto y un nombre largo válido.\n> Ejemplo: *${usedPrefix + command} Raphael / Raphael Bot*`);
    }

    const slashIdx = value.indexOf('/');
    let short, long;
    if (slashIdx !== -1) {
      short = value.slice(0, slashIdx).trim();
      long = value.slice(slashIdx + 1).trim();
      if (!short || !long) return msg.reply('✎ Usa el formato: *NombreCorto / Nombre Largo*');
      if (/\s/.test(short)) return msg.reply('❖ El nombre corto no puede contener espacios.');
    } else {
      short = value.split(/\s+/)[0];
      long = value;
    }

    db.setSettings(idBot, { namebot: short.slice(0, 30), botname: long.slice(0, 60) });
    return msg.reply(`✿ ¡El nombre del bot ha sido actualizado!\n\n❒ Nombre corto: *${short.slice(0, 30)}*\n❒ Nombre largo: *${long.slice(0, 60)}*`);
  },
};
