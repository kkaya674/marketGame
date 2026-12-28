/**
 * marketGame — SPA controller (hash routing, API orchestration, event delegation).
 * Entry module loaded from index.html as <script type="module" src="./app.js">.
 */

import { api, ApiError, setAuthToken, setUnauthorizedHandler } from './static/api.js';
import {
  state,
  SESSION_KEY,
  SORT_VALUES,
  MAX_BID_BLOCKS,
  createGameState,
  createLobbyState,
  createBidForm,
  createBulkBidState,
  createAuthState,
  createJoinForm,
  resetBidForm,
  setByPath,
  clearSessionState,
} from './static/state.js';
import {
  authView,
  lobbyView,
  gameView,
  bulkRowState,
  bulkRowPatch,
  bulkFooterPatch,
} from './static/views.js';
import {
  toast,
  retranslateToasts,
  openHelp,
  openConfirm,
  closeModal,
  isModalOpen,
  setModalBusy,
  setModalError,
  runModalConfirm,
  handleModalKeydown,
  prefersReducedMotion,
} from './static/ui.js';
import {
  esc,
  parseLocaleNumber,
  num,
  hourLabel,
  formatNumber,
  pad2,
  HOURS,
  REGISTER_ROLE_VALUES,
  JOIN_ROLE_VALUES,
  genStatusTone,
  genStatusKey,
  eventTypeLabel,
} from './static/format.js';
import {
  t,
  getLang,
  setLang,
  initLang,
  translateEventDescription,
  localizeMessage,
} from './static/i18n.js';
import { icon } from './static/icons.js';

const POLL_INTERVAL_MS = 15000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

let currentRouteKey = '';
let gameSeq = 0;
let lobbySeq = 0;
let leaderboardSeq = 0;
let pollTimer = null;
let routing = false;

/* ------------------------------------------------------------------ */
/* Session                                                             */
/* ------------------------------------------------------------------ */

function restoreSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.access_token === 'string' && parsed.access_token && parsed.user && typeof parsed.user === 'object') {
      state.session = {
        access_token: parsed.access_token,
        token_type: parsed.token_type || 'bearer',
        user: parsed.user,
      };
      state.user = parsed.user;
      setAuthToken(parsed.access_token);
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch (_err) {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (_err2) {
      /* storage unavailable — stay logged out */
    }
  }
}

function persistSession() {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(state.session));
  } catch (_err) {
    /* storage may be full or disabled; the in-memory session still works */
  }
}

function clearStoredSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch (_err) {
    /* ignore */
  }
  setAuthToken(null);
}

function invalidateInFlight() {
  gameSeq += 1;
  lobbySeq += 1;
  leaderboardSeq += 1;
}

function isAuthError(err) {
  return err instanceof ApiError && err.status === 401;
}

/**
 * Convert a thrown error into a deferred, re-translatable message for state:
 *  - `{ raw }` — a raw server `detail` (translated at render when known, else verbatim)
 *  - `{ key, params }` — a dictionary reference (client-side / synthetic errors)
 * Views resolve these with localizeMessage() (and t() resolves them inside
 * params), so switching language re-translates validation and known backend
 * errors instantly — including nested ones like "Registration failed: …".
 */
function errorMessage(err, fallbackKey) {
  if (err instanceof ApiError) {
    if (err.rawDetail) return { raw: err.rawDetail };
    if (err.key) return err.params ? { key: err.key, params: err.params } : { key: err.key };
  }
  return { key: fallbackKey || 'error.unexpected' };
}

function handleUnauthorized(tokenUsed) {
  if (!state.session) return;
  // Ignore 401s that belong to a previous session (e.g. a stale parallel request).
  if (tokenUsed && tokenUsed !== state.session.access_token) return;
  expireSession();
}

function expireSession() {
  if (!state.session) return;
  const r = state.route;
  const returnHash = r.name === 'game' && r.id ? `#/game/${r.id}` : r.name === 'lobby' ? '#/lobby' : null;
  stopPolling();
  invalidateInFlight();
  closeModal(true);
  clearStoredSession();
  clearSessionState();
  invalidateInFlight();
  currentRouteKey = '';
  state.redirectAfterAuth = returnHash;
  toast({ key: 'toast.sessionExpired' }, 'error');
  navigate('/login', { replace: true });
}

function doLogout() {
  if (!state.session) return;
  stopPolling();
  invalidateInFlight();
  closeModal(true);
  clearStoredSession();
  clearSessionState();
  state.redirectAfterAuth = null;
  currentRouteKey = '';
  toast({ key: 'toast.loggedOut' }, 'info');
  navigate('/login', { replace: true });
}

async function verifySession() {
  const tokenAtStart = state.session && state.session.access_token;
  if (!tokenAtStart) return;
  try {
    const user = await api.me();
    if (!state.session || state.session.access_token !== tokenAtStart) return;
    if (user && typeof user === 'object' && user.id !== undefined) {
      state.session.user = { ...state.session.user, ...user };
      state.user = state.session.user;
      persistSession();
      if (state.route.name === 'lobby' || state.route.name === 'game') renderApp();
    }
  } catch (_err) {
    // 401 is handled globally by handleUnauthorized(); network errors are non-fatal.
  }
}

/* ------------------------------------------------------------------ */
/* Routing                                                             */
/* ------------------------------------------------------------------ */

function parseHashString(raw) {
  if (!raw || raw === '#' || raw === '#/') return { name: 'lobby' };
  if (!raw.startsWith('#/')) return { name: 'unknown' };
  let path = raw.slice(2);
  if (path.endsWith('/')) path = path.slice(0, -1);
  if (path === '' || path === 'lobby') return { name: 'lobby' };
  if (path === 'login') return { name: 'login' };
  if (path === 'register') return { name: 'register' };
  const m = /^game\/(\d+)$/.exec(path);
  if (m) return { name: 'game', id: Number(m[1]) };
  return { name: 'unknown' };
}

function parseHash() {
  return parseHashString(window.location.hash || '');
}

function routeToHash(r) {
  if (r.name === 'login') return '#/login';
  if (r.name === 'register') return '#/register';
  if (r.name === 'game' && r.id) return `#/game/${r.id}`;
  return '#/lobby';
}

function navigateHash(hash, { replace = false } = {}) {
  if (window.location.hash === hash) {
    handleRoute();
    return;
  }
  if (replace) {
    try {
      history.replaceState(null, '', hash);
    } catch (_err) {
      window.location.hash = hash;
      return;
    }
    handleRoute();
  } else {
    window.location.hash = hash;
  }
}

function navigate(path, opts) {
  navigateHash(`#${path}`, opts);
}

function handleRoute() {
  if (routing) return;
  routing = true;
  try {
    let r = parseHash();
    const authed = !!state.session;
    let redirectTarget = null;

    if (!authed) {
      if (r.name === 'login' || r.name === 'register') {
        // public auth screens
      } else {
        if (r.name === 'game' && r.id) state.redirectAfterAuth = `#/game/${r.id}`;
        else if (r.name === 'lobby') state.redirectAfterAuth = '#/lobby';
        r = { name: 'login' };
        redirectTarget = '#/login';
      }
    } else if (r.name === 'login' || r.name === 'register' || r.name === 'unknown') {
      // Unknown routes and auth screens fall back to the lobby (or the page the
      // user was trying to reach before logging in).
      let target = state.redirectAfterAuth || '#/lobby';
      state.redirectAfterAuth = null;
      let parsed = parseHashString(target);
      if (parsed.name === 'login' || parsed.name === 'register' || parsed.name === 'unknown') parsed = { name: 'lobby' };
      r = parsed;
      redirectTarget = routeToHash(parsed);
    } else {
      state.redirectAfterAuth = null;
    }

    if (redirectTarget) {
      try {
        history.replaceState(null, '', redirectTarget);
      } catch (_err) {
        /* ignore — URL only */
      }
    }

    const key = routeToHash(r);
    const changed = key !== currentRouteKey;
    currentRouteKey = key;
    state.route = r;
    if (changed) window.scrollTo(0, 0);
    onRouteEnter(r, changed);
  } finally {
    routing = false;
  }
}

function onRouteEnter(r) {
  stopPolling();
  if (r.name === 'login' || r.name === 'register') {
    state.auth.login.serverError = '';
    state.auth.register.serverError = '';
    state.auth.login.pending = false;
    state.auth.register.pending = false;
    renderApp();
    focusMain();
    return;
  }
  if (!state.session) {
    renderApp();
    return;
  }
  if (r.name === 'lobby') {
    renderApp();
    loadLobby({ silent: state.lobby.loaded });
    focusMain();
    startPolling();
  } else if (r.name === 'game') {
    if (state.game.id !== r.id) {
      state.game = createGameState(r.id);
      state.bidForm = createBidForm();
      state.bulkBid = createBulkBidState();
      state.joinForm = null;
    }
    renderApp();
    loadGame(r.id, { silent: !!state.game.data });
    focusMain();
    startPolling();
  }
}

function focusMain() {
  window.requestAnimationFrame(() => {
    const main = document.getElementById('main-content');
    if (main && typeof main.focus === 'function') {
      try {
        main.focus({ preventScroll: true });
      } catch (_err) {
        /* ignore */
      }
    }
  });
}

/* ------------------------------------------------------------------ */
/* Polling (every ~15s while the tab is visible)                       */
/* ------------------------------------------------------------------ */

function startPolling() {
  stopPolling();
  pollTimer = window.setInterval(pollTick, POLL_INTERVAL_MS);
}

function stopPolling() {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

function isTypingInApp() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return false;
  const app = document.getElementById('app');
  return !!(app && app.contains(el));
}

function pollTick() {
  if (document.visibilityState !== 'visible') return;
  if (isModalOpen()) return;
  if (isTypingInApp()) return;
  if (!state.session) return;
  const r = state.route;
  if (r.name === 'game') {
    const g = state.game;
    if (g.id !== r.id || g.loading || g.refreshing || !g.data) return;
    if (state.bidForm.pending || state.bulkBid.pending) return;
    const age = g.lastUpdated ? Date.now() - g.lastUpdated.getTime() : Infinity;
    if (age < 8000) return;
    loadGame(r.id, { silent: true, quiet: true });
  } else if (r.name === 'lobby') {
    const l = state.lobby;
    if (l.loading || l.refreshing || l.create.pending) return;
    if (l.error && !l.loaded) return;
    const age = l.lastUpdated ? Date.now() - l.lastUpdated.getTime() : Infinity;
    if (age < 8000) return;
    loadLobby({ silent: true, quiet: true });
  }
}

function handleVisibility() {
  if (document.visibilityState === 'visible') pollTick();
}

/* ------------------------------------------------------------------ */
/* Rendering + focus preservation across full re-renders               */
/* ------------------------------------------------------------------ */

function captureFocus(root) {
  const el = document.activeElement;
  if (!el || !root.contains(el) || !el.id) return null;
  let selection = null;
  try {
    if (typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
      selection = [el.selectionStart, el.selectionEnd];
    }
  } catch (_err) {
    selection = null;
  }
  return { id: el.id, selection };
}

function restoreFocus(info) {
  if (!info) return;
  const el = document.getElementById(info.id);
  if (!el || typeof el.focus !== 'function') return;
  try {
    el.focus({ preventScroll: true });
    if (info.selection && typeof el.setSelectionRange === 'function') {
      el.setSelectionRange(info.selection[0], info.selection[1]);
    }
  } catch (_err) {
    /* element type may not support selection; ignore */
  }
}

function pageTitle() {
  const r = state.route;
  if (r.name === 'game' && state.game.data) {
    const d = state.game.data;
    return t('meta.title.game', {
      name: d.name || t('lobby.untitled'),
      turn: d.current_turn,
      max: d.max_turns,
    });
  }
  if (r.name === 'game') return t('meta.title.gameLoading');
  if (r.name === 'lobby' && state.session) return t('meta.title.lobby');
  if (r.name === 'register') return t('meta.title.register');
  return t('meta.title.login');
}

/**
 * Localize the static shell that lives outside #app in index.html:
 * <html lang>, <meta name="description">, skip link, boot splash text and the
 * toast region's accessible name. Called at boot, on every render and on
 * language switch.
 */
function applyChrome() {
  try {
    if (document.documentElement) document.documentElement.setAttribute('lang', getLang());
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', t('meta.description'));
    const skip = document.querySelector('[data-action="skip-to-main"]');
    if (skip) skip.textContent = t('a11y.skipToMain');
    const bootSub = document.querySelector('.boot-sub');
    if (bootSub) bootSub.textContent = t('boot.loading');
    const toastRegion = document.getElementById('toast-region');
    if (toastRegion) toastRegion.setAttribute('aria-label', t('a11y.toasts'));
  } catch (_err) {
    /* purely cosmetic — never block rendering */
  }
}

/**
 * Switch the UI language instantly: persist to localStorage, update <html lang>
 * and document.title, then re-render the whole tree from state (no reload, no
 * lost form values). Focus returns to the pressed language button by id.
 */
function switchLanguage(lang) {
  if (!['tr', 'en'].includes(lang)) return;
  if (getLang() === lang) return;
  setLang(lang);
  applyChrome();
  renderApp();
  // Toasts live outside #app, so refresh their text explicitly.
  retranslateToasts();
}

function renderApp() {
  const app = document.getElementById('app');
  if (!app) return;
  applyChrome();
  const focusInfo = captureFocus(app);
  let html = '';
  const r = state.route;
  if (!state.session) {
    html = authView();
  } else if (r.name === 'lobby') {
    html = lobbyView();
  } else if (r.name === 'game') {
    html = gameView();
  }
  app.innerHTML = html;
  restoreFocus(focusInfo);
  if (state.focusAfterRender) {
    const id = state.focusAfterRender;
    state.focusAfterRender = null;
    const el = document.getElementById(id);
    if (el && typeof el.focus === 'function') {
      try {
        el.focus({ preventScroll: false });
        if (el.tagName === 'INPUT' && el.type === 'text' && typeof el.select === 'function') el.select();
      } catch (_err) {
        /* ignore */
      }
    }
  }
  document.title = pageTitle();
}

/* ------------------------------------------------------------------ */
/* Auth actions                                                        */
/* ------------------------------------------------------------------ */

/* Validation errors are stored as deferred dictionary references `{ key }` so they
   re-translate instantly when the language is switched. */

function validateLoginForm(f) {
  const errors = {};
  if (!f.username.trim()) errors.username = { key: 'v.login.usernameRequired' };
  if (!f.password) errors.password = { key: 'v.login.passwordRequired' };
  return errors;
}

function validateRegisterForm(f) {
  const errors = {};
  const username = f.username.trim();
  if (!username) errors.username = { key: 'v.register.usernameRequired' };
  else if (username.length < 3 || username.length > 32) errors.username = { key: 'v.register.usernameLength' };
  else if (/\s/.test(username)) errors.username = { key: 'v.register.usernameSpaces' };
  const email = f.email.trim();
  if (!email) errors.email = { key: 'v.register.emailRequired' };
  else if (email.length > 120 || !EMAIL_RE.test(email)) errors.email = { key: 'v.register.emailInvalid' };
  if (!f.password) errors.password = { key: 'v.register.passwordRequired' };
  else if (f.password.length < 6) errors.password = { key: 'v.register.passwordMin' };
  else if (f.password.length > 72) errors.password = { key: 'v.register.passwordMax' };
  if (!REGISTER_ROLE_VALUES.includes(f.role)) errors.role = { key: 'v.roleInvalid' };
  return errors;
}

function focusFirst(ids) {
  for (const id of ids) {
    if (!id) continue;
    const el = document.getElementById(id);
    if (el && !el.disabled && typeof el.focus === 'function') {
      try {
        el.focus({ preventScroll: false });
      } catch (_err) {
        /* ignore */
      }
      return;
    }
  }
}

function finishAuth(res, toastKey) {
  const user = res && res.user && typeof res.user === 'object' ? res.user : null;
  if (!res || !res.access_token || !user) {
    throw new ApiError(t('err.auth.badResponse'), 0, null, null, 'err.auth.badResponse');
  }
  invalidateInFlight();
  state.session = { access_token: res.access_token, token_type: res.token_type || 'bearer', user };
  state.user = user;
  setAuthToken(res.access_token);
  persistSession();
  state.auth = createAuthState();
  state.lobby = createLobbyState();
  state.game = createGameState(null);
  state.bidForm = createBidForm();
  state.bulkBid = createBulkBidState();
  state.joinForm = null;
  let target = state.redirectAfterAuth || '#/lobby';
  if (!/^#\/(lobby|game\/\d+)$/.test(target)) target = '#/lobby';
  state.redirectAfterAuth = null;
  toast({ key: toastKey, params: { username: user.username || { key: 'nav.userDefault' } } }, 'success');
  currentRouteKey = '';
  navigateHash(target, { replace: true });
}

async function submitLogin() {
  const f = state.auth.login;
  if (f.pending) return;
  f.errors = validateLoginForm(f);
  f.serverError = '';
  if (Object.keys(f.errors).length) {
    renderApp();
    focusFirst(['login-username', 'login-password'].filter((id) => f.errors[id === 'login-username' ? 'username' : 'password']));
    return;
  }
  f.pending = true;
  renderApp();
  try {
    const res = await api.login(f.username.trim(), f.password);
    finishAuth(res, 'toast.loginSuccess');
  } catch (err) {
    f.pending = false;
    if (err instanceof ApiError && err.status === 401) f.serverError = { key: 'err.login.badCreds' };
    else f.serverError = errorMessage(err, 'err.login.failed');
    renderApp();
    focusFirst(['login-password']);
  }
}

async function submitRegister() {
  const f = state.auth.register;
  if (f.pending) return;
  f.errors = validateRegisterForm(f);
  f.serverError = '';
  if (Object.keys(f.errors).length) {
    renderApp();
    focusFirst(
      ['username', 'email', 'password', 'role'].map((k) => (f.errors[k] ? `register-${k}` : null))
    );
    return;
  }
  f.pending = true;
  renderApp();
  try {
    const res = await api.register({
      username: f.username.trim(),
      email: f.email.trim(),
      password: f.password,
      role: f.role,
    });
    finishAuth(res, 'toast.registerSuccess');
  } catch (err) {
    f.pending = false;
    if (isAuthError(err)) {
      // Defensive: register shouldn't return 401, treat as server error instead of expiring.
      f.serverError = errorMessage(err, 'err.register.fallback');
    } else {
      f.serverError = {
        key: 'err.register.failed',
        params: { error: errorMessage(err, 'err.register.checkInfo') },
      };
    }
    renderApp();
  }
}

/* ------------------------------------------------------------------ */
/* Lobby actions                                                       */
/* ------------------------------------------------------------------ */

async function loadLobby({ silent = false, quiet = false } = {}) {
  const seq = ++lobbySeq;
  const l = state.lobby;
  if (!l.loaded) l.loading = true;
  else l.refreshing = true;
  l.error = null;
  if (!quiet) renderApp();
  try {
    const games = await api.listGames();
    if (seq !== lobbySeq) return;
    l.games = Array.isArray(games) ? games : [];
    l.loaded = true;
    l.error = null;
    l.lastUpdated = new Date();
  } catch (err) {
    if (seq !== lobbySeq) return;
    if (isAuthError(err)) return;
    l.error = errorMessage(err, 'err.lobby.load');
  } finally {
    if (seq === lobbySeq) {
      l.loading = false;
      l.refreshing = false;
      if (state.route.name === 'lobby' && state.session) renderApp();
    }
  }
}

async function submitCreateGame() {
  const f = state.lobby.create;
  if (f.pending) return;
  const errors = {};
  const name = f.name.trim();
  if (!name) errors.name = { key: 'v.create.nameRequired' };
  else if (name.length < 2) errors.name = { key: 'v.create.nameMin' };
  else if (name.length > 80) errors.name = { key: 'v.create.nameMax' };
  const turnsRaw = String(f.max_turns).trim();
  let maxTurns = 24;
  if (turnsRaw === '') {
    maxTurns = 24; // contract default
  } else if (!/^\d+$/.test(turnsRaw)) {
    errors.max_turns = { key: 'v.create.turnsInteger' };
  } else {
    maxTurns = Number(turnsRaw);
    if (maxTurns < 1 || maxTurns > 100) errors.max_turns = { key: 'v.create.turnsRange' };
  }
  f.errors = errors;
  f.serverError = '';
  if (Object.keys(errors).length) {
    renderApp();
    focusFirst([errors.name ? 'create-name' : null, errors.max_turns ? 'create-max-turns' : null]);
    return;
  }
  f.pending = true;
  renderApp();
  try {
    const game = await api.createGame({ name, max_turns: maxTurns });
    if (!game || game.id === undefined || game.id === null) {
      throw new ApiError(t('err.create.failed'), 0, null, null, 'err.create.failed');
    }
    f.pending = false;
    f.name = '';
    f.max_turns = '24';
    f.errors = {};
    f.serverError = '';
    toast({ key: 'toast.gameCreated', params: { name: game.name || name } }, 'success');
    navigate(`/game/${game.id}`);
  } catch (err) {
    f.pending = false;
    if (isAuthError(err)) return;
    f.serverError = errorMessage(err, 'err.create.failed');
    renderApp();
  }
}

function focusCreateName() {
  const el = document.getElementById('create-name');
  if (!el) return;
  try {
    el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
  } catch (_err) {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Game loading                                                        */
/* ------------------------------------------------------------------ */

function stillOnGame(gameId) {
  return state.route.name === 'game' && state.game.id === gameId && !!state.session;
}

function ensureBidFormDefaults() {
  const g = state.game;
  const bf = state.bidForm;
  const gens = Array.isArray(g.generators) ? g.generators : [];
  const exists = gens.some((x) => Number(x.id) === Number(bf.generatorId));
  if (!exists) {
    const preferred = gens.find((x) => genStatusTone(x.status) === 'online') || gens[0] || null;
    bf.generatorId = preferred ? preferred.id : null;
  }
  const hour = Number(bf.deliveryHour);
  if (!Number.isInteger(hour) || hour < 1 || hour > 24) bf.deliveryHour = 1;
  if (!Array.isArray(bf.blocks) || !bf.blocks.length) bf.blocks = [{ quantity_mw: '', price_eur_per_mwh: '' }];
}

async function loadGame(gameId, { silent = false, quiet = false } = {}) {
  const seq = ++gameSeq;
  const g = state.game;
  if (g.id !== gameId || !state.session) return;
  if (!g.data) g.loading = true;
  g.refreshing = true;
  g.error = null;
  if (!quiet) renderApp();

  const sortAtStart = g.sortBy;
  const gameReq = api.getGame(gameId);
  // Avoid unhandled rejections for the parallel requests while the critical request settles.
  const safe = (p) => p.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
  const [gameRes, playersRes, myPlayerRes, statsRes, lbRes] = await Promise.all([
    safe(gameReq),
    safe(api.getPlayers(gameId)),
    safe(api.getMyPlayer(gameId)),
    safe(api.getSystemStats(gameId)),
    safe(api.getLeaderboard(gameId, sortAtStart)),
  ]);
  if (seq !== gameSeq) return;
  if (!state.session || state.route.name !== 'game' || state.game.id !== gameId) return;

  // Critical: game detail
  if (!gameRes.ok) {
    const err = gameRes.error;
    if (isAuthError(err)) return;
    g.loading = false;
    g.refreshing = false;
    g.error = errorMessage(err, 'err.game.load');
    renderApp();
    return;
  }
  const game = gameRes.value && typeof gameRes.value === 'object' ? gameRes.value : null;
  if (!game) {
    g.loading = false;
    g.refreshing = false;
    g.error = { key: 'err.game.unreadable' };
    renderApp();
    return;
  }
  g.data = game;

  // Players (fallback to game.players on failure)
  if (playersRes.ok && Array.isArray(playersRes.value)) {
    g.players = playersRes.value;
    g.playersError = null;
  } else {
    g.players = Array.isArray(game.players) ? game.players : g.players;
    g.playersError = !playersRes.ok && !isAuthError(playersRes.error)
      ? errorMessage(playersRes.error, 'err.players.load')
      : null;
  }

  // My player / portfolio (404 = not joined, not an error)
  let joined = false;
  if (myPlayerRes.ok && myPlayerRes.value && typeof myPlayerRes.value === 'object') {
    const payload = myPlayerRes.value;
    g.myPlayer = payload.player || null;
    g.generators = Array.isArray(payload.generators) ? payload.generators : [];
    g.myPlayerError = null;
    joined = !!g.myPlayer;
  } else if (!myPlayerRes.ok && myPlayerRes.error instanceof ApiError && myPlayerRes.error.status === 404) {
    g.myPlayer = null;
    g.generators = [];
    g.myPlayerError = null;
    joined = false;
  } else {
    if (!myPlayerRes.ok && isAuthError(myPlayerRes.error)) return;
    g.generators = [];
    g.myPlayer = null;
    g.myPlayerError = errorMessage(!myPlayerRes.ok ? myPlayerRes.error : null, 'err.myPlayer.load');
    joined = false;
  }
  g.joined = joined;
  g.myPlayerLoaded = true;

  // Analytics (non-critical)
  if (statsRes.ok && statsRes.value) {
    g.stats = statsRes.value;
    g.statsError = null;
  } else if (!statsRes.ok && !isAuthError(statsRes.error)) {
    g.statsError = errorMessage(statsRes.error, 'err.stats.load');
  }

  if (sortAtStart === g.sortBy) {
    if (lbRes.ok && lbRes.value) {
      g.leaderboard = lbRes.value;
      g.leaderboardError = null;
    } else if (!lbRes.ok && !isAuthError(lbRes.error)) {
      g.leaderboardError = errorMessage(lbRes.error, 'err.lb.load');
    }
  }

  // Phase 2 — data that depends on game state / membership / last processed turn
  const lpRaw = num(game.last_processed_turn);
  const hasTurn = lpRaw !== null && lpRaw > 0;
  const lp = hasTurn ? lpRaw : null;
  const tasks = [];
  const pushTask = (key, promise) => {
    tasks.push(safe(promise).then((res) => [key, res]));
  };
  if (joined) {
    pushTask('bids', api.listBids(gameId, 'active'));
    pushTask('bidsAll', api.listBids(gameId, 'all'));
    pushTask('performance', api.getPlayerPerformance(gameId));
  }
  if (hasTurn) {
    pushTask('results', api.getResults(gameId, lp));
    pushTask('events', api.getEvents(gameId, lp));
    pushTask('priceHistory', api.getPriceHistory(gameId, 10));
  }
  const phase2 = tasks.length ? Object.fromEntries(await Promise.all(tasks)) : {};
  if (seq !== gameSeq) return;
  if (!state.session || state.route.name !== 'game' || state.game.id !== gameId) return;

  const errMsg = (entry, fallback) => {
    if (!entry || entry.ok) return null;
    if (isAuthError(entry.error)) return null;
    return errorMessage(entry.error, fallback);
  };

  if (joined) {
    const b = phase2.bids;
    if (b && b.ok && Array.isArray(b.value)) {
      g.bids = b.value.filter((x) => x && x.status === 'active');
      g.bidsError = null;
    } else {
      g.bids = [];
      g.bidsError = errMsg(b, 'err.bids.load');
    }
    const all = phase2.bidsAll;
    if (all && all.ok && Array.isArray(all.value)) {
      g.bidsAll = all.value;
      g.bidsAllError = null;
    } else {
      g.bidsAll = [];
      g.bidsAllError = errMsg(all, 'err.bidsAll.load');
    }
    const perf = phase2.performance;
    if (perf && perf.ok) {
      g.performance = perf.value || null;
      g.performanceError = null;
    } else {
      g.performance = null;
      g.performanceError = errMsg(perf, 'err.perf.load');
    }
    const bf = state.bidForm;
    if (bf.editingBidId !== null && !g.bids.some((x) => Number(x.id) === Number(bf.editingBidId))) {
      // The bid being edited was filled, replaced or cancelled elsewhere.
      bf.editingBidId = null;
      bf.editingHour = null;
      bf.editingGenName = '';
      bf.editingGenDefault = false;
      bf.attempted = false;
      bf.errors = makeBidErrors(bf.blocks.length);
    }
  } else {
    g.bids = [];
    g.bidsAll = [];
    g.bidsError = null;
    g.bidsAllError = null;
    g.performance = null;
    g.performanceError = null;
  }

  if (hasTurn) {
    const r = phase2.results;
    if (r && r.ok && r.value && typeof r.value === 'object') {
      g.results = r.value;
      g.resultsError = null;
    } else {
      g.results = null;
      g.resultsError = errMsg(r, 'err.results.load');
    }
    const ev = phase2.events;
    if (ev && ev.ok && Array.isArray(ev.value)) {
      g.events = ev.value;
      g.eventsError = null;
    } else {
      g.events = [];
      g.eventsError = errMsg(ev, 'err.events.load');
    }
    const ph = phase2.priceHistory;
    if (ph && ph.ok && ph.value && typeof ph.value === 'object') {
      g.priceHistory = ph.value;
      g.priceHistoryError = null;
    } else {
      g.priceHistory = null;
      g.priceHistoryError = errMsg(ph, 'err.ph.load');
    }
  } else {
    g.results = null;
    g.resultsError = null;
    g.events = [];
    g.eventsError = null;
    g.priceHistory = null;
    g.priceHistoryError = null;
  }

  // Join form lifecycle
  if (game.status === 'setup' && !joined) {
    if (!state.joinForm) state.joinForm = createJoinForm();
  } else {
    state.joinForm = null;
  }

  ensureBidFormDefaults();
  // Reconcile the Daily Table baseline from fresh g.bids: untouched rows refresh,
  // rows the user has typed into keep their drafts during silent refreshes.
  syncBulkBidBaseline();
  g.loading = false;
  g.refreshing = false;
  g.error = null;
  g.lastUpdated = new Date();
  if (state.route.name === 'game' && state.game.id === gameId) renderApp();

  // The user changed the leaderboard sort while this refresh was in flight.
  if (sortAtStart !== g.sortBy) refreshLeaderboard();
}

function refreshGame() {
  const g = state.game;
  if (!g.id || state.route.name !== 'game' || g.refreshing) return;
  loadGame(g.id, { silent: !!g.data });
}

async function refreshLeaderboard() {
  const g = state.game;
  if (!g.id || state.route.name !== 'game') return;
  if (!SORT_VALUES.includes(g.sortBy)) g.sortBy = 'cash_balance';
  const seq = ++leaderboardSeq;
  const sortBy = g.sortBy;
  g.leaderboardError = null;
  renderApp();
  try {
    const lb = await api.getLeaderboard(g.id, sortBy);
    if (seq !== leaderboardSeq) return;
    if (state.game.id !== g.id) return;
    if (g.sortBy !== sortBy) return; // a newer selection owns the request
    g.leaderboard = lb && typeof lb === 'object' ? lb : { data: [], sort_by: sortBy };
    g.leaderboardError = null;
  } catch (err) {
    if (seq !== leaderboardSeq) return;
    if (isAuthError(err)) return;
    g.leaderboardError = errorMessage(err, 'err.lb.load');
  }
  if (state.route.name === 'game' && state.game.id === g.id) renderApp();
}

/* ------------------------------------------------------------------ */
/* Join / start / advance                                              */
/* ------------------------------------------------------------------ */

async function submitJoinGame() {
  const g = state.game;
  const d = g.data;
  if (!d) return;
  if (!state.joinForm) state.joinForm = createJoinForm();
  const f = state.joinForm;
  if (f.pending) return;
  const errors = {};
  const company = f.company_name.trim();
  if (!company) errors.company_name = { key: 'v.join.companyRequired' };
  else if (company.length < 2) errors.company_name = { key: 'v.join.companyMin' };
  else if (company.length > 60) errors.company_name = { key: 'v.join.companyMax' };
  if (!JOIN_ROLE_VALUES.includes(f.role)) errors.role = { key: 'v.roleInvalid' };
  f.errors = errors;
  f.serverError = '';
  if (Object.keys(errors).length) {
    renderApp();
    focusFirst([errors.company_name ? 'join-company' : null, errors.role ? 'join-role' : null]);
    return;
  }
  f.pending = true;
  renderApp();
  try {
    const player = await api.joinGame(d.id, { company_name: company, role: f.role });
    state.joinForm = null;
    toast({ key: 'toast.joined', params: { company: player && player.company_name ? player.company_name : company } }, 'success');
    startPolling();
    if (stillOnGame(d.id)) await loadGame(d.id, { silent: true });
  } catch (err) {
    if (state.joinForm) {
      state.joinForm.pending = false;
      if (!isAuthError(err)) state.joinForm.serverError = errorMessage(err, 'err.join.failed');
    }
    if (isAuthError(err)) return;
    renderApp();
  }
}

function confirmStartGame() {
  const g = state.game;
  const d = g.data;
  if (!d || d.status !== 'setup') return;
  const players = g.players.length ? g.players : (Array.isArray(d.players) ? d.players : []);
  const humans = players.filter((p) => p && !p.is_ai).length;
  const willAddAi = humans === 1;
  const aiLine = willAddAi
    ? esc(t('confirm.start.li2Ai'))
    : esc(t('confirm.start.li2Multi', { count: humans }));
  openConfirm({
    title: t('confirm.start.title'),
    iconName: 'play',
    tone: 'primary',
    confirmLabel: t('master.startBtn'),
    bodyHtml: `<p><strong>${esc(d.name || t('lobby.untitled'))}</strong> ${esc(t('confirm.start.bodyPre'))} <strong>${esc(t('confirm.start.bodyTurn'))}</strong> ${esc(t('confirm.start.bodyPost'))}</p>
      <ul class="confirm-list">
        <li>${esc(t('confirm.start.li1'))}</li>
        <li>${aiLine}</li>
        <li>${esc(t('confirm.start.li3'))}</li>
      </ul>`,
    onConfirm: async () => {
      setModalBusy(true, t('confirm.start.busy'));
      try {
        const res = await api.startGame(d.id);
        closeModal(true);
        resetBidForm(state.bidForm, { keepContext: true });
        const aiAdded = res && Number(res.ai_players_added) > 0 ? Number(res.ai_players_added) : 0;
        toast(aiAdded > 0 ? { key: 'toast.startAi', params: { count: aiAdded } } : { key: 'toast.startNoAi' }, 'success');
        if (stillOnGame(g.id)) await loadGame(g.id, { silent: true });
      } catch (err) {
        if (isAuthError(err)) return;
        setModalError(errorMessage(err, 'err.start.failed'));
      }
    },
  });
}

function confirmAdvanceTurn() {
  const g = state.game;
  const d = g.data;
  if (!d || d.status !== 'in_progress') return;
  const turn = Number(d.current_turn);
  const maxTurns = Number(d.max_turns);
  const isLast = turn >= maxTurns;
  const nextTurnLine = isLast
    ? esc(t('confirm.advance.liLast'))
    : `${esc(t('confirm.advance.liNext', { turn: turn + 1 }))}`;
  openConfirm({
    title: t('confirm.advance.title', { turn }),
    iconName: 'step',
    tone: 'primary',
    confirmLabel: isLast ? t('confirm.advance.confirmLast') : t('confirm.advance.confirm'),
    bodyHtml: `<p><strong>${esc(t('unit.turn', { turn }))}</strong> ${esc(t('confirm.advance.bodyPre'))}</p>
      <ul class="confirm-list">
        <li>${nextTurnLine}</li>
        <li>${esc(t('confirm.advance.liIrreversible'))}</li>
      </ul>`,
    onConfirm: async () => {
      setModalBusy(true, t('confirm.advance.busy'));
      try {
        const res = await api.advanceTurn(d.id);
        closeModal(true);
        resetBidForm(state.bidForm, { keepContext: true });
        const processed = res && res.processed_turn !== undefined ? res.processed_turn : turn;
        // Composite summaries are built from several dictionary pieces; evaluate the
        // closures at render time so a language switch refreshes their wording too.
        toast(() => {
          const parts = [t('toast.turnProcessed', { turn: processed })];
          if (res && Number.isFinite(Number(res.market_results_count))) {
            parts.push(t('toast.resultsCount', { count: Number(res.market_results_count) }));
          }
          if (res && Array.isArray(res.events) && res.events.length) {
            parts.push(t('toast.eventsCount', { count: res.events.length }));
          }
          const finalStatus = res && res.status ? res.status : (isLast ? 'completed' : 'in_progress');
          const tail = finalStatus === 'completed'
            ? t('toast.gameCompletedTail')
            : t('toast.nextTurnTail', { turn: res && res.turn !== undefined ? res.turn : turn + 1 });
          return `${parts.join(' · ')}. ${tail}`;
        }, 'success');
        const evs = res && Array.isArray(res.events) ? res.events : [];
        if (evs.length) {
          const first = evs[0] || {};
          toast(() => {
            const description = first.description
              ? translateEventDescription(first.description, first.event_type)
              : (first.event_type ? eventTypeLabel(first.event_type) : '');
            return t('toast.turnEvent', { turn: processed, description: description || t('toast.turnEventFallback') });
          }, 'info');
        }
        if (stillOnGame(g.id)) await loadGame(g.id, { silent: true });
      } catch (err) {
        if (isAuthError(err)) return;
        setModalError(errorMessage(err, 'err.advance.failed'));
      }
    },
  });
}

/* ------------------------------------------------------------------ */
/* Bidding                                                             */
/* ------------------------------------------------------------------ */

function makeBidErrors(n) {
  return {
    generator: '',
    form: '',
    blocks: Array.from({ length: Math.max(0, n) }, () => ({ quantity_mw: '', price_eur_per_mwh: '' })),
  };
}

function validateBidForm() {
  const g = state.game;
  const d = g.data;
  const bf = state.bidForm;
  const gens = Array.isArray(g.generators) ? g.generators : [];
  const blocks = Array.isArray(bf.blocks) ? bf.blocks : [];
  const errors = makeBidErrors(blocks.length);
  const gen = gens.find((x) => Number(x.id) === Number(bf.generatorId)) || null;

  if (!gen) {
    errors.generator = { key: 'v.bid.generatorInvalid' };
  } else if (genStatusTone(gen.status) !== 'online') {
    // Deferred status label: resolved (and lowercased) at render time in the active language.
    errors.generator = {
      key: 'v.bid.generatorOffline',
      params: { status: { key: genStatusKey(gen.status), lower: true } },
    };
  }

  const hour = Number(bf.deliveryHour);
  if (!Number.isInteger(hour) || hour < 1 || hour > 24) errors.form = { key: 'v.bid.hourRange' };
  if (blocks.length < 1 || blocks.length > MAX_BID_BLOCKS) {
    errors.form = { key: 'v.bid.blockCount', params: { max: MAX_BID_BLOCKS } };
  }

  const parsed = [];
  let total = 0;
  let anyBad = false;
  let prevPrice = null;
  blocks.forEach((b, i) => {
    const qty = parseLocaleNumber(b.quantity_mw);
    const price = parseLocaleNumber(b.price_eur_per_mwh);
    const e = errors.blocks[i];
    if (qty === null) {
      e.quantity_mw = { key: 'v.bid.qtyInvalid' };
      anyBad = true;
    } else if (qty < 1) {
      e.quantity_mw = { key: 'v.bid.qtyMin' };
      anyBad = true;
    } else if (qty > 100000) {
      e.quantity_mw = { key: 'v.bid.qtyMax' };
      anyBad = true;
    }
    if (price === null) {
      e.price_eur_per_mwh = { key: 'v.bid.priceInvalid' };
      anyBad = true;
    } else if (price < 0 || price > 500) {
      e.price_eur_per_mwh = { key: 'v.bid.priceRange' };
      anyBad = true;
    } else if (prevPrice !== null && price <= prevPrice) {
      e.price_eur_per_mwh = { key: 'v.bid.priceAscending', params: { prev: { num: prevPrice, digits: 2 } } };
      anyBad = true;
    }
    if (price !== null) prevPrice = price;
    if (qty !== null) total += qty;
    parsed.push({ quantity_mw: qty, price_eur_per_mwh: price });
  });

  const cap = gen ? num(gen.capacity_mw) : null;
  if (gen && cap !== null && total > cap + 1e-9) {
    errors.form = {
      key: 'v.bid.totalOverCapacity',
      params: { total: { num: total, digits: 1 }, cap: { num: cap, digits: 0 } },
    };
  }

  const valid = !!gen && !errors.generator && !errors.form && !anyBad;
  const payload = valid
    ? {
        game_id: d.id,
        generator_id: Number(gen.id),
        market_type: 'day_ahead',
        delivery_hour: hour,
        blocks: parsed.map((p) => ({ quantity_mw: p.quantity_mw, price_eur_per_mwh: p.price_eur_per_mwh })),
      }
    : null;
  bf.errors = errors;
  return { valid, errors, payload };
}

function bidErrorFocusIds(errors) {
  const ids = [];
  if (errors.generator) ids.push('bid-generator');
  let hasBlock = false;
  (errors.blocks || []).forEach((e, i) => {
    if (e.quantity_mw) {
      ids.push(`bid-block-${i}-qty`);
      hasBlock = true;
    }
    if (e.price_eur_per_mwh) {
      ids.push(`bid-block-${i}-price`);
      hasBlock = true;
    }
  });
  if (errors.form && !hasBlock) ids.push('bid-block-0-qty');
  return ids;
}

async function submitBid() {
  const g = state.game;
  const d = g.data;
  const bf = state.bidForm;
  if (!d || bf.pending) return;
  if (d.status !== 'in_progress') {
    toast(d.status === 'completed' ? { key: 'toast.bidLockedDone' } : { key: 'toast.bidLockedSetup' }, 'warn');
    return;
  }
  if (!g.joined) return;
  bf.attempted = true;
  bf.generalError = '';
  const wasEditing = bf.editingBidId !== null;
  const editingId = bf.editingBidId;
  const { valid, errors, payload } = validateBidForm();
  if (!valid) {
    renderApp();
    focusFirst(bidErrorFocusIds(errors));
    return;
  }
  bf.pending = true;
  renderApp();
  try {
    const saved = wasEditing ? await api.patchBid(editingId, payload) : await api.submitBid(payload);
    const hour = saved && saved.delivery_hour !== undefined ? saved.delivery_hour : payload.delivery_hour;
    const genObj = (state.game.generators || []).find((x) => Number(x.id) === payload.generator_id);
    const genName = (saved && saved.generator_name) || (genObj && genObj.name) || '';
    bf.pending = false;
    resetBidForm(bf, { keepContext: true });
    toast(
      () => t(wasEditing ? 'toast.bidUpdated' : 'toast.bidSaved', { hour: hourLabel(hour), gen: genName || t('gen.defaultName') }),
      'success'
    );
    if (stillOnGame(g.id)) await loadGame(g.id, { silent: true });
  } catch (err) {
    bf.pending = false;
    if (isAuthError(err)) return;
    const base = errorMessage(err, 'err.bid.submitFailed');
    if (bf.editingBidId !== null && err instanceof ApiError && (err.status === 400 || err.status === 404)) {
      bf.generalError = { key: 'err.bid.editStaleCombo', params: { error: base } };
    } else {
      bf.generalError = base;
    }
    renderApp();
  }
}

function onBidHour(hour) {
  if (!Number.isInteger(hour) || hour < 1 || hour > 24) return;
  const bf = state.bidForm;
  bf.deliveryHour = hour;
  if (bf.attempted) validateBidForm();
  renderApp();
  const btn = document.getElementById(`hour-btn-${hour}`);
  if (btn) {
    try {
      btn.focus({ preventScroll: true });
    } catch (_err) {
      /* ignore */
    }
  }
}

function onBidAddBlock() {
  const bf = state.bidForm;
  if (bf.blocks.length >= MAX_BID_BLOCKS) {
    toast({ key: 'toast.maxBlocks', params: { max: MAX_BID_BLOCKS } }, 'warn');
    return;
  }
  bf.blocks.push({ quantity_mw: '', price_eur_per_mwh: '' });
  if (bf.attempted) validateBidForm();
  state.focusAfterRender = `bid-block-${bf.blocks.length - 1}-qty`;
  renderApp();
}

function onBidRemoveBlock(index) {
  const bf = state.bidForm;
  if (!Number.isInteger(index) || bf.blocks.length <= 1 || index < 0 || index >= bf.blocks.length) return;
  bf.blocks.splice(index, 1);
  if (bf.attempted) validateBidForm();
  const nextIndex = Math.min(index, bf.blocks.length - 1);
  state.focusAfterRender = `bid-block-${nextIndex}-qty`;
  renderApp();
}

/**
 * Expand a finite number into a plain decimal literal — never exponent notation.
 * Tiny legal prices such as 1e-7 serialize as "0.0000001" so they survive the
 * bid input round-trip and are accepted by parseLocaleNumber.
 */
function numberToPlainDecimal(value) {
  let s = String(value);
  if (!/[eE]/.test(s)) return s;
  const negative = s.startsWith('-');
  if (negative || s.startsWith('+')) s = s.slice(1);
  const [mantissa, expRaw] = s.toLowerCase().split('e');
  const exp = Number(expRaw);
  const dot = mantissa.indexOf('.');
  const digits = mantissa.replace('.', '');
  const intLen = (dot === -1 ? mantissa.length : dot) + exp;
  let out;
  if (intLen <= 0) out = '0.' + '0'.repeat(-intLen) + digits;
  else if (intLen >= digits.length) out = digits + '0'.repeat(intLen - digits.length);
  else out = digits.slice(0, intLen) + '.' + digits.slice(intLen);
  out = out.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return (negative ? '-' : '') + out;
}

/**
 * Serialize a number for a bid input using the active locale's decimal mark ("," for TR,
 * "." for EN). Both are accepted by parseLocaleNumber in either language.
 * Precision-preserving and exponent-free: no rounding, so prefilled/saved rows compare
 * equal to their baseline and are never rewritten with rounded or scientific values
 * (bulk contract §2.3 / §2.6).
 */
function numberToBidInput(value) {
  const n = num(value);
  if (n === null) return '';
  const sep = getLang() === 'tr' ? ',' : '.';
  return numberToPlainDecimal(n).replace('.', sep);
}

/**
 * Apply an Edit action from the bid book to the single-hour form. Callers must
 * have already resolved any unsaved Daily Table drafts for another generator;
 * once a cross-generator edit is confirmed, the old generator's drafts are
 * discarded here so leftover rows cannot trigger phantom confirmations later.
 * Same-generator edits keep the table drafts untouched.
 */
function applyBidEdit(bid, genName, blocks) {
  if (normGenId(bid.generator_id) !== normGenId(state.bulkBid.generatorId)) {
    discardBulkDrafts();
  }
  const bf = state.bidForm;
  bf.editingBidId = bid.id;
  // Keep raw values; the banner formats hour + fallback name at render time so it follows language switches.
  bf.editingHour = num(bid.delivery_hour);
  bf.editingGenName = genName;
  bf.editingGenDefault = !genName;
  bf.generatorId = bid.generator_id;
  bf.deliveryHour = num(bid.delivery_hour) ?? 1;
  bf.blocks = blocks.map((b) => ({
    quantity_mw: numberToBidInput(b.quantity_mw),
    price_eur_per_mwh: numberToBidInput(b.price_eur_per_mwh),
  }));
  bf.attempted = false;
  bf.errors = makeBidErrors(bf.blocks.length);
  bf.generalError = '';
  bf.pending = false;
  // Editing happens in the single-hour form; leave the Daily Table so the form is visible.
  state.bulkBid.mode = 'single';
  state.focusAfterRender = 'bid-block-0-qty';
  renderApp();
  const card = document.querySelector('.bid-form-card');
  if (card && typeof card.scrollIntoView === 'function') {
    card.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  }
}

/** Edit a bid in the single-hour form; never silently discard unsaved table drafts of another generator. */
function onBidEdit(bidId) {
  const g = state.game;
  const bf = state.bidForm;
  if (!g.data || g.data.status !== 'in_progress') {
    toast({ key: 'toast.bidEditOnlyInProgress' }, 'warn');
    return;
  }
  const bid = (g.bids || []).find((b) => Number(b.id) === Number(bidId));
  if (!bid) {
    toast({ key: 'toast.bidNotFound' }, 'error');
    return;
  }
  const genName = bid.generator_name || ((g.generators || []).find((x) => Number(x.id) === Number(bid.generator_id)) || {}).name || '';
  const blocks = Array.isArray(bid.blocks) && bid.blocks.length ? bid.blocks.slice(0, MAX_BID_BLOCKS) : [{ quantity_mw: '', price_eur_per_mwh: '' }];

  const bulk = state.bulkBid;
  const tableGen = bulk.generatorId !== null ? normGenId(bulk.generatorId) : normGenId(bf.generatorId);
  if (hasBulkDrafts(bulk) && normGenId(bid.generator_id) !== tableGen) {
    openConfirm({
      title: t('confirm.bulkGenSwitch.title'),
      tone: 'danger',
      iconName: 'alert',
      confirmLabel: t('confirm.bulkGenSwitch.confirm'),
      cancelLabel: t('common.cancel'),
      bodyHtml: `<p>${esc(t('confirm.bulkGenEdit.body'))}</p>`,
      onConfirm: async () => {
        closeModal(true);
        applyBidEdit(bid, genName, blocks);
      },
    });
    return;
  }
  applyBidEdit(bid, genName, blocks);
}

function onBidCancelEdit() {
  resetBidForm(state.bidForm, { keepContext: true });
  renderApp();
}

function onBidReset() {
  resetBidForm(state.bidForm, { keepContext: true });
  renderApp();
}

function confirmCancelBid(bidId) {
  const g = state.game;
  const d = g.data;
  if (!d || d.status !== 'in_progress') return;
  const bid = (g.bids || []).find((b) => Number(b.id) === Number(bidId));
  if (!bid) {
    toast({ key: 'toast.bidNotFound' }, 'error');
    return;
  }
  const genName = bid.generator_name || ((g.generators || []).find((x) => Number(x.id) === Number(bid.generator_id)) || {}).name || '';
  const blocks = Array.isArray(bid.blocks) ? bid.blocks : [];
  const total = blocks.reduce((s, b) => s + (num(b && b.quantity_mw) ?? 0), 0);
  openConfirm({
    title: t('confirm.cancelBid.title'),
    tone: 'danger',
    iconName: 'trash',
    confirmLabel: t('confirm.cancelBid.confirm'),
    cancelLabel: t('common.cancel'),
    bodyHtml: `<p><strong>${esc(hourLabel(bid.delivery_hour))} · ${esc(genName || t('gen.defaultName'))}</strong> ${esc(t('confirm.cancelBid.body'))}</p>
      <ul class="confirm-list">
        <li>${esc(t('confirm.cancelBid.total'))} <strong class="mono">${esc(formatNumber(total, 0))} MW</strong></li>
        <li>${esc(t('confirm.cancelBid.blocks'))} <strong class="mono">${esc(String(blocks.length))}</strong></li>
      </ul>
      <p class="muted">${esc(t('confirm.cancelBid.note'))}</p>`,
    onConfirm: async () => {
      setModalBusy(true, t('confirm.cancelBid.busy'));
      try {
        await api.deleteBid(bid.id);
        closeModal(true);
        const bf = state.bidForm;
        if (bf.editingBidId !== null && Number(bf.editingBidId) === Number(bid.id)) resetBidForm(bf, { keepContext: true });
        toast(
          () => t('toast.bidCancelled', { hour: hourLabel(bid.delivery_hour), gen: genName || t('gen.defaultName') }),
          'success'
        );
        if (stillOnGame(g.id)) await loadGame(g.id, { silent: true });
      } catch (err) {
        if (isAuthError(err)) return;
        setModalError(errorMessage(err, 'err.bid.cancelFailed'));
      }
    },
  });
}

/* ------------------------------------------------------------------ */
/* Bulk bidding — Excel-like 24-hour Daily Table (TES-80, spec TES-83) */
/* ------------------------------------------------------------------ */

const BULK_QTY_MAX = 100000;

/** True on fine pointers (mouse/trackpad) — only then clear actions hand focus back to a cell. */
function bulkFinePointer() {
  try {
    return !(typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
  } catch (_err) {
    return true;
  }
}

/** Announce a message through the table's polite live region (#bulk-live). */
function announceBulk(message) {
  const text = localizeMessage(message);
  if (!text) return;
  window.requestAnimationFrame(() => {
    const el = document.getElementById('bulk-live');
    if (el) el.textContent = text;
  });
}

function normGenId(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function bulkSelectedGen() {
  const gens = Array.isArray(state.game.generators) ? state.game.generators : [];
  return gens.find((x) => Number(x.id) === Number(state.bidForm.generatorId)) || null;
}

/** Same generator rules as the single-hour form (selected + online). */
function bulkGeneratorError(gen) {
  if (!gen) return { key: 'v.bid.generatorInvalid' };
  if (genStatusTone(gen.status) !== 'online') {
    return { key: 'v.bid.generatorOffline', params: { status: { key: genStatusKey(gen.status), lower: true } } };
  }
  return null;
}

/**
 * Validate all 24 rows + generator, store deferred errors on state.bulkBid and
 * build the POST /market/bids/bulk payload from the baseline diff:
 *  - rows: new / changed / replaced-complete rows (one block each)
 *  - cancel_hours: single-block baseline rows the user emptied completely
 *  - partial rows, untouched multi-block rows and unchanged prefilled rows are never sent
 */
function validateBulkBid() {
  const g = state.game;
  const d = g.data;
  const bulk = state.bulkBid;
  const gen = bulkSelectedGen();
  const cap = gen ? num(gen.capacity_mw) : null;
  const avail = gen ? (num(gen.capacity_mw) ?? 0) * (num(gen.availability) ?? 0) : null;
  const errors = {};
  let errorCells = 0;

  for (const h of HOURS) {
    const row = bulk.rows[h] || { quantity_mw: '', price_eur_per_mwh: '' };
    const qRaw = String(row.quantity_mw ?? '').trim();
    const pRaw = String(row.price_eur_per_mwh ?? '').trim();
    const e = { quantity_mw: null, price_eur_per_mwh: null, warn: false };
    const qEmpty = qRaw === '';
    const pEmpty = pRaw === '';
    if (!qEmpty || !pEmpty) {
      let qty = null;
      let price = null;
      if (!qEmpty) {
        qty = parseLocaleNumber(qRaw);
        if (qty === null) e.quantity_mw = { key: 'v.bulk.qtyInvalid' };
        else if (qty < 1) e.quantity_mw = { key: 'v.bulk.qtyMin' };
        else if (qty > BULK_QTY_MAX) e.quantity_mw = { key: 'v.bulk.qtyMax', params: { max: { num: BULK_QTY_MAX, digits: 0 } } };
        else if (cap !== null && qty > cap + 1e-9) {
          e.quantity_mw = { key: 'v.bulk.qtyOverCap', params: { cap: { num: cap, digits: 0 } } };
        }
      } else {
        // Partial row: flag the empty counterpart so the user sees where to type.
        e.quantity_mw = { key: 'v.bulk.needQty' };
      }
      if (!pEmpty) {
        price = parseLocaleNumber(pRaw);
        if (price === null) e.price_eur_per_mwh = { key: 'v.bulk.priceInvalid' };
        else if (price < 0 || price > 500) e.price_eur_per_mwh = { key: 'v.bulk.priceRange' };
      } else {
        e.price_eur_per_mwh = { key: 'v.bulk.needPrice' };
      }
      // Soft amber warning (still valid): above capacity x availability.
      if (!e.quantity_mw && !e.price_eur_per_mwh && qty !== null && avail !== null && qty > avail + 1e-9) {
        e.warn = true;
      }
    }
    if (e.quantity_mw) errorCells += 1;
    if (e.price_eur_per_mwh) errorCells += 1;
    errors[h] = e;
  }

  const genErr = bulkGeneratorError(gen);
  bulk.errors = errors;
  bulk.generatorError = genErr;

  const rows = [];
  const cancelHours = [];
  for (const h of HOURS) {
    const st = bulkRowState(bulk, h);
    if (st === 'new' || st === 'changed' || st === 'replaced') {
      const qty = parseLocaleNumber(bulk.rows[h].quantity_mw);
      const price = parseLocaleNumber(bulk.rows[h].price_eur_per_mwh);
      if (qty !== null && price !== null) {
        rows.push({ delivery_hour: h, blocks: [{ quantity_mw: qty, price_eur_per_mwh: price }] });
      }
    } else if (st === 'cleared') {
      cancelHours.push(h);
    }
  }

  const valid = !genErr && errorCells === 0;
  const hasChanges = rows.length > 0 || cancelHours.length > 0;
  const payload = valid && hasChanges && d && gen
    ? {
        game_id: d.id,
        generator_id: Number(gen.id),
        market_type: 'day_ahead',
        rows,
        cancel_hours: cancelHours,
      }
    : null;
  return { valid, errors, generatorError: genErr, errorCells, rows, cancelHours, payload };
}

/** Focus order for invalid save attempts: generator first, then cells in DOM order (hour asc, qty before price). */
function bulkErrorFocusIds(result) {
  const ids = [];
  if (result.generatorError) ids.push('bid-generator');
  for (const h of HOURS) {
    const e = result.errors[h] || {};
    if (e.quantity_mw) ids.push(`bulk-qty-${h}`);
    if (e.price_eur_per_mwh) ids.push(`bulk-price-${h}`);
  }
  return ids;
}

/** Server snapshot per hour for the selected generator from g.bids (active day_ahead bids). */
function bulkBaselineFromServer(genId) {
  const g = state.game;
  const map = {};
  for (const h of HOURS) map[h] = { kind: 'none', bidId: null, blockCount: 0 };
  if (genId === null || !g.joined) return map;
  const latest = new Map();
  for (const b of Array.isArray(g.bids) ? g.bids : []) {
    if (!b || Number(b.generator_id) !== Number(genId)) continue;
    if ((b.market_type || 'day_ahead') !== 'day_ahead') continue;
    if (b.status && b.status !== 'active') continue;
    const h = num(b.delivery_hour);
    if (!Number.isInteger(h) || h < 1 || h > 24) continue;
    const prev = latest.get(h);
    if (!prev || (num(b.id) ?? 0) > (num(prev.id) ?? 0)) latest.set(h, b);
  }
  for (const h of HOURS) {
    const bid = latest.get(h);
    if (!bid) continue;
    const blocks = Array.isArray(bid.blocks) ? bid.blocks : [];
    if (blocks.length === 1) {
      const q = num(blocks[0] && blocks[0].quantity_mw);
      const p = num(blocks[0] && blocks[0].price_eur_per_mwh);
      if (q !== null && p !== null) {
        map[h] = { kind: 'single', bidId: bid.id, blockCount: 1, quantity_mw: q, price_eur_per_mwh: p };
        continue;
      }
    }
    map[h] = {
      kind: 'multi',
      bidId: bid.id,
      blockCount: blocks.length,
      total_mw: blocks.reduce((s, x) => s + (num(x && x.quantity_mw) ?? 0), 0),
    };
  }
  return map;
}

function bulkBaselineEqual(a, b) {
  if (!a || !b) return false;
  if (a.kind !== b.kind) return false;
  if (a.kind === 'none') return true;
  if (a.kind === 'single') {
    const aq = num(a.quantity_mw);
    const bq = num(b.quantity_mw);
    const ap = num(a.price_eur_per_mwh);
    const bp = num(b.price_eur_per_mwh);
    return (
      normGenId(a.bidId) === normGenId(b.bidId) &&
      aq !== null && bq !== null && Math.abs(aq - bq) < 1e-9 &&
      ap !== null && bp !== null && Math.abs(ap - bp) < 1e-9
    );
  }
  return normGenId(a.bidId) === normGenId(b.bidId) && Number(a.blockCount) === Number(b.blockCount);
}

function applyBulkBaselineRow(bulk, h, base, overwriteRow) {
  bulk.baseline[h] = base;
  if (!overwriteRow) return;
  bulk.rows[h] = base.kind === 'single'
    ? { quantity_mw: numberToBidInput(base.quantity_mw), price_eur_per_mwh: numberToBidInput(base.price_eur_per_mwh) }
    : { quantity_mw: '', price_eur_per_mwh: '' };
}

/**
 * Reconcile the table with g.bids. First bind / generator switch (re)prefills
 * every row (single → inputs, multi → blank + "Çok bloklu", none → blank). Later
 * syncs update clean rows from server data and never overwrite a row the user
 * has typed into (`touched`).
 */
function syncBulkBidBaseline() {
  const g = state.game;
  const bulk = state.bulkBid;
  if (!bulk || !g.data) return;
  const key = normGenId(state.bidForm.generatorId);
  const server = bulkBaselineFromServer(key);
  const rebind = !bulk.bound || normGenId(bulk.generatorId) !== key;
  if (rebind) {
    for (const h of HOURS) {
      applyBulkBaselineRow(bulk, h, server[h], true);
      bulk.touched[h] = false;
      bulk.blurred[h] = false;
    }
    bulk.generatorId = key;
    bulk.bound = true;
    bulk.attempted = false;
    bulk.generalError = null;
    bulk.activeCell = null;
  } else {
    for (const h of HOURS) {
      if (bulkBaselineEqual(bulk.baseline[h], server[h])) continue;
      const overwrite = !bulk.touched[h];
      applyBulkBaselineRow(bulk, h, server[h], overwrite);
      if (overwrite) bulk.blurred[h] = false;
    }
  }
  validateBulkBid();
}

/** Drop all table drafts/baseline so the next sync binds the (new) generator cleanly. */
function discardBulkDrafts() {
  const bulk = state.bulkBid;
  for (const h of HOURS) {
    bulk.rows[h] = { quantity_mw: '', price_eur_per_mwh: '' };
    bulk.baseline[h] = { kind: 'none', bidId: null, blockCount: 0 };
    bulk.touched[h] = false;
    bulk.blurred[h] = false;
  }
  bulk.attempted = false;
  bulk.generalError = null;
  bulk.bound = false;
  bulk.generatorId = null;
  bulk.activeCell = null;
}

function hasBulkDrafts(bulk) {
  for (const h of HOURS) {
    const st = bulkRowState(bulk, h);
    if (st === 'new' || st === 'changed' || st === 'replaced' || st === 'partial' || st === 'cleared') return true;
  }
  return false;
}

/** Generator select change: confirm before discarding table drafts (in either mode), then rebind baseline. */
function onBidGeneratorChange(rawValue) {
  if (state.bulkBid.pending) return;
  const bf = state.bidForm;
  const bulk = state.bulkBid;
  const next = normGenId(rawValue);
  const prev = normGenId(bf.generatorId);
  if (next === prev) return;

  const apply = () => {
    bf.generatorId = next;
    if (bulk.bound || bulk.generatorId !== null) discardBulkDrafts();
    syncBulkBidBaseline();
    if (bf.attempted) validateBidForm();
    validateBulkBid();
    renderApp();
  };

  if (hasBulkDrafts(bulk)) {
    // Keep the select showing the still-active generator while the dialog is open.
    const sel = document.getElementById('bid-generator');
    if (sel) sel.value = prev === null ? '' : String(prev);
    openConfirm({
      title: t('confirm.bulkGenSwitch.title'),
      tone: 'danger',
      iconName: 'alert',
      confirmLabel: t('confirm.bulkGenSwitch.confirm'),
      cancelLabel: t('common.cancel'),
      bodyHtml: `<p>${esc(t('confirm.bulkGenSwitch.body'))}</p>`,
      onConfirm: async () => {
        closeModal(true);
        apply();
      },
    });
    return;
  }
  apply();
}

function switchBidMode(mode) {
  if (mode !== 'single' && mode !== 'table') return;
  const bulk = state.bulkBid;
  if (bulk.mode === mode) return;
  if (bulk.pending) return;
  bulk.mode = mode;
  if (mode === 'table') syncBulkBidBaseline();
  state.focusAfterRender = `bid-tab-${mode}`;
  renderApp();
}

/** In-place DOM refresh for typing/blur/focus (no full re-render → focus and caret stay put). */
function refreshBulkDom() {
  if (state.route.name !== 'game' || !state.bulkBid || state.bulkBid.mode !== 'table') return;
  const foot = bulkFooterPatch();
  for (const h of HOURS) {
    const p = bulkRowPatch(h);
    const row = document.querySelector(`[data-bulk-row="${h}"]`);
    if (row) {
      row.setAttribute('data-state', p.state);
      const th = row.querySelector('.bulk-hour-cell');
      if (th) {
        if (p.tip) th.setAttribute('title', p.tip);
        else th.removeAttribute('title');
      }
    }
    const slot = document.getElementById(`bulk-row-state-${h}`);
    if (slot) {
      slot.innerHTML = p.stateHtml;
      slot.hidden = !p.stateHtml;
    }
    const qty = document.getElementById(`bulk-qty-${h}`);
    if (qty) {
      if (p.qtyInvalid) qty.setAttribute('aria-invalid', 'true');
      else qty.removeAttribute('aria-invalid');
      if (p.qtyDescribedBy) qty.setAttribute('aria-describedby', p.qtyDescribedBy);
      else qty.removeAttribute('aria-describedby');
    }
    const qtyErr = document.getElementById(`bulk-qty-${h}-err`);
    if (qtyErr) {
      qtyErr.innerHTML = p.qtyErrorHtml;
      qtyErr.hidden = !p.qtyErrorHtml;
    }
    const qtyWarn = document.getElementById(`bulk-qty-${h}-warn`);
    if (qtyWarn) {
      qtyWarn.innerHTML = p.warnHtml;
      qtyWarn.hidden = !p.warnHtml;
    }
    const price = document.getElementById(`bulk-price-${h}`);
    if (price) {
      if (p.priceInvalid) price.setAttribute('aria-invalid', 'true');
      else price.removeAttribute('aria-invalid');
      if (p.priceDescribedBy) price.setAttribute('aria-describedby', p.priceDescribedBy);
      else price.removeAttribute('aria-describedby');
    }
    const priceErr = document.getElementById(`bulk-price-${h}-err`);
    if (priceErr) {
      priceErr.innerHTML = p.priceErrorHtml;
      priceErr.hidden = !p.priceErrorHtml;
    }
    const clearBtn = document.getElementById(`bulk-clear-${h}`);
    if (clearBtn) clearBtn.disabled = p.clearDisabled || foot.toolbarLocked;
  }
  const totals = document.getElementById('bulk-totals');
  if (totals) totals.innerHTML = foot.totalsHtml;
  const changes = document.getElementById('bulk-changes');
  if (changes) changes.innerHTML = foot.changesHtml;
  const errbar = document.getElementById('bulk-errbar');
  if (errbar) errbar.hidden = foot.errbarHidden;
  const errbarText = document.getElementById('bulk-errbar-text');
  if (errbarText) errbarText.textContent = foot.errbarText;
  const save = document.getElementById('bulk-save');
  if (save) {
    save.disabled = foot.saveDisabled;
    save.setAttribute('aria-label', foot.saveAria);
  }
  const saveLabel = document.getElementById('bulk-save-label');
  if (saveLabel) saveLabel.textContent = foot.saveLabel;
  const fillBtn = document.getElementById('bulk-fill-down');
  if (fillBtn) {
    fillBtn.disabled = foot.fillDownDisabled;
    fillBtn.setAttribute('aria-label', foot.fillDownAria);
    fillBtn.setAttribute('title', foot.fillDownAria);
  }
  const clearAll = document.getElementById('bulk-clear-all');
  if (clearAll) clearAll.disabled = foot.clearAllDisabled;
}

/** Cell field ids: data-bulk-field is 'qty' | 'price'. */
function bulkFieldId(hour, field) {
  const h = Math.min(24, Math.max(1, hour));
  return `bulk-${field === 'qty' || field === 'quantity_mw' ? 'qty' : 'price'}-${h}`;
}

function onBulkCellInput(el) {
  const bulk = state.bulkBid;
  if (bulk.pending) return;
  const h = Number(el.getAttribute('data-bulk-hour'));
  const field = el.getAttribute('data-bulk-field');
  if (!Number.isInteger(h) || h < 1 || h > 24) return;
  if (field !== 'qty' && field !== 'price') return;
  if (!bulk.rows[h]) return;
  bulk.rows[h][field === 'qty' ? 'quantity_mw' : 'price_eur_per_mwh'] = el.value;
  bulk.touched[h] = true;
  validateBulkBid();
  refreshBulkDom();
}

/** Leaving a row (focusout) reveals its validation messages before the first save attempt. */
function onBulkFocusOut(event) {
  const el = event.target;
  if (!(el instanceof HTMLElement) || !el.hasAttribute('data-bulk-field')) return;
  const bulk = state.bulkBid;
  if (bulk.pending || bulk.mode !== 'table') return;
  const row = el.closest('[data-bulk-row]');
  const next = event.relatedTarget;
  if (next instanceof Element && row && typeof next.closest === 'function' && next.closest('[data-bulk-row]') === row) return;
  const h = Number(el.getAttribute('data-bulk-hour'));
  if (!Number.isInteger(h) || h < 1 || h > 24) return;
  if (bulk.blurred[h]) return;
  bulk.blurred[h] = true;
  validateBulkBid();
  refreshBulkDom();
}

/**
 * Focusing a grid cell remembers it as the "anchor" (state.bulkBid.activeCell) for the
 * Fill down toolbar button, selects its text so typing overwrites (spec §4.2) and keeps
 * the Fill down button's enabled state / aria-label in sync.
 */
function onBulkCellFocus(event) {
  const el = event.target;
  if (!(el instanceof HTMLElement) || !el.hasAttribute('data-bulk-field')) return;
  const h = Number(el.getAttribute('data-bulk-hour'));
  const field = el.getAttribute('data-bulk-field');
  if (!Number.isInteger(h) || h < 1 || h > 24 || (field !== 'qty' && field !== 'price')) return;
  const bulk = state.bulkBid;
  const prev = bulk.activeCell;
  const changed = !prev || prev.hour !== h || prev.field !== field;
  bulk.activeCell = { hour: h, field };
  if (changed) refreshBulkDom();
  try {
    if (typeof el.select === 'function' && document.activeElement === el) el.select();
  } catch (_err) {
    /* ignore */
  }
}

function moveBulkFocus(hour, field) {
  const el = document.getElementById(bulkFieldId(hour, field));
  if (!el || el.disabled) return;
  try {
    el.focus({ preventScroll: true });
    if (typeof el.select === 'function') el.select();
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  } catch (_err) {
    /* ignore */
  }
}

/**
 * Grid keyboard model (spec §4.2): tablist arrows/Home/End switch mode; ArrowUp/Down and
 * Enter/Shift+Enter move within a column (clamped, text selected); Tab follows native DOM
 * order qty → price → next row; Ctrl/Cmd+D fills down; Ctrl/Cmd+Enter saves. Enter is
 * always prevented inside grid cells so it can never submit the form.
 */
function handleBulkKeydown(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;

  // Mode tablist (APG tabs pattern): Home → first tab (single), End → last tab (table);
  // ArrowLeft/Right move and activate the other tab (wrapping between the two).
  if (target.getAttribute('role') === 'tab' && target.getAttribute('data-action') === 'bulk-mode') {
    const key = event.key;
    if (key === 'ArrowRight' || key === 'ArrowLeft' || key === 'Home' || key === 'End') {
      event.preventDefault();
      const current = target.getAttribute('data-mode') === 'table' ? 'table' : 'single';
      let next;
      if (key === 'Home') next = 'single';
      else if (key === 'End') next = 'table';
      else next = current === 'table' ? 'single' : 'table';
      if (next !== current) switchBidMode(next);
      return true;
    }
    return false;
  }

  const bulk = state.bulkBid;
  const mod = (event.ctrlKey || event.metaKey) && !event.altKey;
  const card = target.closest('.bid-form-card');

  // Ctrl/Cmd+Enter saves from anywhere in the table-mode card (panel, toolbar, ticket, generator).
  if (mod && event.key === 'Enter' && bulk && bulk.mode === 'table' && card) {
    event.preventDefault();
    if (!event.repeat && !bulk.pending) submitBulkBid();
    return true;
  }

  const field = target.getAttribute('data-bulk-field');
  if (!field || (field !== 'qty' && field !== 'price')) return false;
  const h = Number(target.getAttribute('data-bulk-hour'));
  if (!Number.isInteger(h) || h < 1 || h > 24) return false;
  if (event.isComposing || event.keyCode === 229) return false;
  if (bulk.pending) return false;

  // Plain arrows only: modified arrows (selection extension, OS shortcuts) stay native.
  if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    event.preventDefault();
    moveBulkFocus(h + (event.key === 'ArrowDown' ? 1 : -1), field);
    return true;
  }
  if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    moveBulkFocus(h + (event.shiftKey ? -1 : 1), field);
    return true;
  }
  if ((event.key === 'd' || event.key === 'D') && mod && !event.shiftKey) {
    event.preventDefault();
    if (!event.repeat) onBulkFillDown({ fromHour: h, field, focusId: target.id });
    return true;
  }
  return false;
}

/**
 * Fill down: copies the source row's two raw texts into hours h+1..24 (overwriting
 * baselines and untouched multi-block rows, per contract), then validates. Empty source
 * row → warn toast, no change. Overwritten untouched multi-block rows get an extra warn.
 */
function onBulkFillDown({ fromHour = null, field = null, focusId = null } = {}) {
  const g = state.game;
  const d = g.data;
  const bulk = state.bulkBid;
  if (!d || bulk.pending) return;
  if (d.status !== 'in_progress') {
    toast(d.status === 'completed' ? { key: 'toast.bidLockedDone' } : { key: 'toast.bidLockedSetup' }, 'warn');
    return;
  }
  const anchor = bulk.activeCell;
  const h = Number.isInteger(fromHour) ? fromHour : (anchor ? anchor.hour : null);
  if (!Number.isInteger(h) || h < 1 || h > 24) return;
  const src = bulk.rows[h];
  if (!src) return;
  const qRaw = String(src.quantity_mw ?? '').trim();
  const pRaw = String(src.price_eur_per_mwh ?? '').trim();
  if (qRaw === '' && pRaw === '') {
    toast({ key: 'toast.bulkFillEmpty' }, 'warn');
    return;
  }
  if (h >= 24) return;

  let multiOverwritten = 0;
  for (let t = h + 1; t <= 24; t += 1) {
    if (bulkRowState(bulk, t) === 'multi') multiOverwritten += 1;
    bulk.rows[t] = { quantity_mw: src.quantity_mw, price_eur_per_mwh: src.price_eur_per_mwh };
    bulk.touched[t] = true;
    bulk.blurred[t] = true;
  }
  validateBulkBid();
  if (focusId) state.focusAfterRender = focusId;
  else if (field) state.focusAfterRender = bulkFieldId(h, field);
  renderApp();
  toast({ key: 'toast.bulkFilled', params: { hour: pad2(h), from: pad2(h + 1), to: '24' } }, 'info');
  if (multiOverwritten > 0) {
    toast(
      multiOverwritten === 1
        ? { key: 'toast.bulkFillMultiOne' }
        : { key: 'toast.bulkFillMulti', params: { count: multiOverwritten } },
      'warn'
    );
  }
}

function onBulkClearRow(h) {
  const g = state.game;
  const d = g.data;
  const bulk = state.bulkBid;
  if (!d || bulk.pending) return;
  if (d.status !== 'in_progress') {
    toast(d.status === 'completed' ? { key: 'toast.bidLockedDone' } : { key: 'toast.bidLockedSetup' }, 'warn');
    return;
  }
  if (!Number.isInteger(h) || h < 1 || h > 24 || !bulk.rows[h]) return;
  const row = bulk.rows[h];
  if (String(row.quantity_mw ?? '').trim() === '' && String(row.price_eur_per_mwh ?? '').trim() === '') return;
  const hadSingleBaseline = !!(bulk.baseline[h] && bulk.baseline[h].kind === 'single');
  bulk.rows[h] = { quantity_mw: '', price_eur_per_mwh: '' };
  bulk.touched[h] = true;
  bulk.blurred[h] = true;
  validateBulkBid();
  if (bulkFinePointer()) state.focusAfterRender = `bulk-qty-${h}`;
  renderApp();
  announceBulk(
    hadSingleBaseline
      ? { key: 'bulk.clearedRowCancelLive', params: { hour: pad2(h) } }
      : { key: 'bulk.clearedRowLive', params: { hour: pad2(h) } }
  );
}

function confirmBulkClearAll() {
  const g = state.game;
  const d = g.data;
  const bulk = state.bulkBid;
  if (!d || bulk.pending) return;
  if (d.status !== 'in_progress') {
    toast(d.status === 'completed' ? { key: 'toast.bidLockedDone' } : { key: 'toast.bidLockedSetup' }, 'warn');
    return;
  }
  let singles = 0;
  let anyText = false;
  for (const h of HOURS) {
    const r = bulk.rows[h] || { quantity_mw: '', price_eur_per_mwh: '' };
    if (String(r.quantity_mw ?? '').trim() !== '' || String(r.price_eur_per_mwh ?? '').trim() !== '') anyText = true;
    const kind = bulk.baseline[h] && bulk.baseline[h].kind;
    if (kind === 'single') singles += 1;
  }
  if (!anyText && singles === 0) return;

  const doClear = () => {
    for (const h of HOURS) {
      bulk.rows[h] = { quantity_mw: '', price_eur_per_mwh: '' };
      bulk.touched[h] = true;
      bulk.blurred[h] = false;
    }
    bulk.generalError = null;
    validateBulkBid();
    if (bulkFinePointer()) state.focusAfterRender = 'bulk-qty-1';
    renderApp();
    announceBulk({ key: 'bulk.clearedAllLive' });
  };
  const cancelNote = singles > 0
    ? `<p class="muted">${esc(singles === 1 ? t('confirm.bulkClearAll.cancelNoteOne') : t('confirm.bulkClearAll.cancelNote', { count: singles }))}</p>`
    : '';
  openConfirm({
    title: t('confirm.bulkClearAll.title'),
    tone: 'danger',
    iconName: 'trash',
    confirmLabel: t('confirm.bulkClearAll.confirm'),
    cancelLabel: t('common.cancel'),
    bodyHtml: `<p>${esc(t('confirm.bulkClearAll.body'))}</p>${cancelNote}`,
    onConfirm: async () => {
      closeModal(true);
      doClear();
    },
  });
}

/** "Go to first error" in the error strip: reveal all errors and focus the first invalid cell. */
function onBulkFirstError() {
  const bulk = state.bulkBid;
  if (!bulk || bulk.pending) return;
  bulk.attempted = true;
  const res = validateBulkBid();
  refreshBulkDom();
  focusFirst(bulkErrorFocusIds(res));
}

/** Tolerant pasted-hour parser: "1".."24", "01", "1:00", "01:00", "Saat 01", "Hour 7". */
function parsePastedHour(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return null;
  s = s.replace(/:00(?::00)?$/, '').trim();
  const m = /^(?:saat|hour)?\s*0*(\d{1,2})$/i.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 24 ? n : null;
}

/**
 * Parse clipboard text into a grid of trimmed string cells.
 *  - TSV (any tab present) is authoritative.
 *  - Semicolon rows split when every line has one (never a decimal mark).
 *  - Comma rows split only when quote-free, every line has a comma and the same
 *    field count ≥ 2, and the split is not ambiguous with Turkish decimals
 *    (two plain decimal columns like "45,5" fall back to single-column fill).
 *  - Everything else is a single-column vertical fill.
 */
function parseBulkPaste(text) {
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  // Drop Excel's trailing/leading blank separator lines, but keep delimiter-only
  // lines ("\t", ";") — they represent intentionally empty pasted cells.
  const isSeparator = (l) => l.trim() === '' && !l.includes('\t') && !l.includes(';');
  while (lines.length && isSeparator(lines[lines.length - 1])) lines.pop();
  while (lines.length && isSeparator(lines[0])) lines.shift();
  if (!lines.length) return null;
  const hasTab = lines.some((l) => l.includes('\t'));
  if (hasTab) {
    return { grid: lines.map((l) => l.split('\t').map((c) => c.trim())) };
  }
  const allSemi = lines.every((l) => l.includes(';'));
  if (allSemi) {
    return { grid: lines.map((l) => l.split(';').map((c) => c.trim())) };
  }
  if (!/["']/.test(text) && lines.every((l) => l.includes(','))) {
    const split = lines.map((l) => l.split(',').map((c) => c.trim()));
    if (lines.length > 1) {
      const counts = new Set(split.map((r) => r.length));
      const fieldCount = split[0].length;
      const trDecimalRe = /^[+-]?\d+,\d+$/;
      const allTrDecimals = lines.every((l) => trDecimalRe.test(l.trim()));
      const uniform = counts.size === 1 && fieldCount >= 2;
      if (uniform && !(fieldCount === 2 && allTrDecimals)) return { grid: split };
    } else {
      // Single-line comma row: accept only unambiguous splits.
      //  - 3 fields with a valid hour token (hour-first), e.g. "5,45,62" / "Saat 05,45,62";
      //  - 2 fields where at least one is a dot decimal or non-numeric ("45.5,62", "45,62.5", "45,x"),
      //    so the comma cannot be read as a Turkish decimal mark.
      //  - "45,62" stays a single decimal cell.
      const fields = split[0];
      if (fields.length === 3 && parsePastedHour(fields[0]) !== null) return { grid: split };
      if (fields.length === 2) {
        const hasDotDecimal = fields.some((c) => /^[+-]?\d+\.\d+$/.test(c));
        const hasNonNumeric = fields.some((c) => c !== '' && !/^[+-]?\d+(?:[.,]\d+)?$/.test(c));
        if (hasDotDecimal || hasNonNumeric) return { grid: split };
      }
    }
  }
  return { grid: lines.map((l) => [l.trim()]) };
}

/**
 * Paste from Excel / Google Sheets (spec §4.3):
 *  1 col  → focused column, from the focused hour down (clamped at 24)
 *  2 cols → qty + price from the focused hour down, regardless of focused column
 *  3 cols → hour-first; unknown hours skipped (warn); duplicates: last wins
 *  >3 cols → nothing written + warning toast
 * Blank cells overwrite (clear) target cells; raw text never lands in an input.
 */
function onBulkPaste(event) {
  const el = event.target;
  if (!(el instanceof HTMLElement) || !el.hasAttribute('data-bulk-field')) return;
  const bulk = state.bulkBid;
  if (bulk.pending) return;
  const clip = event.clipboardData || window.clipboardData;
  if (!clip || typeof clip.getData !== 'function') return;
  const text = clip.getData('text/plain');
  if (text === null || text === undefined || String(text) === '') return;
  const parsed = parseBulkPaste(String(text));
  if (!parsed || !parsed.grid.length) return;
  event.preventDefault();
  const d = state.game.data;
  if (!d || d.status !== 'in_progress') return;

  const grid = parsed.grid;
  const field = el.getAttribute('data-bulk-field');
  const startHour = Number(el.getAttribute('data-bulk-hour'));
  if (!Number.isInteger(startHour) || startHour < 1 || startHour > 24) return;
  let cols = 0;
  for (const r of grid) cols = Math.max(cols, r.length);
  if (cols > 3) {
    toast({ key: 'toast.bulkPasteTooManyCols' }, 'warn');
    return;
  }

  const writes = [];
  let skipped = 0;
  let trimmed = 0;
  let first = null;
  const rowKey = field === 'qty' ? 'quantity_mw' : 'price_eur_per_mwh';

  if (cols <= 1) {
    grid.forEach((r, i) => {
      const h = startHour + i;
      if (h > 24) {
        trimmed += 1;
        return;
      }
      const w = { hour: h };
      w[rowKey] = r[0] ?? '';
      writes.push(w);
      if (!first) first = { hour: h, field };
    });
  } else if (cols === 2) {
    grid.forEach((r, i) => {
      const h = startHour + i;
      if (h > 24) {
        trimmed += 1;
        return;
      }
      writes.push({ hour: h, quantity_mw: r[0] ?? '', price_eur_per_mwh: r[1] ?? '' });
      if (!first) first = { hour: h, field: 'qty' };
    });
  } else {
    // 3 columns: hour-first; remaining two columns are qty + price.
    for (const r of grid) {
      const h = parsePastedHour(r[0]);
      if (h === null) {
        skipped += 1;
        continue;
      }
      writes.push({ hour: h, quantity_mw: r[1] ?? '', price_eur_per_mwh: r[2] ?? '' });
      if (!first) first = { hour: h, field: 'qty' };
    }
  }

  if (!writes.length) {
    if (skipped > 0) toast({ key: 'toast.bulkPasteBadHour', params: { count: skipped } }, 'warn');
    else if (trimmed > 0) toast({ key: 'toast.bulkPasteOverflow', params: { count: trimmed } }, 'warn');
    return;
  }
  for (const w of writes) {
    if (w.quantity_mw !== undefined) bulk.rows[w.hour].quantity_mw = w.quantity_mw;
    if (w.price_eur_per_mwh !== undefined) bulk.rows[w.hour].price_eur_per_mwh = w.price_eur_per_mwh;
    bulk.touched[w.hour] = true;
    bulk.blurred[w.hour] = true;
  }
  validateBulkBid();
  if (first) state.focusAfterRender = bulkFieldId(first.hour, first.field);
  renderApp();
  const pastedCount = writes.length;
  toast(
    pastedCount === 1 ? { key: 'toast.bulkPastedOne' } : { key: 'toast.bulkPasted', params: { count: pastedCount } },
    'info'
  );
  if (skipped > 0) toast({ key: 'toast.bulkPasteBadHour', params: { count: skipped } }, 'warn');
  if (trimmed > 0) toast({ key: 'toast.bulkPasteOverflow', params: { count: trimmed } }, 'warn');
}

/** After a successful bulk save: baseline becomes the just-saved state, dirty markers clear. */
function applyBulkPayloadToBaseline(payload) {
  const bulk = state.bulkBid;
  for (const h of HOURS) {
    bulk.touched[h] = false;
    bulk.blurred[h] = false;
  }
  for (const r of payload.rows) {
    const h = Number(r.delivery_hour);
    const b = Array.isArray(r.blocks) ? r.blocks[0] : null;
    if (!Number.isInteger(h) || h < 1 || h > 24 || !b) continue;
    const q = num(b.quantity_mw);
    const p = num(b.price_eur_per_mwh);
    if (q === null || p === null) continue;
    bulk.baseline[h] = { kind: 'single', bidId: null, blockCount: 1, quantity_mw: q, price_eur_per_mwh: p };
    bulk.rows[h] = { quantity_mw: numberToBidInput(q), price_eur_per_mwh: numberToBidInput(p) };
  }
  for (const hRaw of payload.cancel_hours) {
    const h = Number(hRaw);
    if (!Number.isInteger(h) || h < 1 || h > 24) continue;
    bulk.baseline[h] = { kind: 'none', bidId: null, blockCount: 0 };
    bulk.rows[h] = { quantity_mw: '', price_eur_per_mwh: '' };
  }
  validateBulkBid();
}

async function submitBulkBid() {
  const g = state.game;
  const d = g.data;
  const bulk = state.bulkBid;
  if (!d || bulk.pending) return;
  if (d.status !== 'in_progress') {
    toast(d.status === 'completed' ? { key: 'toast.bidLockedDone' } : { key: 'toast.bidLockedSetup' }, 'warn');
    return;
  }
  if (!g.joined) return;
  bulk.attempted = true;
  bulk.generalError = null;
  const result = validateBulkBid();
  if (!result.valid) {
    renderApp();
    focusFirst(bulkErrorFocusIds(result));
    return;
  }
  if (!result.payload) {
    refreshBulkDom();
    toast({ key: 'bulk.changesNone' }, 'info');
    return;
  }
  const payload = result.payload;
  bulk.pending = true;
  renderApp();
  try {
    const res = await api.bulkSubmit(payload);
    if (!stillOnGame(g.id)) {
      bulk.pending = false;
      return;
    }
    const savedCount = res && Number.isFinite(Number(res.saved_count)) ? Number(res.saved_count) : payload.rows.length;
    const cancelledCount = res && Number.isFinite(Number(res.cancelled_count)) ? Number(res.cancelled_count) : payload.cancel_hours.length;
    bulk.pending = false;
    bulk.attempted = false;
    bulk.generalError = null;
    applyBulkPayloadToBaseline(payload);
    // Success toast: "24 saat kaydedildi, 2 saat iptal edildi" (parts re-translate on language switch).
    toast(() => {
      const parts = [];
      if (savedCount === 1) parts.push(t('toast.bulkSavedOne'));
      else if (savedCount > 0) parts.push(t('toast.bulkSaved', { count: savedCount }));
      if (cancelledCount === 1) parts.push(t('toast.bulkCancelledOne'));
      else if (cancelledCount > 0) parts.push(t('toast.bulkCancelled', { count: cancelledCount }));
      return parts.join(', ');
    }, 'success');
    // Reload silently: active bids, table baseline and the bid book all refresh; stays in table mode.
    if (stillOnGame(g.id)) await loadGame(g.id, { silent: true });
    else renderApp();
  } catch (err) {
    bulk.pending = false;
    if (isAuthError(err)) return;
    // Preserve all typed values; localized server/client error banner at the top of the form.
    bulk.generalError = errorMessage(err, 'err.bulk.saveFailed');
    renderApp();
    const card = document.querySelector('.bid-form-card');
    if (card && typeof card.scrollIntoView === 'function') {
      try {
        card.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      } catch (_err) {
        /* ignore */
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Section navigation                                                  */
/* ------------------------------------------------------------------ */

function scrollToSection(id) {
  if (!id || !/^section-[a-z]+$/.test(id)) return;
  const el = document.getElementById(id);
  if (!el) return;
  try {
    el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  } catch (_err) {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Event delegation                                                    */
/* ------------------------------------------------------------------ */

function handleClick(event) {
  const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
  if (!target) return;
  const action = target.getAttribute('data-action');
  switch (action) {
    case 'skip-to-main':
      event.preventDefault();
      focusFirst(['main-content']);
      break;
    case 'open-help':
      openHelp();
      break;
    case 'modal-cancel':
      closeModal();
      break;
    case 'modal-backdrop':
      if (event.target === target) closeModal();
      break;
    case 'modal-confirm':
      runModalConfirm();
      break;
    case 'set-lang':
      switchLanguage(target.getAttribute('data-lang'));
      break;
    case 'logout':
      doLogout();
      break;
    case 'refresh-lobby':
      if (state.route.name === 'lobby' && !state.lobby.loading && !state.lobby.refreshing) {
        loadLobby({ silent: state.lobby.loaded });
      }
      break;
    case 'focus-create':
      focusCreateName();
      break;
    case 'refresh-game':
      refreshGame();
      break;
    case 'retry-game':
      if (state.game.id) loadGame(state.game.id, { silent: !!state.game.data });
      break;
    case 'leaderboard-retry':
      refreshLeaderboard();
      break;
    case 'scroll-to':
      scrollToSection(target.getAttribute('data-target'));
      break;
    case 'start-game':
      confirmStartGame();
      break;
    case 'advance-turn':
      confirmAdvanceTurn();
      break;
    case 'bid-hour':
      onBidHour(Number(target.getAttribute('data-hour')));
      break;
    case 'bid-add-block':
      onBidAddBlock();
      break;
    case 'bid-remove-block':
      onBidRemoveBlock(Number(target.getAttribute('data-index')));
      break;
    case 'bid-edit':
      onBidEdit(Number(target.getAttribute('data-bid-id')));
      break;
    case 'bid-cancel-edit':
      onBidCancelEdit();
      break;
    case 'bid-reset':
      onBidReset();
      break;
    case 'bid-cancel':
      confirmCancelBid(Number(target.getAttribute('data-bid-id')));
      break;
    case 'bulk-mode':
      switchBidMode(target.getAttribute('data-mode'));
      break;
    case 'bulk-fill-down':
      onBulkFillDown();
      break;
    case 'bulk-clear-row':
      onBulkClearRow(Number(target.getAttribute('data-hour')));
      break;
    case 'bulk-clear-all':
      confirmBulkClearAll();
      break;
    case 'bulk-save':
      submitBulkBid();
      break;
    case 'bulk-first-error':
      onBulkFirstError();
      break;
    case 'toggle-bid-history':
      state.game.showHistory = !state.game.showHistory;
      renderApp();
      break;
    default:
      break;
  }
}

function handleSubmit(event) {
  const form = event.target instanceof Element ? event.target.closest('form[data-form]') : null;
  if (!form) return;
  event.preventDefault();
  const name = form.getAttribute('data-form');
  switch (name) {
    case 'login':
      submitLogin();
      break;
    case 'register':
      submitRegister();
      break;
    case 'create-game':
      submitCreateGame();
      break;
    case 'join-game':
      submitJoinGame();
      break;
    case 'bid':
      // Shared form: in table mode never save from a submit event — Enter on the shared
      // generator select (implicit submission through the hidden #bid-submit) must not
      // persist the table; only the Save button or Ctrl/Cmd+Enter do (contract §2.5.1).
      if (state.bulkBid && state.bulkBid.mode === 'table') return;
      submitBid();
      break;
    default:
      break;
  }
}

function handleInput(event) {
  const el = event.target;
  if (!(el instanceof HTMLElement)) return;
  if (el.hasAttribute('data-bulk-field')) {
    onBulkCellInput(el);
    return;
  }
  const path = el.getAttribute('data-bind');
  if (!path) return;
  if (el.tagName === 'SELECT') return; // selects are handled on 'change'
  setByPath(state, path, el.value);
  if (el.getAttribute('data-revalidate') === 'bid' && state.bidForm.attempted) {
    validateBidForm();
    renderApp();
  }
}

function handleChange(event) {
  const el = event.target;
  if (!(el instanceof HTMLElement)) return;
  const mode = el.getAttribute('data-change');
  if (mode === 'bid-generator') {
    // Shared generator selector: confirms before discarding Daily Table drafts.
    if (el.tagName === 'SELECT') onBidGeneratorChange(el.value);
    return;
  }
  const path = el.getAttribute('data-bind');
  if (!path) return;
  setByPath(state, path, el.value);
  if (mode === 'rerender') {
    renderApp();
  } else if (mode === 'leaderboard') {
    if (!SORT_VALUES.includes(state.game.sortBy)) state.game.sortBy = 'cash_balance';
    refreshLeaderboard();
  }
}

function handleKeydown(event) {
  if (handleModalKeydown(event)) return;
  handleBulkKeydown(event);
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

function boot() {
  initLang(); // restore saved language (default tr) and sync <html lang>
  applyChrome(); // localize static shell (skip link, splash, toast region, meta)
  setUnauthorizedHandler(handleUnauthorized);
  restoreSession();
  window.addEventListener('hashchange', handleRoute);
  document.addEventListener('click', handleClick);
  document.addEventListener('submit', handleSubmit);
  document.addEventListener('input', handleInput);
  document.addEventListener('change', handleChange);
  document.addEventListener('keydown', handleKeydown);
  document.addEventListener('focusin', onBulkCellFocus);
  document.addEventListener('focusout', onBulkFocusOut);
  document.addEventListener('paste', onBulkPaste);
  document.addEventListener('visibilitychange', handleVisibility);
  handleRoute();
  if (state.session) verifySession();
}

boot();
