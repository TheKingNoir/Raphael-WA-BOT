import db from '#db';

export default {
  command: ['divorce'],
  category: 'profile',
  description: 'Divorciarte de tu pareja.',
  run: async ({ msg }) => {
    const user = db.getUser(msg.sender);
    const partnerId = user?.marry;
    if (!partnerId) {
      const g = String(user?.genre || '').toLowerCase();
      const word = g.includes('mujer') ? 'casada' : g.includes('hombre') ? 'casado' : 'casadx';
      return msg.reply(`《✧》 Tú no estás ${word} con nadie.`);
    }
    const partner = db.getUser(partnerId);
    db.setUser(msg.sender, 'marry', '');
    db.setUser(partnerId, 'marry', '');
    return msg.reply(`✎ *${user?.name || msg.sender.split('@')[0]}* te has divorciado de *${partner?.name || partnerId.split('@')[0]}*.`);
  },
};
