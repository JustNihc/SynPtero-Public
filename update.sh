#!/usr/bin/env bash
# =============================================================================
#  SynPtero Updater - Updates OS, Pterodactyl Panel v2, Wings, and Extensions
#  Usage: sudo bash update.sh [all|panel|wings|system|extensions]
# =============================================================================
set -Eeuo pipefail

[[ $EUID -eq 0 ]] || { echo "Run as root: sudo bash update.sh" >&2; exit 1; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET="${1:-all}"

if [[ -d "${SCRIPT_DIR}/.git" ]]; then
  echo "[*] Pulling latest SynPtero scripts from git..."
  cur_branch="$(git -C "$SCRIPT_DIR" rev-parse --abbrev-ref HEAD 2>/dev/null || echo 'main')"
  [[ -n "$cur_branch" && "$cur_branch" != "HEAD" ]] || cur_branch="main"
  if ! GIT_TERMINAL_PROMPT=0 git -C "$SCRIPT_DIR" pull --ff-only 2>/dev/null; then
    fetched=0
    if GIT_TERMINAL_PROMPT=0 git -C "$SCRIPT_DIR" fetch origin "$cur_branch" 2>/dev/null; then
      fetched=1
    else
      cur_url="$(git -C "$SCRIPT_DIR" remote get-url origin 2>/dev/null || true)"
      if [[ "$cur_url" == *@github.com/* ]]; then
        clean_url="https://github.com/${cur_url#*@github.com/}"
        if GIT_TERMINAL_PROMPT=0 git -C "$SCRIPT_DIR" fetch "$clean_url" "$cur_branch" 2>/dev/null; then
          git -C "$SCRIPT_DIR" remote set-url origin "$clean_url"
          GIT_TERMINAL_PROMPT=0 git -C "$SCRIPT_DIR" fetch origin "$cur_branch" 2>/dev/null && fetched=1 || true
        fi
      fi
    fi
    if [[ "$fetched" -eq 1 ]]; then
      git -C "$SCRIPT_DIR" reset --hard "origin/${cur_branch}"
    else
      echo "[!] git sync skipped."
    fi
  fi
fi

if [[ -f "${SCRIPT_DIR}/scripts/synptero-ctl" ]]; then
  install -o root -g root -m 755 "${SCRIPT_DIR}/scripts/synptero-ctl" /usr/local/sbin/synptero-ctl
fi

if [[ -f "${SCRIPT_DIR}/scripts/import-all-eggs.php" ]]; then
  install -o root -g root -m 755 "${SCRIPT_DIR}/scripts/import-all-eggs.php" /usr/local/sbin/synptero-import-eggs.php
fi

# Ensure PHP-FPM does not mount /etc and /usr read-only for synptero-ctl child processes
if [[ ! -f /etc/systemd/system/php8.3-fpm.service.d/synptero.conf ]]; then
  mkdir -p /etc/systemd/system/php8.3-fpm.service.d
  printf '[Service]\nProtectSystem=false\n' > /etc/systemd/system/php8.3-fpm.service.d/synptero.conf
  systemctl daemon-reload
  systemctl restart php8.3-fpm
fi

exec /usr/local/sbin/synptero-ctl update "$TARGET" --foreground
