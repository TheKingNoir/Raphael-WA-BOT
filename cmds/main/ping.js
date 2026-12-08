import db from '#db';

export default {
  command: ['ping', 'p', 'speed'],
  category: 'main',
  run: async ({ msg, sock }) => {
    const botId = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
    const namebot = (botId ? db.getSettings(botId)?.namebot : null) || 'Raphael Bot';
    const start = Date.now();
    const sent = await sock.sendMessage(msg.chat, { text: '`❏ ¡Pong!`' + `\n> *${namebot}*` }, { quoted: msg });
    const latency = Date.now() - start;
    await sock.sendMessage(msg.chat, { text: `✿ *Pong!*\n> Tiempo ⴵ ${latency}ms`, edit: sent.key }, { quoted: msg });
  },
};
