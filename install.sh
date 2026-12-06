#!/usr/bin/env bash
# =============================================================================
#  SynPtero - 100% Automatic Zero-Prompt Pterodactyl Panel v2 + Wings Installer
#  https://github.com/JustNihc/SynPtero-Public
#
#  Default credentials (all changeable later inside Admin -> SynPtero):
#    Email:    admin@example.com
#    Username: admin
#    Password: admin
#
#  What this script does automatically (no prompts):
#    1. Finds & deletes old/unused Pterodactyl, Wings, legacy PHP & cache files
#    2. Updates Ubuntu/Debian & installs all dependencies (PHP 8.3, MariaDB,
#       Redis, NGINX, Composer, Certbot, Docker, Wings, playit.gg, cloudflared)
#    3. Installs the newest Pterodactyl Panel v2 release from GitHub
#    4. Installs & activates SynPtero Admin Control Center (extensions/synptero)
#    5. Installs & activates SynPtero Control tab in Admin -> SynPtero
#       (manage outside forwarding HTTP/HTTPS/domain/tunnel, admin & DB
#        credentials, main node ports, firewall, logs, updates & cleanup
#        directly inside the panel without touching the Ubuntu console)
#    6. Creates "main node" + allocates ALL usable ports (1025-65535)
#    7. Preinstalls ready-to-use MariaDB Database Hosts for game servers
#
#  Usage:  sudo bash install.sh
# =============================================================================
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_FILE="/var/log/synptero-install.log"
CRED_FILE="/root/synptero-credentials.txt"
PANEL_DIR="/var/www/pterodactyl"
STATE_DIR="/etc/synptero"
PHP_VERSION="8.3"
FALLBACK_PANEL_VERSION="v2.0.0-beta.4"

# -----------------------------------------------------------------------------
# Output helpers
# -----------------------------------------------------------------------------
if [[ -t 1 ]]; then
  C_RESET=$'\e[0m'; C_RED=$'\e[31m'; C_GREEN=$'\e[32m'; C_YELLOW=$'\e[33m'; C_BLUE=$'\e[34m'; C_BOLD=$'\e[1m'
else
  C_RESET=""; C_RED=""; C_GREEN=""; C_YELLOW=""; C_BLUE=""; C_BOLD=""
fi
info()  { echo "${C_BLUE}[*]${C_RESET} $*"; }
ok()    { echo "${C_GREEN}[+]${C_RESET} $*"; }
warn()  { echo "${C_YELLOW}[!]${C_RESET} $*"; }
error() { echo "${C_RED}[x]${C_RESET} $*" >&2; }
die()   { error "$*"; exit 1; }
step()  { echo; echo "${C_BOLD}==> $*${C_RESET}"; }

trap 'error "Installation failed at line $LINENO: $BASH_COMMAND  (full log: $LOG_FILE)"' ERR

gen_pass() { openssl rand -base64 64 | tr -dc 'A-Za-z0-9' | cut -c1-"${1:-24}"; }

# -----------------------------------------------------------------------------
# Pre-flight checks
# -----------------------------------------------------------------------------
preflight() {
  [[ $EUID -eq 0 ]] || die "Please run as root:  sudo bash install.sh"
  [[ -f /etc/os-release ]] || die "Cannot detect OS (/etc/os-release missing)."
  # shellcheck disable=SC1091
  . /etc/os-release
  OS="${ID}"; OS_VER="${VERSION_ID}"; OS_CODENAME="${VERSION_CODENAME:-}"
  case "${OS}:${OS_VER}" in
    ubuntu:22.04|ubuntu:24.04|ubuntu:26.04|debian:12|debian:13)
      ok "Detected supported OS: ${PRETTY_NAME}" ;;
    *)
      warn "Detected ${PRETTY_NAME}. Officially tested on Ubuntu 22.04/24.04/26.04 and Debian 12/13; continuing..." ;;
  esac
  export DEBIAN_FRONTEND=noninteractive
  command -v openssl >/dev/null 2>&1 || { apt-get update -q && apt-get -y -q install openssl; }
}

# -----------------------------------------------------------------------------
# Load optional config.env and apply zero-prompt defaults
# -----------------------------------------------------------------------------
load_defaults() {
  if [[ -f "$SCRIPT_DIR/config.env" ]]; then
    # shellcheck disable=SC1091
    source "$SCRIPT_DIR/config.env"
    ok "Loaded custom overrides from config.env"
  fi

  ADMIN_EMAIL="${ADMIN_EMAIL:-admin@example.com}"
  ADMIN_USERNAME="${ADMIN_USERNAME:-admin}"
  ADMIN_PASSWORD="${ADMIN_PASSWORD:-admin}"
  ADMIN_FIRSTNAME="${ADMIN_FIRSTNAME:-Admin}"
  ADMIN_LASTNAME="${ADMIN_LASTNAME:-User}"

  DB_NAME="${DB_NAME:-panel}"
  DB_USER="${DB_USER:-pterodactyl}"
  DB_PASSWORD="${DB_PASSWORD:-admin}"
  DB_HOST_USER="${DB_HOST_USER:-pterodactyl}"
  DB_HOST_PASSWORD="${DB_HOST_PASSWORD:-admin}"

  TIMEZONE="${TIMEZONE:-$(cat /etc/timezone 2>/dev/null || echo UTC)}"
  PANEL_VERSION="${PANEL_VERSION:-latest}"
  PANEL_HOST="${PANEL_HOST:-}"
  KEEP_SERVER_DATA="${KEEP_SERVER_DATA:-n}"
  SKIP_CLEANUP="${SKIP_CLEANUP:-n}"

  ok "Running fully automatic setup (Admin: ${ADMIN_USERNAME} <${ADMIN_EMAIL}>)"
}

# -----------------------------------------------------------------------------
# Phase 1: Clean up old / unused Pterodactyl, Wings, webservers & legacy PHP
# -----------------------------------------------------------------------------
cleanup_old_installation() {
  if [[ "${SKIP_CLEANUP}" == "y" ]]; then
    info "SKIP_CLEANUP=y set - skipping cleanup phase."
    return 0
  fi

  step "Phase 1/8 - Cleaning up old Pterodactyl/Wings files and unused packages"

  local svc
  for svc in pteroq pterodactyl-worker wings synptero-tunnel cloudflared apache2 caddy; do
    if systemctl list-unit-files "${svc}.service" 2>/dev/null | grep -q "$svc"; then
      systemctl disable --now "$svc" 2>/dev/null || true
    fi
  done

  rm -f \
    /etc/systemd/system/pteroq.service \
    /etc/systemd/system/pterodactyl-worker.service \
    /etc/systemd/system/wings.service \
    /etc/systemd/system/synptero-tunnel.service
  systemctl daemon-reload 2>/dev/null || true

  if crontab -l >/dev/null 2>&1; then
    { crontab -l 2>/dev/null | grep -v "artisan schedule:run" || true; } | crontab -
  fi

  rm -rf \
    "$PANEL_DIR" \
    /etc/pterodactyl \
    /usr/local/bin/wings \
    /var/log/pterodactyl \
    /etc/nginx/sites-enabled/default \
    /etc/nginx/sites-enabled/pterodactyl.conf \
    /etc/nginx/sites-available/pterodactyl.conf \
    /etc/apache2/sites-enabled/pterodactyl.conf \
    /etc/apache2/sites-available/pterodactyl.conf

  if [[ "${KEEP_SERVER_DATA}" != "y" ]]; then
    rm -rf /var/lib/pterodactyl
  else
    info "KEEP_SERVER_DATA=y - keeping /var/lib/pterodactyl."
  fi

  if command -v docker >/dev/null 2>&1 && systemctl is-active --quiet docker 2>/dev/null; then
    info "Pruning stopped Docker containers & dangling images..."
    docker container prune -f >/dev/null 2>&1 || true
    docker image prune -f >/dev/null 2>&1 || true
  fi

  if command -v mariadb >/dev/null 2>&1 && systemctl is-active --quiet mariadb 2>/dev/null; then
    info "Resetting old '${DB_NAME}' database for a clean v2 install..."
    mariadb -u root -e "DROP DATABASE IF EXISTS \`${DB_NAME}\`;" 2>/dev/null || true
  fi

  local old_php_pkgs
  old_php_pkgs="$(dpkg -l 2>/dev/null | awk '/^ii/ && $2 ~ /^php(7\.[0-4]|8\.[0-2])(-|$)/ {print $2}' || true)"
  if [[ -n "$old_php_pkgs" ]]; then
    info "Removing legacy PHP packages no longer needed by Pterodactyl v2..."
    # shellcheck disable=SC2086
    apt-get purge -y -q $old_php_pkgs || true
  fi

  apt-get autoremove --purge -y -q || true
  apt-get autoclean -y -q || true

  ok "System cleaned and ready for fresh Pterodactyl v2 installation."
}

# -----------------------------------------------------------------------------
# Phase 2: Update OS & install all dependencies
# -----------------------------------------------------------------------------
install_dependencies() {
  step "Phase 2/8 - Updating Ubuntu/Debian & installing dependencies"
  apt-get update -q
  apt-get upgrade -y -q

  apt-get -y -q install software-properties-common curl ca-certificates gnupg lsb-release \
    apt-transport-https tar unzip zip pigz zstd p7zip-full git cron openssl sudo ufw

  if [[ "$OS" == "ubuntu" && "$OS_VER" == "22.04" ]]; then
    LC_ALL=C.UTF-8 add-apt-repository -y ppa:ondrej/php
  fi
  if [[ "$OS" == "debian" || ( "$OS" == "ubuntu" && "$OS_VER" == "26.04" ) ]]; then
    echo "deb https://packages.sury.org/php/ ${OS_CODENAME} main" > /etc/apt/sources.list.d/sury-php.list
    curl -fsSL https://packages.sury.org/php/apt.gpg | gpg --dearmor --yes -o /etc/apt/trusted.gpg.d/sury-keyring.gpg
  fi
  if [[ "$OS" == "debian" && "$OS_VER" == "12" ]]; then
    curl -fsSL https://packages.redis.io/gpg | gpg --dearmor --yes -o /usr/share/keyrings/redis-archive-keyring.gpg
    echo "deb [signed-by=/usr/share/keyrings/redis-archive-keyring.gpg] https://packages.redis.io/deb ${OS_CODENAME} main" \
      > /etc/apt/sources.list.d/redis.list
    curl -LsS https://r.mariadb.com/downloads/mariadb_repo_setup | bash
  fi

  apt-get update -q
  apt-get -y -q install \
    "php${PHP_VERSION}" "php${PHP_VERSION}-common" "php${PHP_VERSION}-cli" "php${PHP_VERSION}-gd" \
    "php${PHP_VERSION}-mysql" "php${PHP_VERSION}-mbstring" "php${PHP_VERSION}-bcmath" "php${PHP_VERSION}-xml" \
    "php${PHP_VERSION}-fpm" "php${PHP_VERSION}-curl" "php${PHP_VERSION}-zip" "php${PHP_VERSION}-intl" \
    mariadb-server redis-server nginx certbot

  update-alternatives --set php "/usr/bin/php${PHP_VERSION}" 2>/dev/null || true

  if ! command -v composer >/dev/null 2>&1; then
    curl -sS https://getcomposer.org/installer | php -- --install-dir=/usr/local/bin --filename=composer
  else
    COMPOSER_ALLOW_SUPERUSER=1 composer self-update --no-interaction >/dev/null 2>&1 || true
  fi

  # Preinstall playit.gg agent from official PPA
  if ! command -v playit >/dev/null 2>&1; then
    info "Installing playit.gg agent (official PPA)..."
    curl -fsSL https://playit-cloud.github.io/ppa/key.gpg | gpg --dearmor --yes -o /etc/apt/trusted.gpg.d/playit.gpg || true
    echo "deb [signed-by=/etc/apt/trusted.gpg.d/playit.gpg] https://playit-cloud.github.io/ppa/data ./" > /etc/apt/sources.list.d/playit-cloud.list
    apt-get update -q || true
    apt-get -y -q install playit || warn "playit.gg install failed - you can install it from Admin -> SynPtero."
  fi
  if [[ -n "${PLAYIT_SECRET_KEY:-}" ]]; then
    mkdir -p /etc/playit
    printf 'secret_key = "%s"\n' "${PLAYIT_SECRET_KEY}" > /etc/playit/playit.toml
    id -u playit >/dev/null 2>&1 && chown -R playit:playit /etc/playit || true
    chmod 600 /etc/playit/playit.toml
  fi
  systemctl enable --now playit 2>/dev/null || true

  if ! command -v cloudflared >/dev/null 2>&1; then
    local cf_arch="amd64"
    case "$(uname -m)" in
      x86_64) cf_arch="amd64" ;;
      aarch64|arm64) cf_arch="arm64" ;;
    esac
    info "Installing cloudflared (for optional zero-port-forward HTTPS tunnels)..."
    curl -fL --retry 3 -o /usr/local/bin/cloudflared \
      "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${cf_arch}" || true
    chmod 755 /usr/local/bin/cloudflared 2>/dev/null || true
  fi

  mkdir -p /etc/mysql/mariadb.conf.d
  cat > /etc/mysql/mariadb.conf.d/99-pterodactyl.cnf <<'EOF'
[mysqld]
bind-address=0.0.0.0
EOF

  systemctl enable --now mariadb redis-server "php${PHP_VERSION}-fpm" nginx cron
  systemctl restart mariadb
  ok "All system dependencies updated and running."
}

# -----------------------------------------------------------------------------
# Phase 3: Database + Newest Pterodactyl Panel v2
# -----------------------------------------------------------------------------
resolve_latest_v2() {
  if [[ -z "${PANEL_VERSION:-}" || "${PANEL_VERSION}" == "latest" ]]; then
    PANEL_VERSION="$(curl -fsSL 'https://api.github.com/repos/pterodactyl/panel/releases?per_page=30' 2>/dev/null \
      | grep -oE '"tag_name": *"v2[^"]*"' | head -n1 | sed -E 's/.*"(v2[^"]*)"/\1/' || true)"
    if [[ -z "$PANEL_VERSION" ]]; then
      warn "Could not reach GitHub API - falling back to ${FALLBACK_PANEL_VERSION}"
      PANEL_VERSION="$FALLBACK_PANEL_VERSION"
    fi
  fi
  ok "Selected Pterodactyl Panel release: ${PANEL_VERSION}"
}

detect_ips() {
  LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || echo 127.0.0.1)"
  PUBLIC_IP="$(curl -4 -fsS --max-time 4 https://api.ipify.org 2>/dev/null || curl -4 -fsS --max-time 4 https://ifconfig.me/ip 2>/dev/null || true)"
  if [[ ! "$PUBLIC_IP" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
    PUBLIC_IP="$LAN_IP"
  fi
  INITIAL_HOST="${PANEL_HOST:-$LAN_IP}"
  PANEL_URL="http://${INITIAL_HOST}"
  ok "Detected IPs - LAN: ${LAN_IP} | Public: ${PUBLIC_IP} | Initial Panel URL: ${PANEL_URL}"
}

install_panel() {
  step "Phase 3/8 - Installing Pterodactyl Panel ${PANEL_VERSION}"

  # Create Panel database and MariaDB users safely via PDO
  php -r '
    $db = $argv[1]; $u1 = $argv[2]; $p1 = $argv[3]; $u2 = $argv[4]; $p2 = $argv[5];
    $pdo = new PDO("mysql:unix_socket=/run/mysqld/mysqld.sock", "root", "");
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $safeDb = str_replace("`", "", $db);
    $pdo->exec("CREATE DATABASE IF NOT EXISTS `{$safeDb}`");
    foreach ([[$u1, "127.0.0.1", $p1], [$u1, "localhost", $p1], [$u2, "%", $p2], [$u2, "127.0.0.1", $p2], [$u2, "localhost", $p2]] as [$u, $h, $p]) {
      $stmt = $pdo->prepare("CREATE USER IF NOT EXISTS ?@? IDENTIFIED BY ?");
      $stmt->execute([$u, $h, $p]);
      $stmt = $pdo->prepare("ALTER USER ?@? IDENTIFIED BY ?");
      $stmt->execute([$u, $h, $p]);
      $su = str_replace("'\''", "'\'''\''", $u);
      $pdo->exec("GRANT ALL PRIVILEGES ON *.* TO '\''{$su}'\''@'\''{$h}'\'' WITH GRANT OPTION");
    }
    $pdo->exec("FLUSH PRIVILEGES");
  ' "$DB_NAME" "$DB_USER" "$DB_PASSWORD" "$DB_HOST_USER" "$DB_HOST_PASSWORD"

  mkdir -p "$PANEL_DIR"
  cd "$PANEL_DIR"
  curl -fL --retry 3 -o panel.tar.gz \
    "https://github.com/pterodactyl/panel/releases/download/${PANEL_VERSION}/panel.tar.gz"
  tar -xzf panel.tar.gz
  rm -f panel.tar.gz
  chmod -R 755 storage/* bootstrap/cache/

  cp .env.example .env
  COMPOSER_ALLOW_SUPERUSER=1 composer install --no-dev --optimize-autoloader --no-interaction
  php artisan key:generate --force

  php artisan p:environment:setup --no-interaction \
    --author="$ADMIN_EMAIL" \
    --url="$PANEL_URL" \
    --timezone="$TIMEZONE" \
    --cache=redis --session=redis --queue=redis \
    --redis-host=127.0.0.1 --redis-pass= --redis-port=6379 \
    --settings-ui=true \
    --telemetry=false

  php artisan p:environment:database --no-interaction \
    --host=127.0.0.1 --port=3306 \
    --database="$DB_NAME" --username="$DB_USER" --password="$DB_PASSWORD"

  # Pre-fill default mail sender & enable large-file timeouts + auto-allocation across 1025-65535
  sed -i -E "s|^MAIL_FROM_ADDRESS=.*|MAIL_FROM_ADDRESS=${ADMIN_EMAIL}|" "${PANEL_DIR}/.env" || true
  sed -i -E "s|^MAIL_USERNAME=.*|MAIL_USERNAME=${ADMIN_EMAIL}|" "${PANEL_DIR}/.env" || true
  cat >> "${PANEL_DIR}/.env" <<'EOF'
GUZZLE_TIMEOUT=600
GUZZLE_CONNECT_TIMEOUT=15
PTERODACTYL_FILES_MAX_EDIT_SIZE=16777216
PTERODACTYL_CLIENT_ALLOCATIONS_ENABLED=true
PTERODACTYL_CLIENT_ALLOCATIONS_RANGE_START=1025
PTERODACTYL_CLIENT_ALLOCATIONS_RANGE_END=65535
EOF

  info "Running database migrations and seeding default eggs..."
  php artisan migrate --seed --force

  info "Creating admin user '${ADMIN_USERNAME}' (${ADMIN_EMAIL})..."
  local init_pw="$ADMIN_PASSWORD"
  if (( ${#init_pw} < 8 )); then
    init_pw="$(gen_pass 20)"
  fi
  php artisan p:user:make --no-interaction \
    --email="$ADMIN_EMAIL" --username="$ADMIN_USERNAME" \
    --name-first="$ADMIN_FIRSTNAME" --name-last="$ADMIN_LASTNAME" \
    --password="$init_pw" --admin=1

  # If the requested default password is < 8 chars (e.g. "admin"), apply its hash directly via User model
  if [[ "$init_pw" != "$ADMIN_PASSWORD" ]]; then
    php -r '
      require "vendor/autoload.php";
      $app = require "bootstrap/app.php";
      $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
      $u = Pterodactyl\Models\User::where("email", $argv[1])->firstOrFail();
      $u->password = $argv[2];
      $u->save();
    ' "$ADMIN_EMAIL" "$ADMIN_PASSWORD"
  fi

  local cron_line="* * * * * php ${PANEL_DIR}/artisan schedule:run >> /dev/null 2>&1"
  { crontab -l 2>/dev/null | grep -v "artisan schedule:run" || true; echo "$cron_line"; } | crontab -

  cat > /etc/systemd/system/pteroq.service <<EOF
[Unit]
Description=Pterodactyl Queue Worker
After=redis-server.service

[Service]
User=www-data
Group=www-data
Restart=always
ExecStart=/usr/bin/php ${PANEL_DIR}/artisan queue:work --queue=high,standard,low --sleep=3 --tries=3
StartLimitInterval=180
StartLimitBurst=30
RestartSec=5s

[Install]
WantedBy=multi-user.target
EOF

  systemctl daemon-reload
  systemctl enable --now pteroq.service
  chown -R www-data:www-data "$PANEL_DIR"
  chmod 640 "${PANEL_DIR}/.env"
  ok "Pterodactyl Panel ${PANEL_VERSION} installed."
}

# -----------------------------------------------------------------------------
# Phase 4: Install synptero-ctl helper & sudoers
# -----------------------------------------------------------------------------
install_synptero_ctl() {
  step "Phase 4/8 - Installing SynPtero system helper & NGINX templates"
  mkdir -p "${STATE_DIR}/templates"
  cp -f "${SCRIPT_DIR}/templates/"*.conf "${STATE_DIR}/templates/"
  cp -f "${SCRIPT_DIR}/scripts/synptero-ctl" /usr/local/sbin/synptero-ctl
  chown root:root /usr/local/sbin/synptero-ctl
  chmod 755 /usr/local/sbin/synptero-ctl

  if [[ -f "${SCRIPT_DIR}/scripts/import-all-eggs.php" ]]; then
    cp -f "${SCRIPT_DIR}/scripts/import-all-eggs.php" /usr/local/sbin/synptero-import-eggs.php
    chown root:root /usr/local/sbin/synptero-import-eggs.php
    chmod 755 /usr/local/sbin/synptero-import-eggs.php
  fi

  cat > "${STATE_DIR}/state.env" <<EOF
REPO_DIR=$(printf '%q' "$SCRIPT_DIR")
INSTALLED_PANEL_VERSION=$(printf '%q' "$PANEL_VERSION")
FORWARDING_MODE='ip-http'
PANEL_DOMAIN=$(printf '%q' "$INITIAL_HOST")
DEFAULT_EMAIL=$(printf '%q' "$ADMIN_EMAIL")
DB_HOST_USER=$(printf '%q' "$DB_HOST_USER")
DB_HOST_PASSWORD=$(printf '%q' "$DB_HOST_PASSWORD")
EOF
  chmod 640 "${STATE_DIR}/state.env"

  cat > /etc/sudoers.d/synptero <<'EOF'
www-data ALL=(root) NOPASSWD: /usr/local/sbin/synptero-ctl
EOF
  chmod 440 /etc/sudoers.d/synptero
  visudo -cf /etc/sudoers.d/synptero >/dev/null

  # Allow root child processes (synptero-ctl via sudo) spawned from PHP-FPM to write /etc and /usr
  mkdir -p "/etc/systemd/system/php${PHP_VERSION}-fpm.service.d"
  cat > "/etc/systemd/system/php${PHP_VERSION}-fpm.service.d/synptero.conf" <<'EOF'
[Service]
ProtectSystem=false
EOF
  systemctl daemon-reload
  systemctl restart "php${PHP_VERSION}-fpm"

  rm -f /etc/nginx/sites-enabled/default
  sed -e "s|__DOMAIN__|_|g" \
      -e "s|__PHP_VERSION__|${PHP_VERSION}|g" \
      -e "s|__PANEL_DIR__|${PANEL_DIR}|g" \
      -e "s|__FORCE_HTTPS__|off|g" \
      "${STATE_DIR}/templates/nginx-http.conf" > /etc/nginx/sites-available/pterodactyl.conf
  ln -sf /etc/nginx/sites-available/pterodactyl.conf /etc/nginx/sites-enabled/pterodactyl.conf
  nginx -t
  systemctl restart nginx
  ok "synptero-ctl and NGINX configured."
}

# -----------------------------------------------------------------------------
# Phase 5: Install & Enable SynPtero Admin Tab Extension
# -----------------------------------------------------------------------------
install_extensions() {
  step "Phase 5/8 - Installing SynPtero Admin Control Center"
  cd "$PANEL_DIR"
  mkdir -p "${PANEL_DIR}/extensions" "${PANEL_DIR}/public/assets/extensions"


  if [[ -d "${SCRIPT_DIR}/extensions/synptero" ]]; then
    info "Installing & enabling SynPtero Control Admin Tab..."
    php artisan p:extension:install "${SCRIPT_DIR}/extensions/synptero" --enable --replace --no-interaction
    ok "SynPtero Control tab added to Admin -> SynPtero."
  else
    warn "extensions/synptero directory not found - skipping SynPtero Admin Tab."
  fi

  info "Preinstalling & grouping all official Pterodactyl eggs (Minecraft, Games, Bots, Databases, Voice, Web Apps)..."
  /usr/local/sbin/synptero-ctl import-eggs --foreground || warn "Egg bulk import encountered an error - you can re-run it anytime in Admin -> SynPtero -> Egg Library."

  chown -R www-data:www-data "${PANEL_DIR}/extensions" "${PANEL_DIR}/public/assets/extensions" "${PANEL_DIR}/storage" "${PANEL_DIR}/bootstrap/cache"
  php artisan queue:restart >/dev/null 2>&1 || true
}

# -----------------------------------------------------------------------------
# Phase 6: Docker + Wings + "main node" + ALL Ports (1025-65535)
# -----------------------------------------------------------------------------
install_wings_and_main_node() {
  step "Phase 6/8 - Installing Docker, Wings, 'main node' & allocating ALL ports"

  local virt
  virt="$(systemd-detect-virt 2>/dev/null || true)"
  if [[ "$virt" == "openvz" || "$virt" == "lxc" ]]; then
    warn "Virtualization '${virt}' detected - Docker/Wings may require nested virtualization."
  fi

  if ! command -v docker >/dev/null 2>&1; then
    curl -sSL https://get.docker.com/ | CHANNEL=stable bash
  fi
  systemctl enable --now docker

  mkdir -p /etc/pterodactyl
  local arch="amd64"
  case "$(uname -m)" in
    x86_64)        arch="amd64" ;;
    aarch64|arm64) arch="arm64" ;;
    *) die "Unsupported CPU architecture: $(uname -m)" ;;
  esac
  curl -fL --retry 3 -o /usr/local/bin/wings \
    "https://github.com/pterodactyl/wings/releases/latest/download/wings_linux_${arch}"
  chmod u+x /usr/local/bin/wings

  cat > /etc/systemd/system/wings.service <<'EOF'
[Unit]
Description=Pterodactyl Wings Daemon
After=docker.service
Requires=docker.service
PartOf=docker.service

[Service]
User=root
WorkingDirectory=/etc/pterodactyl
LimitNOFILE=4096
PIDFile=/var/run/wings/daemon.pid
ExecStart=/usr/local/bin/wings
Restart=on-failure
StartLimitInterval=180
StartLimitBurst=30
RestartSec=5s

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable wings

  cd "$PANEL_DIR"
  php artisan p:location:make --no-interaction --short="main" --long="Main Location"
  local loc_id
  loc_id="$(mariadb -N -B -u root "$DB_NAME" -e "SELECT id FROM locations WHERE short='main' LIMIT 1")"

  local mem disk
  mem="$(free -m | awk '/^Mem:/{print $2}')"
  disk="$(df -m --output=size /var/lib | tail -n1 | tr -d ' ')"

  php artisan p:node:make --no-interaction \
    --name="main node" \
    --description="Main node automatically created by SynPtero" \
    --locationId="$loc_id" \
    --fqdn="$INITIAL_HOST" \
    --scheme="http" \
    --public=1 \
    --proxy=1 \
    --maintenance=0 \
    --maxMemory="$mem" \
    --overallocateMemory=-1 \
    --maxDisk="$disk" \
    --overallocateDisk=-1 \
    --uploadSize=1024 \
    --daemonListeningPort=80 \
    --daemonSFTPPort=2022 \
    --daemonBase=/var/lib/pterodactyl/volumes

  MAIN_NODE_ID="$(mariadb -N -B -u root "$DB_NAME" -e "SELECT id FROM nodes WHERE name='main node' ORDER BY id DESC LIMIT 1")"
  [[ -n "$MAIN_NODE_ID" ]] || die "Failed to create 'main node'."

  /usr/local/sbin/synptero-ctl sync-wings "$MAIN_NODE_ID" >/dev/null || {
    php artisan p:node:configuration "$MAIN_NODE_ID" > /etc/pterodactyl/config.yml
    chmod 600 /etc/pterodactyl/config.yml
    systemctl restart wings
  }

  info "Allocating fast common ports preset (~160 game/web/proxy ports) to 'main node'..."
  /usr/local/sbin/synptero-ctl allocate-preset "$MAIN_NODE_ID" "0.0.0.0" "$INITIAL_HOST" 1
  info "Applying large-file & multi-core archive performance optimizations..."
  /usr/local/sbin/synptero-ctl optimize-performance best_speed --foreground || true
  ok "'main node' (#${MAIN_NODE_ID}) and Wings are running with fast port preset ready (add any custom port 1025-65535 anytime in Admin -> SynPtero)."
}

# -----------------------------------------------------------------------------
# Phase 7: Preinstalled Database Hosts
# -----------------------------------------------------------------------------
setup_database_hosts() {
  step "Phase 7/8 - Setting up preinstalled MariaDB Database Hosts"

  local i docker_gw_ready=0
  for ((i = 0; i < 15; i++)); do
    if ip -4 addr show 2>/dev/null | grep -q '172\.18\.0\.1/'; then
      docker_gw_ready=1
      break
    fi
    sleep 1
  done

  if [[ "$docker_gw_ready" == "1" ]]; then
    /usr/local/sbin/synptero-ctl setup-db-host "Local MariaDB (Container)" "172.18.0.1" "3306" "$MAIN_NODE_ID"
    /usr/local/sbin/synptero-ctl setup-db-host "Host MariaDB (Server IP)" "$LAN_IP" "3306" || true
  else
    warn "Docker bridge 172.18.0.1 not ready yet - registering server IP (${LAN_IP}) as primary database host."
    /usr/local/sbin/synptero-ctl setup-db-host "Local MariaDB (Main Node)" "$LAN_IP" "3306" "$MAIN_NODE_ID"
  fi

  ok "Preinstalled MariaDB Database Hosts ready for game servers."
}

# -----------------------------------------------------------------------------
# Phase 8: Firewall + Summary
# -----------------------------------------------------------------------------
configure_firewall() {
  step "Phase 8/8 - Checking firewall & finalizing"
  if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
    info "UFW is active - opening required ports..."
    ufw allow OpenSSH >/dev/null || true
    ufw allow 80/tcp >/dev/null || true
    ufw allow 443/tcp >/dev/null || true
    ufw allow 8080/tcp >/dev/null || true
    ufw allow 2022/tcp >/dev/null || true
    ufw allow 1025:65535/tcp >/dev/null || true
    ufw allow 1025:65535/udp >/dev/null || true
    ufw allow from 172.18.0.0/16 to any port 3306 proto tcp >/dev/null || true
    ok "UFW rules applied."
  else
    info "UFW is not active (you can enable/manage it anytime in Admin -> SynPtero)."
  fi

  chown -R www-data:www-data "$PANEL_DIR"
  chmod 640 "${PANEL_DIR}/.env"
}

write_summary() {
  local app_key
  app_key="$(grep '^APP_KEY=' "${PANEL_DIR}/.env" || true)"

  {
    echo "# SynPtero Installation Credentials - $(date)"
    echo "PANEL_URL=${PANEL_URL}"
    echo "LAN_URL=http://${LAN_IP}"
    echo "PANEL_VERSION=${PANEL_VERSION}"
    echo "ADMIN_USERNAME=${ADMIN_USERNAME}"
    echo "ADMIN_EMAIL=${ADMIN_EMAIL}"
    echo "ADMIN_PASSWORD=${ADMIN_PASSWORD}"
    echo "DB_NAME=${DB_NAME}"
    echo "DB_USER=${DB_USER}"
    echo "DB_PASSWORD=${DB_PASSWORD}"
    echo "DB_HOST_USER=${DB_HOST_USER}"
    echo "DB_HOST_PASSWORD=${DB_HOST_PASSWORD}"
    echo "MAIN_NODE_ID=${MAIN_NODE_ID}"
    echo "${app_key}"
  } > "$CRED_FILE"
  chmod 600 "$CRED_FILE"

  echo
  echo "${C_BOLD}==================================================================${C_RESET}"
  echo "${C_GREEN}  SynPtero installation complete!${C_RESET}"
  echo "${C_BOLD}==================================================================${C_RESET}"
  echo "  Panel URL:        ${PANEL_URL}"
  echo "  Admin Control:    ${PANEL_URL}/panel/synptero"
  echo "  Detected IPs:     LAN ${LAN_IP} | Public ${PUBLIC_IP}"
  echo
  echo "  Admin Username:   ${ADMIN_USERNAME}"
  echo "  Admin Email:      ${ADMIN_EMAIL}"
  echo "  Admin Password:   ${ADMIN_PASSWORD}"
  echo "  MariaDB User:     ${DB_HOST_USER} / ${DB_HOST_PASSWORD}"
  echo
  echo "  Active Theme:     Default Pterodactyl v2 Theme (no custom theme)"
  echo "  Eggs Library:     All official Pterodactyl eggs preinstalled & grouped by Tag"
  echo "  Forwarding Agent: playit.gg preinstalled (claim/link in Admin -> SynPtero)"
  echo "  Node:             main node (#${MAIN_NODE_ID}) — fast common ports preset allocated"
  echo "  Database Hosts:   Preinstalled (MariaDB ready for servers)"
  echo "  Credentials file: ${CRED_FILE} (root only)"
  echo
  ok "You don't need the Ubuntu console anymore — log into the Panel and open"
  echo "  Admin -> SynPtero to change your passwords, set up outside forwarding"
  echo "  (HTTP/HTTPS, IP, free sslip.io SSL, Cloudflare Tunnel, or custom domain),"
  echo "  manage firewall/logs/nodes/databases, and run one-click updates!"
  echo
  warn "Remember to change the default 'admin' password in Admin -> SynPtero -> Account & Settings"
  warn "and back up your APP_KEY (viewable in Admin -> SynPtero -> Account & Settings)."
}

main() {
  touch "$LOG_FILE" 2>/dev/null || LOG_FILE="/tmp/synptero-install.log"
  chmod 600 "$LOG_FILE" 2>/dev/null || true
  exec > >(tee -a "$LOG_FILE") 2>&1

  echo "${C_BOLD}SynPtero — 100% Automatic Pterodactyl v2 Installer${C_RESET}"
  preflight
  load_defaults
  cleanup_old_installation
  install_dependencies
  resolve_latest_v2
  detect_ips
  install_panel
  install_synptero_ctl
  install_extensions
  install_wings_and_main_node
  configure_firewall
  setup_database_hosts
  chown -R www-data:www-data "$PANEL_DIR"
  chmod 640 "${PANEL_DIR}/.env"
  write_summary
}

main "$@"
