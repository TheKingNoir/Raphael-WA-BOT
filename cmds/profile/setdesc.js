import db from '#db';

// Escapa caracteres especiales para usar el prefijo y el comando de forma segura en RegExp
function escapeRegExp(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default {
  command: ['setdescription', 'setdesc'],
  category: 'profile',
  description: 'Establecer tu descripción de perfil.',
  run: async ({ msg, args, usedPrefix, command }) => {
    try {
      // Toma el texto crudo del mensaje para conservar saltos de línea (\n) y espacios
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
          : args.join(' ')
      ).trim();

      if (!input) {
        return msg.reply(
          `《✧》 Debes especificar una descripción válida para tu perfil.\n\n> ✐ Ejemplo » *${usedPrefix + command} Hola, uso WhatsApp!*`
        );
      }

      if (input.length > 200) {
        return msg.reply('《✧》 La descripción no puede superar los 200 caracteres.');
      }

      db.setUser(msg.sender, 'description', input);
      return msg.reply(
        `✎ Se ha establecido tu descripción, puedes revisarla con ${usedPrefix}profile ฅ^•ﻌ•^ฅ`
      );
    } catch (e) {
      return msg.reply(`> Ocurrió un error al establecer tu descripción: *${e.message}*`);
    }
  },
};
