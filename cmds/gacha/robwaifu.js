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
  command: ['robwaifu', 'robarwaifu'],
  category: 'gacha',
  description: 'Robar un personaje a otro usuario.',
  run: async ({ msg, usedPrefix, command }) => {
    try {
      const chat = db.getChat(msg.chat);
      if (chat.adminonly || !chat.gacha) {
        return msg.reply(`ꕥ Los comandos de *Gacha* están desactivados en este grupo.\n\nUn *administrador* puede activarlos con el comando:\n» *${usedPrefix}gacha on*`);
      }

      const userData = db.getChatUser(msg.chat, msg.sender);
      if (!Array.isArray(userData.characters)) userData.characters = [];
      const now = Date.now();
      const cooldown = 3 * 60 * 60 * 1000;
      const nextAllowed = userData.lastrobwaifu || 0;

      if (nextAllowed > 0 && now < nextAllowed) {
        const timeLeft = Math.ceil((nextAllowed - now) / 1000);
        const h = Math.floor(timeLeft / 3600);
        const m_ = Math.floor((timeLeft % 3600) / 60);
        const s = timeLeft % 60;
        let timeText = '';
        if (h > 0) timeText += `${h} hora${h !== 1 ? 's' : ''} `;
        if (m_ > 0) timeText += `${m_} minuto${m_ !== 1 ? 's' : ''} `;
        if (s > 0 || timeText === '') timeText += `${s} segundo${s !== 1 ? 's' : ''}`;
        return msg.reply(`ꕥ Debes esperar ${timeText.trim()} para usar *${usedPrefix + command}* de nuevo.`);
      }

      const target = msg.mentionedJid?.[0] || msg.quoted?.sender || null;
      if (!target) return msg.reply('❀ Por favor, cita o menciona al usuario a quien quieras robarle una waifu.');

      const robberName = db.getUser(msg.sender)?.name?.trim() || msg.sender.split('@')[0];
      if (target === msg.sender) {
        return msg.reply(`ꕥ No puedes robarte a ti mismo, *${robberName}*.`);
      }

      const victim = db.getChatUser(msg.chat, target);
      const targetName = db.getUser(target)?.name?.trim() || target.split('@')[0];
      const lastCmd = victim?.lastCmd || 0;
      if (now - lastCmd < 3600000) {
        return msg.reply(`ꕥ *${targetName}* estuvo activo recientemente. Solo puedes robarle waifus si ha estado inactivo más de 1 hora.`);
      }

      if (!Array.isArray(victim.characters) || victim.characters.length === 0) {
        return msg.reply(`ꕥ *${targetName}* no tiene waifus que puedas robar.`);
      }

      const stealableCharacters = victim.characters.filter(id => id !== victim.favorite);
      if (stealableCharacters.length === 0) {
        return msg.reply(`ꕥ *${targetName}* solo tiene a su favorito protegido, no puedes robarlo.`);
      }

      if (!userData.robVictims || typeof userData.robVictims !== 'object') userData.robVictims = {};
      const last = userData.robVictims[target];
      if (last && now - last < 24 * 60 * 60 * 1000) {
        return msg.reply(`ꕥ Ya robaste a *${targetName}* hoy. Solo puedes robarle a alguien una vez cada 24 horas.`);
      }

      userData.lastrobwaifu = now + cooldown;
      db.setChatUser(msg.chat, msg.sender, 'lastrobwaifu', userData.lastrobwaifu);

      const success = Math.random() < 0.4;
      if (!success) {
        return msg.reply(`ꕥ El intento de robo ha fallado. *${targetName}* defendió a su waifu heroicamente.`);
      }

      userData.robVictims[target] = now;
      db.setChatUser(msg.chat, msg.sender, 'robVictims', userData.robVictims);

      const stolenId = stealableCharacters[Math.floor(Math.random() * stealableCharacters.length)];
      const charKey = msg.chat + '__' + stolenId;
      let characterData = db.getCharacter(charKey);
      if (!characterData || !characterData.name) {
        const structure = await loadCharacters();
        const allCharacters = flattenCharacters(structure);
        const jsonChar = allCharacters.find(c => String(c.id) === String(stolenId));
        characterData = {
          ...(characterData || {}),
          name: jsonChar?.name || `ID:${stolenId}`,
          value: characterData?.value || Number(jsonChar?.value) || 100,
          votes: characterData?.votes || 0
        };
      }

      characterData.user = msg.sender;
      characterData.claimedAt = now;
      db.setCharacter(charKey, characterData);

      victim.characters = victim.characters.filter(id => id !== stolenId);
      db.setChatUser(msg.chat, target, 'characters', victim.characters);

      if (!userData.characters.includes(stolenId)) {
        userData.characters.push(stolenId);
        db.setChatUser(msg.chat, msg.sender, 'characters', userData.characters);
      }

      if (chat.sales && chat.sales[stolenId]?.user === target) {
        delete chat.sales[stolenId];
        db.setChat(msg.chat, 'sales', chat.sales);
      }

      const charName = characterData.name || `ID:${stolenId}`;
      await msg.reply(`❀ *${robberName}* ha robado a *${charName}* del harem de *${targetName}*.`);
    } catch (e) {
      return msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  },
};
