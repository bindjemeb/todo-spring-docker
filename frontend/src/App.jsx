import { useEffect, useState } from 'react';

const SERVICES_API = '/api/services';
const CATEGORIES_API = '/api/categories';
const MESSAGES_API = '/api/messages';
const PAYMENTS_API = '/api/payments';
const REVIEWS_API = '/api/reviews';
const AUTH_API = '/api/auth';
const ADMIN_API = '/api/admin';
const STORAGE_KEY = 'todo_auth_session';
const ADMIN_RETURN_KEY = 'todo_admin_return_session';
const IS_LOCAL_HOST =
  window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
const GRAFANA_BASE_URL = IS_LOCAL_HOST
  ? 'http://localhost:3001'
  : `${window.location.protocol}//grafana.${window.location.hostname.replace(/^www\./, '')}`;
const PROMETHEUS_BASE_URL = IS_LOCAL_HOST ? 'http://localhost:9090' : null;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PAGE_SIZE = 15;
const ADMIN_PAYMENTS_PAGE_SIZE = 20;

const STATUS_LABELS = {
  OPEN: 'Disponible',
  RESERVED: 'Réservé',
  COMPLETED: 'Terminé',
};

const ARTICLE_STATUS_LABELS = {
  OPEN: 'En stock',
  RESERVED: 'Réservé',
  COMPLETED: 'Vendu / Épuisé',
};

const ITEM_CONDITION_LABELS = {
  NEW: 'Neuf',
  LIKE_NEW: 'Comme neuf',
  GOOD: 'Bon état',
  USED: 'Occasion',
};

const DELIVERY_MODE_LABELS = {
  PICKUP: '🤝 Main propre',
  DELIVERY: '🚚 Livraison',
  BOTH: '🤝 Main propre & 🚚 Livraison',
};

function isArticleListing(service) {
  return service?.listingType === 'ARTICLE';
}

function getListingStatusLabel(service) {
  if (isArticleListing(service)) {
    return ARTICLE_STATUS_LABELS[service.status] || service.status;
  }
  return STATUS_LABELS[service.status] || service.status;
}

const MODERATION_LABELS = {
  PENDING_APPROVAL: '⏳ En attente de validation (24 h)',
  APPROVED: 'Validée',
  REJECTED: '❌ Refusée',
};

function isApprovedListing(service) {
  return !service?.moderationStatus || service.moderationStatus === 'APPROVED';
}

function getModerationCountdown(deadlineIso) {
  if (!deadlineIso) return { text: 'Sous 24 h', overdue: false };
  const diffMs = new Date(deadlineIso).getTime() - Date.now();
  if (diffMs <= 0) {
    return { text: '⚠️ Délai 24 h dépassé', overdue: true };
  }
  const totalMinutes = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return {
    text: `⏱️ ${hours}h ${String(minutes).padStart(2, '0')}m restantes`,
    overdue: hours < 3,
  };
}

const ROLE_LABELS = {
  ADMIN: 'Administrateur',
  PUBLISHER: "Déposeur d'annonce",
  CLIENT: 'Client',
};

const PAYMENT_TYPE_LABELS = {
  PRO_SUBSCRIPTION: 'Compte Pro (30j)',
  BOOST_LISTING: 'Boost À la une (7j)',
  SERVICE_BOOKING: 'Réservation service',
  ARTICLE_PURCHASE: 'Achat article',
};

const PAYMENT_STATUS_LABELS = {
  PAID: 'Payé',
  PENDING: 'En attente',
  FAILED: 'Échoué',
  CANCELED: 'Annulé',
  REFUNDED: 'Remboursé',
};

const PAYMENT_PROVIDER_LABELS = {
  STRIPE: '💳 Stripe',
  FLUTTERWAVE: '🦋 Flutterwave',
};

const COUNTRIES = [
  { code: 'FR', name: 'France', dial: '+33', africa: false },
  { code: 'CM', name: 'Cameroun', dial: '+237', africa: true },
  { code: 'CI', name: "Côte d'Ivoire", dial: '+225', africa: true },
  { code: 'SN', name: 'Sénégal', dial: '+221', africa: true },
  { code: 'BJ', name: 'Bénin', dial: '+229', africa: true },
  { code: 'TG', name: 'Togo', dial: '+228', africa: true },
  { code: 'GA', name: 'Gabon', dial: '+241', africa: true },
  { code: 'CG', name: 'Congo', dial: '+242', africa: true },
  { code: 'CD', name: 'RD Congo', dial: '+243', africa: true },
  { code: 'ML', name: 'Mali', dial: '+223', africa: true },
  { code: 'BF', name: 'Burkina Faso', dial: '+226', africa: true },
  { code: 'NE', name: 'Niger', dial: '+227', africa: true },
  { code: 'GN', name: 'Guinée', dial: '+224', africa: true },
  { code: 'TD', name: 'Tchad', dial: '+235', africa: true },
  { code: 'MA', name: 'Maroc', dial: '+212', africa: true },
  { code: 'TN', name: 'Tunisie', dial: '+216', africa: true },
  { code: 'DZ', name: 'Algérie', dial: '+213', africa: true },
  { code: 'NG', name: 'Nigeria', dial: '+234', africa: true },
  { code: 'GH', name: 'Ghana', dial: '+233', africa: true },
  { code: 'KE', name: 'Kenya', dial: '+254', africa: true },
  { code: 'ZA', name: 'Afrique du Sud', dial: '+27', africa: true },
  { code: 'BE', name: 'Belgique', dial: '+32', africa: false },
  { code: 'CH', name: 'Suisse', dial: '+41', africa: false },
  { code: 'CA', name: 'Canada', dial: '+1', africa: false },
  { code: 'GB', name: 'Royaume-Uni', dial: '+44', africa: false },
  { code: 'US', name: 'États-Unis', dial: '+1', africa: false },
  { code: 'XX', name: 'Autre', dial: '+', africa: false },
];

function findCountry(countryCode, countryName) {
  if (countryCode) {
    const byCode = COUNTRIES.find((c) => c.code === countryCode.toUpperCase());
    if (byCode) return byCode;
  }
  if (countryName) {
    const lower = countryName.trim().toLowerCase();
    const byName = COUNTRIES.find((c) => c.name.toLowerCase() === lower);
    if (byName) return byName;
  }
  return COUNTRIES[0];
}

function isAfricanCountry(countryName, countryCode) {
  return findCountry(countryCode, countryName).africa;
}

function formatCountryLabel(countryName, countryCode) {
  if (!countryName && !countryCode) return '—';
  const entry = findCountry(countryCode, countryName);
  const label = countryName || entry.name;
  const code = countryCode || entry.code;
  return code ? `${label} (${code})` : label;
}

function formatFcfaFromCents(cents) {
  const fcfa = Math.round((Number(cents || 0) / 100) * 655.96);
  return `${fcfa.toLocaleString('fr-FR')} FCFA`;
}

function formatCents(cents) {
  const num = Number(cents || 0) / 100;
  return `${num.toFixed(2).replace('.', ',')} €`;
}

function formatShortDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function renderStarIcons(rating) {
  const full = Math.round(Number(rating) || 0);
  return '★'.repeat(Math.max(0, Math.min(5, full))) + '☆'.repeat(Math.max(0, 5 - Math.min(5, full)));
}

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function loadAdminReturnSession() {
  try {
    const raw = sessionStorage.getItem(ADMIN_RETURN_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function parseRoute(pathname) {
  if (pathname === '/connexion') return { name: 'login', serviceId: null };
  if (pathname === '/inscription') return { name: 'register', serviceId: null };
  if (pathname === '/verifier-email') return { name: 'verify-email', serviceId: null };
  if (pathname === '/profil') return { name: 'profile', serviceId: null };
  const detailMatch = pathname.match(/^\/services\/(\d+)$/);
  if (detailMatch) return { name: 'detail', serviceId: Number(detailMatch[1]) };
  if (pathname === '/services' || pathname === '/taches') return { name: 'services', serviceId: null };
  return { name: 'home', serviceId: null };
}

export default function App() {
  const [session, setSession] = useState(loadStoredSession);
  const [adminReturnSession, setAdminReturnSession] = useState(loadAdminReturnSession);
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
  const [country, setCountry] = useState('France');
  const [countryCode, setCountryCode] = useState('FR');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [registerRole, setRegisterRole] = useState('CLIENT');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Services state
  const [services, setServices] = useState([]);
  const [activeTab, setActiveTab] = useState('announcements'); // 'announcements' | 'bookings' | 'messages' | 'admin'
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL'); // 'ALL' | 'SERVICE' | 'ARTICLE'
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
  const [adminSubTab, setAdminSubTab] = useState('moderation'); // 'moderation' | 'payments' | 'users' | 'categories'
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminBusyId, setAdminBusyId] = useState(null);

  // Publish form state
  const [showForm, setShowForm] = useState(false);
  const [listingType, setListingType] = useState('SERVICE'); // 'SERVICE' | 'ARTICLE'
  const [itemCondition, setItemCondition] = useState('NEW');
  const [deliveryMode, setDeliveryMode] = useState('BOTH');
  const [stockQuantity, setStockQuantity] = useState('1');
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
  const [profileCountry, setProfileCountry] = useState('France');
  const [profileCountryCode, setProfileCountryCode] = useState('FR');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  // Lightbox state: { urls: string[], index: number, title: string } | null
  const [lightbox, setLightbox] = useState(null);

  // Monetization & Stripe / Flutterwave state
  const [paymentConfig, setPaymentConfig] = useState({
    stripeConfigured: false,
    flutterwaveConfigured: false,
    providers: ['STRIPE', 'FLUTTERWAVE'],
    proPriceCents: 1490,
    boostPriceCents: 390,
    commissionPercent: 10,
    freeMaxActiveAds: 2,
    freeMaxPhotos: 1,
    proMaxPhotos: 4,
  });
  const [paymentBanner, setPaymentBanner] = useState('');
  const [pendingCheckout, setPendingCheckout] = useState(null);
  const [checkoutQuantity, setCheckoutQuantity] = useState(1);
  const [selectedProvider, setSelectedProvider] = useState('STRIPE');
  const [demoFlwMethod, setDemoFlwMethod] = useState('Orange Money');
  const [demoCheckout, setDemoCheckout] = useState(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentActionId, setPaymentActionId] = useState(null);
  const [myPayments, setMyPayments] = useState([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [adminRevenue, setAdminRevenue] = useState(null);
  const [adminRevenueLoading, setAdminRevenueLoading] = useState(false);
  const [adminPayments, setAdminPayments] = useState({
    content: [],
    page: 0,
    size: ADMIN_PAYMENTS_PAGE_SIZE,
    totalElements: 0,
    totalPages: 1,
  });
  const [adminPaymentsPage, setAdminPaymentsPage] = useState(1);
  const [adminPaymentsLoading, setAdminPaymentsLoading] = useState(false);
  const [adminPaySearch, setAdminPaySearch] = useState('');
  const [adminPayProviderFilter, setAdminPayProviderFilter] = useState('ALL');
  const [adminPayStatusFilter, setAdminPayStatusFilter] = useState('ALL');

  // Reviews state (/services/:id)
  const [providerReviews, setProviderReviews] = useState(null);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState('');

  // Email verification state
  const [verifyState, setVerifyState] = useState({ status: 'idle', message: '', email: '' });
  const [resendBusy, setResendBusy] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [demoVerifyUrl, setDemoVerifyUrl] = useState('');

  const userRole = session?.role || null;
  const isAdmin = userRole === 'ADMIN';
  const isPro = Boolean(session?.pro || isAdmin);
  const isEmailVerified = Boolean(isAdmin || session?.emailVerified !== false);
  const userMaxPhotos = isPro ? paymentConfig.proMaxPhotos || 4 : paymentConfig.freeMaxPhotos || 1;
  const canPublish = userRole === 'PUBLISHER' || isAdmin;
  const canBook = Boolean(session?.token);

  function navigate(nextRoute, serviceId = null) {
    const pathMap = {
      home: '/',
      login: '/connexion',
      register: '/inscription',
      'verify-email': '/verifier-email',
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

  function saveAdminReturnSession(nextAdminSession) {
    setAdminReturnSession(nextAdminSession);
    if (nextAdminSession) {
      sessionStorage.setItem(ADMIN_RETURN_KEY, JSON.stringify(nextAdminSession));
    } else {
      sessionStorage.removeItem(ADMIN_RETURN_KEY);
    }
  }

  function handleLogout() {
    fetch(`${AUTH_API}/logout`, { method: 'POST' }).catch(() => {});
    saveSession(null);
    saveAdminReturnSession(null);
    setActiveTab('announcements');
    setShowForm(false);
    setAdminUsers([]);
    setAdminRevenue(null);
    setAdminPayments({
      content: [],
      page: 0,
      size: ADMIN_PAYMENTS_PAGE_SIZE,
      totalElements: 0,
      totalPages: 1,
    });
    setAdminPaymentsPage(1);
    setMyPayments([]);
    setPendingCheckout(null);
    setDemoCheckout(null);
    setDemoVerifyUrl('');
    setResendMessage('');
    setPaymentBanner('');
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

  async function refreshMe(tokenOverride = null) {
    const token = tokenOverride || session?.token;
    if (!token) return;
    try {
      const res = await fetch(`${AUTH_API}/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        saveSession(null);
        return;
      }
      if (!res.ok) return;
      const profile = await res.json();
      saveSession({
        token,
        username: profile.username,
        displayName: profile.displayName || profile.username,
        email: profile.email || '',
        phone: profile.phone || '',
        country: profile.country || 'France',
        countryCode: profile.countryCode || findCountry(null, profile.country).code,
        role: profile.role,
        pro: Boolean(profile.pro),
        proUntil: profile.proUntil || null,
        emailVerified: Boolean(profile.emailVerified),
      });
    } catch {
      // ignore
    }
  }

  // Validation automatique lorsque l'utilisateur ouvre /verifier-email?token=...
  useEffect(() => {
    if (route !== 'verify-email') return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    if (!token) {
      setVerifyState({
        status: 'error',
        message: 'Lien de validation incomplet (jeton manquant).',
        email: '',
      });
      return;
    }

    let cancelled = false;
    setVerifyState({ status: 'loading', message: 'Validation de votre adresse email...', email: '' });
    fetch(`${AUTH_API}/verify-email?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          const msg = await extractErrorMessage(
            res,
            'Lien de validation invalide ou expiré (valable 24 h).'
          );
          setVerifyState({ status: 'error', message: msg, email: '' });
          return;
        }
        const data = await res.json();
        setVerifyState({
          status: 'success',
          message: data.message || 'Votre adresse email a bien été validée !',
          email: data.email || '',
        });
        setDemoVerifyUrl('');
        setResendMessage('');
        if (session?.token) {
          refreshMe();
        }
      })
      .catch(() => {
        if (!cancelled) {
          setVerifyState({
            status: 'error',
            message: "Impossible de contacter le serveur pour valider l'email.",
            email: '',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [route]);

  async function handleResendVerification() {
    if (!session?.token) return;
    try {
      setResendBusy(true);
      setResendMessage('');
      setError('');
      const res = await fetch(`${AUTH_API}/resend-verification`, {
        method: 'POST',
        headers: authHeaders(),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, "Impossible de renvoyer l'email de validation."));
        return;
      }
      const data = await res.json();
      if (data.alreadyVerified) {
        await refreshMe();
        setDemoVerifyUrl('');
        setPaymentBanner('Votre adresse email est déjà validée !');
        return;
      }
      setResendMessage(
        data.message || `Email de validation renvoyé à ${session.email}.`
      );
      if (data.demoVerificationUrl) {
        setDemoVerifyUrl(data.demoVerificationUrl);
      }
    } catch {
      setError("Erreur réseau lors de l'envoi de l'email de validation.");
    } finally {
      setResendBusy(false);
    }
  }

  function openDemoVerificationUrl(url) {
    try {
      const parsed = new URL(url, window.location.origin);
      window.history.pushState({}, '', `${parsed.pathname}${parsed.search}`);
      setRoute('verify-email');
    } catch {
      window.location.href = url;
    }
  }

  function renderEmailVerificationBanner() {
    if (!session?.token || isEmailVerified) return null;
    return (
      <div className="email-verify-banner" role="alert">
        <div className="email-verify-text">
          <strong>⚠️ Validez votre adresse email ({session.email || 'non renseignée'})</strong>
          <span>
            Politique de sécurité : confirmez votre email (lien valable 24 h) pour publier des
            annonces, réserver/acheter, payer en ligne ou envoyer des messages.
          </span>
          {resendMessage && <small className="email-verify-note">{resendMessage}</small>}
        </div>
        <div className="email-verify-actions">
          <button
            type="button"
            className="verify-resend-btn"
            disabled={resendBusy}
            onClick={handleResendVerification}
          >
            {resendBusy ? 'Envoi...' : "📧 Renvoyer l'email"}
          </button>
          {demoVerifyUrl && (
            <button
              type="button"
              className="verify-demo-btn"
              onClick={() => openDemoVerificationUrl(demoVerifyUrl)}
            >
              ✅ Valider mon email (Mode Démo)
            </button>
          )}
        </div>
      </div>
    );
  }

  // Charge les tarifs & limites de monétisation
  useEffect(() => {
    fetch(`${PAYMENTS_API}/config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((cfg) => {
        if (cfg) setPaymentConfig(cfg);
      })
      .catch(() => {});
  }, []);

  // Synchronise le rôle, le pays, le statut Pro et le profil courant au chargement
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
            (profile.phone || '') !== (session.phone || '') ||
            (profile.country || '') !== (session.country || '') ||
            (profile.countryCode || '') !== (session.countryCode || '') ||
            Boolean(profile.pro) !== Boolean(session.pro) ||
            (profile.proUntil || null) !== (session.proUntil || null) ||
            Boolean(profile.emailVerified) !== Boolean(session.emailVerified)
          ) {
            saveSession({
              token: session.token,
              username: profile.username,
              displayName: profile.displayName || profile.username,
              email: profile.email || '',
              phone: profile.phone || '',
              country: profile.country || 'France',
              countryCode: profile.countryCode || findCountry(null, profile.country).code,
              role: profile.role,
              pro: Boolean(profile.pro),
              proUntil: profile.proUntil || null,
              emailVerified: Boolean(profile.emailVerified),
            });
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [session?.token]);

  // Traitement du retour Stripe ou Flutterwave (?payment=success&...)
  useEffect(() => {
    if (!session?.token) return;
    const params = new URLSearchParams(window.location.search);
    const paymentState = params.get('payment');
    const providerParam = (params.get('provider') || 'STRIPE').toUpperCase();
    const stripeSessionId = params.get('session_id');
    const flwTransactionId = params.get('transaction_id');
    const flwTxRef = params.get('tx_ref');
    const flwStatus = params.get('status');
    if (!paymentState) return;

    window.history.replaceState({}, '', window.location.pathname);

    if (paymentState === 'canceled' || flwStatus === 'cancelled') {
      setError('Paiement annulé. Aucun débit n’a été effectué.');
      return;
    }

    if (paymentState === 'success' && providerParam === 'FLUTTERWAVE' && flwTransactionId && flwTxRef) {
      setPaymentBusy(true);
      fetch(
        `${PAYMENTS_API}/confirm/flutterwave?transactionId=${encodeURIComponent(
          flwTransactionId
        )}&txRef=${encodeURIComponent(flwTxRef)}`,
        {
          method: 'POST',
          headers: authHeaders(),
        }
      )
        .then(async (res) => {
          if (!res.ok) {
            setError(
              await extractErrorMessage(res, 'Impossible de confirmer le paiement Flutterwave.')
            );
            return;
          }
          const tx = await res.json();
          setPaymentBanner(
            `Paiement Flutterwave confirmé (${formatCents(tx.amountCents)}) : ${tx.description}`
          );
          refreshMe();
          loadServices();
          loadMyPayments();
        })
        .catch(() => setError('Erreur réseau lors de la confirmation du paiement Flutterwave.'))
        .finally(() => setPaymentBusy(false));
      return;
    }

    if (paymentState === 'success' && stripeSessionId) {
      setPaymentBusy(true);
      fetch(`${PAYMENTS_API}/confirm?sessionId=${encodeURIComponent(stripeSessionId)}`, {
        method: 'POST',
        headers: authHeaders(),
      })
        .then(async (res) => {
          if (!res.ok) {
            setError(await extractErrorMessage(res, 'Impossible de confirmer le paiement Stripe.'));
            return;
          }
          const tx = await res.json();
          setPaymentBanner(
            `Paiement Stripe confirmé (${formatCents(tx.amountCents)}) : ${tx.description}`
          );
          refreshMe();
          loadServices();
          loadMyPayments();
        })
        .catch(() => setError('Erreur réseau lors de la confirmation du paiement Stripe.'))
        .finally(() => setPaymentBusy(false));
    }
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
      if (data?.publisherUsername) {
        loadProviderReviews(data.publisherUsername);
      }
    } catch {
      setDetailError("Impossible de contacter l'API Spring Boot.");
    } finally {
      setDetailLoading(false);
    }
  }

  async function loadProviderReviews(providerUsername) {
    if (!providerUsername) return;
    try {
      setReviewsLoading(true);
      const res = await fetch(`${REVIEWS_API}/provider/${encodeURIComponent(providerUsername)}`);
      if (res.ok) {
        setProviderReviews(await res.json());
      }
    } catch {
      // ignore
    } finally {
      setReviewsLoading(false);
    }
  }

  async function handleSubmitReview(e) {
    e.preventDefault();
    if (!session?.token || !detailService) return;
    try {
      setReviewSubmitting(true);
      setReviewError('');
      const res = await fetch(`${REVIEWS_API}/service/${detailService.id}`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          rating: reviewRating,
          comment: reviewComment.trim(),
        }),
      });
      if (!res.ok) {
        setReviewError(await extractErrorMessage(res, "Impossible d'enregistrer votre avis."));
        return;
      }
      setReviewComment('');
      setReviewRating(5);
      setPaymentBanner('Merci ! Votre avis a bien été publié.');
      loadServiceDetail(detailService.id);
      loadServices();
    } catch {
      setReviewError("Erreur réseau lors de l'envoi de votre avis.");
    } finally {
      setReviewSubmitting(false);
    }
  }

  async function loadMyPayments() {
    if (!session?.token) return;
    try {
      setPaymentsLoading(true);
      const res = await fetch(`${PAYMENTS_API}/my-history`, { headers: authHeaders() });
      if (res.ok) {
        setMyPayments(await res.json());
      }
    } catch {
      // ignore
    } finally {
      setPaymentsLoading(false);
    }
  }

  async function loadAdminRevenue() {
    if (!session?.token || !isAdmin) return;
    try {
      setAdminRevenueLoading(true);
      const res = await fetch(`${PAYMENTS_API}/admin/revenue`, { headers: authHeaders() });
      if (res.ok) {
        setAdminRevenue(await res.json());
      }
    } catch {
      // ignore
    } finally {
      setAdminRevenueLoading(false);
    }
  }

  async function loadAdminPayments(
    pageNum = adminPaymentsPage,
    searchText = adminPaySearch,
    providerVal = adminPayProviderFilter,
    statusVal = adminPayStatusFilter
  ) {
    if (!session?.token || !isAdmin) return;
    try {
      setAdminPaymentsLoading(true);
      const params = new URLSearchParams();
      params.set('page', String(Math.max(0, pageNum - 1)));
      params.set('size', String(ADMIN_PAYMENTS_PAGE_SIZE));
      if (searchText && searchText.trim()) params.set('search', searchText.trim());
      if (providerVal && providerVal !== 'ALL') params.set('provider', providerVal);
      if (statusVal && statusVal !== 'ALL') params.set('status', statusVal);

      const res = await fetch(`${PAYMENTS_API}/admin/transactions?${params.toString()}`, {
        headers: authHeaders(),
      });
      if (res.ok) {
        setAdminPayments(await res.json());
      }
    } catch {
      // ignore
    } finally {
      setAdminPaymentsLoading(false);
    }
  }

  function openPaymentPicker(
    endpoint,
    title,
    amountCents,
    isBooking = false,
    maxQuantity = 1,
    isArticle = false
  ) {
    if (!session?.token) {
      navigate('login');
      return;
    }
    setSelectedProvider(
      isAfricanCountry(session?.country, session?.countryCode) ? 'FLUTTERWAVE' : 'STRIPE'
    );
    setCheckoutQuantity(1);
    setDemoCheckout(null);
    setPendingCheckout({
      endpoint,
      title,
      amountCents,
      isBooking,
      maxQuantity: Math.max(1, Number(maxQuantity) || 1),
      isArticle,
    });
  }

  async function startCheckout(endpoint, provider = 'STRIPE', quantity = 1) {
    if (!session?.token) {
      navigate('login');
      return;
    }
    try {
      setPaymentBusy(true);
      setError('');
      const sep = endpoint.includes('?') ? '&' : '?';
      const qtyParam = quantity > 1 ? `&quantity=${encodeURIComponent(quantity)}` : '';
      const res = await fetch(
        `${PAYMENTS_API}/${endpoint}${sep}provider=${encodeURIComponent(provider)}${qtyParam}`,
        {
          method: 'POST',
          headers: authHeaders(),
        }
      );
      if (res.status === 401) {
        saveSession(null);
        navigate('login');
        return;
      }
      if (!res.ok) {
        setPendingCheckout(null);
        setError(await extractErrorMessage(res, 'Impossible de démarrer le paiement.'));
        return;
      }
      const checkout = await res.json();
      setPendingCheckout(null);
      if (!checkout.demoMode && checkout.checkoutUrl) {
        window.location.href = checkout.checkoutUrl;
        return;
      }
      setDemoCheckout(checkout);
    } catch {
      setPendingCheckout(null);
      setError('Erreur réseau lors de la création de la session de paiement.');
    } finally {
      setPaymentBusy(false);
    }
  }

  async function handleConfirmDemoPayment() {
    if (!demoCheckout || !session?.token) return;
    try {
      setPaymentBusy(true);
      setError('');
      const res = await fetch(`${PAYMENTS_API}/demo-confirm/${demoCheckout.transactionId}`, {
        method: 'POST',
        headers: authHeaders(),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, 'Impossible de confirmer le paiement.'));
        return;
      }
      const tx = await res.json();
      setDemoCheckout(null);
      const provLabel = tx.provider === 'FLUTTERWAVE' ? 'Flutterwave' : 'Stripe';
      setPaymentBanner(
        `Paiement ${provLabel} validé (${formatCents(tx.amountCents)}) : ${tx.description}`
      );
      await refreshMe();
      loadServices();
      if (detailService?.id) {
        loadServiceDetail(detailService.id);
      }
      if (activeTab === 'payments') {
        loadMyPayments();
      }
      if (activeTab === 'admin' && isAdmin) {
        loadAdminUsers();
        loadAdminRevenue();
        loadAdminPayments();
      }
    } catch {
      setError('Erreur réseau lors de la confirmation du paiement.');
    } finally {
      setPaymentBusy(false);
    }
  }

  async function dismissDemoCheckout() {
    if (!demoCheckout) return;
    const txId = demoCheckout.transactionId;
    setDemoCheckout(null);
    if (session?.token && txId) {
      fetch(`${PAYMENTS_API}/${txId}/cancel`, {
        method: 'POST',
        headers: authHeaders(),
      })
        .then(() => {
          if (activeTab === 'payments') loadMyPayments();
          if (activeTab === 'admin' && isAdmin) loadAdminPayments();
        })
        .catch(() => {});
    }
  }

  async function handleCancelPayment(txId) {
    if (!session?.token) return;
    try {
      setPaymentActionId(txId);
      setError('');
      const res = await fetch(`${PAYMENTS_API}/${txId}/cancel`, {
        method: 'POST',
        headers: authHeaders(),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, "Impossible d'annuler ce paiement."));
        return;
      }
      setPaymentBanner(`Paiement #${txId} annulé.`);
      if (activeTab === 'payments') loadMyPayments();
      if (activeTab === 'admin' && isAdmin) {
        loadAdminPayments();
        loadAdminRevenue();
      }
    } catch {
      setError("Erreur réseau lors de l'annulation du paiement.");
    } finally {
      setPaymentActionId(null);
    }
  }

  async function handleRefundPayment(tx) {
    if (!session?.token || !isAdmin) return;
    const effectText =
      tx.type === 'SERVICE_BOOKING'
        ? "la réservation sera libérée si le service n'est pas encore terminé"
        : tx.type === 'ARTICLE_PURCHASE'
        ? `le stock de l'article sera restauré (+${tx.quantity || 1})`
        : tx.type === 'BOOST_LISTING'
        ? 'le boost « À la une » sera retiré de l’annonce'
        : 'le statut Compte Pro sera révoqué pour cet utilisateur';
    const confirmed = window.confirm(
      `Confirmer le remboursement du paiement #${tx.id} (${formatCents(tx.amountCents)}) ?\n\nConséquence : ${effectText}.`
    );
    if (!confirmed) return;

    try {
      setPaymentActionId(tx.id);
      setError('');
      const res = await fetch(`${PAYMENTS_API}/admin/${tx.id}/refund`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          reason: `Remboursé par l'administrateur (@${session.username})`,
        }),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, 'Impossible de rembourser ce paiement.'));
        return;
      }
      setPaymentBanner(
        `Paiement #${tx.id} (${formatCents(tx.amountCents)}) remboursé avec succès.`
      );
      await refreshMe();
      loadServices();
      loadAdminUsers();
      loadAdminRevenue();
      loadAdminPayments();
      if (activeTab === 'payments') loadMyPayments();
    } catch {
      setError('Erreur réseau lors du remboursement du paiement.');
    } finally {
      setPaymentActionId(null);
    }
  }

  function renderDemoCheckoutModal() {
    // Étape 1 : Choix du partenaire de paiement (Stripe ou Flutterwave)
    if (pendingCheckout && !demoCheckout) {
      const africaUser = isAfricanCountry(session?.country, session?.countryCode);
      const showFcfa = africaUser || selectedProvider === 'FLUTTERWAVE';
      const activeQty = pendingCheckout.isArticle
        ? Math.max(1, Math.min(checkoutQuantity, pendingCheckout.maxQuantity || 1))
        : 1;
      const totalCents = pendingCheckout.amountCents * activeQty;
      const estimatedFeeCents = pendingCheckout.isBooking
        ? Math.max(50, Math.round(totalCents * ((paymentConfig.commissionPercent || 10) / 100)))
        : null;

      return (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!paymentBusy) setPendingCheckout(null);
          }}
        >
          <div className="stripe-modal" onClick={(e) => e.stopPropagation()}>
            <div className="stripe-modal-head">
              <div>
                <span className="stripe-pill">Paiement sécurisé</span>
                <h3>
                  {pendingCheckout.isArticle
                    ? 'Finaliser votre achat'
                    : 'Choisir votre moyen de paiement'}
                </h3>
              </div>
              <button
                type="button"
                className="stripe-modal-close"
                disabled={paymentBusy}
                onClick={() => setPendingCheckout(null)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>

            <div className="stripe-summary">
              <p className="stripe-desc">{pendingCheckout.title}</p>
              {pendingCheckout.isArticle && pendingCheckout.maxQuantity > 1 && (
                <div className="qty-picker-row">
                  <span>Quantité (stock : {pendingCheckout.maxQuantity})</span>
                  <div className="qty-controls">
                    <button
                      type="button"
                      disabled={paymentBusy || activeQty <= 1}
                      onClick={() => setCheckoutQuantity((q) => Math.max(1, q - 1))}
                    >
                      −
                    </button>
                    <strong>{activeQty}</strong>
                    <button
                      type="button"
                      disabled={paymentBusy || activeQty >= pendingCheckout.maxQuantity}
                      onClick={() =>
                        setCheckoutQuantity((q) => Math.min(pendingCheckout.maxQuantity, q + 1))
                      }
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
              <div className="stripe-amount-row">
                <span>
                  Montant à régler
                  {activeQty > 1 ? ` (${activeQty} × ${formatCents(pendingCheckout.amountCents)})` : ''}
                </span>
                <div className="amount-stack">
                  <strong>{formatCents(totalCents)}</strong>
                  {showFcfa && (
                    <small className="fcfa-hint">≈ {formatFcfaFromCents(totalCents)}</small>
                  )}
                </div>
              </div>
              {pendingCheckout.isBooking && (
                <div className="stripe-fee-note">
                  Inclut {paymentConfig.commissionPercent}% de frais de plateforme (
                  {formatCents(estimatedFeeCents)}) — protection de la commande incluse.
                </div>
              )}
            </div>

            <div className="provider-picker">
              <button
                type="button"
                className={`provider-option ${selectedProvider === 'STRIPE' ? 'selected' : ''}`}
                disabled={paymentBusy}
                onClick={() => setSelectedProvider('STRIPE')}
              >
                <div className="provider-option-top">
                  <strong>💳 Stripe</strong>
                  <div className="provider-badges">
                    {!africaUser && <span className="recommended-pill">Recommandé</span>}
                    <span className="mode-pill">
                      {paymentConfig.stripeConfigured ? 'Live' : 'Démo'}
                    </span>
                  </div>
                </div>
                <small>Carte bancaire (Visa, Mastercard, Apple Pay) · Idéal Europe / EUR</small>
              </button>

              <button
                type="button"
                className={`provider-option flw ${
                  selectedProvider === 'FLUTTERWAVE' ? 'selected' : ''
                }`}
                disabled={paymentBusy}
                onClick={() => setSelectedProvider('FLUTTERWAVE')}
              >
                <div className="provider-option-top">
                  <strong>🦋 Flutterwave</strong>
                  <div className="provider-badges">
                    {africaUser && (
                      <span className="recommended-pill flw">
                        Recommandé ({formatCountryLabel(session?.country, session?.countryCode)})
                      </span>
                    )}
                    <span className="mode-pill">
                      {paymentConfig.flutterwaveConfigured ? 'Live' : 'Démo'}
                    </span>
                  </div>
                </div>
                <small>
                  Mobile Money (Orange Money, MTN MoMo, Wave, M-Pesa) &amp; Cartes Afrique / Int.
                </small>
              </button>
            </div>

            <div className="stripe-modal-actions">
              <button
                type="button"
                className="logout-btn"
                disabled={paymentBusy}
                onClick={() => setPendingCheckout(null)}
              >
                Annuler
              </button>
              <button
                type="button"
                className={selectedProvider === 'FLUTTERWAVE' ? 'flw-pay-btn' : 'stripe-pay-btn'}
                disabled={paymentBusy}
                onClick={() =>
                  startCheckout(
                    pendingCheckout.endpoint,
                    selectedProvider,
                    pendingCheckout.isArticle ? activeQty : 1
                  )
                }
              >
                {paymentBusy
                  ? 'Préparation...'
                  : selectedProvider === 'FLUTTERWAVE'
                  ? `🦋 Continuer avec Flutterwave`
                  : `💳 Continuer avec Stripe`}
              </button>
            </div>
          </div>
        </div>
      );
    }

    // Étape 2 : Confirmation en mode Démo local (Stripe ou Flutterwave)
    if (!demoCheckout) return null;
    const isBooking =
      demoCheckout.type === 'SERVICE_BOOKING' || demoCheckout.type === 'ARTICLE_PURCHASE';
    const isFlw = demoCheckout.provider === 'FLUTTERWAVE';

    return (
      <div
        className="modal-backdrop"
        onClick={() => {
          if (!paymentBusy) dismissDemoCheckout();
        }}
      >
        <div className="stripe-modal" onClick={(e) => e.stopPropagation()}>
          <div className="stripe-modal-head">
            <div>
              <span className={`stripe-pill ${isFlw ? 'flw-pill' : ''}`}>
                {isFlw ? '🦋 Flutterwave · Mode Démo local' : '💳 Stripe Checkout · Mode Démo local'}
              </span>
              <h3>Confirmer le paiement</h3>
            </div>
            <button
              type="button"
              className="stripe-modal-close"
              disabled={paymentBusy}
              onClick={dismissDemoCheckout}
              aria-label="Fermer"
            >
              ×
            </button>
          </div>

          <div className="stripe-summary">
            <p className="stripe-desc">{demoCheckout.description}</p>
            <div className="stripe-amount-row">
              <span>Montant total</span>
              <div className="amount-stack">
                <strong>{formatCents(demoCheckout.amountCents)}</strong>
                {isFlw && (
                  <small className="fcfa-hint">
                    ≈ {formatFcfaFromCents(demoCheckout.amountCents)}
                  </small>
                )}
              </div>
            </div>
            {isBooking && (
              <div className="stripe-fee-note">
                Inclut {paymentConfig.commissionPercent}% de frais de plateforme (
                {formatCents(demoCheckout.platformFeeCents)}) — protection de la réservation incluse.
              </div>
            )}
          </div>

          {isFlw ? (
            <div className="stripe-demo-card flw-demo-box">
              <div className="stripe-demo-card-row">
                <span>Canal Flutterwave ({session?.country || 'Afrique'})</span>
                <select
                  className="flw-method-select"
                  value={demoFlwMethod}
                  onChange={(e) => setDemoFlwMethod(e.target.value)}
                  disabled={paymentBusy}
                >
                  <option value="Orange Money">Orange Money</option>
                  <option value="MTN Mobile Money">MTN Mobile Money</option>
                  <option value="Wave">Wave</option>
                  <option value="M-Pesa">M-Pesa</option>
                  <option value="Carte Visa / Mastercard">Carte Visa / Mastercard</option>
                </select>
              </div>
              <div className="stripe-demo-card-row">
                <span>Numéro / Compte</span>
                <code>{session?.phone || '+237 6XX XX XX XX'}</code>
              </div>
              <small>
                Mode démo actif car <code>FLUTTERWAVE_SECRET_KEY</code> n&apos;est pas configurée.
                Ajoutez votre clé Flutterwave dans <code>docker-compose.yml</code> pour activer le
                vrai paiement Flutterwave.
              </small>
            </div>
          ) : (
            <div className="stripe-demo-card">
              <div className="stripe-demo-card-row">
                <span>Carte de test Stripe</span>
                <code>4242 •••• •••• 4242</code>
              </div>
              <small>
                Mode démo actif car <code>STRIPE_SECRET_KEY</code> n&apos;est pas configurée.
                Ajoutez votre clé Stripe dans <code>docker-compose.yml</code> pour basculer sur le
                vrai Stripe Checkout.
              </small>
            </div>
          )}

          <div className="stripe-modal-actions">
            <button
              type="button"
              className="logout-btn"
              disabled={paymentBusy}
              onClick={dismissDemoCheckout}
            >
              Annuler
            </button>
            <button
              type="button"
              className={isFlw ? 'flw-pay-btn' : 'stripe-pay-btn'}
              disabled={paymentBusy}
              onClick={handleConfirmDemoPayment}
            >
              {paymentBusy
                ? 'Validation en cours...'
                : isFlw
                ? `🦋 Payer via ${demoFlwMethod} (${formatCents(demoCheckout.amountCents)})`
                : `💳 Payer ${formatCents(demoCheckout.amountCents)}`}
            </button>
          </div>
        </div>
      </div>
    );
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
        ? `(${unreadCount}) MonServingHub — Annonces & Réservations`
        : 'MonServingHub — Annonces & Réservations';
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
    if (route === 'services' && activeTab === 'payments' && session?.token) {
      loadMyPayments();
    }
  }, [route, activeTab, session?.token]);

  useEffect(() => {
    if (route === 'services' && activeTab === 'admin' && isAdmin) {
      loadAdminUsers();
      loadAdminRevenue();
    }
  }, [route, activeTab, isAdmin]);

  useEffect(() => {
    if (route === 'services' && activeTab === 'admin' && isAdmin) {
      loadAdminPayments(
        adminPaymentsPage,
        adminPaySearch,
        adminPayProviderFilter,
        adminPayStatusFilter
      );
    }
  }, [
    route,
    activeTab,
    isAdmin,
    adminPaymentsPage,
    adminPaySearch,
    adminPayProviderFilter,
    adminPayStatusFilter,
  ]);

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
          country: country.trim() || 'France',
          countryCode: countryCode || findCountry(null, country).code,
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
        country: data.country || 'France',
        countryCode: data.countryCode || findCountry(null, data.country).code,
        role: nextRole,
        pro: Boolean(data.pro),
        proUntil: data.proUntil || null,
        emailVerified: Boolean(data.emailVerified),
      });
      if (data.demoVerificationUrl) {
        setDemoVerifyUrl(data.demoVerificationUrl);
      } else {
        setDemoVerifyUrl('');
      }
      if (isRegister && !data.emailVerified) {
        setResendMessage(
          data.demoVerificationUrl
            ? 'Mode Démo SMTP actif : cliquez sur « Valider mon email (Mode Démo) » pour confirmer votre compte.'
            : `Un email de confirmation (valable 24 h) a été envoyé à ${data.email}.`
        );
      }
      setUsername('');
      setEmail('');
      setPhone('');
      setCountry('France');
      setCountryCode('FR');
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
    const remaining = userMaxPhotos - selectedPhotos.length;
    if (remaining <= 0) {
      setPhotoError(
        isPro
          ? `Maximum ${userMaxPhotos} photos par annonce.`
          : `Compte Gratuit limité à ${userMaxPhotos} photo par annonce. Passez Pro pour ajouter jusqu'à ${paymentConfig.proMaxPhotos || 4} photos.`
      );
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
        setPhotoError(
          isPro
            ? `Maximum ${userMaxPhotos} photos par annonce.`
            : `Limite de ${userMaxPhotos} photo atteinte (Compte Gratuit). Passez Pro pour ${paymentConfig.proMaxPhotos || 4} photos.`
        );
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
        listingType,
        itemCondition: listingType === 'ARTICLE' ? itemCondition : null,
        deliveryMode: listingType === 'ARTICLE' ? deliveryMode : null,
        stockQuantity: listingType === 'ARTICLE' ? Math.max(1, Number(stockQuantity) || 1) : null,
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
      if (created.moderationStatus === 'PENDING_APPROVAL') {
        setPaymentBanner(
          'Annonce enregistrée ! Elle sera validée par un administrateur sous 24 h avant d’être visible dans le catalogue public.'
        );
      }
      setTitle('');
      setPrice('');
      setLocation('');
      setDescription('');
      setListingType('SERVICE');
      setItemCondition('NEW');
      setDeliveryMode('BOTH');
      setStockQuantity('1');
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

  async function handleApproveService(id) {
    if (!session?.token || !isAdmin) return;
    try {
      setActionId(id);
      setError('');
      const res = await fetch(`${SERVICES_API}/${id}/approve`, {
        method: 'POST',
        headers: authHeaders(),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, "Impossible de valider l'annonce."));
        return;
      }
      const updated = await res.json();
      setServices((prev) => prev.map((s) => (s.id === id ? updated : s)));
      if (detailService?.id === id) setDetailService(updated);
      setPaymentBanner(`Annonce #${id} validée et publiée dans le catalogue public.`);
    } catch {
      setError("Erreur réseau lors de la validation de l'annonce.");
    } finally {
      setActionId(null);
    }
  }

  async function handleRejectService(service) {
    if (!session?.token || !isAdmin) return;
    const reason = window.prompt(
      `Motif du refus pour « ${service.title} » (optionnel) :`,
      'Merci de compléter la description ou les photos pour respecter nos règles de publication.'
    );
    if (reason === null) return;
    try {
      setActionId(service.id);
      setError('');
      const res = await fetch(`${SERVICES_API}/${service.id}/reject`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ reason: reason.trim() }),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, "Impossible de refuser l'annonce."));
        return;
      }
      const updated = await res.json();
      setServices((prev) => prev.map((s) => (s.id === service.id ? updated : s)));
      if (detailService?.id === service.id) setDetailService(updated);
      setPaymentBanner(`Annonce #${service.id} refusée.`);
    } catch {
      setError("Erreur réseau lors du refus de l'annonce.");
    } finally {
      setActionId(null);
    }
  }

  async function handleResubmitService(id) {
    if (!session?.token) return;
    try {
      setActionId(id);
      setError('');
      const res = await fetch(`${SERVICES_API}/${id}/resubmit`, {
        method: 'POST',
        headers: authHeaders(),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, "Impossible de re-soumettre l'annonce."));
        return;
      }
      const updated = await res.json();
      setServices((prev) => prev.map((s) => (s.id === id ? updated : s)));
      if (detailService?.id === id) setDetailService(updated);
      setPaymentBanner(`Annonce #${id} re-soumise à validation administrateur (sous 24 h).`);
    } catch {
      setError("Erreur réseau lors de la re-soumission de l'annonce.");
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

  async function handleAdminImpersonate(targetUser) {
    if (!session?.token || !isAdmin) return;
    try {
      setAdminBusyId(targetUser.id);
      setError('');
      const res = await fetch(`${ADMIN_API}/users/${targetUser.id}/impersonate`, {
        method: 'POST',
        headers: authHeaders(),
      });
      if (!res.ok) {
        setError(
          await extractErrorMessage(res, "Impossible de se connecter à la place de cet utilisateur.")
        );
        return;
      }
      const data = await res.json();
      // Conserve la session Admin d'origine pour revenir en 1 clic
      if (!adminReturnSession) {
        saveAdminReturnSession(session);
      }
      const nextRole = data.role || 'CLIENT';
      saveSession({
        token: data.token,
        username: data.username,
        displayName: data.displayName || data.username,
        email: data.email || '',
        phone: data.phone || '',
        country: data.country || 'France',
        countryCode: data.countryCode || findCountry(null, data.country).code,
        role: nextRole,
        pro: Boolean(data.pro),
        proUntil: data.proUntil || null,
        emailVerified: Boolean(data.emailVerified),
      });
      setConversations([]);
      setActiveConv(null);
      setThreadMessages([]);
      setMyPayments([]);
      setShowForm(false);
      setActiveTab(defaultTabForRole(nextRole));
      setPaymentBanner(
        `Vous êtes maintenant connecté en tant que ${data.displayName || data.username} (@${data.username}).`
      );
      navigate('services');
    } catch {
      setError("Erreur réseau lors du changement de compte utilisateur.");
    } finally {
      setAdminBusyId(null);
    }
  }

  async function handleAdminVerifyEmail(targetUser) {
    if (!session?.token || !isAdmin) return;
    try {
      setAdminBusyId(targetUser.id);
      setError('');
      const res = await fetch(`${ADMIN_API}/users/${targetUser.id}/verify-email`, {
        method: 'POST',
        headers: authHeaders(),
      });
      if (!res.ok) {
        setError(await extractErrorMessage(res, "Impossible de valider l'email de cet utilisateur."));
        return;
      }
      const updated = await res.json();
      setAdminUsers((prev) => prev.map((u) => (u.id === targetUser.id ? updated : u)));
      setPaymentBanner(`Adresse email de @${targetUser.username} validée par l'administrateur.`);
    } catch {
      setError("Erreur réseau lors de la validation de l'email.");
    } finally {
      setAdminBusyId(null);
    }
  }

  async function handleReturnToAdmin() {
    if (!adminReturnSession?.token) return;
    try {
      setError('');
      await fetch(`${AUTH_API}/sync-cookie`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminReturnSession.token}` },
      }).catch(() => {});
      const restored = adminReturnSession;
      saveAdminReturnSession(null);
      saveSession(restored);
      setConversations([]);
      setActiveConv(null);
      setThreadMessages([]);
      setMyPayments([]);
      setShowForm(false);
      setActiveTab('admin');
      setAdminSubTab('users');
      setPaymentBanner(`Retour sur votre compte Administrateur (@${restored.username}).`);
      navigate('services');
    } catch {
      setError('Impossible de restaurer votre session administrateur.');
    }
  }

  function renderImpersonationBanner() {
    if (!adminReturnSession || !session?.token) return null;
    return (
      <div className="impersonation-bar" role="status">
        <span>
          🎭 Connecté à la place de <strong>{session.displayName}</strong> (@{session.username} ·{' '}
          {ROLE_LABELS[session.role] || session.role}) — via Admin{' '}
          <strong>@{adminReturnSession.username}</strong>
        </span>
        <button type="button" className="impersonation-return-btn" onClick={handleReturnToAdmin}>
          ↩ Revenir au compte Admin (@{adminReturnSession.username})
        </button>
      </div>
    );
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
      const resolved = findCountry(session.countryCode, session.country);
      setProfileCountry(session.country || resolved.name);
      setProfileCountryCode(session.countryCode || resolved.code);
      setCurrentPassword('');
      setNewPassword('');
    }
  }, [
    route,
    session?.displayName,
    session?.email,
    session?.phone,
    session?.country,
    session?.countryCode,
    session?.token,
  ]);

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
        country: profileCountry.trim() || 'France',
        countryCode: profileCountryCode || findCountry(null, profileCountry).code,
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
        country: updated.country || 'France',
        countryCode: updated.countryCode || findCountry(null, updated.country).code,
        role: updated.role || session.role,
        pro: Boolean(updated.pro),
        proUntil: updated.proUntil || null,
        emailVerified: Boolean(updated.emailVerified),
      });
      if (updated.demoVerificationUrl) {
        setDemoVerifyUrl(updated.demoVerificationUrl);
      }
      setCurrentPassword('');
      setNewPassword('');
      setProfileSuccess(
        updated.emailVerified
          ? 'Vos informations personnelles ont été mises à jour.'
          : 'Profil mis à jour. Votre nouvelle adresse email doit être validée via le lien envoyé (valable 24 h).'
      );
    } catch {
      setProfileError("Erreur réseau lors de la mise à jour du profil.");
    } finally {
      setProfileSaving(false);
    }
  }

  useEffect(() => {
    setCurrentPage(1);
  }, [search, typeFilter, categoryFilter, statusFilter, activeTab, route]);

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
    const approvedHomeServices = services.filter((s) => isApprovedListing(s));
    const homeServicesCount = approvedHomeServices.filter((s) => !isArticleListing(s)).length;
    const homeArticlesCount = approvedHomeServices.filter((s) => isArticleListing(s)).length;
    const filteredHomeServices = approvedHomeServices.filter((s) => {
      if (typeFilter === 'SERVICE' && isArticleListing(s)) return false;
      if (typeFilter === 'ARTICLE' && !isArticleListing(s)) return false;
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
        {renderImpersonationBanner()}
        <div className="landing-page">
        <nav className="navbar">
          <a href="/" className="brand" onClick={(e) => handleNavClick(e, 'home')}>
            <span className="brand-dot" />
            MonServingHub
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
                  href={`${GRAFANA_BASE_URL}/d/services-hub-logs`}
                  className="nav-link"
                  target="_blank"
                  rel="noreferrer"
                >
                  Grafana Logs ↗
                </a>
                <a
                  href={`${GRAFANA_BASE_URL}/d/services-hub-metrics`}
                  className="nav-link"
                  target="_blank"
                  rel="noreferrer"
                >
                  Métriques ↗
                </a>
                {PROMETHEUS_BASE_URL && (
                  <a
                    href={PROMETHEUS_BASE_URL}
                    className="nav-link"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Prometheus ↗
                  </a>
                )}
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
          <h1>Proposez vos services, vendez vos articles ou trouvez ce dont vous avez besoin.</h1>
          <p className="hero-text">
            Inscrivez-vous en tant que <strong>Déposeur d&apos;annonce</strong> pour publier vos
            services et articles à vendre, en tant que <strong>Client</strong> pour réserver ou
            acheter en ligne, ou en <strong>Administrateur</strong> pour superviser la plateforme.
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
            <h2>Catalogue des annonces ({filteredHomeServices.length} / {approvedHomeServices.length})</h2>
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

          <div className="type-filter-pills" role="group" aria-label="Filtrer par type d'annonce">
            <button
              type="button"
              className={`type-pill ${typeFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => setTypeFilter('ALL')}
            >
              Tout ({approvedHomeServices.length})
            </button>
            <button
              type="button"
              className={`type-pill ${typeFilter === 'SERVICE' ? 'active' : ''}`}
              onClick={() => setTypeFilter('SERVICE')}
            >
              🛠️ Services ({homeServicesCount})
            </button>
            <button
              type="button"
              className={`type-pill article ${typeFilter === 'ARTICLE' ? 'active' : ''}`}
              onClick={() => setTypeFilter('ARTICLE')}
            >
              🛍️ Articles à vendre ({homeArticlesCount})
            </button>
          </div>

          <div className="filter-bar home-filter-bar">
            <input
              type="text"
              className="search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un service, un article, une ville, un vendeur..."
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

          {paymentBanner && (
            <div className="success-alert payment-banner">
              <span>🎉 {paymentBanner}</span>
              <button
                type="button"
                className="banner-close-btn"
                onClick={() => setPaymentBanner('')}
              >
                ×
              </button>
            </div>
          )}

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
                const busy = actionId === service.id || paymentBusy;
                const photos = service.photoUrls || [];
                const extraCount = photos.length - 1;
                const hasPrice = service.price !== null && service.price !== undefined && Number(service.price) > 0;
                return (
                  <article
                    key={service.id}
                    className={`home-listing-card ${service.featured ? 'featured-card' : ''}`}
                  >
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
                        <div className="badge-cluster">
                          <span
                            className={`listing-type-badge ${
                              isArticleListing(service) ? 'article' : 'service'
                            }`}
                          >
                            {isArticleListing(service) ? '🛍️ Article' : '🛠️ Service'}
                          </span>
                          {service.featured && <span className="featured-badge">⭐ À la une</span>}
                          <span className={`status-badge status-${service.status.toLowerCase()}`}>
                            {getListingStatusLabel(service)}
                          </span>
                        </div>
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
                        {isArticleListing(service) && service.itemCondition && (
                          <span>• {ITEM_CONDITION_LABELS[service.itemCondition] || service.itemCondition}</span>
                        )}
                        {isArticleListing(service) && service.stockQuantity != null && (
                          <span>
                            • 📦 {service.stockQuantity > 0 ? `${service.stockQuantity} en stock` : 'Épuisé'}
                          </span>
                        )}
                      </div>
                      {service.description && (
                        <p className="home-listing-desc">{service.description}</p>
                      )}
                      <div className="home-listing-footer">
                        <span className="home-listing-pub">
                          Par <strong>{service.publisherDisplayName}</strong>
                          {service.publisherPro && <span className="pro-badge">✨ PRO</span>}
                          {service.providerRating != null && (
                            <span className="rating-pill" title="Note moyenne du prestataire">
                              ★ {Number(service.providerRating).toFixed(1)} ({service.providerReviewCount})
                            </span>
                          )}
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
                            hasPrice ? (
                              <button
                                type="button"
                                className="stripe-inline-btn"
                                disabled={busy}
                                onClick={() =>
                                  openPaymentPicker(
                                    isArticleListing(service)
                                      ? `checkout/purchase/${service.id}`
                                      : `checkout/booking/${service.id}`,
                                    `${isArticleListing(service) ? 'Achat article' : 'Réservation service'} : ${service.title}`,
                                    Math.round(Number(service.price) * 100),
                                    true,
                                    isArticleListing(service) ? service.stockQuantity || 1 : 1,
                                    isArticleListing(service)
                                  )
                                }
                              >
                                {busy
                                  ? '...'
                                  : isArticleListing(service)
                                  ? '🛒 Acheter'
                                  : '💳 Payer & Réserver'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="book-btn"
                                disabled={busy}
                                onClick={() => handleServiceAction(service.id, 'book')}
                              >
                                {busy
                                  ? '...'
                                  : isArticleListing(service)
                                  ? '🛒 Commander'
                                  : 'Réserver'}
                              </button>
                            )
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
          <span>MonServingHub — Plateforme de services &amp; réservations</span>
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
        {renderDemoCheckoutModal()}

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
        {renderImpersonationBanner()}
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

          {paymentBanner && (
            <div className="success-alert payment-banner">
              <span>🎉 {paymentBanner}</span>
              <button
                type="button"
                className="banner-close-btn"
                onClick={() => setPaymentBanner('')}
              >
                ×
              </button>
            </div>
          )}

          {renderEmailVerificationBanner()}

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
                  <span
                    className={`listing-type-badge ${
                      isArticleListing(detailService) ? 'article' : 'service'
                    }`}
                  >
                    {isArticleListing(detailService) ? '🛍️ Article à vendre' : '🛠️ Service'}
                  </span>
                  {detailService.featured && (
                    <span className="featured-badge">
                      ⭐ À la une
                      {detailService.featuredUntil
                        ? ` jusqu'au ${formatShortDate(detailService.featuredUntil)}`
                        : ''}
                    </span>
                  )}
                  <span className={`status-badge status-${detailService.status.toLowerCase()}`}>
                    {getListingStatusLabel(detailService)}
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

              {detailService.moderationStatus === 'PENDING_APPROVAL' && (
                <div className="moderation-banner pending">
                  <div>
                    <strong>⏳ Annonce en attente de validation par un administrateur (sous 24 h)</strong>
                    <span>
                      Elle apparaîtra dans le catalogue public dès validation.{' '}
                      {getModerationCountdown(detailService.moderationDeadline).text}
                    </span>
                  </div>
                  {isAdmin && (
                    <div className="moderation-actions">
                      <button
                        type="button"
                        className="approve-btn"
                        disabled={busy}
                        onClick={() => handleApproveService(detailService.id)}
                      >
                        ✅ Valider &amp; Publier
                      </button>
                      <button
                        type="button"
                        className="reject-btn"
                        disabled={busy}
                        onClick={() => handleRejectService(detailService)}
                      >
                        ❌ Refuser
                      </button>
                    </div>
                  )}
                </div>
              )}

              {detailService.moderationStatus === 'REJECTED' && (
                <div className="moderation-banner rejected">
                  <div>
                    <strong>❌ Annonce refusée par l&apos;administrateur</strong>
                    <span>
                      {detailService.moderationNote ||
                        "Cette annonce n'a pas été publiée dans le catalogue public."}
                    </span>
                  </div>
                  <div className="moderation-actions">
                    {(isPub || isAdmin) && (
                      <button
                        type="button"
                        className="resubmit-btn"
                        disabled={busy}
                        onClick={() => handleResubmitService(detailService.id)}
                      >
                        ↻ Re-soumettre (24 h)
                      </button>
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        className="approve-btn"
                        disabled={busy}
                        onClick={() => handleApproveService(detailService.id)}
                      >
                        ✅ Valider quand même
                      </button>
                    )}
                  </div>
                </div>
              )}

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
                    {detailService.publisherPro && <span className="pro-badge">✨ PRO</span>}
                    {detailService.providerRating != null && (
                      <span className="rating-pill">
                        ★ {Number(detailService.providerRating).toFixed(1)} (
                        {detailService.providerReviewCount} avis)
                      </span>
                    )}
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
                {isArticleListing(detailService) && (
                  <>
                    <div>
                      <span>État de l&apos;article</span>
                      <strong>
                        {ITEM_CONDITION_LABELS[detailService.itemCondition] || 'Neuf'}
                      </strong>
                    </div>
                    <div>
                      <span>Stock disponible</span>
                      <strong>
                        📦{' '}
                        {(detailService.stockQuantity ?? 0) > 0
                          ? `${detailService.stockQuantity} unité(s)`
                          : 'Épuisé / Vendu'}
                      </strong>
                    </div>
                    <div>
                      <span>Remise / Livraison</span>
                      <strong>
                        {DELIVERY_MODE_LABELS[detailService.deliveryMode] ||
                          '🤝 Main propre & 🚚 Livraison'}
                      </strong>
                    </div>
                  </>
                )}
                {detailService.clientUsername && (
                  <div>
                    <span>{isArticleListing(detailService) ? 'Dernier acheteur' : 'Réservée par'}</span>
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
                      disabled={busy || paymentBusy}
                      onClick={() => openMessagingForService(detailService)}
                    >
                      {isArticleListing(detailService)
                        ? '💬 Contacter le vendeur'
                        : '💬 Contacter le producteur'}
                    </button>
                  )}
                  {isApprovedListing(detailService) && detailService.status === 'OPEN' && !isPub && canBook && (
                    <>
                      {detailService.price !== null &&
                        detailService.price !== undefined &&
                        Number(detailService.price) > 0 && (
                          <button
                            type="button"
                            className="stripe-inline-btn"
                            disabled={busy || paymentBusy}
                            onClick={() =>
                              openPaymentPicker(
                                isArticleListing(detailService)
                                  ? `checkout/purchase/${detailService.id}`
                                  : `checkout/booking/${detailService.id}`,
                                `${isArticleListing(detailService) ? 'Achat article' : 'Réservation service'} : ${detailService.title}`,
                                Math.round(Number(detailService.price) * 100),
                                true,
                                isArticleListing(detailService) ? detailService.stockQuantity || 1 : 1,
                                isArticleListing(detailService)
                              )
                            }
                          >
                            {paymentBusy
                              ? 'Préparation...'
                              : isArticleListing(detailService)
                              ? `🛒 Acheter en ligne (${Number(detailService.price)
                                  .toFixed(2)
                                  .replace(/\.00$/, '')} €)`
                              : `💳 Payer & Réserver (${Number(detailService.price)
                                  .toFixed(2)
                                  .replace(/\.00$/, '')} €)`}
                          </button>
                        )}
                      <button
                        type="button"
                        className="book-btn"
                        disabled={busy || paymentBusy}
                        onClick={() => handleServiceAction(detailService.id, 'book')}
                      >
                        {busy
                          ? 'Validation...'
                          : isArticleListing(detailService)
                          ? 'Commander (paiement à la remise)'
                          : detailService.price > 0
                          ? 'Réserver (paiement sur place)'
                          : 'Réserver ce service'}
                      </button>
                    </>
                  )}
                  {isApprovedListing(detailService) && detailService.status === 'OPEN' && (isPub || isAdmin) && (
                    <button
                      type="button"
                      className="boost-btn"
                      disabled={busy || paymentBusy}
                      onClick={() =>
                        openPaymentPicker(
                          `checkout/boost/${detailService.id}`,
                          `Boost « À la une » 7 jours — ${detailService.title}`,
                          paymentConfig.boostPriceCents || 390,
                          false
                        )
                      }
                    >
                      {detailService.featured
                        ? `⭐ Prolonger « À la une » (+7j · ${formatCents(paymentConfig.boostPriceCents)})`
                        : `🚀 Booster « À la une » (${formatCents(paymentConfig.boostPriceCents)} / 7j)`}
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

              {/* Section Avis & Notes sur le prestataire */}
              <section className="reviews-section">
                <div className="reviews-head">
                  <h2>⭐ Avis sur {detailService.publisherDisplayName}</h2>
                  {providerReviews && providerReviews.reviewCount > 0 ? (
                    <div className="reviews-avg-badge">
                      <span className="stars-gold">
                        {renderStarIcons(providerReviews.averageRating)}
                      </span>
                      <strong>{Number(providerReviews.averageRating).toFixed(1)}/5</strong>
                      <span>({providerReviews.reviewCount} avis)</span>
                    </div>
                  ) : (
                    <span className="reviews-muted">Aucun avis pour le moment</span>
                  )}
                </div>

                {session?.token &&
                  detailService.status === 'COMPLETED' &&
                  !detailService.hasReview &&
                  (isCli || isAdmin) && (
                    <form className="review-form" onSubmit={handleSubmitReview}>
                      <h3>Laisser un avis sur cette prestation</h3>
                      {reviewError && <div className="alert">{reviewError}</div>}
                      <div className="star-picker" role="radiogroup" aria-label="Note sur 5 étoiles">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            type="button"
                            key={star}
                            className={`star-pick-btn ${star <= reviewRating ? 'active' : ''}`}
                            onClick={() => setReviewRating(star)}
                            disabled={reviewSubmitting}
                          >
                            ★
                          </button>
                        ))}
                        <span className="star-pick-label">{reviewRating} / 5</span>
                      </div>
                      <textarea
                        rows={3}
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="Partagez votre expérience avec ce prestataire (ponctualité, qualité du travail...)"
                        maxLength={1000}
                        disabled={reviewSubmitting}
                      />
                      <button
                        type="submit"
                        className="primary-btn"
                        disabled={reviewSubmitting}
                      >
                        {reviewSubmitting ? 'Envoi...' : 'Publier mon avis'}
                      </button>
                    </form>
                  )}

                {detailService.status === 'COMPLETED' && detailService.hasReview && (
                  <p className="review-already-note">
                    ✓ Un avis a déjà été déposé pour cette prestation.
                  </p>
                )}

                {reviewsLoading ? (
                  <p className="reviews-muted">Chargement des avis...</p>
                ) : providerReviews && providerReviews.reviews.length > 0 ? (
                  <div className="reviews-list">
                    {providerReviews.reviews.map((rev) => (
                      <article key={rev.id} className="review-card">
                        <div className="review-card-top">
                          <div>
                            <strong>{rev.authorDisplayName}</strong>{' '}
                            <span className="review-service-ref">· {rev.serviceTitle}</span>
                          </div>
                          <span className="stars-gold" title={`${rev.rating}/5`}>
                            {renderStarIcons(rev.rating)}
                          </span>
                        </div>
                        {rev.comment && <p className="review-comment">{rev.comment}</p>}
                        <span className="review-date">{formatShortDate(rev.createdAt)}</span>
                      </article>
                    ))}
                  </div>
                ) : null}
              </section>
            </div>
          )}
        </main>

        {renderMessageNotificationToast()}
        {renderDemoCheckoutModal()}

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

  // 2. Page Validation d'adresse email (/verifier-email?token=...)
  if (route === 'verify-email') {
    return (
      <div className="page">
        {renderImpersonationBanner()}
        <main className="card auth-card">
          <a href="/" className="back-link" onClick={(e) => handleNavClick(e, 'home')}>
            ← Retour à l&apos;accueil
          </a>
          <header className="header">
            <div>
              <h1>Validation de votre email</h1>
              <p className="subtitle">Politique de sécurité MonServingHub</p>
            </div>
          </header>

          {verifyState.status === 'loading' && (
            <p className="empty">Vérification de votre lien en cours...</p>
          )}

          {verifyState.status === 'success' && (
            <div className="verify-result success">
              <div className="verify-icon">✅</div>
              <h2>Adresse email confirmée !</h2>
              <p>{verifyState.message}</p>
              <div className="verify-result-actions">
                {session?.token ? (
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => navigate('services')}
                  >
                    Accéder à Mon espace
                  </button>
                ) : (
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => navigate('login')}
                  >
                    Se connecter
                  </button>
                )}
              </div>
            </div>
          )}

          {verifyState.status === 'error' && (
            <div className="verify-result error">
              <div className="verify-icon">⚠️</div>
              <h2>Lien invalide ou expiré</h2>
              <p>{verifyState.message}</p>
              <div className="verify-result-actions">
                {session?.token ? (
                  <button
                    type="button"
                    className="primary-btn"
                    disabled={resendBusy}
                    onClick={handleResendVerification}
                  >
                    {resendBusy ? 'Envoi...' : 'Renvoyer un nouvel email de validation'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => navigate('login')}
                  >
                    Se connecter pour renvoyer le lien
                  </button>
                )}
                {demoVerifyUrl && (
                  <button
                    type="button"
                    className="verify-demo-btn"
                    onClick={() => openDemoVerificationUrl(demoVerifyUrl)}
                  >
                    ✅ Valider maintenant (Mode Démo)
                  </button>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    );
  }

  // 2 bis. Page Connexion / Inscription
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
                  <span>Pays &amp; Code pays *</span>
                  <select
                    value={countryCode}
                    onChange={(e) => {
                      const chosen = findCountry(e.target.value, null);
                      setCountryCode(chosen.code);
                      setCountry(chosen.name);
                    }}
                    disabled={authLoading}
                    required
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.name} ({c.dial})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Téléphone (unique) *</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={`ex. ${findCountry(countryCode, country).dial} 6 12 34 56 78`}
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
        {renderImpersonationBanner()}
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
              <strong>
                {session.email || 'Non renseigné'}{' '}
                {isEmailVerified ? (
                  <span className="email-verified-pill">✅ Vérifié</span>
                ) : (
                  <span className="email-unverified-pill">⚠️ Non vérifié</span>
                )}
              </strong>
            </div>
            <div>
              <span>Téléphone actuel</span>
              <strong>{session.phone || 'Non renseigné'}</strong>
            </div>
            <div>
              <span>Pays</span>
              <strong>🌍 {formatCountryLabel(session.country || 'France', session.countryCode)}</strong>
            </div>
            <div>
              <span>Abonnement</span>
              <strong>
                {isPro ? (
                  <>
                    <span className="pro-badge">✨ PRO</span>{' '}
                    {session.proUntil
                      ? `jusqu'au ${formatShortDate(session.proUntil)}`
                      : isAdmin
                      ? 'Inclus (Admin)'
                      : 'Actif'}
                  </>
                ) : (
                  'Gratuit (2 annonces · 1 photo)'
                )}
              </strong>
            </div>
          </div>

          {!isPro && (
            <div className="pro-banner">
              <div>
                <strong>✨ Passez au Compte Pro ({formatCents(paymentConfig.proPriceCents)} / 30 jours)</strong>
                <span>Annonces actives illimitées · 4 photos/annonce · Badge PRO vérifié</span>
              </div>
              <button
                type="button"
                className="pro-upgrade-btn"
                disabled={paymentBusy}
                onClick={() =>
                  openPaymentPicker(
                    'checkout/pro',
                    'Abonnement Compte Pro (30 jours — annonces illimitées & 4 photos)',
                    paymentConfig.proPriceCents || 1490,
                    false
                  )
                }
              >
                {paymentBusy ? 'Chargement...' : 'Passer Pro'}
              </button>
            </div>
          )}

          {renderEmailVerificationBanner()}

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
              <span>Pays &amp; Code pays *</span>
              <select
                value={profileCountryCode}
                onChange={(e) => {
                  const chosen = findCountry(e.target.value, null);
                  setProfileCountryCode(chosen.code);
                  setProfileCountry(chosen.name);
                }}
                disabled={profileSaving}
                required
              >
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name} ({c.dial})
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Téléphone (unique) *</span>
              <input
                type="tel"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                placeholder={`ex. ${findCountry(profileCountryCode, profileCountry).dial} 6 12 34 56 78`}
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
        {renderDemoCheckoutModal()}
      </div>
    );
  }

  // 3. Mon espace (/services) — uniquement les services de la personne connectée
  const myUsername = session?.username;
  const myAnnouncements = services.filter((s) => myUsername && s.publisherUsername === myUsername);
  const myActiveAnnouncementsCount = myAnnouncements.filter(
    (s) => s.status === 'OPEN' || s.status === 'RESERVED'
  ).length;
  const myBookings = services.filter((s) => myUsername && s.clientUsername === myUsername);
  const pendingApprovalAds = services
    .filter((s) => s.moderationStatus === 'PENDING_APPROVAL')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const rejectedAds = services.filter((s) => s.moderationStatus === 'REJECTED');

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
    if (typeFilter === 'SERVICE' && isArticleListing(s)) return false;
    if (typeFilter === 'ARTICLE' && !isArticleListing(s)) return false;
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
      {renderImpersonationBanner()}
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
                  {(session.country || session.countryCode) && (
                    <span className="country-pill">
                      🌍 {formatCountryLabel(session.country, session.countryCode)}
                    </span>
                  )}
                  {isPro && <span className="pro-badge">✨ PRO</span>}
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
                  href={`${GRAFANA_BASE_URL}/d/services-hub-logs`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Grafana Logs ↗
                </a>
                <a
                  className="swagger-link"
                  href={`${GRAFANA_BASE_URL}/d/services-hub-metrics`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Métriques ↗
                </a>
                {PROMETHEUS_BASE_URL && (
                  <a
                    className="swagger-link"
                    href={PROMETHEUS_BASE_URL}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Prometheus ↗
                  </a>
                )}
              </>
            )}
            {session?.token ? (
              <>
                {canPublish && (
                  <button
                    type="button"
                    className="publish-toggle-btn"
                    onClick={() => {
                      if (
                        activeTab === 'admin' ||
                        activeTab === 'messages' ||
                        activeTab === 'payments'
                      ) {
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

        {session?.token && (
          <div className={`pro-banner ${isPro ? 'pro-active' : ''}`}>
            {isPro ? (
              <>
                <div>
                  <strong>
                    ✨ Compte Pro actif{' '}
                    {session.proUntil
                      ? `(jusqu'au ${formatShortDate(session.proUntil)})`
                      : isAdmin
                      ? '(Privilèges Admin inclus)'
                      : ''}
                  </strong>
                  <span>
                    Annonces actives illimitées · Jusqu&apos;à {paymentConfig.proMaxPhotos || 4}{' '}
                    photos par annonce · Badge PRO affiché sur vos annonces.
                  </span>
                </div>
                {!isAdmin && (
                  <button
                    type="button"
                    className="pro-upgrade-btn"
                    disabled={paymentBusy}
                    onClick={() =>
                      openPaymentPicker(
                        'checkout/pro',
                        'Prolongation Compte Pro (+30 jours — annonces illimitées & 4 photos)',
                        paymentConfig.proPriceCents || 1490,
                        false
                      )
                    }
                  >
                    Prolonger (+30j · {formatCents(paymentConfig.proPriceCents)})
                  </button>
                )}
              </>
            ) : (
              <>
                <div>
                  <strong>
                    Plan Gratuit — {myActiveAnnouncementsCount}/{paymentConfig.freeMaxActiveAds || 2}{' '}
                    annonces actives · {paymentConfig.freeMaxPhotos || 1} photo max/annonce
                  </strong>
                  <span>
                    Passez Pro ({formatCents(paymentConfig.proPriceCents)} / 30 jours) pour publier
                    en illimité, ajouter jusqu&apos;à {paymentConfig.proMaxPhotos || 4} photos et
                    afficher le badge ✨ PRO.
                  </span>
                </div>
                <button
                  type="button"
                  className="pro-upgrade-btn"
                  disabled={paymentBusy}
                  onClick={() =>
                    openPaymentPicker(
                      'checkout/pro',
                      'Abonnement Compte Pro (30 jours — annonces illimitées & 4 photos)',
                      paymentConfig.proPriceCents || 1490,
                      false
                    )
                  }
                >
                  {paymentBusy
                    ? 'Chargement...'
                    : `✨ Passer Pro (${formatCents(paymentConfig.proPriceCents)}/mois)`}
                </button>
              </>
            )}
          </div>
        )}

        {paymentBanner && (
          <div className="success-alert payment-banner">
            <span>🎉 {paymentBanner}</span>
            <button
              type="button"
              className="banner-close-btn"
              onClick={() => setPaymentBanner('')}
            >
              ×
            </button>
          </div>
        )}

        {renderEmailVerificationBanner()}

        {showForm && canPublish && (
          <form className="publish-form" onSubmit={handlePublish}>
            <h2>
              {listingType === 'ARTICLE'
                ? 'Vendre un nouvel article'
                : 'Déposer une nouvelle annonce de service'}
            </h2>
            <div className="listing-type-picker" role="radiogroup" aria-label="Type d'annonce">
              <button
                type="button"
                className={`listing-type-opt ${listingType === 'SERVICE' ? 'selected' : ''}`}
                onClick={() => setListingType('SERVICE')}
                disabled={submitting}
              >
                <strong>🛠️ Proposer un Service</strong>
                <small>Prestation, dépannage, cours, transport...</small>
              </button>
              <button
                type="button"
                className={`listing-type-opt article ${listingType === 'ARTICLE' ? 'selected' : ''}`}
                onClick={() => setListingType('ARTICLE')}
                disabled={submitting}
              >
                <strong>🛍️ Vendre un Article</strong>
                <small>Objet neuf ou occasion avec stock &amp; livraison</small>
              </button>
            </div>
            {!isAdmin && (
              <div className="moderation-info-note">
                ℹ️ Toute nouvelle annonce est soumise à validation par un administrateur{' '}
                <strong>sous 24 h</strong> avant d&apos;apparaître dans le catalogue public.
              </div>
            )}
            <div className="publish-grid">
              <label className="field">
                <span>{listingType === 'ARTICLE' ? "Nom de l'article *" : 'Titre du service *'}</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    listingType === 'ARTICLE'
                      ? 'ex. Casque Bluetooth sans fil neuf'
                      : 'ex. Dépannage informatique à domicile'
                  }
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
                <span>{listingType === 'ARTICLE' ? 'Prix unitaire (€)' : 'Tarif (€)'}</span>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder={listingType === 'ARTICLE' ? 'ex. 45' : 'ex. 40 (optionnel)'}
                  disabled={submitting}
                />
              </label>

              <label className="field">
                <span>Ville / Zone</span>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="ex. Paris / Douala / Livraison"
                  disabled={submitting}
                />
              </label>

              {listingType === 'ARTICLE' && (
                <>
                  <label className="field">
                    <span>État de l&apos;article</span>
                    <select
                      value={itemCondition}
                      onChange={(e) => setItemCondition(e.target.value)}
                      disabled={submitting}
                    >
                      <option value="NEW">Neuf</option>
                      <option value="LIKE_NEW">Comme neuf</option>
                      <option value="GOOD">Bon état</option>
                      <option value="USED">Occasion</option>
                    </select>
                  </label>

                  <label className="field">
                    <span>Quantité en stock *</span>
                    <input
                      type="number"
                      min="1"
                      max="999"
                      value={stockQuantity}
                      onChange={(e) => setStockQuantity(e.target.value)}
                      required
                      disabled={submitting}
                    />
                  </label>

                  <label className="field">
                    <span>Remise / Livraison</span>
                    <select
                      value={deliveryMode}
                      onChange={(e) => setDeliveryMode(e.target.value)}
                      disabled={submitting}
                    >
                      <option value="BOTH">Main propre &amp; Livraison</option>
                      <option value="PICKUP">Remise en main propre uniquement</option>
                      <option value="DELIVERY">Livraison uniquement</option>
                    </select>
                  </label>
                </>
              )}
            </div>

            <label className="field">
              <span>Description</span>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  listingType === 'ARTICLE'
                    ? "Décrivez l'article (dimensions, état, accessoires fournis, délai de livraison...)"
                    : 'Décrivez votre prestation, vos disponibilités...'
                }
                disabled={submitting}
              />
            </label>

            <div className="field">
              <span>
                Photos de l&apos;annonce ({selectedPhotos.length}/{userMaxPhotos} max — 5 Mo/photo)
                {!isPro && ' · Compte Gratuit : 1 photo max'}
              </span>
              <div className="photo-upload-row">
                <label className={`photo-picker-btn ${selectedPhotos.length >= userMaxPhotos ? 'disabled' : ''}`}>
                  📷 Choisir des photos
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    multiple
                    disabled={submitting || selectedPhotos.length >= userMaxPhotos}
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
            <div className="alert-actions">
              {!isPro && error.toLowerCase().includes('pro') && (
                <button
                  type="button"
                  className="pro-upgrade-btn small"
                  disabled={paymentBusy}
                  onClick={() =>
                    openPaymentPicker(
                      'checkout/pro',
                      'Abonnement Compte Pro (30 jours — annonces illimitées & 4 photos)',
                      paymentConfig.proPriceCents || 1490,
                      false
                    )
                  }
                >
                  ✨ Passer Pro
                </button>
              )}
              <button
                type="button"
                className="retry-btn"
                onClick={activeTab === 'admin' ? loadAdminUsers : loadServices}
              >
                Actualiser
              </button>
            </div>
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
          {session?.token && (
            <button
              type="button"
              className={activeTab === 'payments' ? 'active' : ''}
              onClick={() => setActiveTab('payments')}
            >
              💳 Paiements
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              className={activeTab === 'admin' ? 'active admin-tab' : 'admin-tab'}
              onClick={() => setActiveTab('admin')}
            >
              🛡️ Administration
              {pendingApprovalAds.length > 0 && (
                <span
                  className="unread-pill"
                  title={`${pendingApprovalAds.length} annonce(s) en attente de validation sous 24 h`}
                >
                  {pendingApprovalAds.length}
                </span>
              )}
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
        ) : activeTab === 'payments' && session?.token ? (
          <section className="payments-panel">
            <div className="payments-head">
              <div>
                <h2>💳 Mes paiements &amp; abonnements</h2>
                <p className="subtitle">
                  Partenaires disponibles : <strong>💳 Stripe</strong> (
                  {paymentConfig.stripeConfigured ? 'Live/Test' : 'Démo'}) &amp;{' '}
                  <strong>🦋 Flutterwave</strong> (
                  {paymentConfig.flutterwaveConfigured ? 'Live/Test' : 'Démo'}).
                </p>
              </div>
              <button
                type="button"
                className="secondary-link"
                onClick={loadMyPayments}
                disabled={paymentsLoading}
              >
                ↻ Actualiser
              </button>
            </div>

            {paymentsLoading ? (
              <p className="empty">Chargement de votre historique de paiements...</p>
            ) : myPayments.length === 0 ? (
              <p className="empty">
                Aucun paiement enregistré pour le moment. Vous pouvez activer le Compte Pro, booster
                une annonce « À la une » ou régler une réservation en ligne via Stripe ou Flutterwave.
              </p>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Partenaire</th>
                      <th>Type</th>
                      <th>Description</th>
                      <th>Montant</th>
                      <th>Statut</th>
                      <th>Mode</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myPayments.map((tx) => {
                      const txBusy = paymentActionId === tx.id;
                      return (
                        <tr key={tx.id}>
                          <td>{formatShortDate(tx.paidAt || tx.createdAt)}</td>
                          <td>
                            <span
                              className={`provider-badge ${
                                tx.provider === 'FLUTTERWAVE' ? 'flw' : 'stripe'
                              }`}
                            >
                              {PAYMENT_PROVIDER_LABELS[tx.provider] || '💳 Stripe'}
                            </span>
                          </td>
                          <td>{PAYMENT_TYPE_LABELS[tx.type] || tx.type}</td>
                          <td>{tx.description}</td>
                          <td>
                            <strong>{formatCents(tx.amountCents)}</strong>
                          </td>
                          <td>
                            <span
                              className={`pay-status pay-${(tx.status || '').toLowerCase()}`}
                              title={tx.cancelReason || ''}
                            >
                              {PAYMENT_STATUS_LABELS[tx.status] || tx.status}
                            </span>
                          </td>
                          <td>
                            <span className="mode-pill">{tx.mode}</span>
                          </td>
                          <td>
                            {tx.status === 'PENDING' ? (
                              <button
                                type="button"
                                className="cancel-pay-btn"
                                disabled={txBusy}
                                onClick={() => handleCancelPayment(tx.id)}
                              >
                                {txBusy ? '...' : 'Annuler'}
                              </button>
                            ) : tx.status === 'REFUNDED' && tx.refundedAt ? (
                              <span className="party-sub">
                                Remboursé le {formatShortDate(tx.refundedAt)}
                              </span>
                            ) : (
                              <span className="party-sub">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : activeTab === 'admin' && isAdmin ? (
          <section className="admin-panel">
            <div className="admin-subtabs" role="tablist" aria-label="Rubriques d'administration">
              <button
                type="button"
                role="tab"
                aria-selected={adminSubTab === 'moderation'}
                className={`admin-subtab ${adminSubTab === 'moderation' ? 'active' : ''}`}
                onClick={() => setAdminSubTab('moderation')}
              >
                ✅ Validation annonces (24 h)
                <span
                  className={`subtab-count ${pendingApprovalAds.length > 0 ? 'urgent' : ''}`}
                >
                  {pendingApprovalAds.length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={adminSubTab === 'payments'}
                className={`admin-subtab ${adminSubTab === 'payments' ? 'active' : ''}`}
                onClick={() => setAdminSubTab('payments')}
              >
                💰 Revenus &amp; Paiements
                <span className="subtab-count">{adminPayments.totalElements}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={adminSubTab === 'users'}
                className={`admin-subtab ${adminSubTab === 'users' ? 'active' : ''}`}
                onClick={() => setAdminSubTab('users')}
              >
                👥 Utilisateurs &amp; Rôles
                <span className="subtab-count">{adminUsers.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={adminSubTab === 'categories'}
                className={`admin-subtab ${adminSubTab === 'categories' ? 'active' : ''}`}
                onClick={() => setAdminSubTab('categories')}
              >
                🏷️ Catégories
                <span className="subtab-count">{categories.length}</span>
              </button>
            </div>

            {adminSubTab === 'moderation' && (
              <div className="admin-section">
                <div className="payments-head">
                  <h2>✅ Annonces en attente de validation sous 24 h ({pendingApprovalAds.length})</h2>
                  <button
                    type="button"
                    className="secondary-link"
                    onClick={loadServices}
                    disabled={loading}
                  >
                    ↻ Actualiser
                  </button>
                </div>

                {pendingApprovalAds.length === 0 ? (
                  <p className="empty">
                    🎉 Aucune annonce en attente de validation pour le moment.
                  </p>
                ) : (
                  <div className="moderation-list">
                    {pendingApprovalAds.map((ad) => {
                      const countdown = getModerationCountdown(ad.moderationDeadline);
                      const busy = actionId === ad.id;
                      const cover = ad.photoUrls && ad.photoUrls[0];
                      return (
                        <article key={ad.id} className="moderation-card">
                          {cover && (
                            <img
                              src={cover}
                              alt={ad.title}
                              className="moderation-thumb"
                              onClick={() =>
                                setLightbox({
                                  urls: ad.photoUrls,
                                  index: 0,
                                  title: ad.title,
                                })
                              }
                            />
                          )}
                          <div className="moderation-body">
                            <div className="moderation-top">
                              <div className="badge-cluster">
                                <span
                                  className={`deadline-pill ${countdown.overdue ? 'overdue' : ''}`}
                                >
                                  {countdown.text}
                                </span>
                                <span className="category-badge">{ad.category}</span>
                                {ad.location && (
                                  <span className="location-badge">📍 {ad.location}</span>
                                )}
                              </div>
                              <strong className="service-price">
                                {ad.price !== null && ad.price !== undefined
                                  ? `${Number(ad.price).toFixed(2).replace(/\.00$/, '')} €`
                                  : 'À convenir'}
                              </strong>
                            </div>
                            <h3>
                              <a
                                href={`/services/${ad.id}`}
                                className="service-title-link"
                                onClick={(e) => {
                                  e.preventDefault();
                                  navigate('detail', ad.id);
                                }}
                              >
                                #{ad.id} · {ad.title}
                              </a>
                            </h3>
                            {ad.description && <p className="service-desc">{ad.description}</p>}
                            <div className="moderation-meta">
                              <span>
                                Déposeur : <strong>{ad.publisherDisplayName}</strong> (@
                                {ad.publisherUsername})
                                {ad.publisherPro && <span className="pro-badge">✨ PRO</span>}
                              </span>
                              <span>Soumise le {formatShortDate(ad.createdAt)}</span>
                            </div>
                            <div className="moderation-actions">
                              <a
                                href={`/services/${ad.id}`}
                                className="view-service-link"
                                onClick={(e) => {
                                  e.preventDefault();
                                  navigate('detail', ad.id);
                                }}
                              >
                                👁️ Détails
                              </a>
                              <button
                                type="button"
                                className="approve-btn"
                                disabled={busy}
                                onClick={() => handleApproveService(ad.id)}
                              >
                                {busy ? '...' : '✅ Valider & Publier'}
                              </button>
                              <button
                                type="button"
                                className="reject-btn"
                                disabled={busy}
                                onClick={() => handleRejectService(ad)}
                              >
                                ❌ Refuser
                              </button>
                              <button
                                type="button"
                                className="delete-btn"
                                disabled={busy}
                                onClick={() => handleServiceAction(ad.id, '', 'DELETE')}
                              >
                                Supprimer
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {rejectedAds.length > 0 && (
                  <div className="rejected-section">
                    <h3>❌ Annonces refusées ({rejectedAds.length})</h3>
                    <div className="moderation-list">
                      {rejectedAds.map((ad) => {
                        const busy = actionId === ad.id;
                        return (
                          <article key={ad.id} className="moderation-card rejected">
                            <div className="moderation-body">
                              <div className="moderation-top">
                                <strong>
                                  #{ad.id} · {ad.title}
                                </strong>
                                <span className="mod-badge mod-rejected">❌ Refusée</span>
                              </div>
                              <p className="service-desc">
                                Motif : {ad.moderationNote || 'Non précisé'} · Par @
                                {ad.publisherUsername}
                              </p>
                              <div className="moderation-actions">
                                <button
                                  type="button"
                                  className="approve-btn"
                                  disabled={busy}
                                  onClick={() => handleApproveService(ad.id)}
                                >
                                  ✅ Valider finalement
                                </button>
                                <button
                                  type="button"
                                  className="delete-btn"
                                  disabled={busy}
                                  onClick={() => handleServiceAction(ad.id, '', 'DELETE')}
                                >
                                  Supprimer
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {adminSubTab === 'payments' && (
              <div className="admin-revenue-section">
                <div className="payments-head">
                  <h2>💰 Revenus de la plateforme (Monétisation)</h2>
                  <button
                    type="button"
                    className="secondary-link"
                    onClick={() => {
                      loadAdminRevenue();
                      loadAdminPayments();
                    }}
                    disabled={adminRevenueLoading || adminPaymentsLoading}
                  >
                    ↻ Actualiser
                  </button>
                </div>
                {adminRevenueLoading && !adminRevenue ? (
                  <p className="empty">Chargement des revenus...</p>
                ) : adminRevenue ? (
                  <div className="revenue-kpi-grid">
                    <div className="revenue-kpi highlight">
                      <span>Revenus plateforme</span>
                      <strong>{formatCents(adminRevenue.totalPlatformRevenueCents)}</strong>
                      <small>{adminRevenue.paidCount} paiements validés</small>
                    </div>
                    <div className="revenue-kpi">
                      <span>Abonnements Pro</span>
                      <strong>{formatCents(adminRevenue.proRevenueCents)}</strong>
                      <small>{formatCents(paymentConfig.proPriceCents)} / 30j</small>
                    </div>
                    <div className="revenue-kpi">
                      <span>Boosts « À la une »</span>
                      <strong>{formatCents(adminRevenue.boostRevenueCents)}</strong>
                      <small>{formatCents(paymentConfig.boostPriceCents)} / 7j</small>
                    </div>
                    <div className="revenue-kpi">
                      <span>Commissions ({paymentConfig.commissionPercent}%)</span>
                      <strong>{formatCents(adminRevenue.bookingCommissionCents)}</strong>
                      <small>Volume brut : {formatCents(adminRevenue.totalGrossVolumeCents)}</small>
                    </div>
                  </div>
                ) : null}

                <div className="admin-all-payments">
                  <div className="payments-head">
                    <h3>📋 Tous les paiements ({adminPayments.totalElements})</h3>
                  </div>

                  <div className="filter-bar admin-pay-filter">
                    <input
                      type="text"
                      className="search-input"
                      value={adminPaySearch}
                      onChange={(e) => {
                        setAdminPaySearch(e.target.value);
                        setAdminPaymentsPage(1);
                      }}
                      placeholder="Rechercher un payeur, un payé, une annonce..."
                    />
                    <select
                      value={adminPayProviderFilter}
                      onChange={(e) => {
                        setAdminPayProviderFilter(e.target.value);
                        setAdminPaymentsPage(1);
                      }}
                    >
                      <option value="ALL">Tous partenaires</option>
                      <option value="STRIPE">💳 Stripe</option>
                      <option value="FLUTTERWAVE">🦋 Flutterwave</option>
                    </select>
                    <select
                      value={adminPayStatusFilter}
                      onChange={(e) => {
                        setAdminPayStatusFilter(e.target.value);
                        setAdminPaymentsPage(1);
                      }}
                    >
                      <option value="ALL">Tous statuts</option>
                      <option value="PAID">Payé</option>
                      <option value="PENDING">En attente</option>
                      <option value="REFUNDED">Remboursé</option>
                      <option value="CANCELED">Annulé</option>
                      <option value="FAILED">Échoué</option>
                    </select>
                  </div>

                  {adminPaymentsLoading ? (
                    <p className="empty">Chargement de la liste des paiements...</p>
                  ) : adminPayments.content.length === 0 ? (
                    <p className="empty">Aucun paiement ne correspond à vos critères.</p>
                  ) : (
                    <>
                      <div className="admin-table-wrap">
                        <table className="admin-table">
                          <thead>
                            <tr>
                              <th>ID</th>
                              <th>Date</th>
                              <th>Payeur</th>
                              <th>Payé (Bénéficiaire)</th>
                              <th>Partenaire</th>
                              <th>Type &amp; Motif</th>
                              <th>Montant</th>
                              <th>Part plateforme</th>
                              <th>Statut</th>
                              <th>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {adminPayments.content.map((tx) => {
                              const isPlatformPayee = tx.payeeUsername === 'platform';
                              const txBusy = paymentActionId === tx.id;
                              return (
                                <tr key={tx.id}>
                                  <td>#{tx.id}</td>
                                  <td>{formatShortDate(tx.paidAt || tx.createdAt)}</td>
                                  <td>
                                    <div className="party-cell">
                                      <strong>{tx.displayName || tx.username}</strong>
                                      <span className="party-sub">@{tx.username}</span>
                                    </div>
                                  </td>
                                  <td>
                                    {isPlatformPayee ? (
                                      <span className="platform-payee-pill">
                                        🏛️ {tx.payeeDisplayName || 'MonServingHub (Plateforme)'}
                                      </span>
                                    ) : (
                                      <div className="party-cell">
                                        <strong>{tx.payeeDisplayName}</strong>
                                        <span className="party-sub">
                                          @{tx.payeeUsername} · net {formatCents(tx.payeeAmountCents)}
                                        </span>
                                      </div>
                                    )}
                                  </td>
                                  <td>
                                    <span
                                      className={`provider-badge ${
                                        tx.provider === 'FLUTTERWAVE' ? 'flw' : 'stripe'
                                      }`}
                                    >
                                      {PAYMENT_PROVIDER_LABELS[tx.provider] || '💳 Stripe'}
                                    </span>
                                  </td>
                                  <td>
                                    <div className="party-cell">
                                      <strong>{PAYMENT_TYPE_LABELS[tx.type] || tx.type}</strong>
                                      {tx.description && (
                                        <span className="party-sub">{tx.description}</span>
                                      )}
                                    </div>
                                  </td>
                                  <td>
                                    <strong>{formatCents(tx.amountCents)}</strong>
                                  </td>
                                  <td>
                                    <strong>{formatCents(tx.platformFeeCents)}</strong>
                                  </td>
                                  <td>
                                    <span
                                      className={`pay-status pay-${(tx.status || '').toLowerCase()}`}
                                      title={tx.cancelReason || ''}
                                    >
                                      {PAYMENT_STATUS_LABELS[tx.status] || tx.status}
                                    </span>
                                  </td>
                                  <td>
                                    {tx.status === 'PENDING' ? (
                                      <button
                                        type="button"
                                        className="cancel-pay-btn"
                                        disabled={txBusy}
                                        onClick={() => handleCancelPayment(tx.id)}
                                      >
                                        {txBusy ? '...' : 'Annuler'}
                                      </button>
                                    ) : tx.status === 'PAID' ? (
                                      <button
                                        type="button"
                                        className="refund-pay-btn"
                                        disabled={txBusy}
                                        onClick={() => handleRefundPayment(tx)}
                                      >
                                        {txBusy ? '...' : '↩ Rembourser'}
                                      </button>
                                    ) : tx.status === 'REFUNDED' && tx.refundedAt ? (
                                      <span className="party-sub" title={tx.cancelReason || ''}>
                                        {formatShortDate(tx.refundedAt)}
                                      </span>
                                    ) : (
                                      <span className="party-sub">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {adminPayments.totalPages > 1 && (
                        <nav className="pagination-bar" aria-label="Pagination des paiements">
                          <span className="pagination-info">
                            Paiements {adminPayments.page * adminPayments.size + 1}–
                            {Math.min(
                              (adminPayments.page + 1) * adminPayments.size,
                              adminPayments.totalElements
                            )}{' '}
                            sur {adminPayments.totalElements} · Page {adminPayments.page + 1}/
                            {adminPayments.totalPages} (20 / page)
                          </span>
                          <div className="pagination-controls">
                            <button
                              type="button"
                              className="page-btn"
                              disabled={adminPayments.page <= 0}
                              onClick={() => setAdminPaymentsPage(adminPayments.page)}
                            >
                              ← Précédente
                            </button>
                            {Array.from({ length: adminPayments.totalPages }, (_, i) => i + 1).map(
                              (p) => (
                                <button
                                  type="button"
                                  key={p}
                                  className={`page-btn ${
                                    p === adminPayments.page + 1 ? 'active' : ''
                                  }`}
                                  onClick={() => setAdminPaymentsPage(p)}
                                >
                                  {p}
                                </button>
                              )
                            )}
                            <button
                              type="button"
                              className="page-btn"
                              disabled={adminPayments.page + 1 >= adminPayments.totalPages}
                              onClick={() => setAdminPaymentsPage(adminPayments.page + 2)}
                            >
                              Suivante →
                            </button>
                          </div>
                        </nav>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {adminSubTab === 'users' && (
              <div className="admin-section">
                <div className="payments-head">
                  <h2>👥 Gestion des utilisateurs et des rôles ({adminUsers.length})</h2>
                  <button
                    type="button"
                    className="secondary-link"
                    onClick={loadAdminUsers}
                    disabled={adminLoading}
                  >
                    ↻ Actualiser
                  </button>
                </div>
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
                          <th>Pays</th>
                          <th>Plan</th>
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
                              <td>
                                <div className="party-cell">
                                  <span>{u.email || '—'}</span>
                                  {u.emailVerified ? (
                                    <span className="email-verified-pill">✅ Vérifié</span>
                                  ) : (
                                    <span className="email-unverified-pill">⚠️ Non vérifié</span>
                                  )}
                                </div>
                              </td>
                              <td>{u.phone || '—'}</td>
                              <td>{formatCountryLabel(u.country, u.countryCode)}</td>
                              <td>
                                {u.pro ? (
                                  <span className="pro-badge" title={u.proUntil ? `Jusqu'au ${formatShortDate(u.proUntil)}` : 'Admin'}>
                                    ✨ PRO
                                  </span>
                                ) : (
                                  <span className="free-pill">Gratuit</span>
                                )}
                              </td>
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
                                <div className="admin-user-actions">
                                  {!u.emailVerified && !isSelf && (
                                    <button
                                      type="button"
                                      className="approve-btn small"
                                      disabled={busy}
                                      title={`Valider manuellement l'email de @${u.username}`}
                                      onClick={() => handleAdminVerifyEmail(u)}
                                    >
                                      ✓ Valider email
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="impersonate-btn"
                                    disabled={busy || isSelf}
                                    title={`Se connecter à la place de @${u.username}`}
                                    onClick={() => handleAdminImpersonate(u)}
                                  >
                                    {busy ? '...' : '🎭 Se connecter'}
                                  </button>
                                  <button
                                    type="button"
                                    className="delete-btn"
                                    disabled={busy || isSelf}
                                    onClick={() => handleAdminDeleteUser(u.id)}
                                  >
                                    Supprimer
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {adminSubTab === 'categories' && (
              <div className="admin-section">
                <h2>🏷️ Paramétrage des catégories ({categories.length})</h2>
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
            )}
          </section>
        ) : (
          <>
            <div className="filter-bar">
              <input
                type="text"
                className="search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un service, un article, une ville..."
              />
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                <option value="ALL">Services &amp; Articles</option>
                <option value="SERVICE">🛠️ Services</option>
                <option value="ARTICLE">🛍️ Articles</option>
              </select>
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
                      className={`service-card status-${service.status.toLowerCase()} ${
                        service.featured ? 'featured-card' : ''
                      }`}
                    >
                      <div className="service-top">
                        <div className="service-meta">
                          <span
                            className={`listing-type-badge ${
                              isArticleListing(service) ? 'article' : 'service'
                            }`}
                          >
                            {isArticleListing(service) ? '🛍️ Article' : '🛠️ Service'}
                          </span>
                          {service.featured && (
                            <span className="featured-badge">
                              ⭐ À la une
                              {service.featuredUntil
                                ? ` jusqu'au ${formatShortDate(service.featuredUntil)}`
                                : ''}
                            </span>
                          )}
                          {service.moderationStatus === 'PENDING_APPROVAL' && (
                            <span className="mod-badge mod-pending">
                              ⏳ Validation Admin (
                              {getModerationCountdown(service.moderationDeadline).text})
                            </span>
                          )}
                          {service.moderationStatus === 'REJECTED' && (
                            <span
                              className="mod-badge mod-rejected"
                              title={service.moderationNote || ''}
                            >
                              ❌ Refusée
                            </span>
                          )}
                          <span className={`status-badge status-${service.status.toLowerCase()}`}>
                            {getListingStatusLabel(service)}
                          </span>
                          <span className="category-badge">{service.category}</span>
                          {isArticleListing(service) && service.itemCondition && (
                            <span className="article-meta-badge">
                              {ITEM_CONDITION_LABELS[service.itemCondition] || service.itemCondition}
                            </span>
                          )}
                          {isArticleListing(service) && service.stockQuantity != null && (
                            <span className="article-meta-badge">
                              📦 {service.stockQuantity > 0 ? `${service.stockQuantity} en stock` : 'Épuisé'}
                            </span>
                          )}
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
                      {service.moderationStatus === 'REJECTED' && service.moderationNote && (
                        <div className="moderation-reject-note">
                          Motif du refus : {service.moderationNote}
                        </div>
                      )}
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
                          {service.publisherPro && <span className="pro-badge">✨ PRO</span>}
                          {service.providerRating != null && (
                            <span className="rating-pill">
                              ★ {Number(service.providerRating).toFixed(1)} ({service.providerReviewCount})
                            </span>
                          )}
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

                        {service.moderationStatus === 'REJECTED' && (isPublisher || isAdmin) && (
                          <button
                            type="button"
                            className="resubmit-btn"
                            disabled={busy}
                            onClick={() => handleResubmitService(service.id)}
                          >
                            ↻ Re-soumettre (24 h)
                          </button>
                        )}

                        {isApprovedListing(service) && service.status === 'OPEN' && (isPublisher || isAdmin) && (
                          <button
                            type="button"
                            className="boost-btn"
                            disabled={busy || paymentBusy}
                            onClick={() =>
                              openPaymentPicker(
                                `checkout/boost/${service.id}`,
                                `Boost « À la une » 7 jours — ${service.title}`,
                                paymentConfig.boostPriceCents || 390,
                                false
                              )
                            }
                          >
                            {service.featured
                              ? `⭐ Prolonger « À la une » (+7j)`
                              : `🚀 Booster « À la une » (${formatCents(paymentConfig.boostPriceCents)})`}
                          </button>
                        )}

                        {service.status === 'COMPLETED' && (isClient || isAdmin) && (
                          service.hasReview ? (
                            <span className="review-done-pill">✓ Avis publié</span>
                          ) : (
                            <button
                              type="button"
                              className="boost-btn"
                              onClick={() => navigate('detail', service.id)}
                            >
                              ⭐ Laisser un avis
                            </button>
                          )
                        )}

                        {(isPublisher || isAdmin) && (service.photoUrls?.length || 0) < userMaxPhotos && (
                          <label className="add-photo-inline-btn">
                            📷 + Photos ({service.photoUrls?.length || 0}/{userMaxPhotos})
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
      {renderDemoCheckoutModal()}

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
