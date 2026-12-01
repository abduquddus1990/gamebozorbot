#!/usr/bin/env bash
# Kuzatuvni o'rnatish: bash deploy/monitor/install.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
sudo cp "$DIR/server-monitor.service" "$DIR/server-monitor.timer" /etc/systemd/system/
# ubuntu foydalanuvchisi boshqa xizmatlar logini o'qiy olsin
sudo usermod -aG systemd-journal ubuntu
sudo systemctl daemon-reload
sudo systemctl enable --now server-monitor.timer
systemctl list-timers server-monitor.timer --no-pager
echo "Sinov xabari yuborilmoqda..."
bash "$DIR/monitor.sh" --test
