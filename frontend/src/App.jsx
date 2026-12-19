import { useEffect, useState } from 'react';

const TASKS_API = '/api/tasks';
const AUTH_API = '/api/auth';
const STORAGE_KEY = 'todo_auth_session';

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function getRouteFromPath(pathname) {
  if (pathname === '/connexion') return 'login';
  if (pathname === '/inscription') return 'register';
  if (pathname === '/taches') return 'tasks';
  return 'home';
}

export default function App() {
  const [session, setSession] = useState(loadStoredSession);
  const [route, setRoute] = useState(() => getRouteFromPath(window.location.pathname));

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [tasks, setTasks] = useState([]);
  const [title, setTitle] = useState('');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function navigate(nextRoute) {
    const pathMap = {
      home: '/',
      login: '/connexion',
      register: '/inscription',
      tasks: '/taches',
    };
    const nextPath = pathMap[nextRoute] || '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoute(nextRoute);
    setAuthError('');
  }

  useEffect(() => {
    function onPopState() {
      setRoute(getRouteFromPath(window.location.pathname));
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function saveSession(nextSession) {
    setSession(nextSession);
    if (nextSession) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  function handleLogout() {
    saveSession(null);
    setTasks([]);
    setTitle('');
    setError('');
    setFilter('all');
    navigate('home');
  }

  function authHeaders(extra = {}) {
    return {
      Authorization: `Bearer ${session?.token}`,
      ...extra,
    };
  }

  async function extractErrorMessage(res, fallback) {
    try {
      const data = await res.json();
      if (data && data.message) return data.message;
    } catch {
      // ignore JSON parse errors
    }
    return fallback;
  }

  async function loadTasks() {
    if (!session?.token) return;
    try {
      setLoading(true);
      setError('');
      const res = await fetch(TASKS_API, { headers: authHeaders() });
      if (res.status === 401) {
        saveSession(null);
        setTasks([]);
        navigate('login');
        setAuthError('Votre session a expiré. Veuillez vous reconnecter.');
        return;
      }
      if (!res.ok) throw new Error(`Erreur HTTP ${res.status}`);
      const data = await res.json();
      setTasks(data);
    } catch {
      setError("Impossible de charger vos tâches depuis l'API Spring Boot.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (session?.token && route === 'tasks') {
      loadTasks();
    }
  }, [session?.token, route]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);

    const isRegister = route === 'register';
    const endpoint = isRegister ? `${AUTH_API}/register` : `${AUTH_API}/login`;
    const body = isRegister
      ? { username: username.trim(), displayName: displayName.trim(), password }
      : { username: username.trim(), password };

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const msg = await extractErrorMessage(
          res,
          isRegister
            ? 'Impossible de créer le compte.'
            : 'Identifiant ou mot de passe incorrect.'
        );
        setAuthError(msg);
        return;
      }

      const data = await res.json();
      saveSession({
        token: data.token,
        username: data.username,
        displayName: data.displayName || data.username,
      });
      setUsername('');
      setDisplayName('');
      setPassword('');
      navigate('tasks');
    } catch {
      setAuthError("Impossible de contacter l'API d'authentification.");
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleAdd(e) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    try {
      setSubmitting(true);
      setError('');
      const res = await fetch(TASKS_API, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ title: trimmed, completed: false }),
      });
      if (res.status === 401) {
        saveSession(null);
        navigate('login');
        setAuthError('Votre session a expiré. Veuillez vous reconnecter.');
        return;
      }
      if (!res.ok) throw new Error(`Erreur HTTP ${res.status}`);
      const created = await res.json();
      setTasks((prev) => [...prev, created]);
      setTitle('');
    } catch {
      setError("Impossible d'ajouter la tâche.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggle(id) {
    try {
      setError('');
      const res = await fetch(`${TASKS_API}/${id}/toggle`, {
        method: 'PATCH',
        headers: authHeaders(),
      });
      if (res.status === 401) {
        saveSession(null);
        navigate('login');
        return;
      }
      if (!res.ok) throw new Error(`Erreur HTTP ${res.status}`);
      const updated = await res.json();
      setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
    } catch {
      setError('Impossible de mettre à jour le statut de la tâche.');
    }
  }

  async function handleDelete(id) {
    try {
      setError('');
      const res = await fetch(`${TASKS_API}/${id}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (res.status === 401) {
        saveSession(null);
        navigate('login');
        return;
      }
      if (!res.ok) throw new Error(`Erreur HTTP ${res.status}`);
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch {
      setError('Impossible de supprimer la tâche.');
    }
  }

  function handleNavClick(e, targetRoute) {
    e.preventDefault();
    navigate(targetRoute);
  }

  // 1. Page de présentation (Accueil)
  if (route === 'home') {
    return (
      <div className="landing-page">
        <nav className="navbar">
          <a
            href="/"
            className="brand"
            onClick={(e) => handleNavClick(e, 'home')}
          >
            <span className="brand-dot" />
            Mes Tâches
          </a>
          <div className="nav-links">
            <a
              href="http://localhost:8080/swagger-ui.html"
              className="nav-link"
              target="_blank"
              rel="noreferrer"
            >
              Swagger API ↗
            </a>
            {session?.token ? (
              <>
                <a
                  href="/taches"
                  className="nav-btn-primary"
                  onClick={(e) => handleNavClick(e, 'tasks')}
                >
                  Mon espace ({session.displayName})
                </a>
                <button type="button" className="nav-btn-ghost" onClick={handleLogout}>
                  Déconnexion
                </button>
              </>
            ) : (
              <>
                <a
                  href="/connexion"
                  className="nav-link"
                  onClick={(e) => handleNavClick(e, 'login')}
                >
                  Se connecter
                </a>
                <a
                  href="/inscription"
                  className="nav-btn-primary"
                  onClick={(e) => handleNavClick(e, 'register')}
                >
                  Créer un compte
                </a>
              </>
            )}
          </div>
        </nav>

        <section className="hero">
          <span className="hero-badge">Spring Boot 3 • React • PostgreSQL • Docker</span>
          <h1>Organisez vos tâches simplement, dans votre espace personnel.</h1>
          <p className="hero-text">
            Créez votre compte en quelques secondes, suivez l&apos;avancement de vos tâches au quotidien
            et retrouvez vos données en toute sécurité grâce à une authentification JWT dédiée.
          </p>
          <div className="hero-actions">
            {session?.token ? (
              <a
                href="/taches"
                className="cta-primary"
                onClick={(e) => handleNavClick(e, 'tasks')}
              >
                Accéder à mes tâches →
              </a>
            ) : (
              <>
                <a
                  href="/connexion"
                  className="cta-primary"
                  onClick={(e) => handleNavClick(e, 'login')}
                >
                  Se connecter →
                </a>
                <a
                  href="/inscription"
                  className="cta-secondary"
                  onClick={(e) => handleNavClick(e, 'register')}
                >
                  Créer un compte
                </a>
              </>
            )}
          </div>
        </section>

        <section className="features">
          <article className="feature-card">
            <div className="feature-icon">🔒</div>
            <h3>Espace privé sécurisé</h3>
            <p>
              Chaque utilisateur dispose de son propre compte avec mot de passe chiffré (BCrypt)
              et session JWT : vos tâches restent strictement privées.
            </p>
          </article>
          <article className="feature-card">
            <div className="feature-icon">✅</div>
            <h3>Suivi clair et rapide</h3>
            <p>
              Ajoutez vos tâches, filtrez par statut (Toutes, En cours, Terminées), cochez ce qui
              est fait et supprimez en un clic.
            </p>
          </article>
          <article className="feature-card">
            <div className="feature-icon">🐳</div>
            <h3>Architecture conteneurisée</h3>
            <p>
              Frontend React servi par Nginx, API REST Spring Boot documentée par Swagger et base
              PostgreSQL persistante orchestrés sur Docker.
            </p>
          </article>
        </section>

        <footer className="footer">
          <span>Mes Tâches — Application de démonstration Full-Stack Docker</span>
          <div className="footer-links">
            <a href="/connexion" onClick={(e) => handleNavClick(e, 'login')}>
              Page de connexion
            </a>
            <a
              href="http://localhost:8080/swagger-ui.html"
              target="_blank"
              rel="noreferrer"
            >
              Documentation Swagger
            </a>
          </div>
        </footer>
      </div>
    );
  }

  // 2. Page Connexion / Inscription (ou redirection si /taches sans session)
  if (!session?.token || route === 'login' || route === 'register') {
    const authMode = route === 'register' ? 'register' : 'login';

    return (
      <div className="page">
        <main className="card auth-card">
          <a
            href="/"
            className="back-link"
            onClick={(e) => handleNavClick(e, 'home')}
          >
            ← Retour à la présentation
          </a>

          <header className="header">
            <div>
              <h1>Espace Utilisateur</h1>
              <p className="subtitle">Connectez-vous pour gérer vos tâches personnelles</p>
            </div>
            <a
              className="swagger-link"
              href="http://localhost:8080/swagger-ui.html"
              target="_blank"
              rel="noreferrer"
            >
              Swagger API ↗
            </a>
          </header>

          <div className="auth-tabs">
            <button
              type="button"
              className={authMode === 'login' ? 'active' : ''}
              onClick={() => navigate('login')}
            >
              Connexion
            </button>
            <button
              type="button"
              className={authMode === 'register' ? 'active' : ''}
              onClick={() => navigate('register')}
            >
              Créer un compte
            </button>
          </div>

          {authError && <div className="alert">{authError}</div>}

          <form className="auth-form" onSubmit={handleAuthSubmit}>
            <label className="field">
              <span>Nom d&apos;utilisateur</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ex. alice"
                autoComplete="username"
                required
                minLength={3}
                disabled={authLoading}
              />
            </label>

            {authMode === 'register' && (
              <label className="field">
                <span>Nom affiché (optionnel)</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="ex. Alice Martin"
                  disabled={authLoading}
                />
              </label>
            )}

            <label className="field">
              <span>Mot de passe</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="4 caractères minimum"
                autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                required
                minLength={4}
                disabled={authLoading}
              />
            </label>

            <button type="submit" className="primary-btn" disabled={authLoading}>
              {authLoading
                ? 'Patientez...'
                : authMode === 'register'
                ? 'Créer mon compte'
                : 'Se connecter'}
            </button>
          </form>
        </main>
      </div>
    );
  }

  // 3. Espace personnel des tâches (/taches)
  const completedCount = tasks.filter((t) => t.completed).length;
  const activeCount = tasks.length - completedCount;

  const visibleTasks = tasks.filter((t) => {
    if (filter === 'active') return !t.completed;
    if (filter === 'completed') return t.completed;
    return true;
  });

  return (
    <div className="page">
      <main className="card">
        <header className="header">
          <div>
            <h1>Mes Tâches</h1>
            <p className="subtitle">
              Connecté en tant que <strong>{session.displayName}</strong>{' '}
              <span className="user-badge">@{session.username}</span>
            </p>
          </div>
          <div className="header-actions">
            <a
              href="/"
              className="secondary-link"
              onClick={(e) => handleNavClick(e, 'home')}
            >
              Accueil
            </a>
            <a
              className="swagger-link"
              href="http://localhost:8080/swagger-ui.html"
              target="_blank"
              rel="noreferrer"
            >
              Swagger API ↗
            </a>
            <button type="button" className="logout-btn" onClick={handleLogout}>
              Déconnexion
            </button>
          </div>
        </header>

        <form className="task-form" onSubmit={handleAdd}>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ajouter une nouvelle tâche..."
            disabled={submitting}
          />
          <button type="submit" disabled={submitting || !title.trim()}>
            {submitting ? 'Ajout...' : 'Ajouter'}
          </button>
        </form>

        {error && (
          <div className="alert">
            <span>{error}</span>
            <button type="button" className="retry-btn" onClick={loadTasks}>
              Réessayer
            </button>
          </div>
        )}

        <div className="toolbar">
          <div className="stats">
            <span>Total : <strong>{tasks.length}</strong></span>
            <span>En cours : <strong>{activeCount}</strong></span>
            <span>Terminées : <strong>{completedCount}</strong></span>
          </div>
          <div className="filters">
            <button
              type="button"
              className={filter === 'all' ? 'active' : ''}
              onClick={() => setFilter('all')}
            >
              Toutes
            </button>
            <button
              type="button"
              className={filter === 'active' ? 'active' : ''}
              onClick={() => setFilter('active')}
            >
              En cours
            </button>
            <button
              type="button"
              className={filter === 'completed' ? 'active' : ''}
              onClick={() => setFilter('completed')}
            >
              Terminées
            </button>
          </div>
        </div>

        {loading ? (
          <p className="empty">Chargement de vos tâches...</p>
        ) : visibleTasks.length === 0 ? (
          <p className="empty">Aucune tâche dans votre espace pour le moment.</p>
        ) : (
          <ul className="task-list">
            {visibleTasks.map((task) => (
              <li key={task.id} className={`task-item ${task.completed ? 'completed' : ''}`}>
                <label className="task-label">
                  <input
                    type="checkbox"
                    checked={task.completed}
                    onChange={() => handleToggle(task.id)}
                  />
                  <span className="task-title">{task.title}</span>
                </label>
                <button
                  type="button"
                  className="delete-btn"
                  onClick={() => handleDelete(task.id)}
                  title="Supprimer cette tâche"
                >
                  Supprimer
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
