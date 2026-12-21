import { useEffect, useState } from 'react';

const SERVICES_API = '/api/services';
const CATEGORIES_API = '/api/categories';
const MESSAGES_API = '/api/messages';
const AUTH_API = '/api/auth';
const ADMIN_API = '/api/admin';
const STORAGE_KEY = 'todo_auth_session';
const MAX_PHOTOS = 4;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PAGE_SIZE = 15;

const STATUS_LABELS = {
  OPEN: 'Disponible',
  RESERVED: 'Réservé',
  COMPLETED: 'Terminé',
};

const ROLE_LABELS = {
  ADMIN: 'Administrateur',
  PUBLISHER: "Déposeur d'annonce",
  CLIENT: 'Client',
};

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function parseRoute(pathname) {
  if (pathname === '/connexion') return { name: 'login', serviceId: null };
  if (pathname === '/inscription') return { name: 'register', serviceId: null };
  if (pathname === '/profil') return { name: 'profile', serviceId: null };
  const detailMatch = pathname.match(/^\/services\/(\d+)$/);
  if (detailMatch) return { name: 'detail', serviceId: Number(detailMatch[1]) };
  if (pathname === '/services' || pathname === '/taches') return { name: 'services', serviceId: null };
  return { name: 'home', serviceId: null };
}

export default function App() {
  const [session, setSession] = useState(loadStoredSession);
  const initialRoute = parseRoute(window.location.pathname);
  const [route, setRoute] = useState(initialRoute.name);
  const [detailServiceId, setDetailServiceId] = useState(initialRoute.serviceId);
  const [detailService, setDetailService] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailPhotoIndex, setDetailPhotoIndex] = useState(0);

  // Auth form state
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [registerRole, setRegisterRole] = useState('CLIENT');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Services state
  const [services, setServices] = useState([]);
  const [activeTab, setActiveTab] = useState('announcements'); // 'announcements' | 'bookings' | 'messages' | 'admin'
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [actionId, setActionId] = useState(null);

  // Categories state (from PostgreSQL)
  const [categories, setCategories] = useState([]);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryBusy, setCategoryBusy] = useState(false);

  // Admin users state
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminBusyId, setAdminBusyId] = useState(null);

  // Publish form state
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPhotos, setSelectedPhotos] = useState([]); // [{ file, previewUrl }]
  const [photoError, setPhotoError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Messaging state (Client <-> Producteur)
  const [conversations, setConversations] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [dismissedUnreadCount, setDismissedUnreadCount] = useState(0);
  const [activeConv, setActiveConv] = useState(null);
  // activeConv: { serviceId, serviceTitle, serviceStatus, publisherUsername, publisherDisplayName, clientUsername, clientDisplayName }
  const [threadMessages, setThreadMessages] = useState([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [messageDraft, setMessageDraft] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);

  // Profile edit state (/profil)
  const [profileDisplayName, setProfileDisplayName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  // Lightbox state: { urls: string[], index: number, title: string } | null
  const [lightbox, setLightbox] = useState(null);

  const userRole = session?.role || null;
  const isAdmin = userRole === 'ADMIN';
  const canPublish = userRole === 'PUBLISHER' || isAdmin;
  const canBook = Boolean(session?.token);

  function navigate(nextRoute, serviceId = null) {
    const pathMap = {
      home: '/',
      login: '/connexion',
      register: '/inscription',
      profile: '/profil',
      services: '/services',
    };
    const nextPath =
      nextRoute === 'detail' && serviceId ? `/services/${serviceId}` : pathMap[nextRoute] || '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoute(nextRoute);
    setDetailServiceId(nextRoute === 'detail' ? serviceId : null);
    setDetailPhotoIndex(0);
    setDetailError('');
    setAuthError('');
    setProfileError('');
    setProfileSuccess('');
  }

  useEffect(() => {
    function onPopState() {
      const parsed = parseRoute(window.location.pathname);
      setRoute(parsed.name);
      setDetailServiceId(parsed.serviceId);
      setDetailPhotoIndex(0);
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

  function defaultTabForRole(role) {
    return role === 'CLIENT' ? 'bookings' : 'announcements';
  }

  function handleLogout() {
    fetch(`${AUTH_API}/logout`, { method: 'POST' }).catch(() => {});
    saveSession(null);
    setActiveTab('announcements');
    setShowForm(false);
    setAdminUsers([]);
    setConversations([]);
    setUnreadCount(0);
    setDismissedUnreadCount(0);
    setActiveConv(null);
    setThreadMessages([]);
    setMessageDraft('');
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

  // Synchronise le rôle et le profil courant au chargement
  useEffect(() => {
    if (!session?.token) return;
    let cancelled = false;
    fetch(`${AUTH_API}/me`, { headers: { Authorization: `Bearer ${session.token}` } })
      .then((res) => {
        if (res.status === 401) {
          if (!cancelled) saveSession(null);
          return null;
        }
        return res.ok ? res.json() : null;
      })
      .then((profile) => {
        if (!cancelled && profile) {
          if (
            profile.role !== session.role ||
            profile.displayName !== session.displayName ||
            (profile.email || '') !== (session.email || '') ||
            (profile.phone || '') !== (session.phone || '')
          ) {
            saveSession({
              token: session.token,
              username: profile.username,
              displayName: profile.displayName || profile.username,
              email: profile.email || '',
              phone: profile.phone || '',
              role: profile.role,
            });
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [session?.token]);

  async function loadCategories() {
    try {
      const res = await fetch(CATEGORIES_API);
      if (!res.ok) return;
      const data = await res.json();
      setCategories(data);
      setCategory((current) => {
        if (current && data.some((c) => c.name === current)) return current;
        return data.length > 0 ? data[0].name : '';
      });
    } catch {
      // ignore initial load error; handled by main alert if API down
    }
  }

  async function loadServiceDetail(id) {
    if (!id) return;
    try {
      setDetailLoading(true);
      setDetailError('');
      const res = await fetch(`${SERVICES_API}/${id}`, { headers: authHeaders() });
      if (!res.ok) {
        setDetailService(null);
        setDetailError(
          res.status === 404
            ? "Cette annonce est introuvable ou a été supprimée."
            : "Impossible de charger le détail de cette annonce."
        );
        return;
      }
      const data = await res.json();
      setDetailService(data);
    } catch {
      setDetailError("Impossible de contacter l'API Spring Boot.");
    } finally {
      setDetailLoading(false);
    }
  }

  useEffect(() => {
    if (route === 'detail' && detailServiceId) {
      loadServiceDetail(detailServiceId);
    }
  }, [route, detailServiceId, session?.token]);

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

  async function loadAdminUsers() {
    if (!session?.token || !isAdmin) return;
    try {
      setAdminLoading(true);
      setError('');
      const res = await fetch(`${ADMIN_API}/users`, { headers: authHeaders() });
      if (res.status === 401) {
        saveSession(null);
        navigate('login');
        return;
      }
      if (!res.ok) {
        setError(await extractErrorMessage(res, 'Impossible de charger les utilisateurs.'));
        return;
      }
      const data = await res.json();
      setAdminUsers(data);
    } catch {
      setError("Impossible de contacter l'API d'administration.");
    } finally {
      setAdminLoading(false);
    }
  }

  async function loadUnreadCount() {
    if (!session?.token) return;
    try {
      const res = await fetch(`${MESSAGES_API}/unread-count`, { headers: authHeaders() });
      if (res.ok) {
        const data = await res.json();
        setUnreadCount(data.unreadCount || 0);
      }
    } catch {
      // ignore background poll errors
    }
  }

  async function loadConversations() {
    if (!session?.token) return;
    try {
      const res = await fetch(`${MESSAGES_API}/conversations`, { headers: authHeaders() });
      if (res.ok) {
        const data = await res.json();
        setConversations(data);
        const totalUnread = data.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
        setUnreadCount(totalUnread);
      }
    } catch {
      // ignore
    }
  }

  async function loadThread(conv, silent = false) {
    if (!session?.token || !conv) return;
    try {
      if (!silent) setThreadLoading(true);
      const query = conv.clientUsername
        ? `?clientUsername=${encodeURIComponent(conv.clientUsername)}`
        : '';
      const res = await fetch(`${MESSAGES_API}/services/${conv.serviceId}${query}`, {
        headers: authHeaders(),
      });
      if (!res.ok) {
        if (!silent) {
          setError(await extractErrorMessage(res, 'Impossible de charger cette conversation.'));
        }
        return;
      }
      const data = await res.json();
      setThreadMessages(data);
      loadConversations();
    } catch {
      if (!silent) setError('Erreur réseau lors du chargement des messages.');
    } finally {
      if (!silent) setThreadLoading(false);
    }
  }

  function openMessagingForService(service) {
    if (!session?.token) {
      navigate('login');
      return;
    }
    const isPub = service.publisherUsername === session.username;
    navigate('services');
    setActiveTab('messages');
    setShowForm(false);
    setError('');

    if (isPub) {
      const existing = conversations.find((c) => c.serviceId === service.id);
      if (existing) {
        setActiveConv(existing);
        loadThread(existing);
      } else if (service.clientUsername) {
        const conv = {
          serviceId: service.id,
          serviceTitle: service.title,
          serviceStatus: service.status,
          publisherUsername: service.publisherUsername,
          publisherDisplayName: service.publisherDisplayName,
          clientUsername: service.clientUsername,
          clientDisplayName: service.clientDisplayName,
        };
        setActiveConv(conv);
        loadThread(conv);
      } else {
        loadConversations();
      }
      return;
    }

    const conv = {
      serviceId: service.id,
      serviceTitle: service.title,
      serviceStatus: service.status,
      publisherUsername: service.publisherUsername,
      publisherDisplayName: service.publisherDisplayName,
      clientUsername: session.username,
      clientDisplayName: session.displayName,
    };
    setActiveConv(conv);
    loadThread(conv);
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    if (!session?.token || !activeConv) return;
    const content = messageDraft.trim();
    if (!content) return;

    try {
      setSendingMessage(true);
      setError('');
      const res = await fetch(`${MESSAGES_API}/services/${activeConv.serviceId}`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          content,
          clientUsername: activeConv.clientUsername,
        }),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, "Impossible d'envoyer le message."));
        return;
      }
      const created = await res.json();
      setThreadMessages((prev) => [...prev, created]);
      setMessageDraft('');
      loadConversations();
    } catch {
      setError("Erreur réseau lors de l'envoi du message.");
    } finally {
      setSendingMessage(false);
    }
  }

  // Vérification automatique des nouveaux messages toutes les 10 secondes sur tout le site
  useEffect(() => {
    if (!session?.token) return undefined;
    loadUnreadCount();
    const timer = setInterval(() => {
      loadUnreadCount();
    }, 10000);
    return () => clearInterval(timer);
  }, [session?.token]);

  // Met à jour le titre de l'onglet du navigateur et réinitialise l'état masqué si tout est lu
  useEffect(() => {
    if (unreadCount === 0 && dismissedUnreadCount !== 0) {
      setDismissedUnreadCount(0);
    }
    document.title =
      unreadCount > 0
        ? `(${unreadCount}) Services Hub — Annonces & Réservations`
        : 'Services Hub — Annonces & Réservations';
  }, [unreadCount, dismissedUnreadCount]);

  function openInbox() {
    if (!session?.token) {
      navigate('login');
      return;
    }
    setShowForm(false);
    setActiveTab('messages');
    navigate('services');
    loadConversations();
  }

  function renderMessageNotificationToast() {
    if (
      !session?.token ||
      unreadCount <= 0 ||
      unreadCount <= dismissedUnreadCount ||
      (route === 'services' && activeTab === 'messages')
    ) {
      return null;
    }

    return (
      <div className="msg-toast" role="status" aria-live="polite">
        <div className="msg-toast-icon">🔔</div>
        <div className="msg-toast-text">
          <strong>
            {unreadCount === 1
              ? '1 nouveau message non lu'
              : `${unreadCount} nouveaux messages non lus`}
          </strong>
          <span>Consultez votre messagerie pour répondre.</span>
        </div>
        <button type="button" className="msg-toast-btn" onClick={openInbox}>
          Ouvrir
        </button>
        <button
          type="button"
          className="msg-toast-close"
          aria-label="Fermer la notification"
          onClick={() => setDismissedUnreadCount(unreadCount)}
        >
          ×
        </button>
      </div>
    );
  }

  useEffect(() => {
    if (route === 'services') {
      if (!session?.token) {
        navigate('login');
        return;
      }
      if (
        (activeTab === 'announcements' && !canPublish) ||
        (activeTab === 'bookings' && !canBook) ||
        (activeTab === 'admin' && !isAdmin)
      ) {
        setActiveTab(defaultTabForRole(userRole));
      }
    }
  }, [route, session?.token, userRole, canPublish, canBook, isAdmin, activeTab]);

  useEffect(() => {
    if (route === 'services' || route === 'home') {
      loadServices();
      loadCategories();
      if (session?.token) {
        loadUnreadCount();
      }
    }
  }, [route, session?.token]);

  useEffect(() => {
    if (route === 'services' && activeTab === 'messages' && session?.token) {
      loadConversations();
    }
  }, [route, activeTab, session?.token]);

  useEffect(() => {
    if (route !== 'services' || activeTab !== 'messages' || !activeConv || !session?.token) {
      return undefined;
    }
    const timer = setInterval(() => {
      loadThread(activeConv, true);
    }, 5000);
    return () => clearInterval(timer);
  }, [route, activeTab, activeConv, session?.token]);

  useEffect(() => {
    if (route === 'services' && activeTab === 'admin' && isAdmin) {
      loadAdminUsers();
    }
  }, [route, activeTab, isAdmin]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);

    const isRegister = route === 'register';
    const endpoint = isRegister ? `${AUTH_API}/register` : `${AUTH_API}/login`;
    const body = isRegister
      ? {
          username: username.trim(),
          email: email.trim(),
          phone: phone.trim(),
          displayName: displayName.trim(),
          password,
          role: registerRole,
        }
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
      const nextRole = data.role || 'CLIENT';
      saveSession({
        token: data.token,
        username: data.username,
        displayName: data.displayName || data.username,
        email: data.email || '',
        phone: data.phone || '',
        role: nextRole,
      });
      setUsername('');
      setEmail('');
      setPhone('');
      setDisplayName('');
      setPassword('');
      setActiveTab(defaultTabForRole(nextRole));
      navigate('services');
    } catch {
      setAuthError("Impossible de contacter l'API d'authentification.");
    } finally {
      setAuthLoading(false);
    }
  }

  function clearSelectedPhotos() {
    selectedPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setSelectedPhotos([]);
    setPhotoError('');
  }

  function handleSelectPhotos(e) {
    const incoming = Array.from(e.target.files || []);
    e.target.value = '';
    if (incoming.length === 0) return;

    setPhotoError('');
    const remaining = MAX_PHOTOS - selectedPhotos.length;
    if (remaining <= 0) {
      setPhotoError(`Maximum ${MAX_PHOTOS} photos par annonce.`);
      return;
    }

    const accepted = [];
    for (const file of incoming) {
      if (!file.type.startsWith('image/')) {
        setPhotoError('Seules les images (JPEG, PNG, WebP, GIF) sont acceptées.');
        continue;
      }
      if (file.size > MAX_PHOTO_BYTES) {
        setPhotoError(`« ${file.name} » dépasse la limite de 5 Mo.`);
        continue;
      }
      if (accepted.length >= remaining) {
        setPhotoError(`Maximum ${MAX_PHOTOS} photos par annonce.`);
        break;
      }
      accepted.push({ file, previewUrl: URL.createObjectURL(file) });
    }

    if (accepted.length > 0) {
      setSelectedPhotos((prev) => [...prev, ...accepted]);
    }
  }

  function handleRemoveSelectedPhoto(index) {
    setSelectedPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
    setPhotoError('');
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
      setPhotoError('');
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
      let created = await res.json();

      if (selectedPhotos.length > 0) {
        const formData = new FormData();
        selectedPhotos.forEach((p) => formData.append('files', p.file));
        const uploadRes = await fetch(`${SERVICES_API}/${created.id}/photos`, {
          method: 'POST',
          headers: authHeaders(),
          body: formData,
        });
        if (uploadRes.ok) {
          created = await uploadRes.json();
        } else {
          setError(
            await extractErrorMessage(
              uploadRes,
              "L'annonce a été créée mais l'envoi des photos a échoué."
            )
          );
        }
      }

      setServices((prev) => [created, ...prev]);
      setTitle('');
      setPrice('');
      setLocation('');
      setDescription('');
      clearSelectedPhotos();
      setShowForm(false);
    } catch {
      setError("Impossible de publier l'annonce.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUploadMorePhotos(serviceId, e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        setError('Seules les images (JPEG, PNG, WebP, GIF) sont acceptées.');
        return;
      }
      if (file.size > MAX_PHOTO_BYTES) {
        setError(`« ${file.name} » dépasse la limite de 5 Mo.`);
        return;
      }
    }

    try {
      setActionId(serviceId);
      setError('');
      const formData = new FormData();
      files.forEach((f) => formData.append('files', f));
      const res = await fetch(`${SERVICES_API}/${serviceId}/photos`, {
        method: 'POST',
        headers: authHeaders(),
        body: formData,
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, "Impossible d'ajouter ces photos.."));
        return;
      }
      const updated = await res.json();
      setServices((prev) => prev.map((s) => (s.id === serviceId ? updated : s)));
    } catch {
      setError("Erreur réseau lors de l'envoi des photos.");
    } finally {
      setActionId(null);
    }
  }

  async function handleDeletePhoto(serviceId, photoUrl) {
    const photoId = photoUrl.split('/').pop();
    try {
      setActionId(serviceId);
      setError('');
      const res = await fetch(`${SERVICES_API}/${serviceId}/photos/${photoId}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, 'Impossible de supprimer cette photo!!.'));
        return;
      }
      const updated = await res.json();
      setServices((prev) => prev.map((s) => (s.id === serviceId ? updated : s)));
    } catch {
      setError('Erreur réseau lors de la suppression de la photo.');
    } finally {
      setActionId(null);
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
        if (detailService?.id === id) {
          setDetailService(null);
          navigate('home');
        }
      } else {
        const updated = await res.json();
        setServices((prev) => prev.map((s) => (s.id === id ? updated : s)));
        if (detailService?.id === id) {
          setDetailService(updated);
        }
      }
    } catch {
      setError("Erreur réseau lors de l'action sur le service.");
    } finally {
      setActionId(null);
    }
  }

  async function handleAddCategory(e) {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (trimmed.length < 2) return;
    try {
      setCategoryBusy(true);
      setError('');
      const res = await fetch(CATEGORIES_API, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name: trimmed }),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, "Impossible d'ajouter cette catégorie."));
        return;
      }
      const created = await res.json();
      setCategories((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
      );
      if (!category) setCategory(created.name);
      setNewCategoryName('');
    } catch {
      setError("Erreur réseau lors de l'ajout de la catégorie.");
    } finally {
      setCategoryBusy(false);
    }
  }

  async function handleDeleteCategory(catId) {
    try {
      setCategoryBusy(true);
      setError('');
      const res = await fetch(`${CATEGORIES_API}/${catId}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, 'Impossible de supprimer cette catégorie.'));
        return;
      }
      setCategories((prev) => {
        const next = prev.filter((c) => c.id !== catId);
        if (next.length > 0 && !next.some((c) => c.name === category)) {
          setCategory(next[0].name);
        }
        return next;
      });
    } catch {
      setError('Erreur réseau lors de la suppression de la catégorie.');
    } finally {
      setCategoryBusy(false);
    }
  }

  async function handleAdminChangeRole(userId, nextRole) {
    try {
      setAdminBusyId(userId);
      setError('');
      const res = await fetch(`${ADMIN_API}/users/${userId}/role`, {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ role: nextRole }),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, 'Impossible de modifier le rôle.'));
        return;
      }
      const updated = await res.json();
      setAdminUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
    } catch {
      setError('Erreur réseau lors de la modification du rôle.');
    } finally {
      setAdminBusyId(null);
    }
  }

  async function handleAdminDeleteUser(userId) {
    try {
      setAdminBusyId(userId);
      setError('');
      const res = await fetch(`${ADMIN_API}/users/${userId}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, "Impossible de supprimer l'utilisateur."));
        return;
      }
      setAdminUsers((prev) => prev.filter((u) => u.id !== userId));
      loadServices();
    } catch {
      setError("Erreur réseau lors de la suppression de l'utilisateur.");
    } finally {
      setAdminBusyId(null);
    }
  }

  useEffect(() => {
    if (route === 'profile') {
      if (!session?.token) {
        navigate('login');
        return;
      }
      setProfileDisplayName(session.displayName || '');
      setProfileEmail(session.email || '');
      setProfilePhone(session.phone || '');
      setCurrentPassword('');
      setNewPassword('');
    }
  }, [route, session?.displayName, session?.email, session?.phone, session?.token]);

  async function handleUpdateProfile(e) {
    e.preventDefault();
    if (!session?.token) {
      navigate('login');
      return;
    }
    setProfileError('');
    setProfileSuccess('');
    setProfileSaving(true);

    try {
      const payload = {
        displayName: profileDisplayName.trim(),
        email: profileEmail.trim(),
        phone: profilePhone.trim(),
        currentPassword: currentPassword || null,
        newPassword: newPassword || null,
      };
      const res = await fetch(`${AUTH_API}/me`, {
        method: 'PUT',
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
        setProfileError(
          await extractErrorMessage(res, 'Impossible de mettre à jour vos informations.')
        );
        return;
      }
      const updated = await res.json();
      saveSession({
        token: session.token,
        username: updated.username,
        displayName: updated.displayName || updated.username,
        email: updated.email || '',
        phone: updated.phone || '',
        role: updated.role || session.role,
      });
      setCurrentPassword('');
      setNewPassword('');
      setProfileSuccess('Vos informations personnelles ont été mises à jour.');
    } catch {
      setProfileError("Erreur réseau lors de la mise à jour du profil.");
    } finally {
      setProfileSaving(false);
    }
  }

  useEffect(() => {
    setCurrentPage(1);
  }, [search, categoryFilter, statusFilter, activeTab, route]);

  function goToPage(page) {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderPagination(totalItems, safePage, totalPages) {
    if (totalPages <= 1) return null;
    const from = (safePage - 1) * PAGE_SIZE + 1;
    const to = Math.min(safePage * PAGE_SIZE, totalItems);
    const pages = Array.from({ length: totalPages }, (_, i) => i + 1);

    return (
      <nav className="pagination-bar" aria-label="Pagination des annonces">
        <span className="pagination-info">
          Annonces {from}–{to} sur {totalItems} · Page {safePage}/{totalPages}
        </span>
        <div className="pagination-controls">
          <button
            type="button"
            className="page-btn"
            disabled={safePage <= 1}
            onClick={() => goToPage(safePage - 1)}
          >
            ← Précédente
          </button>
          {pages.map((p) => (
            <button
              type="button"
              key={p}
              className={`page-btn ${p === safePage ? 'active' : ''}`}
              onClick={() => goToPage(p)}
            >
              {p}
            </button>
          ))}
          <button
            type="button"
            className="page-btn"
            disabled={safePage >= totalPages}
            onClick={() => goToPage(safePage + 1)}
          >
            Suivante →
          </button>
        </div>
      </nav>
    );
  }

  function handleNavClick(e, targetRoute) {
    e.preventDefault();
    navigate(targetRoute);
  }

  // 1. Page de présentation & Catalogue public (Accueil)
  if (route === 'home') {
    const homeQuery = search.trim().toLowerCase();
    const filteredHomeServices = services.filter((s) => {
      if (categoryFilter !== 'ALL' && s.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (homeQuery) {
        const hay = `${s.title} ${s.description || ''} ${s.location || ''} ${s.category} ${s.publisherDisplayName}`.toLowerCase();
        if (!hay.includes(homeQuery)) return false;
      }
      return true;
    });
    const homeTotalPages = Math.max(1, Math.ceil(filteredHomeServices.length / PAGE_SIZE));
    const homeSafePage = Math.min(currentPage, homeTotalPages);
    const paginatedHomeServices = filteredHomeServices.slice(
      (homeSafePage - 1) * PAGE_SIZE,
      homeSafePage * PAGE_SIZE
    );

    return (
      <div className="landing-backdrop">
        <div className="landing-page">
        <nav className="navbar">
          <a href="/" className="brand" onClick={(e) => handleNavClick(e, 'home')}>
            <span className="brand-dot" />
            Services Hub
          </a>
          <div className="nav-links">
            {isAdmin && (
              <>
                <a
                  href="/swagger-ui.html"
                  className="nav-link"
                  target="_blank"
                  rel="noreferrer"
                >
                  Swagger API ↗
                </a>
                <a
                  href="http://localhost:3001/d/services-hub-logs"
                  className="nav-link"
                  target="_blank"
                  rel="noreferrer"
                >
                  Grafana Logs ↗
                </a>
                <a
                  href="http://localhost:3001/d/services-hub-metrics"
                  className="nav-link"
                  target="_blank"
                  rel="noreferrer"
                >
                  Métriques ↗
                </a>
                <a
                  href="http://localhost:9090"
                  className="nav-link"
                  target="_blank"
                  rel="noreferrer"
                >
                  Prometheus ↗
                </a>
              </>
            )}
            {session?.token ? (
              <>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    className="notif-bell-btn"
                    onClick={openInbox}
                    title="Ouvrir mes messages non lus"
                  >
                    🔔 <span className="unread-pill">{unreadCount}</span>
                  </button>
                )}
                <a
                  href="/services"
                  className="nav-btn-primary"
                  onClick={(e) => handleNavClick(e, 'services')}
                >
                  Mon espace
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
          <h1>Proposez vos services ou réservez ceux dont vous avez besoin.</h1>
          <p className="hero-text">
            Inscrivez-vous en tant que <strong>Déposeur d&apos;annonce</strong> pour publier vos
            prestations, en tant que <strong>Client</strong> pour réserver des services, ou
            connectez-vous en <strong>Administrateur</strong> pour superviser la plateforme.
          </p>
        </section>

        <section className="features">
          <article className="feature-card">
            <div className="feature-icon">📢</div>
            <h3>Déposeur d&apos;annonce</h3>
            <p>
              Publiez vos services avec tarif, photos et ville, et suivez vos réservations.
            </p>
          </article>
          <article className="feature-card">
            <div className="feature-icon">🤝</div>
            <h3>Client</h3>
            <p>
              Parcourez les annonces disponibles, réservez en un clic et suivez l&apos;avancement.
            </p>
          </article>
          <article className="feature-card">
            <div className="feature-icon">🛡️</div>
            <h3>Administrateur</h3>
            <p>
              Gérez les comptes, rôles, catégories en base et modérez les annonces.
            </p>
          </article>
        </section>

        <section className="home-listings">
          <div className="home-listings-head">
            <h2>Catalogue des annonces ({filteredHomeServices.length} / {services.length})</h2>
            {session?.token && (
              <a
                href="/services"
                className="home-see-all"
                onClick={(e) => handleNavClick(e, 'services')}
              >
                Gérer mes services →
              </a>
            )}
          </div>

          <div className="filter-bar home-filter-bar">
            <input
              type="text"
              className="search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un service, une ville, un déposeur..."
            />
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="ALL">Toutes catégories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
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

          {error && (
            <div className="alert">
              <span>{error}</span>
              <button type="button" className="retry-btn" onClick={loadServices}>
                Actualiser
              </button>
            </div>
          )}

          {loading ? (
            <p className="home-listings-empty">Chargement des annonces...</p>
          ) : filteredHomeServices.length === 0 ? (
            <p className="home-listings-empty">
              Aucune annonce ne correspond à vos critères de recherche.
            </p>
          ) : (
            <>
              <div className="home-listings-grid">
                {paginatedHomeServices.map((service) => {
                const isPub = session?.username && service.publisherUsername === session.username;
                const busy = actionId === service.id;
                const photos = service.photoUrls || [];
                const extraCount = photos.length - 1;
                return (
                  <article key={service.id} className="home-listing-card">
                    {photos.length > 0 && (
                      <div
                        className="home-listing-thumb"
                        onClick={() =>
                          setLightbox({
                            urls: photos,
                            index: 0,
                            title: service.title,
                          })
                        }
                        title="Cliquer pour agrandir la photo"
                      >
                        <img src={photos[0]} alt={service.title} loading="lazy" />
                        {extraCount > 0 && <span className="photo-count-badge">+{extraCount}</span>}
                      </div>
                    )}
                    <div className="home-listing-body">
                      <div className="home-listing-top">
                        <span className={`status-badge status-${service.status.toLowerCase()}`}>
                          {STATUS_LABELS[service.status] || service.status}
                        </span>
                        <span className="home-listing-price">
                          {service.price !== null && service.price !== undefined
                            ? `${Number(service.price).toFixed(2).replace(/\.00$/, '')} €`
                            : 'À convenir'}
                        </span>
                      </div>
                      <h3>
                        <a
                          href={`/services/${service.id}`}
                          className="service-title-link"
                          onClick={(e) => {
                            e.preventDefault();
                            navigate('detail', service.id);
                          }}
                        >
                          {service.title}
                        </a>
                      </h3>
                      <div className="home-listing-meta">
                        <span>{service.category}</span>
                        {service.location && <span>• 📍 {service.location}</span>}
                      </div>
                      {service.description && (
                        <p className="home-listing-desc">{service.description}</p>
                      )}
                      <div className="home-listing-footer">
                        <span className="home-listing-pub">
                          Par <strong>{service.publisherDisplayName}</strong>
                          {isPub && <span className="me-pill">Vous</span>}
                        </span>
                        <div className="home-listing-actions">
                          <a
                            href={`/services/${service.id}`}
                            className="view-service-link"
                            onClick={(e) => {
                              e.preventDefault();
                              navigate('detail', service.id);
                            }}
                          >
                            👁️ Voir
                          </a>
                          {session?.token && !isPub && canBook && (
                            <button
                              type="button"
                              className="contact-btn"
                              disabled={busy}
                              onClick={() => openMessagingForService(service)}
                            >
                              💬 Contacter
                            </button>
                          )}
                          {session?.token && service.status === 'OPEN' && !isPub && canBook && (
                            <button
                              type="button"
                              className="book-btn"
                              disabled={busy}
                              onClick={() => handleServiceAction(service.id, 'book')}
                            >
                              {busy ? '...' : 'Réserver'}
                            </button>
                          )}
                          {session?.token && isAdmin && (
                            <button
                              type="button"
                              className="delete-btn"
                              disabled={busy}
                              onClick={() => handleServiceAction(service.id, '', 'DELETE')}
                            >
                              Supprimer
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
              </div>
              {renderPagination(filteredHomeServices.length, homeSafePage, homeTotalPages)}
            </>
          )}
        </section>

        <footer className="footer">
          <span>Services Hub — Spring Boot + React + PostgreSQL + RBAC JWT</span>
          <div className="footer-links">
            {!session?.token && (
              <a href="/connexion" onClick={(e) => handleNavClick(e, 'login')}>
                Page de connexion
              </a>
            )}
            {session?.token && (
              <a href="/services" onClick={(e) => handleNavClick(e, 'services')}>
                Mon espace
              </a>
            )}
            {isAdmin && (
              <a href="/swagger-ui.html" target="_blank" rel="noreferrer">
                Documentation Swagger
              </a>
            )}
          </div>
        </footer>
        </div>

        {renderMessageNotificationToast()}

        {lightbox && (
          <div className="lightbox-backdrop" onClick={() => setLightbox(null)}>
            <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="lightbox-close"
                onClick={() => setLightbox(null)}
                aria-label="Fermer"
              >
                ×
              </button>
              <img
                src={lightbox.urls[lightbox.index]}
                alt={`${lightbox.title} - photo ${lightbox.index + 1}`}
              />
              <div className="lightbox-footer">
                <span>
                  {lightbox.title} ({lightbox.index + 1}/{lightbox.urls.length})
                </span>
                {lightbox.urls.length > 1 && (
                  <div className="lightbox-nav">
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox((prev) => ({
                          ...prev,
                          index: (prev.index - 1 + prev.urls.length) % prev.urls.length,
                        }))
                      }
                    >
                      ‹ Précédente
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox((prev) => ({
                          ...prev,
                          index: (prev.index + 1) % prev.urls.length,
                        }))
                      }
                    >
                      Suivante ›
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 1 bis. Page publique de détail d'un service (/services/:id) — accessible même sans être connecté
  if (route === 'detail') {
    const photos = detailService?.photoUrls || [];
    const safeIndex = detailPhotoIndex < photos.length ? detailPhotoIndex : 0;
    const isPub = Boolean(
      session?.username && detailService && detailService.publisherUsername === session.username
    );
    const isCli = Boolean(
      session?.username && detailService && detailService.clientUsername === session.username
    );
    const busy = detailService && actionId === detailService.id;

    return (
      <div className="page">
        <main className="card detail-card">
          <div className="detail-top-bar">
            <a href="/" className="back-link" onClick={(e) => handleNavClick(e, 'home')}>
              ← Retour aux annonces
            </a>
            <div className="header-actions">
              {session?.token ? (
                <>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      className="notif-bell-btn light"
                      onClick={openInbox}
                      title="Ouvrir mes messages non lus"
                    >
                      🔔 <span className="unread-pill">{unreadCount}</span>
                    </button>
                  )}
                  <a
                    href="/services"
                    className="secondary-link"
                    onClick={(e) => handleNavClick(e, 'services')}
                  >
                    Mon espace
                  </a>
                  <button type="button" className="logout-btn" onClick={handleLogout}>
                    Déconnexion
                  </button>
                </>
              ) : (
                <>
                  <a
                    href="/connexion"
                    className="secondary-link"
                    onClick={(e) => handleNavClick(e, 'login')}
                  >
                    Se connecter
                  </a>
                  <a
                    href="/inscription"
                    className="publish-toggle-btn"
                    onClick={(e) => handleNavClick(e, 'register')}
                  >
                    Créer un compte
                  </a>
                </>
              )}
            </div>
          </div>

          {error && <div className="alert">{error}</div>}

          {detailLoading ? (
            <p className="empty">Chargement de l&apos;annonce...</p>
          ) : detailError || !detailService ? (
            <div className="alert">{detailError || 'Annonce introuvable.'}</div>
          ) : (
            <div className="detail-content">
              {photos.length > 0 && (
                <div className="detail-photos">
                  <div
                    className="detail-main-photo"
                    onClick={() =>
                      setLightbox({
                        urls: photos,
                        index: safeIndex,
                        title: detailService.title,
                      })
                    }
                    title="Cliquer pour agrandir"
                  >
                    <img src={photos[safeIndex]} alt={detailService.title} />
                  </div>
                  {photos.length > 1 && (
                    <div className="detail-thumbs">
                      {photos.map((url, idx) => (
                        <button
                          type="button"
                          key={url}
                          className={`detail-thumb-btn ${idx === safeIndex ? 'active' : ''}`}
                          onClick={() => setDetailPhotoIndex(idx)}
                        >
                          <img src={url} alt={`Photo ${idx + 1}`} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="detail-header-row">
                <div className="service-meta">
                  <span className={`status-badge status-${detailService.status.toLowerCase()}`}>
                    {STATUS_LABELS[detailService.status] || detailService.status}
                  </span>
                  <span className="category-badge">{detailService.category}</span>
                  {detailService.location && (
                    <span className="location-badge">📍 {detailService.location}</span>
                  )}
                </div>
                <div className="detail-price">
                  {detailService.price !== null && detailService.price !== undefined
                    ? `${Number(detailService.price).toFixed(2).replace(/\.00$/, '')} €`
                    : 'Prix à convenir'}
                </div>
              </div>

              <h1 className="detail-title">{detailService.title}</h1>

              {detailService.description ? (
                <p className="detail-description">{detailService.description}</p>
              ) : (
                <p className="detail-description muted">Aucune description complémentaire.</p>
              )}

              <div className="detail-info-grid">
                <div>
                  <span>Déposeur d&apos;annonce</span>
                  <strong>
                    {detailService.publisherDisplayName} (@{detailService.publisherUsername})
                    {isPub && <span className="me-pill">Vous</span>}
                  </strong>
                </div>
                <div>
                  <span>Publiée le</span>
                  <strong>
                    {detailService.createdAt
                      ? new Date(detailService.createdAt).toLocaleDateString('fr-FR', {
                          day: '2-digit',
                          month: 'long',
                          year: 'numeric',
                        })
                      : '—'}
                  </strong>
                </div>
                {detailService.clientUsername && (
                  <div>
                    <span>Réservée par</span>
                    <strong>
                      {detailService.clientDisplayName} (@{detailService.clientUsername})
                      {isCli && <span className="me-pill client-pill">Vous</span>}
                    </strong>
                  </div>
                )}
              </div>

              {session?.token && (
                <div className="service-actions">
                  {!isPub && canBook && (
                    <button
                      type="button"
                      className="contact-btn"
                      disabled={busy}
                      onClick={() => openMessagingForService(detailService)}
                    >
                      💬 Contacter le producteur
                    </button>
                  )}
                  {detailService.status === 'OPEN' && !isPub && canBook && (
                    <button
                      type="button"
                      className="book-btn"
                      disabled={busy}
                      onClick={() => handleServiceAction(detailService.id, 'book')}
                    >
                      {busy ? 'Réservation...' : 'Réserver ce service'}
                    </button>
                  )}
                  {detailService.status === 'RESERVED' && (isPub || isCli || isAdmin) && (
                    <>
                      <button
                        type="button"
                        className="complete-btn"
                        disabled={busy}
                        onClick={() => handleServiceAction(detailService.id, 'complete')}
                      >
                        ✓ Marquer terminé
                      </button>
                      <button
                        type="button"
                        className="cancel-btn"
                        disabled={busy}
                        onClick={() => handleServiceAction(detailService.id, 'cancel')}
                      >
                        Annuler la réservation
                      </button>
                    </>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      className="delete-btn"
                      disabled={busy}
                      onClick={() => handleServiceAction(detailService.id, '', 'DELETE')}
                    >
                      Supprimer l&apos;annonce (Admin)
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </main>

        {renderMessageNotificationToast()}

        {lightbox && (
          <div className="lightbox-backdrop" onClick={() => setLightbox(null)}>
            <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="lightbox-close"
                onClick={() => setLightbox(null)}
                aria-label="Fermer"
              >
                ×
              </button>
              <img
                src={lightbox.urls[lightbox.index]}
                alt={`${lightbox.title} - photo ${lightbox.index + 1}`}
              />
              <div className="lightbox-footer">
                <span>
                  {lightbox.title} ({lightbox.index + 1}/{lightbox.urls.length})
                </span>
                {lightbox.urls.length > 1 && (
                  <div className="lightbox-nav">
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox((prev) => ({
                          ...prev,
                          index: (prev.index - 1 + prev.urls.length) % prev.urls.length,
                        }))
                      }
                    >
                      ‹ Précédente
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox((prev) => ({
                          ...prev,
                          index: (prev.index + 1) % prev.urls.length,
                        }))
                      }
                    >
                      Suivante ›
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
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
              <p className="subtitle">Connectez-vous ou créez votre compte avec votre rôle</p>
            </div>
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
            {authMode === 'register' && (
              <div className="field">
                <span>Choisissez votre rôle</span>
                <div className="role-picker">
                  <button
                    type="button"
                    className={`role-option ${registerRole === 'CLIENT' ? 'selected' : ''}`}
                    onClick={() => setRegisterRole('CLIENT')}
                  >
                    <strong>🤝 Client</strong>
                    <small>Réserver des services</small>
                  </button>
                  <button
                    type="button"
                    className={`role-option ${registerRole === 'PUBLISHER' ? 'selected' : ''}`}
                    onClick={() => setRegisterRole('PUBLISHER')}
                  >
                    <strong>📢 Déposeur d&apos;annonce</strong>
                    <small>Publier mes services</small>
                  </button>
                </div>
              </div>
            )}

            <label className="field">
              <span>{authMode === 'register' ? "Nom d'utilisateur" : "Nom d'utilisateur ou email"}</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={authMode === 'register' ? 'ex. alice' : 'ex. alice ou alice@exemple.fr'}
                autoComplete="username"
                required
                minLength={3}
                disabled={authLoading}
              />
            </label>

            {authMode === 'register' && (
              <>
                <label className="field">
                  <span>Email (unique) *</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ex. alice@exemple.fr"
                    autoComplete="email"
                    required
                    disabled={authLoading}
                  />
                </label>

                <label className="field">
                  <span>Téléphone (unique) *</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="ex. 06 12 34 56 78 ou +33 6 12 34 56 78"
                    autoComplete="tel"
                    required
                    disabled={authLoading}
                  />
                </label>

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
              </>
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
                ? `Créer mon compte (${ROLE_LABELS[registerRole]})`
                : 'Se connecter'}
            </button>
          </form>

          {authMode === 'login' && (
            <p className="demo-hint">
              Compte administrateur par défaut : <code>admin</code> / <code>admin123</code>
            </p>
          )}
        </main>
      </div>
    );
  }

  // 2 bis. Page Profil utilisateur (/profil)
  if (route === 'profile' && session?.token) {

    return (
      <div className="page">
        <main className="card profile-card">
          <div className="profile-top-links">
            <a href="/services" className="back-link" onClick={(e) => handleNavClick(e, 'services')}>
              ← Retour aux annonces
            </a>
            <a href="/" className="back-link" onClick={(e) => handleNavClick(e, 'home')}>
              Accueil
            </a>
          </div>

          <header className="header">
            <div>
              <h1>Mes informations personnelles</h1>
              <p className="subtitle">
                Compte <strong>@{session.username}</strong>{' '}
                <span className={`role-badge role-${(userRole || 'CLIENT').toLowerCase()}`}>
                  {ROLE_LABELS[userRole] || userRole}
                </span>
              </p>
            </div>
            <button type="button" className="logout-btn" onClick={handleLogout}>
              Déconnexion
            </button>
          </header>

          <div className="profile-summary">
            <div>
              <span>Identifiant</span>
              <strong>@{session.username}</strong>
            </div>
            <div>
              <span>Rôle</span>
              <strong>{ROLE_LABELS[userRole] || userRole}</strong>
            </div>
            <div>
              <span>Email actuel</span>
              <strong>{session.email || 'Non renseigné'}</strong>
            </div>
            <div>
              <span>Téléphone actuel</span>
              <strong>{session.phone || 'Non renseigné'}</strong>
            </div>
          </div>

          {profileError && <div className="alert">{profileError}</div>}
          {profileSuccess && <div className="success-alert">{profileSuccess}</div>}

          <form className="auth-form" onSubmit={handleUpdateProfile}>
            <label className="field">
              <span>Nom affiché</span>
              <input
                type="text"
                value={profileDisplayName}
                onChange={(e) => setProfileDisplayName(e.target.value)}
                placeholder="ex. Alice Martin"
                required
                disabled={profileSaving}
              />
            </label>

            <label className="field">
              <span>Email (unique) *</span>
              <input
                type="email"
                value={profileEmail}
                onChange={(e) => setProfileEmail(e.target.value)}
                placeholder="ex. alice@exemple.fr"
                required
                disabled={profileSaving}
              />
            </label>

            <label className="field">
              <span>Téléphone (unique) *</span>
              <input
                type="tel"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                placeholder="ex. 06 12 34 56 78 ou +33 6 12 34 56 78"
                required
                disabled={profileSaving}
              />
            </label>

            <div className="password-box">
              <h3>Changer mon mot de passe (optionnel)</h3>
              <label className="field">
                <span>Mot de passe actuel</span>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Laisser vide pour ne pas changer"
                  autoComplete="current-password"
                  disabled={profileSaving}
                />
              </label>
              <label className="field">
                <span>Nouveau mot de passe</span>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="4 caractères minimum"
                  autoComplete="new-password"
                  minLength={newPassword ? 4 : undefined}
                  disabled={profileSaving}
                />
              </label>
            </div>

            <button type="submit" className="primary-btn" disabled={profileSaving}>
              {profileSaving ? 'Enregistrement...' : 'Enregistrer mes informations'}
            </button>
          </form>
        </main>
        {renderMessageNotificationToast()}
      </div>
    );
  }

  // 3. Mon espace (/services) — uniquement les services de la personne connectée
  const myUsername = session?.username;
  const myAnnouncements = services.filter((s) => myUsername && s.publisherUsername === myUsername);
  const myBookings = services.filter((s) => myUsername && s.clientUsername === myUsername);

  const tabBaseList =
    activeTab === 'bookings'
      ? myBookings
      : activeTab === 'announcements'
      ? myAnnouncements
      : canPublish
      ? myAnnouncements
      : myBookings;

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
  const spaceTotalPages = Math.max(1, Math.ceil(visibleServices.length / PAGE_SIZE));
  const spaceSafePage = Math.min(currentPage, spaceTotalPages);
  const paginatedVisibleServices = visibleServices.slice(
    (spaceSafePage - 1) * PAGE_SIZE,
    spaceSafePage * PAGE_SIZE
  );

  return (
    <div className="page">
      <main className="card wide-card">
        <header className="header">
          <div>
            <h1>Mon espace</h1>
            <p className="subtitle">
              {session?.token ? (
                <>
                  Connecté en tant que <strong>{session.displayName}</strong>{' '}
                  <span className="user-badge">@{session.username}</span>{' '}
                  <span className={`role-badge role-${(userRole || 'CLIENT').toLowerCase()}`}>
                    {ROLE_LABELS[userRole] || userRole}
                  </span>
                </>
              ) : (
                'Connectez-vous pour accéder à vos services'
              )}
            </p>
          </div>
          <div className="header-actions">
            <a href="/" className="secondary-link" onClick={(e) => handleNavClick(e, 'home')}>
              Accueil &amp; Catalogue
            </a>
            {isAdmin && (
              <>
                <a
                  className="swagger-link"
                  href="/swagger-ui.html"
                  target="_blank"
                  rel="noreferrer"
                >
                  Swagger API ↗
                </a>
                <a
                  className="swagger-link"
                  href="http://localhost:3001/d/services-hub-logs"
                  target="_blank"
                  rel="noreferrer"
                >
                  Grafana Logs ↗
                </a>
                <a
                  className="swagger-link"
                  href="http://localhost:3001/d/services-hub-metrics"
                  target="_blank"
                  rel="noreferrer"
                >
                  Métriques ↗
                </a>
                <a
                  className="swagger-link"
                  href="http://localhost:9090"
                  target="_blank"
                  rel="noreferrer"
                >
                  Prometheus ↗
                </a>
              </>
            )}
            {session?.token ? (
              <>
                {canPublish && (
                  <button
                    type="button"
                    className="publish-toggle-btn"
                    onClick={() => {
                      if (activeTab === 'admin' || activeTab === 'messages') {
                        setActiveTab('announcements');
                      }
                      setShowForm((v) => !v);
                    }}
                  >
                    {showForm ? 'Fermer le formulaire' : '+ Déposer une annonce'}
                  </button>
                )}
                <a
                  href="/profil"
                  className="profile-header-link"
                  onClick={(e) => handleNavClick(e, 'profile')}
                  title="Modifier mes informations personnelles"
                >
                  👤 {session.displayName} · Mon profil
                </a>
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

        {showForm && canPublish && (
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
                  disabled={submitting || categories.length === 0}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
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

            <div className="field">
              <span>
                Photos de l&apos;annonce ({selectedPhotos.length}/{MAX_PHOTOS} max — 5 Mo/photo)
              </span>
              <div className="photo-upload-row">
                <label className={`photo-picker-btn ${selectedPhotos.length >= MAX_PHOTOS ? 'disabled' : ''}`}>
                  📷 Choisir des photos
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    multiple
                    disabled={submitting || selectedPhotos.length >= MAX_PHOTOS}
                    onChange={handleSelectPhotos}
                  />
                </label>
                {selectedPhotos.length > 0 && (
                  <button
                    type="button"
                    className="logout-btn"
                    onClick={clearSelectedPhotos}
                    disabled={submitting}
                  >
                    Tout retirer
                  </button>
                )}
              </div>
              {photoError && <p className="photo-error">{photoError}</p>}
              {selectedPhotos.length > 0 && (
                <div className="photo-preview-grid">
                  {selectedPhotos.map((p, idx) => (
                    <div key={p.previewUrl} className="photo-thumb">
                      <img src={p.previewUrl} alt={`Aperçu ${idx + 1}`} />
                      <button
                        type="button"
                        className="photo-remove-btn"
                        title="Retirer cette photo"
                        onClick={() => handleRemoveSelectedPhoto(idx)}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="publish-actions">
              <button
                type="button"
                className="logout-btn"
                onClick={() => {
                  clearSelectedPhotos();
                  setShowForm(false);
                }}
                disabled={submitting}
              >
                Annuler
              </button>
              <button
                type="submit"
                className="primary-btn"
                disabled={submitting || title.trim().length < 3}
              >
                {submitting ? 'Publication...' : "Publier l'annonce"}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div className="alert">
            <span>{error}</span>
            <button
              type="button"
              className="retry-btn"
              onClick={activeTab === 'admin' ? loadAdminUsers : loadServices}
            >
              Actualiser
            </button>
          </div>
        )}

        <div className="view-tabs">
          {canPublish && (
            <button
              type="button"
              className={activeTab === 'announcements' ? 'active' : ''}
              onClick={() => setActiveTab('announcements')}
            >
              Mes annonces déposées ({myAnnouncements.length})
            </button>
          )}
          {canBook && (
            <button
              type="button"
              className={activeTab === 'bookings' ? 'active' : ''}
              onClick={() => setActiveTab('bookings')}
            >
              Mes réservations client ({myBookings.length})
            </button>
          )}
          {session?.token && (
            <button
              type="button"
              className={activeTab === 'messages' ? 'active' : ''}
              onClick={() => setActiveTab('messages')}
            >
              💬 Messagerie
              {unreadCount > 0 && <span className="unread-pill">{unreadCount}</span>}
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              className={activeTab === 'admin' ? 'active admin-tab' : 'admin-tab'}
              onClick={() => setActiveTab('admin')}
            >
              🛡️ Administration ({adminUsers.length || 'Utilisateurs'})
            </button>
          )}
        </div>

        {activeTab === 'messages' && session?.token ? (
          <section className="messages-layout">
            <aside className="conversations-col">
              <div className="conv-col-head">
                <h2>Conversations ({conversations.length})</h2>
                <button
                  type="button"
                  className="conv-refresh-btn"
                  onClick={() => {
                    loadConversations();
                    if (activeConv) loadThread(activeConv);
                  }}
                >
                  ↻
                </button>
              </div>
              {conversations.length === 0 ? (
                <p className="conv-empty">
                  Aucune conversation pour le moment. Ouvrez une annonce et cliquez sur « 💬 Contacter le producteur ».
                </p>
              ) : (
                <div className="conv-list">
                  {conversations.map((c) => {
                    const selected =
                      activeConv &&
                      activeConv.serviceId === c.serviceId &&
                      activeConv.clientUsername === c.clientUsername;
                    const iAmPublisher = c.publisherUsername === session.username;
                    return (
                      <button
                        type="button"
                        key={`${c.serviceId}:${c.clientUsername}`}
                        className={`conv-item ${selected ? 'selected' : ''}`}
                        onClick={() => {
                          setActiveConv(c);
                          loadThread(c);
                        }}
                      >
                        <div className="conv-item-top">
                          <strong>{c.serviceTitle}</strong>
                          {c.unreadCount > 0 && (
                            <span className="unread-pill">{c.unreadCount}</span>
                          )}
                        </div>
                        <div className="conv-item-party">
                          {iAmPublisher
                            ? `Client : ${c.clientDisplayName} (@${c.clientUsername})`
                            : `Producteur : ${c.publisherDisplayName} (@${c.publisherUsername})`}
                        </div>
                        <div className="conv-item-preview">{c.lastMessage}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </aside>

            <div className="thread-col">
              {!activeConv ? (
                <div className="thread-empty">
                  Sélectionnez une conversation à gauche ou cliquez sur « 💬 Contacter le producteur » sur une annonce.
                </div>
              ) : (
                <>
                  <div className="thread-head">
                    <div>
                      <h3>{activeConv.serviceTitle}</h3>
                      <p>
                        Producteur : <strong>{activeConv.publisherDisplayName}</strong> (@
                        {activeConv.publisherUsername}) · Client :{' '}
                        <strong>{activeConv.clientDisplayName}</strong> (@
                        {activeConv.clientUsername})
                      </p>
                    </div>
                    <span
                      className={`status-badge status-${(
                        activeConv.serviceStatus || 'OPEN'
                      ).toLowerCase()}`}
                    >
                      {STATUS_LABELS[activeConv.serviceStatus] || activeConv.serviceStatus}
                    </span>
                  </div>

                  <div className="thread-messages">
                    {threadLoading ? (
                      <p className="thread-empty">Chargement des messages...</p>
                    ) : threadMessages.length === 0 ? (
                      <p className="thread-empty">
                        Aucun message encore dans cette transaction. Écrivez votre premier message ci-dessous !
                      </p>
                    ) : (
                      threadMessages.map((msg) => {
                        const mine = msg.senderUsername === session.username;
                        const timeStr = new Date(msg.createdAt).toLocaleString('fr-FR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        });
                        return (
                          <div
                            key={msg.id}
                            className={`msg-bubble ${mine ? 'msg-mine' : 'msg-theirs'}`}
                          >
                            <div className="msg-meta">
                              <strong>{mine ? 'Vous' : msg.senderDisplayName}</strong>
                              <span>{timeStr}</span>
                            </div>
                            <div className="msg-body">{msg.content}</div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form className="thread-form" onSubmit={handleSendMessage}>
                    <input
                      type="text"
                      value={messageDraft}
                      onChange={(e) => setMessageDraft(e.target.value)}
                      placeholder={
                        activeConv.publisherUsername === session.username
                          ? `Répondre à ${activeConv.clientDisplayName}...`
                          : `Écrire au producteur ${activeConv.publisherDisplayName}...`
                      }
                      maxLength={2000}
                      disabled={sendingMessage}
                    />
                    <button
                      type="submit"
                      className="primary-btn"
                      disabled={sendingMessage || !messageDraft.trim()}
                    >
                      {sendingMessage ? 'Envoi...' : 'Envoyer'}
                    </button>
                  </form>
                </>
              )}
            </div>
          </section>
        ) : activeTab === 'admin' && isAdmin ? (
          <section className="admin-panel">
            <h2>Gestion des utilisateurs et des rôles</h2>
            {adminLoading ? (
              <p className="empty">Chargement des comptes utilisateurs...</p>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Utilisateur</th>
                      <th>Nom affiché</th>
                      <th>Email</th>
                      <th>Téléphone</th>
                      <th>Rôle</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminUsers.map((u) => {
                      const isSelf = u.username === session.username;
                      const busy = adminBusyId === u.id;
                      return (
                        <tr key={u.id}>
                          <td>#{u.id}</td>
                          <td>
                            <strong>@{u.username}</strong>
                            {isSelf && <span className="me-pill">Vous</span>}
                          </td>
                          <td>{u.displayName}</td>
                          <td>{u.email || '—'}</td>
                          <td>{u.phone || '—'}</td>
                          <td>
                            <select
                              value={u.role}
                              disabled={busy || isSelf}
                              onChange={(e) => handleAdminChangeRole(u.id, e.target.value)}
                            >
                              <option value="CLIENT">Client</option>
                              <option value="PUBLISHER">Déposeur d&apos;annonce</option>
                              <option value="ADMIN">Administrateur</option>
                            </select>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="delete-btn"
                              disabled={busy || isSelf}
                              onClick={() => handleAdminDeleteUser(u.id)}
                            >
                              Supprimer
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="admin-section">
              <h2>Paramétrage des catégories (Base de données)</h2>
              <form className="category-form" onSubmit={handleAddCategory}>
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Nouvelle catégorie (ex. Photographie, Coaching...)"
                  minLength={2}
                  maxLength={60}
                  disabled={categoryBusy}
                />
                <button
                  type="submit"
                  className="primary-btn"
                  disabled={categoryBusy || newCategoryName.trim().length < 2}
                >
                  + Ajouter
                </button>
              </form>
              <div className="category-chips">
                {categories.map((cat) => (
                  <span key={cat.id} className="category-chip">
                    {cat.name}
                    <button
                      type="button"
                      title="Supprimer cette catégorie"
                      disabled={categoryBusy || categories.length <= 1}
                      onClick={() => handleDeleteCategory(cat.id)}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </section>
        ) : (
          <>
            <div className="filter-bar">
              <input
                type="text"
                className="search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un service, une ville, un déposeur..."
              />
              <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="ALL">Toutes catégories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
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
              <>
                <div className="service-list">
                  {paginatedVisibleServices.map((service) => {
                  const isPublisher = myUsername && service.publisherUsername === myUsername;
                  const isClient = myUsername && service.clientUsername === myUsername;
                  const busy = actionId === service.id;

                  return (
                    <article
                      key={service.id}
                      className={`service-card status-${service.status.toLowerCase()}`}
                    >
                      <div className="service-top">
                        <div className="service-meta">
                          <span className={`status-badge status-${service.status.toLowerCase()}`}>
                            {STATUS_LABELS[service.status] || service.status}
                          </span>
                          <span className="category-badge">{service.category}</span>
                          {service.location && (
                            <span className="location-badge">📍 {service.location}</span>
                          )}
                        </div>
                        <div className="service-price">
                          {service.price !== null && service.price !== undefined
                            ? `${Number(service.price).toFixed(2).replace(/\.00$/, '')} €`
                            : 'Prix à convenir'}
                        </div>
                      </div>

                      <h3 className="service-title">{service.title}</h3>
                      {service.description && <p className="service-desc">{service.description}</p>}

                      {service.photoUrls && service.photoUrls.length > 0 && (
                        <div className="service-gallery">
                          {service.photoUrls.map((url, idx) => (
                            <div key={url} className="gallery-item">
                              <img
                                src={url}
                                alt={`${service.title} - photo ${idx + 1}`}
                                onClick={() =>
                                  setLightbox({
                                    urls: service.photoUrls,
                                    index: idx,
                                    title: service.title,
                                  })
                                }
                              />
                              {(isPublisher || isAdmin) && (
                                <button
                                  type="button"
                                  className="photo-remove-btn"
                                  title="Supprimer cette photo"
                                  disabled={busy}
                                  onClick={() => handleDeletePhoto(service.id, url)}
                                >
                                  ×
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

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
                        <a
                          href={`/services/${service.id}`}
                          className="view-service-link"
                          onClick={(e) => {
                            e.preventDefault();
                            navigate('detail', service.id);
                          }}
                        >
                          👁️ Voir l&apos;annonce
                        </a>
                        {!isPublisher && (!session?.token || canBook) && (
                          <button
                            type="button"
                            className="contact-btn"
                            disabled={busy}
                            onClick={() => openMessagingForService(service)}
                          >
                            💬 Contacter le producteur
                          </button>
                        )}

                        {isPublisher && (
                          <button
                            type="button"
                            className="contact-btn"
                            disabled={busy}
                            onClick={() => openMessagingForService(service)}
                          >
                            💬 Messages
                          </button>
                        )}

                        {service.status === 'OPEN' && !isPublisher && session?.token && canBook && (
                          <button
                            type="button"
                            className="book-btn"
                            disabled={busy}
                            onClick={() => handleServiceAction(service.id, 'book')}
                          >
                            {busy ? 'Réservation...' : 'Réserver ce service'}
                          </button>
                        )}

                        {service.status === 'RESERVED' && (isPublisher || isClient || isAdmin) && (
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

                        {(isPublisher || isAdmin) && (service.photoUrls?.length || 0) < MAX_PHOTOS && (
                          <label className="add-photo-inline-btn">
                            📷 + Photos ({service.photoUrls?.length || 0}/{MAX_PHOTOS})
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/gif"
                              multiple
                              disabled={busy}
                              onChange={(e) => handleUploadMorePhotos(service.id, e)}
                            />
                          </label>
                        )}

                        {isAdmin && (
                          <button
                            type="button"
                            className="delete-btn"
                            disabled={busy}
                            onClick={() => handleServiceAction(service.id, '', 'DELETE')}
                          >
                            Supprimer l&apos;annonce (Admin)
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
                </div>
                {renderPagination(visibleServices.length, spaceSafePage, spaceTotalPages)}
              </>
            )}
          </>
        )}
      </main>

      {renderMessageNotificationToast()}

      {lightbox && (
        <div className="lightbox-backdrop" onClick={() => setLightbox(null)}>
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="lightbox-close"
              onClick={() => setLightbox(null)}
              aria-label="Fermer"
            >
              ×
            </button>
            <img
              src={lightbox.urls[lightbox.index]}
              alt={`${lightbox.title} - photo ${lightbox.index + 1}`}
            />
            <div className="lightbox-footer">
              <span>
                {lightbox.title} ({lightbox.index + 1}/{lightbox.urls.length})
              </span>
              {lightbox.urls.length > 1 && (
                <div className="lightbox-nav">
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox((prev) => ({
                        ...prev,
                        index: (prev.index - 1 + prev.urls.length) % prev.urls.length,
                      }))
                    }
                  >
                    ‹ Précédente
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox((prev) => ({
                        ...prev,
                        index: (prev.index + 1) % prev.urls.length,
                      }))
                    }
                  >
                    Suivante ›
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
