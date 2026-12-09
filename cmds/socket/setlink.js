import db from '#db';

export default {
  command: ['setlink', 'setbotlink'],
  category: 'socket',
  description: 'Cambiar el enlace del bot.',
  run: async ({ msg, sock, args, isROwner }) => {
    if (!isROwner) return msg.reply(global.mess.socket);
    const idBot = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
    const value = args.join(' ').trim();
    if (!value) {
      return msg.reply('✿ Por favor, ingresa un enlace válido que comience con http:// o https://');
    }
    try {
      const parsed = new URL(value);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        return msg.reply('ꕥ El enlace debe comenzar con http:// o https://');
      }
      db.setSettings(idBot, 'link', parsed.href);
      return msg.reply('✎ Se cambió el enlace del Socket correctamente.');
    } catch {
      return msg.reply('ꕥ El enlace proporcionado no es válido.');
    }
  },
};
