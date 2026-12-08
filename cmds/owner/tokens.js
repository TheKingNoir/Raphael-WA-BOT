import {
  isGlobalOwner,
  createToken,
  listTokens,
  revokeToken,
  deleteToken,
  renewToken,
  formatRemaining
} from '#core/tokens';
import { sendCopyButton, stopSubbot } from '#core/subbots';

function formatDurationMs(ms) {
  if (!ms) return 'Permanente';
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  const mins = Math.floor((ms % 3600000) / 60000);
  if (days > 0) return hours > 0 ? `${days}d ${hours}h al activar` : `${days}d al activar`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m al activar` : `${hours}h al activar`;
  return `${mins}m al activar`;
}

export default {
  command: ['gentoken', 'tokens', 'revoketoken', 'deltoken', 'renovar'],
  category: 'owner',
  description: 'Administra tokens premium para sub-bots.',
  run: async ({ msg, sock, usedPrefix, command, args }) => {
    if (!isGlobalOwner(msg.sender)) {
      return msg.reply('《✧》 Este comando es exclusivo del Owner Global.');
    }

    const rawText = msg.text || msg.body || '';
    const parsedArgs = Array.isArray(args)
      ? args
      : rawText.trim().split(/\s+/).slice(1);

    const cmd = command.toLowerCase();

    try {
      if (cmd === 'gentoken') {
        const duration = parsedArgs[0] || '30d';
        const token = createToken(duration, msg.sender);
        const durLabel = token.durationMs ? duration : 'Permanente';

        return await sendCopyButton(sock, msg.chat, {
          title: '《✧》 Token generado con éxito',
          body:
            `• *Token:* \`${token.code}\`\n` +
            `• *Duración:* ${durLabel}\n` +
            `• *Estado:* Libre (el tiempo empieza al vincularse)\n\n` +
            `_El cliente puede usarlo con:_ \`${usedPrefix}codepremium ${token.code}\``,
          footer: 'Pulsa el botón para copiar el token',
          buttonText: 'Copiar Token',
          copyCode: token.code,
          quoted: msg
        });
      }

      if (cmd === 'tokens') {
        const all = listTokens();
        if (all.length === 0) {
          return msg.reply('《✧》 No hay tokens registrados todavía.');
        }

        const lines = all.slice(0, 25).map((t, i) => {
          const icon = t.status === 'activo' ? '🟢' : t.status === 'libre' ? '🟡' : '🔴';
          const num = t.boundNumber ? `+${t.boundNumber}` : 'Sin vincular';
          const rem = t.status === 'libre'
            ? formatDurationMs(t.durationMs)
            : formatRemaining(t.expiresAt);
          return `${i + 1}. ${icon} \`${t.code}\` | ${t.status.toUpperCase()} | ${num} | ${rem}`;
        });

        return msg.reply(`《✧》 *Lista de Tokens (${all.length})*\n\n${lines.join('\n')}`);
      }

      if (cmd === 'revoketoken') {
        const code = parsedArgs[0];
        if (!code) return msg.reply(`《✧》 Uso: \`${usedPrefix}revoketoken RAPH-BOT-XXXX\``);

        const revoked = revokeToken(code);
        if (!revoked) return msg.reply(`《✧》 No se encontró el token \`${code}\`.`);

        if (revoked.boundNumber) {
          await stopSubbot(revoked.boundNumber, { deleteSession: false });
        }

        return msg.reply(`《✧》 Token \`${revoked.code}\` revocado correctamente.`);
      }

      if (cmd === 'deltoken') {
        const code = parsedArgs[0];
        if (!code) return msg.reply(`《✧》 Uso: \`${usedPrefix}deltoken RAPH-BOT-XXXX\``);

        const deleted = deleteToken(code);
        if (!deleted) return msg.reply(`《✧》 No se encontró el token \`${code}\`.`);

        if (deleted.boundNumber) {
          await stopSubbot(deleted.boundNumber, { deleteSession: true });
        }

        return msg.reply(`《✧》 Token \`${deleted.code}\` eliminado por completo.`);
      }

      if (cmd === 'renovar') {
        const [code, duration] = parsedArgs;
        if (!code || !duration) {
          return msg.reply(`《✧》 Uso: \`${usedPrefix}renovar RAPH-BOT-XXXX 30d\``);
        }

        const updated = renewToken(code, duration);
        if (!updated) return msg.reply(`《✧》 No se encontró el token \`${code}\`.`);

        const remLabel = updated.status === 'libre'
          ? formatDurationMs(updated.durationMs)
          : formatRemaining(updated.expiresAt);

        return msg.reply(
          `《✧》 Token \`${updated.code}\` renovado.\n` +
          `• *Estado:* ${updated.status}\n` +
          `• *Tiempo restante:* ${remLabel}`
        );
      }
    } catch (e) {
      return msg.reply(`《✧》 Error: ${e.message}`);
    }
  }
};
