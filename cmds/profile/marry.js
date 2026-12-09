import db from '#db';
const proposals = new Map();

function genderWord(genre = '', fem, masc, neutral) {
  const g = String(genre || '').toLowerCase();
  if (g.includes('mujer')) return fem;
  if (g.includes('hombre')) return masc;
  return neutral;
}

export default {
  command: ['marry', 'casarse'],
  category: 'profile',
  description: 'Casarte con alguien.',
  run: async ({ msg, sock, usedPrefix, command }) => {
    const chatId = msg.chat;
    const idBot = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
    const proposer = msg.sender;
    const proposee = msg.mentionedJid?.[0] || msg.quoted?.sender || null;
    if (!proposee) {
      return sock.reply(msg.chat, `《✧》 Debes mencionar o citar a alguien para aceptar o proponer matrimonio.\n> Ejemplo » *${usedPrefix + command}* @${idBot.split('@')[0]}`, msg, { mentions: [idBot].filter(Boolean) });
    }
    const proposerUser = db.getUser(proposer);
    const proposeeUser = db.getUser(proposee);
    if (proposer === proposee) {
      return msg.reply(`《✧》 No puedes proponerte matrimonio a ti ${genderWord(proposerUser?.genre, 'misma', 'mismo', 'mismx')}.`);
    }
    if (!proposerUser || !proposeeUser) {
      return msg.reply('《✧》 Uno de los usuarios no está registrado en el bot.');
    }
    if (proposerUser.marry) {
      const partner = db.getUser(proposerUser.marry);
      return msg.reply(`《✧》 Ya estás ${genderWord(proposerUser.genre, 'casada', 'casado', 'casadx')} con *${partner?.name || 'alguien'}*.`);
    }
    if (proposeeUser.marry) {
      const partner = db.getUser(proposeeUser.marry);
      return msg.reply(`《✧》 *${proposeeUser.name || proposee.split('@')[0]}* ya está ${genderWord(proposeeUser.genre, 'casada', 'casado', 'casadx')} con *${partner?.name || 'alguien'}*.`);
    }

    const existing = proposals.get(proposee);
    if (existing && existing.proposee === proposer) {
      clearTimeout(existing.timeout);
      proposals.delete(proposee);
      db.setUser(proposer, 'marry', proposee);
      db.setUser(proposee, 'marry', proposer);
      return msg.reply(
        `✩.･:｡≻───── ⋆♡⋆ ─────.•:｡✩\n¡Se han Casado! ฅ^•ﻌ•^ฅ*:･ﾟ✧\n\n` +
        `*•.¸♡ ${genderWord(proposerUser.genre, 'Esposa', 'Esposo', 'Esposx')} ${proposerUser.name || proposer.split('@')[0]} ♡¸.•*\n` +
        `*•.¸♡ ${genderWord(proposeeUser.genre, 'Esposa', 'Esposo', 'Esposx')} ${proposeeUser.name || proposee.split('@')[0]} ♡¸.•*\n\n` +
        `\`Disfruten de su luna de miel\`\n\n✩.･:｡≻───── ⋆♡⋆ ─────.•:｡✩`
      );
    }

    const prev = proposals.get(proposer);
    if (prev) clearTimeout(prev.timeout);
    const timeout = setTimeout(() => proposals.delete(proposer), 120000);
    if (typeof timeout?.unref === 'function') timeout.unref();
    proposals.set(proposer, { proposee, timeout });

    return sock.sendMessage(chatId, {
      text: `♡ ${proposeeUser.name || proposee.split('@')[0]}, el usuario @${proposer.split('@')[0]} te ha enviado una propuesta de matrimonio, ¿aceptas? •(=^●ω●^=)•\n\n⚘ *Responde con:*\n> ● *_${usedPrefix + command} @${proposer.split('@')[0]}_* para confirmar.\n> ● La propuesta expirará en 2 minutos.`,
      mentions: [proposer, proposee]
    }, { quoted: msg });
  }
};
