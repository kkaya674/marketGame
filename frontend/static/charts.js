/**
 * marketGame — inline SVG charts (no external chart libraries).
 * Every chart is paired with a text/table equivalent rendered by views.js.
 * All dynamic text is escaped; all coordinates are computed from numeric input.
 */

import { formatNumber, formatPrice, formatPercent, esc, num } from './format.js';
import { t } from './i18n.js';

function niceCeil(value) {
  const v = Number(value);
  if (!Number.isFinite(v) || v <= 0) return 1;
  const exp = Math.floor(Math.log10(v));
  const base = 10 ** exp;
  const f = v / base;
  let nice;
  if (f <= 1) nice = 1;
  else if (f <= 1.2) nice = 1.2;
  else if (f <= 1.5) nice = 1.5;
  else if (f <= 2) nice = 2;
  else if (f <= 2.5) nice = 2.5;
  else if (f <= 3) nice = 3;
  else if (f <= 4) nice = 4;
  else if (f <= 5) nice = 5;
  else if (f <= 6) nice = 6;
  else if (f <= 8) nice = 8;
  else nice = 10;
  return nice * base;
}

function tickDigits(span) {
  if (span >= 100) return 0;
  if (span >= 20) return 0;
  if (span >= 5) return 1;
  return 2;
}

function linePath(points) {
  return points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
}

function svgNumber(v) {
  return (Math.round(v * 10) / 10).toString();
}

/* ------------------------------------------------------------------ */
/* Chart 1 — Latest processed turn: price panel + demand/generation    */
/* ------------------------------------------------------------------ */

/**
 * @param {Array} hours [{hour, clearing_price, demand_forecast, demand_actual, total_accepted_generation}]
 * @param {{turn?: number|string}} opts
 */
export function resultsChart(hours, opts = {}) {
  const rows = (Array.isArray(hours) ? hours : [])
    .map((h) => ({
      hour: num(h && h.hour),
      mcp: num(h && h.clearing_price),
      forecast: num(h && h.demand_forecast),
      demand: num(h && h.demand_actual),
      gen: num(h && h.total_accepted_generation),
    }))
    .filter((r) => r.hour !== null && r.hour >= 1 && r.hour <= 24)
    .sort((a, b) => a.hour - b.hour);
  if (!rows.length) return '';

  const W = 760;
  const H = 500;
  const x0 = 64;
  const x1 = 736;
  const paT = 48;
  const paB = 228;
  const pbT = 300;
  const pbB = 440;

  const x = (hour) => x0 + ((hour - 1) / 23) * (x1 - x0);

  // ---- Panel A: price -------------------------------------------------
  const priceVals = rows.map((r) => r.mcp).filter((v) => v !== null);
  const priceLo = Math.min(0, ...(priceVals.length ? priceVals : [0]));
  const priceHiRaw = Math.max(1, ...(priceVals.length ? priceVals : [1]));
  const priceSpan = niceCeil((priceHiRaw - priceLo) * 1.12) || 1;
  const yA = (v) => paB - ((v - priceLo) / priceSpan) * (paB - paT);
  const aDigits = tickDigits(priceSpan);

  const pricePoints = rows
    .filter((r) => r.mcp !== null)
    .map((r) => ({ x: x(r.hour), y: yA(r.mcp), r }));

  let panelA = '';
  for (let i = 0; i <= 4; i += 1) {
    const val = priceLo + (priceSpan * i) / 4;
    const yy = yA(val);
    panelA += `<line x1="${x0}" y1="${svgNumber(yy)}" x2="${x1}" y2="${svgNumber(yy)}" stroke="rgba(255,255,255,0.07)" stroke-width="1"/>`;
    panelA += `<text x="${x0 - 10}" y="${svgNumber(yy + 3.5)}" text-anchor="end" class="ch-tick">${esc(formatNumber(val, aDigits))}</text>`;
  }

  if (pricePoints.length > 1) {
    const area = `${linePath(pricePoints)} L${pricePoints[pricePoints.length - 1].x.toFixed(1)} ${paB} L${pricePoints[0].x.toFixed(1)} ${paB} Z`;
    panelA += `<path d="${area}" fill="url(#mgMcpArea)"/>`;
    panelA += `<path d="${linePath(pricePoints)}" fill="none" stroke="#f6b33d" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  for (const p of pricePoints) {
    panelA += `<circle cx="${svgNumber(p.x)}" cy="${svgNumber(p.y)}" r="3.6" fill="#0d1319" stroke="#f6b33d" stroke-width="2.2"><title>${esc(t('chart.hourMcp', { hour: p.r.hour, price: formatPrice(p.r.mcp) }))}</title></circle>`;
  }

  // ---- Panel B: demand + accepted generation -------------------------
  const demandVals = rows.flatMap((r) => [r.demand, r.forecast, r.gen]).filter((v) => v !== null);
  const dMax = niceCeil(Math.max(1, ...(demandVals.length ? demandVals : [1])) * 1.1) || 1;
  const yB = (v) => pbB - (v / dMax) * (pbB - pbT);
  const dDigits = tickDigits(dMax);

  let panelB = '';
  for (let i = 0; i <= 4; i += 1) {
    const val = (dMax * i) / 4;
    const yy = yB(val);
    panelB += `<line x1="${x0}" y1="${svgNumber(yy)}" x2="${x1}" y2="${svgNumber(yy)}" stroke="rgba(255,255,255,0.07)" stroke-width="1"/>`;
    panelB += `<text x="${x0 - 10}" y="${svgNumber(yy + 3.5)}" text-anchor="end" class="ch-tick">${esc(formatNumber(val, dDigits))}</text>`;
  }

  const hourStep = (x1 - x0) / 23;
  const barW = Math.min(16, hourStep * 0.52);
  let bars = '';
  for (const r of rows) {
    if (r.gen === null) continue;
    const gx = x(r.hour);
    const gy = yB(Math.max(0, r.gen));
    const bh = Math.max(0, pbB - gy);
    bars += `<rect x="${svgNumber(gx - barW / 2)}" y="${svgNumber(gy)}" width="${svgNumber(barW)}" height="${svgNumber(bh)}" rx="1.6" fill="#35d6c4" fill-opacity="0.58"><title>${esc(t('chart.hourGen', { hour: r.hour, mw: formatNumber(r.gen, 0) }))}</title></rect>`;
  }

  const series = (key, color, dash, label, width) => {
    const pts = rows
      .filter((r) => r[key] !== null)
      .map((r) => ({ x: x(r.hour), y: yB(r[key]), r }));
    if (!pts.length) return '';
    let out = '';
    if (key === 'demand' && pts.length > 1) {
      out += `<path d="${linePath(pts)} L${svgNumber(pts[pts.length - 1].x)} ${pbB} L${svgNumber(pts[0].x)} ${pbB} Z" fill="url(#mgDemandArea)"/>`;
    }
    if (pts.length > 1) {
      out += `<path d="${linePath(pts)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
    }
    if (key === 'demand') {
      for (const p of pts) {
        out += `<circle cx="${svgNumber(p.x)}" cy="${svgNumber(p.y)}" r="3" fill="#0d1319" stroke="${color}" stroke-width="2"><title>${esc(t('chart.hourSeries', { hour: p.r.hour, label, value: formatNumber(p.r[key], 0) }))}</title></circle>`;
      }
    }
    return out;
  };

  panelB += bars;
  panelB += series('forecast', '#8fa2b5', '5 5', t('chart.series.forecast'), 1.6);
  panelB += series('demand', '#6fb3ff', null, t('chart.series.demand'), 2.4);

  // ---- Shared axes & chrome ------------------------------------------
  let chrome = '';
  for (let h = 1; h <= 24; h += 1) {
    chrome += `<text x="${svgNumber(x(h))}" y="${pbB + 19}" text-anchor="middle" class="ch-tick">${h}</text>`;
  }
  chrome += `<text x="${(x0 + x1) / 2}" y="${H - 12}" text-anchor="middle" class="ch-axis-title">${esc(t('chart.results.axisX'))}</text>`;
  chrome += `<text x="${x0}" y="${paT - 14}" class="ch-panel-title">${esc(t('chart.results.priceTitle'))}</text>`;
  chrome += `<text x="${x0}" y="${pbT - 14}" class="ch-panel-title">${esc(t('chart.results.powerTitle'))}</text>`;

  // Legend (top right)
  const legendY = 20;
  let legend = '';
  legend += `<line x1="386" y1="${legendY - 3}" x2="402" y2="${legendY - 3}" stroke="#f6b33d" stroke-width="2.6" stroke-linecap="round"/><text x="408" y="${legendY}" class="ch-legend">${esc(t('chart.mcp'))}</text>`;
  legend += `<line x1="444" y1="${legendY - 3}" x2="460" y2="${legendY - 3}" stroke="#6fb3ff" stroke-width="2.6" stroke-linecap="round"/><text x="466" y="${legendY}" class="ch-legend">${esc(t('chart.series.demandShort'))}</text>`;
  legend += `<line x1="516" y1="${legendY - 3}" x2="532" y2="${legendY - 3}" stroke="#8fa2b5" stroke-width="1.8" stroke-dasharray="4 4"/><text x="538" y="${legendY}" class="ch-legend">${esc(t('chart.series.forecastShort'))}</text>`;
  legend += `<rect x="596" y="${legendY - 9}" width="12" height="10" rx="2" fill="#35d6c4" fill-opacity="0.65"/><text x="614" y="${legendY}" class="ch-legend">${esc(t('chart.series.accepted'))}</text>`;

  const validPrices = priceVals.length ? priceVals : [0];
  const avg = validPrices.reduce((a, b) => a + b, 0) / validPrices.length;
  const maxPrice = Math.max(...validPrices);
  const minPrice = Math.min(...validPrices);
  const totalGen = rows.reduce((a, r) => a + (r.gen || 0), 0);
  const aria = t('chart.results.aria', {
    turn: opts.turn ?? '',
    avg: formatNumber(avg, 2),
    min: formatNumber(minPrice, 2),
    max: formatNumber(maxPrice, 2),
    gen: formatNumber(totalGen, 0),
  });

  return `<svg class="chart-svg chart-results" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}" preserveAspectRatio="xMidYMid meet">
  <defs>
    <linearGradient id="mgMcpArea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f6b33d" stop-opacity="0.26"/>
      <stop offset="1" stop-color="#f6b33d" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="mgDemandArea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6fb3ff" stop-opacity="0.16"/>
      <stop offset="1" stop-color="#6fb3ff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  ${legend}
  ${chrome}
  ${panelA}
  ${panelB}
</svg>`;
}

/* ------------------------------------------------------------------ */
/* Chart 2 — Price history: average MCP per turn with min–max band     */
/* ------------------------------------------------------------------ */

/** Aggregate price_history rows by turn → [{turn, avg, min, max, count}] */
export function aggregatePriceHistory(rows) {
  const byTurn = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const turn = num(row && row.turn);
    const mcp = num(row && row.mcp);
    if (turn === null || mcp === null) continue;
    let entry = byTurn.get(turn);
    if (!entry) {
      entry = { turn, sum: 0, min: mcp, max: mcp, count: 0 };
      byTurn.set(turn, entry);
    }
    entry.sum += mcp;
    entry.min = Math.min(entry.min, mcp);
    entry.max = Math.max(entry.max, mcp);
    entry.count += 1;
  }
  return Array.from(byTurn.values())
    .sort((a, b) => a.turn - b.turn)
    .map((e) => ({ turn: e.turn, avg: e.sum / e.count, min: e.min, max: e.max, count: e.count }));
}

export function priceHistoryChart(rows) {
  const turns = aggregatePriceHistory(rows);
  if (!turns.length) return '';

  const W = 760;
  const H = 296;
  const x0 = 64;
  const x1 = 736;
  const top = 46;
  const bottom = 236;

  const yMax = niceCeil(Math.max(1, ...turns.map((entry) => entry.max)) * 1.18) || 1;
  const y = (v) => bottom - (Math.max(0, v) / yMax) * (bottom - top);
  const single = turns.length === 1;
  const xAt = (i) => (single ? (x0 + x1) / 2 : x0 + (i * (x1 - x0)) / (turns.length - 1));
  const digits = tickDigits(yMax);

  let out = '';
  for (let i = 0; i <= 4; i += 1) {
    const val = (yMax * i) / 4;
    const yy = y(val);
    out += `<line x1="${x0}" y1="${svgNumber(yy)}" x2="${x1}" y2="${svgNumber(yy)}" stroke="rgba(255,255,255,0.07)" stroke-width="1"/>`;
    out += `<text x="${x0 - 10}" y="${svgNumber(yy + 3.5)}" text-anchor="end" class="ch-tick">${esc(formatNumber(val, digits))}</text>`;
  }

  // Min–max band (only meaningful with 2+ turns)
  if (!single) {
    const topPts = turns.map((entry, i) => `${svgNumber(xAt(i))},${svgNumber(y(entry.max))}`);
    const bottomPts = turns
      .map((entry, i) => ({ entry, i }))
      .reverse()
      .map(({ entry, i }) => `${svgNumber(xAt(i))},${svgNumber(y(entry.min))}`);
    out += `<polygon points="${topPts.concat(bottomPts).join(' ')}" fill="#f6b33d" fill-opacity="0.12" stroke="rgba(246,179,61,0.25)" stroke-width="1"/>`;
  }

  const pts = turns.map((entry, i) => ({ x: xAt(i), y: y(entry.avg), entry }));
  if (pts.length > 1) {
    out += `<path d="${linePath(pts)}" fill="none" stroke="#f6b33d" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  turns.forEach((entry, i) => {
    const px = xAt(i);
    const py = y(entry.avg);
    out += `<circle cx="${svgNumber(px)}" cy="${svgNumber(py)}" r="4.6" fill="#0d1319" stroke="#f6b33d" stroke-width="2.4"><title>${esc(t('chart.history.pointTitle', { turn: entry.turn, avg: formatPrice(entry.avg), min: formatPrice(entry.min), max: formatPrice(entry.max) }))}</title></circle>`;
    const label = formatNumber(entry.avg, 1);
    const labelY = Math.max(16, py - 11);
    out += `<text x="${svgNumber(px)}" y="${svgNumber(labelY)}" text-anchor="middle" class="ch-value">${esc(label)}</text>`;
    out += `<text x="${svgNumber(px)}" y="${bottom + 21}" text-anchor="middle" class="ch-tick">${esc(t('chart.history.turnLabel', { turn: entry.turn }))}</text>`;
  });

  out += `<text x="${(x0 + x1) / 2}" y="${H - 12}" text-anchor="middle" class="ch-axis-title">${esc(t('chart.history.axisX'))}</text>`;
  out += `<text x="${x0}" y="24" class="ch-panel-title">${esc(t('chart.history.panelTitle'))}</text>`;
  if (!single) {
    out += `<rect x="556" y="12" width="14" height="10" rx="2" fill="#f6b33d" fill-opacity="0.2" stroke="rgba(246,179,61,0.4)"/><text x="575" y="21" class="ch-legend">${esc(t('chart.history.minMax'))}</text>`;
    out += `<line x1="636" y1="17" x2="650" y2="17" stroke="#f6b33d" stroke-width="2.6" stroke-linecap="round"/><text x="656" y="21" class="ch-legend">${esc(t('chart.history.avg'))}</text>`;
  }

  const avgAll = turns.reduce((a, x) => a + x.avg, 0) / turns.length;
  const aria = t('chart.history.aria', { count: turns.length, avg: formatNumber(avgAll, 2) });

  return `<svg class="chart-svg chart-history" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}" preserveAspectRatio="xMidYMid meet">${out}</svg>`;
}

/* ------------------------------------------------------------------ */
/* Sparkline (decorative accent for KPI tiles)                         */
/* ------------------------------------------------------------------ */

export function sparkline(values, { width = 132, height = 36, tone = 'amber', id = 'spark' } = {}) {
  const nums = (Array.isArray(values) ? values : []).filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (nums.length < 2) return '';
  const color = tone === 'teal' ? '#35d6c4' : tone === 'blue' ? '#6fb3ff' : '#f6b33d';
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  const padX = 5;
  const padY = 5;
  const pts = nums.map((v, i) => ({
    x: padX + (i * (width - padX * 2)) / (nums.length - 1),
    y: height - padY - ((v - min) / span) * (height - padY * 2),
  }));
  const line = linePath(pts);
  const area = `${line} L${svgNumber(pts[pts.length - 1].x)} ${height} L${svgNumber(pts[0].x)} ${height} Z`;
  const last = pts[pts.length - 1];
  return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true" focusable="false">
    <defs><linearGradient id="${esc(id)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.3"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <path d="${area}" fill="url(#${esc(id)})"/>
    <path d="${line}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${svgNumber(last.x)}" cy="${svgNumber(last.y)}" r="2.6" fill="${color}"/>
  </svg>`;
}

/* ------------------------------------------------------------------ */
/* Small empty-state artwork (aria-hidden, decorative)                 */
/* ------------------------------------------------------------------ */

export function emptyChartArt() {
  return `<svg class="empty-art" viewBox="0 0 280 120" aria-hidden="true" focusable="false">
    <line x1="16" y1="30" x2="264" y2="30" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
    <line x1="16" y1="60" x2="264" y2="60" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
    <line x1="16" y1="90" x2="264" y2="90" stroke="rgba(255,255,255,0.09)" stroke-width="1"/>
    <rect x="34" y="72" width="18" height="18" rx="3" fill="#35d6c4" fill-opacity="0.18"/>
    <rect x="66" y="62" width="18" height="28" rx="3" fill="#35d6c4" fill-opacity="0.24"/>
    <rect x="98" y="70" width="18" height="20" rx="3" fill="#35d6c4" fill-opacity="0.18"/>
    <rect x="130" y="54" width="18" height="36" rx="3" fill="#35d6c4" fill-opacity="0.26"/>
    <rect x="162" y="64" width="18" height="26" rx="3" fill="#35d6c4" fill-opacity="0.2"/>
    <rect x="194" y="50" width="18" height="40" rx="3" fill="#35d6c4" fill-opacity="0.28"/>
    <rect x="226" y="66" width="18" height="24" rx="3" fill="#35d6c4" fill-opacity="0.18"/>
    <path d="M20 58 L62 50 L104 56 L146 40 L188 46 L230 34 L262 42" fill="none" stroke="#f6b33d" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 7"/>
    <circle cx="230" cy="34" r="4.5" fill="#0d1319" stroke="#f6b33d" stroke-width="2.2"/>
    <circle cx="146" cy="40" r="3.5" fill="#0d1319" stroke="#f6b33d" stroke-width="2"/>
  </svg>`;
}

/* ------------------------------------------------------------------ */
/* Decorative hero artwork for the auth screen (aria-hidden)           */
/* ------------------------------------------------------------------ */

export function heroArt() {
  const W = 600;
  const H = 340;
  const x0 = 30;
  const step = 22.5;
  const base = 300;

  const barHeights = [44, 56, 52, 64, 76, 90, 102, 96, 82, 88, 104, 118, 110, 98, 86, 78, 74, 88, 112, 104, 86, 70, 58, 48];
  const priceVals = [38, 36, 34, 36, 42, 48, 55, 62, 58, 52, 56, 64, 60, 54, 50, 52, 60, 72, 80, 74, 62, 50, 44, 40];
  const px = (i) => x0 + i * step + step / 2;
  const py = (price) => 250 - ((price - 20) / 70) * 150;

  let grid = '';
  for (let gy = 40; gy <= 300; gy += 52) {
    grid += `<line x1="8" y1="${gy}" x2="${W - 8}" y2="${gy}" stroke="rgba(255,255,255,0.055)" stroke-width="1"/>`;
  }
  for (let gx = 30; gx <= W - 20; gx += 45) {
    grid += `<line x1="${gx}" y1="20" x2="${gx}" y2="312" stroke="rgba(255,255,255,0.035)" stroke-width="1"/>`;
  }

  let bars = '';
  barHeights.forEach((h, i) => {
    bars += `<rect x="${svgNumber(px(i) - 7)}" y="${svgNumber(base - h)}" width="14" height="${h}" rx="2.5" fill="url(#mgHeroBar)"/>`;
  });

  const pts = priceVals.map((v, i) => ({ x: px(i), y: py(v) }));
  const line = linePath(pts);
  const area = `${line} L${svgNumber(pts[pts.length - 1].x)} 300 L${svgNumber(pts[0].x)} 300 Z`;

  let dots = '';
  pts.forEach((p, i) => {
    if (i % 3 === 1 && i !== 18) {
      dots += `<circle cx="${svgNumber(p.x)}" cy="${svgNumber(p.y)}" r="3" fill="#0c1117" stroke="#f6b33d" stroke-width="1.8"/>`;
    }
  });

  const peak = pts[18];
  const callout = `<line x1="${svgNumber(peak.x)}" y1="${svgNumber(peak.y - 10)}" x2="${svgNumber(peak.x)}" y2="122" stroke="rgba(246,179,61,0.55)" stroke-width="1.2" stroke-dasharray="3 4"/>
    <circle cx="${svgNumber(peak.x)}" cy="${svgNumber(peak.y)}" r="11" fill="rgba(246,179,61,0.16)"/>
    <circle cx="${svgNumber(peak.x)}" cy="${svgNumber(peak.y)}" r="5.2" fill="#f6b33d" stroke="#0c1117" stroke-width="2.4"/>
    <g>
      <rect x="336" y="54" width="196" height="64" rx="12" fill="#0d131a" stroke="rgba(246,179,61,0.42)" stroke-width="1"/>
      <text x="352" y="80" fill="#ffd68a" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="15" font-weight="700">${esc(t('hero.mcp', { price: formatPrice(80) }))}</text>
      <text x="352" y="101" fill="#9fb0bf" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="11">${esc(t('hero.peak'))}</text>
    </g>
    <g>
      <rect x="30" y="28" width="178" height="30" rx="9" fill="rgba(12,17,23,0.82)" stroke="rgba(255,255,255,0.09)" stroke-width="1"/>
      <circle cx="46" cy="43" r="3.4" fill="#35d6c4"/>
      <text x="57" y="47" fill="#c6d2dc" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="11.5">${esc(t('hero.demandMet', { value: formatPercent(98.2) }))}</text>
    </g>`;

  return `<svg class="hero-art-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
  <defs>
    <linearGradient id="mgHeroBar" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#35d6c4" stop-opacity="0.40"/>
      <stop offset="1" stop-color="#35d6c4" stop-opacity="0.04"/>
    </linearGradient>
    <linearGradient id="mgHeroArea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f6b33d" stop-opacity="0.28"/>
      <stop offset="1" stop-color="#f6b33d" stop-opacity="0"/>
    </linearGradient>
  </defs>
  ${grid}
  ${bars}
  <path d="${area}" fill="url(#mgHeroArea)"/>
  <path d="${line}" fill="none" stroke="#f6b33d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  ${dots}
  ${callout}
</svg>`;
}
