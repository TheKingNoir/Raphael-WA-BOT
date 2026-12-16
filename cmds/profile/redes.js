import db from '#db';

function escapeRegExp(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default {
  command: ['adredes', 'delredes'],
  category: 'profile',
  description: 'Agregar o eliminar enlaces de tus redes en el perfil.',
  run: async ({ msg, args, usedPrefix, command }) => {
    try {
      const userId = msg.sender;
      const user = db.getUser(userId);
      if (!user) {
        return msg.reply('✎ No estás registrado en el bot.');
      }

      const rawText =
        msg.text ||
        msg.body ||
        msg.message?.conversation ||
        msg.message?.extendedTextMessage?.text ||
        '';

      const cmdPattern = new RegExp(
        `^\\s*${escapeRegExp(usedPrefix || '')}${escapeRegExp(command || '')}(?:\\s|$)`,
        'i'
      );

      const input = (
        cmdPattern.test(rawText)
          ? rawText.replace(cmdPattern, '')
          : (args || []).join(' ')
      ).trim();

      const cmd = command.toLowerCase();

      // Lee las redes actuales (mismo formato JSON que bff)
      let redes = [];
      try {
        const raw = Array.isArray(user.redes) ? user.redes : JSON.parse(user.redes || '[]');
        if (Array.isArray(raw)) redes = raw.map(r => String(r).trim()).filter(Boolean);
      } catch {
        if (typeof user.redes === 'string' && user.redes.trim()) {
          redes = user.redes.split('\n').map(r => r.trim()).filter(Boolean);
        }
      }

      if (cmd === 'adredes') {
        if (!input) {
          return msg.reply(
            `《✧》 Debes especificar el enlace que quieres agregar.\n\n> ✐ Ejemplo » *${usedPrefix}adredes instagram.com/tuusuario*`
          );
        }
        if (redes.length >= 5) {
          return msg.reply('《✧》 Ya tienes el máximo de *5 redes* en tu perfil. Borra una primero con *!delredes*.');
        }
        if (redes.some(r => r.toLowerCase() === input.toLowerCase())) {
          return msg.reply('《✧》 Esa red ya está agregada en tu perfil.');
        }

        redes.push(input);
        db.setUser(userId, 'redes', JSON.stringify(redes));
        return msg.reply(`✎ Se ha agregado tu red al perfil, puedes revisarla con *${usedPrefix}profile*.\n> ⊹ ${input}`);
      }

      if (cmd === 'delredes') {
        if (!input) {
          if (!redes.length) return msg.reply('《✧》 No tienes ninguna red guardada en tu perfil.');
          const lista = redes.map((r, i) => `${i + 1}. ${r}`).join('\n');
          return msg.reply(
            `《✧》 Indica el enlace o el número de la red que quieres borrar:\n\n${lista}\n\n> ✐ Ejemplo » *${usedPrefix}delredes 1* o *${usedPrefix}delredes ${redes[0]}*`
          );
        }

        const idxNum = Number(input);
        let index = -1;
        if (Number.isInteger(idxNum) && idxNum >= 1 && idxNum <= redes.length) {
          index = idxNum - 1;
        } else {
          index = redes.findIndex(r => r.toLowerCase() === input.toLowerCase());
        }

        if (index === -1) {
          return msg.reply(`《✧》 No encontré esa red en tu perfil. Usa *${usedPrefix}delredes* sin texto para ver tu lista.`);
        }

        const [removed] = redes.splice(index, 1);
        db.setUser(userId, 'redes', JSON.stringify(redes));
        return msg.reply(`✎ Red eliminada de tu perfil:\n> ⊹ ${removed}`);
      }
    } catch (e) {
      return msg.reply(`> Ocurrió un error al gestionar tus redes: *${e.message}*`);
    }
  },
};
