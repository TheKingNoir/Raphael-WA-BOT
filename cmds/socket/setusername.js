// cmds/socket/setusername.js
export default {
  command: ['setusername'],
  category: 'socket',
  description: 'Cambiar el nombre de usuario del bot.',
  run: async ({ msg, sock, args, usedPrefix, command, isROwner }) => {
    if (!isROwner) return msg.reply(global.mess.socket);
    const value = args.join(' ').trim();
    if (!value) return msg.reply(`✎ Debes escribir un nombre de usuario válido.\n> Ejemplo: *${usedPrefix + command} Raphael*`);
    if (value.length > 25) return msg.reply('ꕥ El nombre de usuario no puede superar los 25 caracteres.');
    try {
      await sock.updateProfileName(value);
      return msg.reply(`✿ El nombre de usuario del bot ha sido actualizado a *${value}*!`);
    } catch (e) {
      return msg.reply(`《✧》 No se pudo actualizar el nombre de usuario.\n> [Error: *${e.message}*]`);
    }
  },
};
