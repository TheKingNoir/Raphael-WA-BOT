import moment from 'moment';
import chalk from 'chalk';
import db from '#db';
import { getCachedMeta, setCachedMeta, getAdminSet, BoundedMap } from '#serialize';
import { GLOBAL_OWNERS, isGlobalOwner, getSubbotConfig } from './core/tokens.js';

const prefixCache = new BoundedMap(300, 0);

function getBotPrefixRegex(botJid, settings) {
  const sig = `${settings.namebot || ''}|${settings.type || ''}|${JSON.stringify(settings.prefix ?? '')}`;
  const cached = prefixCache.get(botJid);
  if (cached && cached.sig === sig) return cached;
  const rawBotname = settings.namebot || 'Bot';
  const tipo = settings.type || 'Sub';
  const cleanBotname = rawBotname.replace(/[^a-zA-Z0-9\s]/g, '').trim();
  const namebot = cleanBotname || 'Raphael';
  const shortForms = [
    namebot.charAt(0),
    namebot.split(' ')[0],
    tipo.split(' ')[0],
    namebot.split(' ')[0].slice(0, 2),
    namebot.split(' ')[0].slice(0, 3)
  ].filter(Boolean);
  const prefixes = [...new Set([namebot, ...shortForms])];
  let prefix;
  if (Array.isArray(settings.prefix) || typeof settings.prefix === 'string') {
    const prefixArray = Array.isArray(settings.prefix) ? settings.prefix : [settings.prefix];
    prefix = new RegExp('^(' + prefixes.join('|') + ')?(' + prefixArray.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'i');
  } else if (settings.prefix === 1 || settings.prefix === true) {
    prefix = new RegExp('^', 'i');
  } else {
    prefix = new RegExp('^(' + prefixes.join('|') + ')?', 'i');
  }
  const entry = { sig, regex: prefix, namebot };
  prefixCache.set(botJid, entry);
  return entry;
}

let customPrefixCache = { size: -1, list: [] };
function getCustomPrefixCmds() {
  if (customPrefixCache.size !== global.comandos.size) {
    customPrefixCache = {
      size: global.comandos.size,
      list: [...global.comandos].filter(([, data]) => data.customPrefix)
    };
  }
  return customPrefixCache.list;
}

function isWsOpen(ws) {
  return Boolean(ws?.isOpen || ws?.readyState === 1 || ws?.socket?.readyState === 1);
}

function isBotOnline(targetJid) {
  if (!targetJid) return false;
  const mainJid = global.sock?.user?.id ? global.sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
  if (mainJid === targetJid && isWsOpen(global.sock?.ws)) return true;
  if (Array.isArray(global.conns)) {
    return global.conns.some(c => {
      const cJid = c?.user?.id ? c.user.id.split(':')[0] + '@s.whatsapp.net' : '';
      return cJid === targetJid && isWsOpen(c?.ws);
    });
  }
  return false;
}

export default async (sock, msg) => {
  if (!sock?.user?.id || !msg?.sender) return;

  const sender = msg.sender;
  const from = msg.key.remoteJid;
  const botJid = sock.user.id.split(':')[0] + '@s.whatsapp.net';
  const body = typeof msg.text === 'string' ? msg.text : '';
  const chat = db.getChat(msg.chat);

  const baseSettings = db.getSettings(botJid) || {};
  const subCfg = sock.isSubBot ? getSubbotConfig(sock.subbotNumber) : null;
  const hasBasePrefix = baseSettings.prefix !== undefined && baseSettings.prefix !== null && baseSettings.prefix !== '';
  const settings = subCfg
    ? {
        ...baseSettings,
        namebot: baseSettings.namebot || subCfg.botName,
        botname: baseSettings.botname || subCfg.botName,
        prefix: hasBasePrefix ? baseSettings.prefix : subCfg.prefix,
        menuImage: baseSettings.menuImage || subCfg.menuImage || '',
        banner: baseSettings.banner || subCfg.menuImage || '',
        icon: baseSettings.icon || subCfg.menuImage || ''
      }
    : baseSettings;

  const rawOwners = [...(global.owner || []), ...GLOBAL_OWNERS];
  const ownerList = [...new Set(rawOwners.map(num => String(num).replace(/\D/g, '') + '@s.whatsapp.net'))];
  const isOwner = ownerList.includes(sender) || isGlobalOwner(sender);
  const isROwner = isOwner || [botJid, ...(settings.owner ? [settings.owner] : [])].includes(sender);

  if (!isROwner && settings.self) return;

  if (msg.isGroup && chat?.primaryBot && chat.primaryBot !== botJid) {
    if (isBotOnline(chat.primaryBot)) return;
  }

  const user = db.getUser(sender);
  const users = db.getChatUser(msg.chat, sender);
  const pushname = msg.pushName || user.name || 'Sin nombre';

  let groupMetadata = null;
  let groupName = '';
  if (msg.isGroup) {
    groupMetadata = getCachedMeta(msg.chat);
    if (!groupMetadata) {
      groupMetadata = await sock.groupMetadata(msg.chat).catch(() => null);
      if (groupMetadata) setCachedMeta(msg.chat, groupMetadata);
    }
    groupName = groupMetadata?.subject || '';
  }
  const participants = groupMetadata?.participants || [];
  const adminSet = getAdminSet(groupMetadata);
  const senderBase = sender.split('@')[0];
  const botBase = botJid.split('@')[0];
  const isBotAdmins = msg.isGroup ? adminSet.has(botBase) : false;
  const isAdmins = msg.isGroup ? adminSet.has(senderBase) : false;

  if (msg.isGroup && users.isMute && !isAdmins && !isOwner) {
    if (isBotAdmins) {
      await sock.sendMessage(msg.chat, { delete: msg.key }).catch(() => {});
    }
    return;
  }

  Promise.allSettled(
    (global.cmdsExecute ?? [])
      .filter(p => p.type === 'all')
      .map(p =>
        p.fn({ msg, sock, groupMetadata, participants, isAdmins, isBotAdmins, isOwner, isROwner, __dirname: p.dirname })
          .catch(e => console.error(chalk.gray(`[ ✿ ] Error all-plugin ${p.key}: ${e.message}`)))
      )
  );

  const today = new Date()
    .toLocaleDateString('es-CO', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' })
    .split('/')
    .reverse()
    .join('-');
  if (!users.stats) users.stats = {};
  if (!users.stats[today]) users.stats[today] = { msgs: 0, cmds: 0 };
  users.stats[today].msgs++;
  db.setChatUser(from, sender, 'stats', users.stats);

  const { regex: prefix } = getBotPrefixRegex(botJid, settings);
  const strRegex = (str) => str.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&');
  let customCmd = null;
  let pluginPrefix = prefix;

  for (const [cmdName, data] of getCustomPrefixCmds()) {
    const cp = data.customPrefix;
    const ms = cp instanceof RegExp
      ? [[cp.exec(body), cp]]
      : Array.isArray(cp)
        ? cp.map(p => { let r = p instanceof RegExp ? p : new RegExp(strRegex(p)); return [r.exec(body), r]; })
        : typeof cp === 'string'
          ? [[new RegExp(strRegex(cp)).exec(body), new RegExp(strRegex(cp))]]
          : [[null, null]];
    if (ms.find(p => p[0])) { customCmd = cmdName; pluginPrefix = cp; break; }
  }

  const matchs = pluginPrefix instanceof RegExp
    ? [[pluginPrefix.exec(body), pluginPrefix]]
    : Array.isArray(pluginPrefix)
      ? pluginPrefix.map(p => {
          let regex = p instanceof RegExp ? p : new RegExp(strRegex(p));
          return [regex.exec(body), regex];
        })
      : typeof pluginPrefix === 'string'
        ? [[new RegExp(strRegex(pluginPrefix)).exec(body), new RegExp(strRegex(pluginPrefix))]]
        : [[null, null]];
  const match = matchs.find(p => p[0]) || null;

  await Promise.allSettled(
    (global.cmdsExecute ?? [])
      .filter(p => p.type === 'before')
      .map(p =>
        p.fn({ msg, sock, match, groupMetadata, participants, isAdmins, isBotAdmins, isOwner, isROwner, __dirname: p.dirname })
          .catch(e => console.error(chalk.gray(`[ ✿ ] Error before-plugin ${p.key}: ${e.message}`)))
      )
  );

  if (!match) return;
  if (msg.isCommands) return;

  const usedPrefix = (match[0] || [])[0] || '';
  const args = body.slice(usedPrefix.length).trim().split(/\s+/).filter(Boolean);
  const rawCmd = (args.shift() || '').toLowerCase();
  const normalizedCmd = rawCmd.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const command = customCmd ?? (global.comandos.has(rawCmd) ? rawCmd : normalizedCmd);
  const text = args.join(' ');
  if (!command) return;

  console.log(
    chalk.bold.blue(
      `╭────────────────────────────···\n` +
      `│ ${chalk.cyan('Bot')}: ${chalk.greenBright(botJid)}\n` +
      `│ ${chalk.bold.yellow('Fecha')}: ${chalk.yellowBright(moment().format('DD/MM/YY HH:mm:ss'))}\n` +
      `│ ${chalk.bold.blueBright('Usuario')}: ${chalk.blueBright(pushname)}\n` +
      `│ ${chalk.bold.magentaBright('Remitente')}: ${chalk.magentaBright(sender)}\n` +
      `${msg.isGroup ? '│' + chalk.bold.green(' Grupo') + ': ' + chalk.greenBright(groupName) : '│' + chalk.bold.green(' Privado') + ': ' + chalk.magentaBright('Chat Privado')}\n` +
      `│${chalk.bold.magenta(' ID')}: ${chalk.blueBright(msg.isGroup ? from : 'Chat Privado')}\n` +
      `│ ${chalk.bold.cyanBright('Comando usado')}: ${chalk.gray(command || 'No Command')}\n` +
      `╰────────────────────────────···\n`
    )
  );

  if (msg.chat && !msg.chat.endsWith('g.us')) {
    const cmds = [
      'allmenu', 'help', 'menu', 'infobot', 'botinfo', 'ping', 'speed', 'p', 'status', 'estado',
      'join', 'unir', 'self', 'setbanner', 'setbotbanner', 'setchannel', 'setbotchannel',
      'setbotcurrency', 'setcurrency', 'seticon', 'setboticon', 'setlink', 'setbotlink',
      'setbotname', 'setname', 'setbotowner', 'setowner', 'setimage', 'setpfp', 'setprefix',
      'setbotprefix', 'setstatus', 'setusername', 'piedra', 'papel', 'tijera',
      'codepremium', 'serbot', 'code', 'qr', 'bots', 'subbots', 'stopbot', 'deletesession', 'reconectar', 'restartbots'
    ];
    if (!isOwner && !cmds.includes(command)) return;
  }

  if (chat?.isBanned && !(command === 'bot' && text.trim().toLowerCase() === 'on') && !isOwner) {
    await msg.reply(`ꕥ El bot *${settings.botname || 'Raphael'}* está desactivado en este grupo.\n\n> ✎ Un *administrador* puede activarlo con el comando:\n> » *${usedPrefix}bot on*`);
    return;
  }

  if (chat?.adminonly && !isAdmins && !isOwner) return;

  const cmdData = global.comandos.get(command);
  if (!cmdData) {
    if (!/^[a-zA-Z0-9]/.test(command)) return;
    if (settings.prefix === 1 || settings.prefix === true) return;
    await sock.readMessages([msg.key]).catch(() => {});
    return msg.reply(`ꕤ El comando *${command}* no existe.\n✎ Usa *${usedPrefix}help* para ver la lista de comandos disponibles.`);
  }
  if (cmdData.isOwner && !isOwner) {
    if (settings.prefix === 1 || settings.prefix === true) return;
    return msg.reply(`ꕤ El comando *${command}* no existe.\n✎ Usa *${usedPrefix}help* para ver la lista de comandos disponibles.`);
  }
  if (cmdData.isAdmin && !isAdmins && !isOwner) {
    return sock.reply(msg.chat, '《✧》 Este comando solo puede ser ejecutado por los Administradores del Grupo.', msg);
  }
  if (cmdData.botAdmin && !isBotAdmins) {
    return sock.reply(msg.chat, '《✧》 Este comando solo puede ser ejecutado si el Socket es Administrador del Grupo.', msg);
  }

  try {
    await sock.readMessages([msg.key]).catch(() => {});
    user.usedcommands = (user.usedcommands || 0) + 1;
    user.exp = (user.exp || 0) + Math.floor(Math.random() * 100);
    if (msg.pushName) user.name = msg.pushName;
    db.setUser(sender, { usedcommands: user.usedcommands, exp: user.exp, name: user.name });

    users.usedTime = new Date().toISOString();
    users.lastCmd = Date.now();
    users.stats[today].cmds++;
    db.setChatUser(msg.chat, sender, { usedTime: users.usedTime, lastCmd: users.lastCmd, stats: users.stats });

    await cmdData.run({
      msg,
      sock,
      args,
      usedPrefix,
      command,
      text,
      groupMetadata,
      participants,
      isAdmins,
      isBotAdmins,
      isOwner,
      isROwner,
      __dirname: global.plugins[cmdData.pluginKey]?.dirname
    });
  } catch (error) {
    await sock.sendMessage(msg.chat, { text: `《✧》 Error al ejecutar el comando ${command}.\n\n${error}` }, { quoted: msg });
  }
};
