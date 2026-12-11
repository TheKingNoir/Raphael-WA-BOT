import { spawn, execFile } from 'child_process';
import { promisify } from 'util';
import { promises as fs } from 'fs';
import path from 'path';
import db from '#db';

const execFileAsync = promisify(execFile);
const CHARS_PATH = path.join(process.cwd(), 'core', 'characters.json');
const SCRIPT_PATH = path.join(process.cwd(), 'scripts', 'importChars.js');
const STATE_PATH = path.join(process.cwd(), 'core', 'scanner_state.json');

if (!global.__charScanner) {
  global.__charScanner = {
    proc: null,
    startedAt: 0,
    startedBy: '',
    chatId: '',
    modeLabel: '',
    currentAnime: '',
    currentAnimeIndex: 0,
    lastAdded: '',
    addedThisRun: 0,
    stopping: false,
    isMassive: false,
    startPage: 1,
    pages: 5,
  };
}

function formatDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h && `${h}h`, (m || h) && `${m}m`, `${sec}s`].filter(Boolean).join(' ');
}

async function loadScannerState() {
  try {
    const raw = await fs.readFile(STATE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      nextPage: Math.max(1, parseInt(parsed?.nextPage, 10) || 1),
      lastRunAt: Number(parsed?.lastRunAt) || 0,
    };
  } catch {
    return { nextPage: 1, lastRunAt: 0 };
  }
}

async function saveScannerState(patch) {
  const current = await loadScannerState();
  const next = {
    nextPage: Math.max(1, parseInt(patch?.nextPage ?? current.nextPage, 10) || 1),
    lastRunAt: patch?.lastRunAt !== undefined ? Number(patch.lastRunAt) || 0 : current.lastRunAt,
  };
  await fs.writeFile(STATE_PATH, JSON.stringify(next, null, 2), 'utf-8');
  return next;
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

async function runGit(gitArgs) {
  return execFileAsync('git', gitArgs, {
    cwd: process.cwd(),
    timeout: 45000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
}

async function backupCatalogToGitHub(addedCount = 0) {
  try {
    const filesToAdd = [];
    for (const rel of ['core/characters.json', 'core/scanner_state.json']) {
      try {
        await fs.access(path.join(process.cwd(), rel));
        filesToAdd.push(rel);
      } catch {}
    }

    if (!filesToAdd.length) {
      return { ok: false, message: 'No se encontraron archivos de catálogo para respaldar.' };
    }

    await runGit(['add', '--', ...filesToAdd]);

    const { stdout: statusOut } = await runGit(['status', '--porcelain', '--', ...filesToAdd]);
    if (!statusOut.trim()) {
      return { ok: true, skipped: true, message: 'Sin cambios nuevos que subir.' };
    }

    const commitMsg = addedCount > 0
      ? `Auto-backup RW (+${addedCount} personajes)`
      : 'Auto-backup catálogo RW';

    await runGit(['commit', '-m', commitMsg]);
    await runGit(['push']);

    return { ok: true, skipped: false, message: 'Respaldado en GitHub correctamente.' };
  } catch (err) {
    const rawErr = String(err?.stderr || err?.stdout || err?.message || 'Error desconocido').trim();
    const shortErr = rawErr.split('\n').slice(-2).join(' ').slice(0, 180);
    return { ok: false, message: shortErr };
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
        const [{ seriesCount, charsCount }, savedState] = await Promise.all([
          getCatalogStats(),
          loadScannerState(),
        ]);

        let text = `✿ *Resumen de RollWaifu* ✿\n\n`;
        text += `❏ Escáner » *${isRunning ? '🟢 Activo' : '🔴 Inactivo'}*\n`;
        text += `❖ Series agregadas » *${seriesCount.toLocaleString()}*\n`;
        text += `♡ Personajes agregados » *${charsCount.toLocaleString()}*\n`;
        text += `» Próxima página automática » *Pág. ${savedState.nextPage}*\n`;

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
        text += `» *${usedPrefix}scanwaifu start* _(Continúa automático desde Pág. ${savedState.nextPage})_\n`;
        text += `» *${usedPrefix}scanwaifu start [páginas] [inicio]* _(Personalizado)_\n`;
        text += `» *${usedPrefix}scanwaifu anime [nombre]* _(Escanear 1 serie específica)_\n`;
        text += `» *${usedPrefix}scanwaifu stop* _(Detener escaneo)_\n`;
        text += `» *${usedPrefix}scanwaifu backup* _(Subir respaldo a GitHub ahora)_\n`;
        text += `» *${usedPrefix}scanwaifu reset* _(Volver el puntero a Pág. 1)_\n`;
        text += `» *${usedPrefix}resumen rw* _(Ver este resumen)_`;

        return msg.reply(text.trim());
      }

      // =====================================================
      // 1.5. RESPALDO MANUAL A GITHUB (!scanwaifu backup)
      // =====================================================
      if (['backup', 'respaldo', 'push'].includes(firstArg)) {
        await msg.reply('⏳ Subiendo respaldo de personajes a GitHub...');
        const backupRes = await backupCatalogToGitHub(0);
        if (backupRes.ok) {
          return msg.reply(`❀ *GitHub:* ${backupRes.message}`);
        }
        return msg.reply(`ꕥ *Error al respaldar en GitHub:*\n> _${backupRes.message}_`);
      }

      // =====================================================
      // 2. REINICIAR PUNTERO DE PÁGINA (!scanwaifu reset)
      // =====================================================
      if (['reset', 'reiniciar'].includes(firstArg)) {
        if (isRunning) {
          return msg.reply(`ꕥ Detén el escaneo primero con *${usedPrefix}scanwaifu stop* antes de reiniciar la página.`);
        }
        await saveScannerState({ nextPage: 1 });
        return msg.reply('❀ El puntero automático se reinició a la *Página 1*. El próximo *!scanwaifu start* volverá a revisar desde el inicio sin duplicar personajes.');
      }

      // =====================================================
      // 3. DETENER ESCANEO (!scanwaifu stop)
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

        // Si ya completó páginas enteras antes de parar, guardar ese avance
        let savedState = await loadScannerState();
        if (state.isMassive && state.currentAnimeIndex > 1) {
          const completedPages = Math.floor((state.currentAnimeIndex - 1) / 20);
          if (completedPages > 0) {
            const nextP = Math.max(savedState.nextPage, state.startPage + completedPages);
            savedState = await saveScannerState({ nextPage: nextP, lastRunAt: Date.now() });
          }
        }

        const { seriesCount, charsCount } = await getCatalogStats();
        let backupLine = '';
        if (state.addedThisRun > 0) {
          const backupRes = await backupCatalogToGitHub(state.addedThisRun);
          backupLine = backupRes.ok
            ? `\n» GitHub: *${backupRes.message}*`
            : `\n» GitHub: _Falló (${backupRes.message})_`;
        }

        return msg.reply(
          `❀ *Escaneo detenido correctamente.*\n\n` +
          `» Personajes agregados en esta sesión: *+${state.addedThisRun}*\n` +
          `❖ Series totales: *${seriesCount.toLocaleString()}*\n` +
          `♡ Personajes totales: *${charsCount.toLocaleString()}*\n` +
          `» Próxima página guardada: *Pág. ${savedState.nextPage}*${backupLine}\n` +
          `> Todo lo escaneado ya quedó guardado.`
        );
      }

      // =====================================================
      // 4. INICIAR ESCANEO (!scanwaifu start / !scanwaifu anime)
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

        const savedState = await loadScannerState();
        const scriptArgs = [];
        let modeLabel = '';
        let isMassive = false;
        let pages = 5;
        let startPage = savedState.nextPage;

        if (firstArg === 'anime') {
          const animeQuery = args.slice(1).join(' ').trim();
          if (!animeQuery) {
            return msg.reply(`❀ Indica el nombre del anime.\n> Ejemplo: *${usedPrefix}scanwaifu anime Jujutsu Kaisen*`);
          }
          scriptArgs.push('--anime', animeQuery);
          modeLabel = `Anime: ${animeQuery}`;
        } else {
          isMassive = true;
          pages = Math.max(1, Math.min(50, parseInt(args[1], 10) || 5));
          startPage = args[2] ? Math.max(1, parseInt(args[2], 10) || savedState.nextPage) : savedState.nextPage;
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
        state.currentAnimeIndex = 0;
        state.lastAdded = '';
        state.addedThisRun = 0;
        state.stopping = false;
        state.isMassive = isMassive;
        state.startPage = startPage;
        state.pages = pages;

        let stdoutBuffer = '';
        child.stdout.on('data', (chunk) => {
          stdoutBuffer += chunk.toString('utf-8');
          const lines = stdoutBuffer.split('\n');
          stdoutBuffer = lines.pop() || '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;

            const animeMatch = line.match(/^\[(\d+)\/(\d+)\]\s+(.+)/);
            if (animeMatch) {
              state.currentAnimeIndex = parseInt(animeMatch[1], 10) || 0;
              state.currentAnime = `[${animeMatch[1]}/${animeMatch[2]}] ${animeMatch[3]}`;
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
          const wasMassive = state.isMassive;
          const runStartPage = state.startPage;
          const runPages = state.pages;

          state.proc = null;
          state.stopping = false;

          let nextSavedPage = (await loadScannerState()).nextPage;
          if (!wasStopped && code === 0 && wasMassive) {
            const updated = await saveScannerState({
              nextPage: Math.max(nextSavedPage, runStartPage + runPages),
              lastRunAt: Date.now(),
            });
            nextSavedPage = updated.nextPage;
          }

          if (!wasStopped && targetChat) {
            try {
              const afterStats = await getCatalogStats();
              let backupLine = '';
              if (code === 0) {
                const backupRes = await backupCatalogToGitHub(added);
                backupLine = backupRes.ok
                  ? `» GitHub: *${backupRes.message}*\n`
                  : `» GitHub: _Error al subir (${backupRes.message})_\n`;
              }

              let finishMsg = code === 0
                ? `✿ *Escaneo Automático Completado* ✿\n\n`
                : `ꕥ *El escaneo terminó con código ${code}*\n\n`;
              finishMsg += `» Modo: *${modeLabel}*\n`;
              finishMsg += `» Duración: *${elapsed}*\n`;
              finishMsg += `» Personajes nuevos: *+${added}*\n`;
              finishMsg += `❖ Series totales: *${afterStats.seriesCount.toLocaleString()}*\n`;
              finishMsg += `♡ Personajes totales: *${afterStats.charsCount.toLocaleString()}*\n`;
              if (backupLine) finishMsg += backupLine;
              if (wasMassive && code === 0) {
                finishMsg += `» Próxima página guardada: *Pág. ${nextSavedPage}*\n`;
                finishMsg += `\n> Usa *${usedPrefix}scanwaifu start* cuando quieras escanear los siguientes 100 animes.`;
              }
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
        `» *${usedPrefix}scanwaifu start* _(Continúa automático donde quedó)_\n` +
        `» *${usedPrefix}scanwaifu anime [nombre]*\n` +
        `» *${usedPrefix}scanwaifu stop*\n` +
        `» *${usedPrefix}scanwaifu backup* _(Subir respaldo a GitHub)_\n` +
        `» *${usedPrefix}scanwaifu reset* _(Volver a Pág. 1)_\n` +
        `» *${usedPrefix}resumen rw*`
      );
    } catch (e) {
      await msg.reply(`> Error en *${usedPrefix + command}*: *${e.message}*`);
    }
  },
};
