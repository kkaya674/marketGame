/**
 * marketGame — view templates. Every function returns an HTML string built from
 * the current state; app.js renders it into #app and handles all events via
 * event delegation (`data-action`, `data-form`, `data-bind`, `data-change`).
 *
 * SECURITY: every dynamic value (user, game, company, generator, event, server
 * error text) goes through esc() — never interpolate raw values into HTML.
 */

import {
  esc,
  num,
  formatNumber,
  formatMoney,
  formatMoneyCompact,
  formatSignedMoney,
  formatPrice,
  formatMwh,
  formatMw,
  formatPercent,
  formatDate,
  formatClock,
  pad2,
  hourLabel,
  initials,
  roleLabel,
  gameStatusMeta,
  genTypeLabel,
  genIconName,
  genStatusTone,
  genStatusLabel,
  bidStatusMeta,
  severityMeta,
  eventTypeLabel,
  avatarTone,
  parseLocaleNumber,
  REGISTER_ROLES,
  JOIN_ROLES,
  HOURS,
} from './format.js';
import { icon, logomark, wordmark } from './icons.js';
import {
  resultsChart,
  priceHistoryChart,
  aggregatePriceHistory,
  sparkline,
  heroArt,
  emptyChartArt,
} from './charts.js';
import { state, createJoinForm, SORT_OPTIONS, MAX_BID_BLOCKS } from './state.js';

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function describedBy(...ids) {
  const list = ids.filter(Boolean);
  return list.length ? ` aria-describedby="${list.join(' ')}"` : '';
}

function fieldError(id, message) {
  if (!message) return '';
  return `<p class="field-error" id="${esc(id)}">${icon('alert', { size: 14 })}<span>${esc(message)}</span></p>`;
}

function serverAlert(message, tone = 'error') {
  if (!message) return '';
  return `<div class="alert alert-${tone}" role="alert">${icon('alert', { size: 18 })}<div>${esc(message)}</div></div>`;
}

function spinner(size = '') {
  return `<span class="spinner ${size}" aria-hidden="true"></span>`;
}

function statusBadge(status) {
  const meta = gameStatusMeta(status);
  return `<span class="badge badge-status badge-${meta.tone}"><i class="badge-dot" aria-hidden="true"></i>${esc(meta.label)}</span>`;
}

function genStatusBadge(status) {
  const tone = genStatusTone(status);
  return `<span class="status-pill status-${tone}"><i aria-hidden="true"></i>${esc(genStatusLabel(status))}</span>`;
}

function bidStatusBadge(status) {
  const meta = bidStatusMeta(status);
  return `<span class="badge badge-${meta.tone}">${esc(meta.label)}</span>`;
}

function errorBanner(message, action, actionLabel = 'Tekrar dene') {
  if (!message) return '';
  const btn = action
    ? `<button type="button" class="btn btn-ghost btn-xs alert-retry" data-action="${esc(action)}">${icon('refresh', { size: 14 })} ${esc(actionLabel)}</button>`
    : '';
  return `<div class="alert alert-error" role="alert">${icon('alert', { size: 18 })}<div class="alert-body">${esc(message)}</div>${btn}</div>`;
}

function emptyState({ iconName = 'info', title, text = '', actionHtml = '', art = '', compact = false }) {
  return `<div class="empty-state ${compact ? 'empty-state-compact' : ''}">
    ${art || `<span class="empty-icon" aria-hidden="true">${icon(iconName, { size: 24 })}</span>`}
    <p class="empty-title">${esc(title)}</p>
    ${text ? `<p class="empty-text">${esc(text)}</p>` : ''}
    ${actionHtml ? `<div class="empty-action">${actionHtml}</div>` : ''}
  </div>`;
}

function currentYear() {
  return new Date().getFullYear();
}

/* ------------------------------------------------------------------ */
/* Shared chrome                                                       */
/* ------------------------------------------------------------------ */

function topbar({ crumb = '' } = {}) {
  const u = state.user || {};
  const name = u.username || 'Oyuncu';
  const role = roleLabel(u.role);
  return `<header class="topbar">
    <div class="shell topbar-inner">
      <div class="topbar-left">
        <a class="brand" href="#/lobby" aria-label="marketGame — oyun lobisine dön">${logomark(34)}${wordmark()}</a>
        ${crumb ? `<span class="topbar-crumb-sep" aria-hidden="true">/</span><span class="topbar-crumb">${esc(crumb)}</span>` : ''}
      </div>
      <div class="topbar-right">
        <button type="button" class="btn btn-ghost btn-sm topbar-help" data-action="open-help" aria-label="Nasıl Oynanır?">${icon('help', { size: 17 })}<span class="btn-label-md">Nasıl Oynanır?</span></button>
        <span class="topbar-divider" aria-hidden="true"></span>
        <div class="user-chip" title="${esc(`${name} · ${role}`)}">
          <span class="avatar avatar-sm ${avatarTone(u.id)}" aria-hidden="true">${esc(initials(name))}</span>
          <span class="user-chip-text">
            <span class="user-name">${esc(name)}</span>
            <span class="user-role">${esc(role)}</span>
          </span>
        </div>
        <button type="button" class="btn btn-ghost btn-sm topbar-logout" data-action="logout" aria-label="Çıkış yap">${icon('logout', { size: 17 })}<span class="btn-label-md">Çıkış</span></button>
      </div>
    </div>
  </header>`;
}

function siteFooter() {
  return `<footer class="site-footer">
    <div class="shell footer-inner">
      <div class="footer-brand">${logomark(22)}<span>marketGame · Elektrik Gün Öncesi Piyasa Simülasyonu</span></div>
      <div class="footer-meta">
        <span>API sözleşmesi v1</span>
        <span class="dot-sep" aria-hidden="true">·</span>
        <button type="button" class="link-btn" data-action="open-help">Nasıl Oynanır?</button>
      </div>
    </div>
  </footer>`;
}

/* ------------------------------------------------------------------ */
/* Auth (login / register)                                             */
/* ------------------------------------------------------------------ */

export function authView() {
  const isRegister = state.route.name === 'register';

  const art = `<aside class="auth-art" aria-label="marketGame hakkında">
    <header class="auth-brand">
      <a class="brand" href="#/login" aria-label="marketGame giriş">${logomark(36)}${wordmark()}</a>
      <span class="auth-brand-tag">Piyasa simülasyonu</span>
    </header>
    <div class="auth-art-body">
      <p class="eyebrow">ELEKTRİK GÜN ÖNCESİ PİYASASI · 24 SAATLİK TURLAR</p>
      <h1 class="auth-headline">Piyasayı oku.<br><em>Teklifini ver.</em><br>Şebekeyi dengele.</h1>
      <p class="auth-lead">Santralini yönet, rakiplerinle fiyatta yarış; takas fiyatını, talebi ve kârını canlı bir masada izle.</p>
      <ul class="auth-features">
        <li><span class="feature-icon">${icon('clock', { size: 17 })}</span><span><strong>24 saatlik teklif defteri</strong>Her saat için bloklu fiyat–miktar teklifleri</span></li>
        <li><span class="feature-icon">${icon('activity', { size: 17 })}</span><span><strong>Anlık takas ve uzlaştırma</strong>MCP, kabul edilen üretim, olaylar ve nakit akışı</span></li>
        <li><span class="feature-icon">${icon('ai', { size: 17 })}</span><span><strong>Yapay zekâ rakipler</strong>Tek başınıza oynarken otomatik AI Balanced rakibi</span></li>
      </ul>
      <div class="auth-art-chart">${heroArt()}</div>
    </div>
    <p class="auth-art-note">Eğitim ve simülasyon amaçlıdır; gerçek piyasa verisi veya gerçek para içermez.</p>
  </aside>`;

  return `<div class="auth-page">
    ${art}
    <main class="auth-panel" id="main-content" tabindex="-1">
      <div class="auth-card">
        <nav class="auth-tabs" aria-label="Hesap işlemleri">
          <a href="#/login" class="auth-tab ${!isRegister ? 'is-active' : ''}" ${!isRegister ? 'aria-current="page"' : ''}>Giriş Yap</a>
          <a href="#/register" class="auth-tab ${isRegister ? 'is-active' : ''}" ${isRegister ? 'aria-current="page"' : ''}>Kayıt Ol</a>
        </nav>
        ${isRegister ? registerForm() : loginForm()}
      </div>
      <p class="auth-foot">© ${currentYear()} marketGame · Elektrik Piyasası Simülasyonu · <button type="button" class="link-btn" data-action="open-help">Nasıl Oynanır?</button></p>
    </main>
  </div>`;
}

function loginForm() {
  const f = state.auth.login;
  const e = f.errors || {};
  const dis = f.pending ? 'disabled' : '';
  return `<form class="auth-form" data-form="login" novalidate aria-labelledby="auth-heading">
    <div class="auth-form-head">
      <p class="eyebrow">OYUNCU GİRİŞİ</p>
      <h2 class="auth-heading" id="auth-heading">Tekrar hoş geldiniz</h2>
      <p class="auth-sub">Hesabınıza giriş yapın ve masaya dönün.</p>
    </div>
    ${f.serverError ? `<div class="alert alert-error" role="alert">${icon('alert', { size: 18 })}<div>${esc(f.serverError)}</div></div>` : ''}
    <div class="field">
      <label class="field-label" for="login-username">Kullanıcı adı</label>
      <input class="input ${e.username ? 'is-invalid' : ''}" id="login-username" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="kullanıcı adınız" value="${esc(f.username)}" data-bind="auth.login.username" aria-invalid="${!!e.username}" ${describedBy(e.username ? 'login-username-err' : '')} ${dis}>
      ${fieldError('login-username-err', e.username)}
    </div>
    <div class="field">
      <label class="field-label" for="login-password">Şifre</label>
      <input class="input ${e.password ? 'is-invalid' : ''}" id="login-password" name="password" type="password" autocomplete="current-password" placeholder="••••••••" value="${esc(f.password)}" data-bind="auth.login.password" aria-invalid="${!!e.password}" ${describedBy(e.password ? 'login-password-err' : '')} ${dis}>
      ${fieldError('login-password-err', e.password)}
    </div>
    <button type="submit" class="btn btn-primary btn-lg btn-block" ${dis}>
      ${f.pending ? `${spinner('spinner-sm')}<span>Giriş yapılıyor…</span>` : `<span>Giriş Yap</span>${icon('arrowRight', { size: 18 })}`}
    </button>
    <p class="auth-switch">Hesabınız yok mu? <a class="link" href="#/register">Kayıt olun</a></p>
  </form>`;
}

function registerForm() {
  const f = state.auth.register;
  const e = f.errors || {};
  const dis = f.pending ? 'disabled' : '';
  const selectedRole = REGISTER_ROLES.find((r) => r.value === f.role);
  return `<form class="auth-form" data-form="register" novalidate aria-labelledby="auth-heading">
    <div class="auth-form-head">
      <p class="eyebrow">YENİ OYUNCU</p>
      <h2 class="auth-heading" id="auth-heading">Hesap oluşturun</h2>
      <p class="auth-sub">Birkaç saniyede kaydolun, ilk masanıza oturun.</p>
    </div>
    ${f.serverError ? `<div class="alert alert-error" role="alert">${icon('alert', { size: 18 })}<div>${esc(f.serverError)}</div></div>` : ''}
    <div class="field">
      <label class="field-label" for="register-username">Kullanıcı adı</label>
      <input class="input ${e.username ? 'is-invalid' : ''}" id="register-username" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="3–32 karakter" value="${esc(f.username)}" data-bind="auth.register.username" aria-invalid="${!!e.username}" ${describedBy(e.username ? 'register-username-err' : '')} ${dis}>
      ${fieldError('register-username-err', e.username)}
    </div>
    <div class="field">
      <label class="field-label" for="register-email">E-posta</label>
      <input class="input ${e.email ? 'is-invalid' : ''}" id="register-email" name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="ornek@sirket.com" value="${esc(f.email)}" data-bind="auth.register.email" aria-invalid="${!!e.email}" ${describedBy(e.email ? 'register-email-err' : '')} ${dis}>
      ${fieldError('register-email-err', e.email)}
    </div>
    <div class="field">
      <label class="field-label" for="register-password">Şifre</label>
      <input class="input ${e.password ? 'is-invalid' : ''}" id="register-password" name="password" type="password" autocomplete="new-password" placeholder="En az 6 karakter" value="${esc(f.password)}" data-bind="auth.register.password" aria-invalid="${!!e.password}" ${describedBy(e.password ? 'register-password-err' : 'register-password-hint')} ${dis}>
      ${e.password ? fieldError('register-password-err', e.password) : '<p class="field-hint" id="register-password-hint">En az 6 karakter kullanın.</p>'}
    </div>
    <div class="field">
      <label class="field-label" for="register-role">Rol</label>
      <select class="input select ${e.role ? 'is-invalid' : ''}" id="register-role" name="role" data-bind="auth.register.role" data-change="rerender" aria-invalid="${!!e.role}" ${describedBy(e.role ? 'register-role-err' : 'register-role-hint')} ${dis}>
        ${REGISTER_ROLES.map((r) => `<option value="${esc(r.value)}" ${f.role === r.value ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}
      </select>
      ${e.role ? fieldError('register-role-err', e.role) : `<p class="field-hint" id="register-role-hint">${esc(selectedRole ? selectedRole.hint : '')} Roller arasında üretici, perakendeci, trader ve gözlemci bulunur.</p>`}
    </div>
    <button type="submit" class="btn btn-primary btn-lg btn-block" ${dis}>
      ${f.pending ? `${spinner('spinner-sm')}<span>Hesap oluşturuluyor…</span>` : `<span>Hesap Oluştur</span>${icon('arrowRight', { size: 18 })}`}
    </button>
    <p class="auth-switch">Zaten hesabınız var mı? <a class="link" href="#/login">Giriş yapın</a></p>
  </form>`;
}

/* ------------------------------------------------------------------ */
/* Lobby                                                               */
/* ------------------------------------------------------------------ */

export function lobbyView() {
  const u = state.user || {};
  return `<div class="app-shell">
    ${topbar()}
    <main id="main-content" class="page" tabindex="-1">
      <section class="page-head" aria-labelledby="page-title">
        <div class="page-head-text">
          <p class="eyebrow">OYUN LOBİSİ</p>
          <h1 id="page-title" class="page-title">Masa sizi bekliyor, <em>${esc(u.username || 'oyuncu')}</em>.</h1>
          <p class="page-lead">Bir oyun kurun ya da hazırlık aşamasındaki bir masaya katılın; santralinizi alın ve ilk saatlik teklifinizi verin.</p>
        </div>
      </section>
      <div class="lobby-layout">
        <section class="lobby-games" aria-labelledby="games-heading">
          ${lobbyGamesList()}
        </section>
        <aside class="lobby-side" aria-label="Yeni oyun ve hızlı başlangıç">
          ${createGameCard()}
          ${lobbyGuideCard()}
        </aside>
      </div>
    </main>
    ${siteFooter()}
  </div>`;
}

function lobbyGamesList() {
  const l = state.lobby;
  const count = l.games.length;
  const active = l.games.filter((g) => g.status === 'in_progress').length;

  let body;
  if (l.loading && !l.loaded) {
    body = `<div class="game-list" aria-busy="true"><span class="sr-only">Oyunlar yükleniyor…</span>${'<div class="sk sk-card"></div>'.repeat(3)}</div>`;
  } else if (l.error && !l.loaded) {
    body = `<div class="card state-card">${emptyState({
      iconName: 'alert',
      title: 'Oyunlar yüklenemedi',
      text: l.error,
      actionHtml: `<button type="button" class="btn btn-primary" data-action="refresh-lobby">${icon('refresh', { size: 16 })} Tekrar dene</button>`,
    })}</div>`;
  } else if (count === 0) {
    body = lobbyEmptyState();
  } else {
    body = `${l.error ? errorBanner(l.error, 'refresh-lobby', 'Yenile') : ''}
      <div class="game-list ${l.refreshing ? 'is-refreshing' : ''}">
        ${l.games.map(gameCard).join('')}
      </div>`;
  }

  return `<div class="list-head">
      <div>
        <h2 class="section-heading" id="games-heading">Oyunlar ${l.loaded ? `<span class="count-chip">${count}</span>` : ''}</h2>
        <p class="list-sub">${l.loaded ? (count ? `${active} oyun şu anda devam ediyor · en yeni oyunlar üstte` : 'Henüz kurulmuş bir masa yok') : 'Oyun listesi getiriliyor…'}</p>
      </div>
      <div class="list-head-actions">
        <span class="last-updated">${l.lastUpdated ? `Son güncelleme ${esc(formatClock(l.lastUpdated))}` : ''}</span>
        <button type="button" class="btn btn-secondary btn-sm" data-action="refresh-lobby" ${l.refreshing || l.loading ? 'disabled' : ''}>
          <span class="${l.refreshing ? 'spin' : ''}">${icon('refresh', { size: 15 })}</span><span>${l.refreshing ? 'Yenileniyor…' : 'Yenile'}</span>
        </button>
      </div>
    </div>
    ${body}`;
}

function lobbyEmptyState() {
  const steps = [
    ['01', 'Oyunu kurun', 'Sağdaki formdan bir ad ve tur sayısıyla oyun oluşturun; oyun yöneticisi siz olursunuz.'],
    ['02', 'Şirketinizle katılın', 'Oyun sayfasında şirket adınızı ve rolünüzü seçin; başlangıç santralleriniz otomatik atanır.'],
    ['03', 'Saatlik teklif verin', '1–24 saatlerinin her biri için miktar (MW) ve fiyat (€/MWh) blokları gönderin.'],
    ['04', 'Turu ilerletin ve izleyin', 'Takas sonuçlarını, olayları ve sıralamayı görün; tek başınıza oynarken AI Balanced rakibiniz olur.'],
  ];
  return `<div class="card lobby-empty">
    ${emptyChartArt()}
    <h3 class="lobby-empty-title">İlk masayı siz kurun</h3>
    <p class="lobby-empty-text">Henüz oyun yok. Bir oyun oluşturup arkadaşlarınızı davet edin ya da tek başınıza yapay zekâ rakibine karşı oynayın.</p>
    <div class="onboard-grid">
      ${steps.map(([n, t, d]) => `<div class="onboard-step"><span class="onboard-num" aria-hidden="true">${n}</span><h4>${esc(t)}</h4><p>${esc(d)}</p></div>`).join('')}
    </div>
    <div class="lobby-empty-actions">
      <button type="button" class="btn btn-primary" data-action="focus-create">${icon('plus', { size: 16 })} Yeni oyun kur</button>
      <button type="button" class="btn btn-ghost" data-action="open-help">${icon('help', { size: 16 })} Nasıl Oynanır?</button>
    </div>
  </div>`;
}

function gameCard(game) {
  const id = num(game && game.id);
  if (id === null) return '';
  const players = Array.isArray(game.players) ? game.players : [];
  const count = num(game.player_count) ?? players.length;
  const maxTurns = num(game.max_turns) ?? 0;
  const currentTurn = num(game.current_turn) ?? 0;
  const pct = maxTurns > 0 ? Math.min(100, Math.max(0, (currentTurn / maxTurns) * 100)) : 0;
  const isMine = Number(game.created_by) === Number(state.user && state.user.id);
  const hasAi = players.some((p) => p && p.is_ai);
  const avatars = players.slice(0, 4).map((p) => `<span class="avatar avatar-xs ${avatarTone(p.id)}" aria-hidden="true">${esc(initials(p.company_name || p.username))}</span>`).join('');
  const extra = players.length > 4 ? `<span class="avatar avatar-xs avatar-more" aria-hidden="true">+${players.length - 4}</span>` : '';
  const href = `#/game/${id}`;
  return `<article class="game-card" aria-labelledby="game-title-${id}">
    <div class="game-card-top">
      ${statusBadge(game.status)}
      <span class="game-card-id mono">MASA #${esc(String(id).padStart(3, '0'))}</span>
      <span class="game-card-date">${icon('calendar', { size: 13 })} ${esc(formatDate(game.created_at))}</span>
    </div>
    <h3 class="game-card-title" id="game-title-${id}"><a href="${href}">${esc(game.name || 'İsimsiz oyun')}</a></h3>
    <div class="game-card-meta">
      <div class="game-turn">
        <span class="game-turn-label">Tur <strong class="mono">${esc(currentTurn)}</strong> / ${esc(maxTurns)}</span>
        <div class="progress progress-sm" role="progressbar" aria-label="Tur ilerlemesi" aria-valuemin="0" aria-valuemax="${esc(maxTurns)}" aria-valuenow="${esc(currentTurn)}"><span style="width:${pct.toFixed(1)}%"></span></div>
      </div>
      <div class="game-players">
        ${avatars || `<span class="game-players-empty">${icon('users', { size: 15 })}</span>`}${extra}
        <span class="game-players-label">${esc(formatNumber(count, 0))} oyuncu</span>
      </div>
    </div>
    ${isMine || hasAi ? `<div class="game-card-tags">
      ${isMine ? `<span class="tag tag-amber">${icon('shield', { size: 12 })} Yönetici: siz</span>` : ''}
      ${hasAi ? `<span class="tag tag-ai">${icon('ai', { size: 12 })} Yapay zekâ rakip</span>` : ''}
    </div>` : ''}
    <div class="game-card-foot">
      <span class="game-card-hint">${game.status === 'setup' ? 'Hazırlık aşamasında — katılıma açık' : game.status === 'in_progress' ? 'Takas sürüyor — masaya dönün' : 'Tamamlandı — sonuçları inceleyin'}</span>
      <a class="btn btn-secondary" href="${href}">Oyuna Aç ${icon('arrowRight', { size: 16 })}</a>
    </div>
  </article>`;
}

function createGameCard() {
  const f = state.lobby.create;
  const e = f.errors || {};
  const dis = f.pending ? 'disabled' : '';
  return `<section class="card create-card" aria-labelledby="create-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">YENİ OYUN</p>
        <h2 class="card-title" id="create-heading">Masa kur</h2>
      </div>
      <span class="card-icon tone-amber" aria-hidden="true">${icon('plus', { size: 20 })}</span>
    </div>
    <p class="card-desc">Oyunu kuran kişi oyun yöneticisi olur ve turları o ilerletir. Tek başınıza başlatırsanız size otomatik olarak yapay zekâ rakibi eklenir.</p>
    <form class="form-stack" data-form="create-game" novalidate>
      ${f.serverError ? `<div class="alert alert-error" role="alert">${icon('alert', { size: 18 })}<div>${esc(f.serverError)}</div></div>` : ''}
      <div class="field">
        <label class="field-label" for="create-name">Oyun adı</label>
        <input class="input ${e.name ? 'is-invalid' : ''}" id="create-name" name="name" type="text" maxlength="80" autocomplete="off" placeholder="örn. Perşembe Zirvesi" value="${esc(f.name)}" data-bind="lobby.create.name" aria-invalid="${!!e.name}" ${describedBy(e.name ? 'create-name-err' : '')} ${dis}>
        ${fieldError('create-name-err', e.name)}
      </div>
      <div class="field">
        <label class="field-label" for="create-max-turns">Maksimum tur</label>
        <input class="input input-mono ${e.max_turns ? 'is-invalid' : ''}" id="create-max-turns" name="max_turns" type="text" inputmode="numeric" autocomplete="off" placeholder="24" value="${esc(f.max_turns)}" data-bind="lobby.create.max_turns" aria-invalid="${!!e.max_turns}" ${describedBy(e.max_turns ? 'create-max-turns-err' : 'create-max-turns-hint')} ${dis}>
        ${e.max_turns ? fieldError('create-max-turns-err', e.max_turns) : '<p class="field-hint" id="create-max-turns-hint">1–100 tur arasında · varsayılan 24</p>'}
      </div>
      <button type="submit" class="btn btn-primary btn-lg btn-block" ${dis}>
        ${f.pending ? `${spinner('spinner-sm')}<span>Oluşturuluyor…</span>` : `${icon('plus', { size: 17 })}<span>Oyunu Oluştur</span>`}
      </button>
    </form>
  </section>`;
}

function lobbyGuideCard() {
  const steps = ['Oyun kur ya da katıl', 'Santrallerini incele', 'Saatlik teklifini gönder', 'Turu ilerlet, sonuçları izle'];
  return `<section class="card guide-card" aria-labelledby="guide-heading">
    <p class="eyebrow">HIZLI BAŞLANGIÇ</p>
    <h2 class="card-title card-title-sm" id="guide-heading">Dört adımda masa</h2>
    <ol class="guide-steps">
      ${steps.map((s, i) => `<li><span class="guide-num" aria-hidden="true">${i + 1}</span><span>${esc(s)}</span></li>`).join('')}
    </ol>
    <button type="button" class="btn btn-ghost btn-sm btn-block" data-action="open-help">${icon('help', { size: 15 })} Tüm rehberi aç</button>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* Game dashboard                                                      */
/* ------------------------------------------------------------------ */

function isMaster(game) {
  const u = state.user;
  if (!u || !game) return false;
  const role = String(u.role || '').toLowerCase();
  return Number(game.created_by) === Number(u.id) || role === 'admin' || role === 'gm';
}

export function gameView() {
  const g = state.game;
  const d = g.data;

  if (!d) {
    if (g.error) {
      return `<div class="app-shell">
        ${topbar()}
        <main id="main-content" class="page" tabindex="-1">
          <div class="card state-card game-error-state">
            <span class="state-icon tone-red" aria-hidden="true">${icon('alert', { size: 28 })}</span>
            <h1 class="state-title" id="page-title">Oyun yüklenemedi</h1>
            <p class="state-text">${esc(g.error)}</p>
            <div class="state-actions">
              <button type="button" class="btn btn-primary" data-action="retry-game">${icon('refresh', { size: 16 })} Tekrar dene</button>
              <a class="btn btn-ghost" href="#/lobby">${icon('arrowLeft', { size: 16 })} Lobiye dön</a>
            </div>
          </div>
        </main>
        ${siteFooter()}
      </div>`;
    }
    return `<div class="app-shell">
      ${topbar()}
      <main id="main-content" class="page" tabindex="-1">${gameSkeleton()}</main>
      ${siteFooter()}
    </div>`;
  }

  const master = isMaster(d);
  return `<div class="app-shell">
    ${topbar({ crumb: truncate(d.name, 26) })}
    ${ticker(d)}
    <main id="main-content" class="page game-page" tabindex="-1">
      ${gameHero(d, master)}
      ${gameBanners(d, master)}
      ${g.error ? `<div class="game-inline-error">${errorBanner(g.error, 'retry-game', 'Yenile')}</div>` : ''}
      ${kpiRow(d)}
      ${sectionNav()}
      ${playersPortfolioRow()}
      ${biddingSection()}
      ${marketSection()}
      ${leaderboardSection()}
    </main>
    ${siteFooter()}
  </div>`;
}

function truncate(value, max) {
  const s = String(value ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function gameSkeleton() {
  return `<div class="game-skeleton" aria-busy="true">
    <span class="sr-only">Oyun yükleniyor…</span>
    <div class="sk sk-line sk-w-20"></div>
    <div class="sk sk-title sk-w-55"></div>
    <div class="sk sk-line sk-w-40"></div>
    <div class="sk sk-bar"></div>
    <div class="sk-row">${'<div class="sk sk-tile"></div>'.repeat(6)}</div>
    <div class="sk-row sk-row-2"><div class="sk sk-block"></div><div class="sk sk-block"></div></div>
    <div class="sk sk-block sk-block-lg"></div>
  </div>`;
}

function ticker(d) {
  const g = state.game;
  const s = g.stats;
  const items = [];
  items.push(['Durum', gameStatusMeta(d.status).label]);
  items.push(['Tur', `${d.current_turn} / ${d.max_turns}`]);
  if (s) {
    items.push(['Ort. MCP', formatPrice(s.average_mcp)]);
    items.push(['Talep karşılama', formatPercent(s.demand_met_pct)]);
    items.push(['Toplam enerji', formatMwh(s.total_energy_traded_mwh)]);
  }
  if (g.joined && g.myPlayer) items.push(['Nakit', formatMoney(g.myPlayer.cash_balance)]);
  return `<div class="ticker" role="region" aria-label="Piyasa özeti">
    <div class="shell ticker-inner">
      <span class="ticker-label">${icon('activity', { size: 14 })} PİYASA ÖZETİ</span>
      ${items.map(([k, v]) => `<span class="ticker-item"><span class="ticker-key">${esc(k)}</span><span class="ticker-val">${esc(v)}</span></span>`).join('<span class="ticker-sep" aria-hidden="true">◆</span>')}
    </div>
  </div>`;
}

function gameHero(d, master) {
  const g = state.game;
  const processed = num(d.last_processed_turn) ?? 0;
  const maxTurns = num(d.max_turns) ?? 0;
  const currentTurn = num(d.current_turn) ?? 0;
  const pct = maxTurns > 0 ? Math.min(100, Math.max(0, (processed / maxTurns) * 100)) : 0;
  const players = g.players.length ? g.players : (Array.isArray(d.players) ? d.players : []);
  const myCompany = g.joined && g.myPlayer ? g.myPlayer.company_name : '';
  return `<section class="game-hero" aria-labelledby="page-title">
    <div class="game-hero-main">
      <a class="back-link" href="#/lobby">${icon('arrowLeft', { size: 15 })} Lobiye dön</a>
      <p class="eyebrow">OYUN MASASI · #${esc(d.id)}</p>
      <h1 id="page-title" class="game-title">${esc(d.name || 'İsimsiz oyun')}</h1>
      <div class="game-meta">
        ${statusBadge(d.status)}
        <span class="meta-pill">${icon('clock', { size: 15 })} Tur <strong class="mono">${esc(currentTurn)}</strong> / <span class="mono">${esc(maxTurns)}</span></span>
        <span class="meta-pill">${icon('users', { size: 15 })} ${esc(formatNumber(players.length, 0))} oyuncu</span>
        <span class="meta-pill">${icon('calendar', { size: 15 })} ${esc(formatDate(d.created_at))}</span>
        ${myCompany ? `<span class="meta-pill meta-pill-company">${icon('building', { size: 15 })} ${esc(myCompany)}</span>` : ''}
        ${master ? `<span class="badge badge-master">${icon('shield', { size: 13 })} Oyun yöneticisi: siz</span>` : ''}
      </div>
      <div class="turn-progress-wrap">
        <div class="turn-progress-label"><span>İşlenen tur</span><span class="mono">${esc(processed)} / ${esc(maxTurns)}</span></div>
        <div class="progress" role="progressbar" aria-label="İşlenen tur ilerlemesi" aria-valuemin="0" aria-valuemax="${esc(maxTurns)}" aria-valuenow="${esc(processed)}"><span style="width:${pct.toFixed(1)}%"></span></div>
      </div>
    </div>
    <div class="game-hero-actions">
      <button type="button" class="btn btn-secondary btn-sm" data-action="refresh-game" ${g.refreshing ? 'disabled' : ''}>
        <span class="${g.refreshing ? 'spin' : ''}">${icon('refresh', { size: 16 })}</span><span>${g.refreshing ? 'Yenileniyor…' : 'Yenile'}</span>
      </button>
      <span class="last-updated" aria-live="off">${g.lastUpdated ? `Son güncelleme ${esc(formatClock(g.lastUpdated))}` : 'Henüz güncellenmedi'}</span>
    </div>
  </section>`;
}

function gameBanners(d, master) {
  const g = state.game;
  const out = [];
  const status = d.status;

  if (status === 'setup' && !g.joined) {
    out.push(joinCard(d));
  } else if (g.joined && status === 'setup') {
    out.push(`<div class="notice notice-teal" role="status">${icon('check', { size: 18 })}<div><strong>Katıldınız: ${esc(g.myPlayer && g.myPlayer.company_name ? g.myPlayer.company_name : 'Şirketiniz')}</strong><span> Oyun yöneticisinin oyunu başlatması bekleniyor. Oyun başladığında bu sayfadan teklif verebilirsiniz.</span></div></div>`);
  } else if (!g.joined && (status === 'in_progress' || status === 'completed')) {
    out.push(`<div class="notice notice-info" role="status">${icon('info', { size: 18 })}<div>Bu oyun ${status === 'in_progress' ? 'çoktan başladı; geç katılım kapalı' : 'tamamlandı'}. Yine de oyuncuları, piyasa sonuçlarını ve sıralamayı izleyebilirsiniz.</div></div>`);
  }

  if (g.myPlayerError) {
    out.push(errorBanner(`Oyuncu bilgileriniz yüklenemedi: ${g.myPlayerError}`, 'retry-game', 'Yenile'));
  }

  if (master) out.push(masterCard(d));
  return out.join('');
}

function joinCard() {
  const f = state.joinForm || createJoinForm();
  const e = f.errors || {};
  const dis = f.pending ? 'disabled' : '';
  return `<section class="join-card card" aria-labelledby="join-heading">
    <div class="join-intro">
      <p class="eyebrow">OYUNA KATIL</p>
      <h2 class="join-title" id="join-heading">Bu masaya oturun</h2>
      <p class="join-lead">Oyun hazırlık aşamasında. Şirket adınızı ve rolünüzü seçin; başlangıç santralleriniz otomatik olarak atanacak ve oyun başladığında hemen teklif verebileceksiniz.</p>
      <ul class="join-points">
        <li>${icon('checkSimple', { size: 16 })}<span>Başlangıç portföyü: gaz + rüzgâr ya da kömür + güneş santralleri</span></li>
        <li>${icon('checkSimple', { size: 16 })}<span>Kullanılabilir kapasite = kapasite × doluluk oranı</span></li>
        <li>${icon('checkSimple', { size: 16 })}<span>Katıldıktan sonra oyun yöneticisi başlatana dek beklersiniz</span></li>
      </ul>
    </div>
    <form class="join-form" data-form="join-game" novalidate>
      ${f.serverError ? `<div class="alert alert-error" role="alert">${icon('alert', { size: 18 })}<div>${esc(f.serverError)}</div></div>` : ''}
      <div class="field">
        <label class="field-label" for="join-company">Şirket adı</label>
        <input class="input ${e.company_name ? 'is-invalid' : ''}" id="join-company" name="company_name" type="text" maxlength="60" autocomplete="organization" placeholder="örn. Anadolu Enerji" value="${esc(f.company_name)}" data-bind="joinForm.company_name" aria-invalid="${!!e.company_name}" ${describedBy(e.company_name ? 'join-company-err' : '')} ${dis}>
        ${fieldError('join-company-err', e.company_name)}
      </div>
      <div class="field">
        <label class="field-label" for="join-role">Oyun içi rol</label>
        <select class="input select" id="join-role" name="role" data-bind="joinForm.role" ${dis}>
          ${JOIN_ROLES.map((r) => `<option value="${esc(r.value)}" ${f.role === r.value ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}
        </select>
        <p class="field-hint">Rolünüz masadaki görünürlüğünüzü belirler; genco ve trader teklif verebilir.</p>
      </div>
      <button type="submit" class="btn btn-primary btn-lg btn-block" ${dis}>
        ${f.pending ? `${spinner('spinner-sm')}<span>Katılınıyor…</span>` : `${icon('arrowRight', { size: 17 })}<span>Oyuna Katıl</span>`}
      </button>
    </form>
  </section>`;
}

function masterCard(d) {
  const g = state.game;
  const status = d.status;
  let title = '';
  let text = '';
  let action = '';
  let iconName = 'shield';

  if (status === 'setup') {
    const players = g.players.length ? g.players : (Array.isArray(d.players) ? d.players : []);
    const humans = players.filter((p) => p && !p.is_ai).length;
    const canStart = humans >= 1;
    const aiNote = humans === 1
      ? 'Tek başınıza başlatıyorsunuz: size otomatik olarak AI Balanced adlı yapay zekâ rakibi eklenecek.'
      : humans > 1
        ? `${humans} insan oyuncuyla başlıyorsunuz; ek yapay zekâ rakibi eklenmez.`
        : 'Henüz insan oyuncu yok.';
    title = 'Oyunu başlatmaya hazır mısınız?';
    text = `Başlat, oyunu “Devam Ediyor” durumuna alır ve 1. turu açar. Yapay zekâ rakipler her tur için otomatik teklif verir. ${aiNote}`;
    action = `<button type="button" class="btn btn-primary btn-lg" data-action="start-game" ${canStart ? '' : 'disabled'}>${icon('play', { size: 16 })} Oyunu Başlat</button>
      ${canStart ? '' : `<p class="master-hint">${icon('info', { size: 14 })} Başlatmak için en az 1 insan oyuncu katılmalı.</p>`}`;
  } else if (status === 'in_progress') {
    title = `Tur ${d.current_turn} takasa hazır`;
    text = `Turu ilerletmek ${d.current_turn}. tur için piyasa takasını çalıştırır: teklifler eşleşir, uzlaştırma yapılır, rastgele talep ve bakım olayları uygulanır. İşlem geri alınamaz.`;
    action = `<button type="button" class="btn btn-primary btn-lg" data-action="advance-turn">${icon('step', { size: 16 })} Turu İlerlet · Tur ${esc(d.current_turn)}</button>`;
  } else {
    iconName = 'flag';
    title = 'Oyun tamamlandı';
    text = `Tüm ${d.max_turns} tur işlendi. Sonuçları, fiyat geçmişini ve final sıralamasını inceleyebilirsiniz.`;
    action = `<button type="button" class="btn btn-secondary" data-action="scroll-to" data-target="section-siralama">${icon('trophy', { size: 16 })} Final sıralaması</button>`;
  }

  return `<section class="master-card" aria-label="Oyun yöneticisi kontrolleri">
    <div class="master-icon" aria-hidden="true">${icon(iconName, { size: 24 })}</div>
    <div class="master-text">
      <p class="eyebrow eyebrow-dark">OYUN YÖNETİCİSİ KONTROLÜ</p>
      <h2 class="master-title">${esc(title)}</h2>
      <p class="master-desc">${esc(text)}</p>
    </div>
    <div class="master-action">${action}</div>
  </section>`;
}

/* ---- KPI tiles ---------------------------------------------------- */

function kpiRow(d) {
  const g = state.game;
  const s = g.stats;
  const perf = g.performance || {};
  const p = g.myPlayer || {};
  const tiles = [];

  if (g.joined) {
    const cash = num(perf.cash_balance) ?? num(p.cash_balance);
    tiles.push(kpiTile({
      label: 'Nakit',
      iconName: 'wallet',
      tone: 'amber',
      value: formatMoneyCompact(cash),
      sub: formatMoney(cash),
    }));

    const profit = num(perf.cumulative_profit) ?? num(p.cumulative_profit);
    const net = num(perf.net_profit);
    tiles.push(kpiTile({
      label: 'Kümülatif Kâr',
      iconName: 'trendUp',
      tone: profit !== null && profit < 0 ? 'red' : 'teal',
      value: formatSignedMoney(profit),
      valueClass: profit !== null && profit > 0 ? 'text-teal' : profit !== null && profit < 0 ? 'text-red' : '',
      sub: net !== null ? `Net kâr ${formatSignedMoney(net)}` : 'Toplam gelir − toplam maliyet',
    }));

    const share = perf.market_share_pct;
    const acc = perf.acceptance_rate;
    tiles.push(kpiTile({
      label: 'Piyasa Payı',
      iconName: 'target',
      tone: 'blue',
      value: formatPercent(share),
      sub: num(acc) !== null ? `Kabul oranı ${formatPercent(acc)}` : 'Kabul edilen üretimdeki payınız',
    }));
  }

  const hours = g.results && Array.isArray(g.results.hours) ? g.results.hours.slice().sort((a, b) => (num(a.hour) || 0) - (num(b.hour) || 0)) : [];
  const prices = hours.map((h) => num(h.clearing_price)).filter((v) => v !== null);
  tiles.push(kpiTile({
    label: 'Ortalama MCP',
    iconName: 'activity',
    tone: 'amber',
    value: s ? formatPrice(s.average_mcp) : '—',
    sub: s && num(s.min_mcp) !== null && num(s.max_mcp) !== null
      ? `En düşük ${formatPrice(s.min_mcp)} · En yüksek ${formatPrice(s.max_mcp)}`
      : 'Piyasa takas fiyatı',
    extra: prices.length > 1 ? sparkline(prices, { id: 'kpiSpark', tone: 'amber' }) : '',
  }));

  const met = num(s && s.demand_met_pct);
  tiles.push(kpiTile({
    label: 'Talep Karşılama',
    iconName: 'gauge',
    tone: 'teal',
    value: s ? formatPercent(s.demand_met_pct) : '—',
    sub: 'Karşılanan talebin oranı',
    extra: met !== null ? `<div class="meter meter-teal"><span style="width:${Math.max(0, Math.min(100, met))}%"></span></div>` : '',
  }));

  const cleared = num(s && s.total_turns_cleared) ?? num(d.last_processed_turn) ?? 0;
  tiles.push(kpiTile({
    label: 'İşlenen Tur',
    iconName: 'layers',
    tone: 'slate',
    value: `${formatNumber(cleared, 0)} / ${formatNumber(d.max_turns, 0)}`,
    sub: s ? `Toplam ${formatMwh(s.total_energy_traded_mwh)} enerji` : 'Henüz tur işlenmedi',
  }));

  return `<section class="kpi-grid" aria-label="Özet göstergeler">${tiles.join('')}</section>`;
}

function kpiTile({ label, iconName, tone = 'amber', value, sub = '', extra = '', valueClass = '' }) {
  return `<div class="kpi-tile">
    <div class="kpi-top"><span class="kpi-icon tone-${tone}" aria-hidden="true">${icon(iconName, { size: 16 })}</span><span class="kpi-label">${esc(label)}</span></div>
    <div class="kpi-value mono ${valueClass}">${esc(value)}</div>
    ${sub ? `<div class="kpi-sub">${esc(sub)}</div>` : ''}
    ${extra}
  </div>`;
}

function sectionNav() {
  const links = [
    ['section-oyuncular', '01', 'Oyuncular'],
    ['section-santraller', '02', 'Santraller'],
    ['section-teklifler', '03', 'Teklifler'],
    ['section-piyasa', '04', 'Piyasa Sonuçları'],
    ['section-siralama', '05', 'Sıralama'],
  ];
  return `<nav class="section-nav" aria-label="Sayfa bölümleri">
    <div class="shell section-nav-inner">
      ${links.map(([id, n, label]) => `<button type="button" class="chip-nav" data-action="scroll-to" data-target="${id}"><span class="chip-num" aria-hidden="true">${n}</span><span>${esc(label)}</span></button>`).join('')}
    </div>
  </nav>`;
}

/* ---- Players & portfolio ------------------------------------------ */

function playersPortfolioRow() {
  return `<div class="grid-12 game-section">
    <div class="col-5">${playersCard()}</div>
    <div class="col-7">${portfolioCard()}</div>
  </div>`;
}

function playersCard() {
  const g = state.game;
  const players = g.players.length ? g.players : (Array.isArray(g.data.players) ? g.data.players : []);
  const rows = players.map((p) => {
    const me = !p.is_ai && Number(p.user_id) === Number(state.user && state.user.id);
    return `<li class="player-row ${me ? 'is-me' : ''}">
      <span class="avatar ${avatarTone(p.id)}" aria-hidden="true">${esc(initials(p.company_name || p.username))}</span>
      <div class="player-main">
        <div class="player-name-line">
          <span class="player-company">${esc(p.company_name || p.username || 'Oyuncu')}</span>
          ${me ? '<span class="tag tag-you">Siz</span>' : ''}
          ${p.is_ai ? `<span class="tag tag-ai">${icon('ai', { size: 12 })} Yapay Zekâ</span>` : ''}
        </div>
        <div class="player-sub">
          <span class="player-username">@${esc(p.username || '—')}</span>
          <span class="dot-sep" aria-hidden="true">·</span>
          <span class="role-chip">${esc(roleLabel(p.role))}</span>
        </div>
      </div>
      <div class="player-cash">
        <span class="player-cash-label">Nakit</span>
        <span class="mono player-cash-value">${esc(formatMoney(p.cash_balance))}</span>
      </div>
    </li>`;
  }).join('');

  return `<section class="card players-card" id="section-oyuncular" aria-labelledby="players-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">MASA</p>
        <h2 class="card-title" id="players-heading">Oyuncular <span class="count-chip">${players.length}</span></h2>
      </div>
      <span class="card-icon tone-blue" aria-hidden="true">${icon('users', { size: 20 })}</span>
    </div>
    ${g.playersError ? `<p class="inline-warn">${icon('alert', { size: 14 })} Oyuncu listesi yenilenemedi: ${esc(g.playersError)}</p>` : ''}
    ${players.length
      ? `<ul class="player-list">${rows}</ul>`
      : emptyState({ iconName: 'users', title: 'Henüz oyuncu yok', text: 'İlk katılan siz olun; oyun başladığında yapay zekâ rakibi de masaya eklenir.', compact: true })}
  </section>`;
}

function genTone(type) {
  const t = String(type ?? '').toLowerCase();
  if (t === 'gas' || t === 'solar') return 'amber';
  if (t === 'wind') return 'teal';
  if (t === 'hydro') return 'blue';
  return 'slate';
}

function portfolioCard() {
  const g = state.game;
  const d = g.data;
  const gens = Array.isArray(g.generators) ? g.generators : [];
  const head = `<div class="card-head">
      <div>
        <p class="eyebrow">ÜRETİM VARLIKLARI</p>
        <h2 class="card-title" id="portfolio-heading">Portföyünüz ${g.joined && gens.length ? `<span class="count-chip">${gens.length}</span>` : ''}</h2>
      </div>
      <span class="card-icon tone-teal" aria-hidden="true">${icon('plant', { size: 20 })}</span>
    </div>`;

  let body;
  if (g.myPlayerError) {
    body = errorBanner(`Portföyünüz yüklenemedi: ${g.myPlayerError}`, 'retry-game', 'Yenile');
  } else if (!g.joined) {
    body = emptyState({
      iconName: 'plant',
      title: 'Henüz bir portföyünüz yok',
      text: d.status === 'setup'
        ? 'Yukarıdaki “Bu masaya oturun” formuyla katılın; başlangıç santralleriniz otomatik olarak burada listelenir.'
        : 'Bu oyuna katılmadınız. Portföyler yalnızca sahiplerine görünür; oyuncuları ve piyasa sonuçlarını izleyebilirsiniz.',
      compact: true,
    });
  } else if (!gens.length) {
    body = emptyState({ iconName: 'plant', title: 'Portföyünüzde santral görünmüyor', text: 'Size atanmış bir santral bulunamadı. Oyun yöneticisiyle görüşün.', compact: true });
  } else {
    body = `<div class="gen-grid">${gens.map(genCard).join('')}</div>`;
  }

  return `<section class="card portfolio-card" id="section-santraller" aria-labelledby="portfolio-heading">${head}${body}</section>`;
}

function genCard(gen) {
  const tone = genStatusTone(gen.status);
  const cap = num(gen.capacity_mw);
  const avail = num(gen.availability);
  const avPct = avail === null ? null : Math.max(0, Math.min(100, avail * 100));
  const usable = cap !== null && avail !== null ? cap * avail : null;
  const maint = gen.maintenance_end_turn;
  const co2 = num(gen.co2_ton_per_mwh);
  const maintNote = maint !== null && maint !== undefined
    ? `<p class="gen-maint">${icon('hourglass', { size: 14 })} Bakım ${esc(maint)}. turda sona eriyor</p>`
    : tone !== 'online'
      ? `<p class="gen-maint gen-maint-muted">${icon('info', { size: 14 })} ${tone === 'maintenance' ? 'Santral bakımda; teklif verilemez.' : 'Santral çevrimdışı; teklif verilemez.'}</p>`
      : '';

  return `<article class="gen-card gen-${tone}">
    <div class="gen-head">
      <span class="gen-icon tone-${genTone(gen.gen_type)}" aria-hidden="true">${icon(genIconName(gen.gen_type), { size: 20 })}</span>
      <div class="gen-title">
        <h3 class="gen-name">${esc(gen.name || 'Santral')}</h3>
        <p class="gen-type">${esc(genTypeLabel(gen.gen_type))} · Bara #${esc(gen.bus_id ?? '—')}</p>
      </div>
      ${genStatusBadge(gen.status)}
    </div>
    <dl class="gen-stats">
      <div><dt>Kapasite</dt><dd class="mono">${esc(cap === null ? '—' : formatMw(cap, 0))}</dd></div>
      <div><dt>Marjinal maliyet</dt><dd class="mono">${esc(formatPrice(gen.marginal_cost))}</dd></div>
      <div><dt>Kullanılabilir kapasite</dt><dd class="mono">${esc(usable === null ? '—' : formatMw(usable, 1))}</dd></div>
      <div><dt>CO₂ yoğunluğu</dt><dd class="mono">${co2 === null ? '—' : esc(`${formatNumber(co2, 2)} t/MWh`)}</dd></div>
    </dl>
    <div class="gen-avail">
      <div class="gen-avail-label"><span>Doluluk oranı</span><span class="mono">${esc(avPct === null ? '—' : formatPercent(avPct, 0))}</span></div>
      <div class="meter meter-teal" role="img" aria-label="Doluluk oranı ${esc(avPct === null ? 'bilinmiyor' : formatPercent(avPct, 0))}"><span style="width:${avPct === null ? 0 : avPct}%"></span></div>
      <p class="gen-avail-hint">Kullanılabilir kapasite = kapasite × doluluk${usable !== null ? ` = ${esc(formatMw(usable, 1))}` : ''}</p>
    </div>
    ${maintNote}
  </article>`;
}

/* ---- Bidding ------------------------------------------------------ */

function biddingSection() {
  const g = state.game;
  const d = g.data;

  if (!g.joined) {
    const text = d.status === 'setup'
      ? 'Oyun hazırlık aşamasında. Yukarıdaki “Bu masaya oturun” formuyla katıldığınızda teklif defteriniz açılır ve size başlangıç santralleri atanır.'
      : 'Bu oyuna katılmadınız; teklif veremezsiniz. Oyuncuları, piyasa sonuçlarını ve sıralamayı izlemeye devam edebilirsiniz.';
    return `<section class="card bidding-closed" id="section-teklifler" aria-labelledby="bids-closed-heading">
      <div class="card-head">
        <div><p class="eyebrow">TEKLİF DEFTERİ</p><h2 class="card-title" id="bids-closed-heading">Teklifler</h2></div>
        <span class="card-icon tone-slate" aria-hidden="true">${icon('send', { size: 20 })}</span>
      </div>
      ${emptyState({ iconName: 'send', title: 'Teklif vermek için oyuna katılın', text, compact: true })}
    </section>`;
  }

  return `<section class="game-section" id="section-teklifler" aria-label="Teklifler">
    <div class="grid-12">
      <div class="col-6">${bidFormCard()}</div>
      <div class="col-6">${bidsListCard()}</div>
    </div>
  </section>`;
}

function genOptionLabel(gen) {
  const tone = genStatusTone(gen.status);
  const base = `${gen.name || 'Santral'} · ${genTypeLabel(gen.gen_type)} · ${formatMw(gen.capacity_mw, 0)}`;
  if (tone === 'maintenance') return `${base} (bakımda)`;
  if (tone === 'offline') return `${base} (çevrimdışı)`;
  return base;
}

function bidFormCard() {
  const g = state.game;
  const d = g.data;
  const bf = state.bidForm;
  const inProgress = d.status === 'in_progress';
  const gens = Array.isArray(g.generators) ? g.generators : [];
  const selected = gens.find((x) => Number(x.id) === Number(bf.generatorId)) || null;
  const err = bf.errors || { generator: '', form: '', blocks: [] };
  const blocks = Array.isArray(bf.blocks) && bf.blocks.length ? bf.blocks : [{ quantity_mw: '', price_eur_per_mwh: '' }];
  const editing = !!bf.editingBidId;
  const activeHours = new Set(
    (g.bids || []).filter((b) => b && Number(b.generator_id) === Number(bf.generatorId)).map((b) => Number(b.delivery_hour))
  );

  const lockNotice = inProgress ? '' : `<div class="alert ${d.status === 'completed' ? 'alert-info' : 'alert-warn'}">${icon(d.status === 'completed' ? 'lock' : 'clock', { size: 18 })}<div>${d.status === 'completed'
    ? 'Oyun tamamlandığı için yeni teklif verilemez. Teklif geçmişinizi sağdaki listeden inceleyebilirsiniz.'
    : 'Oyun henüz başlamadı. Oyun yöneticisi “Oyunu Başlat” dediğinde teklif verebilirsiniz.'}</div></div>`;

  const editBanner = editing
    ? `<div class="edit-banner" role="status">${icon('edit', { size: 16 })}<div><strong>Düzenleniyor:</strong> ${esc(bf.editingLabel)} <span class="muted">— değişiklikleri yapıp “Teklifi Güncelle”ye basın.</span></div><button type="button" class="btn btn-ghost btn-xs" data-action="bid-cancel-edit">Vazgeç</button></div>`
    : '';

  const blockRows = blocks.map((block, i) => {
    const qErr = (err.blocks && err.blocks[i] && err.blocks[i].quantity_mw) || '';
    const pErr = (err.blocks && err.blocks[i] && err.blocks[i].price_eur_per_mwh) || '';
    return `<div class="block-row">
      <span class="block-index" aria-hidden="true">${i + 1}</span>
      <div class="block-cell">
        <label class="sr-only" for="bid-block-${i}-qty">${i + 1}. blok miktar (MW)</label>
        <div class="input-affix">
          <input class="input input-mono ${qErr ? 'is-invalid' : ''}" id="bid-block-${i}-qty" type="text" inputmode="decimal" autocomplete="off" placeholder="örn. 100" value="${esc(block.quantity_mw)}" data-bind="bidForm.blocks.${i}.quantity_mw" data-revalidate="bid" aria-invalid="${!!qErr}" ${describedBy(qErr ? `bid-block-${i}-qty-err` : '')}>
          <span class="affix" aria-hidden="true">MW</span>
        </div>
        ${qErr ? fieldError(`bid-block-${i}-qty-err`, qErr) : ''}
      </div>
      <div class="block-cell">
        <label class="sr-only" for="bid-block-${i}-price">${i + 1}. blok fiyat (€/MWh)</label>
        <div class="input-affix">
          <input class="input input-mono ${pErr ? 'is-invalid' : ''}" id="bid-block-${i}-price" type="text" inputmode="decimal" autocomplete="off" placeholder="örn. 45" value="${esc(block.price_eur_per_mwh)}" data-bind="bidForm.blocks.${i}.price_eur_per_mwh" data-revalidate="bid" aria-invalid="${!!pErr}" ${describedBy(pErr ? `bid-block-${i}-price-err` : '')}>
          <span class="affix" aria-hidden="true">€/MWh</span>
        </div>
        ${pErr ? fieldError(`bid-block-${i}-price-err`, pErr) : ''}
      </div>
      <button type="button" class="icon-btn icon-btn-danger block-remove" data-action="bid-remove-block" data-index="${i}" aria-label="${i + 1}. bloğu kaldır" ${blocks.length <= 1 ? 'disabled' : ''}>${icon('trash', { size: 16 })}</button>
    </div>`;
  }).join('');

  return `<section class="card bid-form-card" aria-labelledby="bid-form-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">TEKLİF FORMU</p>
        <h2 class="card-title" id="bid-form-heading">Saatlik teklif ver</h2>
      </div>
      <span class="card-icon tone-amber" aria-hidden="true">${icon('send', { size: 20 })}</span>
    </div>
    <form class="bid-form" data-form="bid" novalidate aria-labelledby="bid-form-heading">
      ${lockNotice}
      ${editBanner}
      ${bf.generalError ? `<div class="alert alert-error" role="alert">${icon('alert', { size: 18 })}<div>${esc(bf.generalError)}</div></div>` : ''}
      <p class="hint-strip">${icon('info', { size: 15 })}<span>Her tur için 1–24 saatlerine teklif verin; oyun yöneticisi turu ilerlettiğinde teklifler eşleşir.</span></p>
      <fieldset class="bid-fieldset" ${inProgress ? '' : 'disabled'}>
        <legend class="sr-only">Teklif bilgileri</legend>
        <div class="field">
          <label class="field-label" for="bid-generator">Santral</label>
          <select class="input select ${err.generator ? 'is-invalid' : ''}" id="bid-generator" data-bind="bidForm.generatorId" data-change="bid-generator" aria-invalid="${!!err.generator}" ${describedBy(err.generator ? 'bid-generator-err' : '')} ${gens.length ? '' : 'disabled'}>
            ${gens.length ? '' : '<option value="">Portföyünüzde santral yok</option>'}
            ${gens.map((gen) => `<option value="${esc(gen.id)}" ${Number(gen.id) === Number(bf.generatorId) ? 'selected' : ''} ${genStatusTone(gen.status) !== 'online' ? 'disabled' : ''}>${esc(genOptionLabel(gen))}</option>`).join('')}
          </select>
          ${err.generator ? fieldError('bid-generator-err', err.generator) : ''}
          ${selected ? `<p class="gen-context">${icon(genIconName(selected.gen_type), { size: 14 })}<span><span class="mono">${esc(formatMw(selected.capacity_mw, 0))}</span> kapasite · <span class="mono">${esc(formatMw((num(selected.capacity_mw) ?? 0) * (num(selected.availability) ?? 0), 1))}</span> kullanılabilir (${esc(formatPercent((num(selected.availability) ?? 0) * 100, 0))} doluluk) · marjinal maliyet <span class="mono">${esc(formatPrice(selected.marginal_cost))}</span> · ${esc(genStatusLabel(selected.status))}</span></p>` : ''}
        </div>

        <div class="field">
          <div class="field-label-row">
            <span class="field-label" id="bid-hour-label">Teslim saati</span>
            <span class="hour-legend"><i class="hour-dot" aria-hidden="true"></i> Bu santral için aktif teklif</span>
          </div>
          <div class="hour-grid" role="group" aria-labelledby="bid-hour-label">
            ${HOURS.map((h) => `<button type="button" id="hour-btn-${h}" class="hour-btn ${Number(bf.deliveryHour) === h ? 'is-active' : ''} ${activeHours.has(h) ? 'has-bid' : ''}" data-action="bid-hour" data-hour="${h}" aria-pressed="${Number(bf.deliveryHour) === h}" aria-label="${esc(`Saat ${pad2(h)}${activeHours.has(h) ? ' — bu santral için aktif teklif var' : ''}`)}">${pad2(h)}</button>`).join('')}
          </div>
        </div>

        <div class="field">
          <div class="blocks-head" aria-hidden="true"><span>#</span><span>Miktar (MW)</span><span>Fiyat (€/MWh)</span><span></span></div>
          <div class="blocks-list">${blockRows}</div>
          <div class="blocks-foot">
            <button type="button" class="btn btn-ghost btn-sm" data-action="bid-add-block" ${blocks.length >= MAX_BID_BLOCKS ? 'disabled' : ''}>${icon('plus', { size: 15 })}<span>Blok ekle</span><span class="muted">(${blocks.length}/${MAX_BID_BLOCKS})</span></button>
            <div class="bid-total" id="bid-total">${bidTotalsHtml(selected, blocks)}</div>
          </div>
          <p class="field-hint">Fiyatlar kesinlikle artan sırada olmalı (sonraki blok öncekinden yüksek). Miktar ≥ 1 MW, fiyat 0–500 €/MWh, toplam miktar kapasiteyi aşamaz.</p>
          ${err.form ? `<p class="field-error" role="alert">${icon('alert', { size: 14 })}<span>${esc(err.form)}</span></p>` : ''}
        </div>

        <div class="bid-actions">
          <button type="submit" class="btn btn-primary btn-lg" id="bid-submit" ${bf.pending ? 'disabled' : ''}>
            ${bf.pending ? `${spinner('spinner-sm')}<span>Gönderiliyor…</span>` : `${icon(editing ? 'checkSimple' : 'send', { size: 16 })}<span>${editing ? 'Teklifi Güncelle' : 'Teklifi Gönder'}</span>`}
          </button>
          <button type="button" class="btn btn-ghost" data-action="bid-reset" ${bf.pending ? 'disabled' : ''}>${icon('refresh', { size: 15 })}<span>Formu temizle</span></button>
        </div>
        <p class="bid-form-note">${editing
          ? 'Güncelleme, bu teklifin yerine yeni blokları kaydeder; eski teklif iptal edilir.'
          : 'Aynı santral ve saat için daha önce teklif verdiyseniz yeni teklif öncekinin yerine geçer.'}</p>
      </fieldset>
    </form>
  </section>`;
}

function bidTotalsHtml(selected, blocks) {
  let total = 0;
  let valid = true;
  for (const b of blocks) {
    const q = parseQty(b.quantity_mw);
    if (q === null) {
      valid = false;
    } else {
      total += q;
    }
  }
  const cap = selected ? num(selected.capacity_mw) : null;
  const avail = selected ? (num(selected.capacity_mw) ?? 0) * (num(selected.availability) ?? 0) : null;
  if (cap === null) {
    return `<div class="bid-total-row"><span>Toplam miktar</span><span class="mono">${valid ? esc(formatMw(total, 1)) : '—'}</span></div>`;
  }
  const pct = cap > 0 ? Math.min(100, Math.max(0, ((valid ? total : 0) / cap) * 100)) : 0;
  const overCap = valid && total > cap;
  const overAvail = valid && !overCap && avail !== null && total > avail + 1e-9;
  const meterClass = overCap ? 'meter-red' : overAvail ? 'meter-amber' : 'meter-teal';
  let note = '';
  if (overCap) note = `<p class="total-note total-note-danger">${icon('alert', { size: 13 })} Toplam miktar kapasiteyi aşıyor (en fazla ${esc(formatMw(cap, 0))}).</p>`;
  else if (overAvail) note = `<p class="total-note total-note-warn">${icon('info', { size: 13 })} Kullanılabilir kapasite (${esc(formatMw(avail, 1))}) aşılıyor; takasta bu miktarın tamamı üretilemeyebilir.</p>`;
  else if (!valid) note = '<p class="total-note">Geçerli miktar girdikçe toplam burada güncellenir.</p>';
  return `<div class="bid-total-row"><span>Toplam miktar</span><span class="mono"><strong>${valid ? esc(formatMw(total, 1)) : '—'}</strong> / ${esc(formatMw(cap, 0))} kapasite</span></div>
    <div class="meter ${meterClass}"><span style="width:${pct.toFixed(1)}%"></span></div>
    ${note}`;
}

/** Positive numeric quantity per contract (≥ 1 MW). Returns null when unparseable. */
function parseQty(value) {
  return parseLocaleNumber(value);
}

function bidsListCard() {
  const g = state.game;
  const d = g.data;
  const inProgress = d.status === 'in_progress';
  const bids = (Array.isArray(g.bids) ? g.bids.slice() : []).sort((a, b) => ((num(a.delivery_hour) ?? 0) - (num(b.delivery_hour) ?? 0)) || ((num(a.id) ?? 0) - (num(b.id) ?? 0)));

  let listHtml;
  if (g.bidsError) {
    listHtml = errorBanner(`Aktif teklifler yüklenemedi: ${g.bidsError}`, 'retry-game', 'Yenile');
  } else if (!bids.length) {
    const text = inProgress
      ? 'Soldaki formu kullanarak ilk saatlik teklifinizi verin. Teklifler, oyun yöneticisi turu ilerlettiğinde eşleşir.'
      : d.status === 'completed'
        ? 'Oyun tamamlandı; aktif teklif kalmadı. Geçmiş tekliflerinizi aşağıdan inceleyebilirsiniz.'
        : 'Oyun başladığında vereceğiniz teklifler burada listelenir.';
    listHtml = emptyState({ iconName: 'send', title: 'Aktif teklifiniz yok', text, compact: true });
  } else {
    const byHour = new Map();
    for (const b of bids) {
      const h = num(b.delivery_hour);
      if (h === null) continue;
      if (!byHour.has(h)) byHour.set(h, []);
      byHour.get(h).push(b);
    }
    listHtml = `<div class="bid-groups">
      ${Array.from(byHour.entries()).sort((a, b) => a[0] - b[0]).map(([hour, list]) => {
        const hourTotal = list.reduce((s, b) => s + blockTotal(b.blocks), 0);
        return `<div class="bid-group">
          <div class="bid-group-head">
            <span class="hour-pill">${esc(hourLabel(hour))}</span>
            <span class="bid-group-meta">${list.length} teklif · ${esc(formatNumber(hourTotal, 0))} MW</span>
          </div>
          ${list.map(bidItem).join('')}
        </div>`;
      }).join('')}
    </div>`;
  }

  return `<section class="card bids-list-card" aria-labelledby="bids-list-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">AKTİF TEKLİFLER</p>
        <h2 class="card-title" id="bids-list-heading">Teklif defteriniz <span class="count-chip">${bids.length}</span></h2>
      </div>
      <span class="card-icon tone-blue" aria-hidden="true">${icon('bookmark', { size: 20 })}</span>
    </div>
    ${listHtml}
    ${bidHistoryBlock()}
  </section>`;
}

function blockTotal(blocks) {
  let sum = 0;
  for (const b of Array.isArray(blocks) ? blocks : []) sum += num(b && b.quantity_mw) ?? 0;
  return sum;
}

function bidItem(bid) {
  const g = state.game;
  const gen = (g.generators || []).find((x) => Number(x.id) === Number(bid.generator_id));
  const blocks = Array.isArray(bid.blocks) ? bid.blocks : [];
  const total = blockTotal(blocks);
  const editingThis = Number(state.bidForm.editingBidId) === Number(bid.id);
  const name = bid.generator_name || (gen && gen.name) || `Santral #${bid.generator_id}`;
  return `<article class="bid-item ${editingThis ? 'is-editing' : ''}">
    <div class="bid-item-main">
      <div class="bid-item-top">
        <span class="bid-gen">${icon(genIconName(gen && gen.gen_type), { size: 14 })}<span>${esc(name)}</span></span>
        <span class="mono bid-total-mw">${esc(formatNumber(total, 0))} MW</span>
        ${editingThis ? '<span class="tag tag-edit">Düzenleniyor</span>' : ''}
      </div>
      <div class="bid-blocks">
        ${blocks.length
          ? blocks.map((b, i) => `<span class="block-chip"><span class="block-chip-idx">${i + 1}</span>${esc(formatNumber(b.quantity_mw, 0))} MW × ${esc(formatPrice(b.price_eur_per_mwh))}</span>`).join('')
          : '<span class="muted">Blok bilgisi yok</span>'}
      </div>
    </div>
    <div class="bid-item-actions">
      <button type="button" class="btn btn-ghost btn-xs" data-action="bid-edit" data-bid-id="${esc(bid.id)}" aria-label="${esc(`${hourLabel(bid.delivery_hour)} ${name} teklifini düzenle`)}">${icon('edit', { size: 14 })}<span>Düzenle</span></button>
      <button type="button" class="btn btn-ghost btn-xs btn-ghost-danger" data-action="bid-cancel" data-bid-id="${esc(bid.id)}" aria-label="${esc(`${hourLabel(bid.delivery_hour)} ${name} teklifini iptal et`)}">${icon('trash', { size: 14 })}<span>İptal</span></button>
    </div>
  </article>`;
}

function bidHistoryBlock() {
  const g = state.game;
  const all = Array.isArray(g.bidsAll) ? g.bidsAll : [];
  const history = all
    .filter((b) => b && b.status && b.status !== 'active')
    .slice()
    .sort((a, b) => (num(b.id) ?? 0) - (num(a.id) ?? 0));

  let panel;
  if (g.bidsAllError) {
    panel = `<p class="inline-warn">${icon('alert', { size: 14 })} Teklif geçmişi yüklenemedi: ${esc(g.bidsAllError)}</p>`;
  } else if (!history.length) {
    panel = '<p class="history-empty">Henüz sonuçlanmış teklif yok. Bir tur ilerletildiğinde tekliflerinizin kabul durumu burada listelenir.</p>';
  } else {
    const shown = history.slice(0, 30);
    panel = `<div class="history-list">${shown.map(historyItem).join('')}</div>
      ${history.length > shown.length ? `<p class="field-hint">Son ${shown.length} teklif gösteriliyor (toplam ${history.length}).</p>` : ''}`;
  }

  return `<div class="bid-history">
    <button type="button" class="history-toggle" data-action="toggle-bid-history" aria-expanded="${!!g.showHistory}" aria-controls="bid-history-panel">
      ${icon('list', { size: 15 })}<span>Teklif geçmişi</span><span class="count-chip count-chip-sm">${history.length}</span>
      <span class="history-caret ${g.showHistory ? 'is-open' : ''}" aria-hidden="true">${icon('chevronDown', { size: 15 })}</span>
    </button>
    <div id="bid-history-panel" class="history-panel" ${g.showHistory ? '' : 'hidden'}>${panel}</div>
  </div>`;
}

function historyItem(bid) {
  const g = state.game;
  const gen = (g.generators || []).find((x) => Number(x.id) === Number(bid.generator_id));
  const name = bid.generator_name || (gen && gen.name) || `Santral #${bid.generator_id}`;
  const total = blockTotal(bid.blocks);
  const accepted = num(bid.accepted_quantity);
  return `<article class="history-item">
    <div class="history-item-top">
      ${bidStatusBadge(bid.status)}
      <span class="hour-pill hour-pill-sm">${esc(hourLabel(bid.delivery_hour))}</span>
      <span class="history-gen">${esc(name)}</span>
      <span class="mono history-mw">${esc(formatNumber(total, 0))} MW</span>
    </div>
    <div class="history-item-bottom">
      <span class="history-blocks">${(Array.isArray(bid.blocks) ? bid.blocks : []).map((b) => `${esc(formatNumber(b.quantity_mw, 0))} MW × ${esc(formatPrice(b.price_eur_per_mwh))}`).join(' · ')}</span>
      ${accepted !== null ? `<span class="history-accepted mono">Kabul: ${esc(formatNumber(accepted, 0))} / ${esc(formatNumber(total, 0))} MW</span>` : ''}
    </div>
  </article>`;
}

/* ---- Market results ----------------------------------------------- */

function marketSection() {
  const g = state.game;
  const d = g.data;
  const lpNum = num(d.last_processed_turn);
  const hasTurn = lpNum !== null && lpNum > 0;
  const lp = hasTurn ? lpNum : null;
  return `<section class="game-section" id="section-piyasa" aria-labelledby="market-heading">
    <div class="section-title-row">
      <div>
        <p class="eyebrow">PİYASA SONUÇLARI</p>
        <h2 class="section-heading" id="market-heading">Takas ve uzlaştırma</h2>
      </div>
      <div class="section-title-meta">
        ${hasTurn ? `<span class="badge badge-teal">${icon('check', { size: 13 })} Son işlenen tur: Tur ${esc(lp)}</span>` : '<span class="badge badge-muted">Henüz sonuç yok</span>'}
      </div>
    </div>
    ${statsGrid()}
    ${resultsArea(lp, hasTurn)}
    ${hasTurn ? historyEventsRow(lp) : ''}
  </section>`;
}

function statsGrid() {
  const g = state.game;
  const s = g.stats;
  const tiles = [
    ['Toplam Enerji', 'bolt', s ? formatMwh(s.total_energy_traded_mwh) : '—', 'İşlenen turlarda toplam üretim'],
    ['Ortalama MCP', 'activity', s ? formatPrice(s.average_mcp) : '—', 'Saatlik takas fiyatı ortalaması'],
    ['En Düşük MCP', 'arrowDown', s ? formatPrice(s.min_mcp) : '—', 'Saatlik en düşük takas fiyatı'],
    ['En Yüksek MCP', 'arrowUp', s ? formatPrice(s.max_mcp) : '—', 'Saatlik en yüksek takas fiyatı'],
    ['Talep Karşılama', 'gauge', s ? formatPercent(s.demand_met_pct) : '—', 'Karşılanan talebin oranı'],
    ['İşlenen Tur', 'layers', s ? formatNumber(s.total_turns_cleared, 0) : '—', s ? `Toplam ${formatNumber(s.total_market_clears, 0)} piyasa takası` : 'Henüz tur işlenmedi'],
  ];
  return `<div class="stat-grid-wrap">
    ${g.statsError ? errorBanner(`Sistem istatistikleri yüklenemedi: ${g.statsError}`, 'retry-game', 'Yenile') : ''}
    <dl class="stat-grid">
      ${tiles.map(([label, ic, value, sub]) => `<div class="stat-tile">
        <dt><span class="stat-icon" aria-hidden="true">${icon(ic, { size: 15 })}</span>${esc(label)}</dt>
        <dd><span class="stat-value mono">${esc(value)}</span><span class="stat-sub">${esc(sub)}</span></dd>
      </div>`).join('')}
    </dl>
  </div>`;
}

function resultsArea(lp, hasTurn) {
  const g = state.game;
  const d = g.data;

  if (!hasTurn) {
    return `<div class="card results-empty-card">
      ${emptyChartArt()}
      <h3 class="results-empty-title">Henüz işlenmiş tur yok</h3>
      <p class="results-empty-text">${d.status === 'setup'
        ? 'Oyun başladıktan ve oyun yöneticisi ilk turu ilerlettikten sonra 24 saatlik takas fiyatları, talep ve kabul edilen üretim burada görünecek.'
        : 'Oyun yöneticisi ilk turu ilerlettiğinde saatlik takas fiyatları, talep ve kabul edilen üretim burada görünecek.'}</p>
    </div>`;
  }

  if (g.resultsError) {
    return `<div class="card card-pad">${errorBanner(`Tur ${lp} piyasa sonuçları yüklenemedi: ${g.resultsError}`, 'retry-game', 'Yenile')}</div>`;
  }

  if (!g.results) {
    return `<div class="card card-pad results-loading" aria-busy="true">${spinner()}<span>Tur ${esc(lp)} sonuçları yükleniyor…</span></div>`;
  }

  const hours = (Array.isArray(g.results.hours) ? g.results.hours.slice() : [])
    .filter((h) => h && num(h.hour) !== null)
    .sort((a, b) => num(a.hour) - num(b.hour));

  if (!hours.length) {
    return `<div class="card results-empty-card">
      ${emptyChartArt()}
      <h3 class="results-empty-title">Tur ${esc(g.results.turn ?? lp)} için piyasa sonucu bulunamadı</h3>
      <p class="results-empty-text">Bu turda saatlik takas kaydı üretilmedi. Tekliflerin ve talebin işlendiğinden emin olun.</p>
    </div>`;
  }

  const valid = hours.filter((h) => num(h.clearing_price) !== null);
  const avg = valid.length ? valid.reduce((s, h) => s + num(h.clearing_price), 0) / valid.length : null;
  const peak = valid.reduce((best, h) => (best === null || num(h.clearing_price) > num(best.clearing_price) ? h : best), null);
  const totalGen = hours.reduce((s, h) => s + (num(h.total_accepted_generation) ?? 0), 0);

  const rows = hours.map((h) => `<tr>
    <th scope="row">${esc(hourLabel(h.hour))}</th>
    <td class="num mono">${esc(formatNumber(h.clearing_price, 2))}</td>
    <td class="num mono">${esc(formatNumber(h.demand_forecast, 0))}</td>
    <td class="num mono">${esc(formatNumber(h.demand_actual, 0))}</td>
    <td class="num mono">${esc(formatNumber(h.total_accepted_generation, 0))}</td>
  </tr>`).join('');

  return `<div class="card chart-card results-chart-card" aria-labelledby="results-chart-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">TUR ${esc(g.results.turn ?? lp)} · SAATLİK GÖRÜNÜM</p>
        <h3 class="card-title card-title-md" id="results-chart-heading">Takas fiyatı, talep ve kabul edilen üretim</h3>
      </div>
      <div class="chart-meta">
        <span class="meta-chip">Ort. MCP <strong class="mono">${esc(formatPrice(avg))}</strong></span>
        ${peak ? `<span class="meta-chip">Zirve <strong class="mono">${esc(formatPrice(peak.clearing_price))}</strong> · ${esc(hourLabel(peak.hour))}</span>` : ''}
        <span class="meta-chip">Toplam kabul <strong class="mono">${esc(formatMwh(totalGen))}</strong></span>
      </div>
    </div>
    <div class="chart-scroll">${resultsChart(hours, { turn: g.results.turn ?? lp })}</div>
    <p class="chart-scroll-hint">${icon('arrowRight', { size: 12 })} Grafiği yatay kaydırarak 24 saatin tamamını görebilirsiniz.</p>
    <details class="data-details">
      <summary>${icon('list', { size: 15 })}<span>Veri tablosunu görüntüle (${hours.length} saat)</span></summary>
      <div class="table-wrap">
        <table class="data-table">
          <caption class="sr-only">Tur ${esc(g.results.turn ?? lp)} saatlik piyasa sonuçları</caption>
          <thead><tr><th scope="col">Saat</th><th scope="col" class="num">MCP (€/MWh)</th><th scope="col" class="num">Talep tahmini (MW)</th><th scope="col" class="num">Talep (gerçekleşen, MW)</th><th scope="col" class="num">Kabul edilen üretim (MW)</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </details>
  </div>`;
}

function historyEventsRow(lp) {
  return `<div class="grid-12 results-secondary">
    <div class="col-7">${priceHistoryCard()}</div>
    <div class="col-5">${eventsCard(lp)}</div>
  </div>`;
}

function priceHistoryCard() {
  const g = state.game;
  const ph = g.priceHistory;
  const rows = ph && Array.isArray(ph.data) ? ph.data : [];
  const turns = aggregatePriceHistory(rows);
  let body;

  if (g.priceHistoryError) {
    body = errorBanner(`Fiyat geçmişi yüklenemedi: ${g.priceHistoryError}`, 'retry-game', 'Yenile');
  } else if (!ph) {
    body = `<div class="results-loading" aria-busy="true">${spinner()}<span>Fiyat geçmişi yükleniyor…</span></div>`;
  } else if (!turns.length) {
    body = emptyState({ iconName: 'chart', title: 'Fiyat geçmişi henüz oluşmadı', text: 'Turlar ilerledikçe ortalama takas fiyatı burada tur bazında karşılaştırılır.', compact: true });
  } else {
    const tableRows = turns.map((t) => `<tr>
      <th scope="row">Tur ${esc(t.turn)}</th>
      <td class="num mono">${esc(formatNumber(t.avg, 2))}</td>
      <td class="num mono">${esc(formatNumber(t.min, 2))}</td>
      <td class="num mono">${esc(formatNumber(t.max, 2))}</td>
      <td class="num mono">${esc(formatNumber(t.count, 0))}</td>
    </tr>`).join('');
    body = `<div class="chart-scroll">${priceHistoryChart(rows)}</div>
      <p class="chart-scroll-hint">${icon('arrowRight', { size: 12 })} Grafiği yatay kaydırarak tüm turları görebilirsiniz.</p>
      <details class="data-details">
        <summary>${icon('list', { size: 15 })}<span>Veri tablosunu görüntüle (${turns.length} tur)</span></summary>
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">Tur bazında MCP özeti</caption>
            <thead><tr><th scope="col">Tur</th><th scope="col" class="num">Ort. MCP (€/MWh)</th><th scope="col" class="num">En düşük</th><th scope="col" class="num">En yüksek</th><th scope="col" class="num">Saat sayısı</th></tr></thead>
            <tbody>${tableRows}</tbody>
          </table>
        </div>
      </details>`;
  }

  return `<section class="card chart-card history-chart-card" aria-labelledby="price-history-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">FİYAT GEÇMİŞİ</p>
        <h3 class="card-title card-title-md" id="price-history-heading">Tur bazında ortalama MCP</h3>
      </div>
      <span class="meta-chip">Son ${esc(ph && ph.turns_requested ? ph.turns_requested : 10)} tur</span>
    </div>
    ${body}
  </section>`;
}

function eventsCard(lp) {
  const g = state.game;
  const events = Array.isArray(g.events) ? g.events : [];
  let body;
  if (g.eventsError) {
    body = errorBanner(`Olaylar yüklenemedi: ${g.eventsError}`, 'retry-game', 'Yenile');
  } else if (!events.length) {
    body = emptyState({
      iconName: 'shield',
      title: 'Sakin bir tur',
      text: 'Bu turda kayda değer bir talep oynaması ya da bakım olayı yaşanmadı.',
      compact: true,
    });
  } else {
    body = `<ul class="event-list">${events.map(eventItem).join('')}</ul>`;
  }
  return `<section class="card events-card" aria-labelledby="events-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">OLAY AKIŞI</p>
        <h3 class="card-title card-title-md" id="events-heading">Tur ${esc(lp)} olayları</h3>
      </div>
      <span class="count-chip">${events.length}</span>
    </div>
    ${body}
  </section>`;
}

function eventItem(ev) {
  const g = state.game;
  const sev = severityMeta(ev.severity);
  const assetId = num(ev.affected_asset_id);
  const gen = assetId !== null ? (g.generators || []).find((x) => Number(x.id) === assetId) : null;
  const assetLabel = gen ? gen.name : assetId !== null ? `Varlık #${assetId}` : '';
  return `<li class="event-item sev-${sev.tone}">
    <div class="event-top">
      <span class="sev-chip sev-${sev.tone}"><i aria-hidden="true"></i>${esc(sev.label)}</span>
      <span class="event-type">${esc(eventTypeLabel(ev.event_type))}</span>
      <span class="event-turn">Tur ${esc(ev.turn ?? '—')}</span>
    </div>
    <p class="event-desc">${esc(ev.description || '—')}</p>
    ${assetLabel ? `<p class="event-asset">${icon('plant', { size: 13 })} Etkilenen: ${esc(assetLabel)}</p>` : ''}
  </li>`;
}

/* ---- Leaderboard & performance ------------------------------------ */

function leaderboardSection() {
  return `<section class="game-section" id="section-siralama" aria-labelledby="leaderboard-heading">
    <div class="section-title-row">
      <div>
        <p class="eyebrow">SIRALAMA VE PERFORMANS</p>
        <h2 class="section-heading" id="leaderboard-heading">Kim önde?</h2>
      </div>
    </div>
    <div class="grid-12">
      <div class="col-8">${leaderboardCard()}</div>
      <div class="col-4">${performanceCard()}</div>
    </div>
  </section>`;
}

function leaderboardCard() {
  const g = state.game;
  const lb = g.leaderboard;
  const sortBy = SORT_OPTIONS.some((o) => o.value === g.sortBy) ? g.sortBy : 'cash_balance';
  const rows = lb && Array.isArray(lb.data) ? lb.data : [];
  const myId = g.myPlayer ? g.myPlayer.id : null;

  let body;
  if (g.leaderboardError) {
    body = errorBanner(`Sıralama yüklenemedi: ${g.leaderboardError}`, 'leaderboard-retry', 'Yenile');
  } else if (!lb) {
    body = `<div class="results-loading" aria-busy="true">${spinner()}<span>Sıralama yükleniyor…</span></div>`;
  } else if (!rows.length) {
    body = emptyState({ iconName: 'trophy', title: 'Sıralama henüz oluşmadı', text: 'Oyun başlayıp ilk tur işlendiğinde oyuncular nakit, kâr ve piyasa payına göre burada sıralanır.', compact: true });
  } else {
    const tableRows = rows.map((r) => {
      const me = myId !== null && Number(r.player_id) === Number(myId);
      const rank = num(r.rank);
      const rankCls = rank === 1 ? 'rank-1' : rank === 2 ? 'rank-2' : rank === 3 ? 'rank-3' : '';
      const net = num(r.net_profit);
      const share = num(r.market_share_pct);
      return `<tr class="${me ? 'is-me' : ''}">
        <td class="rank-cell"><span class="rank-badge ${rankCls}">${esc(rank === null ? '—' : rank)}</span></td>
        <th scope="row" class="company-cell">
          <span class="company-name">${esc(r.player_name || 'Oyuncu')}</span>
          ${me ? '<span class="tag tag-you">Siz</span>' : ''}
        </th>
        <td class="num mono">${esc(formatMoney(r.cash_balance))}</td>
        <td class="num mono ${net !== null && net < 0 ? 'text-red' : net !== null && net > 0 ? 'text-teal' : ''}">${esc(formatSignedMoney(r.net_profit))}</td>
        <td class="num">
          <span class="mono">${esc(formatPercent(r.market_share_pct))}</span>
          <span class="cell-bar" aria-hidden="true"><i style="width:${share === null ? 0 : Math.max(0, Math.min(100, share))}%"></i></span>
        </td>
        <td class="num">
          <span class="mono">${esc(formatPercent(r.acceptance_rate))}</span>
          <span class="cell-sub">${esc(formatNumber(r.bids_accepted, 0))} / ${esc(formatNumber(r.bids_submitted, 0))} teklif</span>
        </td>
        <td class="num mono">${esc(formatNumber(r.total_generation_mwh, 0))}</td>
      </tr>`;
    }).join('');

    body = `<div class="table-wrap">
      <table class="lb-table">
        <caption class="sr-only">Oyun sıralaması — seçili ölçüt: ${esc(SORT_OPTIONS.find((o) => o.value === sortBy)?.label || sortBy)}</caption>
        <thead>
          <tr>
            <th scope="col" class="rank-cell">Sıra</th>
            <th scope="col">Şirket</th>
            <th scope="col" class="num">Nakit</th>
            <th scope="col" class="num">Net Kâr</th>
            <th scope="col" class="num">Piyasa Payı</th>
            <th scope="col" class="num">Kabul Oranı</th>
            <th scope="col" class="num">Üretim (MWh)</th>
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
    </div>`;
  }

  return `<section class="card leaderboard-card" aria-labelledby="leaderboard-card-heading">
    <div class="card-head leaderboard-head">
      <div>
        <p class="eyebrow">SIRALAMA TABLOSU</p>
        <h3 class="card-title card-title-md" id="leaderboard-card-heading">Şirketler yarışıyor</h3>
      </div>
      <div class="sort-field">
        <label class="field-label" for="leaderboard-sort">Sıralama ölçütü</label>
        <select class="input select select-sm" id="leaderboard-sort" data-bind="game.sortBy" data-change="leaderboard">
          ${SORT_OPTIONS.map((o) => `<option value="${esc(o.value)}" ${sortBy === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
        </select>
      </div>
    </div>
    ${body}
    <p class="card-footnote">${icon('info', { size: 13 })} Sıralama, seçtiğiniz ölçüte göre sunucu tarafından hesaplanır. Siz her zaman vurgulanır.</p>
  </section>`;
}

function performanceCard() {
  const g = state.game;
  const perf = g.performance;
  let body;

  if (!g.joined) {
    body = emptyState({ iconName: 'chart', title: 'Performansınız burada görünecek', text: 'Oyuna katıldığınızda nakit, kâr, piyasa payı ve teklif istatistikleriniz bu kartta özetlenir.', compact: true });
  } else if (g.performanceError) {
    body = errorBanner(`Performansınız yüklenemedi: ${g.performanceError}`, 'retry-game', 'Yenile');
  } else if (!perf) {
    body = `<div class="results-loading" aria-busy="true">${spinner()}<span>Performans yükleniyor…</span></div>`;
  } else {
    const profit = num(perf.cumulative_profit);
    const net = num(perf.net_profit);
    body = `<div class="perf-hero">
        <p class="perf-label">Nakit bakiye</p>
        <p class="perf-cash mono">${esc(formatMoney(perf.cash_balance))}</p>
        <div class="perf-tags">
          <span class="perf-tag ${profit !== null && profit < 0 ? 'is-neg' : profit !== null && profit > 0 ? 'is-pos' : ''}">Kümülatif ${esc(formatSignedMoney(perf.cumulative_profit))}</span>
          <span class="perf-tag ${net !== null && net < 0 ? 'is-neg' : net !== null && net > 0 ? 'is-pos' : ''}">Net ${esc(formatSignedMoney(perf.net_profit))}</span>
        </div>
      </div>
      <dl class="perf-list">
        <div><dt>Toplam gelir</dt><dd class="mono">${esc(formatMoney(perf.total_revenue))}</dd></div>
        <div><dt>Toplam maliyet</dt><dd class="mono">${esc(formatMoney(perf.total_costs))}</dd></div>
        <div><dt>Piyasa payı</dt><dd class="mono">${esc(formatPercent(perf.market_share_pct))}</dd></div>
        <div><dt>Teklif kabul oranı</dt><dd class="mono">${esc(formatPercent(perf.acceptance_rate))} <span class="muted">(${esc(formatNumber(perf.bids_accepted, 0))}/${esc(formatNumber(perf.bids_submitted, 0))} teklif)</span></dd></div>
        <div><dt>Toplam üretim</dt><dd class="mono">${esc(formatMwh(perf.total_generation_mwh))}</dd></div>
      </dl>`;
  }

  return `<section class="card perf-card" aria-labelledby="perf-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">SİZİN PERFORMANSINIZ</p>
        <h3 class="card-title card-title-md" id="perf-heading">${esc((perf && perf.player_name) || (g.joined && g.myPlayer && g.myPlayer.company_name) || 'Şirket özeti')}</h3>
      </div>
      <span class="card-icon tone-teal" aria-hidden="true">${icon('chart', { size: 20 })}</span>
    </div>
    ${body}
  </section>`;
}
