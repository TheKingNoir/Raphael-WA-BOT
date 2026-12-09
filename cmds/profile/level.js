import db from '#db';

const growth = Math.pow(Math.PI / Math.E, 1.618) * Math.E * 1.5;

function xpRange(level, multiplier = global.multiplier || 2) {
  const safeLevel = Math.max(0, Math.floor(Number(level) || 0));
  const min = safeLevel === 0 ? 0 : Math.round(Math.pow(safeLevel, growth) * multiplier) + 1;
  const max = Math.round(Math.pow(safeLevel + 1, growth) * multiplier);
  return { min, max, xp: Math.max(1, max - min) };
}

export default {
  command: ['level', 'lvl'],
  category: 'profile',
  description: 'Ver tu nivel y experiencia actual.',
  run: async ({ msg, sock }) => {
    const chatId = msg.chat;
    const who = msg.mentionedJid?.[0] || msg.quoted?.sender || msg.sender;
    const user = db.getUser(who);
    if (!user) {
      return msg.reply('「✎」 El usuario mencionado no está registrado en el bot.');
    }

    const allUsers = db.getUser() || [];
    const users = Array.isArray(allUsers) ? allUsers.map(u => ({ ...u, jid: u.id })) : [];
    const sortedLevel = users.sort(
      (a, b) => (b.level || 0) - (a.level || 0) || (b.exp || 0) - (a.exp || 0)
    );
    const rankIndex = sortedLevel.findIndex(u => u.jid === who);
    const rank = rankIndex >= 0 ? rankIndex + 1 : sortedLevel.length + 1;

    const nivel = Math.max(0, Math.floor(Number(user.level) || 0));
    const exp = Number(user.exp) || 0;
    const { min, xp } = xpRange(nivel, global.multiplier);
    const progresoActual = Math.max(0, exp - min);
    const porcentaje = Math.min(100, Math.max(0, Math.floor((progresoActual / xp) * 100)));
    const name = user.name || who.split('@')[0];
    const usedCmds = Number(user.usedcommands) || 0;

    const txt = `*「✿」Usuario* ◢ ${name} ◤

❖ Nivel › *${nivel}*
☆ Experiencia › *${exp.toLocaleString()}*
➨ Progreso › *${progresoActual} => ${xp}* _(${porcentaje}%)_
✐ Puesto › *#${rank}*
❒ Comandos ejecutados › *${usedCmds.toLocaleString()}*`;

    await sock.sendMessage(chatId, { text: txt, mentions: [who] }, { quoted: msg });
  }
};
