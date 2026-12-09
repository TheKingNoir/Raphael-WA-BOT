export default {
  command: ['ss', 'screenshot', 'web'],
  category: 'utils',
  description: 'Captura una página web.',
  run: async ({ msg, sock, text, usedPrefix, command }) => {
    if (!text?.trim()) {
      return sock.reply(msg.chat, `《✧》 Ingresa el link de una página.\n> Ejemplo: *${usedPrefix + command} https://google.com*`, msg);
    }
    try {
      const rawUrl = /^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`;
      const parsed = new URL(rawUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        return sock.reply(msg.chat, '《✧》 Ingresa una URL válida.', msg);
      }
      await msg.react('🕒');
      await sock.sendMessage(
        msg.chat,
        {
          image: { url: `https://image.thum.io/get/width/1200/crop/800/fullpage/${parsed.href}` },
          caption: `「✿」Captura lista.\n\n> URL: ${parsed.href}`
        },
        { quoted: msg }
      );
      await msg.react('✔️');
    } catch (e) {
      await msg.react('✖️');
      await sock.reply(msg.chat, `《✧》 No se pudo capturar la página.\n> [Error: *${e.message}*]`, msg);
    }
  }
};
