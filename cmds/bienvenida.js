import fs from 'fs';

export default {
  command: ['wa'],
  category: 'grupo',
  description: 'Envía únicamente el audio de bienvenida.',
  run: async ({ sock, msg }) => {
    try {
      const audioPath = './media/bienvenida.mp3';
      if (fs.existsSync(audioPath)) {
        const audioBuffer = fs.readFileSync(audioPath);
        await sock.sendMessage(
          msg.chat,
          { audio: audioBuffer, mimetype: 'audio/mpeg', ptt: true },
          { quoted: msg }
        );
      } else {
        await msg.reply('El archivo de audio `./media/bienvenida.mp3` no se encontró.');
      }
    } catch (err) {
      console.log('Error en el comando de audio de bienvenida:', err);
      await msg.reply('Ocurrió un error al enviar el audio.');
    }
  }
};
