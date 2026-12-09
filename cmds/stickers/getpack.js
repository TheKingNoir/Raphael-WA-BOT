import fs from 'fs';
import db from '#db';

function isAnimatedWebp(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 32) return false;
  return buffer.indexOf(Buffer.from('ANIM')) !== -1 || buffer.indexOf(Buffer.from('ANMF')) !== -1;
}

export default {
  command: ['getpack', 'pack'],
  category: 'stickers',
  description: 'Descargar un paquete de stickers.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    try {
      if (!args.length) {
        return msg.reply('《✧》 Especifica el nombre del paquete de stickers.');
      }
      const packName = args.join(' ').trim().toLowerCase();
      let pack = null;
      let packOwner = msg.sender;
      const stickerPackData = db.getStickersPack(msg.sender);
      const myPacks = stickerPackData.packs || [];
      pack = myPacks.find(p => p.name.toLowerCase() === packName);
      if (!pack) {
        const allUsers = db.getStickersPack();
        for (const userData of allUsers) {
          let userPacks = [];
          try {
            userPacks = userData.packs
              ? (typeof userData.packs === 'string' ? JSON.parse(userData.packs) : userData.packs)
              : [];
          } catch {
            userPacks = [];
          }
          const publicPack = userPacks.find(p => p.name?.toLowerCase() === packName && p.spackpublic === 1);
          if (publicPack) {
            pack = publicPack;
            packOwner = userData.id;
            break;
          }
        }
      }
      if (!pack) {
        return msg.reply('《✧》 No se encontró un paquete con ese nombre.');
      }
      if (!Array.isArray(pack.stickers) || pack.stickers.length < 1) {
        return msg.reply(`《✧》 El paquete \`${pack.name}\` no tiene suficientes stickers.`);
      }

      await msg.react('🕒');
      if (!fs.existsSync('./tmp')) fs.mkdirSync('./tmp', { recursive: true });

      const validStickers = pack.stickers
        .map(s => { try { return Buffer.from(s, 'base64'); } catch { return null; } })
        .filter(s => s && Buffer.isBuffer(s) && s.length > 0);
      if (validStickers.length < 1) {
        await msg.react('✖️');
        return msg.reply('《✧》 Algunos stickers están corruptos.');
      }

      const selected = validStickers.slice(0, 50);
      const cover = selected[0];
      let packOwnerUser = null;
      try { packOwnerUser = db.getUser(packOwner); } catch {}
      const name = packOwnerUser?.name || packOwner.split('@')[0];
      const ownerMeta1 = packOwnerUser?.metadatos ? String(packOwnerUser.metadatos).trim() : '';
      const ownerMeta2 = packOwnerUser?.metadatos2 ? String(packOwnerUser.metadatos2).trim() : '';
      const stickerPackname = ownerMeta1 || pack.name;
      const stickerAuthor = ownerMeta1 ? (ownerMeta2 || '') : pack.desc;
      const webp = await import('node-webpmux');

      const stickerResults = await Promise.all(selected.map(async (buffer) => {
        const animated = isAnimatedWebp(buffer);
        const tmpOut = `./tmp/pack-sticker-${Date.now()}-${Math.random().toString(36).slice(2)}.webp`;
        try {
          const img = new webp.default.Image();
          await img.load(buffer);
          const json = {
            'sticker-pack-id': 'https://raphaelbot.com/',
            'sticker-pack-name': stickerPackname,
            'sticker-pack-publisher': stickerAuthor,
            emojis: ['🎭']
          };
          const exifAttr = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
          const jsonBuff = Buffer.from(JSON.stringify(json), 'utf-8');
          const exif = Buffer.concat([exifAttr, jsonBuff]);
          exif.writeUIntLE(jsonBuff.length, 14, 4);
          img.exif = exif;
          await img.save(tmpOut);
          const stickerBuf = fs.readFileSync(tmpOut);
          return { sticker: stickerBuf, isAnimated: animated, isLottie: false, emojis: ['🎭'] };
        } catch {
          return { sticker: buffer, isAnimated: animated, isLottie: false, emojis: ['🎭'] };
        } finally {
          try { if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut); } catch {}
        }
      }));

      await sock.sendMessage(
        msg.chat,
        { stickerPack: { name: pack.name, publisher: `${pack.author} (${name})`, description: pack.desc, cover, stickers: stickerResults } },
        { quoted: msg }
      );
      await msg.react('✔️');
    } catch (e) {
      await msg.react('✖️');
      msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};
