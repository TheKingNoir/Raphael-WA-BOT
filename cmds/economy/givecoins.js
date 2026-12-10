import db from '#db';

export default {
  command: ['givecoins', 'pay', 'coinsgive'],
  category: 'economy',
  description: 'Dar coins a un usuario.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const chatId = msg.chat;
    const botId = sock.user.id.split(':')[0] + '@s.whatsapp.net';
    const botSettings = db.getSettings(botId) || {};
    const monedas = botSettings.currency || 'coins';
    const chatData = db.getChat(chatId);
    if (chatData.adminonly || !chatData.economy) {
      return msg.reply(`ꕥ Los comandos de *Economía* están desactivados en este grupo.\n\nUn *administrador* puede activarlos con el comando:\n» *${usedPrefix}economy on*`);
    }

    const who = msg.quoted?.sender || msg.mentionedJid?.[0] || (args[1] ? (args[1].replace(/[@ .+-]/g, '') + '@s.whatsapp.net') : null);
    if (!who) {
      return msg.reply(`❀ Debes mencionar a quien quieras transferir *${monedas}*.\n> Ejemplo » *${usedPrefix + command} 25000 @mencion*`);
    }
    if (who === msg.sender) {
      return msg.reply(`ꕥ No puedes transferirte *${monedas}* a ti mismo.`);
    }

    const senderData = db.getChatUser(chatId, msg.sender);
    const targetData = db.getChatUser(chatId, who);
    if (!targetData) {
      return msg.reply('ꕥ El usuario mencionado no está registrado en el bot.');
    }

    const amountArg = args.find(a => !a.startsWith('@')) || args[0];
    const rawCantidad = String(amountArg || '').replace(/[¥$,]/g, '').trim().toLowerCase();
    const cantidad = rawCantidad === 'all' ? (senderData.bank || 0) : (/^\d+$/.test(rawCantidad) ? parseInt(rawCantidad, 10) : NaN);
    if (!rawCantidad || isNaN(cantidad) || cantidad <= 0) {
      return msg.reply(`ꕥ Ingresa una cantidad válida de *${monedas}* para transferir.`);
    }
    if ((senderData.bank || 0) < cantidad) {
      return msg.reply(`ꕥ No tienes suficientes *${monedas}* en el banco para transferir.\n> Tu saldo actual: *¥${(senderData.bank || 0).toLocaleString()} ${monedas}*`);
    }

    const newSenderBank = (senderData.bank || 0) - cantidad;
    db.setChatUser(chatId, msg.sender, 'bank', newSenderBank);
    db.setChatUser(chatId, who, 'bank', (targetData.bank || 0) + cantidad);
    const userData = db.getUser(who);
    const name = userData?.name || who.split('@')[0];
    await sock.sendMessage(
      chatId,
      {
        text: `❀ Transferiste *¥${cantidad.toLocaleString()} ${monedas}* a *${name}*\n> Ahora tienes *¥${newSenderBank.toLocaleString()} ${monedas}* en tu banco.`,
        mentions: [who]
      },
      { quoted: msg }
    );
  }
};
