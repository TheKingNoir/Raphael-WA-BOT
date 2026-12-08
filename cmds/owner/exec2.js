import cp, { exec as _exec } from 'child_process';
import { promisify } from 'util';

const exec = promisify(_exec).bind(cp);

export default {
  command: ['r'],
  category: 'owner',
  description: 'Ejecutar comandos del sistema.',
  isOwner: true,
  run: async ({ msg, sock, text }) => {
    if (!text.trim()) {
      return sock.reply(msg.chat, '《✧》 Debes escribir un comando a ejecutar.', msg);
    }
    let o;
    try {
      await msg.react('🕒');
      o = await exec(text.trim(), { maxBuffer: 10 * 1024 * 1024, timeout: 60000 });
      await msg.react('✔️');
    } catch (e) {
      o = e;
      await msg.react('✖️');
    } finally {
      const { stdout, stderr } = o || {};
      if (stdout?.trim()) await sock.reply(msg.chat, stdout, msg).catch(() => {});
      if (stderr?.trim()) await sock.reply(msg.chat, stderr, msg).catch(() => {});
      if (!stdout?.trim() && !stderr?.trim()) {
        await sock.reply(msg.chat, o?.message || '✔ Comando ejecutado sin salida.', msg).catch(() => {});
      }
    }
  }
};
