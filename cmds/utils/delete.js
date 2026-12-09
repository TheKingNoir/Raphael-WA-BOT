import db from '#db';

export default {
  command: ['del', 'delete'],
  category: 'utils',
  description: 'Eliminar un mensaje.',
  run: async ({ msg, sock, isAdmins, isBotAdmins, isOwner }) => {
    if (!msg.quoted) {
      return sock.reply(msg.chat, '《✧》 Por favor, cita el mensaje que deseas eliminar.', msg);
    }
    const botJid = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
    const botSettings = (botJid ? db.getSettings(botJid) : null) || {};
    const botname = botSettings.namebot || 'Bot';
    const isBotMessage = Boolean(msg.quoted.fromMe);
    const hasmark = (msg.quoted.text || msg.quoted.body || '').includes('\u206c');

    if (isBotMessage) {
      if (hasmark && !isAdmins && !isOwner) {
        return sock.reply(msg.chat, '《✧》 No puedes eliminar el mensaje citado.', msg);
      }
    } else {
      if (!isAdmins && !isOwner) {
        return sock.reply(msg.chat, '《✧》 Debes ser administrador para eliminar mensajes de otros usuarios.', msg);
      }
      if (!isBotAdmins) {
        return sock.reply(msg.chat, `《✧》 *${botname}* debe ser administrador para eliminar ese mensaje.`, msg);
      }
    }

    return sock.sendMessage(msg.quoted.chat, {
      delete: {
        remoteJid: msg.quoted.chat,
        fromMe: isBotMessage,
        id: msg.quoted.id,
        ...(!isBotMessage && msg.quoted.sender ? { participant: msg.quoted.sender } : {})
      }
    });
  }
};
