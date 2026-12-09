import db from '#db';

export default {
  command: ['setbotcurrency', 'setcurrency'],
  category: 'socket',
  description: 'Cambiar la moneda del bot.',
  run: async ({ msg, sock, args, usedPrefix, command, isROwner }) => {
    if (!isROwner) return msg.reply(global.mess.socket);
    const idBot = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
    const value = args.join(' ').trim();
    if (!value) return msg.reply(`✐ Debes escribir un nombre de moneda válido.\n> Ejemplo: *${usedPrefix + command} Coins*`);
    if (value.length > 25) return msg.reply('ꕥ El nombre de la moneda no puede superar los 25 caracteres.');
    db.setSettings(idBot, 'currency', value);
    return msg.reply(`✿ Se ha cambiado la moneda del bot a *${value}*`);
  },
};
