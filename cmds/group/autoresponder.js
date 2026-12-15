import fs from 'fs';

const DB_FILE = './data/autoresponder.json';
const SUB_AI_FILE = './data/subbot_ai.json';
const API_URL = 'http://127.0.0.1:3010';
const API_KEY = 'raphael_ai_2026_secreto';
const CREATOR_NUM = '584125891414';

const cleanId = (id) => String(id || '').split('@')[0].split(':')[0];
const loadDB = () => { try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { return {}; } };
const saveDB = (d) => fs.writeFileSync(DB_FILE, JSON.stringify(d, null, 2));
const loadSubAI = () => {
  try {
    const d = JSON.parse(fs.readFileSync(SUB_AI_FILE, 'utf8'));
    return { disabled: d.disabled || {}, profiles: d.profiles || {} };
  } catch { return { disabled: {}, profiles: {} }; }
};
const saveSubAI = (d) => fs.writeFileSync(SUB_AI_FILE, JSON.stringify(d, null, 2));

export default {
  command: ['autoresponder', 'iaauto'],
  category: 'group',
  description: 'Activa o configura el autoresponder IA del grupo.',
  isAdmin: true,
  run: async ({ msg, sock, args }) => {
    const senderNum = cleanId(msg.sender);
    const altNum = cleanId(msg.key?.participantAlt);
    const isOwner = senderNum === CREATOR_NUM || altNum === CREATOR_NUM;
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'disable' || sub === 'enable') {
      if (!isOwner) return msg.reply('⛔ Solo el creador puede bloquear o desbloquear sub-bots.');
      const mJid = msg.mentionedJid?.[0];
      let target = '';
      if (mJid?.endsWith('@lid')) {
        try {
          const meta = await sock.groupMetadata(msg.chat);
          const u = (meta?.participants || []).find((p) => p.id === mJid || p.lid === mJid);
          if (u?.phoneNumber) target = cleanId(u.phoneNumber);
        } catch {}
      } else if (mJid) {
        target = cleanId(mJid);
      }
      target = (target || args.slice(1).join('')).replace(/\D/g, '');
      if (target.length < 7) return msg.reply(`⚠️ Uso: *!autoresponder ${sub} <número>*\nEj: !autoresponder ${sub} 522383883575`);
      const subAi = loadSubAI();
      if (sub === 'disable') subAi.disabled[target] = true;
      else delete subAi.disabled[target];
      saveSubAI(subAi);
      return msg.reply(sub === 'disable'
        ? `⛔ Autoresponder IA *deshabilitado* para el sub-bot *${target}*.`
        : `✅ Autoresponder IA *habilitado* para el sub-bot *${target}*.`);
    }

    if (sub === 'list') {
      if (!isOwner) return msg.reply('⛔ Solo el creador puede consultar los sub-bots bloqueados.');
      const list = Object.keys(loadSubAI().disabled);
      return msg.reply(list.length
        ? `⛔ *Sub-bots con IA bloqueada (${list.length}):*\n` + list.map((n) => `• ${n}`).join('\n')
        : '✅ No hay sub-bots bloqueados actualmente.');
    }

    const subNum = sock?.isSubBot ? String(sock.subbotNumber || cleanId(sock.user?.id) || '').replace(/\D/g, '') : '';
    if (sock?.isSubBot && loadSubAI().disabled[subNum]) {
      return msg.reply('⛔ El autoresponder IA está deshabilitado para este sub-bot por el creador.');
    }

    const data = loadDB();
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
        body: JSON.stringify({ botId: sock?.isSubBot ? ('sub_' + subNum) : 'raphael', chatId: msg.chat })
      }).catch(() => {});
      return msg.reply('🧹 *Memoria del grupo reiniciada.*');
    }

    const estado = data[msg.chat] ? '✅ Activado' : '❌ Desactivado';
    let help = `🤖 *Autoresponder IA*\nEstado: ${estado}\n\n*Uso:*\n• autoresponder on / off\n• autoresponder reset`;
    if (sock?.isSubBot) help += `\n• setia Nombre | Personalidad\n• resetia`;
    if (isOwner) help += `\n• autoresponder disable <número>\n• autoresponder enable <número>\n• autoresponder list`;
    return msg.reply(help);
  }
};
