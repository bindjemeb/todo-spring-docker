# Déploiement en production sur OVHcloud (VPS Docker + HTTPS automatique)

Ce dossier contient toute la configuration prête pour déployer **Services Hub** sur un **VPS OVHcloud** (ou instance Public Cloud) avec **HTTPS Let's Encrypt automatique via Caddy**, pare-feu UFW, sauvegardes PostgreSQL quotidiennes et pipeline CI/CD GitHub Actions.

---

## 1. Prérequis côté OVHcloud

1. **Un VPS OVHcloud** (recommandé : **VPS Starter ou Value — 2 vCPU / 4 Go RAM minimum**, OS **Ubuntu 24.04 LTS** ou **Debian 12**).
2. **Un nom de domaine** (ex. `votre-domaine.fr`) géré dans votre espace client OVH.
3. **Zone DNS OVH** — Ajoutez 4 enregistrements **`A`** pointant vers l’adresse IPv4 publique de votre VPS :
   - `@` (`votre-domaine.fr`) → `<IP_DE_VOTRE_VPS_OVH>`
   - `www` (`www.votre-domaine.fr`) → `<IP_DE_VOTRE_VPS_OVH>`
   - `grafana` (`grafana.votre-domaine.fr`) → `<IP_DE_VOTRE_VPS_OVH>`
   - `portainer` (`portainer.votre-domaine.fr`) → `<IP_DE_VOTRE_VPS_OVH>`

---

## 2. Installation initiale sur le VPS OVH (en 2 commandes)

Connectez-vous en SSH sur votre VPS OVH :

```bash
ssh ubuntu@<IP_DE_VOTRE_VPS_OVH>
```

Lancez le script d’installation (installe Docker, UFW, Fail2ban, Swap 2 Go, clone le dépôt dans `/opt/services-hub`, génère `.env.ovh` avec des mots de passe forts et planifie la sauvegarde PostgreSQL chaque nuit à 3 h) :

```bash
curl -fsSL https://raw.githubusercontent.com/bindjemeb/todo-spring-docker/feature/deploiement-ovh/deploy/ovh/setup-vps.sh \
  | sudo bash -s -- votre-domaine.fr votre-email@exemple.fr main
```

*(Notez bien les mots de passe Admin App et Grafana affichés à la fin du script, ou consultez `/opt/services-hub/.env.ovh`.)*

---

## 3. Configurer Stripe / Flutterwave (optionnel) et démarrer

Éditez `/opt/services-hub/.env.ovh` si vous souhaitez activer les paiements réels :

```bash
sudo nano /opt/services-hub/.env.ovh
```

Renseignez :
- **Stripe** : `STRIPE_SECRET_KEY=sk_live_...` et `STRIPE_WEBHOOK_SECRET=whsec_...`
  - URL webhook à déclarer dans Stripe : `https://votre-domaine.fr/api/payments/webhook` *(événement `checkout.session.completed`)*
- **Flutterwave** : `FLUTTERWAVE_SECRET_KEY=FLWSECK-...` et `FLUTTERWAVE_WEBHOOK_HASH=...`
  - URL webhook à déclarer dans Flutterwave : `https://votre-domaine.fr/api/payments/webhook/flutterwave` *(événement `charge.completed`)*

Puis lancez le déploiement :

```bash
cd /opt/services-hub
sudo bash deploy/ovh/deploy.sh main
```

Caddy génère automatiquement les certificats SSL/TLS **Let's Encrypt** en quelques secondes !

---

## 4. Accès en production

| Service | URL | Sécurité |
| :--- | :--- | :--- |
| **Site & Catalogue** | `https://votre-domaine.fr` | HTTPS automatique (Caddy) |
| **Swagger API** | `https://votre-domaine.fr/swagger-ui.html` | Réservé au rôle `ADMIN` |
| **Grafana (Logs + Métriques)** | `https://grafana.votre-domaine.fr` | Identifiants `.env.ovh` |
| **Portainer (Gestion visuelle Docker)** | `https://portainer.votre-domaine.fr` | Mot de passe admin à créer à la 1re ouverture *(sous 5 min après démarrage)* |
| **PostgreSQL / Spring Boot / Loki / Prometheus** | *Non exposés sur Internet* | Réseau Docker interne uniquement |

---

## 5. Déploiement automatique depuis GitHub Actions (optionnel)

Le workflow [deploy-ovh.yml](../../.github/workflows/deploy-ovh.yml) déploie automatiquement sur votre VPS OVH à chaque push sur `main` (ou manuellement via **Actions → Run workflow**).

Pour l’activer, ajoutez dans **GitHub → Settings → Secrets and variables → Actions** :
- `OVH_HOST` : IP publique ou domaine de votre VPS OVH
- `OVH_USER` : utilisateur SSH (ex. `ubuntu` ou `debian`, membre du groupe `docker`)
- `OVH_SSH_KEY` : clé privée SSH autorisée sur le VPS (`~/.ssh/authorized_keys`)
- `OVH_PORT` *(optionnel)* : `22` par défaut

---

## 6. Commandes utiles au quotidien

```bash
# Mettre à jour manuellement depuis main
cd /opt/services-hub && sudo bash deploy/ovh/deploy.sh main

# Voir l'état des conteneurs
docker compose -f docker-compose.ovh.yml --env-file .env.ovh ps

# Consulter les logs Spring Boot ou Caddy
docker logs todo-springboot --tail 100 -f
docker logs todo-caddy --tail 100 -f

# Lancer une sauvegarde PostgreSQL manuelle
sudo bash /opt/services-hub/deploy/ovh/backup-db.sh

# Accéder à PostgreSQL depuis DBeaver / pgAdmin sur votre PC via tunnel SSH (port 5432 fermé sur Internet)
ssh -L 5433:127.0.0.1:5432 ubuntu@<IP_DE_VOTRE_VPS_OVH>
# Puis dans DBeaver/pgAdmin : hôte=localhost, port=5433, base=tododb, user=postgres, mot de passe=.env.ovh

# Restaurer une sauvegarde PostgreSQL
gunzip -c /opt/backups/services-hub/tododb_YYYYMMDD_HHMMSS.sql.gz \
  | docker exec -i todo-postgres psql -U postgres -d tododb
```
