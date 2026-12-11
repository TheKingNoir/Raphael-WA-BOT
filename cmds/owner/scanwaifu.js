import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import path from 'path';
import db from '#db';

const CHARS_PATH = path.join(process.cwd(), 'core', 'characters.json');
const SCRIPT_PATH = path.join(process.cwd(), 'scripts', 'importChars.js');

if (!global.__charScanner) {
  global.__charScanner = {
    proc: null,
    startedAt: 0,
    startedBy: '',
    chatId: '',
    modeLabel: '',
    currentAnime: '',
    lastAdded: '',
    addedThisRun: 0,
    stopping: false,
  };
}

function formatDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h && `${h}h`, (m || h) && `${m}m`, `${sec}s`].filter(Boolean).join(' ');
}

async function getCatalogStats() {
  try {
    const raw = await fs.readFile(CHARS_PATH, 'utf-8');
    const data = JSON.parse(raw);
    const seriesEntries = Object.values(data || {});
    let charsCount = 0;
    for (const serie of seriesEntries) {
      if (Array.isArray(serie?.characters)) {
        charsCount += serie.characters.length;
      }
    }
    return { seriesCount: seriesEntries.length, charsCount };
  } catch {
    return { seriesCount: 0, charsCount: 0 };
  }
}

function checkIsOwner(msg, sock, isOwnerFlag) {
  if (isOwnerFlag === true || msg?.key?.fromMe) return true;
  if (isOwnerFlag === false) return false;

  const senderNum = String(msg?.sender || '').split('@')[0].replace(/\D/g, '');
  if (!senderNum) return false;

  if (Array.isArray(global.owner)) {
    const found = global.owner.some((entry) => {
      const raw = Array.isArray(entry) ? entry[0] : entry;
      return String(raw || '').replace(/\D/g, '') === senderNum;
    });
    if (found) return true;
  }

  const botId = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
  const mainBotId = global.sock?.user?.id ? global.sock.user.id.split(':')[0] + '@s.whatsapp.net' : botId;
  const settingsOwner = String(db.getSettings(mainBotId)?.owner || '').split('@')[0].replace(/\D/g, '');
  if (settingsOwner && settingsOwner === senderNum) return true;

  return false;
}

export default {
  command: ['scanwaifu', 'resumen', 'resumenrw'],
  category: 'owner',
  description: 'Controla el escaneo automático de personajes y muestra el resumen de RW.',
  isOwner: true,
  owner: true,
  run: async ({ msg, sock, args, usedPrefix, command, isOwner }) => {
    try {
      const cmdLower = String(command || '').toLowerCase();
      const firstArg = String(args[0] || '').toLowerCase();

      // Si escribe "resumen" seguido de otra palabra que no sea "rw", no interferir
      if (cmdLower === 'resumen' && firstArg && firstArg !== 'rw') return;

      if (!checkIsOwner(msg, sock, isOwner)) {
        return msg.reply('ꕥ Este comando es exclusivo para el *Owner* del bot.');
      }

      const state = global.__charScanner;
      const isRunning = Boolean(state.proc && !state.proc.killed);

      // =====================================================
      // 1. RESUMEN RW (!resumen rw / !resumenrw / !scanwaifu)
      // =====================================================
      if (cmdLower === 'resumen' || cmdLower === 'resumenrw' || !firstArg || ['status', 'estado', 'info'].includes(firstArg)) {
        const { seriesCount, charsCount } = await getCatalogStats();

        let text = `✿ *Resumen de RollWaifu* ✿\n\n`;
        text += `❏ Escáner » *${isRunning ? '🟢 Activo' : '🔴 Inactivo'}*\n`;
        text += `❖ Series agregadas » *${seriesCount.toLocaleString()}*\n`;
        text += `♡ Personajes agregados » *${charsCount.toLocaleString()}*\n`;

        if (isRunning) {
          const elapsed = formatDuration(Date.now() - state.startedAt);
          text += `\n*— Progreso actual —*\n`;
          text += `» Modo: *${state.modeLabel}*\n`;
          text += `» Tiempo activo: *${elapsed}*\n`;
          text += `» Nuevos en esta sesión: *+${state.addedThisRun}*\n`;
          if (state.currentAnime) text += `» Analizando: *${state.currentAnime}*\n`;
          if (state.lastAdded) text += `» Último agregado: *${state.lastAdded}*\n`;
        }

        text += `\n*— Controles —*\n`;
        text += `» *${usedPrefix}scanwaifu start* _(Iniciar escaneo masivo)_\n`;
        text += `» *${usedPrefix}scanwaifu start [páginas] [inicio]* _(Ej: ${usedPrefix}scanwaifu start 5 6)_\n`;
        text += `» *${usedPrefix}scanwaifu anime [nombre]* _(Escanear 1 serie específica)_\n`;
        text += `» *${usedPrefix}scanwaifu stop* _(Detener escaneo)_\n`;
        text += `» *${usedPrefix}resumen rw* _(Ver este resumen)_`;

        return msg.reply(text.trim());
      }

      // =====================================================
      // 2. DETENER ESCANEO (!scanwaifu stop)
      // =====================================================
      if (['stop', 'off', 'detener', 'parar'].includes(firstArg)) {
        if (!isRunning) {
          return msg.reply('ꕥ El escaneo automático ya está *detenido*.');
        }

        state.stopping = true;
        const procRef = state.proc;
        procRef.kill('SIGTERM');

        setTimeout(() => {
          try {
            if (procRef && !procRef.killed) procRef.kill('SIGKILL');
          } catch {}
        }, 3000);

        const { seriesCount, charsCount } = await getCatalogStats();
        return msg.reply(
          `❀ *Escaneo detenido correctamente.*\n\n` +
          `» Personajes agregados en esta sesión: *+${state.addedThisRun}*\n` +
          `❖ Series totales: *${seriesCount.toLocaleString()}*\n` +
          `♡ Personajes totales: *${charsCount.toLocaleString()}*\n` +
          `> Todo lo escaneado ya quedó guardado.`
        );
      }

      // =====================================================
      // 3. INICIAR ESCANEO (!scanwaifu start / !scanwaifu anime)
      // =====================================================
      if (['start', 'on', 'iniciar', 'anime'].includes(firstArg)) {
        if (isRunning) {
          return msg.reply(
            `ꕥ Ya hay un escaneo activo (*${state.modeLabel}*).\n` +
            `» Lleva *+${state.addedThisRun}* personajes agregados.\n` +
            `> Usa *${usedPrefix}scanwaifu stop* para detenerlo.`
          );
        }

        try {
          await fs.access(SCRIPT_PATH);
        } catch {
          return msg.reply('ꕥ No se encontró el archivo *scripts/importChars.js* en el servidor.');
        }

        const scriptArgs = [];
        let modeLabel = '';

        if (firstArg === 'anime') {
          const animeQuery = args.slice(1).join(' ').trim();
          if (!animeQuery) {
            return msg.reply(`❀ Indica el nombre del anime.\n> Ejemplo: *${usedPrefix}scanwaifu anime Jujutsu Kaisen*`);
          }
          scriptArgs.push('--anime', animeQuery);
          modeLabel = `Anime: ${animeQuery}`;
        } else {
          const pages = Math.max(1, Math.min(50, parseInt(args[1], 10) || 5));
          const startPage = Math.max(1, parseInt(args[2], 10) || 1);
          scriptArgs.push('--pages', String(pages), '--start', String(startPage));
          modeLabel = `Masivo (${pages} pág. desde pág. ${startPage})`;
        }

        const beforeStats = await getCatalogStats();

        const child = spawn(process.execPath, [SCRIPT_PATH, ...scriptArgs], {
          cwd: process.cwd(),
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        state.proc = child;
        state.startedAt = Date.now();
        state.startedBy = msg.sender;
        state.chatId = msg.chat;
        state.modeLabel = modeLabel;
        state.currentAnime = 'Iniciando...';
        state.lastAdded = '';
        state.addedThisRun = 0;
        state.stopping = false;

        let stdoutBuffer = '';
        child.stdout.on('data', (chunk) => {
          stdoutBuffer += chunk.toString('utf-8');
          const lines = stdoutBuffer.split('\n');
          stdoutBuffer = lines.pop() || '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;

            const animeMatch = line.match(/^\[(\d+\/\d+)\]\s+(.+)/);
            if (animeMatch) {
              state.currentAnime = `[${animeMatch[1]}] ${animeMatch[2]}`;
              continue;
            }

            const addMatch = line.match(/^\+\s+(.+)/);
            if (addMatch) {
              state.addedThisRun += 1;
              state.lastAdded = addMatch[1];
            }
          }
        });

        let stderrLog = '';
        child.stderr.on('data', (chunk) => {
          stderrLog += chunk.toString('utf-8');
          if (stderrLog.length > 500) stderrLog = stderrLog.slice(-500);
        });

        child.on('close', async (code) => {
          const wasStopped = state.stopping;
          const added = state.addedThisRun;
          const elapsed = formatDuration(Date.now() - state.startedAt);
          const targetChat = state.chatId;

          state.proc = null;
          state.stopping = false;

          if (!wasStopped && targetChat) {
            try {
              const afterStats = await getCatalogStats();
              let finishMsg = code === 0
                ? `✿ *Escaneo Automático Completado* ✿\n\n`
                : `ꕥ *El escaneo terminó con código ${code}*\n\n`;
              finishMsg += `» Modo: *${modeLabel}*\n`;
              finishMsg += `» Duración: *${elapsed}*\n`;
              finishMsg += `» Personajes nuevos: *+${added}*\n`;
              finishMsg += `❖ Series totales: *${afterStats.seriesCount.toLocaleString()}*\n`;
              finishMsg += `♡ Personajes totales: *${afterStats.charsCount.toLocaleString()}*`;
              if (code !== 0 && stderrLog.trim()) {
                finishMsg += `\n\n> Error: _${stderrLog.trim().slice(0, 200)}_`;
              }
              await sock.sendMessage(targetChat, { text: finishMsg });
            } catch {}
          }
        });

        return msg.reply(
          `❀ *Escaneo automático iniciado* ❀\n\n` +
          `» Modo: *${modeLabel}*\n` +
          `❖ Series actuales: *${beforeStats.seriesCount.toLocaleString()}*\n` +
          `♡ Personajes actuales: *${beforeStats.charsCount.toLocaleString()}*\n\n` +
          `> Usa *${usedPrefix}resumen rw* para ver el avance o *${usedPrefix}scanwaifu stop* para detenerlo.`
        );
      }

      return msg.reply(
        `❀ Uso del comando:\n` +
        `» *${usedPrefix}scanwaifu start* _(o start [páginas] [inicio])_\n` +
        `» *${usedPrefix}scanwaifu anime [nombre]*\n` +
        `» *${usedPrefix}scanwaifu stop*\n` +
        `» *${usedPrefix}resumen rw*`
      );
    } catch (e) {
      await msg.reply(`> Error en *${usedPrefix + command}*: *${e.message}*`);
    }
  },
};
