#!/usr/bin/env bash
# Yangilash: cd ~/games-hub && bash deploy/update.sh
# Testlar yoki build o'tmasa — eski versiya ishlashda davom etadi.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

git pull --ff-only

server/.venv/bin/pip install -q -r server/requirements.txt
(cd server && .venv/bin/python -m tests.test_api && .venv/bin/python -m tests.test_ugc && .venv/bin/python -m tests.test_videozavod)

# Yangi build'ni alohida papkaga yig'ib, keyin bir zumda almashtiramiz
cd client
npm ci --no-audit --no-fund
npx tsc --noEmit
npx vite build --outDir dist-new --emptyOutDir
rm -rf dist-old
[ -d dist ] && mv dist dist-old
mv dist-new dist
cd ..

sudo systemctl restart gamehub
sleep 2
systemctl is-active gamehub && echo "Yangilandi ✅"
