/**
 * marketGame — inline SVG icon set (no external assets, no icon fonts).
 * All icons are decorative (aria-hidden); labels come from surrounding text.
 */

const PATHS = {
  bolt: '<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12l1-8Z" fill="currentColor" stroke="none"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.2 9.1a2.9 2.9 0 1 1 4.4 2.4c-.9.6-1.6 1.1-1.6 2.1"/><circle cx="12" cy="17.2" r=".7" fill="currentColor" stroke="none"/>',
  logout: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="M15 8l4 4-4 4"/><path d="M19 12H9"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.4L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.6 4.4L20 16"/><path d="M20 20v-4h-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="M13.5 6.5l4 4"/>',
  chevronRight: '<path d="M9 6l6 6-6 6"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  play: '<path d="M7 4.5v15l12-7.5-12-7.5Z" fill="currentColor" stroke="none"/>',
  step: '<path d="M5 5l9 7-9 7V5Z" fill="currentColor" stroke="none"/><path d="M18 5v14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M2.8 20a6.2 6.2 0 0 1 12.4 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6"/><path d="M17.5 14.5a6 6 0 0 1 3.7 5.5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 6H5v1.5A3.5 3.5 0 0 0 8.5 11"/><path d="M16 6h3v1.5A3.5 3.5 0 0 1 15.5 11"/><path d="M12 13v4"/><path d="M8 21h8"/><path d="M9 21c0-2.2 1.2-3 3-3s3 .8 3 3"/>',
  chart: '<path d="M4 4v16h16"/><path d="M7 14l4-4 3 3 5-6"/>',
  plant: '<path d="M3 21V10l6 3V9l6 4V4h4v17H3Z"/><path d="M8 21v-4h3v4"/><path d="M16 8h1"/>',
  wind: '<path d="M12 12 5 6"/><path d="M12 12l9-3"/><path d="M12 12l-2 8"/><circle cx="12" cy="12" r="1.5"/><path d="M3 21h18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/>',
  flame: '<path d="M12 3c1.5 3 5 4.5 5 9a5 5 0 0 1-10 0c0-2 .8-3.3 2-4.5.2 1.6.9 2.4 1.8 2.8C10.4 8 11 5.5 12 3Z"/>',
  coal: '<path d="M12 3l9 5-9 5-9-5 9-5Z"/><path d="M3 13l9 5 9-5"/><path d="M3 17l9 5 9-5"/>',
  drop: '<path d="M12 3c3.5 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.5-6.5 6-11Z"/>',
  gauge: '<path d="M4.5 18a9 9 0 1 1 15 0"/><path d="M12 14l4-4"/><circle cx="12" cy="14" r="1.6"/>',
  alert: '<path d="M12 3.5 2.5 20h19L12 3.5Z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r=".7" fill="currentColor" stroke="none"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/>',
  checkSimple: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.8" r=".7" fill="currentColor" stroke="none"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  wallet: '<path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h11v3"/><rect x="3.5" y="7.5" width="17" height="13" rx="2"/><circle cx="16.5" cy="14" r="1.2" fill="currentColor" stroke="none"/>',
  trendUp: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  ai: '<path d="M11 3l1.7 4.8L17.5 9.5l-4.8 1.7L11 16l-1.7-4.8L4.5 9.5l4.8-1.7L11 3Z"/><path d="M18.5 14l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9.9-2.3Z"/>',
  send: '<path d="M21 3 3 10.5l7 2.7 2.7 7L21 3Z"/><path d="M10 13.2 21 3"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  shield: '<path d="M12 3 4.5 6v6c0 4.5 3.2 7.7 7.5 9 4.3-1.3 7.5-4.5 7.5-9V6L12 3Z"/><path d="M8.8 12l2.3 2.3 4.2-4.5"/>',
  flag: '<path d="M5 21V4"/><path d="M5 5h12l-2.5 3.5L17 12H5"/>',
  building: '<path d="M4 21V5h10v16"/><path d="M14 9h6v12"/><path d="M7.5 9h3M7.5 13h3M7.5 17h3M17 13h.5M17 17h.5"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1" fill="currentColor" stroke="none"/>',
  bookmark: '<path d="M6 3.5h12v17l-6-4-6 4v-17Z"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5Z"/><path d="M3 13l9 5 9-5"/><path d="M3 17l9 5 9-5"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16"/><path d="M2.5 21h13"/><path d="M14 9h2.5a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V9l-2.5-2.5"/><path d="M7 7h4M7 11h4"/>',
  hourglass: '<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>',
  arrowUpRight: '<path d="M7 17 17 7"/><path d="M8 7h9v9"/>',
  arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  // Brand mark is drawn separately (logomark) — this is a simple bolt for fallbacks.
  logo: '<path d="M17.5 5.5 9 16.5h5.4l-1 8 8.6-11h-5.4l.9-8Z" fill="currentColor" stroke="none"/>',
};

/** Return an inline SVG string for the named icon. `name` must be a key of PATHS. */
export function icon(name, { size = 18, className = '' } = {}) {
  const body = PATHS[name] || '';
  const cls = className ? `icon ${className}` : 'icon';
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

let logoSeq = 0;

/** Decorative brand logomark (amber tile with a bolt). Unique gradient id per instance. */
export function logomark(size = 34) {
  logoSeq += 1;
  const gid = `mgLogoGrad${logoSeq}`;
  return `<svg class="logomark" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#ffd27a"/><stop offset="0.55" stop-color="#f6b33d"/><stop offset="1" stop-color="#d98e1c"/>
      </linearGradient>
    </defs>
    <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#${gid})"/>
    <rect x="1" y="1" width="30" height="30" rx="9" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>
    <path d="M18.2 5.6 9.4 17.3h5.4l-1 9.1 8.8-12.1h-5.4l1-8.7Z" fill="#17110a"/>
  </svg>`;
}

/** Brand wordmark: "market" (sans) + "Game" (serif italic amber). */
export function wordmark() {
  return '<span class="wordmark"><span class="wordmark-market">market</span><span class="wordmark-game">Game</span></span>';
}
