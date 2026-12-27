/**
 * marketGame — locale-aware formatting & label helpers.
 * Locale: tr-TR for Türkçe, en-GB for English (see i18n.js).
 * Pure functions only; no DOM access, no network. Labels come from the dictionary.
 */

import { getLocale, t, hasKey } from './i18n.js';

const numberFormatCache = new Map();
const dateFormatCache = new Map();

function nf(options) {
  const locale = getLocale();
  const key = `${locale}|${JSON.stringify(options)}`;
  let f = numberFormatCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, options);
    numberFormatCache.set(key, f);
  }
  return f;
}

function df(options) {
  const locale = getLocale();
  const key = `${locale}|${JSON.stringify(options)}`;
  let f = dateFormatCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, options);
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

/**
 * Parse a decimal typed by the user. Both "," and "." are accepted as the
 * decimal separator in BOTH languages ("45,5" and "45.5" → 45.5); the parsed
 * number is serialized with "." when sent to the API. Returns null when invalid.
 */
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

/** "€1.234.567,89" (tr-TR) / "€1,234,567.89" (en-GB). */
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

/** Compact EUR for tight KPI tiles: "€1,25 Mn" / "€1.25m"; exact below one million. */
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

/** "52,40 €/MWh" (tr) / "52.40 €/MWh" (en) — unit is language-neutral. */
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
  // Intl handles placement per locale: "%35,0" (tr-TR) vs "35.0%" (en-GB).
  return nf({ style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n / 100);
}

export function pad2(value) {
  return String(value).padStart(2, '0');
}

/** "Saat 07" / "Hour 07". */
export function hourLabel(hour) {
  const n = num(hour);
  if (n === null) return '—';
  return t('unit.hour', { hour: pad2(n) });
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

/** Uppercase initials for avatars: "Anadolu Enerji" → "AE" (locale-aware casing). */
export function initials(name) {
  const clean = String(name ?? '').trim();
  if (!clean) return '?';
  const words = clean.split(/[\s._-]+/).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => Array.from(w)[0] || '');
  return (letters.join('') || Array.from(clean)[0] || '?').toLocaleUpperCase(getLocale());
}

function capitalize(value) {
  const s = String(value ?? '');
  if (!s) return '';
  return s.charAt(0).toLocaleUpperCase(getLocale()) + s.slice(1);
}

/* ------------------------------------------------------------------ */
/* Domain labels (all resolved through the active dictionary)          */
/* ------------------------------------------------------------------ */

/** Self-registration roles offered on the register form (exactly the 4 brief roles). */
export const REGISTER_ROLE_VALUES = ['genco', 'retailer', 'trader', 'observer'];
/** Roles allowed when joining a game (contract: genco | retailer | trader | tso). */
export const JOIN_ROLE_VALUES = ['genco', 'retailer', 'trader', 'tso'];

export function registerRoles() {
  return REGISTER_ROLE_VALUES.map((value) => ({
    value,
    label: t(`registerRole.${value}.label`),
    hint: t(`registerRole.${value}.hint`),
  }));
}

export function joinRoles() {
  return JOIN_ROLE_VALUES.map((value) => ({ value, label: t(`joinRole.${value}`) }));
}

export const SORT_VALUES = ['cash_balance', 'cumulative_profit', 'market_share'];

export function sortOptions() {
  return SORT_VALUES.map((value) => ({ value, label: t(`sort.${value}`) }));
}

export function roleLabel(role) {
  const key = String(role ?? '').toLowerCase();
  const dictKey = `role.${key}`;
  if (key && hasKey(dictKey)) return t(dictKey);
  if (!key) return '—';
  return capitalize(key);
}

export function gameStatusMeta(status) {
  switch (status) {
    case 'setup':
      return { label: t('status.setup'), tone: 'setup' };
    case 'in_progress':
      return { label: t('status.in_progress'), tone: 'progress' };
    case 'completed':
      return { label: t('status.completed'), tone: 'done' };
    default:
      return { label: status ? String(status) : t('status.unknown'), tone: 'done' };
  }
}

export function genTypeLabel(type) {
  const key = String(type ?? '').toLowerCase();
  const dictKey = `gentype.${key}`;
  if (key && hasKey(dictKey)) return t(dictKey);
  return type ? String(type) : t('gentype.fallback');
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
  // Accept a few status aliases seen from older data (\u0131 = Turkish dotless i in "bakım").
  if (s === 'maintenance' || s === 'in_maintenance' || s === 'bakim' || s === 'bak\u0131m') return 'maintenance';
  return 'offline';
}

/** Dictionary key for a generator status; lets state store it deferred and localize at render. */
export function genStatusKey(status) {
  const tone = genStatusTone(status);
  if (tone === 'online') return 'genstatus.online';
  if (tone === 'maintenance') return 'genstatus.maintenance';
  return 'genstatus.offline';
}

export function genStatusLabel(status) {
  return t(genStatusKey(status));
}

export function bidStatusMeta(status) {
  const tones = { active: 'amber', accepted: 'teal', partially_filled: 'blue', rejected: 'red', cancelled: 'muted' };
  const key = String(status ?? '');
  if (tones[key]) return { label: t(`bidstatus.${key}`), tone: tones[key] };
  return { label: status ? String(status) : '—', tone: 'muted' };
}

export function severityMeta(severity) {
  const key = String(severity ?? '').toLowerCase();
  if (key === 'low' || key === 'info') return { label: t('severity.low'), tone: 'teal' };
  if (key === 'medium' || key === 'warning' || key === 'warn' || key === 'moderate') return { label: t('severity.medium'), tone: 'amber' };
  if (key === 'high' || key === 'critical' || key === 'error' || key === 'severe') return { label: t('severity.high'), tone: 'red' };
  return { label: severity ? String(severity) : t('severity.unknown'), tone: 'muted' };
}

export function eventTypeLabel(type) {
  const key = String(type ?? '').toLowerCase();
  const dictKey = `eventtype.${key}`;
  if (key && hasKey(dictKey)) return t(dictKey);
  if (!key) return t('eventtype.fallback');
  return capitalize(key.replace(/_/g, ' '));
}

/** Consistent tone class for an avatar based on a numeric id. */
export function avatarTone(id) {
  const tones = ['tone-amber', 'tone-teal', 'tone-blue', 'tone-slate'];
  const n = num(id);
  return tones[Math.abs(n === null ? 0 : Math.trunc(n)) % tones.length];
}

/** Turn hours list (1..24). */
export const HOURS = Array.from({ length: 24 }, (_, i) => i + 1);
