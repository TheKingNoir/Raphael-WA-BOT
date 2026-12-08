#!/usr/bin/env bash
set -e

REPO_URL="https://github.com/TheKingNoir/Raphael-WA-BOT.git"
DIR_NAME="Raphael-WA-BOT"

echo "========================================="
echo "  Instalador automático - Raphael WA-BOT"
echo "========================================="

# Detectar si necesita sudo
if [ "$EUID" -eq 0 ]; then
  SUDO=""
else
  SUDO="sudo"
fi

# Detectar entorno (Termux vs Ubuntu/Debian)
if [ -d "/data/data/com.termux/files/usr" ]; then
  echo "[*] Entorno detectado: Termux"
  pkg update -y && pkg upgrade -y
  pkg install -y git nodejs-lts ffmpeg libwebp python clang make
elif command -v apt-get >/dev/null 2>&1; then
  echo "[*] Entorno detectado: Ubuntu / Debian"
  $SUDO apt-get update -y
  $SUDO apt-get install -y git curl ffmpeg build-essential python3 ca-certificates

  # Instalar Node.js 20 si no existe o es menor a v20
  NODE_MAJOR=$(node -v 2>/dev/null | sed 's/v//' | cut -d. -f1 || echo 0)
  if [ "$NODE_MAJOR" -lt 20 ]; then
    echo "[*] Instalando Node.js 20 LTS..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | $SUDO -E bash -
    $SUDO apt-get install -y nodejs
  fi

  # Instalar PM2 para que no se cierre al salir de Termius
  if ! command -v pm2 >/dev/null 2>&1; then
    echo "[*] Instalando PM2..."
    $SUDO npm install -g pm2
  fi
fi

# Clonar o actualizar repositorio
if [ -d "$DIR_NAME" ]; then
  echo "[*] La carpeta $DIR_NAME ya existe. Actualizando..."
  cd "$DIR_NAME"
  git pull --ff-only
else
  echo "[*] Clonando repositorio..."
  git clone --depth 1 "$REPO_URL" "$DIR_NAME"
  cd "$DIR_NAME"
fi

mkdir -p tmp core/db core/banners Sessions data uploads

echo "[*] Instalando dependencias de Node.js..."
npm install --no-audit --no-fund

echo "========================================="
echo "  Instalación completada."
echo "  Para vincular (primera vez): cd $DIR_NAME && npm start"
echo "  Para dejarlo 24/7 en Termius: pm2 start index.js --name raphael && pm2 save"
echo "========================================="
