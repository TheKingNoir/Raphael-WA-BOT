import chalk from 'chalk';
import db from '#db';

const limpiarRolls = () => {
  try {
    const now = Date.now();
    const allChats = db.getChat() || [];

    for (const chat of allChats) {
      if (!chat.rolls) continue;

      let rolls = chat.rolls;
      if (typeof rolls === 'string') {
        try {
          rolls = JSON.parse(rolls);
        } catch {
          continue;
        }
      }
      if (!rolls || typeof rolls !== 'object' || Array.isArray(rolls)) continue;

      let cambios = false;
      for (const msgId of Object.keys(rolls)) {
        const roll = rolls[msgId];
        if (!roll || (roll.expiresAt && now > roll.expiresAt) || roll.claimed === true) {
          delete rolls[msgId];
          cambios = true;
        }
      }

      if (cambios) {
        db.setChat(chat.id, 'rolls', rolls);
      }
    }
  } catch (e) {
    console.log(chalk.gray(`[CLEAN ROLLS ERROR] → ${e.message}`));
  }
};

if (global.limpiarRollsInterval) clearInterval(global.limpiarRollsInterval);
global.limpiarRollsInterval = setInterval(limpiarRolls, 1800000);
if (typeof global.limpiarRollsInterval?.unref === 'function') global.limpiarRollsInterval.unref();
limpiarRolls();
