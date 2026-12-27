/**
 * marketGame — client-side state. A single mutable store; views read it,
 * app.js mutates it and re-renders. No framework, no build step.
 */

export const SESSION_KEY = 'marketgame.session.v1';

/** Leaderboard sort keys accepted by the API (labels live in the i18n dictionary). */
export const SORT_VALUES = ['cash_balance', 'cumulative_profit', 'market_share'];

export const MAX_BID_BLOCKS = 10;

/** Delivery hours of the bulk bid table (fixed 1..24, mirrors the backend contract). */
export const BULK_HOURS = Array.from({ length: 24 }, (_, i) => i + 1);

function emptyBulkRow() {
  return { quantity_mw: '', price_eur_per_mwh: '' };
}

function emptyBulkBaseline() {
  return { kind: 'none', bidId: null, blockCount: 0 };
}

function emptyBulkRowErrors() {
  return { quantity_mw: null, price_eur_per_mwh: null, warn: false };
}

/**
 * State for the Excel-like "Daily Table" bulk bid mode (TES-80).
 * - `mode`: 'single' (default, existing form) | 'table'
 * - `rows[1..24]`: raw text values ({ quantity_mw, price_eur_per_mwh }); numbers are
 *   parsed with parseLocaleNumber at validation/payload time (comma and dot accepted).
 * - `baseline[1..24]`: server-side active bid snapshot per hour:
 *   `{ kind: 'none' | 'single' | 'multi', bidId, blockCount, quantity_mw?, price_eur_per_mwh? }`
 * - `errors[1..24]`: deferred dictionary refs `{ quantity_mw, price_eur_per_mwh, warn }`
 *   (re-translated at render time).
 * - `touched[1..24]`: the user typed/pasted/cleared this row since the last explicit
 *   rebind; silent refreshes never overwrite touched rows.
 * - `blurred[1..24]`: row was left/blurred; controls when cell errors become visible
 *   before the first save attempt.
 * - `activeCell`: `{ hour, field }` of the last focused grid cell ('qty' | 'price') —
 *   anchors "Fill down" and its aria-label while focus sits on a toolbar button.
 */
export function createBulkBidState() {
  const rows = {};
  const baseline = {};
  const errors = {};
  const touched = {};
  const blurred = {};
  for (const h of BULK_HOURS) {
    rows[h] = emptyBulkRow();
    baseline[h] = emptyBulkBaseline();
    errors[h] = emptyBulkRowErrors();
    touched[h] = false;
    blurred[h] = false;
  }
  return {
    mode: 'single',
    generatorId: null,
    bound: false,
    rows,
    baseline,
    errors,
    touched,
    blurred,
    generatorError: null,
    pending: false,
    generalError: null,
    attempted: false,
    activeCell: null,
  };
}

export function emptyBidErrors() {
  return {
    generator: '',
    form: '',
    blocks: [{ quantity_mw: '', price_eur_per_mwh: '' }],
  };
}

export function createBidForm() {
  return {
    generatorId: null,
    deliveryHour: 1,
    blocks: [{ quantity_mw: '', price_eur_per_mwh: '' }],
    errors: emptyBidErrors(),
    attempted: false,
    pending: false,
    generalError: '',
    editingBidId: null,
    /* Raw values (not a preformatted string) so the banner re-renders in the active language. */
    editingHour: null,
    editingGenName: '',
    editingGenDefault: false,
  };
}

/** Reset editing + blocks but keep the selected generator and hour for quick sequential entry. */
export function resetBidForm(form, { keepContext = true } = {}) {
  form.blocks = [{ quantity_mw: '', price_eur_per_mwh: '' }];
  form.errors = emptyBidErrors();
  form.attempted = false;
  form.generalError = '';
  form.editingBidId = null;
  form.editingHour = null;
  form.editingGenName = '';
  form.editingGenDefault = false;
  form.pending = false;
  if (!keepContext) {
    form.generatorId = null;
    form.deliveryHour = 1;
  }
}

export function createAuthState() {
  return {
    mode: 'login',
    login: {
      username: '',
      password: '',
      errors: {},
      serverError: '',
      pending: false,
    },
    register: {
      username: '',
      email: '',
      password: '',
      role: 'genco',
      errors: {},
      serverError: '',
      pending: false,
    },
  };
}

export function createCreateForm() {
  return { name: '', max_turns: '24', errors: {}, serverError: '', pending: false };
}

export function createLobbyState() {
  return {
    games: [],
    loading: false,
    loaded: false,
    refreshing: false,
    error: null,
    lastUpdated: null,
    create: createCreateForm(),
  };
}

export function createJoinForm() {
  return { company_name: '', role: 'genco', errors: {}, serverError: '', pending: false };
}

export function createGameState(id = null) {
  return {
    id,
    data: null,
    players: [],
    playersError: null,
    myPlayer: null,
    joined: false,
    myPlayerLoaded: false,
    myPlayerError: null,
    generators: [],
    bids: [],
    bidsError: null,
    bidsAll: [],
    bidsAllError: null,
    showHistory: false,
    results: null,
    resultsError: null,
    events: [],
    eventsError: null,
    stats: null,
    statsError: null,
    leaderboard: null,
    leaderboardError: null,
    performance: null,
    performanceError: null,
    priceHistory: null,
    priceHistoryError: null,
    loading: false,
    refreshing: false,
    error: null,
    lastUpdated: null,
    sortBy: 'cash_balance',
  };
}

export const state = {
  session: null, // { access_token, token_type, user }
  user: null,
  route: { name: 'loading' },
  redirectAfterAuth: null,
  auth: createAuthState(),
  lobby: createLobbyState(),
  game: createGameState(null),
  bidForm: createBidForm(),
  bulkBid: createBulkBidState(),
  joinForm: null,
  focusAfterRender: null,
};

/** Clear all per-user data (used on logout / session expiry). */
export function clearSessionState() {
  state.session = null;
  state.user = null;
  state.lobby = createLobbyState();
  state.game = createGameState(null);
  state.bidForm = createBidForm();
  state.bulkBid = createBulkBidState();
  state.joinForm = null;
  state.auth = createAuthState();
  state.focusAfterRender = null;
}

/** Set a value in `obj` by dotted path with numeric array indexes ("bidForm.blocks.0.quantity_mw"). */
export function setByPath(obj, path, value) {
  const parts = path.split('.');
  let target = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    target = target[parts[i]];
    if (target === null || target === undefined) return;
  }
  target[parts[parts.length - 1]] = value;
}
