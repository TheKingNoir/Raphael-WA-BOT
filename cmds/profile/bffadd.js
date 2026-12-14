import db from '#db';

const proposals = new Map();
const parseBff = (v) => {
  let a = Array.isArray(v) ? v : [];
  if (!Array.isArray(v)) try { a = JSON.parse(v || '[]'); } catch { a = []; }
  return (Array.isArray(a) ? a : []).map(x => typeof x === 'string' ? { jid: x, emoji: '☁' } : x).filter(x => x?.jid);
};
const pickEmoji = (args = []) => {
  const txt = args.join(' ').replace(/@\S+/g, '').trim();
  if (!txt) return '';
  const seg = [...new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(txt)][0]?.segment || '';
  return (/\p{Extended_Pictographic}/u.test(seg) || /^[^a-zA-Z0-9\s]+$/.test(seg)) ? seg : '';
};

export default {
  command: ['bffadd', 'addbff'],
  category: 'profile',
  description: 'Enviar o aceptar solicitud de Mejor Amigo con emoji opcional (máx. 3).',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const proposer = msg.sender;
    const target = msg.mentionedJid?.[0] || msg.quoted?.sender || null;
    if (!target) return msg.reply(`☁ Menciona o responde a alguien para enviar o aceptar solicitud.\n> Ejemplo » *${usedPrefix + command} @usuario 🔥*`);
    if (proposer === target) return msg.reply('☁ No puedes enviarte una solicitud de mejor amigo a ti mismo.');

    const proposerUser = db.getUser(proposer), targetUser = db.getUser(target);
    if (!proposerUser || !targetUser) return msg.reply('☁ Uno de los usuarios no está registrado en el bot.');

    const pList = parseBff(proposerUser.bff), tList = parseBff(targetUser.bff);
    const hasT = pList.some(x => x.jid === target), hasP = tList.some(x => x.jid === proposer);
    if (hasT && hasP) return sock.sendMessage(msg.chat, { text: `☁ Tú y @${target.split('@')[0]} ya son *Mejores Amigos*.`, mentions: [target] }, { quoted: msg });
    if (!hasT && pList.length >= 3) return msg.reply(`☁ Ya tienes el máximo de *3* Mejores Amigos.\n> Usa *${usedPrefix}delbff 1*, *2* o *3* para liberar espacio.`);
    if (!hasP && tList.length >= 3) return sock.sendMessage(msg.chat, { text: `☁ @${target.split('@')[0]} ya tiene el máximo de *3* Mejores Amigos.`, mentions: [target] }, { quoted: msg });

    const chosen = pickEmoji(args);
    const existing = proposals.get(target);
    if (existing && existing.target === proposer) {
      clearTimeout(existing.timeout);
      proposals.delete(target);
      const myEmoji = chosen || existing.emoji || '☁';
      const theirEmoji = existing.emoji || '☁';
      if (!hasT) pList.push({ jid: target, emoji: myEmoji });
      if (!hasP) tList.push({ jid: proposer, emoji: theirEmoji });
      db.setUser(proposer, 'bff', JSON.stringify(pList.slice(0, 3)));
      db.setUser(target, 'bff', JSON.stringify(tList.slice(0, 3)));
      return sock.sendMessage(msg.chat, {
        text: `✩.･:｡≻───── ⋆${myEmoji}⋆ ─────.•:｡✩\n¡Ahora son Mejores Amigos! ฅ^•ﻌ•^ฅ\n\n${theirEmoji} @${proposer.split('@')[0]} (${pList.length}/3)\n${myEmoji} @${target.split('@')[0]} (${tList.length}/3)\n\n> Cambia su emoji cuando quieras con *${usedPrefix}bffemoji 1 🔥*\n✩.･:｡≻───── ⋆${theirEmoji}⋆ ─────.•:｡✩`,
        mentions: [proposer, target]
      }, { quoted: msg });
    }

    const prev = proposals.get(proposer);
    if (prev) clearTimeout(prev.timeout);
    const emoji = chosen || '☁';
    const timeout = setTimeout(() => proposals.delete(proposer), 120000);
    if (typeof timeout?.unref === 'function') timeout.unref();
    proposals.set(proposer, { target, emoji, timeout });

    return sock.sendMessage(msg.chat, {
      text: `${emoji} ${targetUser.name || target.split('@')[0]}, @${proposer.split('@')[0]} quiere añadirte a sus *Mejores Amigos*, ¿aceptas?\n\n⚘ *Responde con:*\n> ● *_${usedPrefix + command} @${proposer.split('@')[0]}_* (o agrega tu emoji al final)\n> ● La solicitud expirará en 2 minutos.`,
      mentions: [proposer, target]
    }, { quoted: msg });
  }
};
