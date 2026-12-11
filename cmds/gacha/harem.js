import { loadCharacters as loadCharactersCached } from '../../core/charactersCache.js';
import { promises as fs } from 'fs';
import db from '#db';

const charactersFilePath = './core/characters.json';

async function loadCharacters() {
  return await loadCharactersCached();
}

function flattenCharacters(structure) {
  return Object.values(structure).flatMap(s => Array.isArray(s.characters) ? s.characters : []);
}

export default {
  command: ['harem', 'waifus', 'claims'],
  category: 'gacha',
  description: 'Ver tus personajes reclamados.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    try {
      const chat = db.getChat(msg.chat);
      if (chat.adminonly || !chat.gacha) {
        return msg.reply(`ꕥ Los comandos de *Gacha* están desactivados en este grupo.\n\nUn *administrador* puede activarlos con el comando:\n» *${usedPrefix}gacha on*`);
      }

      const userId = msg.mentionedJid?.[0] || msg.quoted?.sender || msg.sender;
      const userGlobal = db.getUser(userId);
      const name = userGlobal?.name || userId.split('@')[0];
      const structure = await loadCharacters();
      const allCharacters = flattenCharacters(structure);
      const charMap = new Map(allCharacters.map(c => [String(c.id), c]));

      let ownedIDs = [];
      const userData = db.getChatUser(msg.chat, userId);
      if (userData && userData.characters) {
        if (typeof userData.characters === 'string') {
          try { userData.characters = JSON.parse(userData.characters); } catch { userData.characters = []; }
        }
        ownedIDs = Array.isArray(userData.characters) ? userData.characters : [];
      }

      if (ownedIDs.length === 0) {
        const isSelf = userId === msg.sender;
        const replyText = isSelf ? 'ꕥ No tienes personajes reclamados.' : `ꕥ *${name}* no tiene personajes reclamados.`;
        return sock.sendMessage(msg.chat, { text: replyText, mentions: [userId] }, { quoted: msg });
      }

      const resolveCharData = (id) => {
        const globalChar = db.getCharacter(id);
        const chatChar = db.getCharacter(msg.chat + '__' + id);
        const jsonRec = charMap.get(String(id));

        const gVal = Number(globalChar?.value) || 0;
        const cVal = Number(chatChar?.value) || 0;
        const jVal = Number(jsonRec?.value) || 0;
        const value = gVal > 0 ? gVal : (cVal > 0 ? cVal : jVal);

        const charName = jsonRec?.name || chatChar?.name || globalChar?.name || `ID:${id}`;
        return { id, name: charName, value };
      };

      const charactersWithValues = ownedIDs.map(resolveCharData);
      charactersWithValues.sort((a, b) => b.value - a.value);

      const pageArg = args.find(a => /^\d+$/.test(a));
      const page = pageArg ? parseInt(pageArg, 10) : 1;
      const perPage = 64;
      const totalPages = Math.ceil(charactersWithValues.length / perPage);
      if (page < 1 || page > totalPages) {
        return msg.reply(`❀ Página no válida. Hay un total de *${totalPages}* páginas.`);
      }

      const start = (page - 1) * perPage;
      const end = Math.min(start + perPage, charactersWithValues.length);
      let message = `✿ Personajes reclamados ✿\n`;
      message += `⌦ Usuario: *${name}*\n`;
      message += `♡ Personajes: *(${charactersWithValues.length})*\n\n`;

      for (let i = start; i < end; i++) {
        const { name: charName, value } = charactersWithValues[i];
        message += `» *${charName}* (*${value.toLocaleString()}*)\n`;
      }

      message += `\n⌦ _Página *${page}* de *${totalPages}*_`;
      if (page < totalPages) {
        const nameArgs = args.filter(arg => !/^\d+$/.test(arg)).join(' ').trim();
        const nextCmd = nameArgs ? `${usedPrefix}${command} ${nameArgs} ${page + 1}` : `${usedPrefix}${command} ${page + 1}`;
        message += `\n> Usa *${nextCmd}* para ver la siguiente página.`;
      }
      await sock.sendMessage(msg.chat, { text: message.trim(), mentions: [userId] }, { quoted: msg });
    } catch (e) {
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  },
};
