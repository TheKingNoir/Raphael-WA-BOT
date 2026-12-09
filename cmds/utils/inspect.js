import { getUrlFromDirectPath } from 'baileys';
import _ from 'lodash';

function formatParticipants(participants) {
  if (!participants || !participants.length) return 'No encontrado';
  return participants
    .map((user, i) => `${i + 1}. @${user.id?.split('@')[0]}${user.admin === 'superadmin' ? ' (superadmin)' : user.admin === 'admin' ? ' (admin)' : ''}`)
    .join('\n');
}

export default {
  command: ['inspect', 'inspeccionar'],
  category: 'utils',
  description: 'Ver información de grupos y canales de WhatsApp.',
  run: async ({ msg, sock, usedPrefix, command, text }) => {
    if (!text) {
      return sock.reply(msg.chat, '《✧》 Por favor, ingrese el enlace de grupo/comunidad o canal.', msg);
    }

    const channelCode = text.match(/(?:https?:\/\/)?(?:www\.)?(?:chat\.|wa\.)?whatsapp\.com\/channel\/([0-9A-Za-z]{20,26})/i)?.[1];
    const inviteCode = !channelCode
      ? text.match(/(?:https?:\/\/)?(?:www\.)?(?:chat\.|wa\.)?whatsapp\.com\/(?:invite\/|joinchat\/)?([0-9A-Za-z]{20,26})/i)?.[1]
      : null;

    if (inviteCode) {
      try {
        const groupData = await sock.groupGetInviteInfo(inviteCode);
        const { id, subject, subjectOwner, subjectTime, size, creation, owner, desc, descId, linkedParent, announce, isCommunity, isCommunityAnnounce, joinApprovalMode } = groupData;
        let nameCommunity = '';
        if (linkedParent) {
          const linkedGroupMeta = await sock.groupMetadata(linkedParent).catch(() => null);
          nameCommunity = linkedGroupMeta ? '`Nombre:` ' + linkedGroupMeta.subject : '';
        }
        const pp = await sock.profilePictureUrl(id, 'image').catch(() => null);
        const info = (`\`☆ ⊹ ꕤ INFORMACIÓN DEL GRUPO ꕤ ⊹ ☆\`\n\n` +
          `𑁍ࠬܓ *Nombre* › ${subject || 'No encontrado'}\n` +
          `𑁍ࠬܓ *Creado por* › ${owner ? `@${owner.split('@')[0]}` : 'No encontrado'} ${creation ? `el ${formatDate(creation)}` : '(Fecha no encontrada)'}\n` +
          `𑁍ࠬܓ *Nombre cambiado por* › ${subjectOwner ? `@${subjectOwner.split('@')[0]}` : 'No encontrado'} ${subjectTime ? `el ${formatDate(subjectTime)}` : '(Fecha no encontrada)'}\n` +
          `𑁍ࠬܓ *Destacados total* › ${size || 'Cantidad no encontrada'}\n` +
          `\n\`☆ ⊹ ꕤ DESCRIPCIÓN ꕤ ⊹ ☆\`\n\n` +
          `${desc || 'No encontrada'}\n\n` +
          `𑁍ࠬܓ *ID de la descripción* › ${descId || 'No encontrado'}\n` +
          `\n\`☆ ⊹ ꕤ MIEMBROS DESTACADOS ꕤ ⊹ ☆\`\n\n` +
          `𑁍ࠬܓ *Miembros* › \n${formatParticipants(groupData.participants)}\n` +
          `\n\`☆ ⊹ ꕤ INFORMACIÓN AVANZADA ꕤ ⊹ ☆\`\n\n` +
          `𑁍ࠬܓ *Comunidad vinculada al grupo* › ${linkedParent ? '`Id:` ' + linkedParent + (nameCommunity ? '\n' + nameCommunity : '') : isCommunity ? 'Este grupo es una comunidad' : 'No pertenece a ninguna comunidad'}\n` +
          `𑁍ࠬܓ *Anuncios* › ${announce ? 'Sí' : 'No'}\n` +
          `𑁍ࠬܓ *¿Es comunidad?* › ${isCommunity ? 'Sí' : 'No'}\n` +
          `𑁍ࠬܓ *¿Es anuncio de comunidad?* › ${isCommunityAnnounce ? 'Sí' : 'No'}\n` +
          `𑁍ࠬܓ *Tiene aprobación de miembros* › ${joinApprovalMode ? 'Sí' : 'No'}\n` +
          `\n\`☆ ⊹ ꕤ DATOS TÉCNICOS ꕤ ⊹ ☆\`\n\n` +
          `𑁍ࠬܓ *ID* › \`${id || 'No encontrado'}\`\n` +
          `𑁍ࠬܓ *Imagen del grupo* › ${pp || 'No se pudo obtener'}\n`).trim();

        const mentions = (groupData.participants || [])
          .filter(p => p?.id && (p.admin === 'admin' || p.admin === 'superadmin' || p.id === owner))
          .map(p => p.id)
          .filter(jid => typeof jid === 'string' && jid.includes('@'));

        return sock.sendMessage(msg.chat, { text: info, mentions, contextInfo: { mentionedJid: mentions } }, { quoted: msg });
      } catch {
        return msg.reply('《✧》 Grupo no encontrado o enlace inválido.');
      }
    }

    if (!channelCode) {
      return sock.reply(msg.chat, '《✧》 Verifique que sea un enlace válido de grupo o canal de WhatsApp.', msg);
    }

    try {
      const newsletterInfo = await sock.newsletterMetadata('invite', channelCode).catch(() => null);
      if (!newsletterInfo) {
        return sock.reply(msg.chat, '《✧》 No se encontró información del canal. Verifique que el enlace sea correcto.', msg);
      }
      const caption = `\`☆ ⊹ ꕤ INSPECTOR DE ENLACES DE CANALES ꕤ ⊹ ☆\`\n\n` + processObject(newsletterInfo, '', newsletterInfo?.preview);
      const parsedMentions = await sock.parseMention(caption).catch(() => []);
      const mentions = Array.isArray(parsedMentions) ? parsedMentions : [];
      await sock.sendMessage(msg.chat, { text: caption, mentions, contextInfo: { mentionedJid: mentions } }, { quoted: msg });
      if (newsletterInfo.id) {
        await sock.sendMessage(msg.chat, { text: newsletterInfo.id });
      }
    } catch (e) {
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};

function formatDate(n, locale = 'es', includeTime = true) {
  let num = Number(n);
  if (!Number.isFinite(num)) return 'Fecha no válida';
  if (num < 1e11) num = Math.floor(num * 1000);
  const date = new Date(num);
  if (isNaN(date.getTime())) return 'Fecha no válida';
  const formattedDate = date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
  if (!includeTime) return formattedDate;
  const h = date.getHours();
  const hours = String(h).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  const period = h < 12 ? 'AM' : 'PM';
  return `${formattedDate}, ${hours}:${minutes}:${seconds} ${period}`;
}

function newsletterKey(key) {
  return _.startCase(key.replace(/_/g, ' '))
    .replace('Id', 'Identificador')
    .replace('State', 'Estado')
    .replace('Creation Time', 'Fecha de creación')
    .replace('Name Time', 'Fecha de modificación del nombre')
    .replace('Name', 'Nombre')
    .replace('Description Time', 'Fecha de modificación de la descripción')
    .replace('Description', 'Descripción')
    .replace('Invite', 'Invitación')
    .replace('Handle', 'Alias')
    .replace('Picture', 'Imagen')
    .replace('Preview', 'Vista previa')
    .replace('Reaction Codes', 'Reacciones')
    .replace('Subscribers', 'Suscriptores')
    .replace('Verification', 'Verificación')
    .replace('Viewer Metadata', 'Datos avanzados');
}

function formatValue(key, value, preview) {
  switch (key) {
    case 'subscribers':
      return value ? value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') : 'No hay suscriptores';
    case 'creation_time':
    case 'nameTime':
    case 'descriptionTime':
      return formatDate(value);
    case 'description':
    case 'name':
      return value || 'No hay información disponible';
    case 'state':
      switch (value) {
        case 'ACTIVE': return 'Activo';
        case 'GEOSUSPENDED': return 'Suspendido por región';
        case 'SUSPENDED': return 'Suspendido';
        default: return 'Desconocido';
      }
    case 'reaction_codes':
      switch (value) {
        case 'ALL': return 'Todas las reacciones permitidas';
        case 'BASIC': return 'Reacciones básicas permitidas';
        case 'NONE': return 'No se permiten reacciones';
        default: return 'Desconocido';
      }
    case 'verification':
      switch (value) {
        case 'VERIFIED': return 'Verificado';
        case 'UNVERIFIED': return 'No verificado';
        default: return 'Desconocido';
      }
    case 'mute':
      switch (value) {
        case 'ON': return 'Silenciado';
        case 'OFF': return 'No silenciado';
        case 'UNDEFINED': return 'Sin definir';
        default: return 'Desconocido';
      }
    case 'view_role':
      switch (value) {
        case 'ADMIN': return 'Administrador';
        case 'OWNER': return 'Propietario';
        case 'SUBSCRIBER': return 'Suscriptor';
        case 'GUEST': return 'Invitado';
        default: return 'Desconocido';
      }
    case 'picture':
      return preview ? getUrlFromDirectPath(preview) : 'No hay imagen disponible';
    default:
      return value !== null && value !== undefined ? value.toString() : 'No hay información disponible';
  }
}

function processObject(obj, prefix = '', preview) {
  let caption = '';
  Object.keys(obj).forEach(key => {
    const value = obj[key];
    if (typeof value === 'object' && value !== null) {
      if (Object.keys(value).length > 0) {
        const sectionName = newsletterKey(prefix + key);
        caption += `\n\`☆ ⊹ ꕤ ${sectionName.toUpperCase()} ꕤ ⊹ ☆\`\n\n`;
        caption += processObject(value, `${prefix}${key}_`, preview);
      }
    } else {
      const shortKey = prefix ? prefix.split('_').pop() + '_' + key : key;
      const displayValue = formatValue(shortKey, value, preview);
      const translatedKey = newsletterKey(shortKey);
      caption += `𑁍ࠬܓ *${translatedKey}* › ${displayValue}\n`;
    }
  });
  return caption;
}
