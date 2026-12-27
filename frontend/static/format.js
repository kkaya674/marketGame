/**
 * marketGame — Turkish (tr-TR) formatting & label helpers.
 * Pure functions only; no DOM access, no network.
 */

const LOCALE = 'tr-TR';
const numberFormatCache = new Map();
const dateFormatCache = new Map();

function nf(options) {
  const key = JSON.stringify(options);
  let f = numberFormatCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, options);
    numberFormatCache.set(key, f);
  }
  return f;
}

function df(options) {
  const key = JSON.stringify(options);
  let f = dateFormatCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(LOCALE, options);
    dateFormatCache.set(key, f);
  }
  return f;
}

const ENTITY_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape a value for safe interpolation into HTML text or double/single quoted attributes. */
export function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => ENTITY_MAP[ch]);
}

/** Coerce to a finite number, or return null. */
export function num(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Parse a decimal typed by a Turkish user ("45,5" or "45.5"). Returns null when invalid. */
export function parseLocaleNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  let s = String(value ?? '').trim();
  if (s === '') return null;
  s = s.replace(/\s/g, '').replace(/,/g, '.');
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function formatNumber(value, digits = 0) {
  const n = num(value);
  if (n === null) return '—';
  return nf({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
}

/** "€1.234.567,89" (tr-TR). */
export function formatMoney(value, digits = 2) {
  const n = num(value);
  if (n === null) return '—';
  return nf({
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}

/** Compact EUR for tight KPI tiles: "€1,25 Mn"; exact below one million ("€929.599,00"). */
export function formatMoneyCompact(value) {
  const n = num(value);
  if (n === null) return '—';
  if (Math.abs(n) < 1000000) return formatMoney(n, 2);
  return nf({
    style: 'currency',
    currency: 'EUR',
    notation: 'compact',
    maximumFractionDigits: 2,
  }).format(n);
}

export function formatSignedMoney(value, digits = 2) {
  const n = num(value);
  if (n === null) return '—';
  const base = formatMoney(Math.abs(n), digits);
  if (n > 0) return `+${base}`;
  if (n < 0) return `−${base}`;
  return base;
}

/** "52,40 €/MWh" */
export function formatPrice(value, digits = 2) {
  const n = num(value);
  if (n === null) return '—';
  return `${formatNumber(n, digits)} €/MWh`;
}

export function formatMwh(value, digits = 0) {
  const n = num(value);
  if (n === null) return '—';
  return `${formatNumber(n, digits)} MWh`;
}

export function formatMw(value, digits = 0) {
  const n = num(value);
  if (n === null) return '—';
  return `${formatNumber(n, digits)} MW`;
}

/** Values are on a 0–100 scale (backend `*_pct` / `*_rate` fields are computed as percent). */
export function formatPercent(value, digits = 1) {
  const n = num(value);
  if (n === null) return '—';
  // Turkish convention puts the percent sign before the number: "%35,0".
  const abs = formatNumber(Math.abs(n), digits);
  return n < 0 ? `-%${abs}` : `%${abs}`;
}

export function pad2(value) {
  return String(value).padStart(2, '0');
}

export function hourLabel(hour) {
  const n = num(hour);
  if (n === null) return 'Saat —';
  return `Saat ${pad2(n)}`;
}

export function parseDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(value) {
  const d = parseDate(value);
  if (!d) return '—';
  return df({ day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}

export function formatDateTime(value) {
  const d = parseDate(value);
  if (!d) return '—';
  return df({ day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
}

export function formatClock(value) {
  const d = value instanceof Date ? value : parseDate(value);
  if (!d) return '—';
  return df({ hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d);
}

/** Uppercase initials for avatars: "Anadolu Enerji" → "AE". */
export function initials(name) {
  const clean = String(name ?? '').trim();
  if (!clean) return '?';
  const words = clean.split(/[\s._-]+/).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => Array.from(w)[0] || '');
  return (letters.join('') || Array.from(clean)[0] || '?').toLocaleUpperCase(LOCALE);
}

/* ------------------------------------------------------------------ */
/* Domain labels                                                       */
/* ------------------------------------------------------------------ */

export const REGISTER_ROLES = [
  { value: 'genco', label: 'Üretici (genco)', hint: 'Santral sahibi; teklif verir.' },
  { value: 'retailer', label: 'Perakendeci (retailer)', hint: 'Talebi temsil eder.' },
  { value: 'trader', label: 'Trader (trader)', hint: 'Piyasada alım-satım yapar.' },
  { value: 'observer', label: 'Gözlemci (observer)', hint: 'Oyunları ve sonuçları izler.' },
];

export const JOIN_ROLES = [
  { value: 'genco', label: 'Üretici (genco)' },
  { value: 'retailer', label: 'Perakendeci (retailer)' },
  { value: 'trader', label: 'Trader (trader)' },
  { value: 'tso', label: 'Sistem İşletmecisi (tso)' },
];

const ROLE_LABELS = {
  genco: 'Üretici',
  retailer: 'Perakendeci',
  trader: 'Trader',
  tso: 'TSO',
  observer: 'Gözlemci',
  admin: 'Yönetici',
  gm: 'Oyun Yöneticisi',
};

export function roleLabel(role) {
  const key = String(role ?? '').toLowerCase();
  if (ROLE_LABELS[key]) return ROLE_LABELS[key];
  if (!key) return '—';
  return key.charAt(0).toLocaleUpperCase(LOCALE) + key.slice(1);
}

export function gameStatusMeta(status) {
  switch (status) {
    case 'setup':
      return { label: 'Hazırlık', tone: 'setup' };
    case 'in_progress':
      return { label: 'Devam Ediyor', tone: 'progress' };
    case 'completed':
      return { label: 'Tamamlandı', tone: 'done' };
    default:
      return { label: status ? String(status) : 'Bilinmiyor', tone: 'done' };
  }
}

const GEN_TYPE_LABELS = {
  gas: 'Doğal Gaz',
  coal: 'Kömür',
  wind: 'Rüzgâr',
  solar: 'Güneş',
  hydro: 'Hidro',
  nuclear: 'Nükleer',
  biomass: 'Biyokütle',
  oil: 'Petrol',
};

export function genTypeLabel(type) {
  const key = String(type ?? '').toLowerCase();
  if (GEN_TYPE_LABELS[key]) return GEN_TYPE_LABELS[key];
  return type ? String(type) : 'Santral';
}

export function genIconName(type) {
  switch (String(type ?? '').toLowerCase()) {
    case 'gas':
      return 'flame';
    case 'wind':
      return 'wind';
    case 'solar':
      return 'sun';
    case 'coal':
      return 'coal';
    case 'hydro':
      return 'drop';
    default:
      return 'plant';
  }
}

/** Normalise generator status into online | offline | maintenance. */
export function genStatusTone(status) {
  const s = String(status ?? '').toLowerCase();
  if (s === 'online') return 'online';
  if (s === 'maintenance' || s === 'in_maintenance' || s === 'bakim' || s === 'bakım') return 'maintenance';
  return 'offline';
}

export function genStatusLabel(status) {
  const tone = genStatusTone(status);
  if (tone === 'online') return 'Çevrimiçi';
  if (tone === 'maintenance') return 'Bakımda';
  return 'Çevrimdışı';
}

export function bidStatusMeta(status) {
  switch (status) {
    case 'active':
      return { label: 'Aktif', tone: 'amber' };
    case 'accepted':
      return { label: 'Kabul edildi', tone: 'teal' };
    case 'partially_filled':
      return { label: 'Kısmen kabul', tone: 'blue' };
    case 'rejected':
      return { label: 'Reddedildi', tone: 'red' };
    case 'cancelled':
      return { label: 'İptal edildi', tone: 'muted' };
    default:
      return { label: status ? String(status) : '—', tone: 'muted' };
  }
}

export function severityMeta(severity) {
  const key = String(severity ?? '').toLowerCase();
  if (key === 'low' || key === 'info') return { label: 'Düşük', tone: 'teal' };
  if (key === 'medium' || key === 'warning' || key === 'warn' || key === 'moderate') return { label: 'Orta', tone: 'amber' };
  if (key === 'high' || key === 'critical' || key === 'error' || key === 'severe') return { label: 'Yüksek', tone: 'red' };
  return { label: severity ? String(severity) : 'Bilgi', tone: 'muted' };
}

const EVENT_TYPE_LABELS = {
  demand_volatility: 'Talep oynaklığı',
  demand_spike: 'Talep artışı',
  demand_drop: 'Talep düşüşü',
  maintenance: 'Bakım',
  fuel_price: 'Yakıt fiyatı',
  weather: 'Hava koşulu',
  outage: 'Arıza',
  random: 'Rastgele olay',
};

export function eventTypeLabel(type) {
  const key = String(type ?? '').toLowerCase();
  if (EVENT_TYPE_LABELS[key]) return EVENT_TYPE_LABELS[key];
  if (!key) return 'Olay';
  return key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toLocaleUpperCase(LOCALE));
}

/** Consistent tone class for an avatar based on a numeric id. */
export function avatarTone(id) {
  const tones = ['tone-amber', 'tone-teal', 'tone-blue', 'tone-slate'];
  const n = num(id);
  return tones[Math.abs(n === null ? 0 : Math.trunc(n)) % tones.length];
}

/** Turn hours list (1..24). */
export const HOURS = Array.from({ length: 24 }, (_, i) => i + 1);
