import db from '#db';

function normalizeText(str = '') {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export default {
  command: ['setgenre'],
  category: 'profile',
  description: 'Establecer tu género.',
  run: async ({ msg, args, usedPrefix, command }) => {
    const input = args.join(' ').trim();
    if (!input) {
      return msg.reply(`《✧》 Debes ingresar un género válido.\n✎ Ejemplos:\n> *${usedPrefix + command} hombre*\n> *${usedPrefix + command} mujer*`);
    }

    const genresList = [
      '👑 Dios Griego', '👱🏼‍♂️ Hombre', '👱🏻‍♀️ Mujer', '🍄 Femboy', '🌈 Transgénero',
      '🌈 Gay', '🌈 Lesbiana', '🍁 No Binario', '🥖 Pansexual', '✨ Bisexual',
      '🏮 Slime', '🚫 Asexual', '😺 Therian', '🤖 Optimus Prime', '🍛 Tengo Hambre',
      '🍃 Solo Existo', '🤙🏻 Salmon', '♠️ Tomboy', '♣️ Gotica Culona', '🐀 Rata'
    ];

    let genre = null;
    if (/^\d+$/.test(input)) {
      const index = parseInt(input, 10) - 1;
      if (index >= 0 && index < genresList.length) genre = genresList[index];
    } else {
      const cleanInput = normalizeText(input);
      if (cleanInput) {
        genre = genresList.find(g => normalizeText(g) === cleanInput)
          || genresList.find(g => normalizeText(g).includes(cleanInput));
      }
    }

    if (!genre) {
      const opciones = genresList.map((g, i) => `${i + 1}. ${g}`).join('\n');
      return msg.reply(`《✧》 Elige un género válido.\n\nOpciones:\n${opciones}`);
    }

    db.setUser(msg.sender, 'genre', genre);
    return msg.reply(`✎ Se ha establecido tu género como: *${genre}*`);
  },
};
