/**
 * marketGame — typed-by-contract API client for the frozen v1 contract.
 * Same-origin relative URLs under /api/v1. See API_CONTRACT.md.
 */

const API_BASE = '/api/v1';

export class ApiError extends Error {
  constructor(message, status = 0, detail = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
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

function extractDetail(data, status) {
  const detail = data && typeof data === 'object' ? data.detail : null;
  if (typeof detail === 'string' && detail.trim()) return detail.trim();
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
    if (parts.length) return parts.join(' · ');
  }
  if (status === 400) return 'İstek geçersiz. Lütfen bilgileri kontrol edin.';
  if (status === 401) return 'Oturum doğrulanamadı. Lütfen tekrar giriş yapın.';
  if (status === 403) return 'Bu işlem için yetkiniz yok.';
  if (status === 404) return 'İstenen kayıt bulunamadı.';
  if (status === 409) return 'İşlem mevcut durumla çakışıyor.';
  if (status === 422) return 'Girilen bilgiler geçersiz.';
  if (status >= 500) return 'Sunucuda beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';
  return `İstek başarısız oldu (HTTP ${status}).`;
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
    throw new ApiError('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.', 0);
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
    throw new ApiError(extractDetail(data, response.status), response.status, data ? data.detail : null);
  }
  if (parseFailed) {
    throw new ApiError('Sunucudan beklenmeyen bir yanıt alındı.', response.status);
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
