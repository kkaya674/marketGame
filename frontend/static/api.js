/**
 * marketGame — typed-by-contract API client for the frozen v1 contract.
 * Same-origin relative URLs under /api/v1. See API_CONTRACT.md.
 *
 * Error handling: a server `detail` is kept verbatim in `err.rawDetail` so the
 * UI can translate it at render time (and re-translate on language switch).
 * Synthetic errors (network, missing detail, bad payload) carry an i18n `key`.
 */

import { t, translateError } from './i18n.js';

const API_BASE = '/api/v1';

export class ApiError extends Error {
  /**
   * @param {string} message localized message for logs / ad-hoc display
   * @param {number} status HTTP status (0 = network)
   * @param {*} [detail] raw `detail` payload from the response
   * @param {string|null} [rawDetail] raw server detail string (translated at render)
   * @param {string|null} [key] i18n key for synthetic errors
   * @param {object|null} [params] interpolation params for the i18n key
   */
  constructor(message, status = 0, detail = null, rawDetail = null, key = null, params = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.rawDetail = rawDetail;
    this.key = key;
    this.params = params;
  }
}

let authToken = null;
let unauthorizedHandler = null;

/** Set (or clear with null) the bearer token attached to authenticated requests. */
export function setAuthToken(token) {
  authToken = token || null;
}

/**
 * Register the callback fired when an authenticated request returns 401.
 * The handler receives the token that was used so it can ignore stale responses.
 */
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
}

function buildQuery(query) {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.append(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/** i18n key for a status-only fallback when the server returned no usable `detail`. */
function statusFallbackKey(status) {
  if (status === 400) return 'error.http.400';
  if (status === 401) return 'error.http.401';
  if (status === 403) return 'error.http.403';
  if (status === 404) return 'error.http.404';
  if (status === 409) return 'error.http.409';
  if (status === 422) return 'error.http.422';
  if (status >= 500) return 'error.http.500';
  return 'error.http.generic';
}

/**
 * Extract a readable error from an error response.
 * Server `detail` strings are kept raw (translated at render time so language
 * switching re-translates them); missing/garbled details become a key.
 * @returns {{ raw: string|null, key: string|null, params: object|null }}
 */
function extractDetail(data, status) {
  const detail = data && typeof data === 'object' ? data.detail : null;
  if (typeof detail === 'string' && detail.trim()) {
    return { raw: detail.trim(), key: null, params: null };
  }
  if (Array.isArray(detail) && detail.length) {
    const parts = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const loc = Array.isArray(item.loc) ? item.loc.filter((p) => p !== 'body').join('.') : '';
          const msg = item.msg || item.message || '';
          return loc ? `${loc}: ${msg}` : msg;
        }
        return '';
      })
      .filter(Boolean);
    if (parts.length) return { raw: parts.join(' · '), key: null, params: null };
  }
  const key = statusFallbackKey(status);
  return { raw: null, key, params: key === 'error.http.generic' ? { status } : null };
}

async function request(path, options = {}) {
  const {
    method = 'GET',
    json,
    form,
    query,
    auth = true,
    skipAuthRedirect = false,
  } = options;

  const url = `${API_BASE}${path}${buildQuery(query)}`;
  const headers = { Accept: 'application/json' };
  const tokenUsed = auth ? authToken : null;
  if (tokenUsed) headers.Authorization = `Bearer ${tokenUsed}`;

  let body;
  if (form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(form).toString();
  } else if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch (_networkError) {
    throw new ApiError(t('error.network'), 0, null, null, 'error.network', null);
  }

  let data = null;
  let parseFailed = false;
  try {
    const text = await response.text();
    data = text ? JSON.parse(text) : null;
  } catch (_parseError) {
    parseFailed = true;
  }

  if (response.status === 401 && !skipAuthRedirect && unauthorizedHandler) {
    unauthorizedHandler(tokenUsed);
  }

  if (!response.ok) {
    const ex = extractDetail(data, response.status);
    const message = ex.raw ? translateError(ex.raw) : t(ex.key, ex.params || undefined);
    throw new ApiError(message, response.status, data ? data.detail : null, ex.raw, ex.key, ex.params);
  }
  if (parseFailed) {
    throw new ApiError(t('error.badResponse'), response.status, null, null, 'error.badResponse', null);
  }
  return data;
}

/* ------------------------------------------------------------------ */
/* Endpoint map — every path mirrors API_CONTRACT.md exactly.          */
/* ------------------------------------------------------------------ */

export const api = {
  // Auth
  register: (payload) =>
    request('/auth/register', { method: 'POST', json: payload, auth: false, skipAuthRedirect: true }),
  login: (username, password) =>
    request('/auth/login', {
      method: 'POST',
      form: { username, password },
      auth: false,
      skipAuthRedirect: true,
    }),
  me: () => request('/auth/me'),

  // Games
  listGames: () => request('/games'),
  createGame: (payload) => request('/games/create', { method: 'POST', json: payload }),
  getGame: (gameId) => request(`/games/${encodeURIComponent(gameId)}`),
  getPlayers: (gameId) => request(`/games/${encodeURIComponent(gameId)}/players`),
  joinGame: (gameId, payload) =>
    request(`/games/${encodeURIComponent(gameId)}/join`, { method: 'POST', json: payload }),
  startGame: (gameId) => request(`/games/${encodeURIComponent(gameId)}/start`, { method: 'POST' }),
  advanceTurn: (gameId) =>
    request(`/games/${encodeURIComponent(gameId)}/advance_turn`, { method: 'POST' }),
  getEvents: (gameId, turn) =>
    request(`/games/${encodeURIComponent(gameId)}/events`, { query: { turn } }),
  getMyPlayer: (gameId) => request(`/games/${encodeURIComponent(gameId)}/my-player`),

  // Market
  submitBid: (payload) => request('/market/bids/submit', { method: 'POST', json: payload }),
  bulkSubmit: (payload) => request('/market/bids/bulk', { method: 'POST', json: payload }),
  listBids: (gameId, status = 'active') =>
    request('/market/bids', { query: { game_id: gameId, status } }),
  deleteBid: (bidId) => request(`/market/bids/${encodeURIComponent(bidId)}`, { method: 'DELETE' }),
  patchBid: (bidId, payload) =>
    request(`/market/bids/${encodeURIComponent(bidId)}`, { method: 'PATCH', json: payload }),
  getResults: (gameId, turn) => request('/market/results', { query: { game_id: gameId, turn } }),

  // Analytics
  getSystemStats: (gameId) => request('/analytics/system_stats', { query: { game_id: gameId } }),
  getLeaderboard: (gameId, sortBy) =>
    request('/analytics/leaderboard', { query: { game_id: gameId, sort_by: sortBy } }),
  getPlayerPerformance: (gameId) =>
    request('/analytics/player_performance', { query: { game_id: gameId } }),
  getPriceHistory: (gameId, turnsBack = 10) =>
    request('/analytics/price_history', { query: { game_id: gameId, turns_back: turnsBack } }),
};

export { API_BASE };
