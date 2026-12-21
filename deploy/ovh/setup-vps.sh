#!/usr/bin/env bash
# ==============================================================================
# Installation initiale d'un VPS OVHcloud (Ubuntu 22.04/24.04 ou Debian 12)
# Usage : sudo bash setup-vps.sh <DOMAINE> <EMAIL_HTTPS> [BRANCHE]
# Exemple : sudo bash setup-vps.sh services-hub.fr contact@services-hub.fr main
# ==============================================================================
set -euo pipefail

DOMAIN="${1:-}"
ACME_EMAIL="${2:-}"
BRANCH="${3:-main}"
REPO_URL="https://github.com/bindjemeb/todo-spring-docker.git"
INSTALL_DIR="/opt/services-hub"

if [[ -z "$DOMAIN" || -z "$ACME_EMAIL" ]]; then
  echo "Usage: sudo bash $0 <DOMAINE> <EMAIL_HTTPS> [BRANCHE]"
  echo "Exemple: sudo bash $0 mon-site.fr contact@mon-site.fr main"
  exit 1
fi

echo "==> [1/6] Mise à jour du système et outils de base..."
apt-get update -y
apt-get install -y ca-certificates curl gnupg git ufw fail2ban openssl

echo "==> [2/6] Configuration d'un fichier Swap de 2 Go (utile sur VPS OVH 2-4 Go RAM)..."
if [[ ! -f /swapfile ]]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> [3/6] Installation de Docker Engine + Docker Compose plugin..."
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker
if [[ -n "${SUDO_USER:-}" ]]; then
  usermod -aG docker "$SUDO_USER" || true
fi

echo "==> [4/6] Configuration du pare-feu UFW (SSH 22 + HTTP 80 + HTTPS 443 uniquement)..."
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable
systemctl enable --now fail2ban

echo "==> [5/6] Clonage du dépôt dans ${INSTALL_DIR} (branche ${BRANCH})..."
if [[ ! -d "$INSTALL_DIR/.git" ]]; then
  git clone -b "$BRANCH" "$REPO_URL" "$INSTALL_DIR"
else
  cd "$INSTALL_DIR"
  git fetch origin
  git checkout "$BRANCH"
  git pull origin "$BRANCH"
fi

cd "$INSTALL_DIR"
chmod +x deploy/ovh/*.sh

echo "==> [6/6] Génération de .env.ovh avec secrets aléatoires forts..."
if [[ ! -f .env.ovh ]]; then
  PG_PASS="$(openssl rand -hex 20)"
  JWT_SEC="$(openssl rand -hex 32)"
  ADMIN_PASS="$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9' | head -c 16)"
  GRAFANA_PASS="$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9' | head -c 16)"

  cp deploy/ovh/.env.ovh.example .env.ovh
  sed -i "s|^DOMAIN=.*|DOMAIN=${DOMAIN}|" .env.ovh
  sed -i "s|^GRAFANA_DOMAIN=.*|GRAFANA_DOMAIN=grafana.${DOMAIN}|" .env.ovh
  sed -i "s|^PORTAINER_DOMAIN=.*|PORTAINER_DOMAIN=portainer.${DOMAIN}|" .env.ovh
  sed -i "s|^ACME_EMAIL=.*|ACME_EMAIL=${ACME_EMAIL}|" .env.ovh
  sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${PG_PASS}|" .env.ovh
  sed -i "s|^APP_JWT_SECRET=.*|APP_JWT_SECRET=${JWT_SEC}|" .env.ovh
  sed -i "s|^APP_ADMIN_PASSWORD=.*|APP_ADMIN_PASSWORD=${ADMIN_PASS}|" .env.ovh
  sed -i "s|^APP_ADMIN_EMAIL=.*|APP_ADMIN_EMAIL=${ACME_EMAIL}|" .env.ovh
  sed -i "s|^GF_SECURITY_ADMIN_PASSWORD=.*|GF_SECURITY_ADMIN_PASSWORD=${GRAFANA_PASS}|" .env.ovh
  chmod 600 .env.ovh

  echo ""
  echo "======================================================================"
  echo " .env.ovh créé dans ${INSTALL_DIR}/.env.ovh (conservez ces accès !)"
  echo "----------------------------------------------------------------------"
  echo " Site public  : https://${DOMAIN}"
  echo " Grafana      : https://grafana.${DOMAIN}"
  echo " Portainer    : https://portainer.${DOMAIN} (créez votre compte admin à la 1re visite)"
  echo " Admin App    : admin / ${ADMIN_PASS}"
  echo " Admin Grafana: admin / ${GRAFANA_PASS}"
  echo "======================================================================"
  echo "Ajoutez vos clés STRIPE_* / FLUTTERWAVE_* dans ${INSTALL_DIR}/.env.ovh puis lancez :"
  echo "  cd ${INSTALL_DIR} && bash deploy/ovh/deploy.sh ${BRANCH}"
else
  echo ".env.ovh existe déjà — conservé sans modification."
fi

# Planifie la sauvegarde PostgreSQL quotidienne à 03h00
CRON_LINE="0 3 * * * ${INSTALL_DIR}/deploy/ovh/backup-db.sh >> /var/log/services-hub-backup.log 2>&1"
(crontab -l 2>/dev/null | grep -Fv "backup-db.sh"; echo "$CRON_LINE") | crontab -
echo "Sauvegarde quotidienne PostgreSQL configurée (03h00 -> /opt/backups/services-hub)."
