import moment from 'moment';
import db from '#db';

moment.locale('es');

/**
 * Valida la fecha ingresada por el usuario y la devuelve en formato numérico.
 * - Con año: DD/MM/YYYY (ej. 21/02/2001)
 * - Sin año: DD/MM (ej. 21/02)
 */
function validarFecha(text, currentYear, usedPrefix, command) {
  const cleanText = String(text || '').trim();
  const formatos = ['DD/MM/YYYY', 'D/M/YYYY', 'DD/MM', 'D/M', 'D MMM', 'D MMM YYYY'];

  let fecha = null;
  for (const formato of formatos) {
    const f = moment(cleanText, formato, true);
    if (f.isValid()) {
      fecha = f;
      break;
    }
  }

  if (!fecha) return null;

  const hasYear = /\d{4}/.test(cleanText);
  if (!hasYear) {
    return fecha.format('DD/MM');
  }

  const año = fecha.year();
  const edad = currentYear - año;

  if (año > currentYear) {
    return `✦ El año no puede ser mayor a ${currentYear}. Ejemplo: ${usedPrefix + command} 01/12/${currentYear}`;
  }
  if (edad > 120) {
    return '✦ La fecha establecida es inválida.';
  }

  return fecha.format('DD/MM/YYYY');
}

export default {
  command: ['setbirth'],
  category: 'profile',
  description: 'Establecer tu fecha de cumpleaños.',
  run: async ({ msg, args, usedPrefix, command }) => {
    try {
      const currentYear = new Date().getFullYear();
      const input = args.join(' ').trim();

      if (!input) {
        return msg.reply(
          `《✧》 Debes ingresar una fecha válida para tu cumpleaños.\n✐ Ejemplos:\n> ${usedPrefix + command} *21/02/2001* (día/mes/año)\n> ${usedPrefix + command} *21/02* (día/mes)`
        );
      }

      const birth = validarFecha(input, currentYear, usedPrefix, command);

      if (typeof birth === 'string' && birth.startsWith('✦')) {
        return msg.reply(birth);
      }
      if (!birth) {
        return msg.reply(`《✧》 Fecha inválida. Usa › *${usedPrefix + command} 21/02/2001*`);
      }

      db.setUser(msg.sender, 'birth', birth);
      return msg.reply(`✎ Se ha establecido tu fecha de nacimiento como: *${birth}*`);
    } catch (e) {
      return msg.reply(`> Ocurrió un error al establecer tu cumpleaños: *${e.message}*`);
    }
  },
};
