import fs from 'fs';

const SUB_AI_FILE = './data/subbot_ai.json';
const API_URL = 'http://127.0.0.1:3010';
const API_KEY = 'raphael_ai_2026_secreto';
const CREATOR_NUM = '584125891414';

const cleanId = (id) => String(id || '').split('@')[0].split(':')[0];
const loadSubAI = () => {
  try {
    const d = JSON.parse(fs.readFileSync(SUB_AI_FILE, 'utf8'));
    return { disabled: d.disabled || {}, profiles: d.profiles || {} };
  } catch { return { disabled: {}, profiles: {} }; }
};
const saveSubAI = (d) => fs.writeFileSync(SUB_AI_FILE, JSON.stringify(d, null, 2));

export default {
  command: ['setia', 'resetia'],
  category: 'subbot',
  description: 'Personaliza el nombre y personalidad IA de un sub-bot.',
  run: async ({ msg, sock, command, args }) => {
    if (!sock?.isSubBot) {
      return msg.reply('⚙️ Este comando solo funciona en sub-bots. La personalidad de Raphael principal es fija.');
    }

    const subNum = String(sock.subbotNumber || cleanId(sock.user?.id) || '').replace(/\D/g, '');
    const botIds = [subNum, cleanId(sock.user?.id), cleanId(sock.user?.lid)].filter(Boolean);
    const senderNum = cleanId(msg.sender);
    const altNum = cleanId(msg.key?.participantAlt);
    const isCreator = senderNum === CREATOR_NUM || altNum === CREATOR_NUM;
    const isAllowed = msg.fromMe || isCreator || botIds.includes(senderNum) || (altNum && botIds.includes(altNum));

    if (!isAllowed) return msg.reply('⛔ Solo el dueño de este sub-bot o el creador puede personalizar su IA.');

    const subAi = loadSubAI();
    if (subAi.disabled[subNum] && !isCreator) {
      return msg.reply('⛔ El autoresponder IA está deshabilitado para este sub-bot.');
    }

    const cmd = String(command || '').toLowerCase();
    const resetMem = () => fetch(`${API_URL}/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
      body: JSON.stringify({ botId: 'sub_' + subNum, chatId: msg.chat })
    }).catch(() => {});

    if (cmd === 'resetia') {
      delete subAi.profiles[subNum];
      saveSubAI(subAi);
      await resetMem();
      return msg.reply('✅ IA del sub-bot restablecida a *RAPHAEL IA 2.0*.');
    }

    const raw = (Array.isArray(args) ? args.join(' ') : '').trim();
    if (!raw) {
      const cur = subAi.profiles[subNum];
      return msg.reply(
        `🤖 *Personalización IA del Sub-Bot*\n` +
        `• *Nombre actual:* ${cur?.name || 'RAPHAEL'}\n` +
        `• *Prompt:* ${cur?.prompt || '(Base de Raphael)'}\n\n` +
        `*Uso:*\n• !setia Nombre | Personalidad\n• !setia Nombre _(solo cambia nombre y marco)_\n• !resetia _(vuelve a Raphael)_`
      );
    }

    const sep = raw.indexOf('|');
    const name = (sep >= 0 ? raw.slice(0, sep) : raw).trim().slice(0, 30);
    const prompt = (sep >= 0 ? raw.slice(sep + 1) : (subAi.profiles[subNum]?.prompt || '')).trim().slice(0, 500);
    if (!name) return msg.reply('⚠️ Escribe un nombre válido. Ej:\n*!setia Kurumi | Eres Kurumi, elegante, burlona y directa.*');

    subAi.profiles[subNum] = { name, prompt };
    saveSubAI(subAi);
    await resetMem();
    return msg.reply(`✅ *IA del sub-bot actualizada*\n• *Marco/Nombre:* ${name}\n• *Personalidad:* ${prompt || '(Base de Raphael)'}`);
  }
};
