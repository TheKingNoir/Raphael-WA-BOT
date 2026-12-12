import fs from 'fs';
import { execSync } from 'child_process';

export default {
  command: ['checkaudio', 'audioinfo'],
  category: 'utils',
  description: 'Muestra los detalles técnicos (códec, bitrate, peso) de un audio.',
  run: async ({ msg }) => {
    const q = msg.quoted || msg;
    const audioMsg = q.message?.audioMessage || msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.audioMessage;
    if (!audioMsg) return msg.reply('Responde a un audio o nota de voz con *!checkaudio*');

    const tmp = `/tmp/audio_${Date.now()}.bin`;
    try {
      const buf = await q.download();
      fs.writeFileSync(tmp, buf);
      const raw = execSync(`ffprobe -v error -show_entries format=format_name,bit_rate,size:stream=codec_name,sample_rate,channels -of json "${tmp}"`).toString();
      const data = JSON.parse(raw);
      const s = data.streams?.[0] || {};
      const f = data.format || {};
      const mb = ((Number(f.size) || 0) / (1024 * 1024)).toFixed(2);
      const kbps = f.bit_rate ? Math.round(Number(f.bit_rate) / 1000) + ' kbps' : 'N/A';

      const texto = [
        '🎧 *Detalles del Audio*',
        `• *Tipo:* ${audioMsg.ptt ? 'Nota de voz (PTT)' : 'Audio normal'}`,
        `• *Mimetype:* ${audioMsg.mimetype || 'N/A'}`,
        `• *Formato / Códec:* ${f.format_name || 'N/A'} / ${s.codec_name || 'N/A'}`,
        `• *Bitrate:* ${kbps}`,
        `• *Frecuencia:* ${s.sample_rate || 'N/A'} Hz`,
        `• *Canales:* ${s.channels === 1 ? '1 (Mono)' : s.channels === 2 ? '2 (Estéreo)' : (s.channels || 'N/A')}`,
        `• *Peso:* ${mb} MB`
      ].join('\n');

      return msg.reply(texto);
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    }
  }
};
