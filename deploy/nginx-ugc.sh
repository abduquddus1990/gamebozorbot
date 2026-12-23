#!/usr/bin/env bash
# Bir martalik: serverdagi nginx sozlamasiga /api/ugc/ blokini qo'shadi (o'yin yaratish uchun kattaroq so'rovlar).
# Ishga tushirish: cd ~/games-hub && bash deploy/nginx-ugc.sh
set -euo pipefail
CONF=/etc/nginx/sites-available/gamehub
if sudo grep -q "location /api/ugc/" "$CONF"; then
  echo "Allaqachon qo'shilgan ✅"
  exit 0
fi
sudo cp "$CONF" "$CONF.bak.$(date +%s)"
sudo python3 - "$CONF" <<'PY'
import sys
p = sys.argv[1]
s = open(p).read()
block = """    location /api/ugc/ {
        proxy_pass http://127.0.0.1:8090;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 30s;
        client_max_body_size 64k;
    }

"""
s = s.replace("    location /api/ {", block + "    location /api/ {")
open(p, "w").write(s)
PY
sudo nginx -t && sudo systemctl reload nginx && echo "nginx yangilandi ✅"
