<div align="center">

# ✦ 𝐑𝐚𝐩𝐡𝐚𝐞𝐥 | 𝐖𝐀 𝐁𝐨𝐭 ✦

**Bot multifunción para WhatsApp de alto rendimiento con persistencia en SQLite, sistema de Sub-Bots Premium y personalización en tiempo real.**

<p>
  <img src="https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/WhatsApp-Baileys-25D366?style=for-the-badge&logo=whatsapp&logoColor=white" alt="Baileys" />
  <img src="https://img.shields.io/badge/Database-SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/Process-PM2-2B037A?style=for-the-badge&logo=pm2&logoColor=white" alt="PM2" />
</p>

<p>
  <a href="https://raphaelbot.com/">
    <img src="https://img.shields.io/badge/Web%20Oficial-raphaelbot.com-0ea5e9?style=flat-square&logo=googlechrome&logoColor=white" alt="Web Oficial" />
  </a>
  <a href="https://github.com/TheKingNoir/Raphael-WA-BOT">
    <img src="https://img.shields.io/github/stars/TheKingNoir/Raphael-WA-BOT?style=flat-square&color=f59e0b" alt="Stars" />
  </a>
  <a href="https://github.com/TheKingNoir/Raphael-WA-BOT/network/members">
    <img src="https://img.shields.io/github/forks/TheKingNoir/Raphael-WA-BOT?style=flat-square&color=6366f1" alt="Forks" />
  </a>
</p>

</div>

---

## ✨ Descripción y Características

**Raphael | WA Bot** está diseñado para operar 24/7 con bajo consumo de memoria y reconexión estable. Combina un núcleo modular de comandos con una base de datos SQLite y una API web integrada.

| Módulo | Descripción |
| :--- | :--- |
| ⚡ **Base de Datos SQLite** | Persistencia rápida con `better-sqlite3` para usuarios, economía, grupos y sesiones (`creds.db`). |
| 🤖 **Sub-Bots Premium** | Sistema de tokens con expiración automática, reconexión inteligente y código personalizado (`RAPHXXXX`). |
| 🌐 **Web API en Tiempo Real** | Servidor integrado (puerto `3005`) para editar nombre, prefijo e imagen de cada Sub-Bot al instante sin reiniciar. |
| 🧩 **+170 Comandos Modulares** | Economía, moderación y administración de grupos, stickers, descargas y utilidades. |
| 🔐 **Vinculación Flexible** | Soporta conexión por **Código QR** o **Código de emparejamiento de 8 dígitos**. |

---

## 📋 Requisitos del Sistema

- **Node.js** `v20 LTS` o superior
- **Git**
- **FFmpeg** (para multimedia, audios y stickers)
- **Compiladores nativos** (`build-essential` / `python3` para `better-sqlite3`)

---

## 🚀 Guía de Instalación (Paso a Paso)

### 1. 🖥️ VPS Linux (Ubuntu / Debian vía Termius o SSH)

Ejecuta los comandos en este orden exacto:

**Paso 1 — Actualizar el sistema e instalar dependencias**
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git ffmpeg build-essential python3
```

**Paso 2 — Instalar Node.js 20 LTS y PM2**
```bash
curl -fsSL [https://deb.nodesource.com/setup_20.x](https://deb.nodesource.com/setup_20.x) | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
```

**Paso 3 — Clonar el repositorio e instalar módulos**
```bash
git clone [https://github.com/TheKingNoir/Raphael-WA-BOT.git](https://github.com/TheKingNoir/Raphael-WA-BOT.git)
cd Raphael-WA-BOT
npm install
```

**Paso 4 — Vincular el bot por primera vez**
```bash
npm start
```
> **Nota:** También puedes iniciar directo con código de 8 dígitos usando `node index.js code` o con QR usando `node index.js --qr`.  
> Cuando aparezca `( ✔ SUCCESS ) Conectado a: ...`, presiona **`Ctrl + C`** para pasarlo a segundo plano.

**Paso 5 — Mantener el bot activo 24/7 con PM2**
```bash
pm2 start index.js --name raphael
pm2 save
pm2 startup
```

---

### 2. 📱 Android (Termux)

> **Recomendación:** Instala Termux desde [F-Droid](https://f-droid.org/packages/com.termux/) o GitHub (la versión de Play Store está desactualizada).

**Paso 1 — Actualizar paquetes y conceder almacenamiento**
```bash
pkg update && pkg upgrade -y
termux-setup-storage
```

**Paso 2 — Instalar Node.js, Git, FFmpeg y compiladores**
```bash
pkg install -y nodejs-lts git ffmpeg python clang make binutils
```

**Paso 3 — Clonar el repositorio e instalar dependencias**
```bash
git clone [https://github.com/TheKingNoir/Raphael-WA-BOT.git](https://github.com/TheKingNoir/Raphael-WA-BOT.git)
cd Raphael-WA-BOT
npm install
```

**Paso 4 — Iniciar y vincular**
```bash
npm start
```

---

### 3. 💻 PC (Windows / macOS)

1. Instala **[Node.js LTS](https://nodejs.org/)**, **[Git](https://git-scm.com/)** y **[FFmpeg](https://ffmpeg.org/)**.
2. Abre la terminal (PowerShell, CMD o Terminal) y ejecuta en orden:

```bash
git clone [https://github.com/TheKingNoir/Raphael-WA-BOT.git](https://github.com/TheKingNoir/Raphael-WA-BOT.git)
cd Raphael-WA-BOT
npm install
npm start
```

---

## 🛠️ Administración del Servidor (PM2)

| Acción | Comando |
| :--- | :--- |
| Ver procesos activos | `pm2 list` |
| Ver logs en tiempo real | `pm2 logs raphael` |
| Ver últimas 30 líneas de logs | `pm2 logs raphael --lines 30 --nostream` |
| Limpiar logs antiguos | `pm2 flush raphael` |
| Reiniciar el bot | `pm2 restart raphael` |
| Detener el bot | `pm2 stop raphael` |

---

## 🔄 Actualizar el Bot sin Perder Datos

Para descargar nuevas mejoras desde GitHub manteniendo intactas tus sesiones y base de datos:

```bash
cd Raphael-WA-BOT
git pull
npm install
pm2 restart raphael
```

> Si solo quieres actualizar un archivo específico en producción:
> 
```bash
> git fetch origin && git checkout origin/main -- archivo.js && pm2 restart raphael
> 
```

---

<div align="center">

### 👤 Créditos

Desarrollado por **Ares Arcane** • [**TheKingNoir**](https://github.com/TheKingNoir)  
🌐 [**raphaelbot.com**](https://raphaelbot.com/)

<sub>Si este proyecto te resulta útil, considera dejar una ⭐ en el repositorio.</sub>

</div>
