# Deploy AutoPost on one Linux server

This runs the whole app on one Ubuntu server with Docker: PostgreSQL, Redis, the web dashboard, the
worker (with ffmpeg) and Caddy, which gets a free HTTPS certificate automatically. Only ports 80 and 443
are open to the internet.

It works on any Ubuntu 22.04/24.04 server: **Oracle Cloud Always Free** (recommended, free), DigitalOcean,
or any other VPS. Minimum is **2 GB RAM** (the Next.js build needs it); Oracle's free ARM server has far more.

---

## 1. Get a server

### Oracle Cloud Always Free
1. Sign up at **cloud.oracle.com** ("Start for free"). Card verification only; Always Free resources cost nothing.
   Choose a **home region** near you (e.g. Mumbai or Hyderabad). It can't be changed later.
2. **Compute → Instances → Create instance**
   - Image: **Canonical Ubuntu 24.04**
   - Shape: **Ampere (VM.Standard.A1.Flex)**, 2 OCPU, 12 GB RAM (inside the free limit)
   - SSH keys: **Generate a key pair** and **download the private key** (keep it safe)
   - Create. Note the **Public IP address**.
   - If it says *out of capacity*, try again later or pick another availability domain.
3. **Open ports 80 and 443:** Instance → **Virtual cloud network** → **Security Lists** → *Default Security List* →
   **Add Ingress Rules**: Source `0.0.0.0/0`, TCP, destination port `80`; add another for `443`.

---

## 2. Get a domain and point it at the server

Google sign-in needs a real domain (not an IP). Any registrar works; a `.in`/`.me`/`.xyz` domain is cheap.
Free option: a subdomain from **duckdns.org** (e.g. `ravi-autopost.duckdns.org`).

Create an **A record**: `your-domain` → `server public IP`. Check it with `nslookup your-domain`.

---

## 3. Install Docker on the server

From your PC (PowerShell), connect with the downloaded key:

```powershell
ssh -i "C:\path\to\ssh-key.key" ubuntu@SERVER_IP
```

On the server:

```bash
sudo apt-get update && sudo apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker

# Oracle Ubuntu images also block ports in the OS firewall; open 80/443 there too:
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo apt-get install -y iptables-persistent && sudo netfilter-persistent save
```

---

## 4. Get the code and fill in the settings

```bash
git clone https://github.com/Ravi-Paghadiyal/Youtube-Automation.git autopost
cd autopost
cp deploy/.env.production.example deploy/.env.production
openssl rand -hex 32   # run 4 times: POSTGRES_PASSWORD, AUTH_SECRET, TOKEN_ENCRYPTION_KEY, and a spare
nano deploy/.env.production
```

Fill in `DOMAIN`, the secrets, `ADMIN_EMAIL` / `ADMIN_PASSWORD`, and your Google (`YT_*`) and Meta (`META_*`)
keys. Save with `Ctrl+O`, `Enter`, `Ctrl+X`. **Back up `TOKEN_ENCRYPTION_KEY` somewhere safe.**

---

## 5. Start it

```bash
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production up -d --build
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production exec web npm run db:seed
```

The first build takes 5–10 minutes. Then open `https://your-domain`. Caddy gets the certificate on the
first visit, and you sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

Check: `https://your-domain/api/health` should show `{"ok":true,"db":"connected",...}`.

---

## 6. Register the live URLs

**Google Cloud → Google Auth Platform**
- **Clients** → your web client → **Authorized redirect URIs** → add `https://your-domain/api/oauth/youtube/callback`
- **Branding** → App home page `https://your-domain`, Privacy policy `https://your-domain/privacy`,
  Terms `https://your-domain/terms`, and add `your-domain` under **Authorized domains**

**Meta app**
- Facebook Login → Settings → **Valid OAuth Redirect URIs** → `https://your-domain/api/oauth/instagram/callback`
- App settings → Basic → Privacy Policy URL `https://your-domain/privacy`, Terms URL `https://your-domain/terms`,
  User data deletion → `https://your-domain/privacy`

Then connect your channels again on **Accounts**. Tokens from the local app don't carry over.

---

## Everyday commands (on the server, inside `autopost/`)

```bash
D="docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production"
$D ps                         # status
$D logs -f worker             # watch publishing
git pull && $D up -d --build  # update to the latest code from GitHub
$D restart worker             # restart the worker
```

**Backup the database** (run daily, e.g. with `crontab -e`):

```bash
$D exec -T postgres pg_dump -U autopost autopost | gzip > ~/autopost-$(date +%F).sql.gz
```

Uploaded videos live in the `autopost_media` Docker volume. Delete old videos from the Library to keep the disk free.
