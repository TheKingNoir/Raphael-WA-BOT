import db from '#db';

const parseBff = (v) => {
  let a = Array.isArray(v) ? v : [];
  if (!Array.isArray(v)) try { a = JSON.parse(v || '[]'); } catch { a = []; }
  return (Array.isArray(a) ? a : []).map(x => typeof x === 'string' ? { jid: x, emoji: '☁' } : x).filter(x => x?.jid);
};

export default {
  command: ['delbff', 'bffdel'],
  category: 'profile',
  description: 'Eliminar a un usuario de tu lista de Mejores Amigos (1, 2 o 3).',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const list = parseBff(db.getUser(msg.sender)?.bff);
    if (!list.length) return msg.reply('☁ No tienes ningún usuario en tu lista de Mejores Amigos.');

    const idx = parseInt(args[0], 10);
    if (isNaN(idx) || idx < 1 || idx > 3) {
      const preview = list.map((b, i) => `${i + 1}. ${b.emoji} @${b.jid.split('@')[0]}`).join('\n');
      return sock.sendMessage(msg.chat, {
        text: `☁ Indica el número *1*, *2* o *3* para eliminar.\n> Ejemplo » *${usedPrefix + command} 1*\n\n${preview}`,
        mentions: list.map(b => b.jid)
      }, { quoted: msg });
    }
    if (!list[idx - 1]) return msg.reply(`☁ No tienes ningún mejor amigo en el espacio *#${idx}*.`);

    const [removed] = list.splice(idx - 1, 1);
    db.setUser(msg.sender, 'bff', JSON.stringify(list));

    const other = db.getUser(removed.jid);
    if (other) {
      const otherList = parseBff(other.bff).filter(b => b.jid !== msg.sender);
      db.setUser(removed.jid, 'bff', JSON.stringify(otherList));
    }

    return sock.sendMessage(msg.chat, {
      text: `${removed.emoji} Se eliminó a @${removed.jid.split('@')[0]} de *Mejores Amigos* en ambos perfiles (${list.length}/3).`,
      mentions: [removed.jid]
    }, { quoted: msg });
  }
};
