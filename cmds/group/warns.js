import db from '#db';

function parseJsonArray(val) {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export default {
  command: ['warns'],
  category: 'group',
  description: 'Ver todas las advertencias de un miembro del grupo.',
  isAdmin: true,
  run: async ({ msg, sock }) => {
    const userId = msg.mentionedJid?.[0] || msg.quoted?.sender || null;
    if (!userId) {
      return msg.reply('《✧》 Menciona o responde a un usuario válido para ver sus advertencias.');
    }
    const user = db.getChatUser(msg.chat, userId);
    const warnings = parseJsonArray(user?.warnings);
    const total = warnings.length;
    if (total === 0) {
      return sock.reply(msg.chat, `《✧》 @${userId.split('@')[0]} no tiene advertencias registradas.`, msg, { mentions: [userId] });
    }
    const userGlobal = db.getUser(userId);
    const name = userGlobal?.name || 'Usuario';
    const warningList = warnings
      .map((w, i) => {
        const index = total - i;
        const author = w.by ? `\n> » Por: @${w.by.split('@')[0]}` : '';
        return `\`#${index}\` » ${w.reason}\n> » Fecha: ${w.timestamp}${author}`;
      })
      .join('\n');
    const mentions = [userId, ...warnings.map(w => w.by).filter(Boolean)];
    await sock.reply(
      msg.chat,
      `✐ Advertencias de @${userId.split('@')[0]} (${name}):\n> ✧ Total de advertencias: \`${total}\`\n\n${warningList}`,
      msg,
      { mentions }
    );
  },
};
