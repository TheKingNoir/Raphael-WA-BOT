import { findSaleIdSmart } from '../../core/gachaSearch.js';
import db from '#db';

export default {
  command: ['removesale', 'removerventa'],
  category: 'gacha',
  description: 'Eliminar un personaje en venta.',
  run: async ({ msg, args, usedPrefix, command }) => {
    const chatId = msg.chat;
    const userId = msg.sender;
    const chat = db.getChat(chatId);
    if (chat.adminonly || !chat.gacha) {
      return msg.reply(`ꕥ Los comandos de *Gacha* están desactivados en este grupo.\n\nUn *administrador* puede activarlos con:\n» *${usedPrefix}gacha on*`);
    }
    if (!args.length) {
      return msg.reply(`❀ Debes especificar un personaje para eliminar.\n> Ejemplo » *${usedPrefix + command} Anya Alstreim*`);
    }
    try {
      if (!chat.sales || typeof chat.sales !== 'object') chat.sales = {};
      const nameRemove = args.join(' ').trim().toLowerCase();
      const idRemove = findSaleIdSmart(chat.sales, nameRemove);
      if (!idRemove || chat.sales[idRemove].user !== userId) {
        return msg.reply(`ꕥ El personaje *${args.join(' ')}* no está a la venta por ti.`);
      }
      delete chat.sales[idRemove];
      db.setChat(chatId, 'sales', chat.sales);
      msg.reply(`❀ *${args.join(' ')}* ha sido eliminado de la lista de ventas.`);
    } catch (e) {
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  },
};
