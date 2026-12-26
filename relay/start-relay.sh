#!/usr/bin/env bash
# Infinity Stream — One-Command Termux Phone Relay + Permanent Auto-Sync Tunnel
# Starts local node relay (127.0.0.1:8787) + cloudflared in one tab and
# automatically registers the live HTTPS URL with Infinity Master so you never
# have to edit Vercel Environment Variables again.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${HOME}/.infinity-relay.env"
RELAY_PORT="${PORT:-8787}"

if [ -f "$ENV_FILE" ]; then
  # shellcheck disable=SC1090
  source "$ENV_FILE"
fi

if [ -z "${RELAY_SECRET:-}" ] || [ ${#RELAY_SECRET} -lt 24 ]; then
  printf "Enter your RELAY_SECRET (same as INFINITY_EXTRACTOR_SECRET in Vercel, >=24 chars): "
  read -rs RELAY_SECRET
  echo ""
  if [ ${#RELAY_SECRET} -lt 24 ]; then
    echo "Error: RELAY_SECRET must be at least 24 characters."
    exit 1
  fi
fi

if [ -z "${MASTER_URL:-}" ]; then
  MASTER_URL="https://infinity-master.vercel.app"
fi

if [ -z "${MASTER_API_KEY:-}" ]; then
  printf "Enter your INFINITY_MASTER_API_KEY (for automatic permanent URL sync): "
  read -rs MASTER_API_KEY
  echo ""
  if [ -z "$MASTER_API_KEY" ]; then
    echo "Error: MASTER_API_KEY is required for auto-sync."
    exit 1
  fi
fi

# Persist config safely (owner-only read/write) so future runs need zero typing
umask 077
cat > "$ENV_FILE" <<EOF
RELAY_SECRET='${RELAY_SECRET//\'/\'\\\'\'}'
MASTER_URL='${MASTER_URL//\'/\'\\\'\'}'
MASTER_API_KEY='${MASTER_API_KEY//\'/\'\\\'\'}'
TUNNEL_TOKEN='${TUNNEL_TOKEN:-}'
STATIC_RELAY_URL='${STATIC_RELAY_URL:-}'
EOF
chmod 600 "$ENV_FILE"

export PORT="$RELAY_PORT"
export RELAY_SECRET

if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock || true
  echo "[Infinity Relay] Termux wake-lock enabled."
fi

RELAY_PID=""
CF_PID=""

cleanup() {
  echo ""
  echo "[Infinity Relay] Shutting down..."
  [ -n "$CF_PID" ] && kill "$CF_PID" 2>/dev/null || true
  [ -n "$RELAY_PID" ] && kill "$RELAY_PID" 2>/dev/null || true
  if command -v termux-wake-unlock >/dev/null 2>&1; then
    termux-wake-unlock || true
  fi
}
trap cleanup EXIT INT TERM

sync_url_to_master() {
  local target_url="$1"
  local mode="${2:-quick_tunnel_auto}"
  local cfg_file
  cfg_file="$(mktemp)"
  chmod 600 "$cfg_file"
  printf 'header = "X-API-Key: %s"\nheader = "Content-Type: application/json"\n' "$MASTER_API_KEY" > "$cfg_file"
  local resp
  resp="$(curl -sS -K "$cfg_file" -w "\n%{http_code}" -X POST "${MASTER_URL%/}/api/web/relay" \
    -d "{\"relayUrl\":\"${target_url}\",\"mode\":\"${mode}\"}" || true)"
  rm -f "$cfg_file"
  local code="${resp##*$'\n'}"
  if [ "$code" = "200" ]; then
    echo "[Infinity Relay] Auto-synced live URL -> ${target_url}"
  else
    echo "[Infinity Relay] Warning: Master sync returned HTTP ${code}: ${resp%$'\n'*}"
  fi
}

# 1. Start local node relay (127.0.0.1-only)
node "${SCRIPT_DIR}/relay.mjs" &
RELAY_PID=$!
sleep 1

# Keep relay alive cleanly
if ! kill -0 "$RELAY_PID" 2>/dev/null; then
  echo "[Infinity Relay] Error: relay.mjs failed to start."
  exit 1
fi

# 2. Optional True Static Mode: Named Cloudflare Tunnel (when user provides TUNNEL_TOKEN)
if [ -n "${TUNNEL_TOKEN:-}" ]; then
  if [ -n "${STATIC_RELAY_URL:-}" ]; then
    sync_url_to_master "$STATIC_RELAY_URL" "named_static"
  fi
  echo "[Infinity Relay] Starting Named Cloudflare Tunnel (static permanent domain)..."
  while true; do
    cloudflared tunnel --no-autoupdate run --protocol http2 --token "$TUNNEL_TOKEN" || true
    echo "[Infinity Relay] Named tunnel reconnecting in 3s..."
    sleep 3
  done
fi

# 3. Default Zero-Domain Permanent Auto-Sync Mode (TryCloudflare + auto-register)
echo "[Infinity Relay] Starting Auto-Sync Tunnel (no domain needed)..."
while true; do
  LOG_PIPE="$(mktemp -u)"
  mkfifo "$LOG_PIPE"
  cloudflared tunnel --no-autoupdate --protocol http2 --url "http://127.0.0.1:${RELAY_PORT}" >"$LOG_PIPE" 2>&1 &
  CF_PID=$!

  TUNNEL_URL=""
  while IFS= read -r line; do
    printf "%s\n" "$line"
    if [ -z "$TUNNEL_URL" ]; then
      if [[ "$line" =~ (https://[a-z0-9-]+\.trycloudflare\.com) ]]; then
        TUNNEL_URL="${BASH_REMATCH[1]}"
        echo "[Infinity Relay] Waiting 3s for edge registration, then syncing to Infinity Master..."
        (sleep 3 && sync_url_to_master "$TUNNEL_URL" "quick_tunnel_auto") &
      fi
    fi
  done < "$LOG_PIPE"

  wait "$CF_PID" || true
  rm -f "$LOG_PIPE"
  echo "[Infinity Relay] Tunnel dropped (Wi-Fi/network switch?); restarting in 3s..."
  sleep 3
done
