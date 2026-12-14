import { findSaleIdSmart } from '../../core/gachaSearch.js';
import db from '#db';

export default {
  command: ['buyc', 'buycharacter', 'buychar'],
  category: 'gacha',
  description: 'Comprar un personaje en venta.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const chatId = msg.chat;
    const userId = msg.sender;
    const chat = db.getChat(chatId);
    if (chat.adminonly || !chat.gacha) {
      return msg.reply(`ꕥ Los comandos de *Gacha* están desactivados en este grupo.\n\nUn *administrador* puede activarlos con:\n» *${usedPrefix}gacha on*`);
    }
    try {
      if (!args.length) {
        return msg.reply(`❀ Debes especificar un personaje para comprar.\n> Ejemplo » *${usedPrefix + command} Anya Alstreim*`);
      }
      if (!chat.sales || typeof chat.sales !== 'object') chat.sales = {};

      const queryBuy = args.join(' ').trim().toLowerCase();
      const idBuy = findSaleIdSmart(chat.sales, queryBuy);
      if (!idBuy) return msg.reply(`ꕥ No se ha encontrado al personaje *${args.join(' ')}* en venta.`);

      const venta = chat.sales[idBuy];
      if (venta.user === userId) return msg.reply('ꕥ No puedes comprar tu propio personaje.');

      const ahora = Date.now();
      if (ahora - venta.time >= 3 * 864e5) {
        delete chat.sales[idBuy];
        db.setChat(chatId, 'sales', chat.sales);
        return msg.reply(`ꕥ La venta de *${venta.name}* ha expirado.`);
      }

      const seller = db.getChatUser(chatId, venta.user);
      if (!Array.isArray(seller.characters) || !seller.characters.includes(idBuy)) {
        delete chat.sales[idBuy];
        db.setChat(chatId, 'sales', chat.sales);
        return msg.reply(`ꕥ El personaje *${venta.name}* ya no pertenece al vendedor y fue retirado de la tienda.`);
      }

      const buyer = db.getChatUser(chatId, userId);
      if (!Array.isArray(buyer.characters)) buyer.characters = [];
      const saldo = buyer.coins || 0;
      const botId = sock?.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
      const settings = (botId ? db.getSettings(botId) : null) || {};
      const currency = settings.currency || 'coins';

      if (saldo < venta.price) {
        return msg.reply(`ꕥ No tienes suficientes *${currency}* para comprar a *${venta.name}*.\n> Necesitas *¥${venta.price.toLocaleString()} ${currency}*`);
      }

      buyer.coins = saldo - venta.price;
      seller.coins = (seller.coins || 0) + venta.price;
      db.setChatUser(chatId, userId, 'coins', buyer.coins);
      db.setChatUser(chatId, venta.user, 'coins', seller.coins);

      const buyKey = chatId + '__' + idBuy;
      let character = db.getCharacter(buyKey) || { name: venta.name, value: 0, votes: 0 };
      character.name = venta.name;
      character.user = userId;
      character.claimedAt = ahora;
      db.setCharacter(buyKey, character);

      if (!buyer.characters.includes(idBuy)) {
        buyer.characters.push(idBuy);
        db.setChatUser(chatId, userId, 'characters', buyer.characters);
      }

      seller.characters = seller.characters.filter(id => id !== idBuy);
      db.setChatUser(chatId, venta.user, 'characters', seller.characters);

      if (seller.favorite === idBuy) {
        db.setChatUser(chatId, venta.user, 'favorite', '');
        db.setUser(venta.user, 'favorite', '');
      }

      delete chat.sales[idBuy];
      db.setChat(chatId, 'sales', chat.sales);

      const vendedorNombre = db.getUser(venta.user)?.name?.trim() || venta.user.split('@')[0];
      const compradorNombre = db.getUser(userId)?.name?.trim() || userId.split('@')[0];
      msg.reply(`❀ *${venta.name}* ha sido comprado por *${compradorNombre}*!\n> Se han transferido *¥${venta.price.toLocaleString()} ${currency}* a *${vendedorNombre}*`);
    } catch (e) {
      await msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  },
};
