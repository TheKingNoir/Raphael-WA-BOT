import db from '#db';

const growth = Math.pow(Math.PI / Math.E, 1.618) * Math.E * 1.5;

function xpRange(level, multiplier = global.multiplier || 2) {
  const safeLevel = Math.max(0, Math.floor(Number(level) || 0));
  const min = safeLevel === 0 ? 0 : Math.round(Math.pow(safeLevel, growth) * multiplier) + 1;
  const max = Math.round(Math.pow(safeLevel + 1, growth) * multiplier);
  return { min, max, xp: Math.max(1, max - min) };
}

export default {
  command: ['lboard', 'lb', 'leaderboard'],
  category: 'profile',
  description: 'Top de usuarios con más experiencia.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    try {
      const allUsers = db.getUser() || [];
      const users = allUsers
        .filter(user => (Number(user.exp) || 0) >= 1)
        .map(user => {
          const name = user.name || user.id?.split('@')[0] || 'Usuario';
          const exp = Number(user.exp) || 0;
          const level = Math.max(0, Math.floor(Number(user.level) || 0));
          const { min, xp } = xpRange(level, global.multiplier);
          const progreso = Math.max(0, exp - min);
          const porcentaje = Math.min(100, Math.max(0, Math.floor((progreso / xp) * 100)));
          return { jid: user.id, name, exp, level, progreso, xp, porcentaje };
        });

      if (users.length === 0) {
        return msg.reply('ꕥ No hay usuarios registrados con experiencia.');
      }

      const sorted = users.sort((a, b) => b.exp - a.exp || b.level - a.level);
      const page = args[0] ? parseInt(args[0], 10) : 1;
      const pageSize = 10;
      const totalPages = Math.ceil(sorted.length / pageSize);

      if (isNaN(page) || page < 1 || page > totalPages) {
        return msg.reply(`《✧》 La página *${args[0] || page}* no existe. Hay *${totalPages}* páginas.`);
      }

      const start = (page - 1) * pageSize;
      const end = start + pageSize;
      let out = `*✩ Top de usuarios con más experiencia ✩*\n\n`;
      out += sorted
        .slice(start, end)
        .map(({ name, exp, level, progreso, xp, porcentaje }, i) => {
          return `✩ ${start + i + 1} › *${name}*\n     XP → *${exp.toLocaleString()}*  LVL → *${level}*\n     ➨ Progreso → *${progreso} => ${xp}* _(${porcentaje}%)_`;
        })
        .join('\n\n');
      out += `\n\n> ⌦ Página *${page}* de *${totalPages}*`;
      if (page < totalPages) {
        out += `\n> Para ver la siguiente página › *${usedPrefix + command} ${page + 1}*`;
      }

      await sock.sendMessage(msg.chat, { text: out }, { quoted: msg });
    } catch (e) {
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};
