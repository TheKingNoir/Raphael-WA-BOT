import { delay } from 'baileys';
import db from '#db';

export default {
  command: ['slot'],
  category: 'economy',
  description: 'Apostar coins en el casino.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const chat = db.getChat(msg.chat);
    if (chat.adminonly || !chat.economy) {
      return msg.reply(`ꕥ Los comandos de *Economía* están desactivados en este grupo.\n\nUn *administrador* puede activarlos con el comando:\n» *${usedPrefix}economy on*`);
    }
    const botId = sock.user.id.split(':')[0] + '@s.whatsapp.net';
    const bot = db.getSettings(botId) || {};
    const currency = bot.currency || 'coins';
    const user = db.getChatUser(msg.chat, msg.sender);

    const apuesta = parseInt(String(args[0] || '').replace(/\D/g, ''), 10);
    if (isNaN(apuesta) || apuesta <= 0) {
      return msg.reply('❀ Por favor, ingresa la cantidad que deseas apostar.');
    }
    if (user.lastslot && Date.now() - user.lastslot < 30000) {
      const restante = user.lastslot + 30000 - Date.now();
      return msg.reply(`ꕥ Debes esperar *${formatTime(restante)}* para usar *${usedPrefix + command}* nuevamente.`);
    }
    if (apuesta < 100) {
      return msg.reply(`ꕥ El mínimo para apostar es de 100 *${currency}*.`);
    }
    if ((user.coins || 0) < apuesta) {
      return msg.reply(`ꕥ Tus *${currency}* no son suficientes para apostar esa cantidad.`);
    }

    db.setChatUser(msg.chat, msg.sender, 'lastslot', Date.now());
    const emojis = ['✾', '❃', '❁'];
    const getRandomEmojis = () => {
      const x = Array.from({ length: 3 }, () => emojis[Math.floor(Math.random() * emojis.length)]);
      const y = Array.from({ length: 3 }, () => emojis[Math.floor(Math.random() * emojis.length)]);
      const z = Array.from({ length: 3 }, () => emojis[Math.floor(Math.random() * emojis.length)]);
      return { x, y, z };
    };

    const { key } = await sock.sendMessage(msg.chat, { text: '「✿」| *SLOTS* \n────────\n' }, { quoted: msg });
    for (let i = 0; i < 4; i++) {
      const { x, y, z } = getRandomEmojis();
      const animationText = `「✿」| *SLOTS* \n────────\n${x[0]} : ${y[0]} : ${z[0]}\n${x[1]} : ${y[1]} : ${z[1]}\n${x[2]} : ${y[2]} : ${z[2]}\n────────`;
      await sock.sendMessage(msg.chat, { text: animationText, edit: key }, { quoted: msg });
      await delay(300);
    }

    const { x, y, z } = getRandomEmojis();
    const tripleLine =
      (x[0] === y[0] && y[0] === z[0]) ||
      (x[1] === y[1] && y[1] === z[1]) ||
      (x[2] === y[2] && y[2] === z[2]);
    const doubleCenter = x[1] === y[1] || x[1] === z[1] || y[1] === z[1];

    let resultado;
    let newCoins = user.coins || 0;
    if (tripleLine) {
      const premio = apuesta * 2;
      resultado = `❀ ¡Ganaste! *¥${premio.toLocaleString()} ${currency}*.`;
      newCoins += premio;
    } else if (doubleCenter) {
      const consolacion = Math.max(10, Math.floor(apuesta * 0.25));
      resultado = `❀ Casi lo logras. *Toma ¥${consolacion.toLocaleString()} ${currency}* por intentarlo.`;
      newCoins += consolacion;
    } else {
      resultado = `❀ Perdiste *¥${apuesta.toLocaleString()} ${currency}*.`;
      newCoins = Math.max(0, newCoins - apuesta);
    }

    db.setChatUser(msg.chat, msg.sender, 'coins', newCoins);
    const finalText = `「✿」| *SLOTS* \n────────\n${x[0]} : ${y[0]} : ${z[0]}\n${x[1]} : ${y[1]} : ${z[1]}\n${x[2]} : ${y[2]} : ${z[2]}\n────────\n${resultado}`;
    await sock.sendMessage(msg.chat, { text: finalText, edit: key }, { quoted: msg });
  }
};

function formatTime(ms) {
  const totalSec = Math.ceil(ms / 1000);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const parts = [];
  if (minutes > 0) parts.push(`${minutes} minuto${minutes !== 1 ? 's' : ''}`);
  parts.push(`${seconds} segundo${seconds !== 1 ? 's' : ''}`);
  return parts.join(' ');
}
