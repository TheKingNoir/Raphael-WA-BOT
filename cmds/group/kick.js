import db from '#db';

function parseJsonObj(val) {
  if (!val) return {};
  if (typeof val === 'object') return val;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export default {
  command: ['kick', 'ban', 'bang'],
  category: 'group',
  description: 'Expulsar a un usuario del grupo.',
  isAdmin: true,
  botAdmin: true,
  run: async ({ msg, sock, args, usedPrefix, command, groupMetadata, participants }) => {
    const groupParticipants = Array.isArray(participants) ? participants : [];
    const ownerGroup = groupMetadata?.owner || msg.chat.split('-')[0] + '@s.whatsapp.net';
    const ownerBots = (global.owner || []).map(num => num + '@s.whatsapp.net');
    const botId = sock.decodeJid(sock.user.id);

    if (args[0] === 'num' || args[0] === 'listnum') {
      if (!args[1]) return msg.reply(`《✧》 Ingrese algún prefijo de un país\n> ✎ Ejemplo: *${usedPrefix + command} num +54*`);
      const prefix = args[1].replace(/[+]/g, '');
      const allUsersWithPrefix = groupParticipants
        .map(p => p.id)
        .filter(jid => jid && jid !== botId && jid.split('@')[0].startsWith(prefix));
      if (allUsersWithPrefix.length === 0) return msg.reply(`《✧》 Aquí no hay ningún número con el prefijo +${prefix}`);
      if (args[0] === 'listnum') {
        const numeros = allUsersWithPrefix.map(v => '⭔ @' + v.replace(/@.+/, ''));
        return sock.reply(msg.chat, `《✧》 *Lista de usuarios con prefijo +${prefix}* (${allUsersWithPrefix.length})\n\n${numeros.join('\n')}`, msg, { mentions: allUsersWithPrefix });
      }
      const usersToKick = allUsersWithPrefix.filter(jid => {
        const p = groupParticipants.find(x => x.id === jid);
        if (!p) return false;
        if (p.admin === 'admin' || p.admin === 'superadmin') return false;
        if (jid === ownerGroup || ownerBots.includes(jid)) return false;
        return true;
      });
      if (usersToKick.length === 0) return msg.reply(`《✧》 Hay usuarios con prefijo +${prefix} pero todos son admins o propietarios.`);
      await msg.reply(`《✧》 *Eliminando usuarios con prefijo +${prefix}* (${usersToKick.length} de ${allUsersWithPrefix.length})\n> El proceso tomará unos segundos...`);
      let eliminados = 0;
      const errores = [];
      const noEliminados = allUsersWithPrefix.length - usersToKick.length;
      for (const jid of usersToKick) {
        try {
          await sock.groupParticipantsUpdate(msg.chat, [jid], 'remove');
          eliminados++;
          await new Promise(r => setTimeout(r, 3000));
        } catch (e) {
          errores.push(`@${jid.split('@')[0]}: ${e.message}`);
        }
      }
      let res = `《✧》 Proceso completado.\n> Usuarios eliminados: *${eliminados}*`;
      if (noEliminados > 0) res += `\n> Usuarios omitidos (admins/owners): *${noEliminados}*`;
      if (errores.length > 0) res += `\n> Errores: *${errores.length}*\n${errores.join('\n')}`;
      return msg.reply(res);
    }

    if (args[0] === 'all') {
      const usersToKick = groupParticipants
        .filter(p => p.id && p.id !== botId && p.id !== ownerGroup && !ownerBots.includes(p.id) && p.admin !== 'admin' && p.admin !== 'superadmin')
        .map(p => p.id);
      if (usersToKick.length === 0) return msg.reply('《✧》 No hay usuarios para eliminar (todos son admins o propietarios).');
      await msg.reply(`《✧》 *Eliminando todos los usuarios* (${usersToKick.length})\n> El proceso tomará unos segundos...`);
      let eliminados = 0;
      const errores = [];
      const noEliminados = groupParticipants.length - usersToKick.length;
      for (const jid of usersToKick) {
        try {
          await sock.groupParticipantsUpdate(msg.chat, [jid], 'remove');
          eliminados++;
          await new Promise(r => setTimeout(r, 3000));
        } catch (e) {
          errores.push(`@${jid.split('@')[0]}: ${e.message}`);
        }
      }
      let res = `《✧》 Proceso completado.\n> Usuarios eliminados: *${eliminados}*`;
      if (noEliminados > 0) res += `\n> Usuarios omitidos (admins/owners): *${noEliminados}*`;
      if (errores.length > 0) res += `\n> Errores: *${errores.length}*\n${errores.join('\n')}`;
      return msg.reply(res);
    }

    if (args[0] === 'inactive' || args[0] === 'listinactive') {
      const allChatUsers = db.getChatUser(msg.chat) || [];
      const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const sider = [];
      for (const participant of groupParticipants) {
        const jid = participant.id;
        if (!jid || jid === botId || jid === ownerGroup || ownerBots.includes(jid)) continue;
        if (participant.admin === 'admin' || participant.admin === 'superadmin') continue;
        const userStats = allChatUsers.find(u => u.user_id === jid || u.user_id?.split('@')[0] === jid.split('@')[0]);
        if (userStats) {
          const statsObj = parseJsonObj(userStats.stats);
          const days = Object.entries(statsObj).filter(([date]) => new Date(date) >= cutoff);
          const totalMsgs = days.reduce((acc, [, d]) => acc + (d?.msgs || 0), 0);
          if (totalMsgs === 0) sider.push(jid);
        } else {
          sider.push(jid);
        }
      }
      if (sider.length === 0) return msg.reply('《✧》 Este grupo es activo, no tiene inactivos.');
      if (args[0] === 'listinactive') {
        return sock.reply(msg.chat, `《✧》 *Lista de inactivos* (${sider.length})\n\n${sider.map(v => '⭔ @' + v.replace(/@.+/, '')).join('\n')}`, msg, { mentions: sider });
      }
      await msg.reply(`《✧》 *Eliminando inactivos* (${sider.length})\n> El proceso tomará unos segundos...`);
      let eliminados = 0;
      const errores = [];
      for (const jid of sider) {
        try {
          await sock.groupParticipantsUpdate(msg.chat, [jid], 'remove');
          eliminados++;
          await new Promise(r => setTimeout(r, 3000));
        } catch (e) {
          errores.push(`@${jid.split('@')[0]}: ${e.message}`);
        }
      }
      let res = `《✧》 Proceso completado. Usuarios eliminados: *${eliminados}*`;
      if (errores.length > 0) res += `\n> Errores: *[${errores.join('\n')}]*`;
      return msg.reply(res);
    }

    if (msg.mentionedJid?.length > 1) {
      const targets = msg.mentionedJid
        .map(jid => {
          const base = jid.split('@')[0];
          const p = groupParticipants.find(x => x.id?.split('@')[0] === base || x.lid?.split('@')[0] === base);
          return p ? (p.id || jid) : null;
        })
        .filter(Boolean);
      const usersToKick = targets.filter(jid => {
        const p = groupParticipants.find(x => x.id === jid);
        return jid !== botId && jid !== ownerGroup && !ownerBots.includes(jid) && p?.admin !== 'admin' && p?.admin !== 'superadmin';
      });
      const noEliminados = targets.length - usersToKick.length;
      if (usersToKick.length === 0) return msg.reply('《✧》 No se puede eliminar a ninguno de los mencionados (admins, propietarios o no están en el grupo).');
      await msg.reply(`《✧》 *Eliminando ${usersToKick.length} usuario(s)*${noEliminados > 0 ? ` (${noEliminados} omitido(s))` : ''}\n> El proceso tomará unos segundos...`);
      let eliminados = 0;
      const errores = [];
      for (const jid of usersToKick) {
        try {
          await sock.groupParticipantsUpdate(msg.chat, [jid], 'remove');
          eliminados++;
          await new Promise(r => setTimeout(r, 3000));
        } catch (e) {
          errores.push(`@${jid.split('@')[0]}: ${e.message}`);
        }
      }
      let res = `《✧》 Proceso completado.\n> Usuarios eliminados: *${eliminados}*`;
      if (noEliminados > 0) res += `\n> Usuarios omitidos (admins/owners): *${noEliminados}*`;
      if (errores.length > 0) res += `\n> Errores: *${errores.length}*\n${errores.join('\n')}`;
      return msg.reply(res);
    }

    if (!msg.mentionedJid?.[0] && !msg.quoted?.sender) {
      return msg.reply(`《✧》 Por favor, etiqueta o responde al *mensaje* de la *persona* que quieres eliminar.\n\n✎ *Opciones especiales:*\n> *${usedPrefix + command} @user @user ...* - Eliminar varios usuarios a la vez\n> *${usedPrefix + command} num +57* - Eliminar todos los usuarios con prefijo +57\n> *${usedPrefix + command} listnum +56* - Listar usuarios con prefijo +56\n> *${usedPrefix + command} all* - Eliminar todos los usuarios\n> *${usedPrefix + command} inactive* - Eliminar usuarios inactivos (últimos 30 días)\n> *${usedPrefix + command} listinactive* - Listar usuarios inactivos`);
    }

    const targetRaw = msg.mentionedJid?.[0] || msg.quoted.sender;
    const userBase = targetRaw.split('@')[0];
    const participant = groupParticipants.find(p => p.id?.split('@')[0] === userBase || p.lid?.split('@')[0] === userBase);
    if (!participant) return sock.reply(msg.chat, `《✧》 *@${userBase}* ya no está en el grupo.`, msg, { mentions: [targetRaw] });
    const realJid = participant.id || targetRaw;
    if (realJid === botId) return msg.reply('《✧》 No puedo eliminar al *bot* del grupo.');
    if (realJid === ownerGroup) return msg.reply('《✧》 No puedo eliminar al *propietario* del grupo.');
    if (ownerBots.includes(realJid)) return msg.reply('《✧》 No puedo eliminar al *propietario* del bot.');
    try {
      await sock.groupParticipantsUpdate(msg.chat, [realJid], 'remove');
      await sock.reply(msg.chat, `✎ @${userBase} *eliminado* correctamente.`, msg, { mentions: [targetRaw] });
    } catch (e) {
      return msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  },
};
