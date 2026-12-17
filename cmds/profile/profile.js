import db from '#db';

const growth = Math.pow(Math.PI / Math.E, 1.618) * Math.E * 1.5;

function xpRange(level, multiplier = global.multiplier || 2) {
  const safeLevel = Math.max(0, Math.floor(Number(level) || 0));
  const min = safeLevel === 0 ? 0 : Math.round(Math.pow(safeLevel, growth) * multiplier) + 1;
  const max = Math.round(Math.pow(safeLevel + 1, growth) * multiplier);
  return { min, max, xp: Math.max(1, max - min) };
}

export default {
  command: ['profile', 'perfil'],
  category: 'profile',
  description: 'Ver tu perfil o el de un usuario.',
  run: async ({ msg, sock, usedPrefix, command }) => {
    const userId = msg.mentionedJid?.[0] || msg.quoted?.sender || msg.sender;
    const user = db.getChatUser(msg.chat, userId);
    if (!user) {
      return msg.reply('✎ El usuario *mencionado* no está *registrado* en el bot.');
    }

    const idBot = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
    const settings = (idBot ? db.getSettings(idBot) : null) || {};
    const currency = settings.currency || 'coins';
    const user2 = db.getUser(userId) || {};

    const userTag = userId.split('@')[0].split(':')[0];
    const birth = user2.birth || 'Sin especificar';
    const genero = user2.genre || 'Oculto';
    const comandos = Number(user2.usedcommands) || 0;

    let pareja = '*Nadie*';
    let marryMention = null;
    if (user2.marry) {
      const rawMarry = String(user2.marry).trim();
      const marryJid = rawMarry.includes('@')
        ? rawMarry
        : `${rawMarry.replace(/\D/g, '')}@s.whatsapp.net`;
      const marryTag = marryJid.split('@')[0].split(':')[0];
      if (marryTag) {
        marryMention = marryJid;
        pareja = `@${marryTag}`;
      }
    }

    const gLower = String(genero).toLowerCase();
    const estadoCivil = gLower.includes('mujer')
      ? 'Casada con'
      : gLower.includes('hombre')
        ? 'Casado con'
        : 'Casadx con';

    // Separa biografía y redes (lee JSON de !adredes y también detecta links viejos en description)
    const rawDescLines = String(user2.description || '')
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean);

    const bioLines = [];
    const redesList = [];
    const addRed = (link) => {
      const clean = String(link || '').trim();
      if (clean && !redesList.some(r => r.toLowerCase() === clean.toLowerCase())) {
        redesList.push(clean);
      }
    };

    try {
      const rawRedes = Array.isArray(user2.redes) ? user2.redes : JSON.parse(user2.redes || '[]');
      if (Array.isArray(rawRedes)) {
        rawRedes.forEach(addRed);
      }
    } catch {
      if (typeof user2.redes === 'string' && user2.redes.trim()) {
        user2.redes.split('\n').forEach(addRed);
      }
    }

    for (const line of rawDescLines) {
      if (/^✰\s*:?/i.test(line) || /(https?:\/\/|www\.|\.[a-z]{2,}(\/|$))/i.test(line)) {
        addRed(line.replace(/^✰\s*:?\s*/i, ''));
      } else {
        bioLines.push(line);
      }
    }

    const bioBlock = bioLines.length
      ? `\n━━━━━━━━━━━━━━━━━━━━━\n\`✎:\`${bioLines.map(l => `_${l}_`).join('\n')}\n━━━━━━━━━━━━━━━━━━━━━`
      : '';

    const redesBlock = redesList.length
      ? `\n\n*╭──「 ✦ 𝐑𝐄𝐃𝐄𝐒 ✦ 」*\n${redesList.map(r => `│ ⊹ ${r}`).join('\n')}\n*╰────────────────*`
      : '';

    // Mejores amigos (crece dinámicamente de 1 a 3 sin dejar espacios vacíos)
    let bffList = [];
    try {
      const raw = Array.isArray(user2.bff) ? user2.bff : JSON.parse(user2.bff || '[]');
      if (Array.isArray(raw)) {
        bffList = raw
          .map(x => (typeof x === 'string' ? { jid: x, emoji: '☁' } : x))
          .filter(x => x?.jid)
          .slice(0, 3);
      }
    } catch {}

    const bffMentions = bffList.map(b => b.jid);
    const bffLines = bffList.length
      ? bffList.map(b => `│ ➪ ${b.emoji || '☁'} @${b.jid.split('@')[0].split(':')[0]}`).join('\n')
      : '│ ➪ _Ninguno_';

    const allMentions = [...new Set([userId, marryMention, ...bffMentions].filter(Boolean))];

    const pasatiempo = user2.pasatiempo || 'No definido';
    const exp = Number(user2.exp) || 0;
    const nivel = Math.max(0, Math.floor(Number(user2.level) || 0));
    const chocolates = Number(user.coins) || 0;
    const banco = Number(user.bank) || 0;
    const totalCoins = chocolates + banco;

    const favId = user.favorite;
    let favLine = '';
    if (favId) {
      const character = db.getCharacter(favId);
      if (character) {
        favLine = `\n│ ๑ Claim favorito › *${character.name || '???'}*`;
      }
    }

    const ownedIDs = Array.isArray(user.characters) ? user.characters : [];
    let haremValue = 0;
    for (const id of ownedIDs) {
      const character = db.getCharacter(id);
      if (character) {
        haremValue += Number(character.value) || 0;
      }
    }
    const haremCount = ownedIDs.length;

    const perfil = await sock
      .profilePictureUrl(userId, 'image')
      .catch(() => 'https://cdn.yuki-wabot.my.id/files/2PVh.jpeg');

    const allUsers = db.getUser() || [];
    const users = Array.isArray(allUsers) ? allUsers.map(u => ({ ...u, jid: u.id })) : [];
    const sortedLevel = users.sort(
      (a, b) => (b.level || 0) - (a.level || 0) || (b.exp || 0) - (a.exp || 0)
    );

    try {
      const rankIndex = sortedLevel.findIndex(u => u.jid === userId);
      const rank = rankIndex >= 0 ? rankIndex + 1 : sortedLevel.length + 1;
      const { min, xp } = xpRange(nivel, global.multiplier);
      const progreso = Math.max(0, exp - min);
      const porcentaje = Math.min(100, Math.max(0, Math.floor((progreso / xp) * 100)));

      const profileText = `┄꯭ׄ┄꯭┄꯭ׄ┄꯭┄꯭ׄ┄┄꯭ׄ┄꯭──︦͟─┄┄꯭ׄ ┄꯭┄꯭ׄ┄꯭ׄ┄꯭ ─︦┄꯭─
─ ✦ 𝐏𝐄𝐑𝐅𝐈𝐋 𝐃𝐄 𝐔𝐒𝐔𝐀𝐑𝐈𝐎 ✦ ─
┄꯭ׄ┄꯭┄꯭ׄ┄꯭┄꯭ׄ┄┄꯭ׄ┄꯭──︦͟─┄┄꯭ׄ ┄꯭┄꯭ׄ┄꯭ׄ┄꯭ ─︦┄꯭─

『👤』 【 *@${userTag}* 】${bioBlock}

*╭──「 ✦ 𝐒𝐎𝐁𝐑𝐄 𝐌𝐈́ ✦ 」*
│ 𖠌︎ Cumpleaños › *${birth}*
│ ⚥ Género › *${genero}*
│ ⸙ Hobby › *${pasatiempo}*
*╰────────────────*${redesBlock}

*╭──「 ✦ 𝐒𝐎𝐂𝐈𝐀𝐋 ✦ 」*
│ ♡ *${estadoCivil}:*
│ ❥︎ ${pareja}
│ ★ *Mejores amigos:*
${bffLines}
*╰────────────────*

*╭──「 ✦ 𝐑𝐀𝐍𝐆𝐎 ✦ 」*
│ ☁ Nivel › *${nivel}*  _(Puesto #${rank})_
│ ☀ Experiencia › *${exp.toLocaleString()}*
│ 🫯 Progreso › *${progreso.toLocaleString()} / ${xp.toLocaleString()}* _(${porcentaje}%)_
*╰────────────────*

*╭──「 ✦ 𝐄𝐂𝐎𝐍𝐎𝐌𝐈́𝐀 ✦ 」*
│ ⛁ Coins › *¥${totalCoins.toLocaleString()} ${currency}*
│ ❒ Comandos › *${comandos.toLocaleString()}*
*╰────────────────*

*╭──「 ✦ 𝐆𝐀𝐂𝐇𝐀 ✦ 」*
│ ꕥ Harem › *${haremCount}*
│ ♤ Valor total › *${haremValue.toLocaleString()}*${favLine}
*╰────────────────*
       ֺᨳ︪︩፝֟͝    ␥ ⃟𝐑𝐚𝐩𝐡𝐚𝐞𝐥 ²⁰²⁶ ©
          '꒷︶꒷꒥꒷‧₊˚꒷︶꒷꒥˚`;

      try {
        await sock.sendMessage(
          msg.chat,
          { image: { url: perfil }, caption: profileText, mentions: allMentions },
          { quoted: msg }
        );
      } catch {
        await sock.sendMessage(
          msg.chat,
          { text: profileText, mentions: allMentions },
          { quoted: msg }
        );
      }
    } catch (e) {
      return msg.reply(
        `> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`
      );
    }
  }
};
