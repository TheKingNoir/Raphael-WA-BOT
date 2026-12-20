import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { spawn } from 'child_process';

const DEFAULT_VOICE = 'es-VE-PaolaNeural';

function sanitizeForSpeech(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/@\d{5,}/g, '')
    .replace(/[*_`~>#]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 700);
}

function mp3ToOpus(mp3Buffer) {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', [
      '-loglevel', 'error',
      '-i', 'pipe:0',
      '-c:a', 'libopus',
      '-b:a', '48k',
      '-vbr', 'on',
      '-compression_level', '10',
      '-f', 'ogg',
      'pipe:1'
    ]);
    const chunks = [];
    let err = '';
    ff.stdout.on('data', (d) => chunks.push(d));
    ff.stderr.on('data', (d) => { err += d.toString(); });
    ff.on('error', reject);
    ff.on('close', (code) => {
      if (code === 0 && chunks.length) resolve(Buffer.concat(chunks));
      else reject(new Error(err || 'ffmpeg exited with code ' + code));
    });
    ff.stdin.end(mp3Buffer);
  });
}

export async function textToVoiceNote(text, voice = DEFAULT_VOICE) {
  const clean = sanitizeForSpeech(text);
  if (!clean) throw new Error('Texto vacío para TTS');

  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const res = tts.toStream(clean);
  const stream = res?.audioStream || res;

  const mp3Chunks = [];
  await new Promise((resolve, reject) => {
    stream.on('data', (c) => mp3Chunks.push(c));
    stream.on('end', resolve);
    stream.on('error', reject);
  });

  const mp3Buf = Buffer.concat(mp3Chunks);
  if (!mp3Buf.length) throw new Error('Audio MP3 vacío');
  return await mp3ToOpus(mp3Buf);
}
