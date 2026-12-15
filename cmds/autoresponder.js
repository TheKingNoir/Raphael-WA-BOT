import fs from 'fs';

const DB_FILE = './data/autoresponder.json';
const API_URL = 'http://127.0.0.1:3010/chat';
const API_KEY = 'raphael_ai_2026_secreto';
const CREATOR_NUM = '584125891414';
const ALLOWED_CATS = /(economy|gacha|downloads|profile)/i;
const cooldowns = new Map();

const cleanId = (id) => String(id || '').split('@')[0].split(':')[0];
const isOn = (chat) => { try { return !!JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))[chat]; } catch { return false; } };

export async function before({ msg, sock }) {
  if (!msg.isGroup || msg.isBot || msg.fromMe || !isOn(msg.chat)) return;

  const text = (msg.text || '').trim();
  if (!text || /^[!.#\/$][a-zA-Z0-9]/.test(text)) return;

  const botIds = [cleanId(sock.user?.id), cleanId(sock.user?.lid)].filter(Boolean);
  const ctx = msg.message?.extendedTextMessage?.contextInfo || msg.message?.imageMessage?.contextInfo || {};
  const mentions = [...(msg.mentionedJid || []), ...(ctx.mentionedJid || [])].map(cleanId);
  const quotedSender = cleanId(msg.quoted?.sender || ctx.participant);

  const isMentioned = mentions.some((id) => botIds.includes(id));
  const isReply = Boolean(msg.quoted?.fromMe || ((msg.quoted || ctx.quotedMessage) && botIds.includes(quotedSender)));
  if (!isMentioned && !isReply) return;

  const cleanText = text.replace(/@\d+/g, '').trim();
  if (!cleanText) return;

  const senderNum = cleanId(msg.sender);
  const isCreator = senderNum === CREATOR_NUM;

  const cdKey = `${msg.chat}:${senderNum}`;
  const now = Date.now();
  if (now - (cooldowns.get(cdKey) || 0) < 2500) return;
  cooldowns.set(cdKey, now);

  try {
    await sock.sendPresenceUpdate('composing', msg.chat);
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
      body: JSON.stringify({
        botId: 'raphael',
        chatId: msg.chat,
        isCreator,
        senderName: isCreator ? 'Ares Ølimpus Arcane' : (msg.pushName || 'Usuario'),
        text: cleanText
      })
    });
    const data = await res.json();
    if (data?.ok && data.reply) {
      let rawReply = String(data.reply).replace(/^\s*\[[^\]]+\]\s*:\s*/i, '').trim();

      // Extraer etiqueta [[CMD:comando args]] si la IA decidió ejecutar un comando
      const cmdMatch = rawReply.match(/\[\[CMD:([^\]]+)\]\]/i);
      const visibleReply = rawReply.replace(/\[\[CMD:[^\]]+\]\]/gi, '').trim();

      if (visibleReply) await msg.reply(visibleReply);

      if (cmdMatch && cmdMatch[1]) {
        const parts = cmdMatch[1].trim().split(/\s+/);
        const command = parts.shift().replace(/^[!.#/$]/, '').toLowerCase();
        const args = parts;
        const cmdData = global.comandos?.get(command);

        if (
          cmdData &&
          !cmdData.isOwner &&
          !cmdData.isAdmin &&
          (ALLOWED_CATS.test(cmdData.category || '') || ALLOWED_CATS.test(cmdData.pluginKey || ''))
        ) {
          console.log(`[Autoresponder CMD] Ejecutando !${command} ${args.join(' ')}`);
          const execMsg = Object.create(msg);
          execMsg.mentionedJid = (msg.mentionedJid || []).filter((j) => !botIds.includes(cleanId(j)));
          if (msg.quoted && (msg.quoted.fromMe || botIds.includes(cleanId(msg.quoted.sender)))) {
            execMsg.quoted = null;
          }
          await cmdData.run({
            msg: execMsg,
            sock,
            args,
            usedPrefix: '!',
            command,
            text: args.join(' ')
          }).catch(err => console.error(`[Autoresponder CMD Error !${command}]:`, err?.message || err));
        }
      }
    }
  } catch (e) {
    console.error('[Autoresponder]:', e?.message || e);
  } finally {
    await sock.sendPresenceUpdate('paused', msg.chat).catch(() => {});
  }
}

setTimeout(() => {
  try {
    if (!global.comandos?.size) return;
    const byPlugin = new Map();
    for (const [name, data] of global.comandos.entries()) {
      const k = data.pluginKey || name;
      if (!byPlugin.has(k)) {
        byPlugin.set(k, {
          cmds: [],
          desc: data.description || '',
          cat: data.category || '',
          pluginKey: data.pluginKey || '',
          isOwner: data.isOwner,
          isAdmin: data.isAdmin
        });
      }
      byPlugin.get(k).cmds.push(name);
    }

    const todos = [], admins = [], owners = [], execList = [];
    for (const item of byPlugin.values()) {
      const mainCmd = item.cmds[0];
      const entry = `!${mainCmd}${item.desc ? ` (${item.desc})` : ''}`;
      if (item.isOwner) owners.push(entry);
      else if (item.isAdmin) admins.push(entry);
      else {
        todos.push(entry);
        if (ALLOWED_CATS.test(item.cat) || ALLOWED_CATS.test(item.pluginKey)) {
          execList.push(`${mainCmd}${item.desc ? ` (${item.desc})` : ''}`);
        }
      }
    }

    fs.writeFileSync('/root/raphael-ai-api/commands_list.txt', [
      'COMANDOS PARA TODOS: ' + todos.join(', '),
      'COMANDOS SOLO ADMINS: ' + admins.join(', '),
      'COMANDOS SOLO OWNER (CREADOR): ' + owners.join(', ')
    ].join('\n'), 'utf8');

    fs.writeFileSync('/root/raphael-ai-api/exec_commands.txt', execList.join(', '), 'utf8');
    console.log(`[Autoresponder] Exportados ${byPlugin.size} comandos (${execList.length} ejecutables por IA).`);
  } catch (e) {
    console.error('[Autoresponder] Error exportando comandos:', e.message);
  }
}, 8000);
