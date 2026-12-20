import { textToVoiceNote } from '../core/tts.js';
const voiceModeUsers = new Set();
import fs from 'fs';

const DB_FILE = './data/autoresponder.json';
const API_URL = 'http://127.0.0.1:3010/chat';
const API_KEY = 'raphael_ai_2026_secreto';
const CREATOR_NUM = '584125891414';
const ALLOWED_CATS = /(economy|gacha|downloads|profile|ia-imagen)/i;
const cooldowns = new Map();
const NAMES_FILE = './data/names_cache.json';
const namesCache = (() => { try { return JSON.parse(fs.readFileSync(NAMES_FILE, 'utf8')); } catch { return {}; } })();
let saveNamesTimer = null;
const JIDS_FILE = './data/jids_cache.json';
const jidsCache = (() => { try { return JSON.parse(fs.readFileSync(JIDS_FILE, 'utf8')); } catch { return {}; } })();
const rememberName = (id, name) => {
  const raw = String(id || ''), cid = cleanId(raw), n = String(name || '').trim();
  let ch = false;
  if (cid && raw.includes('@') && jidsCache[cid] !== raw) { jidsCache[cid] = raw; ch = true; }
  if (cid && n && namesCache[cid] !== n) { namesCache[cid] = n; ch = true; }
  if (!ch || saveNamesTimer) return;
  saveNamesTimer = setTimeout(() => {
    saveNamesTimer = null;
    try { fs.writeFileSync(NAMES_FILE, JSON.stringify(namesCache, null, 2)); } catch {}
    try { fs.writeFileSync(JIDS_FILE, JSON.stringify(jidsCache, null, 2)); } catch {}
  }, 5000);
};

const cleanId = (id) => String(id || '').split('@')[0].split(':')[0];
const isOn = (chat) => { try { return !!JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))[chat]; } catch { return false; } };

const SUB_AI_FILE = './data/subbot_ai.json';
const loadSubAI = () => { try { return JSON.parse(fs.readFileSync(SUB_AI_FILE, 'utf8')); } catch { return { disabled: {}, profiles: {} }; } };

export async function before({ msg, sock }) {
  if (!msg.isGroup || msg.isBot || msg.fromMe) return;
  const senderNum = cleanId(msg.sender);
  rememberName(msg.sender, msg.pushName || '');
  if (msg.key?.participantAlt) rememberName(msg.key.participantAlt, msg.pushName || '');
  if (!isOn(msg.chat)) return;
  const subNum = sock.isSubBot ? String(sock.subbotNumber || cleanId(sock.user?.id) || '').replace(/\D/g, '') : '';
  const subAi = sock.isSubBot ? loadSubAI() : null;
  if (sock.isSubBot && subAi?.disabled?.[subNum]) return;
  const subProfile = sock.isSubBot ? (subAi?.profiles?.[subNum] || null) : null;

  const _audioNode = msg.message?.audioMessage || msg.message?.ephemeralMessage?.message?.audioMessage || (msg.type === 'audioMessage' ? msg.content : null);
  const isAudioMsg = Boolean(_audioNode);
  let text = (msg.text || '').trim();
  if ((!text && !isAudioMsg) || (text && /^[!.#\/$][a-zA-Z0-9]/.test(text))) return;

  const botIds = [cleanId(sock.user?.id), cleanId(sock.user?.lid)].filter(Boolean);
  const ctx = msg.message?.extendedTextMessage?.contextInfo || msg.message?.imageMessage?.contextInfo || _audioNode?.contextInfo || {};
  const rawMentions = [...(msg.mentionedJid || []), ...(ctx.mentionedJid || [])].filter(Boolean);
  const mentions = rawMentions.map(cleanId);
  const turnJids = new Map();
  if (String(msg.sender || '').includes('@')) turnJids.set(senderNum, msg.sender);
  for (const j of rawMentions) if (String(j).includes('@')) turnJids.set(cleanId(j), j);
  const rq = msg.quoted?.sender || ctx.participant;
  if (String(rq || '').includes('@')) turnJids.set(cleanId(rq), rq);
  const quotedSender = cleanId(msg.quoted?.sender || ctx.participant);

  const isMentioned = mentions.some((id) => botIds.includes(id));
  const isReply = Boolean(msg.quoted?.fromMe || ((msg.quoted || ctx.quotedMessage) && botIds.includes(quotedSender)));
  if (!isMentioned && !isReply) return;

  if (isAudioMsg && !text) {
    try {
      const audioBuf = msg.download ? await msg.download() : await sock.downloadMediaMessage(msg);
      if (!audioBuf || !audioBuf.length) return;
      const trRes = await fetch('http://127.0.0.1:3010/transcribir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
        body: JSON.stringify({ audio: audioBuf.toString('base64') })
      });
      const trJson = await trRes.json().catch(() => null);
      if (!trRes.ok || !trJson?.text) { console.error('[Autoresponder STT Resp]:', trRes.status, trJson); return; }
      text = trJson.text.trim();
      console.log('[Autoresponder STT OK]:', text);
    } catch (e) {
      console.error('[Autoresponder STT Error]:', e.message);
      return;
    }
  }

  const resolveName = (id, metaParts = []) => {
    if (id === CREATOR_NUM) return 'Ares Ølimpus Arcane (tu creador)';
    if (namesCache[id]) return namesCache[id];
    const part = metaParts.find((u) => cleanId(u.id) === id || cleanId(u.lid) === id || cleanId(u.phoneNumber) === id);
    if (part) {
      const pNum = cleanId(part.phoneNumber || part.id);
      if (pNum === CREATOR_NUM) return 'Ares Ølimpus Arcane (tu creador)';
      if (namesCache[pNum]) { rememberName(id, namesCache[pNum]); return namesCache[pNum]; }
      const pName = part.notify || part.name || part.verifiedName;
      if (pName) {
        rememberName(id, pName);
        return pName;
      }
    }
    const c = sock.contacts?.[id + '@s.whatsapp.net'] || sock.contacts?.[id + '@lid'];
    if (c?.notify || c?.name) return c.notify || c.name;
    return null;
  };

  let metaParts = [];
  const unknownIds = [...text.matchAll(/@(\d+)/g)]
    .map((m) => m[1])
    .filter((id) => !botIds.includes(id) && id !== CREATOR_NUM && !namesCache[id]);
  if (unknownIds.length) {
    try {
      const meta = await sock.groupMetadata(msg.chat);
      metaParts = meta?.participants || [];
    } catch {}
  }

  let cleanText = text.replace(/@(\d+)/g, (match, id) => {
    if (botIds.includes(id)) return '';
    const resolved = resolveName(id, metaParts);
    const stripInv = (s) => String(s || '').replace(/[\u200B-\u200F\u2060\uFEFF\u3164\u115F\u1160\u2800]+/g, ' ').replace(/\s+/g, ' ').trim(); const rn = stripInv(resolved); return !rn ? match : (id === CREATOR_NUM ? '@Ares (Ares Ølimpus Arcane, tu creador)' : '@' + rn);
  }).replace(/\s{2,}/g, ' ').trim();

  if (!isReply && quotedSender && !botIds.includes(quotedSender)) {
    const qText = (msg.quoted?.text || ctx.quotedMessage?.conversation || ctx.quotedMessage?.extendedTextMessage?.text || '').trim();
    const qName = resolveName(quotedSender, metaParts) || msg.quoted?.pushName || `@${quotedSender}`;
    if (qText) cleanText = `[Respondiendo a ${qName}: "${qText.slice(0, 180)}"] ${cleanText}`;
  }
  if (!cleanText) return;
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
        botId: sock.isSubBot ? ('sub_' + subNum) : 'raphael',
          botName: subProfile?.name || '',
          prompt: subProfile?.prompt || '',
        chatId: msg.chat,
        isCreator,
        senderName: isCreator ? 'Ares Ølimpus Arcane' : (msg.pushName || 'Usuario'),
        text: cleanText
      })
    });
    const data = await res.json();
      if (!data?.ok || !data?.reply) console.error('[Autoresponder] API sin respuesta:', res.status, JSON.stringify(data).slice(0, 200));
    if (data?.ok && data.reply) {
      let rawReply = String(data.reply).replace(/^\s*\[[^\]]+\]\s*:\s*/i, '').trim();

      // Extraer etiqueta [[CMD:comando args]] si la IA decidió ejecutar un comando
      const cmdMatch = rawReply.match(/\[\[CMD:([^\]]+)\]\]/i);
      const visibleReply = rawReply.replace(/\[\[CMD:[^\]]+\]\]/gi, '').trim();

      if (visibleReply) {
      const replyMentions = new Set();
      let proc = visibleReply;
      const norm = (s) => String(s || '').replace(/[™®©]/g, ' ').normalize('NFKC').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

      const stripInv = (s) => String(s || '').replace(/[\u200B-\u200F\u2060\uFEFF\u3164\u115F\u1160\u2800]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (proc.includes('@')) {
        if (!metaParts.length) try { metaParts = (await sock.groupMetadata(msg.chat))?.participants || []; } catch {}
        const cands = new Map();
        const add = (id, jid, name, pr = 0) => {
          if (!id || botIds.includes(id)) return;
          const prev = cands.get(id) || { id, jid: null, names: new Set(), pr: 0 };
          if (jid && String(jid).includes('@') && (!prev.jid || pr >= prev.pr)) prev.jid = jid;
          if (name) prev.names.add(String(name).trim());
          if (pr > prev.pr) prev.pr = pr;
          cands.set(id, prev);
        };
        add(CREATOR_NUM, turnJids.get(CREATOR_NUM) || jidsCache[CREATOR_NUM] || (CREATOR_NUM + '@s.whatsapp.net'), 'Ares Ølimpus Arcane', 2);
        add(CREATOR_NUM, null, 'Ares', 2);
        add(senderNum, msg.sender, isCreator ? 'Ares' : (msg.pushName || namesCache[senderNum]), 3);
        for (const [cid, jid] of turnJids) add(cid, jid, namesCache[cid], 3);
        for (const u of metaParts) {
          const uid = cleanId(u.id), ulid = cleanId(u.lid), pn = cleanId(u.phoneNumber || u.id), un = namesCache[uid] || namesCache[ulid] || namesCache[pn] || u.notify || u.name;
          if (uid) add(uid, u.id, un, 1);
          if (ulid && ulid !== uid) add(ulid, u.lid || u.id, un, 1);
          if (pn && pn !== uid) add(pn, u.id, un, 1);
          if (pn === CREATOR_NUM) add(CREATOR_NUM, u.id, 'Ares', 2);
        }
        for (const [cid, name] of Object.entries(namesCache)) if (turnJids.get(cid) || jidsCache[cid]) add(cid, turnJids.get(cid) || jidsCache[cid], name, 0);

        const matchers = [];
        for (const x of cands.values()) {
          if (!x.jid) continue;
          const tagId = cleanId(x.jid), aliases = new Set([x.id, tagId]);
          for (const n of x.names) {
            const cn = stripInv(n); if (n) aliases.add(n); if (cn) aliases.add(cn);
            const nn = norm(cn);
            if (nn.length >= 2 || (x.pr >= 2 && nn.length >= 1)) aliases.add(nn);
            for (const w of nn.split(' ')) if (w.length >= 3) aliases.add(w);
          }
          for (const alias of aliases) matchers.push({ alias, tagId, jid: x.jid, pr: x.pr });
        }
        matchers.sort((a, b) => (b.alias.length - a.alias.length) || (b.pr - a.pr));
        const esc = (s) => s.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
        for (const m of matchers) {
          const re = new RegExp('@[\\s\\u200B-\\u200F\\u2060\\uFEFF\\u3164\\u115F\\u1160\\u2800—–\\-─━~•·|┆]*' + esc(m.alias) + '(?=$|[\\s.,!?;:¡¿)"\'_~*])', 'giu');
          if (re.test(proc)) { proc = proc.replace(re, '@' + m.tagId); replyMentions.add(m.jid); }
        }
      }

      const noRole = proc.split('\n').filter((l) => !/^\s*\*[^*\n]{4,}\*\s*$/.test(l)).join('\n').trim();
      if (noRole) proc = noRole;
      proc = proc.replace(/\*([^*\n]{2,})\*/g, '$1');
      const formatted = proc.split('\n').map((l) => {
        let t = l.trim().replace(/^_+|_+$/g, '');
        if (!t || /^@\d+$/.test(t)) return t;
        let pre = '', suf = '';
        const a = t.match(/^(@\d+[^\s]*)\s+(.+)$/);
        if (a) { pre = a[1] + ' '; t = a[2]; }
        const b = t.match(/^(.+?)\s+(@\d+)$/);
        if (b) { t = b[1]; suf = ' ' + b[2]; }
        return (pre + (t ? '_' + t + '_' : '') + suf).trim();
      }).join('\n');

      const framedReply = [
        '👑 `' + (subProfile?.name ? subProfile.name.toUpperCase() : 'RAPHAEL') + ' IA 2.0` 👑',
        '──────✧₊∘℘∘₊✧──────',
        "          '꒷︶꒷꒥꒷‧₊˚꒷︶꒷꒥˚",
        '',
        'ᅟ꯭ 🪽𓂅: ' + formatted,
        '',
        '──.────✧₊∘℘∘₊✧──.────',
        '       ֺᨳ︪︩፝֟͝    ␥ ⃟' + (subProfile?.name ? '*' + subProfile.name.replace(/\*/g, '') + '*' : '𝐑𝐚𝐩𝐡𝐚𝐞𝐥') + ' ²⁰²⁶ ©',
        "          '꒷︶꒷꒥꒷‧₊˚꒷︶꒷꒥˚"
      ].join('\n');

      const _rawIn = String(text || msg.body || msg.text || '').toLowerCase();
      const _vKey = `${msg.chat}::${msg.sender}`;
      const _turnOnVoice = /(habla(?:me)?\s+(?:conmigo\s+)?(?:con|por|en)\s+notas?|modo\s+voz|responde(?:me)?\s+(?:con|por|en)\s+notas?|usa(?:r)?\s+notas?\s+de\s+voz|solo\s+notas?\s+de\s+voz)/i.test(_rawIn);
      const _turnOffVoice = /(habla(?:me)?\s+(?:normal|por\s+texto)|sin\s+notas?|desactiva(?:r)?\s+(?:la\s+)?voz|deja\s+las?\s+notas?|modo\s+texto)/i.test(_rawIn);
      const _onceVoice = /(en\s+nota(?:s)?\s+de\s+voz|con\s+nota(?:s)?\s+de\s+voz|manda(?:me)?\s+(?:un\s+)?audio|dilo\s+(?:en|por)\s+(?:audio|nota)|responde(?:me)?\s+(?:con|en|por)\s+audio)/i.test(_rawIn);

      if (_turnOnVoice) voiceModeUsers.add(_vKey);
      if (_turnOffVoice) voiceModeUsers.delete(_vKey);

      const _sendAsVoice = !_turnOffVoice && (isAudioMsg || _turnOnVoice || _onceVoice || voiceModeUsers.has(_vKey));
      let _sentVoice = false;

      if (_sendAsVoice && typeof formatted === 'string' && formatted.trim()) {
        try {
          let _speechText = formatted;
          if (_turnOnVoice && /no puedo.*(nota|audio|voz)|solo.*texto/i.test(_speechText)) {
            _speechText = '¡Listo! Ya activé el modo voz, a partir de ahora te respondo por notas de voz.';
          }
          const ogg = await textToVoiceNote(_speechText);
          await sock.sendMessage(msg.chat, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
          _sentVoice = true;
        } catch (e) {
          console.error('[Autoresponder TTS Error]:', e.message);
        }
      }

      if (!_sentVoice) {
        if (replyMentions.size > 0) {
          await sock.sendMessage(msg.chat, { text: framedReply, mentions: [...replyMentions] }, { quoted: msg });
        } else {
          await msg.reply(framedReply);
        }
      }
    }

      let _cmdStr = cmdMatch && cmdMatch[1] ? cmdMatch[1] : null;
      const _hasImgTarget = Boolean(
        msg.message?.imageMessage ||
        msg.message?.ephemeralMessage?.message?.imageMessage ||
        msg.quoted?.message?.imageMessage ||
        msg.quoted?.type === 'imageMessage' ||
        ctx?.quotedMessage?.imageMessage
      );
      if (!_cmdStr && _hasImgTarget && /(edita|editar|cambia|cambiar|qu[ií]ta|ponle|agrega|borra|convierte|estilo|anime|hazla|modifica|fondo|color|texto)/i.test(text)) {
        _cmdStr = `editar ${cleanText || text}`;
      }
      if (_cmdStr) {
        const parts = _cmdStr.trim().split(/\s+/);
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
          if (msg.quoted && !['editar', 'editimg'].includes(command) && (msg.quoted.fromMe || botIds.includes(cleanId(msg.quoted.sender)))) {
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
