# Rateena ERP — Permanent Server Setup Guide

Everything needed to run the system 24/7 on your own server (instead of Render/Neon trial).
Recommended: **Contabo Cloud VPS 4 (Germany)** — 4 vCPU / 8 GB RAM / 200 GB SSD, monthly billing.
Any Ubuntu 22.04+ VPS with 2 GB RAM works.

---

## 1. Server prerequisites (Ubuntu)

```bash
sudo apt update && sudo apt upgrade -y
# Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs git postgresql-client nginx certbot python3-certbot-nginx
node -v   # v20.x
```

## 2. Database

Option A — managed (easiest): keep the current **Neon** database; just use its connection string.
Option B — on the same server:

```bash
sudo apt install -y postgresql-16
sudo -u postgres psql -c "CREATE USER rateena WITH PASSWORD 'CHANGE_ME_STRONG';"
sudo -u postgres psql -c "CREATE DATABASE rateena OWNER rateena;"
```

Connection string format: `postgresql://rateena:PASSWORD@localhost:5432/rateena`

## 3. Deploy the app

```bash
cd /opt
git clone https://github.com/mhmadhashimm-spec/rateena-erp.git
cd rateena-erp
npm install
```

Create `.env.local` in the app folder (never commit this file):

```env
DATABASE_URL=postgresql://rateena:PASSWORD@localhost:5432/rateena
APP_ENCRYPTION_KEY=<32+ random chars>
RATEENA_PRODUCTION=1
```

First-time database preparation (only for a brand-new empty database):

```bash
npm run build
# then run the schema push + seed once if starting from scratch,
# or restore a backup SQL from the admin panel (الإدارة ← قاعدة البيانات ← استعادة)
```

Every start runs the idempotent migrations automatically (same order as `render.yaml`):

```bash
node scripts/migrate-branches.mjs && node scripts/migrate-fx.mjs && node scripts/migrate-workshop.mjs \
&& node scripts/migrate-credit.mjs && node scripts/migrate-imports.mjs && node scripts/migrate-periods.mjs \
&& node scripts/migrate-fleet.mjs && node scripts/migrate-proforma.mjs
```

## 4. Run it permanently (systemd)

`/etc/systemd/system/rateena.service`:

```ini
[Unit]
Description=Rateena ERP
After=network.target postgresql.service

[Service]
WorkingDirectory=/opt/rateena-erp
ExecStart=/bin/bash -c 'set -a; source .env.local; set +a; npx next start -H 127.0.0.1 -p 3000'
Restart=always
RestartSec=5
User=root

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now rateena
sudo systemctl status rateena
```

## 5. HTTPS (public domain)

Point your domain (e.g. `erp.rateena.com`) A-record to the server IP, then:

```bash
sudo certbot --nginx -d erp.rateena.com
# reverse-proxy target in nginx: http://127.0.0.1:3000
```

## 6. Backups (built in — nothing extra to install)

- **Automatic daily backup**: on the first app activity of each day, the system writes a full SQL
  dump to `storage/backups/auto-<timestamp>.sql` (uses `pg_dump` if present, otherwise a built-in
  logical dump — both verified).
- **Retention**: backups older than **30 days** are deleted automatically
  (change in الإدارة ← الإعدادات ← «الاحتفاظ بالنسخ التلقائية (يوم)»).
- **Manual backup anytime**: الإدارة ← قاعدة البيانات ← «إنشاء نسخة احتياطية».
- **Strong recommendation**: also copy `storage/backups/` to an off-server location
  (Google Drive / second disk) — e.g. a weekly `rclone copy` cron job. A backup on the same
  disk only protects against logical mistakes, not disk failure.

## 7. Updating later

```bash
cd /opt/rateena-erp
git pull
npm install
npm run build
sudo systemctl restart rateena
```

Migrations run automatically on each start and are safe to re-run.

## 8. Security checklist before real production use

- [ ] Rotate `APP_ENCRYPTION_KEY` and the admin password (the trial secrets were shared in chat).
- [ ] PostgreSQL not exposed to the internet (bind localhost / firewall).
- [ ] HTTPS enforced (Certbot above) and HSTS if available.
- [ ] Daily off-server backup copy configured (section 6).
- [ ] Remove unused user accounts; keep `super_admin` only for the owner.
