import os from 'os';
import { sizeFormatter } from 'human-readable';
import db from '#db';

function getDefaultHostId() {
  if (process.env.HOSTNAME) {
    return process.env.HOSTNAME.split('-')[0];
  }
  return 'Default_host_id';
}

const format = sizeFormatter({ std: 'JEDEC', decimalPlaces: 2, keepTrailingZeroes: false, render: (literal, symbol) => `${literal} ${symbol}B` });

export default {
  command: ['status', 'estado'],
  category: 'main',
  description: 'Ver el estado del bot.',
  run: async ({ msg, sock }) => {
    const hostId = getDefaultHostId();
    const { usersCount, totalCommands, chatsCount } = db.getStatsSummary();
    const botId = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
    const botSettings = (botId ? db.getSettings(botId) : null) || {};
    const botname = botSettings.botname || 'Bot';

    const estadoBot = `「❀」 Estado de *${botname}* (●´ϖ\`●)
◇ *Usuarios registrados ›* ${usersCount.toLocaleString()}
◇ *Grupos registrados ›* ${chatsCount.toLocaleString()}
◇ *Comandos ejecutados ›* ${toNum(totalCommands)}`;

    const sistema = os.type();
    const cpu = os.cpus().length;
    const ramTotal = format(os.totalmem());
    const ramUsada = format(os.totalmem() - os.freemem());
    const arquitectura = os.arch();
    const mem = process.memoryUsage();
    const estadoServidor = `➭ Estado del Servidor *₍ᐢ..ᐢ₎♡*

❖ *Sistema ›* ${sistema}
❖ *CPU ›* ${cpu} cores
❖ *RAM ›* ${ramTotal}
❖ *RAM Usado ›* ${ramUsada}
❖ *Arquitectura ›* ${arquitectura}
❖ *Host ID ›* ${hostId}

*❑ Uso de Memoria NODEJS*
◆ *Ram Utilizada* › ${format(mem.rss)}
◆ *Heap Reservado* › ${format(mem.heapTotal)}
◆ *Heap Usado* › ${format(mem.heapUsed)}
◆ *Módulos Nativos* › ${format(mem.external)}
◆ *Buffers de Datos* › ${format(mem.arrayBuffers)}`;

    const mensajeEstado = `${estadoBot}\n\n${estadoServidor}`;
    await sock.sendMessage(msg.chat, { text: mensajeEstado }, { quoted: msg });
  }
};

function toNum(number) {
  if (number >= 1000 && number < 1000000) {
    return (number / 1000).toFixed(1) + 'k';
  } else if (number >= 1000000) {
    return (number / 1000000).toFixed(1) + 'M';
  } else {
    return number.toString();
  }
}
