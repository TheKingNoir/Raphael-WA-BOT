import os from 'os';
import { prepareWAMessageMedia } from 'baileys';
import db from '#db';

export default {
  command: ['infobot', 'botinfo'],
  category: 'main',
  description: 'Obtener información del bot.',
  run: async ({ msg, sock, usedPrefix, command }) => {
    const botId = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
    const botSettings = (botId ? db.getSettings(botId) : null) || {};
    const subCfg = sock.isSubBot ? (sock.getSubbotConfig?.() || {}) : null;

    const botname = botSettings.botname || subCfg?.botName || 'Bot';
    const namebot = botSettings.namebot || subCfg?.botName || 'Bot';
    const monedas = botSettings.currency || 'Yenes';
    const banner = botSettings.banner || subCfg?.menuImage || '';
    const prefijo = botSettings.prefix || subCfg?.prefix;
    const owner = botSettings.owner || '';
    const canalId = botSettings.newsletter_id || '';
    const canalName = botSettings.nameid || '';
    const link = botSettings.link || '';

    let desar = 'Oculto';
    if (owner && !isNaN(Number(owner.replace(/@s\.whatsapp\.net$/, '')))) {
      const userData = db.getUser(owner);
      desar = userData?.genre || 'Oculto';
    }

    const platform = os.type();
    const now = new Date();
    const colombianTime = new Date(now.toLocaleString('en-US', { timeZone: 'America/Bogota' }));
    const nodeVersion = process.version;
    const sistemaUptime = rTime(os.uptime());
    const uptime = process.uptime();
    const uptimeDate = new Date(colombianTime.getTime() - uptime * 1000);
    const formattedUptimeDate = uptimeDate
      .toLocaleString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      .replace(/^./, m => m.toUpperCase());

    try {
      const message = `✐ Información del bot *${botname}!*

✿ *Nombre Corto ›* ${namebot}
✿ *Nombre Largo ›* ${botname}
✦ *Moneda ›* ${monedas}
✦ *Prefijo${Array.isArray(prefijo) && prefijo.length > 1 ? 's' : ''} ›* ${prefijo === 1 || prefijo === true ? '`sin prefijos`' : (Array.isArray(prefijo) ? prefijo : [prefijo || '/']).map(p => `\`${p}\``).join(', ')}

❒ *Plataforma ›* ${platform}
❒ *NodeJS ›* ${nodeVersion}
❒ *Activo desde ›* ${formattedUptimeDate}
❒ *Sistema Activo ›* ${sistemaUptime}
❒ *${desar === 'Hombre' ? 'Dueño' : desar === 'Mujer' ? 'Dueña' : 'Dueño(a)'} ›* ${owner ? (!isNaN(Number(owner.replace(/@s\.whatsapp\.net$/, ''))) ? `@${owner.split('@')[0]}` : owner) : 'Oculto por privacidad'}

> \`Enlace:\` ${link}`.trim();

      const isVideo = banner.includes('.mp4') || banner.includes('.webm');
      const mentionedJid = [...new Set([owner.includes('@') ? owner : null, msg.sender].filter(Boolean))];
      const contextInfo = {
        mentionedJid,
        ...(canalId ? {
          isForwarded: true,
          forwardedNewsletterMessageInfo: {
            newsletterJid: canalId,
            serverMessageId: '0',
            newsletterName: canalName
          }
        } : {})
      };

      let linkPreview = undefined;
      if (!isVideo && link && banner) {
        linkPreview = await prepareWAMessageMedia(
          { image: { url: banner } },
          { upload: sock.waUploadToServer, mediaTypeOverride: 'thumbnail-link' }
        )
          .then(({ imageMessage }) => ({
            'canonical-url': link,
            'matched-text': link,
            title: botname,
            description: `mᥲძᥱ ᥕі𝗍һ ❤️ ᑲᥡ 𝗔̵⵿ܺ͟ꓤ࠘̈𝗘̸̶̿͞𝗦⃫̸⃜.  𝚯̶̷̸𖫲𝗟̶𝖨꯭̽ؓۜ𝗠⃫͇֣𝗣ۚ𝗨⃪̤𝖲̶ © ²⁰²⁶`,
            jpegThumbnail: imageMessage?.jpegThumbnail ? Buffer.from(imageMessage.jpegThumbnail) : undefined,
            highQualityThumbnail: imageMessage || undefined
          }))
          .catch(() => undefined);
      }

      await sock.sendMessage(
        msg.chat,
        isVideo
          ? { video: { url: banner }, gifPlayback: true, caption: message, contextInfo }
          : { text: message, linkPreview, contextInfo },
        { quoted: msg }
      );
    } catch (e) {
      return msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};

function rTime(seconds) {
  seconds = Number(seconds);
  const d = Math.floor(seconds / (3600 * 24));
  const h = Math.floor((seconds % (3600 * 24)) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const dDisplay = d > 0 ? d + (d === 1 ? ' día, ' : ' días, ') : '';
  const hDisplay = h > 0 ? h + (h === 1 ? ' hora, ' : ' horas, ') : '';
  const mDisplay = m > 0 ? m + (m === 1 ? ' minuto, ' : ' minutos, ') : '';
  const sDisplay = s > 0 ? s + (s === 1 ? ' segundo' : ' segundos') : '';
  return dDisplay + hDisplay + mDisplay + sDisplay;
}
