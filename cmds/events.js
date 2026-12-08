import { normalizeJid, resolveParticipantJid, resolveJidSync, deleteCachedMeta, getCachedMeta, setCachedMeta } from '#serialize';
import chalk from 'chalk';
import moment from 'moment-timezone';
import db from '#db';
import fs from 'fs';

function resolveEventParticipant(p, sock) {
  if (typeof p === 'string') return resolveJidSync(p, sock) || p;
  return resolveParticipantJid(p, sock) || normalizeJid(p.id || p.phoneNumber || p.jid || p.lid || '') || '';
}

export default async (sock) => {
  sock.ev.on('group-participants.update', async (anu) => {
    try {
      if (!sock?.user?.id) return;
      if (['add', 'remove', 'leave', 'promote', 'demote'].includes(anu.action)) {
        deleteCachedMeta(anu.id);
      }

      const botId = sock.user.id.split(':')[0] + '@s.whatsapp.net';
      const chat = db.getChat(anu.id) || {};
      const settings = db.getSettings(botId) || {};
      const primaryBotId = chat?.primaryBot;
      const isSelf = Boolean(settings.self) || Boolean(chat.isMute);
      if (isSelf) return;

      const isAllowedBot = !primaryBotId || primaryBotId === botId;
      const shouldWelcome = anu.action === 'add' && Boolean(chat?.welcome) && isAllowedBot;
      const shouldGoodbye = (anu.action === 'remove' || anu.action === 'leave') && Boolean(chat?.goodbye) && isAllowedBot;
      const isLeaving = anu.action === 'remove' || anu.action === 'leave';

      if (!shouldWelcome && !shouldGoodbye && !isLeaving) return;

      const metadata = (shouldWelcome || shouldGoodbye)
        ? await (async () => {
            const cached = getCachedMeta(anu.id);
            if (cached) return cached;
            for (let i = 0; i < 3; i++) {
              const m = await sock.groupMetadata(anu.id).catch(() => null);
              if (m) {
                setCachedMeta(anu.id, m);
                return m;
              }
              await new Promise(r => setTimeout(r, 1500));
            }
            return null;
          })()
        : null;

      const now = new Date();
      const colombianTime = new Date(
        now.toLocaleString('en-US', { timeZone: 'America/Bogota' })
      );

      const tiempo = colombianTime
        .toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric'
        })
        .replace(/,/g, '');

      const tiempo2 = moment.tz('America/Bogota').format('hh:mm A');
      const memberCount = metadata?.participants?.length || 0;

      for (const p of anu.participants || []) {
        const jid = resolveEventParticipant(p, sock);
        if (!jid) continue;

        const phone = jid.split('@')[0];

        if (shouldWelcome && metadata) {
          const pp = await sock
            .profilePictureUrl(jid, 'image')
            .catch(() => 'https://files.yuki-wabot.my.id/cdn/2PVh.jpeg');

          const caption = (chat.sWelcome && chat.sWelcome.trim() !== '')
            ? chat.sWelcome
                .replace(/@user/g, `@${phone}`)
                .replace(/@group/g, metadata.subject)
                .replace(/@desc/g, metadata.desc || 'Sin descripción')
                .replace(/@members/g, memberCount)
                .replace(/@time/g, `${tiempo} ${tiempo2}`)
            : `╭┈──̇─̇─̇──────────̇─̇─̇──◯◝
┊「 *Bienvenidx 🪽* 」
┊───────✧₊∘℘∘₊✧───────
┊ *👤 USUARIO:* @${phone}
┊ *🟢 GRUPO:* ${metadata.subject}
┊ *🌐 Ahora somos【👥 ${memberCount}】 miembros.*
┊┈─────̇─̇─̇───────────◯◝
┊ 📋 Usa /menu para ver los comandos.
┊ ───────✧₊∘℘∘₊✧───────
╰─────────────────────╯
ᨳ︪︩፝֟͝    ␥ ⃟𝐑𝐚𝐩𝐡𝐚𝐞𝐥 ²⁰²⁶ ©`;

          await sock.sendMessage(anu.id, {
            image: typeof pp === 'string' ? { url: pp } : pp,
            caption,
            mentions: [jid]
          });

          if (fs.existsSync('./media/bienvenida.mp3')) {
            await sock.sendMessage(anu.id, {
              audio: fs.readFileSync('./media/bienvenida.mp3'),
              mimetype: 'audio/mpeg',
              ptt: true
            });
          }
        }

        if (shouldGoodbye && metadata) {
          const pp = await sock
            .profilePictureUrl(jid, 'image')
            .catch(() => 'https://files.yuki-wabot.my.id/cdn/2PVh.jpeg');

          const caption = (chat.sGoodbye && chat.sGoodbye.trim() !== '')
            ? chat.sGoodbye
                .replace(/@user/g, `@${phone}`)
                .replace(/@group/g, metadata.subject)
                .replace(/@desc/g, metadata.desc || 'Sin descripción')
                .replace(/@members/g, memberCount)
                .replace(/@time/g, `${tiempo} ${tiempo2}`)
            : `╭┈──̇─̇─̇──────────̇─̇─̇──◯◝
┊「 *HASTA PRONTO 🪽* 」
┊───────✧₊∘℘∘₊✧───────
┊ *👤 USUARIO:* @${phone}
┊ *🟢 GRUPO:* ${metadata.subject}
┊ *🌐 Ahora somos【👥 ${memberCount}】 miembros.*
┊┈─────̇─̇─̇───────────◯◝
┊ ✨ Que te vaya bien lejos de aqui.
┊ ───────✧₊∘℘∘₊✧───────
╰─────────────────────╯
ᨳ︪︩፝֟͝    ␥ ⃟𝐑𝐚𝐩𝐡𝐚𝐞𝐥 ²⁰²⁶ ©`;

          await sock.sendMessage(anu.id, {
            image: typeof pp === 'string' ? { url: pp } : pp,
            caption,
            mentions: [jid]
          });
        }

        if (isLeaving) {
          const user = db.getChatUser(anu.id, jid);
          if (user && typeof user.afk === 'number' && user.afk > -1) {
            db.setChatUser(anu.id, jid, 'afk', -1);
            db.setChatUser(anu.id, jid, 'afkReason', '');
          }
        }
      }
    } catch (err) {
      console.log(chalk.gray(`[ EVENT ERROR ]  → ${err}`));
    }
  });
};
