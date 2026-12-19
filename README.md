# Todo Spring Boot + PostgreSQL (Docker Desktop)

Application d'exemple **Spring Boot 3 (Java 21)** connectée à **PostgreSQL 16** via **Docker Compose**.

## Démarrer le projet

Assurez-vous que **Docker Desktop** est lancé, puis exécutez dans ce dossier :

```powershell
docker compose up --build
```

L'API est disponible sur `http://localhost:8080/api/tasks`.

## Frontend React (conteneur séparé)

L'interface web React (servie par Nginx dans le conteneur `todo-frontend`) est disponible sur :
- **Application React** : `http://localhost:3000`

Nginx redirige automatiquement les appels `/api/*` vers le conteneur Spring Boot (`app:8080`).

## Documentation Swagger / OpenAPI

Une fois les conteneurs démarrés :
- **Interface Swagger UI** : `http://localhost:8080/swagger-ui.html`
- **Spécification OpenAPI (JSON)** : `http://localhost:8080/v3/api-docs`
- **Spécification OpenAPI (YAML)** : `http://localhost:8080/v3/api-docs.yaml`

## Espace utilisateur & Authentification JWT

Chaque utilisateur peut créer un compte et se connecter pour gérer uniquement ses propres tâches :
- `POST /api/auth/register` — Inscription (`{"username":"alice","displayName":"Alice","password":"secret"}`)
- `POST /api/auth/login` — Connexion (retourne un `token` JWT)
- `GET /api/auth/me` — Profil de l'utilisateur connecté
- `GET /api/health` — Vérification de santé publique

Dans **Swagger UI** (`http://localhost:8080/swagger-ui.html`), appelez `/api/auth/register` ou `/api/auth/login`, copiez le `token`, puis cliquez sur **Authorize** et collez-le.

## Tester l'API (PowerShell)

S'inscrire et récupérer un token :
```powershell
$auth = Invoke-RestMethod -Uri http://localhost:8080/api/auth/register `
  -Method Post `
  -ContentType "application/json" `
  -Body '{"username":"alice","displayName":"Alice","password":"secret"}'
$headers = @{ Authorization = "Bearer $($auth.token)" }
```

Créer une tâche :
```powershell
Invoke-RestMethod -Uri http://localhost:8080/api/tasks `
  -Method Post `
  -Headers $headers `
  -ContentType "application/json" `
  -Body '{"title": "Tester Spring Boot avec Docker"}'
```

Lister mes tâches :
```powershell
Invoke-RestMethod -Uri http://localhost:8080/api/tasks -Headers $headers
```

Basculer le statut d'une tâche (remplacez `1` par l'ID) :
```powershell
Invoke-RestMethod -Uri http://localhost:8080/api/tasks/1/toggle -Method Patch -Headers $headers
```

Supprimer une tâche :
```powershell
Invoke-RestMethod -Uri http://localhost:8080/api/tasks/1 -Method Delete -Headers $headers
```

## Arrêter le projet

```powershell
# Arrêter les conteneurs (conserve les données PostgreSQL)
docker compose down

# Arrêter et supprimer aussi le volume de données
docker compose down -v
```
