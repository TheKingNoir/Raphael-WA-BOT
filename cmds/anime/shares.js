import path from 'path';
import { pathToFileURL } from 'url';
import db from '#db';

const { getRandomAnimeGif } = await import(pathToFileURL(path.join(process.cwd(), 'core', 'animeGifs.js')).href);
const { getSharesCache } = await import(pathToFileURL(path.join(process.cwd(), 'core', 'dataCache.js')).href);

const symbols = ['♣️', '🪽'];
function getRandomSymbol() { return symbols[Math.floor(Math.random() * symbols.length)]; }

function normalizeCmd(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const captions = {
  peek: (from, to) => from === to ? 'está espiando detrás de una puerta por diversión.' : 'está espiando a',
  comfort: (from, to) => from === to ? 'se está consolando a sí mismo.' : 'está consolando a',
  thinkhard: (from, to) => from === to ? 'se quedó pensando muy intensamente.' : 'está pensando profundamente en',
  curious: (from, to) => from === to ? 'se muestra curioso por todo.' : 'está curioso por lo que hace',
  sniff: (from, to) => from === to ? 'se olfatea como si buscara algo raro.' : 'está olfateando a',
  stare: (from, to) => from === to ? 'se queda mirando al techo sin razón.' : 'se queda mirando fijamente a',
  trip: (from, to) => from === to ? 'se tropezó consigo mismo, otra vez.' : 'tropezó accidentalmente con',
  blowkiss: (from, to) => from === to ? 'se manda un beso al espejo.' : 'le lanzó un beso a',
  snuggle: (from, to) => from === to ? 'se acurruca con una almohada suave.' : 'se acurruca dulcemente con',
  sleep: (from, to) => from === to ? 'está durmiendo plácidamente.' : 'está durmiendo con',
  cold: (from, to) => from === to ? 'tiene mucho frío.' : 'se congela por el frío de',
  sing: (from, to) => from === to ? 'está cantando.' : 'le está cantando a',
  tickle: (from, to) => from === to ? 'se está haciendo cosquillas.' : 'le está haciendo cosquillas a',
  scream: (from, to) => from === to ? 'está gritando al viento.' : 'le está gritando a',
  push: (from, to) => from === to ? 'se empujó a sí mismo.' : 'empujó a',
  nope: (from, to) => from === to ? 'expresa claramente su desacuerdo.' : 'dice "¡No!" a',
  jump: (from, to) => from === to ? 'salta de felicidad.' : 'salta feliz con',
  heat: (from, to) => from === to ? 'siente mucho calor.' : 'tiene calor por',
  gaming: (from, to) => from === to ? 'está jugando solo.' : 'está jugando con',
  draw: (from, to) => from === to ? 'hace un lindo dibujo.' : 'dibuja inspirado en',
  call: (from, to) => from === to ? 'marca su propio número esperando respuesta.' : 'llamó al número de',
  seduce: (from, to) => from === to ? 'lanzó una mirada seductora al vacío.' : 'está intentando seducir a',
  shy: (from, to, genero) => from === to ? 'se sonrojó tímidamente y desvió la mirada.' : `se siente demasiado ${genero === 'Hombre' ? 'tímido' : genero === 'Mujer' ? 'tímida' : 'tímide'} para mirar a`,
  slap: (from, to, genero) => from === to ? `se dio una bofetada a sí ${genero === 'Hombre' ? 'mismo' : genero === 'Mujer' ? 'misma' : 'mismx'}.` : 'le dio una bofetada a',
  bath: (from, to) => from === to ? 'se está bañando.' : 'está bañando a',
  angry: (from, to, genero) => from === to ? `está muy ${genero === 'Hombre' ? 'enojado' : genero === 'Mujer' ? 'enojada' : 'enojadx'}.` : `está super ${genero === 'Hombre' ? 'enojado' : genero === 'Mujer' ? 'enojada' : 'enojadx'} con`,
  bored: (from, to, genero) => from === to ? `está muy ${genero === 'Hombre' ? 'aburrido' : genero === 'Mujer' ? 'aburrida' : 'aburridx'}.` : `está ${genero === 'Hombre' ? 'aburrido' : genero === 'Mujer' ? 'aburrida' : 'aburridx'} de`,
  bite: (from, to, genero) => from === to ? `se mordió ${genero === 'Hombre' ? 'solito' : genero === 'Mujer' ? 'solita' : 'solitx'}.` : 'mordió a',
  bleh: (from, to) => from === to ? 'se sacó la lengua frente al espejo.' : 'le está haciendo muecas con la lengua a',
  bonk: (from, to, genero) => from === to ? `se dio un zape a sí ${genero === 'Hombre' ? 'mismo' : genero === 'Mujer' ? 'misma' : 'mismx'}.` : 'le dio un zape a',
  blush: (from, to) => from === to ? 'se sonrojó.' : 'se sonrojó por',
  impregnate: (from, to) => from === to ? 'se embarazó.' : 'embarazó a',
  bully: (from, to, genero) => from === to ? `se hace bullying ${genero === 'Hombre' ? 'el mismo' : genero === 'Mujer' ? 'ella misma' : 'el/ella mismx'}… alguien ${genero === 'Hombre' ? 'que lo abrace' : genero === 'Mujer' ? 'que la abrace' : 'que lx ayude'}.` : 'le está haciendo bullying a',
  cry: (from, to) => from === to ? 'está llorando.' : 'está llorando por',
  happy: (from, to) => from === to ? 'está feliz.' : 'está feliz con',
  coffee: (from, to) => from === to ? 'está tomando café.' : 'está tomando café con',
  clap: (from, to) => from === to ? 'está aplaudiendo por algo.' : 'está aplaudiendo por',
  cringe: (from, to) => from === to ? 'siente cringe.' : 'siente cringe por',
  dance: (from, to) => from === to ? 'está bailando.' : 'está bailando con',
  cuddle: (from, to, genero) => from === to ? `se acurrucó ${genero === 'Hombre' ? 'solo' : genero === 'Mujer' ? 'sola' : 'solx'}.` : 'se acurrucó con',
  drunk: (from, to, genero) => from === to ? `está demasiado ${genero === 'Hombre' ? 'borracho' : genero === 'Mujer' ? 'borracha' : 'borrachx'}.` : `está ${genero === 'Hombre' ? 'borracho' : genero === 'Mujer' ? 'borracha' : 'borrachx'} con`,
  dramatic: (from, to) => from === to ? 'está haciendo un drama exagerado.' : 'le está haciendo un drama a',
  handhold: (from, to, genero) => from === to ? `se dio la mano consigo ${genero === 'Hombre' ? 'mismo' : genero === 'Mujer' ? 'misma' : 'mismx'}.` : 'le agarró la mano a',
  eat: (from, to) => from === to ? 'está comiendo algo delicioso.' : 'está comiendo con',
  highfive: (from, to) => from === to ? 'se chocó los cinco frente al espejo.' : 'chocó los 5 con',
  hug: (from, to, genero) => from === to ? `se abrazó a sí ${genero === 'Hombre' ? 'mismo' : genero === 'Mujer' ? 'misma' : 'mismx'}.` : 'le dio un abrazo a',
  kill: (from, to) => from === to ? 'se autoeliminó en modo dramático.' : 'asesinó a',
  kiss: (from, to) => from === to ? 'se mandó un beso al aire.' : 'le dio un beso a',
  kisscheek: (from, to) => from === to ? 'se besó en la mejilla usando un espejo.' : 'le dio un beso en la mejilla a',
  lick: (from, to) => from === to ? 'se lamió por curiosidad.' : 'lamió a',
  laugh: (from, to) => from === to ? 'se está riendo de algo.' : 'se está burlando de',
  pat: (from, to) => from === to ? 'se acarició la cabeza con ternura.' : 'le dio una caricia a',
  love: (from, to, genero) => from === to ? `se quiere mucho a sí ${genero === 'Hombre' ? 'mismo' : genero === 'Mujer' ? 'misma' : 'mismx'}.` : 'siente atracción por',
  pout: (from, to, genero) => from === to ? `está haciendo pucheros ${genero === 'Hombre' ? 'solo' : genero === 'Mujer' ? 'sola' : 'solx'}.` : 'está haciendo pucheros con',
  punch: (from, to) => from === to ? 'lanzó un puñetazo al aire.' : 'le dio un puñetazo a',
  run: (from, to) => from === to ? 'está corriendo por su vida.' : 'está corriendo con',
  scared: (from, to, genero) => from === to ? `está ${genero === 'Hombre' ? 'asustado' : genero === 'Mujer' ? 'asustada' : 'asustxd'} por algo.` : `está ${genero === 'Hombre' ? 'asustado' : genero === 'Mujer' ? 'asustada' : 'asustxd'} por`,
  sad: (from, to) => from === to ? 'está triste.' : 'está expresando su tristeza a',
  smoke: (from, to) => from === to ? 'está fumando tranquilamente.' : 'está fumando con',
  smile: (from, to) => from === to ? 'está sonriendo.' : 'le sonrió a',
  spit: (from, to, genero) => from === to ? `se escupió a sí ${genero === 'Hombre' ? 'mismo' : genero === 'Mujer' ? 'misma' : 'mismx'} por accidente.` : 'le escupió a',
  smug: (from, to) => from === to ? 'está presumiendo mucho últimamente.' : 'está presumiendo a',
  think: (from, to) => from === to ? 'está pensando profundamente.' : 'no puede dejar de pensar en',
  step: (from, to, genero) => from === to ? `se pisó a sí ${genero === 'Hombre' ? 'mismo' : genero === 'Mujer' ? 'misma' : 'mismx'} por accidente.` : 'está pisando a',
  wave: (from, to, genero) => from === to ? `se saludó a sí ${genero === 'Hombre' ? 'mismo' : genero === 'Mujer' ? 'misma' : 'mismx'} en el espejo.` : 'está saludando a',
  walk: (from, to) => from === to ? 'salió a caminar en soledad.' : 'decidió dar un paseo con',
  wink: (from, to, genero) => from === to ? `se guiñó a sí ${genero === 'Hombre' ? 'mismo' : genero === 'Mujer' ? 'misma' : 'mismx'} en el espejo.` : 'le guiñó a',
  cook: (from, to) => from === to ? 'está cocinando algo para sí mismo.' : 'está cocinando algo delicioso para',
  facepalm: (from, to) => from === to ? 'se da un facepalm por su propio error.' : 'no puede evitar hacer un facepalm por',
  greet: (from, to) => from === to ? 'se saluda a sí mismo frente al espejo.' : 'está saludando a',
  lewd: (from, to) => from === to ? 'tiene pensamientos un poco traviesos.' : 'le lanza una mirada traviesa a',
  poke: (from, to) => from === to ? 'se da golpecitos a sí mismo sin razón.' : 'le da un golpecito a',
  psycho: (from, to) => from === to ? 'tiene un ataque de locura repentino.' : 'mira con locura a',
};

const alias = {
  angry: ['angry', 'enojado', 'enojada'],
  bleh: ['bleh', 'meh'],
  bored: ['bored', 'aburrido', 'aburrida'],
  clap: ['clap', 'aplaudir'],
  coffee: ['coffee', 'cafe', 'café'],
  dramatic: ['dramatic', 'drama'],
  drunk: ['drunk', 'ebria', 'ebrio'],
  cold: ['cold', 'frio', 'frío'],
  impregnate: ['impregnate', 'preg', 'preñar', 'prenar', 'embarazar'],
  kisscheek: ['kisscheek', 'besomejilla'],
  laugh: ['laugh', 'reír', 'reir', 'reirse', 'reírse'],
  love: ['love', 'amor', 'enamorado', 'enamorada'],
  pout: ['pout', 'mueca', 'puchero', 'pucheros'],
  punch: ['punch', 'golpear'],
  run: ['run', 'correr'],
  sad: ['sad', 'triste'],
  scared: ['scared', 'asustado', 'asustada'],
  seduce: ['seduce', 'seducir'],
  shy: ['shy', 'timido', 'tímido', 'timida', 'tímida'],
  sleep: ['sleep', 'dormir'],
  smoke: ['smoke', 'fumar'],
  spit: ['spit', 'escupir'],
  step: ['step', 'pisar'],
  think: ['think', 'pensar'],
  walk: ['walk', 'caminar'],
  hug: ['hug', 'abrazar', 'abrazo'],
  kill: ['kill', 'matar'],
  eat: ['eat', 'nom', 'comer'],
  kiss: ['kiss', 'muak', 'beso', 'besar'],
  wink: ['wink', 'guiñar', 'guinar', 'guiño', 'guino'],
  pat: ['pat', 'acariciar'],
  happy: ['happy', 'feliz'],
  bully: ['bully', 'molestar'],
  bite: ['bite', 'morder'],
  blush: ['blush', 'sonrojarse', 'sonrojado', 'sonrojada'],
  wave: ['wave', 'saludar'],
  bath: ['bath', 'banarse', 'bañarse'],
  smug: ['smug', 'presumir'],
  smile: ['smile', 'sonreir', 'sonreír'],
  highfive: ['highfive', 'chocar'],
  handhold: ['handhold', 'tomar'],
  cringe: ['cringe', 'avergonzarse', 'asco', 'incomodo', 'incómodo', 'incomoda', 'incómoda'],
  bonk: ['bonk', 'golpe', 'zape'],
  cry: ['cry', 'llorar'],
  lick: ['lick', 'lamer'],
  slap: ['slap', 'bofetada'],
  dance: ['dance', 'bailar'],
  cuddle: ['cuddle', 'acurrucar', 'acurrucarse'],
  sing: ['sing', 'cantar'],
  tickle: ['tickle', 'cosquillas'],
  scream: ['scream', 'gritar'],
  push: ['push', 'empujar'],
  nope: ['nope', 'nop', 'negarse'],
  jump: ['jump', 'saltar'],
  heat: ['heat', 'calor'],
  gaming: ['gaming', 'jugar'],
  draw: ['draw', 'dibujar'],
  call: ['call', 'llamar'],
  snuggle: ['snuggle', 'acurrucarse'],
  blowkiss: ['blowkiss', 'besito', 'lanzarbeso'],
  trip: ['trip', 'tropezar'],
  stare: ['stare', 'mirar'],
  sniff: ['sniff', 'oler'],
  curious: ['curious', 'curioso', 'curiosa', 'curiosidad'],
  thinkhard: ['thinkhard'],
  comfort: ['comfort', 'consolar'],
  peek: ['peek', 'espiar'],
  cook: ['cook', 'cocinar'],
  facepalm: ['facepalm', 'palmada'],
  greet: ['greet', 'hola'],
  lewd: ['lewd', 'pervertido', 'pervertida'],
  poke: ['poke', 'picar', 'pinchar'],
  psycho: ['psycho', 'loco', 'loca', 'psicopata', 'psicópata'],
};

const allCommands = [...new Set(Object.values(alias).flat())];

export default {
  command: allCommands,
  category: 'anime',
  description: 'Comandos de reacciones de anime.',
  run: async ({ msg, sock, usedPrefix, command }) => {
    const norm = normalizeCmd(command);
    const currentCommand = Object.keys(alias).find(key =>
      alias[key].some(a => normalizeCmd(a) === norm)
    ) || norm;

    if (!captions[currentCommand]) return;

    const who = msg.mentionedJid?.[0] || msg.quoted?.sender || msg.sender;
    const fromName = db.getUser(msg.sender)?.name || '@' + msg.sender.split('@')[0];
    const toName = db.getUser(who)?.name || '@' + who.split('@')[0];
    const genero = db.getUser(msg.sender)?.genre || 'Oculto';
    const captionText = captions[currentCommand](fromName, toName, genero);
    const caption = who !== msg.sender
      ? `\`${fromName}.\` ${captionText} \`${toName}.\` ${getRandomSymbol()}.`
      : `\`${fromName}\` ${captionText} ${getRandomSymbol()}.`;

    try {
      // 1. Buscar en tu repositorio de GitHub (probando comando + todos sus alias)
      const candidates = [...new Set([command, currentCommand, ...(alias[currentCommand] || [])])];
      let videoUrl = null;

      for (const candidate of candidates) {
        const media = await getRandomAnimeGif(candidate).catch(() => null);
        if (media?.url) {
          videoUrl = media.url;
          break;
        }
      }

      // 2. Respaldo con shares.json en caché si aún no existe esa carpeta en GitHub
      if (!videoUrl) {
        const sharesData = getSharesCache();
        const videos = sharesData?.sfw?.[currentCommand];
        if (Array.isArray(videos) && videos.length > 0) {
          videoUrl = videos[Math.floor(Math.random() * videos.length)];
        }
      }

      if (!videoUrl) {
        return msg.reply(`《✧》 No se encontraron GIFs disponibles para *${usedPrefix + command}*.`);
      }

      await sock.sendMessage(
        msg.chat,
        { video: { url: videoUrl }, gifPlayback: true, caption, mentions: [who, msg.sender] },
        { quoted: msg }
      );
    } catch (e) {
      await msg.reply(`> Se produjo un error inesperado al ejecutar el comando *${usedPrefix + command}*. Inténtelo de nuevo o póngase en contacto con el soporte técnico si el problema persiste.\n> [Error: *${e.message}*]`);
    }
  },
};
