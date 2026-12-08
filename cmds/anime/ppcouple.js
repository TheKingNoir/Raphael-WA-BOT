import fetch from 'node-fetch';

export default {
  command: ['ppcp', 'ppcouple'],
  category: 'anime',
  description: 'Generar imágenes para amistades o parejas.',
  run: async ({ msg, sock, usedPrefix, command }) => {
    try {
      await msg.react('🕒');
      const res = await fetch('https://raw.githubusercontent.com/ShirokamiRyzen/WAbot-DB/main/fitur_db/ppcp.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data) || !data.length) throw new Error('No se encontraron imágenes.');
      const cita = data[Math.floor(Math.random() * data.length)];

      const cowiRes = await fetch(cita.cowo);
      if (!cowiRes.ok) throw new Error(`Error descargando imagen masculina (${cowiRes.status})`);
      const cowi = Buffer.from(await cowiRes.arrayBuffer());
      await sock.sendFile(msg.chat, cowi, 'cowo.jpg', '*Masculino* ♂', msg);

      const ciwiRes = await fetch(cita.cewe);
      if (!ciwiRes.ok) throw new Error(`Error descargando imagen femenina (${ciwiRes.status})`);
      const ciwi = Buffer.from(await ciwiRes.arrayBuffer());
      await sock.sendFile(msg.chat, ciwi, 'cewe.jpg', '*Femenina* ♀', msg);

      await msg.react('✔️');
    } catch (e) {
      await msg.react('✖️');
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  },
};
