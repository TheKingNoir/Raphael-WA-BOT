export default {
  command: ['leave', 'salir'],
  category: 'socket',
  description: 'Salir de un grupo.',
  run: async ({ msg, sock, args, usedPrefix, command, isROwner }) => {
    if (!isROwner) return msg.reply(global.mess.socket);
    const groupId = (args[0] || msg.chat || '').trim();
    if (!groupId.endsWith('@g.us')) {
      return msg.reply(`《✧》 Debes usar este comando dentro de un grupo o indicar un ID de grupo válido.\n> Ejemplo: *${usedPrefix + command} 120363...@g.us*`);
    }
    try {
      if (args[0] && groupId !== msg.chat) {
        await sock.groupLeave(groupId);
        return msg.reply(`❀ El bot ha salido del grupo *${groupId}*.`);
      }
      await sock.groupLeave(groupId);
    } catch (e) {
      return msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  },
};
