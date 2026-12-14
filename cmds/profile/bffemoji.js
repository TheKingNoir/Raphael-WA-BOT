import db from '#db';

const parseBff = (v) => {
  let a = Array.isArray(v) ? v : [];
  if (!Array.isArray(v)) try { a = JSON.parse(v || '[]'); } catch { a = []; }
  return (Array.isArray(a) ? a : []).map(x => typeof x === 'string' ? { jid: x, emoji: '☁' } : x).filter(x => x?.jid);
};
const pickEmoji = (txt = '') => {
  const clean = String(txt).replace(/@\S+/g, '').trim();
  if (!clean) return '';
  const seg = [...new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(clean)][0]?.segment || '';
  return (/\p{Extended_Pictographic}/u.test(seg) || /^[^a-zA-Z0-9\s]+$/.test(seg)) ? seg : '';
};

export default {
  command: ['bffemoji', 'setbffemoji'],
  category: 'profile',
  description: 'Cambiar el emoji de uno de tus Mejores Amigos.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const list = parseBff(db.getUser(msg.sender)?.bff);
    if (!list.length) return msg.reply('☁ No tienes ningún usuario en tu lista de Mejores Amigos.');

    const mentioned = msg.mentionedJid?.[0] || msg.quoted?.sender || null;
    let idx = -1, emojiTxt = '';
    if (mentioned) {
      idx = list.findIndex(b => b.jid === mentioned);
      emojiTxt = args.join(' ');
    } else {
      const n = parseInt(args[0], 10);
      if (!isNaN(n) && n >= 1 && n <= 3) {
        idx = n - 1;
        emojiTxt = args.slice(1).join(' ');
      }
    }

    const emoji = pickEmoji(emojiTxt);
    if (idx < 0 || !list[idx] || !emoji) {
      const preview = list.map((b, i) => `${i + 1}. ${b.emoji} @${b.jid.split('@')[0]}`).join('\n');
      return sock.sendMessage(msg.chat, {
        text: `✨ Indica el espacio (*1*, *2* o *3*) o menciona al usuario seguido del emoji.\n> Ejemplo » *${usedPrefix + command} 1 🔥*\n\n${preview}`,
        mentions: list.map(b => b.jid)
      }, { quoted: msg });
    }

    list[idx].emoji = emoji;
    db.setUser(msg.sender, 'bff', JSON.stringify(list));

    return sock.sendMessage(msg.chat, {
      text: `${emoji} Emoji actualizado para @${list[idx].jid.split('@')[0]} en tu perfil.`,
      mentions: [list[idx].jid]
    }, { quoted: msg });
  }
};
