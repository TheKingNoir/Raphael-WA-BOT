import db from '#db';

function normalizeParticipant(jid, fallback) {
  if (!jid) return fallback;
  if (jid.endsWith('@lid')) return jid;
  if (/:\d+@/i.test(jid)) {
    const [user, rest] = jid.split(':');
    const domain = rest?.split('@')[1] || 's.whatsapp.net';
    return `${user}@${domain}`;
  }
  return jid;
}

export async function before({ msg, sock, groupMetadata, isAdmins, isBotAdmins, isOwner }) {
  if (!msg.isGroup) return;
  if (msg.isBot || msg.fromMe) return;
  if (!groupMetadata || !sock?.user?.id) return;
  const botId = sock.user.id.split(':')[0] + '@s.whatsapp.net';
  const botSettings = db.getSettings(botId) || {};
  const isSelf = botSettings.self ?? 0;
  if (isSelf) return;
  const chat = db.getChat(msg.chat) || {};
  const isEstado = msg.quoted?.groupStatusMentionMessage || msg.quoted?.type === 'groupStatusMentionMessage' || msg.message?.groupStatusMentionMessage || (msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.groupStatusMentionMessage);
  if (!isEstado || !chat?.antistatus || isAdmins || isOwner || !isBotAdmins) return;
  try {
    let deleteObj = null;
    if (msg.quoted && (msg.quoted.groupStatusMentionMessage || msg.quoted.type === 'groupStatusMentionMessage')) {
      const quotedKey = msg.quoted.key;
      const participantToUse = quotedKey.participantAlt || normalizeParticipant(quotedKey.participant, msg.sender);
      deleteObj = { remoteJid: msg.chat, fromMe: false, id: quotedKey.id, participant: participantToUse };
    } else if (msg.message?.groupStatusMentionMessage) {
      const participantToUse = msg.key.participantAlt || normalizeParticipant(msg.key.participant, msg.sender);
      deleteObj = { remoteJid: msg.chat, fromMe: false, id: msg.key.id, participant: participantToUse };
    } else if (msg.message?.extendedTextMessage?.contextInfo) {
      const contextInfo = msg.message.extendedTextMessage.contextInfo;
      if (contextInfo.quotedMessage?.groupStatusMentionMessage && contextInfo.stanzaId) {
        const participantToUse = normalizeParticipant(contextInfo.participant, msg.sender);
        deleteObj = { remoteJid: msg.chat, fromMe: false, id: contextInfo.stanzaId, participant: participantToUse };
      }
    }
    if (deleteObj) {
      await sock.sendMessage(msg.chat, { delete: deleteObj }).catch(err => console.error('Error al borrar status:', err));
      const currentParticipant = msg.key.participantAlt || normalizeParticipant(msg.key.participant, msg.sender);
      const currentDeleteObj = { remoteJid: msg.chat, fromMe: false, id: msg.key.id, participant: currentParticipant };
      if (currentDeleteObj.id !== deleteObj.id) {
        await sock.sendMessage(msg.chat, { delete: currentDeleteObj }).catch(err => console.error('Error al borrar comando actual:', err));
      }
    }
    const targetId = msg.sender;
    const user = db.getChatUser(msg.chat, targetId);
    let warnings = Array.isArray(user.warnings) ? user.warnings : [];
    const now = new Date();
    const timestamp = now.toLocaleString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    warnings.unshift({ reason: 'Anti-Status detectado', timestamp, by: botId });
    db.setChatUser(msg.chat, targetId, 'warnings', warnings);
    const total = warnings.length;
    const warnLimit = chat.warnLimit || 3;
    const expulsar = Boolean(chat.expulsar);
    const warningList = warnings.map((w, i) => {
      const index = total - i;
      return `\`#${index}\` » ${w.reason}\n> » Fecha: ${w.timestamp}`;
    }).join('\n');
    let message = `✐ Se ha añadido una advertencia automática a @${targetId.split('@')[0]} por *Anti-Status*.\n✿ Advertencias totales \`(${total})\`:\n\n${warningList}`;
    if (total >= warnLimit && expulsar) {
      try {
        await sock.groupParticipantsUpdate(msg.chat, [targetId], 'remove');
        db.setChatUser(msg.chat, targetId, 'warnings', []);
        message += `\n\n> ❖ El usuario alcanzó el límite de advertencias y fue expulsado del grupo.`;
      } catch {
        message += `\n\n> ❖ El usuario alcanzó el límite, pero no se pudo expulsar automáticamente.`;
      }
    } else if (total >= warnLimit && !expulsar) {
      message += `\n\n> ❖ El usuario ha alcanzado el límite de advertencias.`;
    }
    await sock.reply(msg.chat, message, msg, { mentions: [targetId] });
  } catch (error) {
    console.error('Error general en Anti-Estado:', error);
  }
}
