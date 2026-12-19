import { useEffect, useState } from 'react';

const SERVICES_API = '/api/services';
const AUTH_API = '/api/auth';
const STORAGE_KEY = 'todo_auth_session';

const CATEGORIES = [
  'Bricolage',
  'Informatique',
  'Cours & Soutien',
  'Jardinage',
  'Transport',
  'Ménage',
  'Autre',
];

const STATUS_LABELS = {
  OPEN: 'Disponible',
  RESERVED: 'Réservé',
  COMPLETED: 'Terminé',
};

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
  if (pathname === '/services' || pathname === '/taches') return 'services';
  return 'home';
}

export default function App() {
  const [session, setSession] = useState(loadStoredSession);
  const [route, setRoute] = useState(() => getRouteFromPath(window.location.pathname));

  // Auth form state
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Services state
  const [services, setServices] = useState([]);
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'announcements' | 'bookings'
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [actionId, setActionId] = useState(null);

  // Publish form state
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [price, setPrice] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function navigate(nextRoute) {
    const pathMap = {
      home: '/',
      login: '/connexion',
      register: '/inscription',
      services: '/services',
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
    setActiveTab('all');
    setShowForm(false);
    setError('');
    navigate('home');
  }

  function authHeaders(extra = {}) {
    return session?.token
      ? { Authorization: `Bearer ${session.token}`, ...extra }
      : { ...extra };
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

  async function loadServices() {
    try {
      setLoading(true);
      setError('');
      const res = await fetch(SERVICES_API, { headers: authHeaders() });
      if (!res.ok) throw new Error(`Erreur HTTP ${res.status}`);
      const data = await res.json();
      setServices(data);
    } catch {
      setError("Impossible de charger les annonces depuis l'API Spring Boot.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (route === 'services') {
      loadServices();
    }
  }, [route, session?.token]);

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
      navigate('services');
    } catch {
      setAuthError("Impossible de contacter l'API d'authentification.");
    } finally {
      setAuthLoading(false);
    }
  }

  async function handlePublish(e) {
    e.preventDefault();
    if (!session?.token) {
      navigate('login');
      return;
    }

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3) return;

    try {
      setSubmitting(true);
      setError('');
      const payload = {
        title: trimmedTitle,
        category,
        price: price === '' ? null : Number(price),
        location: location.trim(),
        description: description.trim(),
      };
      const res = await fetch(SERVICES_API, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        saveSession(null);
        navigate('login');
        setAuthError('Votre session a expiré. Veuillez vous reconnecter.');
        return;
      }
      if (!res.ok) {
        setError(await extractErrorMessage(res, "Impossible de publier l'annonce."));
        return;
      }
      const created = await res.json();
      setServices((prev) => [created, ...prev]);
      setTitle('');
      setPrice('');
      setLocation('');
      setDescription('');
      setShowForm(false);
    } catch {
      setError("Impossible de publier l'annonce.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleServiceAction(id, action, method = 'POST') {
    if (!session?.token) {
      navigate('login');
      return;
    }
    try {
      setActionId(id);
      setError('');
      const url = action ? `${SERVICES_API}/${id}/${action}` : `${SERVICES_API}/${id}`;
      const res = await fetch(url, {
        method,
        headers: authHeaders(),
      });
      if (res.status === 401) {
        saveSession(null);
        navigate('login');
        setAuthError('Votre session a expiré. Veuillez vous reconnecter.');
        return;
      }
      if (!res.ok) {
        setError(await extractErrorMessage(res, "L'opération a échoué."));
        return;
      }
      if (method === 'DELETE') {
        setServices((prev) => prev.filter((s) => s.id !== id));
      } else {
        const updated = await res.json();
        setServices((prev) => prev.map((s) => (s.id === id ? updated : s)));
      }
    } catch {
      setError("Erreur réseau lors de l'action sur le service.");
    } finally {
      setActionId(null);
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
          <a href="/" className="brand" onClick={(e) => handleNavClick(e, 'home')}>
            <span className="brand-dot" />
            Services Hub
          </a>
          <div className="nav-links">
            <a
              href="/services"
              className="nav-link"
              onClick={(e) => handleNavClick(e, 'services')}
            >
              Annonces
            </a>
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
                  href="/services"
                  className="nav-btn-primary"
                  onClick={(e) => handleNavClick(e, 'services')}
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
          <span className="hero-badge">Déposeurs d&apos;annonces ↔ Clients • Spring Boot + React + Docker</span>
          <h1>Proposez vos services ou réservez ceux dont vous avez besoin.</h1>
          <p className="hero-text">
            Publiez une annonce en tant que <strong>déposeur d&apos;annonce</strong> (bricolage,
            informatique, cours, transport…) ou parcourez le catalogue pour réserver un service
            en tant que <strong>client</strong> et suivre son avancement jusqu&apos;à la réalisation.
          </p>
          <div className="hero-actions">
            {session?.token ? (
              <a
                href="/services"
                className="cta-primary"
                onClick={(e) => handleNavClick(e, 'services')}
              >
                Accéder aux services →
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
                <a
                  href="/services"
                  className="cta-secondary"
                  onClick={(e) => handleNavClick(e, 'services')}
                >
                  Parcourir les annonces
                </a>
              </>
            )}
          </div>
        </section>

        <section className="features">
          <article className="feature-card">
            <div className="feature-icon">📢</div>
            <h3>Espace Déposeur d&apos;annonce</h3>
            <p>
              Déposez vos services avec catégorie, tarif, ville et description, puis suivez
              en un coup d&apos;œil quel client a réservé votre annonce.
            </p>
          </article>
          <article className="feature-card">
            <div className="feature-icon">🤝</div>
            <h3>Espace Client</h3>
            <p>
              Recherchez parmi les annonces disponibles, réservez en un clic, annulez si besoin
              et validez le service une fois réalisé.
            </p>
          </article>
          <article className="feature-card">
            <div className="feature-icon">🔒</div>
            <h3>Comptes sécurisés & API Swagger</h3>
            <p>
              Authentification JWT, mots de passe chiffrés (BCrypt), base PostgreSQL persistante
              et API REST complète documentée dans Swagger UI.
            </p>
          </article>
        </section>

        <footer className="footer">
          <span>Services Hub — Mise en relation Déposeur d&apos;annonce &amp; Client</span>
          <div className="footer-links">
            <a href="/connexion" onClick={(e) => handleNavClick(e, 'login')}>
              Page de connexion
            </a>
            <a href="/services" onClick={(e) => handleNavClick(e, 'services')}>
              Catalogue des services
            </a>
            <a href="http://localhost:8080/swagger-ui.html" target="_blank" rel="noreferrer">
              Documentation Swagger
            </a>
          </div>
        </footer>
      </div>
    );
  }

  // 2. Page Connexion / Inscription
  if (route === 'login' || route === 'register') {
    const authMode = route === 'register' ? 'register' : 'login';

    return (
      <div className="page">
        <main className="card auth-card">
          <a href="/" className="back-link" onClick={(e) => handleNavClick(e, 'home')}>
            ← Retour à la présentation
          </a>

          <header className="header">
            <div>
              <h1>Espace Utilisateur</h1>
              <p className="subtitle">Connectez-vous pour déposer une annonce ou réserver un service</p>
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

  // 3. Plateforme de Services (/services)
  const myUsername = session?.username;
  const openCount = services.filter((s) => s.status === 'OPEN').length;
  const myAnnouncements = services.filter((s) => myUsername && s.publisherUsername === myUsername);
  const myBookings = services.filter((s) => myUsername && s.clientUsername === myUsername);

  const tabBaseList =
    activeTab === 'announcements'
      ? myAnnouncements
      : activeTab === 'bookings'
      ? myBookings
      : services;

  const query = search.trim().toLowerCase();
  const visibleServices = tabBaseList.filter((s) => {
    if (categoryFilter !== 'ALL' && s.category !== categoryFilter) return false;
    if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
    if (query) {
      const hay = `${s.title} ${s.description || ''} ${s.location || ''} ${s.category} ${s.publisherDisplayName}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  return (
    <div className="page">
      <main className="card wide-card">
        <header className="header">
          <div>
            <h1>Services Hub</h1>
            <p className="subtitle">
              {session?.token ? (
                <>
                  Connecté en tant que <strong>{session.displayName}</strong>{' '}
                  <span className="user-badge">@{session.username}</span>
                </>
              ) : (
                'Parcourez les annonces — connectez-vous pour déposer ou réserver un service'
              )}
            </p>
          </div>
          <div className="header-actions">
            <a href="/" className="secondary-link" onClick={(e) => handleNavClick(e, 'home')}>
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
            {session?.token ? (
              <>
                <button
                  type="button"
                  className="publish-toggle-btn"
                  onClick={() => setShowForm((v) => !v)}
                >
                  {showForm ? 'Fermer le formulaire' : '+ Déposer une annonce'}
                </button>
                <button type="button" className="logout-btn" onClick={handleLogout}>
                  Déconnexion
                </button>
              </>
            ) : (
              <a
                href="/connexion"
                className="publish-toggle-btn"
                onClick={(e) => handleNavClick(e, 'login')}
              >
                Se connecter
              </a>
            )}
          </div>
        </header>

        {showForm && session?.token && (
          <form className="publish-form" onSubmit={handlePublish}>
            <h2>Déposer une nouvelle annonce de service</h2>
            <div className="publish-grid">
              <label className="field">
                <span>Titre du service *</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="ex. Dépannage informatique à domicile"
                  required
                  minLength={3}
                  disabled={submitting}
                />
              </label>

              <label className="field">
                <span>Catégorie</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={submitting}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Tarif (€)</span>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="ex. 40 (optionnel)"
                  disabled={submitting}
                />
              </label>

              <label className="field">
                <span>Ville / Zone</span>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="ex. Paris / À distance"
                  disabled={submitting}
                />
              </label>
            </div>

            <label className="field">
              <span>Description</span>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Décrivez votre prestation, vos disponibilités..."
                disabled={submitting}
              />
            </label>

            <div className="publish-actions">
              <button
                type="button"
                className="logout-btn"
                onClick={() => setShowForm(false)}
                disabled={submitting}
              >
                Annuler
              </button>
              <button type="submit" className="primary-btn" disabled={submitting || title.trim().length < 3}>
                {submitting ? 'Publication...' : "Publier l'annonce"}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div className="alert">
            <span>{error}</span>
            <button type="button" className="retry-btn" onClick={loadServices}>
              Actualiser
            </button>
          </div>
        )}

        <div className="view-tabs">
          <button
            type="button"
            className={activeTab === 'all' ? 'active' : ''}
            onClick={() => setActiveTab('all')}
          >
            Catalogue ({services.length}) · <strong>{openCount} dispo</strong>
          </button>
          {session?.token && (
            <>
              <button
                type="button"
                className={activeTab === 'announcements' ? 'active' : ''}
                onClick={() => setActiveTab('announcements')}
              >
                Mes annonces déposées ({myAnnouncements.length})
              </button>
              <button
                type="button"
                className={activeTab === 'bookings' ? 'active' : ''}
                onClick={() => setActiveTab('bookings')}
              >
                Mes réservations client ({myBookings.length})
              </button>
            </>
          )}
        </div>

        <div className="filter-bar">
          <input
            type="text"
            className="search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un service, une ville, un déposeur..."
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="ALL">Toutes catégories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">Tous statuts</option>
            <option value="OPEN">Disponible</option>
            <option value="RESERVED">Réservé</option>
            <option value="COMPLETED">Terminé</option>
          </select>
        </div>

        {loading ? (
          <p className="empty">Chargement des annonces...</p>
        ) : visibleServices.length === 0 ? (
          <p className="empty">
            {activeTab === 'announcements'
              ? "Vous n'avez encore déposé aucune annonce. Cliquez sur « + Déposer une annonce »."
              : activeTab === 'bookings'
              ? "Vous n'avez encore réservé aucun service dans le catalogue."
              : 'Aucune annonce ne correspond à vos critères.'}
          </p>
        ) : (
          <div className="service-list">
            {visibleServices.map((service) => {
              const isPublisher = myUsername && service.publisherUsername === myUsername;
              const isClient = myUsername && service.clientUsername === myUsername;
              const busy = actionId === service.id;

              return (
                <article key={service.id} className={`service-card status-${service.status.toLowerCase()}`}>
                  <div className="service-top">
                    <div className="service-meta">
                      <span className={`status-badge status-${service.status.toLowerCase()}`}>
                        {STATUS_LABELS[service.status] || service.status}
                      </span>
                      <span className="category-badge">{service.category}</span>
                      {service.location && <span className="location-badge">📍 {service.location}</span>}
                    </div>
                    <div className="service-price">
                      {service.price !== null && service.price !== undefined
                        ? `${Number(service.price).toFixed(2).replace(/\.00$/, '')} €`
                        : 'Prix à convenir'}
                    </div>
                  </div>

                  <h3 className="service-title">{service.title}</h3>
                  {service.description && <p className="service-desc">{service.description}</p>}

                  <div className="service-parties">
                    <div className="party">
                      <span className="party-label">Déposeur d&apos;annonce :</span>{' '}
                      <strong>{service.publisherDisplayName}</strong>{' '}
                      <span className="party-handle">@{service.publisherUsername}</span>
                      {isPublisher && <span className="me-pill">Vous</span>}
                    </div>
                    {service.clientUsername && (
                      <div className="party">
                        <span className="party-label">Client :</span>{' '}
                        <strong>{service.clientDisplayName}</strong>{' '}
                        <span className="party-handle">@{service.clientUsername}</span>
                        {isClient && <span className="me-pill client-pill">Vous</span>}
                      </div>
                    )}
                  </div>

                  <div className="service-actions">
                    {service.status === 'OPEN' && !isPublisher && (
                      <button
                        type="button"
                        className="book-btn"
                        disabled={busy}
                        onClick={() => handleServiceAction(service.id, 'book')}
                      >
                        {session?.token
                          ? busy
                            ? 'Réservation...'
                            : 'Réserver ce service (Client)'
                          : 'Se connecter pour réserver'}
                      </button>
                    )}

                    {service.status === 'RESERVED' && (isPublisher || isClient) && (
                      <>
                        <button
                          type="button"
                          className="complete-btn"
                          disabled={busy}
                          onClick={() => handleServiceAction(service.id, 'complete')}
                        >
                          ✓ Marquer terminé
                        </button>
                        <button
                          type="button"
                          className="cancel-btn"
                          disabled={busy}
                          onClick={() => handleServiceAction(service.id, 'cancel')}
                        >
                          Annuler la réservation
                        </button>
                      </>
                    )}

                    {isPublisher && (
                      <button
                        type="button"
                        className="delete-btn"
                        disabled={busy}
                        onClick={() => handleServiceAction(service.id, '', 'DELETE')}
                      >
                        Supprimer l&apos;annonce
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
