import { delay } from 'baileys';
import db from '#db';

export default {
  command: ['apostar', 'casino'],
  category: 'economy',
  description: 'Apostar coins en el casino.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const chatData = db.getChat(msg.chat);
    if (chatData.adminonly || !chatData.economy) {
      return msg.reply(`ꕥ Los comandos de *Economía* están desactivados en este grupo.\n\nUn *administrador* puede activarlos con el comando:\n» *${usedPrefix}economy on*`);
    }
    const botId = sock.user.id.split(':')[0] + '@s.whatsapp.net';
    const bot = db.getSettings(botId) || {};
    const currency = bot.currency || 'coins';
    const botname = bot.botname || bot.namebot || 'Bot';
    const user = db.getChatUser(msg.chat, msg.sender);
    const users = db.getUser(msg.sender);
    const userName = users?.name || msg.sender.split('@')[0];

    const tiempoEspera = 30 * 1000;
    const ahora = Date.now();
    if (user.lastApuesta && ahora - user.lastApuesta < tiempoEspera) {
      const restante = user.lastApuesta + tiempoEspera - ahora;
      return sock.reply(msg.chat, `ꕥ Debes esperar *${formatTime(restante)}* para usar *${usedPrefix + command}* nuevamente.`, msg);
    }

    if (!args[0]) {
      return sock.reply(msg.chat, `❀ Ingresa la cantidad de *${currency}* que deseas apostar contra *${botname}*\n> Ejemplo: *${usedPrefix + command} 100*`, msg);
    }

    const rawArg = args[0].replace(/[¥$,]/g, '').trim().toLowerCase();
    const isAll = rawArg === 'all';
    const count = isAll ? (user.coins || 0) : (/^\d+$/.test(rawArg) ? parseInt(rawArg, 10) : NaN);
    if (isNaN(count) || count < 100) {
      return sock.reply(msg.chat, `ꕥ La cantidad mínima para apostar es *¥100 ${currency}*.`, msg);
    }
    if ((user.coins || 0) < count) {
      return sock.reply(msg.chat, `ꕥ No tienes *¥${formatNumber(count)} ${currency}* para apostar!`, msg);
    }

    db.setChatUser(msg.chat, msg.sender, 'lastApuesta', ahora);
    const Aku = Math.floor(Math.random() * 101);
    const Kamu = Math.floor(Math.random() * 65);

    let resultado = '';
    let finalCoins = user.coins || 0;
    if (Aku > Kamu) {
      finalCoins -= count;
      resultado = `> ${userName}, *Perdiste ¥${formatNumber(count)} ${currency}*.`;
    } else if (Aku < Kamu) {
      finalCoins += count;
      resultado = `> ${userName}, *Ganaste ¥${formatNumber(count)} ${currency}*.`;
    } else {
      resultado = `> ${userName}, *Empate* — recuperas tus *¥${formatNumber(count)} ${currency}*.`;
    }
    db.setChatUser(msg.chat, msg.sender, 'coins', Math.max(0, finalCoins));

    const { key } = await sock.sendMessage(msg.chat, { text: '🎲 El crupier lanza los dados... ¡Las apuestas están cerradas!' }, { quoted: msg });
    await delay(2000);
    await sock.sendMessage(msg.chat, { text: '❀ Los números están girando... ¡Prepárate para el resultado!', edit: key }, { quoted: msg });
    await delay(2000);
    const replyMsg = `❀ \`Veamos qué números tienen!\`\n\n➠ *${botname}* : ${Aku}\n➠ *${userName}* : ${Kamu}\n\n${resultado}`;
    await sock.sendMessage(msg.chat, { text: replyMsg.trim(), edit: key }, { quoted: msg });
  }
};

function formatNumber(number) {
  return number.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatTime(ms) {
  if (ms <= 0 || isNaN(ms)) return 'Ahora';
  const totalSec = Math.ceil(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  const partes = [];
  if (min) partes.push(`${min} minuto${min !== 1 ? 's' : ''}`);
  partes.push(`${sec} segundo${sec !== 1 ? 's' : ''}`);
  return partes.join(' ');
}
