import db from '#db';

export default {
  command: ['self'],
  category: 'socket',
  description: 'Hacer privado o público tu bot.',
  run: async ({ msg, sock, args, isROwner }) => {
    if (!isROwner) return msg.reply(global.mess.socket);
    const idBot = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
    const config = (idBot ? db.getSettings(idBot) : null) || {};
    const estado = config.self ? 1 : 0;
    const opt = (args[0] || '').toLowerCase();

    if (opt === 'enable' || opt === 'on') {
      if (estado) return msg.reply('《✧》 El modo *Self* ya estaba activado.');
      db.setSettings(idBot, 'self', 1);
      return msg.reply('《✧》 Has *Activado* el modo *Self*.');
    }
    if (opt === 'disable' || opt === 'off') {
      if (!estado) return msg.reply('《✧》 El modo *Self* ya estaba desactivado.');
      db.setSettings(idBot, 'self', 0);
      return msg.reply('《✧》 Has *Desactivado* el modo *Privado*.');
    }
    return msg.reply(`*☆ Self (✿❛◡❛)*\n➮ *Estado ›* ${estado ? '✓ Activado' : '✗ Desactivado'}\n\n❀ Puedes cambiarlo con:\n> ● _Activar ›_ *self on*\n> ● _Desactivar ›_ *self off*`);
  },
};
