# Infinity Stream — Residential Phone Relay (`Infinity_Relay`)

Run a zero-dependency local YouTube audio extraction relay (`127.0.0.1:8787`) inside Termux on your phone, exposed over HTTPS via `cloudflared` with **automatic live URL sync** to `Infinity Master` so you never have to re-edit Vercel Environment Variables.

---

## Security Guarantees

- **Zero third-party npm packages** — uses only built-in `node:http` and `node:crypto` (no `fs`, no `child_process`).
- **Localhost-only bind (`127.0.0.1:8787`)** — devices on your Wi-Fi/hotspot cannot reach it directly.
- **Shared secret (`X-Relay-Secret`)** — verified via constant-time `crypto.timingSafeEqual`.
- **SSRF allowlist** — only forwards requests to `https://*.googlevideo.com`.
- **No exposed secrets in shell history or `ps`** — `start-relay.sh` stores secrets in `~/.infinity-relay.env` (`chmod 600`) and passes `X-API-Key` to `curl` via a `600` temp header file.

---

## Option 1 (Recommended — Free Forever, Zero Domain Needed): Auto-Sync Permanent Tunnel

1. In Termux (first time only):
   ```bash
   pkg update && pkg upgrade -y
   pkg install -y nodejs cloudflared curl
   curl -fsSL https://raw.githubusercontent.com/AdityaJadhav9881/INFINITY_SONG/main/relay/relay.mjs -o relay.mjs
   curl -fsSL https://raw.githubusercontent.com/AdityaJadhav9881/INFINITY_SONG/main/relay/start-relay.sh -o start-relay.sh
   chmod +x start-relay.sh
   ```
2. Run in **one single Termux tab**:
   ```bash
   ./start-relay.sh
   ```
   - On the first run, it asks once for your `RELAY_SECRET` (same as `INFINITY_EXTRACTOR_SECRET` in Vercel) and `INFINITY_MASTER_API_KEY`.
   - It starts `node relay.mjs`, opens the Cloudflare tunnel, automatically pushes the live URL to `Infinity Master`, and auto-reconnects if your phone switches between Wi-Fi and 4G/5G.

---

## Option 2 (True Static Domain — Optional, If You Own a Domain on Cloudflare)

If you add a domain to Cloudflare Free DNS + Zero Trust -> Tunnels (`http://127.0.0.1:8787`):
1. Put these two lines inside `~/.infinity-relay.env`:
   ```bash
   TUNNEL_TOKEN='YOUR_CLOUDFLARE_TUNNEL_TOKEN'
   STATIC_RELAY_URL='https://relay.yourdomain.com'
   ```
2. Run `./start-relay.sh` — it keeps a single static URL (`https://relay.yourdomain.com`) forever.
