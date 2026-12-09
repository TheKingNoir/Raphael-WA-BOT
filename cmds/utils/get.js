import fetch from 'node-fetch';
import { format } from 'util';

function isBlockedHost(hostname = '') {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.endsWith('.local')) return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  return false;
}

export default {
  command: ['get', 'fetch'],
  category: 'utils',
  description: 'Realizar solicitudes GET a páginas web.',
  run: async ({ msg, sock, args, usedPrefix, command }) => {
    const text = args[0];
    if (!text) return msg.reply('《✧》 Ingresa un enlace para realizar la solicitud.');
    if (!/^https?:\/\//i.test(text)) {
      return msg.reply('《✧》 Ingresa un enlace válido que comience con http o https');
    }
    try {
      const _url = new URL(text);
      if (isBlockedHost(_url.hostname)) {
        return msg.reply('《✧》 No está permitido hacer solicitudes a direcciones locales o privadas.');
      }
      const url = _url.href;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      const res = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));

      const contentType = res.headers.get('content-type') || '';
      const contentLength = parseInt(res.headers.get('content-length') || '0', 10);
      if (contentLength > 100 * 1024 * 1024) {
        return msg.reply(`《✧》 El archivo es demasiado grande.\nContent-Length: ${contentLength} bytes`);
      }
      if (/text|json/i.test(contentType)) {
        const buffer = await res.buffer();
        const content = buffer.toString();
        if (content.length > 500 && /html|css|javascript|json|xml|plain/i.test(contentType)) {
          const ext = getExtension(contentType, url);
          await sock.sendCodeMessage(msg.chat, `code_${Date.now()}${ext}`, content, msg);
        } else {
          try {
            const json = JSON.parse(content);
            return msg.reply(format(json).slice(0, 65536));
          } catch {
            return msg.reply(content.slice(0, 65536));
          }
        }
      } else {
        const buffer = await res.buffer();
        return sock.sendFile(msg.chat, buffer, 'file', text, msg);
      }
    } catch (e) {
      console.error(e);
      return msg.reply(`> An unexpected error occurred while executing command *${usedPrefix + command}*. Please try again or contact support if the issue persists.\n> [Error: *${e.message}*]`);
    }
  }
};

function getExtension(contentType, url) {
  const match = url.match(/\.([a-z0-9]{1,6})(?:\?|$)/i);
  if (match) return `.${match[1].toLowerCase()}`;
  const baseMime = (contentType || '').split(';')[0].trim().toLowerCase();
  const map = {
    'text/html': '.html',
    'text/css': '.css',
    'text/javascript': '.js',
    'application/javascript': '.js',
    'application/json': '.json',
    'text/xml': '.xml',
    'text/plain': '.txt'
  };
  return map[baseMime] || '.txt';
}
