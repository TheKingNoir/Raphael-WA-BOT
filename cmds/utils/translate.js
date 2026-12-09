import { translate } from '@vitalets/google-translate-api';

const isLangCode = (s = '') => /^[a-z]{2,3}(-[a-z]{2,4})?$/i.test(s);

export default {
  command: ['translate', 'trad', 'traducir'],
  category: 'utils',
  description: 'Traducir texto al idioma especificado.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const defaultLang = 'es';
    if (!args[0] && !msg.quoted) {
      return msg.reply(`《✧》 Ingresa el idioma seguido del texto que quieras traducir.\n> Ejemplo: *${usedPrefix + command} en Hola mundo*`);
    }

    let lang = defaultLang;
    let text = '';

    if (msg.quoted) {
      const quotedText = msg.quoted.text || msg.quoted.caption || msg.quoted.body || '';
      if (args[0] && isLangCode(args[0])) {
        lang = args[0];
        text = args.slice(1).join(' ').trim() || quotedText;
      } else {
        text = args.join(' ').trim() || quotedText;
      }
    } else {
      if (args[0] && isLangCode(args[0]) && args.length > 1) {
        lang = args[0];
        text = args.slice(1).join(' ').trim();
      } else {
        text = args.join(' ').trim();
      }
    }

    if (!text.trim()) {
      return msg.reply('《✧》 No hay texto para traducir.');
    }

    try {
      await msg.react('🕒');
      const result = await translate(text, { to: lang, autoCorrect: true });
      await sock.sendMessage(msg.chat, { text: result.text }, { quoted: msg });
      await msg.react('✔️');
    } catch (e) {
      await msg.react('✖️');
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  },
};
