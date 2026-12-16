import db from '#db';

export default {
  command: ['adredes', 'delredes'],
  category: 'profile',
  description: 'Agregar o eliminar enlaces de tus redes en el perfil.',
  run: async ({ msg, args, text, usedPrefix, command }) => {
    const userId = msg.sender;
    const user = db.getUser(userId);
    if (!user) {
      return msg.reply('✎ No estás registrado en el bot.');
    }

    const input = (text || (Array.isArray(args) ? args.join(' ') : '') || '').trim();
    const cmd = command.toLowerCase();

    // Lee redes actuales (soporta array o JSON string como bff)
    let redes = [];
    try {
      const raw = Array.isArray(user.redes) ? user.redes : JSON.parse(user.redes || '[]');
      if (Array.isArray(raw)) redes = raw.map(r => String(r).trim()).filter(Boolean);
    } catch {
      if (typeof user.redes === 'string' && user.redes.trim()) {
        redes = user.redes.split('\n').map(r => r.trim()).filter(Boolean);
      }
    }

    const saveRedes = (list) => {
      const payload = JSON.stringify(list);
      if (typeof db.updateUser === 'function') {
        db.updateUser(userId, { redes: payload });
      } else if (typeof db.setUser === 'function') {
        db.setUser(userId, { ...user, redes: payload });
      } else {
        user.redes = payload;
        if (typeof db.save === 'function') db.save();
      }
    };

    if (cmd === 'adredes') {
      if (!input) {
        return msg.reply(`✎ Escribe el enlace que quieres agregar.\n> Ejemplo: *${usedPrefix}adredes instagram.com/tuusuario*`);
      }
      if (redes.length >= 5) {
        return msg.reply('✎ Ya tienes el máximo de *5 redes* en tu perfil. Borra una primero con *!delredes*.');
      }
      if (redes.some(r => r.toLowerCase() === input.toLowerCase())) {
        return msg.reply('✎ Esa red ya está agregada en tu perfil.');
      }

      redes.push(input);
      saveRedes(redes);
      return msg.reply(`✦ Red agregada correctamente a tu perfil:\n> ⊹ ${input}`);
    }

    if (cmd === 'delredes') {
      if (!input) {
        if (!redes.length) return msg.reply('✎ No tienes ninguna red guardada en tu perfil.');
        const lista = redes.map((r, i) => `${i + 1}. ${r}`).join('\n');
        return msg.reply(`✎ Escribe el enlace (o el número) que quieres borrar:\n\n${lista}\n\n> Ejemplo: *${usedPrefix}delredes 1* o *${usedPrefix}delredes ${redes[0]}*`);
      }

      const idxNum = Number(input);
      let index = -1;
      if (Number.isInteger(idxNum) && idxNum >= 1 && idxNum <= redes.length) {
        index = idxNum - 1;
      } else {
        index = redes.findIndex(r => r.toLowerCase() === input.toLowerCase());
      }

      if (index === -1) {
        return msg.reply('✎ No encontré esa red en tu perfil. Usa *!delredes* sin texto para ver tu lista.');
      }

      const [removed] = redes.splice(index, 1);
      saveRedes(redes);
      return msg.reply(`✦ Red eliminada de tu perfil:\n> ⊹ ${removed}`);
    }
  }
};
