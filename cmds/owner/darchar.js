import { loadCharacters as loadCharactersCached } from '../../core/charactersCache.js';
import db from '#db';

function flattenCharacters(structure) {
  return Object.values(structure).flatMap(s => Array.isArray(s.characters) ? s.characters : []);
}

export default {
  command: ['darchar', 'darwaifu'],
  category: 'owner',
  description: 'Entregar un personaje libre a un usuario (owner).',
  isOwner: true,
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    try {
      const targetId = msg.mentionedJid?.[0] || msg.quoted?.sender || null;
      const characterName = args.join(' ').replace(/@\d+/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

      if (!targetId || !characterName) {
        return msg.reply(`✎ Debes mencionar o citar a un usuario y escribir el nombre del personaje.\n> Ejemplo: *${usedPrefix + command} @usuario Gojo Satoru*`);
      }

      const target = db.getChatUser(msg.chat, targetId);
      if (!target) {
        return msg.reply('「✎」 El usuario mencionado no está registrado en el bot.');
      }
      if (!Array.isArray(target.characters)) target.characters = [];

      const structure = await loadCharactersCached();
      const allCharacters = flattenCharacters(structure);

      const character =
        allCharacters.find(c => String(c.name).toLowerCase() === characterName) ||
        allCharacters.find(c => String(c.name).toLowerCase().includes(characterName));

      if (!character) {
        return msg.reply(`✘ No se encontró ningún personaje con el nombre *${characterName}*.`);
      }

      const charKey = `${msg.chat}__${character.id}`;
      let characterData = db.getCharacter(charKey);

      if (characterData?.user) {
        const ownerData = db.getUser(characterData.user);
        const ownerName = ownerData?.name || characterData.user.split('@')[0];
        return msg.reply(`✘ *${character.name}* ya está reclamado por *${ownerName}* en este grupo.`);
      }

      if (!characterData) {
        characterData = { name: character.name, value: Number(character.value || 0), votes: 0 };
      }

      characterData.name = character.name;
      characterData.user = targetId;
      characterData.claimedAt = Date.now();
      db.setCharacter(charKey, characterData);

      if (!target.characters.includes(character.id)) {
        target.characters.push(character.id);
        db.setChatUser(msg.chat, targetId, 'characters', target.characters);
      }

      const targetData = db.getUser(targetId);
      const targetName = targetData?.name || targetId.split('@')[0];

      await sock.sendMessage(
        msg.chat,
        {
          text: `✦ Se entregó a *${character.name}* a *@${targetId.split('@')[0]}* (${targetName}).`,
          mentions: [targetId]
        },
        { quoted: msg }
      );
    } catch (e) {
      return msg.reply(`✘ Error al ejecutar *${usedPrefix + command}*: ${e.message}`);
    }
  }
};
