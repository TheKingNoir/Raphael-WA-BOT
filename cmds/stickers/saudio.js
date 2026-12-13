import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { prepareWAMessageMedia, proto } from 'baileys';
import db from '#db';

const run = promisify(execFile);
const pending = new Map();
const MAX_ST_BYTES = 485000;

function makeExif(pack = 'Raphael-WA-BOT', author = 'Bot') {
  const j = Buffer.from(JSON.stringify({
    'sticker-pack-id': 'com.wa.audiosticker',
    'sticker-pack-name': pack,
    'sticker-pack-publisher': author,
    emojis: ['🔊']
  }), 'utf8');
  const h = Buffer.from([
    0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00
  ]);
  h.writeUInt32LE(j.length, 14);
  return Buffer.concat([h, j]);
}

async function addExif(buf, tmp, pack, author) {
  const fIn = tmp('in.webp'), fEx = tmp('ex.exif'), fOut = tmp('out.webp');
  try {
    fs.writeFileSync(fIn, buf);
    fs.writeFileSync(fEx, makeExif(pack, author));
    await run('webpmux', ['-set', 'exif', fEx, fIn, '-o', fOut]);
    return fs.readFileSync(fOut);
  } catch {
    return buf;
  } finally {
    [fIn, fEx, fOut].forEach(f => { try { fs.unlinkSync(f); } catch {} });
  }
}

async function probeDurationSec(file) {
  try {
    const { stdout } = await run('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      file
    ]);
    const v = parseFloat(String(stdout || '').trim());
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

async function syncWebpToAudio(fW, fA, tmp) {
  const audioSec = await probeDurationSec(fA);
  if (!audioSec) return null;
  const fSync = tmp('sync.webp');
  try {
    const { stdout } = await run('webpmux', ['-info', fW]);
    let frames = 0;
    for (const line of stdout.split('\n')) {
      if (/^\s*\d+:\s+\d+\s+\d+\s+\w+\s+\d+\s+\d+\s+\d+/.test(line)) frames++;
    }
    if (frames >= 2) {
      const audioMs = audioSec * 1000;
      const targetMs = Math.max(20, Math.floor(audioMs / frames) - 1);
      await run('webpmux', ['-duration', String(targetMs), fW, '-o', fSync]);
      if (fs.existsSync(fSync) && fs.statSync(fSync).size <= MAX_ST_BYTES) {
        fs.copyFileSync(fSync, fW);
      }
    }
  } catch {} finally {
    try { fs.unlinkSync(fSync); } catch {}
  }
  return audioSec;
}

async function videoToWebp(fIn, fW) {
  const realDur = await probeDurationSec(fIn);
  const presets = [
    ['10', '10', '28', '512', false],
    ['10', '10', '15', '360', true],
    ['10', '6',  '12', '288', true],
    ['10', '5',  '6',  '224', true],
    ['8',  '5',  '5',  '200', true],
    ['6',  '5',  '4',  '180', true]
  ];
  let usedT = realDur ? Math.min(10, realDur).toFixed(3) : '10';
  for (const [t, fps, q, sz, denoise] of presets) {
    const dur = realDur ? Math.min(Number(t), realDur) : Number(t);
    usedT = dur.toFixed(3);
    const dn = denoise ? ',hqdn3d=4:3:6:4' : '';
    const vf = sz === '512'
      ? `fps=${fps}:start_time=0:round=near,scale=512:512:force_original_aspect_ratio=increase,crop=512:512${dn}`
      : `fps=${fps}:start_time=0:round=near,scale=${sz}:${sz}:force_original_aspect_ratio=increase,crop=${sz}:${sz}${dn},scale=512:512`;
    await run('ffmpeg', [
      '-y', '-i', fIn, '-ss', '0', '-t', usedT,
      '-vf', vf, '-r', fps,
      '-vcodec', 'libwebp', '-lossless', '0', '-q:v', q, '-compression_level', '4',
      '-loop', '0', '-an', fW
    ]);
    if (fs.existsSync(fW) && fs.statSync(fW).size <= MAX_ST_BYTES) break;
  }
  return usedT;
}

async function limitAnimWebp(buf, tmp) {
  if (buf.length <= MAX_ST_BYTES) return buf;
  const fIn = tmp('lim_in.webp'), fOut = tmp('lim_out.webp'), frFiles = [];
  try {
    fs.writeFileSync(fIn, buf);
    const { stdout } = await run('webpmux', ['-info', fIn]);
    const frames = [];
    for (const line of stdout.split('\n')) {
      const m = line.match(/^\s*(\d+):\s+\d+\s+\d+\s+\w+\s+(\d+)\s+(\d+)\s+(\d+)\s+(\w+)\s+(\w+)/);
      if (m) frames.push({ idx: m[1], x: m[2], y: m[3], dur: m[4], disp: m[5] === 'background' ? '1' : '0', blend: m[6] === 'yes' ? '+b' : '-b' });
    }
    if (frames.length < 2) return buf;
    for (const fr of frames) {
      const f = tmp('fr_' + fr.idx + '.webp');
      frFiles.push(f);
      await run('webpmux', ['-get', 'frame', fr.idx, fIn, '-o', f]);
    }
    for (const ratio of [0.75, 0.55, 0.4, 0.25]) {
      const keep = Math.max(2, Math.floor(frames.length * ratio));
      const args = [];
      for (let i = 0; i < keep; i++) {
        const fr = frames[i];
        args.push('-frame', frFiles[i], `+${fr.dur}+${fr.x}+${fr.y}+${fr.disp}${fr.blend}`);
      }
      args.push('-loop', '0', '-o', fOut);
      await run('webpmux', args);
      if (fs.existsSync(fOut) && fs.statSync(fOut).size <= MAX_ST_BYTES) return fs.readFileSync(fOut);
    }
    return fs.existsSync(fOut) ? fs.readFileSync(fOut) : buf;
  } catch {
    return buf;
  } finally {
    [fIn, fOut, ...frFiles].forEach(f => { try { fs.unlinkSync(f); } catch {} });
  }
}

function isAnimatedWebp(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 32) return false;
  return buf.indexOf(Buffer.from('ANIM')) !== -1 || buf.indexOf(Buffer.from('ANMF')) !== -1;
}

if (!proto.Message.__asPatched) {
  proto.Message.__asPatched = true;
  const oM = proto.Message.encode.bind(proto.Message);
  proto.Message.encode = (m, w) => { w = oM(m, w); if (m?.audioStickerMessage?.message) { w.uint32(1074).fork().uint32(10).fork(); proto.Message.encode(m.audioStickerMessage.message, w); w.ldelim().ldelim(); } return w; };
  const oS = proto.Message.StickerMessage.encode.bind(proto.Message.StickerMessage);
  proto.Message.StickerMessage.encode = (m, w) => { w = oS(m, w); if (m?.audioMessage) { w.uint32(210).fork(); proto.Message.AudioMessage.encode(m.audioMessage, w); w.ldelim(); } return w; };
  const oC = proto.ContextInfo.encode.bind(proto.ContextInfo);
  proto.ContextInfo.encode = (m, w) => { w = oC(m, w); if (m?.mediaDomainInfo) { const d = m.mediaDomainInfo; w.uint32(594).fork(); if (d.mediaKeyDomain != null) w.uint32(8).int32(1); if (d.e2EeMediaKey) w.uint32(18).bytes(d.e2EeMediaKey); w.ldelim(); } return w; };
}
async function sendAudioSticker(sock, jid, stBuf, auBuf, isAnimated, seconds) {
  const st = await prepareWAMessageMedia({ sticker: stBuf, mimetype: "image/webp", isAnimated, width: 64, height: 64 }, { upload: sock.waUploadToServer, jid });
  const au = await prepareWAMessageMedia({ audio: auBuf, mimetype: "audio/ogg; codecs=opus", seconds: seconds || 5 }, { upload: sock.waUploadToServer, jid });
  const ac = proto.ContextInfo.create({}); ac.mediaDomainInfo = { mediaKeyDomain: 1, e2EeMediaKey: au.audioMessage.mediaKey }; au.audioMessage.contextInfo = ac;
  const sc = proto.ContextInfo.create({}); sc.mediaDomainInfo = { mediaKeyDomain: 1, e2EeMediaKey: st.stickerMessage.mediaKey };
  Object.assign(st.stickerMessage, { width: 64, height: 64, stickerSentTs: Date.now(), isLottie: false, isAvatar: false, isAiSticker: false, contextInfo: sc, audioMessage: au.audioMessage });
  const waMsg = proto.Message.create({}); waMsg.audioStickerMessage = { message: proto.Message.create({ stickerMessage: st.stickerMessage }) };
  await sock.relayMessage(jid, waMsg, {});
}

export default {
  command: ['saudio', 'stickeraudio'],
  category: 'stickers',
  description: 'Crear un sticker con audio desde un video o combinando sticker/imagen + audio.',
  run: async ({ msg, sock, usedPrefix, command }) => {
    const chat = msg.chat;
    const quoted = msg.quoted || msg;
    const mime = (quoted.content || quoted).mimetype || '';
    const user = db.getUser(msg.sender) || {};
    const name = user.name || msg.pushName || msg.sender.split('@')[0];
    const pack = (user.metadatos ? String(user.metadatos).trim() : '') || 'RAPHAEL-WA-BOT';
    const author = (user.metadatos2 ? String(user.metadatos2).trim() : '') || `@${name}`;

    const tag = Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const tmp = (ext) => path.join(os.tmpdir(), 'st_' + tag + '.' + ext);
    const clean = (...files) => files.forEach(f => { try { fs.unlinkSync(f); } catch {} });

    if (/video/.test(mime)) {
      await sock.reply(chat, '🎬 Creando sticker con sonido desde video...', msg);
      const fIn = tmp('mp4'), fW = tmp('webp'), fA = tmp('ogg');
      try {
        fs.writeFileSync(fIn, await quoted.download());
        const usedT = await videoToWebp(fIn, fW);
        try {
          await run('ffmpeg', ['-y', '-i', fIn, '-ss', '0', '-t', usedT, '-vn', '-ar', '48000', '-ac', '2', '-c:a', 'libopus', '-b:a', '64k', fA]);
        } catch {
          return sock.reply(chat, '❌ Ese video no tiene audio.', msg);
        }
        const audioSec = (await syncWebpToAudio(fW, fA, tmp)) || Number(usedT);
        const stBuf = await addExif(fs.readFileSync(fW), tmp, pack, author);
        await sendAudioSticker(sock, chat, stBuf, fs.readFileSync(fA), true, Math.max(1, Math.round(audioSec)));
      } catch (e) {
        await sock.reply(chat, `❌ Error al convertir el video: ${e.message}`, msg);
      } finally {
        clean(fIn, fW, fA);
      }
      return;
    }

    if (/webp|image/.test(mime)) {
      const fIn = tmp('img'), fW = tmp('webp');
      try {
        let buf = await quoted.download();
        const isWebp = /webp/.test(mime);
        if (!isWebp) {
          fs.writeFileSync(fIn, buf);
          await run('ffmpeg', ['-y', '-i', fIn, '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000', '-vcodec', 'libwebp', '-lossless', '0', '-q:v', '70', fW]);
          if (fs.statSync(fW).size > 95000) {
            await run('ffmpeg', ['-y', '-i', fIn, '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000', '-vcodec', 'libwebp', '-lossless', '0', '-q:v', '35', fW]);
          }
          buf = fs.readFileSync(fW);
        }
        buf = await limitAnimWebp(buf, tmp);
        buf = await addExif(buf, tmp, pack, author);
        pending.set(chat, { buf, isAnimated: isAnimatedWebp(buf) });
        await sock.reply(chat, `✅ Sticker guardado. Ahora responde a un *audio* o *nota de voz* con *${usedPrefix + command}*.`, msg);
      } catch (e) {
        await sock.reply(chat, `❌ No se pudo guardar el sticker/imagen: ${e.message}`, msg);
      } finally {
        clean(fIn, fW);
      }
      return;
    }

    if (/audio/.test(mime)) {
      const item = pending.get(chat);
      if (!item) {
        return sock.reply(chat, `⚠️ Primero responde a un *sticker* o *imagen* con *${usedPrefix + command}*, y luego responde al *audio*.`, msg);
      }
      await sock.reply(chat, '🔊 Uniendo sticker y audio...', msg);
      const fIn = tmp('aud'), fA = tmp('ogg');
      try {
        fs.writeFileSync(fIn, await quoted.download());
        await run('ffmpeg', ['-y', '-i', fIn, '-t', '15', '-vn', '-c:a', 'libopus', '-b:a', '64k', fA]);
        const secs = (quoted.content || quoted).seconds || 7;
        await sendAudioSticker(sock, chat, item.buf, fs.readFileSync(fA), item.isAnimated, Math.min(secs, 15));
        pending.delete(chat);
      } catch (e) {
        await sock.reply(chat, `❌ Error al unir el audio: ${e.message}`, msg);
      } finally {
        clean(fIn, fA);
      }
      return;
    }

    return sock.reply(
      chat,
      `📌 *Uso de ${usedPrefix + command}:*\n1️⃣ Responde a un *video* (o envíalo con *${usedPrefix + command}*).\n2️⃣ O responde a un *sticker/imagen* con *${usedPrefix + command}* y luego responde a un *audio* con *${usedPrefix + command}*.`,
      msg
    );
  }
};
