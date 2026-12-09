// cmds/socket/setstatus.js
export default {
  command: ['setstatus'],
  category: 'socket',
  description: 'Cambiar el estado del bot.',
  run: async ({ msg, sock, args, usedPrefix, command, isROwner }) => {
    if (!isROwner) return msg.reply(global.mess.socket);
    const value = args.join(' ').trim();
    if (!value) return msg.reply(`✐ Debes escribir un estado válido.\n> Ejemplo: *${usedPrefix + command} Hola! soy Raphael*`);
    if (value.length > 139) return msg.reply('ꕥ El estado no puede superar los 139 caracteres.');
    try {
      await sock.updateProfileStatus(value);
      return msg.reply(`✿ Se ha actualizado el estado del bot a *${value}*!`);
    } catch (e) {
      return msg.reply(`《✧》 No se pudo actualizar el estado.\n> [Error: *${e.message}*]`);
    }
  },
};
