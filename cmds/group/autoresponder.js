import fs from 'fs';

const DB_FILE = './data/autoresponder.json';
const API_URL = 'http://127.0.0.1:3010';
const API_KEY = 'raphael_ai_2026_secreto';

const loadDB = () => { try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { return {}; } };
const saveDB = (d) => fs.writeFileSync(DB_FILE, JSON.stringify(d, null, 2));

export default {
  command: ['autoresponder', 'iaauto'],
  category: 'group',
  description: 'Activa o configura el autoresponder IA del grupo.',
  isAdmin: true,
  run: async ({ msg, args }) => {
    const data = loadDB();
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'on') {
      data[msg.chat] = true; saveDB(data);
      return msg.reply('🤖 *Autoresponder IA activado.*\nMencióname o responde a mis mensajes para hablar conmigo.');
    }
    if (sub === 'off') {
      data[msg.chat] = false; saveDB(data);
      return msg.reply('💤 *Autoresponder IA desactivado* en este grupo.');
    }
    if (sub === 'reset') {
      await fetch(`${API_URL}/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
        body: JSON.stringify({ botId: 'raphael', chatId: msg.chat })
      }).catch(() => {});
      return msg.reply('🧹 *Memoria del grupo reiniciada.*');
    }
    if (sub === 'prompt') {
      const nuevo = args.slice(1).join(' ').trim();
      if (!nuevo) return msg.reply('Escribe la personalidad. Ej: *autoresponder prompt Eres un pirata sarcástico*');
      await fetch(`${API_URL}/prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
        body: JSON.stringify({ botId: 'raphael', chatId: msg.chat, prompt: nuevo })
      }).catch(() => {});
      return msg.reply(`🎭 *Personalidad actualizada:*\n_${nuevo}_`);
    }

    const estado = data[msg.chat] ? '✅ Activado' : '❌ Desactivado';
    return msg.reply(`🤖 *Autoresponder IA*\n• Estado: ${estado}\n\n*Uso:*\n• autoresponder on / off\n• autoresponder prompt <texto>\n• autoresponder reset`);
  }
};
