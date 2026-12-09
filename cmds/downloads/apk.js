import { search, download } from 'aptoide-scraper';
import sharp from 'sharp';
import { getBuffer } from '#serialize';

export default {
  command: ['apk', 'aptoide', 'apkdl'],
  category: 'downloads',
  description: 'Buscar y descargar aplicaciones de Aptoide.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const query = args.join(' ').trim();
    if (!query) {
      return msg.reply('《✧》 Por favor, ingresa el nombre de la aplicación.');
    }
    try {
      await msg.react('🕒');
      const searchA = await search(query);
      if (!searchA || searchA.length === 0) {
        await msg.react('✖️');
        return msg.reply('《✧》 No se encontraron resultados.');
      }
      const apkInfo = await download(searchA[0].id);
      if (!apkInfo?.dllink) {
        await msg.react('✖️');
        return msg.reply('《✧》 No se pudo obtener la información de la aplicación.');
      }
      const { name, package: id, size, icon, dllink: downloadUrl, lastup } = apkInfo;
      const caption = `✰ ᩧ　𓈒　ׄ　Aptoide 　ׅ　✿\n\n➩ *Nombre ›* ${name}\n❖ *Paquete ›* ${id}\n✿ *Última actualización ›* ${lastup}\n☆ *Tamaño ›* ${size}`;
      const sizeBytes = parseSize(size);
      if (sizeBytes > 524288000) {
        await msg.react('✔️');
        return msg.reply(`《✧》 El archivo es demasiado grande (${size}).\n> Descárgalo directamente desde aquí:\n${downloadUrl}`);
      }

      let thumbBuffer2;
      if (icon) {
        try {
          thumbBuffer2 = await sharp(await getBuffer(icon)).resize(300, 300).jpeg({ quality: 80 }).toBuffer();
        } catch {}
      }

      await sock.sendMessage(
        msg.chat,
        {
          document: { url: downloadUrl },
          mimetype: 'application/vnd.android.package-archive',
          fileName: `${name}.apk`,
          ...(thumbBuffer2 ? { jpegThumbnail: thumbBuffer2 } : {}),
          caption
        },
        { quoted: msg }
      );
      await msg.react('✔️');
    } catch (e) {
      await msg.react('✖️');
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  },
};

function parseSize(sizeStr) {
  if (!sizeStr) return 0;
  const match = String(sizeStr).trim().toUpperCase().replace(',', '.').match(/([\d.]+)\s*(B|KB|MB|GB|TB)?/);
  if (!match) return 0;
  const value = parseFloat(match[1]);
  if (isNaN(value)) return 0;
  const unit = match[2] || 'B';
  switch (unit) {
    case 'KB': return value * 1024;
    case 'MB': return value * 1024 * 1024;
    case 'GB': return value * 1024 * 1024 * 1024;
    case 'TB': return value * 1024 * 1024 * 1024 * 1024;
    default: return value;
  }
}
