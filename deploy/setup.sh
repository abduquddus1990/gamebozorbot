#!/usr/bin/env bash
# Bir martalik o'rnatish (bot-server'da):
#   cd ~/games-hub && DOMAIN=sening-subdomen.duckdns.org bash deploy/setup.sh
set -euo pipefail

DOMAIN="${DOMAIN:?DOMAIN kerak, masalan: DOMAIN=xxx.duckdns.org bash deploy/setup.sh}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> 1/6 Maxfiy sozlamalar (server/.env)"
if [ ! -f server/.env ]; then
  cp server/.env.example server/.env
  sed -i "s#^WEBAPP_URL=.*#WEBAPP_URL=https://$DOMAIN#" server/.env
  echo "!!! server/.env yaratildi. BOT_TOKEN va ADMIN_IDS ni yozib, skriptni qayta ishga tushir:"
  echo "    nano $ROOT/server/.env"
  exit 1
fi
grep -q '^BOT_TOKEN=[0-9]' server/.env || { echo "!!! server/.env da BOT_TOKEN to'ldirilmagan"; exit 1; }
grep -q '^DEV_ALLOW_NO_AUTH=1' server/.env && { echo "!!! Serverda DEV_ALLOW_NO_AUTH=1 bo'lishi mumkin emas"; exit 1; }
[ -f client/.env ] || { echo "!!! client/.env yo'q (VITE_BOT_APP_URL uchun): cp client/.env.example client/.env && nano client/.env"; exit 1; }

echo "==> 2/6 Python muhit"
python3 -m venv server/.venv
server/.venv/bin/pip install -q --upgrade pip
server/.venv/bin/pip install -q -r server/requirements.txt
(cd server && .venv/bin/python -m tests.test_api)

echo "==> 3/6 Klientni yig'ish (Node $(node -v))"
cd client
npm ci --no-audit --no-fund
npm run build
cd ..

echo "==> 4/6 nginx"
sudo cp deploy/nginx-gamehub.conf /etc/nginx/sites-available/gamehub
sudo sed -i "s/server_name DOMAIN;/server_name $DOMAIN;/" /etc/nginx/sites-available/gamehub
sudo ln -sf /etc/nginx/sites-available/gamehub /etc/nginx/sites-enabled/gamehub
# nginx 'ubuntu' uy papkasidagi fayllarni o'qiy olsin
chmod o+x /home/ubuntu /home/ubuntu/games-hub /home/ubuntu/games-hub/client
sudo nginx -t && sudo systemctl reload nginx

echo "==> 5/6 SSL (certbot)"
sudo certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect || \
  echo "!!! certbot xato berdi — DuckDNS IP to'g'ri ekanini tekshir va qayta urin: sudo certbot --nginx -d $DOMAIN"

echo "==> 6/6 systemd"
sudo cp deploy/gamehub.service /etc/systemd/system/gamehub.service
sudo systemctl daemon-reload
sudo systemctl enable --now gamehub
sleep 2
systemctl --no-pager status gamehub | head -5
curl -s "https://$DOMAIN/api/health" && echo "  <- API ishlayapti"
echo "Tayyor: https://$DOMAIN"
