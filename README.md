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
- **Interface Swagger UI** : `http://localhost:8080/swagger-ui.html`
- **API Services** : `http://localhost:8080/api/services`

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
- `GET /api/health` — Vérification de santé

## Arrêter le projet

```powershell
# Arrêter les conteneurs (conserve les données PostgreSQL)
docker compose down

# Arrêter et supprimer aussi le volume de données
docker compose down -v
```
