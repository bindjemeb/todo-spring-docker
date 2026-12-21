#!/usr/bin/env bash
# ==============================================================================
# Déploiement / Mise à jour en production sur VPS OVHcloud
# Usage : bash deploy/ovh/deploy.sh [BRANCHE]
# ==============================================================================
set -euo pipefail

BRANCH="${1:-main}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
COMPOSE_FILE="${PROJECT_DIR}/docker-compose.ovh.yml"
ENV_FILE="${PROJECT_DIR}/.env.ovh"

cd "$PROJECT_DIR"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERREUR: Fichier ${ENV_FILE} introuvable."
  echo "Copiez deploy/ovh/.env.ovh.example vers .env.ovh et renseignez vos secrets."
  exit 1
fi

echo "==> [1/4] Récupération du code Git (branche ${BRANCH})..."
git fetch origin
git checkout "$BRANCH"
git pull --ff-only origin "$BRANCH"

echo "==> [2/4] Build des images Docker de production..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" build app frontend

echo "==> [3/4] Redémarrage de la stack OVH (Caddy HTTPS + App + Frontend + PostgreSQL + Observabilité)..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d --remove-orphans

echo "==> [4/4] Vérification de santé de l'API Spring Boot..."
READY=0
for i in $(seq 1 30); do
  if docker exec todo-springboot wget -qO- http://localhost:8080/api/health >/dev/null 2>&1; then
    echo "API Spring Boot prête après ${i} tentative(s)."
    READY=1
    break
  fi
  echo "En attente de Spring Boot (${i}/30)..."
  sleep 2
done

if [[ "$READY" -ne 1 ]]; then
  echo "ERREUR: Spring Boot n'a pas répondu à temps. Derniers logs :"
  docker logs todo-springboot --tail 50
  exit 1
fi

docker image prune -f >/dev/null 2>&1 || true

# Affiche l'état final
source "$ENV_FILE"
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" ps
echo ""
echo "Déploiement OVH terminé avec succès !"
echo "  Site      : https://${DOMAIN}"
echo "  Swagger   : https://${DOMAIN}/swagger-ui.html (ADMIN uniquement)"
echo "  Grafana   : https://${GRAFANA_DOMAIN}"
echo "  Portainer : https://${PORTAINER_DOMAIN}"
