import db from '#db';

const GENRES_LIST = [
  '👑 Dios Griego', '👱🏼‍♂️ Hombre', '👱🏻‍♀️ Mujer', '🍄 Femboy', '🌈 Transgénero',
  '🌈 Gay', '🌈 Lesbiana', '🍁 No Binario', '🥖 Pansexual', '✨ Bisexual',
  '🏮 Slime', '🚫 Asexual', '😺 Therian', '🤖 Optimus Prime', '🍛 Tengo Hambre',
  '🍃 Solo Existo', '🤙🏻 Salmon', '♠️ Tomboy', '♣️ Gotica Culona', '🐀 Rata'
];

const pendingSelections = new Map();

const cleanId = (id = '') => String(id).split('@')[0].split(':')[0];

function normalizeText(str = '') {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function clearPending(key) {
  const active = pendingSelections.get(key);
  if (!active) return;
  clearTimeout(active.timer);
  active.sock.ev.off('messages.upsert', active.listener);
  pendingSelections.delete(key);
}

async function promptGenreSelection({ msg, sock, header }) {
  const opciones = GENRES_LIST.map((g, i) => `${i + 1}. ${g}`).join('\n');
  await msg.reply(
    `${header}\n\n${opciones}\n\n✎ Escribe solo el *número* de tu opción (tienes 60 segundos).`
  );

  if (!sock?.ev) return;

  const key = `${msg.chat}:${cleanId(msg.sender)}`;
  clearPending(key);

  const targetIds = new Set(
    [msg.sender, msg.key?.participant, msg.key?.participantAlt]
      .filter(Boolean)
      .map(cleanId)
  );

  const listener = async ({ messages }) => {
    for (const m of messages || []) {
      if (!m?.message || m.key?.fromMe) continue;
      if (m.key?.remoteJid !== msg.chat) continue;

      const incomingSender = m.key?.participant || m.key?.remoteJid;
      const incomingIds = [incomingSender, m.key?.participantAlt]
        .filter(Boolean)
        .map(cleanId);

      if (!incomingIds.some((id) => targetIds.has(id))) continue;

      const inner = m.message?.ephemeralMessage?.message || m.message;
      const text = (
        inner?.conversation ||
        inner?.extendedTextMessage?.text ||
        ''
      ).trim();

      if (!/^\d+$/.test(text)) continue;

      const index = parseInt(text, 10) - 1;
      if (index < 0 || index >= GENRES_LIST.length) continue;

      clearPending(key);
      const genre = GENRES_LIST[index];
      db.setUser(msg.sender, 'genre', genre);

      await sock.sendMessage(
        msg.chat,
        { text: `✎ Se ha establecido tu género como: *${genre}*` },
        { quoted: m }
      ).catch(() => {});
      return;
    }
  };

  const timer = setTimeout(() => clearPending(key), 60_000);
  pendingSelections.set(key, { sock, listener, timer });
  sock.ev.on('messages.upsert', listener);
}

export default {
  command: ['setgenre'],
  category: 'profile',
  description: 'Establecer tu género.',
  run: async ({ msg, sock, args }) => {
    const input = args.join(' ').trim();
    const key = `${msg.chat}:${cleanId(msg.sender)}`;

    if (!input) {
      return promptGenreSelection({
        msg,
        sock,
        header: '《✧》 *Lista de géneros disponibles:*',
      });
    }

    let genre = null;
    if (/^\d+$/.test(input)) {
      const index = parseInt(input, 10) - 1;
      if (index >= 0 && index < GENRES_LIST.length) genre = GENRES_LIST[index];
    } else {
      const cleanInput = normalizeText(input);
      if (cleanInput) {
        genre = GENRES_LIST.find((g) => normalizeText(g) === cleanInput)
          || GENRES_LIST.find((g) => normalizeText(g).includes(cleanInput));
      }
    }

    if (!genre) {
      return promptGenreSelection({
        msg,
        sock,
        header: '《✧》 Género no válido. Elige uno de la lista:',
      });
    }

    clearPending(key);
    db.setUser(msg.sender, 'genre', genre);
    return msg.reply(`✎ Se ha establecido tu género como: *${genre}*`);
  },
};
