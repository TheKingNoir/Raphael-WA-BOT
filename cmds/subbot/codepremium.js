import path from 'path';
import { pathToFileURL } from 'url';

const { validateTokenForPairing, isGlobalOwner } = await import(
  pathToFileURL(path.join(process.cwd(), 'core', 'tokens.js')).href
);
const {
  setPendingPairing,
  startPairingFlow,
  getActiveSubbots,
  stopSubbot,
  autoReconnectSubbots
} = await import(
  pathToFileURL(path.join(process.cwd(), 'core', 'subbots.js')).href
);

export default {
  command: ['codepremium', 'serbot', 'bots', 'subbots', 'stopbot', 'restartbots'],
  category: 'subbot',
  description: 'Vincula y administra sub-bots premium por token.',
  run: async ({ msg, sock, usedPrefix, command, args }) => {
    const rawText = msg.text || msg.body || '';
    const parsedArgs = Array.isArray(args)
      ? args
      : rawText.trim().split(/\s+/).slice(1);

    const cmd = command.toLowerCase();

    if (cmd === 'codepremium' || cmd === 'serbot') {
      if (sock.isSubBot) {
        return msg.reply('《✧》 Este comando solo puede usarse en el bot principal.');
      }

      const tokenCode = parsedArgs[0];
      const phoneArg = parsedArgs[1];

      if (!tokenCode) {
        return msg.reply(
          `《✧》 Debes ingresar un token válido.\n` +
          `• *Uso:* \`${usedPrefix}codepremium RPH-XXXX-XXXX\``
        );
      }

      const check = validateTokenForPairing(tokenCode);
      if (!check.valid) {
        return msg.reply(`《✧》 ${check.reason}`);
      }

      // Si pasó token + número de una vez, generamos el código directo
      if (phoneArg) {
        return startPairingFlow({ sock, msg, tokenCode: check.token.code, phone: phoneArg });
      }

      // Flujo en 2 pasos: guardar token y pedir el número
      setPendingPairing(msg.chat, msg.sender, check.token.code);
      return msg.reply(
        `《✧》 *Token válido:* \`${check.token.code}\`\n\n` +
        `Ahora escribe el *número de WhatsApp* que deseas convertir en sub-bot (con código de país, sin espacios ni símbolos).\n` +
        `• *Ejemplo:* \`584121234567\`\n\n` +
        `_Escribe \`cancelar\` si deseas cancelar._`
      );
    }

    if (cmd === 'bots' || cmd === 'subbots') {
      const list = getActiveSubbots();
      if (list.length === 0) {
        return msg.reply('《✧》 No hay sub-bots conectados en este momento.');
      }

      const lines = list.map((b, i) =>
        `${i + 1}. *${b.config.botName || b.name}* (+${b.phone}) | ⏳ ${b.remaining}`
      );
      return msg.reply(`《✧》 *Sub-Bots Activos (${list.length})*\n\n${lines.join('\n')}`);
    }

    if (cmd === 'stopbot') {
      if (!isGlobalOwner(msg.sender)) {
        return msg.reply('《✧》 Solo el Owner Global puede detener sub-bots.');
      }
      const phone = parsedArgs[0];
      if (!phone) return msg.reply(`《✧》 Uso: \`${usedPrefix}stopbot 584121234567\``);

      await stopSubbot(phone, { deleteSession: false });
      return msg.reply(`《✧》 Sub-Bot *+${phone.replace(/\D/g, '')}* detenido.`);
    }

    if (cmd === 'restartbots') {
      if (!isGlobalOwner(msg.sender)) {
        return msg.reply('《✧》 Solo el Owner Global puede reconectar sub-bots.');
      }
      await msg.reply('《✧》 Reconectando sub-bots activos...');
      const count = await autoReconnectSubbots();
      return msg.reply(`《✧》 Listo. Sub-Bots reconectados: *${count}*.`);
    }
  }
};
