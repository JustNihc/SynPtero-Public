<div align="center">
  <img src="extensions/synptero/icon.png" alt="SynPtero Logo" width="96" height="96" />
  <h1>SynPtero</h1>
  <p>
    <strong>One-command, zero-prompt installer &amp; all-in-one Admin Control Center for Pterodactyl Panel v2 &amp; Wings (stock Panel v2 UI — no custom theme).</strong>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Pterodactyl-v2-087dc1?style=flat-square" alt="Pterodactyl v2" />
    <img src="https://img.shields.io/badge/OS-Ubuntu%20%2F%20Debian-E95420?style=flat-square" alt="Ubuntu / Debian" />
    <img src="https://img.shields.io/badge/PHP-8.3-777BB4?style=flat-square" alt="PHP 8.3" />
    <img src="https://img.shields.io/badge/Setup-Zero%20Prompts-22c55e?style=flat-square" alt="Zero Prompts" />
  </p>
</div>

---

## Overview

**SynPtero** turns a fresh (or messy) Ubuntu/Debian server into a fully configured **Pterodactyl Panel v2** game & application hosting panel in a single command—with **zero interactive prompts**.

Once installation finishes, you don't need to touch the Ubuntu console again. Every ongoing task—domains, HTTPS/SSL, **playit.gg** or **Cloudflare Tunnels**, customer/admin accounts, node port allocations, multi-core large-file archiving, MariaDB database hosts, ~320 official eggs, UFW firewall, live service logs, and system updates—is built directly into **`Admin → SynPtero`** inside the Panel.

---

## Requirements

- **OS:** Ubuntu 22.04 / 24.04 / 26.04 LTS (newest Ubuntu Server) or Debian 12+ (64-bit, `amd64` or `arm64`)
- **Privileges:** `root` or `sudo` access
- **Virtualization:** Bare metal, KVM, or any VPS/VM that supports Docker
- **Network:** Active internet connection during installation

> **Note:** By default, `install.sh` performs a clean-slate setup and removes older Pterodactyl/Wings installations and legacy PHP versions so there are no leftover conflicts. To preserve existing server files in `/var/lib/pterodactyl` or skip cleanup, see [Optional Pre-Install Configuration](#optional-pre-install-configuration).

---

## Quick Start

Run these four commands on your Ubuntu/Debian server:

```bash
sudo apt update && sudo apt install -y git
git clone https://github.com/JustNihc/SynPtero-Public.git
cd SynPtero-Public
sudo bash install.sh
```

There are **zero prompts**. When the installer finishes, it prints your Panel URL and saves a root-only summary to `/root/synptero-credentials.txt`.

### First Login & Default Credentials

Open **`http://<your-server-ip>`** in your browser and sign in:

| Setting | Default Value | Where to Change in the Panel |
| --- | --- | --- |
| **Admin Email** | `admin@example.com` | **Admin → SynPtero → Accounts & Settings** |
| **Admin Username** | `admin` | **Admin → SynPtero → Accounts & Settings** |
| **Admin Password** | `admin` | **Admin → SynPtero → Accounts & Settings** |
| **MariaDB User / Password** | `pterodactyl` / `admin` | **Admin → SynPtero → Database Hosts** |
| **SSL & Mail Email** | `admin@example.com` | **Admin → SynPtero → Accounts & Settings** |

> **Important:** Immediately after your first login, open **Admin → SynPtero** to change the default admin password and rotate the default MariaDB password before exposing the panel to the internet.

---

## Optional Pre-Install Configuration

If you want custom credentials, timezone, or cleanup behavior **before** running `install.sh`, copy `config.example.env` to `config.env`:

```bash
cp config.example.env config.env
nano config.env
sudo bash install.sh
```

Available options in `config.env` (`config.env` is git-ignored so secrets are never committed):

| Variable | Default | Description |
| --- | --- | --- |
| `ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` | `admin@example.com`, `admin`, `admin` | Initial admin login |
| `DB_USER`, `DB_PASSWORD`, `DB_HOST_USER`, `DB_HOST_PASSWORD` | `pterodactyl`, `admin` | MariaDB panel & database host credentials |
| `PANEL_HOST` | *(auto-detected LAN IP)* | Initial hostname or IP for the panel |
| `TIMEZONE` | `UTC` | PHP & Panel timezone |
| `PLAYIT_SECRET_KEY` | *(empty)* | Optional pre-linked playit.gg agent key |
| `KEEP_SERVER_DATA` | `n` | Set to `y` to keep existing `/var/lib/pterodactyl` files during cleanup |
| `SKIP_CLEANUP` | `n` | Set to `y` to skip removing old Pterodactyl/PHP packages |

---

## What `install.sh` Does Automatically

1. **Clean Slate Cleanup**
   Stops legacy `pteroq`, `wings`, `apache2`, `caddy`, and tunnel services; cleans old `/var/www/pterodactyl`, `/etc/pterodactyl`, `/usr/local/bin/wings`, old systemd units and cron jobs; resets the `panel` database; purges legacy PHP (`7.x`–`8.2`); prunes stopped Docker containers and dangling images; runs `apt autoremove --purge`.
2. **Full OS & Dependency Stack**
   Runs `apt update && apt upgrade` and installs **PHP 8.3** (with all Panel v2 extensions), **MariaDB** (`bind-address=0.0.0.0`), **Redis**, **NGINX**, **Composer**, **Certbot**, **Docker**, latest **Wings**, **playit.gg**, **cloudflared**, and multi-core archive tools (`pigz`, `zstd`, `unzip`, `zip`, `p7zip-full`).
3. **Latest Pterodactyl Panel v2**
   Fetches the newest `v2.*` release from GitHub, configures Redis cache/session/queue, runs migrations & seeders, creates the initial admin user, starts the `pteroq` queue worker, and configures the Laravel scheduler cron.
4. **SynPtero Admin Control Center (Stock Panel v2 Theme)**
   Keeps the clean default Pterodactyl Panel v2 UI and installs `extensions/synptero` (**Admin → SynPtero** control center) with no custom third-party theme bundled.
5. **~320 Official Eggs Preinstalled & Grouped**
   Imports the full official catalog from `eggs.pterodactyl.io` in parallel and sorts them into clean, color-coded Pterodactyl v2 Tag groups (**Minecraft**, **Minecraft: Bedrock**, **Game Servers**, **Survival & Sandbox**, **Source Engine**, **Garry's Mod**, **Rust**, **FiveM**, **Discord & Chat Bots**, **Databases**, **Voice Servers**, **Web Apps & Runtimes**, **Applications & Tools**).
6. **`main node` + Fast Ports Preset + Large-File Tuning**
   Creates `main node`, generates `/etc/pterodactyl/config.yml`, starts Wings, tunes NGINX/PHP/Panel/Wings for large files (2 GB uploads, 900s timeouts, OPcache, 600s Panel→Wings timeout), and allocates ~160 common game/web/proxy ports so server creation dropdowns stay instant.
7. **Preinstalled MariaDB Database Hosts**
   Registers `Local MariaDB (Container)` (`172.18.0.1:3306`, linked to `main node`) and `Host MariaDB (Server IP)` ready for game servers out of the box.
8. **Firewall & Hardened Permissions**
   Configures UFW with safe defaults (SSH, HTTP/HTTPS, Wings 8080/2022, game ports), locks `.env` to `640` and logs to `600`, and sets up passwordless scoped `sudo` exclusively for `/usr/local/sbin/synptero-ctl`.

---

## In-Panel Control Center (`Admin → SynPtero`)

Everything is organized into **9 tabs** inside **Admin → SynPtero** (`/panel/synptero`), strictly restricted to root admin accounts. Click any section below to inspect details:

<details>
<summary><strong>1. Outside Forwarding &amp; SSL</strong> — playit.gg, Cloudflare Tunnels, sslip.io, or Custom Domain HTTPS</summary>

- **playit.gg Agent (Preinstalled):** Generate a one-click `https://playit.gg/claim/...` link directly in the browser or paste a secret key, inspect live tunnel status/logs, and route Panel (`127.0.0.1:80`), Wings (`127.0.0.1:8080`), and game servers (`127.0.0.1:<port>`) without port forwarding.
- **Direct IP (HTTP):** Ready immediately on `http://<server-ip>`.
- **Free Auto-Domain HTTPS (`sslip.io`):** Automatic Let's Encrypt SSL with no custom domain required.
- **Cloudflare Quick &amp; Named Tunnels:** Instant `trycloudflare.com` HTTPS or custom-domain Zero Trust tunnels with zero open ports.
- **Custom Domain HTTP / HTTPS:** Automatic NGINX, `APP_URL`, Certbot SSL, and Wings `config.yml` synchronization.

</details>

<details>
<summary><strong>2. Accounts &amp; Settings</strong> — Admin vs Customer isolation, SMTP Mail &amp; APP_KEY backup</summary>

- Create and manage **Customer (Servers Only — No Admin Access)** accounts vs **Root Admin** accounts.
- Update admin Email, Username, Name, and Password directly in the browser.
- Configure Panel Name, Timezone, Default Email, and SMTP Mail settings.
- Reveal and copy your `APP_KEY` backup safely.

</details>

<details>
<summary><strong>3. Main Node &amp; Ports</strong> — Fast ~160 common ports preset + custom port allocator</summary>

- Uses a curated ~160 common game/web/proxy ports preset so Pterodactyl's Create Server allocation dropdown loads instantaneously.
- Add any custom single port or port range (`1025–65535`) anytime, update the player-facing display IP/domain alias, and edit Wings RAM, Disk, Upload, and FQDN limits with automatic `config.yml` sync.

</details>

<details>
<summary><strong>4. Subdomain Manager</strong> — One-click server subdomains with Cloudflare Auto-DNS (A/CNAME + SRV) &amp; Manual mode</summary>

- Connect a **Cloudflare API Token** (`Zone:DNS:Edit`, encrypted at rest) to auto-import all your active domains and automatically create/delete `A` / `CNAME` + `SRV` records (`_minecraft._tcp`, `_ts3._udp`, `_cfx._udp`, or custom SRV) so players join with `hub.yourdomain.com` without typing a port.
- Also works without Cloudflare in **Manual / Alias mode** (updates the server's Pterodactyl display address and shows the exact DNS records to copy).

</details>

<details>
<summary><strong>5. Fast Files &amp; Performance</strong> — 2 GB uploads, 900s timeouts &amp; multi-core Archive/Extract</summary>

- **One-Click Large-File Optimizer:** Raises NGINX &amp; PHP uploads to 2 GB (900s timeout, OPcache, 64k FastCGI buffers), Panel→Wings Guzzle timeout to 600s, Wings upload to 1 GB, disables slow boot permission scans, and tunes backup compression.
- **Fast Multi-Core Archive &amp; Extract:** Uses `pigz`, `zstd`, `unzip`, `7z`, and `.tar` across all CPU cores in the background with automatic ownership repair—handling 10+ GB worlds and modpacks with zero browser timeouts.

</details>

<details>
<summary><strong>6. Database Hosts</strong> — Preinstalled MariaDB hosts &amp; one-click credential rotation</summary>

- Ready out of the box with `Local MariaDB (Container)` (`172.18.0.1:3306`) and `Host MariaDB (Server IP)`.
- Rotate the MariaDB username and password across MariaDB grants, Panel `.env`, and all registered Database Hosts in one click.

</details>

<details>
<summary><strong>7. Egg Library</strong> — ~320 official eggs preinstalled &amp; color-coded by Tag</summary>

- Pre-imports the official catalog from `eggs.pterodactyl.io` grouped into **Minecraft**, **Minecraft: Bedrock**, **Game Servers**, **Survival &amp; Sandbox**, **Source Engine**, **Garry's Mod**, **Rust**, **FiveM**, **Discord &amp; Chat Bots**, **Databases**, **Voice Servers**, **Web Apps &amp; Runtimes**, and **Applications &amp; Tools**.
- Re-sync newly released official eggs anytime in one click.

</details>

<details>
<summary><strong>8. Firewall, Services &amp; Logs</strong> — Safe UFW presets, service controls &amp; live browser logs</summary>

- Toggle UFW with safe presets (keeps SSH, Panel, Wings, and game ports reachable) and open/remove custom ports.
- Start, stop, or restart NGINX, PHP-FPM, MariaDB, Redis, Queue Worker, Wings, Docker, playit.gg, and Cloudflared.
- Read live logs for Wings, playit.gg, Queue Worker, NGINX, Cloudflare Tunnel, and Install right inside the Panel.

</details>

<details>
<summary><strong>9. Updates &amp; Cleanup</strong> — One-click background updates, Safe Cleanup &amp; Reboot</summary>

- Update **Everything**, **Panel v2**, **Wings**, **SynPtero Extension**, or **OS Packages** in the background with live log streaming, run **Safe Cleanup**, or **Reboot Server** cleanly.

</details>

---

## CLI Updater (Optional)

You can also run updates from SSH anytime:

```bash
cd SynPtero-Public
sudo bash update.sh            # OS + Panel v2 + Wings + Extensions
sudo bash update.sh panel      # Pterodactyl Panel v2 only
sudo bash update.sh wings      # Wings daemon only
sudo bash update.sh system     # Ubuntu/Debian OS packages only
sudo bash update.sh extensions # Pull latest git & re-sync SynPtero Control extension
```

---

## Project Structure

```text
SynPtero-Public/
├── install.sh                    # Zero-prompt full stack installer
├── update.sh                     # CLI wrapper around synptero-ctl updates
├── config.example.env            # Optional pre-install override template
├── scripts/
│   ├── synptero-ctl              # Scoped root backend helper (/usr/local/sbin/synptero-ctl)
│   └── import-all-eggs.php       # Parallel importer & Tag organizer for official eggs
├── extensions/
│   └── synptero/                 # SynPtero Control (Admin -> SynPtero extension)
└── templates/
    ├── nginx-http.conf           # Tuned NGINX HTTP site template
    └── nginx-ssl.conf            # Tuned NGINX HTTPS/SSL site template
```

---

## Troubleshooting & Logs

- **Installer log:** `/var/log/synptero-install.log`
- **Updater log:** `/var/log/synptero-update.log`
- **Egg importer log:** `/var/log/synptero-eggs.log`
- **Fast archive / optimizer log:** `/var/log/synptero-files.log`
- **Saved install credentials (root only):** `/root/synptero-credentials.txt`
- **Persistent SynPtero state:** `/etc/synptero/state.env`
- **Extension UI didn't update immediately after syncing:** Hard-refresh your browser (`Ctrl+F5` / `Cmd+Shift+R`) to clear cached extension assets.
