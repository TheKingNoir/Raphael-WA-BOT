import { downloadContentFromMessage } from 'baileys';

const API_URL = 'http://127.0.0.1:3010';
const cooldowns = new Map();
const blockedRegex = /\b(nsfw|porn|porno|xxx|hentai|nude|nudes|naked|desnud[oa]s?|sin ropa|pene|vagina|tetas|boobs|tits|pussy|dick|cock|sexo|sex|erotic|erotico|gore|decapitado|suicidio|suicide|cp|loli|shota|pedofil|violacion|rape)\b/i;

function unwrapMsg(m) {
  if (!m) return null;
  if (m.ephemeralMessage?.message) return unwrapMsg(m.ephemeralMessage.message);
  if (m.viewOnceMessage?.message) return unwrapMsg(m.viewOnceMessage.message);
  if (m.viewOnceMessageV2?.message) return unwrapMsg(m.viewOnceMessageV2.message);
  return m;
}

async function getImage(msg) {
  const m = unwrapMsg(msg.message);
  const ctx = m?.extendedTextMessage?.contextInfo || m?.imageMessage?.contextInfo || m?.audioMessage?.contextInfo;
  const qm = unwrapMsg(ctx?.quotedMessage || msg.quoted?.message);
  const imgMsg = m?.imageMessage || qm?.imageMessage;
  if (!imgMsg) {
    if (msg.quoted?.type === 'imageMessage' && msg.quoted?.download) return await msg.quoted.download();
    return null;
  }
  const stream = await downloadContentFromMessage(imgMsg, 'image');
  let buf = Buffer.alloc(0);
  for await (const chunk of stream) buf = Buffer.concat([buf, chunk]);
  return buf;
}

const API_KEY = process.env.API_SECRET || process.env.RAPHAEL_API_KEY || '';

async function callApi(endpoint, payload) {
  const headers = { 'Content-Type': 'application/json' };
  if (API_KEY) headers['x-api-key'] = API_KEY;
  const res = await fetch(`${API_URL}${endpoint}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok || !data.ok || !data.image) throw new Error(data.error || `Error API (${res.status})`);
  return Buffer.from(data.image, 'base64');
}

export default {
  command: ['crear', 'imaginar', 'flux', 'editar', 'editimg'],
  category: 'ia-imagen',
  description: 'Crea una imagen desde texto (!crear <prompt>) o edita una imagen respondida (!editar <cambio>).',
  run: async ({ msg, sock, args = [], usedPrefix = '!', command = '', text = '' }) => {
    const jid = msg.key.remoteJid;
    const sender = msg.key.participant || jid;
    const reply = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg });
    const cmd = command.toLowerCase();
    const prompt = (text || args.join(' ')).trim();

    if (prompt && blockedRegex.test(prompt)) return reply('🚫 Tu petición contiene términos no permitidos.');

    const now = Date.now();
    const wait = Math.ceil(((cooldowns.get(sender) || 0) - now) / 1000);
    if (wait > 0) return reply(`Espera ${wait}s antes de volver a usar este comando.`);

    if (['crear', 'imaginar', 'flux'].includes(cmd)) {
      if (!prompt) return reply(`Ejemplo: \`${usedPrefix}crear un gato samurái en neón estilo anime\``);
      cooldowns.set(sender, now + 15000);
      await reply('Raphael está generando tu imagen...');
      try {
        const buffer = await callApi('/crear', { prompt });
        const caption = `╭┈──̇─̇─̇──────────̇─̇─̇──◯◝\n┊「 *IMAGEN CREADA 🪽* 」\n┊───────✧₊∘℘∘₊✧───────\n┊ *🖼️ PETICIÓN:*\n\n ✎: "${prompt}"\n \n┊ ───────✧₊∘℘∘₊✧───────\n╰────────────────────╯\n                 ᨳ︪︩፝֟͝    ␥ ⃟𝐑𝐚𝐩𝐡𝐚𝐞𝐥 ²⁰²⁶ ©`;
        await sock.sendMessage(jid, { image: buffer, caption }, { quoted: msg });
      } catch (e) { await reply(`Error al crear:\n${e.message}`); }
      return;
    }

    if (['editar', 'editimg'].includes(cmd)) {
      const imgBuf = await getImage(msg);
      if (!imgBuf) return reply(`Responde a una imagen con \`${usedPrefix}editar <cambio>\``);
      if (!prompt) return reply('Indica qué cambio quieres hacerle a la imagen.');
      cooldowns.set(sender, now + 15000);
      await reply('Raphael está editando tu imagen...');
      try {
        const edited = await callApi('/editar', { prompt, image: imgBuf.toString('base64') });
        const caption = `╭┈──̇─̇─̇──────────̇─̇─̇──◯◝\n┊「 *IMAGEN EDITADA 🪽* 」\n┊───────✧₊∘℘∘₊✧───────\n┊ *🎨 PETICIÓN:*\n\n ✎: "${prompt}"\n \n┊ ───────✧₊∘℘∘₊✧───────\n╰────────────────────╯\n                 ᨳ︪︩፝֟͝    ␥ ⃟𝐑𝐚𝐩𝐡𝐚𝐞𝐥 ²⁰²⁶ ©`;
        await sock.sendMessage(jid, { image: edited, caption }, { quoted: msg });
      } catch (e) { await reply(`Error al editar:\n${e.message}`); }
    }
  },
};
