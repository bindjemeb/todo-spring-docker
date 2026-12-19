# Services Hub — Spring Boot + React + PostgreSQL (Docker Desktop)

Plateforme de mise en relation de **services entre déposeurs d'annonces et clients**, construite avec **Spring Boot 3 (Java 21)**, **React (Vite + Nginx)** et **PostgreSQL 16** sur **Docker Compose**.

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

## Parcours Déposeur d'annonce ↔ Client

1. **Déposeur d'annonce** : se connecte et publie une annonce (`POST /api/services`) avec titre, catégorie, tarif, ville et description → statut `OPEN` (*Disponible*).
2. **Client** : parcourt le catalogue (`GET /api/services`) et réserve un service (`POST /api/services/{id}/book`) → statut `RESERVED` (*Réservé*).
3. **Suivi** : le client ou le déposeur peut annuler la réservation (`POST /api/services/{id}/cancel` → retour `OPEN`) ou clôturer la prestation (`POST /api/services/{id}/complete` → `COMPLETED`).
4. **Suppression** : seul le déposeur peut supprimer son annonce (`DELETE /api/services/{id}`).

## Endpoints principaux

- `POST /api/auth/register` — Inscription
- `POST /api/auth/login` — Connexion (retourne un token JWT)
- `GET /api/auth/me` — Profil connecté
- `GET /api/services` — Catalogue public des annonces
- `GET /api/services/my-announcements` — Mes annonces déposées (authentifié)
- `GET /api/services/my-bookings` — Mes réservations client (authentifié)
- `POST /api/services` — Déposer une annonce
- `POST /api/services/{id}/book` — Réserver un service (Client)
- `POST /api/services/{id}/cancel` — Annuler une réservation
- `POST /api/services/{id}/complete` — Marquer un service terminé
- `DELETE /api/services/{id}` — Supprimer son annonce
- `GET /api/health` — Vérification de santé

## Arrêter le projet

```powershell
# Arrêter les conteneurs (conserve les données PostgreSQL)
docker compose down

# Arrêter et supprimer aussi le volume de données
docker compose down -v
```
