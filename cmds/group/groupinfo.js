import { loadCharacters as loadCharactersCached } from '../../core/charactersCache.js';
import fs from 'fs';
import db from '#db';

export default {
  command: ['gp', 'groupinfo'],
  category: 'group',
  description: 'Ver la información del grupo.',
  run: async ({ msg, sock, usedPrefix, command, groupMetadata, participants }) => {
    try {
      const groupParticipants = Array.isArray(participants) ? participants : [];
      const groupName = groupMetadata?.subject || 'Grupo';
      const groupCreator = groupMetadata?.owner ? '@' + groupMetadata.owner.split('@')[0] : 'Desconocido';
      const groupAdmins = groupParticipants.filter(p => p.admin === 'admin' || p.admin === 'superadmin');
      const totalParticipants = groupParticipants.length;

      const chat = db.getChat(msg.chat) || {};
      const allChatUsers = db.getChatUser(msg.chat) || [];
      const usersMap = {};
      for (const user of allChatUsers) {
        usersMap[user.user_id] = user;
      }

      const botId = sock.user.id.split(':')[0] + '@s.whatsapp.net';
      const botSettings = db.getSettings(botId) || {};
      const botname = botSettings.botname || botSettings.namebot || 'Bot';
      const monedas = botSettings.currency || 'coins';

      let totalCoins = 0;
      let registeredUsersInGroup = 0;
      for (const participant of groupParticipants) {
        const fullId = participant.id;
        const user = fullId ? usersMap[fullId] : null;
        if (user) {
          registeredUsersInGroup++;
          totalCoins += Number(user.coins || 0) + Number(user.bank || 0);
        }
      }

      let totalCharacters = 0;
      try {
        const structure = await loadCharactersCached();
        const allCharacters = Object.values(structure).flatMap(s => (Array.isArray(s.characters) ? s.characters : []));
        totalCharacters = allCharacters.length;
      } catch {}

      let claimedCount = 0;
      for (const user of allChatUsers) {
        let chars = user.characters;
        if (chars && typeof chars === 'string') {
          try { chars = JSON.parse(chars); } catch { chars = []; }
        }
        if (Array.isArray(chars)) claimedCount += chars.length;
      }
      const claimRate = totalCharacters > 0 ? ((claimedCount / totalCharacters) * 100).toFixed(2) : '0.00';

      const settings = {
        bot: chat.isBanned ? '✘ Desactivado' : '✓ Activado',
        antilinks: chat.antilinks ? '✓ Activado' : '✘ Desactivado',
        antistatus: chat.antistatus ? '✓ Activado' : '✘ Desactivado',
        welcome: chat.welcome ? '✓ Activado' : '✘ Desactivado',
        goodbye: chat.goodbye ? '✓ Activado' : '✘ Desactivado',
        alerts: chat.alerts ? '✓ Activado' : '✘ Desactivado',
        gacha: chat.gacha ? '✓ Activado' : '✘ Desactivado',
        economy: chat.economy ? '✓ Activado' : '✘ Desactivado',
        nsfw: chat.nsfw ? '✓ Activado' : '✘ Desactivado',
        adminmode: chat.adminonly ? '✓ Activado' : '✘ Desactivado'
      };

      let message = `*「✿」Grupo ◢ ${groupName} ◤*\n\n`;
      message += `➪ *Creador ›* ${groupCreator}\n`;
      message += `♤ Admins › *${groupAdmins.length}*\n`;
      message += `❒ Usuarios › *${totalParticipants}*\n`;
      message += `ꕥ Registrados › *${registeredUsersInGroup}*\n`;
      message += `✿ Claims › *${claimedCount} (${claimRate}%)*\n`;
      message += `♡ Personajes › *${totalCharacters}*\n`;
      message += `⛁ Dinero › *${totalCoins.toLocaleString()} ${monedas}*\n\n`;
      message += `➪ *Configuraciones:*\n`;
      message += `✐ ${botname} › *${settings.bot}*\n`;
      message += `✐ AntiLinks › *${settings.antilinks}*\n`;
      message += `✐ AntiStatus › *${settings.antistatus}*\n`;
      message += `✐ Bienvenida › *${settings.welcome}*\n`;
      message += `✐ Despedida › *${settings.goodbye}*\n`;
      message += `✐ Alertas › *${settings.alerts}*\n`;
      message += `✐ Gacha › *${settings.gacha}*\n`;
      message += `✐ Economía › *${settings.economy}*\n`;
      message += `✐ Nsfw › *${settings.nsfw}*\n`;
      message += `✐ ModoAdmin › *${settings.adminmode}*`;

      const mentions = groupMetadata?.owner ? [groupMetadata.owner] : [];
      await sock.sendMessage(msg.chat, { text: message.trim(), mentions }, { quoted: msg });
    } catch (e) {
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};
