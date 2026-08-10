# Deploy MaxiSteel (anti-overload / anti-502)

## Masalah yang diatasi
VPS ~2 GB sering overload jika `next dev` + Cursor/VS Code Remote jalan bareng. Proses Next mati → nginx di port 80 tidak punya backend di `:3000` → **502**.

## Aturan
- **Produksi:** hanya `systemd` service `maxisteel` (`next start`), bukan `npm run dev`.
- Jangan jalankan `next dev` bersamaan dengan production di server yang sama.
- Saat pegawai memakai app, tutup Cursor/VS Code Remote di VPS bila tidak perlu.

## Unit service
File referensi: `deploy/maxisteel.service`  
Terpasang di: `/etc/systemd/system/maxisteel.service`

```bash
sudo systemctl status maxisteel
sudo systemctl restart maxisteel
sudo journalctl -u maxisteel -f
```

## Update kode & restart
```bash
cd /home/ubuntu/maxisteel
git pull
npm ci
npm run build
sudo systemctl restart maxisteel
curl -sI http://127.0.0.1:3000/ | head -5
curl -sI http://127.0.0.1/ | head -5
```

## Cek overload
```bash
free -h
ss -tlnp | grep 3000
ps aux --sort=-%mem | head -15
```

Harus ada **satu** proses `next-server` (bukan `next dev`).

## Multi-user (login)
- Tabel `app_user` + session cookie `maxisteel_app_auth`
- Apply seed: `node scripts/apply-app-users.mjs`
- Env opsional: `APP_AUTH_SECRET` (HMAC session), `COOKIE_SECURE=true` jika HTTPS
- Role: pimpinan, supervisor, admin, drafter — menu & path difilter di `proxy.ts`

## Batas memori
- `NODE_OPTIONS=--max-old-space-size=512`
- systemd `MemoryMax=768M`

Jika sering OOM / restart, naikkan VPS ke **4 GB RAM**.
