import fs from 'fs';

const DB_FILE = './data/autoresponder.json';
const API_URL = 'http://127.0.0.1:3010/chat';
const API_KEY = 'raphael_ai_2026_secreto';
const cooldowns = new Map();

const cleanId = (id) => String(id || '').split('@')[0].split(':')[0];
const isOn = (chat) => { try { return !!JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))[chat]; } catch { return false; } };

export async function before({ msg, sock, isOwner }) {
  if (!msg.isGroup || msg.isBot || msg.fromMe || !isOn(msg.chat)) return;

  const text = (msg.text || '').trim();
  if (!text || /^[!.#/$]/.test(text)) return;

  const botIds = [cleanId(sock.user?.id), cleanId(sock.user?.lid)].filter(Boolean);
  const ctx = msg.message?.extendedTextMessage?.contextInfo || msg.message?.imageMessage?.contextInfo || {};
  const mentions = [...(msg.mentionedJid || []), ...(ctx.mentionedJid || [])].map(cleanId);
  const quotedSender = cleanId(msg.quoted?.sender || ctx.participant);

  const isMentioned = mentions.some((id) => botIds.includes(id));
  const isReply = Boolean(msg.quoted?.fromMe || ((msg.quoted || ctx.quotedMessage) && botIds.includes(quotedSender)));
  if (!isMentioned && !isReply) return;

  const cleanText = text.replace(/@\d+/g, '').trim();
  if (!cleanText) return;

  const now = Date.now();
  if (now - (cooldowns.get(msg.chat) || 0) < 2500) return;
  cooldowns.set(msg.chat, now);

  try {
    await sock.sendPresenceUpdate('composing', msg.chat);
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
      body: JSON.stringify({ botId: 'raphael', chatId: msg.chat, senderName: isOwner ? 'Ares Ølimpus Arcane (tu creador)' : (msg.pushName || 'Usuario'), text: cleanText })
    });
    const data = await res.json();
    if (data?.ok && data.reply) await msg.reply(data.reply);
  } catch (e) {
    console.error('[Autoresponder]:', e?.message || e);
  } finally {
    await sock.sendPresenceUpdate('paused', msg.chat).catch(() => {});
  }
}
