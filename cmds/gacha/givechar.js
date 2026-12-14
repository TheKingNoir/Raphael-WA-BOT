import { findCharacterSmart } from '../../core/gachaSearch.js';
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
  command: ['givechar', 'givewaifu', 'regalar'],
  category: 'gacha',
  description: 'Regalar un personaje a otro usuario.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    try {
      const chat = db.getChat(msg.chat);
      if (chat.adminonly || !chat.gacha) {
        return msg.reply(`ꕥ Los comandos de *Gacha* están desactivados en este grupo.\n\nUn *administrador* puede activarlos con el comando:\n» *${usedPrefix}gacha on*`);
      }
      if (!args.length) {
        return msg.reply('❀ Debes escribir el nombre del personaje y citar o mencionar al usuario que lo recibirá.');
      }

      const targetId = msg.mentionedJid?.[0] || msg.quoted?.sender || null;
      if (!targetId) return msg.reply('❀ Debes mencionar o citar el mensaje del destinatario.');
      if (targetId === msg.sender) return msg.reply('ꕥ No puedes regalarte un personaje a ti mismo.');

      const sender = db.getChatUser(msg.chat, msg.sender);
      const target = db.getChatUser(msg.chat, targetId);
      if (!target) {
        return msg.reply('「✎」 El usuario mencionado no está registrado en el bot.');
      }
      if (!Array.isArray(sender.characters)) sender.characters = [];
      if (!Array.isArray(target.characters)) target.characters = [];

      const characterName = args.join(' ').replace(/@\d+/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!characterName) {
        return msg.reply('❀ Debes especificar el nombre del personaje que deseas regalar.');
      }

      const structure = await loadCharacters();
      const allCharacters = flattenCharacters(structure);
      const character = findCharacterSmart(allCharacters, characterName, { strict: true });
      if (!character) {
        return msg.reply(`ꕥ No se encontró el personaje *${characterName}*.`);
      }
      if (!sender.characters.includes(character.id)) {
        return msg.reply(`ꕥ *${character.name}* no está reclamado por ti.`);
      }

      const charKey = msg.chat + '__' + character.id;
      let characterData = db.getCharacter(charKey);
      if (!characterData) {
        characterData = { name: character.name, value: Number(character.value || 0), votes: 0 };
      }
      characterData.name = character.name;
      characterData.user = targetId;
      characterData.claimedAt = Date.now();
      db.setCharacter(charKey, characterData);

      sender.characters = sender.characters.filter(id => id !== character.id);
      db.setChatUser(msg.chat, msg.sender, 'characters', sender.characters);

      if (!target.characters.includes(character.id)) {
        target.characters.push(character.id);
        db.setChatUser(msg.chat, targetId, 'characters', target.characters);
      }

      if (sender.favorite === character.id) {
        db.setChatUser(msg.chat, msg.sender, 'favorite', '');
        db.setUser(msg.sender, 'favorite', '');
      }

      if (chat.sales && chat.sales[character.id]?.user === msg.sender) {
        delete chat.sales[character.id];
        db.setChat(msg.chat, 'sales', chat.sales);
      }

      const senderName = db.getUser(msg.sender)?.name?.trim() || msg.sender.split('@')[0];
      const receiverName = db.getUser(targetId)?.name?.trim() || targetId.split('@')[0];
      await sock.reply(msg.chat, `❀ *${character.name}* ha sido regalado a *${receiverName}* por *${senderName}*.`, msg, { mentions: [targetId] });
    } catch (e) {
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  },
};
