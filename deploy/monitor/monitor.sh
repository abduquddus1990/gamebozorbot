#!/usr/bin/env bash
# Server kuzatuvi: har 5 daqiqada (systemd timer) ishlaydi, muammo bo'lsa adminga Telegram xabar yuboradi.
#   Qo'lda sinash:      bash deploy/monitor/monitor.sh --test     (hozirgi holatni yuboradi)
#   O'rnatish:          bash deploy/monitor/install.sh
# Holat ~/.monitor-state da saqlanadi: bir muammo haqida qayta-qayta yozmaslik uchun.
set -uo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$DIR/../.." && pwd)"
# shellcheck source=monitor.conf
source "${MONITOR_CONF:-$DIR/monitor.conf}"  # sinovda boshqa fayl berish mumkin
STATE="${MONITOR_STATE:-$HOME/.monitor-state}"
mkdir -p "$STATE"
# Bir vaqtda faqat bitta nusxa (taymer va qo'lda --test ustma-ust tushmasin)
exec 9>"$STATE/lock"
flock -w 120 9 || exit 0

env_get() { grep -E "^$1=" "$ROOT/server/.env" | head -1 | cut -d= -f2- | tr -d '\r' | xargs; }
TOKEN="$(env_get BOT_TOKEN)"
ADMINS="$(env_get ADMIN_IDS | tr ',' ' ')"
HOST="${MONITOR_TAG:-}$(hostname)"

# Kuzatuv kanali: bot uni admin qilinganda shu faylga yozadi (server/data/alert_chat). Bo'lmasa — adminlarga shaxsan.
ALERT_FILE="${ALERT_FILE:-$ROOT/server/data/alert_chat}"

send_to() {
  local id="$1" text="$2" res
  res="$(curl -s -m 15 "https://api.telegram.org/bot$TOKEN/sendMessage" \
    --data-urlencode "chat_id=$id" --data-urlencode "text=$text" -d parse_mode=HTML -d disable_web_page_preview=true)"
  # Yuborilmasa — logga (journalctl -u server-monitor); masalan admin botni /start qilmagan bo'lsa
  case "$res" in *'"ok":true'*) echo "xabar yuborildi: $id"; return 0 ;; *) echo "XABAR YUBORILMADI ($id): $res" >&2; return 1 ;; esac
}

send() {
  local text="$1" chan id
  chan="$(tr -d ' \r\n' < "$ALERT_FILE" 2>/dev/null)"
  if [ -n "$chan" ] && send_to "$chan" "$text"; then return; fi
  for id in $ADMINS; do send_to "$id" "$text"; done
}
esc() { sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }

declare -A NOW=()     # holat muammolari (tuzalguncha davom etadi): kalit -> matn
EVENTS=()              # bir martalik hodisalar (xato loglari, qayta ishga tushish)
problem() { NOW["$1"]="$2"; }
event() { EVENTS+=("$1"); }

LAST_RUN_FILE="$STATE/last_run"
SINCE="$(cat "$LAST_RUN_FILE" 2>/dev/null || date -d '-5 min' '+%Y-%m-%d %H:%M:%S')"
RUN_STARTED="$(date '+%Y-%m-%d %H:%M:%S')"

# ---------------------------------------------------------------- 1) xizmatlar
for s in $SERVICES; do
  if ! systemctl is-active --quiet "$s"; then
    problem "svc_$s" "🔴 <b>$s</b> ishlamayapti ($(systemctl is-active "$s" 2>&1))"
  fi
  n="$(systemctl show "$s" -p NRestarts --value 2>/dev/null || echo 0)"
  prev="$(cat "$STATE/restarts_$s" 2>/dev/null || echo "$n")"
  [ "${n:-0}" -gt "${prev:-0}" ] 2>/dev/null && event "🔁 <b>$s</b> o'zi qayta ishga tushdi ($((n - prev)) marta) — sababini: journalctl -u $s"
  echo "$n" > "$STATE/restarts_$s"

  # Yangi xatolar logda (nginx'dan tashqari)
  if [ "$s" != nginx ]; then
    errs="$(journalctl -u "$s" --since "$SINCE" --no-pager -o cat 2>/dev/null | grep -E 'Traceback|ERROR|Error:|CRITICAL|Conflict' | grep -v CLIENT_ERROR)"
    # Bir xizmat bo'yicha log xabari 30 daqiqada ko'pi bilan 1 marta (uzluksiz xato spam bo'lmasin)
    lastlog="$(cat "$STATE/logalert_$s" 2>/dev/null || echo 0)"
    if [ -n "$errs" ] && [ $(( $(date +%s) - lastlog )) -ge 1800 ]; then
      date +%s > "$STATE/logalert_$s"
      cnt="$(printf '%s\n' "$errs" | wc -l)"
      first="$(printf '%s\n' "$errs" | head -2 | cut -c1-200 | esc)"
      event "⚠️ <b>$s</b> logida $cnt ta xato:
<code>$first</code>"
    fi
  fi
done

# ---------------------------------------------------------------- 2) Mini App xatolari (telefonlardan)
cerr="$(journalctl -u gamehub --since "$SINCE" --no-pager -o cat 2>/dev/null | grep CLIENT_ERROR)"
if [ -n "$cerr" ]; then
  cnt="$(printf '%s\n' "$cerr" | wc -l)"
  first="$(printf '%s\n' "$cerr" | head -3 | sed 's/.*CLIENT_ERROR //' | cut -c1-180 | esc)"
  event "📱 Mini App'dan $cnt ta xato:
<code>$first</code>
Batafsil: botda /errors"
fi

# ---------------------------------------------------------------- 3) saytlar tashqaridan
for u in $URLS; do
  code="000"
  for attempt in 1 2; do
    code="$(curl -s -o /dev/null -m 15 -w '%{http_code}' "$u")"
    [[ "$code" =~ ^[23] ]] && break
    sleep 5
  done
  [[ "$code" =~ ^[23] ]] || problem "url_$u" "🌐 $u ochilmayapti (HTTP $code)"
done

# ---------------------------------------------------------------- 4) SSL sertifikatlar
for u in $URLS; do
  d="$(echo "$u" | sed -E 's#https://([^/]+).*#\1#')"
  end="$(echo | openssl s_client -connect "$d:443" -servername "$d" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)"
  [ -z "$end" ] && continue
  days=$(( ( $(date -d "$end" +%s) - $(date +%s) ) / 86400 ))
  [ "$days" -lt "$CERT_WARN_DAYS" ] && problem "cert_$d" "🔐 $d sertifikati $days kunda tugaydi — sudo certbot renew"
done

# ---------------------------------------------------------------- 5) xotira va disk
avail="$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)"
[ "$avail" -lt "$MIN_AVAILABLE_MB" ] && problem "mem" "🧠 Bo'sh xotira kam: ${avail} MB (chegara ${MIN_AVAILABLE_MB} MB)"
disk="$(df --output=pcent / | tail -1 | tr -dc '0-9')"
[ "$disk" -gt "$MAX_DISK_PCT" ] && problem "disk" "💾 Disk ${disk}% to'lgan"

# ---------------------------------------------------------------- xabar yuborish
now_s="$(date +%s)"
msg=""
for k in "${!NOW[@]}"; do
  f="$STATE/p_$(echo "$k" | md5sum | cut -c1-12)"
  last="$(sed -n 2p "$f" 2>/dev/null || echo 0)"
  if [ ! -f "$f" ] || [ $((now_s - last)) -ge $((REPEAT_MIN * 60)) ]; then
    msg+="${NOW[$k]}"$'\n'
    printf '%s\n%s\n' "${NOW[$k]}" "$now_s" > "$f"
  fi
done
# Tuzalgan muammolar
for f in "$STATE"/p_*; do
  [ -f "$f" ] || continue
  text="$(sed -n 1p "$f")"
  still=0
  for k in "${!NOW[@]}"; do [ "${NOW[$k]}" = "$text" ] && still=1; done
  [ "$still" = 0 ] && { msg+="✅ Tiklandi: $text"$'\n'; rm -f "$f"; }
done
for e in "${EVENTS[@]}"; do msg+="$e"$'\n'; done

if [ "${1:-}" = "--test" ]; then
  msg="🧪 Kuzatuv sinovi ($HOST): ${#NOW[@]} ta muammo, ${#EVENTS[@]} ta hodisa. Bo'sh xotira ${avail} MB, disk ${disk}%.
${msg:-Hammasi joyida ✅}"
fi
[ -n "$msg" ] && send "🖥 <b>$HOST</b>
$msg"
echo "$RUN_STARTED" > "$LAST_RUN_FILE"
exit 0
