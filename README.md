# Services Hub — Spring Boot + React + PostgreSQL (Docker Desktop)

Plateforme de mise en relation de **services entre déposeurs d'annonces et clients** avec gestion des rôles (**`ADMIN`**, **`PUBLISHER`**, **`CLIENT`**), construite avec **Spring Boot 3 (Java 21)**, **React (Vite + Nginx)** et **PostgreSQL 16** sur **Docker Compose**.

## Démarrer le projet

Assurez-vous que **Docker Desktop** est lancé, puis exécutez dans ce dossier :

```powershell
docker compose up -d --build --force-recreate
```

## Accès

- **Page de présentation & Catalogue React** : `http://localhost:3000`
- **Page de connexion** : `http://localhost:3000/connexion`
- **Interface Swagger UI (ADMIN uniquement)** : `http://localhost:3000/swagger-ui.html`
- **Grafana (Logs & Métriques)** : `http://localhost:3001` *(identifiants : `admin` / `admin`)*
- **Prometheus (Métriques Spring Boot Actuator)** : `http://localhost:9090`
- **Interface Grafana Alloy (pipeline de collecte)** : `http://localhost:12345`
- **API Services** : `http://localhost:8080/api/services`

## Observabilité : Grafana + Loki + Alloy + Prometheus

- **Logs (Loki + Grafana Alloy)** : les logs de **Spring Boot (`app`)**, **React/Nginx (`frontend`)** et **PostgreSQL (`db`)** sont collectés automatiquement par **Grafana Alloy** et consultables dans le dashboard **« Services Hub — Logs & Requêtes »** (`http://localhost:3001/d/services-hub-logs`).
- **Métriques (Prometheus + Micrometer)** : Prometheus scrape `/actuator/prometheus` toutes les 5 s ; le dashboard **« Services Hub — Métriques JVM & API (Prometheus) »** (`http://localhost:3001/d/services-hub-metrics`) affiche le statut Spring Boot, les requêtes/s par endpoint, la latence, la mémoire JVM Heap, le CPU, les threads et les connexions PostgreSQL HikariCP.
- Exemples de requêtes LogQL dans **Explore → Loki** :
  - `{service="app"} |= "[HTTP]"` — toutes les requêtes API Spring Boot (méthode, statut, durée, utilisateur)
  - `{service="app"} |~ "ERROR|WARN"` — erreurs et avertissements Spring Boot
  - `{service="db"}` — logs PostgreSQL

## Rôles et permissions

- **`ADMIN`** *(Administrateur)* — Compte créé automatiquement au démarrage : **`admin` / `admin123`** *(configurable via `APP_ADMIN_USERNAME` et `APP_ADMIN_PASSWORD`)*.
  - Accès complet : modération (suppression/clôture de toute annonce) + panneau **Administration** pour lister les comptes, changer les rôles ou supprimer un utilisateur.
- **`PUBLISHER`** *(Déposeur d'annonce)* — Choisi lors de l'inscription.
  - Peut déposer des annonces (`POST /api/services`), suivre **Mes annonces déposées**, annuler/clôturer ses prestations réservées et supprimer ses propres annonces.
- **`CLIENT`** *(Client)* — Choisi lors de l'inscription.
  - Peut parcourir le catalogue, réserver des services (`POST /api/services/{id}/book`), suivre **Mes réservations client**, annuler ou marquer terminé ses réservations.

## Endpoints principaux

- `POST /api/auth/register` — Inscription (`role`: `CLIENT` ou `PUBLISHER`)
- `POST /api/auth/login` — Connexion (retourne un token JWT + rôle)
- `GET /api/auth/me` — Profil et rôle connectés
- `GET /api/services` — Catalogue public des annonces
- `GET /api/services/my-announcements` — Mes annonces déposées (`PUBLISHER`, `ADMIN`)
- `GET /api/services/my-bookings` — Mes réservations client (`CLIENT`, `ADMIN`)
- `POST /api/services` — Déposer une annonce (`PUBLISHER`, `ADMIN`)
- `POST /api/services/{id}/book` — Réserver un service (`CLIENT`, `ADMIN`)
- `POST /api/services/{id}/cancel` — Annuler une réservation (Client, Déposeur ou `ADMIN`)
- `POST /api/services/{id}/complete` — Marquer un service terminé (Client, Déposeur ou `ADMIN`)
- `DELETE /api/services/{id}` — Supprimer une annonce (son Déposeur ou `ADMIN`)
- `GET /api/admin/users` — Lister les utilisateurs (`ADMIN`)
- `PATCH /api/admin/users/{id}/role` — Changer le rôle d'un utilisateur (`ADMIN`)
- `DELETE /api/admin/users/{id}` — Supprimer un utilisateur (`ADMIN`)
- `GET /api/reviews/provider/{username}` — Note moyenne et avis d'un prestataire (public)
- `POST /api/reviews/service/{id}` — Publier un avis 1–5 ★ sur un service terminé (Client ou `ADMIN`)
- `GET /api/payments/config` — Tarifs, limites Gratuit/Pro et statut Stripe
- `POST /api/payments/checkout/pro` — Passer au **Compte Pro** (14,90 € / 30 jours)
- `POST /api/payments/checkout/boost/{id}` — Booster une annonce **« ⭐ À la une »** (3,90 € / 7 jours)
- `POST /api/payments/checkout/booking/{id}` — Payer & réserver un service via Stripe (10 % de commission plateforme)
- `GET /api/payments/my-history` — Historique personnel des paiements
- `GET /api/payments/admin/revenue` — Tableau de bord des revenus plateforme (`ADMIN`)
- `POST /api/payments/webhook` — Webhook officiel Stripe (`checkout.session.completed`)
- `GET /api/health` — Vérification de santé

## Monétisation & Configuration Paiements (Stripe & Flutterwave)

- **Pays utilisateur** : sélectionné à l'inscription et modifiable dans `/profil` ; pré-sélectionne automatiquement **Flutterwave (Mobile Money + FCFA)** pour les pays africains ou **Stripe (CB EUR)** pour l'Europe.
- **Plan Gratuit vs Compte Pro (14,90 € / 30j)** :
  - Gratuit : **2 annonces actives** (`OPEN`/`RESERVED`) et **1 photo** par annonce.
  - Pro : **annonces illimitées**, **4 photos** par annonce et badge **`✨ PRO`** (`ADMIN` dispose toujours des privilèges Pro).
- **Annonces « ⭐ À la une » (3,90 € / 7j)** : remontent automatiquement en tête du catalogue avec un encadré doré.
- **Avis & Notes (1–5 ★)** : le client peut noter le prestataire une fois le service marqué **Terminé**.
- **Mode Démo vs Paiements réels** :
  - Sans clé configurée, un **mode démo local** s'affiche pour **Stripe** et **Flutterwave** (Orange Money, MTN MoMo, Wave, M-Pesa, CB) afin de tout tester immédiatement.
  - Pour activer **Stripe** en réel : définissez `STRIPE_SECRET_KEY` et `STRIPE_WEBHOOK_SECRET` (`/api/payments/webhook`).
  - Pour activer **Flutterwave** en réel : définissez `FLUTTERWAVE_SECRET_KEY` et `FLUTTERWAVE_WEBHOOK_HASH` (`/api/payments/webhook/flutterwave`).

## Déploiement en production sur OVHcloud

Une stack de production prête pour un **VPS OVHcloud** (HTTPS automatique Let's Encrypt via **Caddy**, pare-feu UFW, sauvegardes PostgreSQL quotidiennes et CI/CD GitHub Actions) est disponible dans `docker-compose.ovh.yml` et documentée pas à pas dans [deploy/ovh/README-OVH.md](deploy/ovh/README-OVH.md).

## Arrêter le projet

```powershell
# Arrêter les conteneurs (conserve les données PostgreSQL)
docker compose down

# Arrêter et supprimer aussi le volume de données
docker compose down -v
```
