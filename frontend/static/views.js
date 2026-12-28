/**
 * marketGame — view templates. Every function returns an HTML string built from
 * the current state; app.js renders it into #app and handles all events via
 * event delegation (`data-action`, `data-form`, `data-bind`, `data-change`).
 *
 * Every user-facing string is resolved through t() from i18n.js at render time,
 * so switching the language re-renders all visible copy instantly.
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
  registerRoles,
  joinRoles,
  sortOptions,
  HOURS,
} from './format.js';
import { t, getLang, getLocale, translateEventDescription, localizeMessage } from './i18n.js';
import { icon, logomark, wordmark } from './icons.js';
import {
  resultsChart,
  priceHistoryChart,
  aggregatePriceHistory,
  sparkline,
  heroArt,
  emptyChartArt,
} from './charts.js';
import { state, createJoinForm, MAX_BID_BLOCKS } from './state.js';

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function describedBy(...ids) {
  const list = ids.filter(Boolean);
  return list.length ? ` aria-describedby="${list.join(' ')}"` : '';
}

function fieldError(id, message) {
  const msg = localizeMessage(message);
  if (!msg) return '';
  return `<p class="field-error" id="${esc(id)}">${icon('alert', { size: 14 })}<span>${esc(msg)}</span></p>`;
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

function errorBanner(message, action, actionLabel = t('common.retry')) {
  const msg = localizeMessage(message);
  if (!msg) return '';
  const btn = action
    ? `<button type="button" class="btn btn-ghost btn-xs alert-retry" data-action="${esc(action)}">${icon('refresh', { size: 14 })} ${esc(actionLabel)}</button>`
    : '';
  return `<div class="alert alert-error" role="alert">${icon('alert', { size: 18 })}<div class="alert-body">${esc(msg)}</div>${btn}</div>`;
}

function emptyState({ iconName = 'info', title, text = '', actionHtml = '', art = '', compact = false }) {
  const textMsg = localizeMessage(text);
  return `<div class="empty-state ${compact ? 'empty-state-compact' : ''}">
    ${art || `<span class="empty-icon" aria-hidden="true">${icon(iconName, { size: 24 })}</span>`}
    <p class="empty-title">${esc(title)}</p>
    ${textMsg ? `<p class="empty-text">${esc(textMsg)}</p>` : ''}
    ${actionHtml ? `<div class="empty-action">${actionHtml}</div>` : ''}
  </div>`;
}

function currentYear() {
  return new Date().getFullYear();
}

/**
 * Language selector (Türkçe / English): a labelled group of two toggle buttons
 * with aria-pressed. Rendered on the auth screen and in the app header.
 * Full native names on desktop; compact "TR"/"EN" in the mobile header (the
 * accessible name stays the full language name via aria-label).
 */
export function langSwitch() {
  const current = getLang();
  const buttons = ['tr', 'en']
    .map((code) => {
      const active = current === code;
      const name = t(`lang.name.${code}`);
      return `<button type="button" id="lang-btn-${code}" class="lang-btn ${active ? 'is-active' : ''}" data-action="set-lang" data-lang="${code}" aria-pressed="${active}" aria-label="${esc(name)}" title="${esc(name)}" lang="${code}"><span class="lang-full">${esc(name)}</span><span class="lang-short" aria-hidden="true">${code.toUpperCase()}</span></button>`;
    })
    .join('');
  return `<div class="lang-switch" role="group" aria-label="${esc(t('lang.switchAria'))}">${buttons}</div>`;
}

/* ------------------------------------------------------------------ */
/* Shared chrome                                                       */
/* ------------------------------------------------------------------ */

function topbar({ crumb = '' } = {}) {
  const u = state.user || {};
  const name = u.username || t('nav.userDefault');
  const role = roleLabel(u.role);
  return `<header class="topbar">
    <div class="shell topbar-inner">
      <div class="topbar-left">
        <a class="brand" href="#/lobby" aria-label="${esc(t('nav.brandHomeAria'))}">${logomark(34)}${wordmark()}</a>
        ${crumb ? `<span class="topbar-crumb-sep" aria-hidden="true">/</span><span class="topbar-crumb">${esc(crumb)}</span>` : ''}
      </div>
      <div class="topbar-right">
        ${langSwitch()}
        <button type="button" class="btn btn-ghost btn-sm topbar-help" data-action="open-help" aria-label="${esc(t('nav.help'))}">${icon('help', { size: 17 })}<span class="btn-label-md">${esc(t('nav.help'))}</span></button>
        <span class="topbar-divider" aria-hidden="true"></span>
        <div class="user-chip" title="${esc(`${name} · ${role}`)}">
          <span class="avatar avatar-sm ${avatarTone(u.id)}" aria-hidden="true">${esc(initials(name))}</span>
          <span class="user-chip-text">
            <span class="user-name">${esc(name)}</span>
            <span class="user-role">${esc(role)}</span>
          </span>
        </div>
        <button type="button" class="btn btn-ghost btn-sm topbar-logout" data-action="logout" aria-label="${esc(t('nav.logoutAria'))}">${icon('logout', { size: 17 })}<span class="btn-label-md">${esc(t('nav.logout'))}</span></button>
      </div>
    </div>
  </header>`;
}

function siteFooter() {
  return `<footer class="site-footer">
    <div class="shell footer-inner">
      <div class="footer-brand">${logomark(22)}<span>${esc(t('footer.tagline'))}</span></div>
      <div class="footer-meta">
        <span>${esc(t('footer.api'))}</span>
        <span class="dot-sep" aria-hidden="true">·</span>
        <button type="button" class="link-btn" data-action="open-help">${esc(t('nav.help'))}</button>
      </div>
    </div>
  </footer>`;
}

/* ------------------------------------------------------------------ */
/* Auth (login / register)                                             */
/* ------------------------------------------------------------------ */

export function authView() {
  const isRegister = state.route.name === 'register';

  const art = `<aside class="auth-art" aria-label="${esc(t('auth.artAria'))}">
    <header class="auth-brand">
      <a class="brand" href="#/login" aria-label="${esc(t('auth.brandAria'))}">${logomark(36)}${wordmark()}</a>
      <span class="auth-brand-tag">${esc(t('auth.brandTag'))}</span>
    </header>
    <div class="auth-art-body">
      <p class="eyebrow">${esc(t('auth.eyebrow'))}</p>
      <h1 class="auth-headline">${esc(t('auth.headline1'))}<br><em>${esc(t('auth.headline2'))}</em><br>${esc(t('auth.headline3'))}</h1>
      <p class="auth-lead">${esc(t('auth.lead'))}</p>
      <ul class="auth-features">
        <li><span class="feature-icon">${icon('clock', { size: 17 })}</span><span><strong>${esc(t('auth.feat1.title'))}</strong>${esc(t('auth.feat1.text'))}</span></li>
        <li><span class="feature-icon">${icon('activity', { size: 17 })}</span><span><strong>${esc(t('auth.feat2.title'))}</strong>${esc(t('auth.feat2.text'))}</span></li>
        <li><span class="feature-icon">${icon('ai', { size: 17 })}</span><span><strong>${esc(t('auth.feat3.title'))}</strong>${esc(t('auth.feat3.text'))}</span></li>
      </ul>
      <div class="auth-art-chart">${heroArt()}</div>
    </div>
    <p class="auth-art-note">${esc(t('auth.artNote'))}</p>
  </aside>`;

  return `<div class="auth-page">
    ${art}
    <main class="auth-panel" id="main-content" tabindex="-1">
      <div class="auth-card">
        <div class="auth-lang-row">
          <span class="auth-lang-label">${esc(t('lang.label'))}</span>
          ${langSwitch()}
        </div>
        <nav class="auth-tabs" aria-label="${esc(t('auth.tabsAria'))}">
          <a href="#/login" class="auth-tab ${!isRegister ? 'is-active' : ''}" ${!isRegister ? 'aria-current="page"' : ''}>${esc(t('auth.tabLogin'))}</a>
          <a href="#/register" class="auth-tab ${isRegister ? 'is-active' : ''}" ${isRegister ? 'aria-current="page"' : ''}>${esc(t('auth.tabRegister'))}</a>
        </nav>
        ${isRegister ? registerForm() : loginForm()}
      </div>
      <p class="auth-foot">${esc(t('auth.foot', { year: currentYear() }))} <button type="button" class="link-btn" data-action="open-help">${esc(t('nav.help'))}</button></p>
    </main>
  </div>`;
}

function loginForm() {
  const f = state.auth.login;
  const e = f.errors || {};
  const dis = f.pending ? 'disabled' : '';
  return `<form class="auth-form" data-form="login" novalidate aria-labelledby="auth-heading">
    <div class="auth-form-head">
      <p class="eyebrow">${esc(t('login.eyebrow'))}</p>
      <h2 class="auth-heading" id="auth-heading">${esc(t('login.title'))}</h2>
      <p class="auth-sub">${esc(t('login.sub'))}</p>
    </div>
    ${f.serverError ? `<div class="alert alert-error" role="alert">${icon('alert', { size: 18 })}<div>${esc(localizeMessage(f.serverError))}</div></div>` : ''}
    <div class="field">
      <label class="field-label" for="login-username">${esc(t('login.username'))}</label>
      <input class="input ${e.username ? 'is-invalid' : ''}" id="login-username" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="${esc(t('login.usernamePh'))}" value="${esc(f.username)}" data-bind="auth.login.username" aria-invalid="${!!e.username}" ${describedBy(e.username ? 'login-username-err' : '')} ${dis}>
      ${fieldError('login-username-err', e.username)}
    </div>
    <div class="field">
      <label class="field-label" for="login-password">${esc(t('login.password'))}</label>
      <input class="input ${e.password ? 'is-invalid' : ''}" id="login-password" name="password" type="password" autocomplete="current-password" placeholder="••••••••" value="${esc(f.password)}" data-bind="auth.login.password" aria-invalid="${!!e.password}" ${describedBy(e.password ? 'login-password-err' : '')} ${dis}>
      ${fieldError('login-password-err', e.password)}
    </div>
    <button type="submit" class="btn btn-primary btn-lg btn-block" ${dis}>
      ${f.pending ? `${spinner('spinner-sm')}<span>${esc(t('login.pending'))}</span>` : `<span>${esc(t('login.submit'))}</span>${icon('arrowRight', { size: 18 })}`}
    </button>
    <p class="auth-switch">${esc(t('login.noAccount'))} <a class="link" href="#/register">${esc(t('login.registerLink'))}</a></p>
  </form>`;
}

function registerForm() {
  const f = state.auth.register;
  const e = f.errors || {};
  const dis = f.pending ? 'disabled' : '';
  const roles = registerRoles();
  const selectedRole = roles.find((r) => r.value === f.role);
  return `<form class="auth-form" data-form="register" novalidate aria-labelledby="auth-heading">
    <div class="auth-form-head">
      <p class="eyebrow">${esc(t('register.eyebrow'))}</p>
      <h2 class="auth-heading" id="auth-heading">${esc(t('register.title'))}</h2>
      <p class="auth-sub">${esc(t('register.sub'))}</p>
    </div>
    ${f.serverError ? `<div class="alert alert-error" role="alert">${icon('alert', { size: 18 })}<div>${esc(localizeMessage(f.serverError))}</div></div>` : ''}
    <div class="field">
      <label class="field-label" for="register-username">${esc(t('register.username'))}</label>
      <input class="input ${e.username ? 'is-invalid' : ''}" id="register-username" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="${esc(t('register.usernamePh'))}" value="${esc(f.username)}" data-bind="auth.register.username" aria-invalid="${!!e.username}" ${describedBy(e.username ? 'register-username-err' : '')} ${dis}>
      ${fieldError('register-username-err', e.username)}
    </div>
    <div class="field">
      <label class="field-label" for="register-email">${esc(t('register.email'))}</label>
      <input class="input ${e.email ? 'is-invalid' : ''}" id="register-email" name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="${esc(t('register.emailPh'))}" value="${esc(f.email)}" data-bind="auth.register.email" aria-invalid="${!!e.email}" ${describedBy(e.email ? 'register-email-err' : '')} ${dis}>
      ${fieldError('register-email-err', e.email)}
    </div>
    <div class="field">
      <label class="field-label" for="register-password">${esc(t('register.password'))}</label>
      <input class="input ${e.password ? 'is-invalid' : ''}" id="register-password" name="password" type="password" autocomplete="new-password" placeholder="${esc(t('register.passwordPh'))}" value="${esc(f.password)}" data-bind="auth.register.password" aria-invalid="${!!e.password}" ${describedBy(e.password ? 'register-password-err' : 'register-password-hint')} ${dis}>
      ${e.password ? fieldError('register-password-err', e.password) : `<p class="field-hint" id="register-password-hint">${esc(t('register.passwordHint'))}</p>`}
    </div>
    <div class="field">
      <label class="field-label" for="register-role">${esc(t('register.role'))}</label>
      <select class="input select ${e.role ? 'is-invalid' : ''}" id="register-role" name="role" data-bind="auth.register.role" data-change="rerender" aria-invalid="${!!e.role}" ${describedBy(e.role ? 'register-role-err' : 'register-role-hint')} ${dis}>
        ${roles.map((r) => `<option value="${esc(r.value)}" ${f.role === r.value ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}
      </select>
      ${e.role ? fieldError('register-role-err', e.role) : `<p class="field-hint" id="register-role-hint">${esc(selectedRole ? selectedRole.hint : '')} ${esc(t('register.roleHintExtra'))}</p>`}
    </div>
    <button type="submit" class="btn btn-primary btn-lg btn-block" ${dis}>
      ${f.pending ? `${spinner('spinner-sm')}<span>${esc(t('register.pending'))}</span>` : `<span>${esc(t('register.submit'))}</span>${icon('arrowRight', { size: 18 })}`}
    </button>
    <p class="auth-switch">${esc(t('register.haveAccount'))} <a class="link" href="#/login">${esc(t('register.loginLink'))}</a></p>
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
          <p class="eyebrow">${esc(t('lobby.eyebrow'))}</p>
          <h1 id="page-title" class="page-title">${esc(t('lobby.titlePre'))}<em>${esc(u.username || t('lobby.playerFallback'))}</em>${esc(t('lobby.titlePost'))}</h1>
          <p class="page-lead">${esc(t('lobby.lead'))}</p>
        </div>
      </section>
      <div class="lobby-layout">
        <section class="lobby-games" aria-labelledby="games-heading">
          ${lobbyGamesList()}
        </section>
        <aside class="lobby-side" aria-label="${esc(t('lobby.sideAria'))}">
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
    body = `<div class="game-list" aria-busy="true"><span class="sr-only">${esc(t('lobby.loading'))}</span>${'<div class="sk sk-card"></div>'.repeat(3)}</div>`;
  } else if (l.error && !l.loaded) {
    body = `<div class="card state-card">${emptyState({
      iconName: 'alert',
      title: t('lobby.loadErrorTitle'),
      text: l.error,
      actionHtml: `<button type="button" class="btn btn-primary" data-action="refresh-lobby">${icon('refresh', { size: 16 })} ${esc(t('common.retry'))}</button>`,
    })}</div>`;
  } else if (count === 0) {
    body = lobbyEmptyState();
  } else {
    body = `${l.error ? errorBanner(l.error, 'refresh-lobby', t('common.refresh')) : ''}
      <div class="game-list ${l.refreshing ? 'is-refreshing' : ''}">
        ${l.games.map(gameCard).join('')}
      </div>`;
  }

  const listSub = l.loaded
    ? (count ? t('lobby.listSubActive', { active: formatNumber(active, 0) }) : t('lobby.listSubEmpty'))
    : t('lobby.fetching');

  return `<div class="list-head">
      <div>
        <h2 class="section-heading" id="games-heading">${esc(t('lobby.gamesHeading'))} ${l.loaded ? `<span class="count-chip">${count}</span>` : ''}</h2>
        <p class="list-sub">${esc(listSub)}</p>
      </div>
      <div class="list-head-actions">
        <span class="last-updated">${l.lastUpdated ? esc(t('common.lastUpdated', { time: formatClock(l.lastUpdated) })) : ''}</span>
        <button type="button" class="btn btn-secondary btn-sm" data-action="refresh-lobby" ${l.refreshing || l.loading ? 'disabled' : ''}>
          <span class="${l.refreshing ? 'spin' : ''}">${icon('refresh', { size: 15 })}</span><span>${esc(l.refreshing ? t('common.refreshing') : t('common.refresh'))}</span>
        </button>
      </div>
    </div>
    ${body}`;
}

function lobbyEmptyState() {
  const steps = [1, 2, 3, 4].map((n) => [pad2(n), t(`lobby.step${n}.title`), t(`lobby.step${n}.text`)]);
  return `<div class="card lobby-empty">
    ${emptyChartArt()}
    <h3 class="lobby-empty-title">${esc(t('lobby.emptyTitle'))}</h3>
    <p class="lobby-empty-text">${esc(t('lobby.emptyText'))}</p>
    <div class="onboard-grid">
      ${steps.map(([n, title, text]) => `<div class="onboard-step"><span class="onboard-num" aria-hidden="true">${n}</span><h4>${esc(title)}</h4><p>${esc(text)}</p></div>`).join('')}
    </div>
    <div class="lobby-empty-actions">
      <button type="button" class="btn btn-primary" data-action="focus-create">${icon('plus', { size: 16 })} ${esc(t('lobby.emptyCreate'))}</button>
      <button type="button" class="btn btn-ghost" data-action="open-help">${icon('help', { size: 16 })} ${esc(t('nav.help'))}</button>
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
  const hint = game.status === 'setup' ? t('lobby.hintSetup') : game.status === 'in_progress' ? t('lobby.hintProgress') : t('lobby.hintDone');
  return `<article class="game-card" aria-labelledby="game-title-${id}">
    <div class="game-card-top">
      ${statusBadge(game.status)}
      <span class="game-card-id mono">${esc(t('lobby.tableNo', { id: String(id).padStart(3, '0') }))}</span>
      <span class="game-card-date">${icon('calendar', { size: 13 })} ${esc(formatDate(game.created_at))}</span>
    </div>
    <h3 class="game-card-title" id="game-title-${id}"><a href="${href}">${esc(game.name || t('lobby.untitled'))}</a></h3>
    <div class="game-card-meta">
      <div class="game-turn">
        <span class="game-turn-label">${esc(t('common.turnLabel'))} <strong class="mono">${esc(currentTurn)}</strong> / ${esc(maxTurns)}</span>
        <div class="progress progress-sm" role="progressbar" aria-label="${esc(t('lobby.turnProgressAria'))}" aria-valuemin="0" aria-valuemax="${esc(maxTurns)}" aria-valuenow="${esc(currentTurn)}"><span style="width:${pct.toFixed(1)}%"></span></div>
      </div>
      <div class="game-players">
        ${avatars || `<span class="game-players-empty">${icon('users', { size: 15 })}</span>`}${extra}
        <span class="game-players-label">${esc(t('unit.players', { count: formatNumber(count, 0) }))}</span>
      </div>
    </div>
    ${isMine || hasAi ? `<div class="game-card-tags">
      ${isMine ? `<span class="tag tag-amber">${icon('shield', { size: 12 })} ${esc(t('lobby.tagMaster'))}</span>` : ''}
      ${hasAi ? `<span class="tag tag-ai">${icon('ai', { size: 12 })} ${esc(t('lobby.tagAi'))}</span>` : ''}
    </div>` : ''}
    <div class="game-card-foot">
      <span class="game-card-hint">${esc(hint)}</span>
      <a class="btn btn-secondary" href="${href}">${esc(t('lobby.openGame'))} ${icon('arrowRight', { size: 16 })}</a>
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
        <p class="eyebrow">${esc(t('create.eyebrow'))}</p>
        <h2 class="card-title" id="create-heading">${esc(t('create.title'))}</h2>
      </div>
      <span class="card-icon tone-amber" aria-hidden="true">${icon('plus', { size: 20 })}</span>
    </div>
    <p class="card-desc">${esc(t('create.desc'))}</p>
    <form class="form-stack" data-form="create-game" novalidate>
      ${f.serverError ? `<div class="alert alert-error" role="alert">${icon('alert', { size: 18 })}<div>${esc(localizeMessage(f.serverError))}</div></div>` : ''}
      <div class="field">
        <label class="field-label" for="create-name">${esc(t('create.name'))}</label>
        <input class="input ${e.name ? 'is-invalid' : ''}" id="create-name" name="name" type="text" maxlength="80" autocomplete="off" placeholder="${esc(t('create.namePh'))}" value="${esc(f.name)}" data-bind="lobby.create.name" aria-invalid="${!!e.name}" ${describedBy(e.name ? 'create-name-err' : '')} ${dis}>
        ${fieldError('create-name-err', e.name)}
      </div>
      <div class="field">
        <label class="field-label" for="create-max-turns">${esc(t('create.maxTurns'))}</label>
        <input class="input input-mono ${e.max_turns ? 'is-invalid' : ''}" id="create-max-turns" name="max_turns" type="text" inputmode="numeric" autocomplete="off" placeholder="24" value="${esc(f.max_turns)}" data-bind="lobby.create.max_turns" aria-invalid="${!!e.max_turns}" ${describedBy(e.max_turns ? 'create-max-turns-err' : 'create-max-turns-hint')} ${dis}>
        ${e.max_turns ? fieldError('create-max-turns-err', e.max_turns) : `<p class="field-hint" id="create-max-turns-hint">${esc(t('create.maxTurnsHint'))}</p>`}
      </div>
      <button type="submit" class="btn btn-primary btn-lg btn-block" ${dis}>
        ${f.pending ? `${spinner('spinner-sm')}<span>${esc(t('create.pending'))}</span>` : `${icon('plus', { size: 17 })}<span>${esc(t('create.submit'))}</span>`}
      </button>
    </form>
  </section>`;
}

function lobbyGuideCard() {
  const steps = [t('guide.step1'), t('guide.step2'), t('guide.step3'), t('guide.step4')];
  return `<section class="card guide-card" aria-labelledby="guide-heading">
    <p class="eyebrow">${esc(t('guide.eyebrow'))}</p>
    <h2 class="card-title card-title-sm" id="guide-heading">${esc(t('guide.title'))}</h2>
    <ol class="guide-steps">
      ${steps.map((s, i) => `<li><span class="guide-num" aria-hidden="true">${i + 1}</span><span>${esc(s)}</span></li>`).join('')}
    </ol>
    <button type="button" class="btn btn-ghost btn-sm btn-block" data-action="open-help">${icon('help', { size: 15 })} ${esc(t('guide.openAll'))}</button>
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
            <h1 class="state-title" id="page-title">${esc(t('game.loadErrorTitle'))}</h1>
            <p class="state-text">${esc(localizeMessage(g.error))}</p>
            <div class="state-actions">
              <button type="button" class="btn btn-primary" data-action="retry-game">${icon('refresh', { size: 16 })} ${esc(t('common.retry'))}</button>
              <a class="btn btn-ghost" href="#/lobby">${icon('arrowLeft', { size: 16 })} ${esc(t('game.backToLobby'))}</a>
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
      ${g.error ? `<div class="game-inline-error">${errorBanner(g.error, 'retry-game', t('common.refresh'))}</div>` : ''}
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
    <span class="sr-only">${esc(t('game.loading'))}</span>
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
  items.push([t('ticker.status'), gameStatusMeta(d.status).label]);
  items.push([t('ticker.turn'), `${d.current_turn} / ${d.max_turns}`]);
  if (s) {
    items.push([t('ticker.avgMcp'), formatPrice(s.average_mcp)]);
    items.push([t('ticker.demandMet'), formatPercent(s.demand_met_pct)]);
    items.push([t('ticker.totalEnergy'), formatMwh(s.total_energy_traded_mwh)]);
  }
  if (g.joined && g.myPlayer) items.push([t('ticker.cash'), formatMoney(g.myPlayer.cash_balance)]);
  return `<div class="ticker" role="region" aria-label="${esc(t('ticker.aria'))}">
    <div class="shell ticker-inner">
      <span class="ticker-label">${icon('activity', { size: 14 })} ${esc(t('ticker.label'))}</span>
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
      <a class="back-link" href="#/lobby">${icon('arrowLeft', { size: 15 })} ${esc(t('game.backToLobby'))}</a>
      <p class="eyebrow">${esc(t('game.eyebrow', { id: d.id }))}</p>
      <h1 id="page-title" class="game-title">${esc(d.name || t('lobby.untitled'))}</h1>
      <div class="game-meta">
        ${statusBadge(d.status)}
        <span class="meta-pill">${icon('clock', { size: 15 })} ${esc(t('common.turnLabel'))} <strong class="mono">${esc(currentTurn)}</strong> / <span class="mono">${esc(maxTurns)}</span></span>
        <span class="meta-pill">${icon('users', { size: 15 })} ${esc(t('unit.players', { count: formatNumber(players.length, 0) }))}</span>
        <span class="meta-pill">${icon('calendar', { size: 15 })} ${esc(formatDate(d.created_at))}</span>
        ${myCompany ? `<span class="meta-pill meta-pill-company">${icon('building', { size: 15 })} ${esc(myCompany)}</span>` : ''}
        ${master ? `<span class="badge badge-master">${icon('shield', { size: 13 })} ${esc(t('game.masterBadge'))}</span>` : ''}
      </div>
      <div class="turn-progress-wrap">
        <div class="turn-progress-label"><span>${esc(t('game.processedLabel'))}</span><span class="mono">${esc(processed)} / ${esc(maxTurns)}</span></div>
        <div class="progress" role="progressbar" aria-label="${esc(t('game.processedAria'))}" aria-valuemin="0" aria-valuemax="${esc(maxTurns)}" aria-valuenow="${esc(processed)}"><span style="width:${pct.toFixed(1)}%"></span></div>
      </div>
    </div>
    <div class="game-hero-actions">
      <button type="button" class="btn btn-secondary btn-sm" data-action="refresh-game" ${g.refreshing ? 'disabled' : ''}>
        <span class="${g.refreshing ? 'spin' : ''}">${icon('refresh', { size: 16 })}</span><span>${esc(g.refreshing ? t('common.refreshing') : t('common.refresh'))}</span>
      </button>
      <span class="last-updated" aria-live="off">${g.lastUpdated ? esc(t('common.lastUpdated', { time: formatClock(g.lastUpdated) })) : esc(t('common.notUpdated'))}</span>
    </div>
  </section>`;
}

function gameBanners(d, master) {
  const g = state.game;
  const out = [];
  const status = d.status;

  if (status === 'setup' && !g.joined) {
    out.push(joinCard());
  } else if (g.joined && status === 'setup') {
    const company = g.myPlayer && g.myPlayer.company_name ? g.myPlayer.company_name : t('join.joinedDefaultCompany');
    out.push(`<div class="notice notice-teal" role="status">${icon('check', { size: 18 })}<div><strong>${esc(t('join.joinedTitle', { company }))}</strong><span> ${esc(t('join.joinedText'))}</span></div></div>`);
  } else if (!g.joined && (status === 'in_progress' || status === 'completed')) {
    const msg = status === 'in_progress' ? t('join.closedInProgress') : t('join.closedCompleted');
    out.push(`<div class="notice notice-info" role="status">${icon('info', { size: 18 })}<div>${esc(msg)}</div></div>`);
  }

  if (g.myPlayerError) {
    out.push(errorBanner(t('players.myError', { error: localizeMessage(g.myPlayerError) }), 'retry-game', t('common.refresh')));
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
      <p class="eyebrow">${esc(t('join.eyebrow'))}</p>
      <h2 class="join-title" id="join-heading">${esc(t('join.title'))}</h2>
      <p class="join-lead">${esc(t('join.lead'))}</p>
      <ul class="join-points">
        <li>${icon('checkSimple', { size: 16 })}<span>${esc(t('join.point1'))}</span></li>
        <li>${icon('checkSimple', { size: 16 })}<span>${esc(t('join.point2'))}</span></li>
        <li>${icon('checkSimple', { size: 16 })}<span>${esc(t('join.point3'))}</span></li>
      </ul>
    </div>
    <form class="join-form" data-form="join-game" novalidate>
      ${f.serverError ? `<div class="alert alert-error" role="alert">${icon('alert', { size: 18 })}<div>${esc(localizeMessage(f.serverError))}</div></div>` : ''}
      <div class="field">
        <label class="field-label" for="join-company">${esc(t('join.company'))}</label>
        <input class="input ${e.company_name ? 'is-invalid' : ''}" id="join-company" name="company_name" type="text" maxlength="60" autocomplete="organization" placeholder="${esc(t('join.companyPh'))}" value="${esc(f.company_name)}" data-bind="joinForm.company_name" aria-invalid="${!!e.company_name}" ${describedBy(e.company_name ? 'join-company-err' : '')} ${dis}>
        ${fieldError('join-company-err', e.company_name)}
      </div>
      <div class="field">
        <label class="field-label" for="join-role">${esc(t('join.role'))}</label>
        <select class="input select" id="join-role" name="role" data-bind="joinForm.role" ${dis}>
          ${joinRoles().map((r) => `<option value="${esc(r.value)}" ${f.role === r.value ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}
        </select>
        <p class="field-hint">${esc(t('join.roleHint'))}</p>
      </div>
      <button type="submit" class="btn btn-primary btn-lg btn-block" ${dis}>
        ${f.pending ? `${spinner('spinner-sm')}<span>${esc(t('join.pending'))}</span>` : `${icon('arrowRight', { size: 17 })}<span>${esc(t('join.submit'))}</span>`}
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
      ? t('master.aiSingle')
      : humans > 1
        ? t('master.aiMulti', { count: humans })
        : t('master.aiNone');
    title = t('master.setupTitle');
    text = t('master.setupText', { aiNote });
    action = `<button type="button" class="btn btn-primary btn-lg" data-action="start-game" ${canStart ? '' : 'disabled'}>${icon('play', { size: 16 })} ${esc(t('master.startBtn'))}</button>
      ${canStart ? '' : `<p class="master-hint">${icon('info', { size: 14 })} ${esc(t('master.startHint'))}</p>`}`;
  } else if (status === 'in_progress') {
    title = t('master.turnReadyTitle', { turn: d.current_turn });
    text = t('master.turnReadyText', { turn: d.current_turn });
    action = `<button type="button" class="btn btn-primary btn-lg" data-action="advance-turn">${icon('step', { size: 16 })} ${esc(t('master.advanceBtn', { turn: d.current_turn }))}</button>`;
  } else {
    iconName = 'flag';
    title = t('master.doneTitle');
    text = t('master.doneText', { max: d.max_turns });
    action = `<button type="button" class="btn btn-secondary" data-action="scroll-to" data-target="section-siralama">${icon('trophy', { size: 16 })} ${esc(t('master.finalStandings'))}</button>`;
  }

  return `<section class="master-card" aria-label="${esc(t('master.aria'))}">
    <div class="master-icon" aria-hidden="true">${icon(iconName, { size: 24 })}</div>
    <div class="master-text">
      <p class="eyebrow eyebrow-dark">${esc(t('master.eyebrow'))}</p>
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
      label: t('kpi.cash'),
      iconName: 'wallet',
      tone: 'amber',
      value: formatMoneyCompact(cash),
      sub: formatMoney(cash),
    }));

    const profit = num(perf.cumulative_profit) ?? num(p.cumulative_profit);
    const net = num(perf.net_profit);
    tiles.push(kpiTile({
      label: t('kpi.cumProfit'),
      iconName: 'trendUp',
      tone: profit !== null && profit < 0 ? 'red' : 'teal',
      value: formatSignedMoney(profit),
      valueClass: profit !== null && profit > 0 ? 'text-teal' : profit !== null && profit < 0 ? 'text-red' : '',
      sub: net !== null ? t('kpi.netProfit', { value: formatSignedMoney(net) }) : t('kpi.profitFormula'),
    }));

    const share = perf.market_share_pct;
    const acc = perf.acceptance_rate;
    tiles.push(kpiTile({
      label: t('kpi.marketShare'),
      iconName: 'target',
      tone: 'blue',
      value: formatPercent(share),
      sub: num(acc) !== null ? t('kpi.acceptanceRate', { value: formatPercent(acc) }) : t('kpi.shareSub'),
    }));
  }

  const hours = g.results && Array.isArray(g.results.hours) ? g.results.hours.slice().sort((a, b) => (num(a.hour) || 0) - (num(b.hour) || 0)) : [];
  const prices = hours.map((h) => num(h.clearing_price)).filter((v) => v !== null);
  tiles.push(kpiTile({
    label: t('kpi.avgMcp'),
    iconName: 'activity',
    tone: 'amber',
    value: s ? formatPrice(s.average_mcp) : '—',
    sub: s && num(s.min_mcp) !== null && num(s.max_mcp) !== null
      ? t('kpi.mcpRange', { min: formatPrice(s.min_mcp), max: formatPrice(s.max_mcp) })
      : t('kpi.mcpSub'),
    extra: prices.length > 1 ? sparkline(prices, { id: 'kpiSpark', tone: 'amber' }) : '',
  }));

  const met = num(s && s.demand_met_pct);
  tiles.push(kpiTile({
    label: t('kpi.demandMet'),
    iconName: 'gauge',
    tone: 'teal',
    value: s ? formatPercent(s.demand_met_pct) : '—',
    sub: t('kpi.demandMetSub'),
    extra: met !== null ? `<div class="meter meter-teal"><span style="width:${Math.max(0, Math.min(100, met))}%"></span></div>` : '',
  }));

  const cleared = num(s && s.total_turns_cleared) ?? num(d.last_processed_turn) ?? 0;
  tiles.push(kpiTile({
    label: t('kpi.turnsProcessed'),
    iconName: 'layers',
    tone: 'slate',
    value: `${formatNumber(cleared, 0)} / ${formatNumber(d.max_turns, 0)}`,
    sub: s ? t('kpi.energyTotal', { mwh: formatMwh(s.total_energy_traded_mwh) }) : t('kpi.noTurns'),
  }));

  return `<section class="kpi-grid" aria-label="${esc(t('kpi.aria'))}">${tiles.join('')}</section>`;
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
    ['section-oyuncular', '01', t('nav.players')],
    ['section-santraller', '02', t('nav.portfolio')],
    ['section-teklifler', '03', t('nav.bids')],
    ['section-piyasa', '04', t('nav.market')],
    ['section-siralama', '05', t('nav.leaderboard')],
  ];
  return `<nav class="section-nav" aria-label="${esc(t('nav.sectionsAria'))}">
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
          <span class="player-company">${esc(p.company_name || p.username || t('common.playerFallback'))}</span>
          ${me ? `<span class="tag tag-you">${esc(t('common.youTag'))}</span>` : ''}
          ${p.is_ai ? `<span class="tag tag-ai">${icon('ai', { size: 12 })} ${esc(t('players.ai'))}</span>` : ''}
        </div>
        <div class="player-sub">
          <span class="player-username">@${esc(p.username || '—')}</span>
          <span class="dot-sep" aria-hidden="true">·</span>
          <span class="role-chip">${esc(roleLabel(p.role))}</span>
        </div>
      </div>
      <div class="player-cash">
        <span class="player-cash-label">${esc(t('players.cash'))}</span>
        <span class="mono player-cash-value">${esc(formatMoney(p.cash_balance))}</span>
      </div>
    </li>`;
  }).join('');

  return `<section class="card players-card" id="section-oyuncular" aria-labelledby="players-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">${esc(t('players.eyebrow'))}</p>
        <h2 class="card-title" id="players-heading">${esc(t('players.title'))} <span class="count-chip">${players.length}</span></h2>
      </div>
      <span class="card-icon tone-blue" aria-hidden="true">${icon('users', { size: 20 })}</span>
    </div>
    ${g.playersError ? `<p class="inline-warn">${icon('alert', { size: 14 })} ${esc(t('players.loadWarn', { error: localizeMessage(g.playersError) }))}</p>` : ''}
    ${players.length
      ? `<ul class="player-list">${rows}</ul>`
      : emptyState({ iconName: 'users', title: t('players.emptyTitle'), text: t('players.emptyText'), compact: true })}
  </section>`;
}

function genTone(type) {
  const s = String(type ?? '').toLowerCase();
  if (s === 'gas' || s === 'solar') return 'amber';
  if (s === 'wind') return 'teal';
  if (s === 'hydro') return 'blue';
  return 'slate';
}

function portfolioCard() {
  const g = state.game;
  const d = g.data;
  const gens = Array.isArray(g.generators) ? g.generators : [];
  const head = `<div class="card-head">
      <div>
        <p class="eyebrow">${esc(t('portfolio.eyebrow'))}</p>
        <h2 class="card-title" id="portfolio-heading">${esc(t('portfolio.title'))} ${g.joined && gens.length ? `<span class="count-chip">${gens.length}</span>` : ''}</h2>
      </div>
      <span class="card-icon tone-teal" aria-hidden="true">${icon('plant', { size: 20 })}</span>
    </div>`;

  let body;
  if (g.myPlayerError) {
    body = errorBanner(t('portfolio.loadError', { error: localizeMessage(g.myPlayerError) }), 'retry-game', t('common.refresh'));
  } else if (!g.joined) {
    body = emptyState({
      iconName: 'plant',
      title: t('portfolio.emptyTitle'),
      text: d.status === 'setup' ? t('portfolio.emptySetup') : t('portfolio.emptyNotJoined'),
      compact: true,
    });
  } else if (!gens.length) {
    body = emptyState({ iconName: 'plant', title: t('portfolio.emptyNoneTitle'), text: t('portfolio.emptyNoneText'), compact: true });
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
  const availText = avPct === null ? t('gen.availUnknown') : formatPercent(avPct, 0);
  const maintNote = maint !== null && maint !== undefined
    ? `<p class="gen-maint">${icon('hourglass', { size: 14 })} ${esc(t('gen.maintUntil', { turn: maint }))}</p>`
    : tone !== 'online'
      ? `<p class="gen-maint gen-maint-muted">${icon('info', { size: 14 })} ${esc(tone === 'maintenance' ? t('gen.maintNoBid') : t('gen.offlineNoBid'))}</p>`
      : '';

  return `<article class="gen-card gen-${tone}">
    <div class="gen-head">
      <span class="gen-icon tone-${genTone(gen.gen_type)}" aria-hidden="true">${icon(genIconName(gen.gen_type), { size: 20 })}</span>
      <div class="gen-title">
        <h3 class="gen-name">${esc(gen.name || t('gen.defaultName'))}</h3>
        <p class="gen-type">${esc(t('gen.typeLine', { type: genTypeLabel(gen.gen_type), bus: gen.bus_id ?? '—' }))}</p>
      </div>
      ${genStatusBadge(gen.status)}
    </div>
    <dl class="gen-stats">
      <div><dt>${esc(t('gen.capacity'))}</dt><dd class="mono">${esc(cap === null ? '—' : formatMw(cap, 0))}</dd></div>
      <div><dt>${esc(t('gen.marginalCost'))}</dt><dd class="mono">${esc(formatPrice(gen.marginal_cost))}</dd></div>
      <div><dt>${esc(t('gen.usable'))}</dt><dd class="mono">${esc(usable === null ? '—' : formatMw(usable, 1))}</dd></div>
      <div><dt>${esc(t('gen.co2'))}</dt><dd class="mono">${co2 === null ? '—' : esc(`${formatNumber(co2, 2)} t/MWh`)}</dd></div>
    </dl>
    <div class="gen-avail">
      <div class="gen-avail-label"><span>${esc(t('gen.availability'))}</span><span class="mono">${esc(avPct === null ? '—' : formatPercent(avPct, 0))}</span></div>
      <div class="meter meter-teal" role="img" aria-label="${esc(t('gen.availAria', { value: availText }))}"><span style="width:${avPct === null ? 0 : avPct}%"></span></div>
      <p class="gen-avail-hint">${esc(t('gen.availFormula', { value: usable !== null ? ` = ${formatMw(usable, 1)}` : '' }))}</p>
    </div>
    ${maintNote}
  </article>`;
}

/* ---- Bidding ------------------------------------------------------ */

function biddingSection() {
  const g = state.game;
  const d = g.data;

  if (!g.joined) {
    const text = d.status === 'setup' ? t('bids.closedSetup') : t('bids.closedNotJoined');
    return `<section class="card bidding-closed" id="section-teklifler" aria-labelledby="bids-closed-heading">
      <div class="card-head">
        <div><p class="eyebrow">${esc(t('bids.eyebrow'))}</p><h2 class="card-title" id="bids-closed-heading">${esc(t('bids.title'))}</h2></div>
        <span class="card-icon tone-slate" aria-hidden="true">${icon('send', { size: 20 })}</span>
      </div>
      ${emptyState({ iconName: 'send', title: t('bids.closedTitle'), text, compact: true })}
    </section>`;
  }

  // Table mode widens the bid card to col-8 and the bid book to col-4 (align-items: start);
  // single mode keeps the original col-6 / col-6 layout untouched.
  const tableMode = !!(state.bulkBid && state.bulkBid.mode === 'table');
  return `<section class="game-section" id="section-teklifler" aria-label="${esc(t('nav.bids'))}">
    <div class="grid-12 ${tableMode ? 'bulk-grid' : ''}">
      <div class="${tableMode ? 'col-8' : 'col-6'}">${bidFormCard()}</div>
      <div class="${tableMode ? 'col-4' : 'col-6'}">${bidsListCard()}</div>
    </div>
  </section>`;
}

function genOptionLabel(gen) {
  const tone = genStatusTone(gen.status);
  const base = `${gen.name || t('gen.defaultName')} · ${genTypeLabel(gen.gen_type)} · ${formatMw(gen.capacity_mw, 0)}`;
  if (tone === 'maintenance') return `${base} (${genStatusLabel(gen.status).toLocaleLowerCase(getLocale())})`;
  if (tone === 'offline') return `${base} (${genStatusLabel(gen.status).toLocaleLowerCase(getLocale())})`;
  return base;
}

/** Shortcut modifier label: ⌘ on Apple platforms, Ctrl elsewhere (used in hint + kbd chip). */
function modKey() {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const platform = (nav && ((nav.userAgentData && nav.userAgentData.platform) || nav.platform)) || '';
    return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘' : 'Ctrl';
  } catch (_err) {
    return 'Ctrl';
  }
}

/** Segmented Single hour / Daily Table tablist under the bid card head. */
function bidModeTabs(mode) {
  const tableMode = mode === 'table';
  const tab = (key, id, label, iconName, selected, extra = '') => `<button type="button" role="tab" id="${id}" class="mode-tab ${selected ? 'is-active' : ''}" aria-selected="${selected}" aria-controls="bid-panel-${key}" tabindex="${selected ? '0' : '-1'}" data-action="bulk-mode" data-mode="${key}"${extra}>${icon(iconName, { size: 15 })}<span>${esc(label)}</span>${key === 'table' ? '<span class="mode-tab-count" aria-hidden="true">24</span>' : ''}</button>`;
  return `<div class="mode-tabs" role="tablist" aria-label="${esc(t('bid.modeLabel'))}">
    ${tab('single', 'bid-tab-single', t('bid.modeSingle'), 'clock', !tableMode)}
    ${tab('table', 'bid-tab-table', t('bid.modeTable'), 'list', tableMode, ` title="${esc(t('bid.modeTableHint'))}"`)}
  </div>`;
}

/** Shared generator selector + context line used by both bid entry panels. */
function bidGeneratorField({ gens, selected, error, disabled }) {
  const genContext = selected
    ? `<p class="gen-context">${icon(genIconName(selected.gen_type), { size: 14 })}<span>${esc(t('bid.genContext', {
        capacity: formatMw(selected.capacity_mw, 0),
        usable: formatMw((num(selected.capacity_mw) ?? 0) * (num(selected.availability) ?? 0), 1),
        availability: formatPercent((num(selected.availability) ?? 0) * 100, 0),
        cost: formatPrice(selected.marginal_cost),
        status: genStatusLabel(selected.status),
      }))}</span></p>`
    : '';
  return `<div class="field bid-gen-field">
    <label class="field-label" for="bid-generator">${esc(t('bid.generator'))}</label>
    <select class="input select ${error ? 'is-invalid' : ''}" id="bid-generator" data-change="bid-generator" aria-invalid="${!!error}" ${describedBy(error ? 'bid-generator-err' : '')} ${disabled || !gens.length ? 'disabled' : ''}>
      ${gens.length ? '' : `<option value="">${esc(t('bid.noGenerators'))}</option>`}
      ${gens.map((gen) => `<option value="${esc(gen.id)}" ${Number(gen.id) === Number(state.bidForm.generatorId) ? 'selected' : ''} ${genStatusTone(gen.status) !== 'online' ? 'disabled' : ''}>${esc(genOptionLabel(gen))}</option>`).join('')}
    </select>
    ${error ? fieldError('bid-generator-err', error) : ''}
    ${genContext}
  </div>`;
}

/* ---- Bulk bid table (Daily Table) helpers — shared with app.js ---- */

/**
 * Baseline-relative state of one table row:
 *  empty     — no baseline, both inputs blank
 *  existing  — single-block baseline, inputs still match it (not submitted)
 *  changed   — single-block baseline, values differ (submitted)
 *  new       — no baseline, both inputs filled (submitted)
 *  multi     — multi-block baseline, inputs left blank (untouched, not cancelled)
 *  replaced  — multi-block baseline, user filled the row (submitted as single block)
 *  cleared   — single-block baseline with both inputs emptied (cancel_hours)
 *  partial   — only one of quantity/price filled (validation error)
 */
export function bulkRowState(bulk, h) {
  const row = (bulk.rows && bulk.rows[h]) || { quantity_mw: '', price_eur_per_mwh: '' };
  const base = (bulk.baseline && bulk.baseline[h]) || { kind: 'none' };
  const qRaw = String(row.quantity_mw ?? '').trim();
  const pRaw = String(row.price_eur_per_mwh ?? '').trim();
  const qEmpty = qRaw === '';
  const pEmpty = pRaw === '';
  if (qEmpty && pEmpty) {
    if (base.kind === 'single') return 'cleared';
    if (base.kind === 'multi') return 'multi';
    return 'empty';
  }
  if (qEmpty || pEmpty) return 'partial';
  const q = parseLocaleNumber(qRaw);
  const p = parseLocaleNumber(pRaw);
  if (base.kind === 'single' && q !== null && p !== null) {
    const bq = num(base.quantity_mw);
    const bp = num(base.price_eur_per_mwh);
    const same = bq !== null && bp !== null && Math.abs(q - bq) < 1e-9 && Math.abs(p - bp) < 1e-9;
    return same ? 'existing' : 'changed';
  }
  if (base.kind === 'multi') return 'replaced';
  return 'new';
}

/** Internal row state → visible order-blotter state (spec §2.2). */
const BULK_DISPLAY_STATE = {
  existing: 'active',
  changed: 'changed',
  new: 'new',
  replaced: 'new',
  multi: 'multi',
  cleared: 'cancel',
  empty: 'empty',
};

const BULK_STATE_WORD = {
  active: 'Active',
  changed: 'Changed',
  new: 'New',
  cancel: 'Cancel',
  multi: 'Multi',
  error: 'Error',
};

function bulkErrorsVisible(bulk, h) {
  return !!bulk.attempted || !!(bulk.blurred && bulk.blurred[h]);
}

function bulkSelectedGen() {
  const g = state.game;
  const gens = Array.isArray(g.generators) ? g.generators : [];
  return gens.find((x) => Number(x.id) === Number(state.bidForm.generatorId)) || null;
}

function bulkCellErrorInner(message) {
  const text = localizeMessage(message);
  if (!text) return '';
  return `${icon('alert', { size: 12 })}<span>${esc(text)}</span>`;
}

function bulkWarnInner() {
  const gen = bulkSelectedGen();
  const avail = gen ? (num(gen.capacity_mw) ?? 0) * (num(gen.availability) ?? 0) : 0;
  return `${icon('info', { size: 12 })}<span>${esc(t('v.bulk.overAvail', { avail: formatNumber(avail, 1) }))}</span>`;
}

/**
 * Everything needed to render or in-place patch one table row: data-state, hour-cell
 * micro-label + tooltip, aria attributes, cell error/warning text. Reads state.bulkBid.
 */
export function bulkRowPatch(h) {
  const bulk = state.bulkBid;
  const raw = bulkRowState(bulk, h);
  const errs = (bulk.errors && bulk.errors[h]) || { quantity_mw: null, price_eur_per_mwh: null, warn: false };
  const visible = bulkErrorsVisible(bulk, h);
  const base = (bulk.baseline && bulk.baseline[h]) || { kind: 'none' };
  const qShown = visible && !!errs.quantity_mw;
  const pShown = visible && !!errs.price_eur_per_mwh;
  const wShown = visible && !!errs.warn && !qShown;

  let stateName;
  if (qShown || pShown) stateName = 'error';
  else if (raw === 'partial') stateName = base.kind === 'single' ? 'changed' : 'new';
  else stateName = BULK_DISPLAY_STATE[raw] || 'empty';

  const word = BULK_STATE_WORD[stateName];
  const label = word ? t(`bulk.state${word}`) : '';
  const tip = stateName === 'error' || stateName === 'empty' ? '' : t(`bulk.state${word}Tip`);
  const stateHtml = stateName !== 'empty'
    ? `<span class="bulk-state bulk-state-${stateName}"${stateName === 'multi' ? ` title="${esc(t('bulk.stateMultiTip'))}"` : ''}>${esc(label)}</span>`
    : '';

  // Untouched multi-block rows point assistive tech at the footnote explaining the replace rule.
  const multiNote = raw === 'multi';
  const qDesc = [];
  if (qShown) qDesc.push(`bulk-qty-${h}-err`);
  if (wShown) qDesc.push(`bulk-qty-${h}-warn`);
  if (multiNote) qDesc.push('bulk-multi-note');
  const pDesc = [];
  if (pShown) pDesc.push(`bulk-price-${h}-err`);
  if (multiNote) pDesc.push('bulk-multi-note');

  const row = (bulk.rows && bulk.rows[h]) || { quantity_mw: '', price_eur_per_mwh: '' };
  const empty = String(row.quantity_mw ?? '').trim() === '' && String(row.price_eur_per_mwh ?? '').trim() === '';
  return {
    state: stateName,
    stateHtml,
    tip,
    qtyInvalid: qShown,
    priceInvalid: pShown,
    qtyDescribedBy: qDesc.join(' '),
    priceDescribedBy: pDesc.join(' '),
    qtyErrorHtml: qShown ? bulkCellErrorInner(errs.quantity_mw) : '',
    priceErrorHtml: pShown ? bulkCellErrorInner(errs.price_eur_per_mwh) : '',
    warnHtml: wShown ? bulkWarnInner() : '',
    clearDisabled: empty,
  };
}

function bulkCountErrorCells(bulk) {
  let n = 0;
  for (const h of HOURS) {
    // Only count errors the user can actually see: cell messages stay hidden until the
    // row is blurred/pasted/filled down or a save is attempted (design spec §2.4).
    if (!bulkErrorsVisible(bulk, h)) continue;
    const e = (bulk.errors && bulk.errors[h]) || {};
    if (e.quantity_mw) n += 1;
    if (e.price_eur_per_mwh) n += 1;
  }
  return n;
}

/**
 * Live ticket data: totals (filled hours / energy / est. revenue), per-segment change
 * summary, error strip text, save / fill-down / clear-all enabled states and labels.
 */
function bulkComputeSummary() {
  const g = state.game;
  const d = g.data || {};
  const bulk = state.bulkBid;
  const inProgress = d.status === 'in_progress';
  const gen = bulkSelectedGen();
  let filled = 0;
  let totalMwh = 0;
  let totalRev = 0;
  let saveCount = 0;
  let cancelCount = 0;
  let singleCount = 0;
  let multiCount = 0;
  let anyText = false;
  for (const h of HOURS) {
    const row = (bulk.rows && bulk.rows[h]) || { quantity_mw: '', price_eur_per_mwh: '' };
    const st = bulkRowState(bulk, h);
    const base = bulk.baseline && bulk.baseline[h];
    if (base && base.kind === 'single') singleCount += 1;
    if (base && base.kind === 'multi') multiCount += 1;
    const qRaw = String(row.quantity_mw ?? '').trim();
    const pRaw = String(row.price_eur_per_mwh ?? '').trim();
    if (qRaw !== '' || pRaw !== '') anyText = true;
    if (st === 'new' || st === 'changed' || st === 'replaced') saveCount += 1;
    else if (st === 'cleared') cancelCount += 1;
    if (qRaw !== '' && pRaw !== '') {
      const q = parseLocaleNumber(qRaw);
      const p = parseLocaleNumber(pRaw);
      if (q !== null && p !== null) {
        filled += 1;
        totalMwh += q;
        totalRev += q * p;
      }
    }
  }
  const mwhRounded = Math.round(totalMwh * 10) / 10;
  const mwhDigits = Number.isInteger(mwhRounded) ? 0 : 1;
  const totalsHtml = `<strong>${esc(t('bulk.summaryHours', { filled: formatNumber(filled, 0) }))}</strong><span class="sep" aria-hidden="true">·</span><span>${esc(formatMwh(mwhRounded, mwhDigits))}</span><span class="sep" aria-hidden="true">·</span><span>~${esc(formatMoney(totalRev, 0))}</span>`;

  const changeParts = [];
  if (saveCount > 0) {
    changeParts.push(`<span class="is-save">${esc(saveCount === 1 ? t('bulk.changesRowsOne') : t('bulk.changesRows', { count: formatNumber(saveCount, 0) }))}</span>`);
  }
  if (cancelCount > 0) {
    changeParts.push(`<span class="is-cancel">${esc(cancelCount === 1 ? t('bulk.changesCancelOne') : t('bulk.changesCancel', { count: formatNumber(cancelCount, 0) }))}</span>`);
  }
  const changesHtml = changeParts.length ? changeParts.join(' ') : `<span class="is-none">${esc(t('bulk.changesNone'))}</span>`;

  const errorCells = bulkCountErrorCells(bulk);
  const errorCount = errorCells + (bulk.generatorError && errorCells === 0 ? 1 : 0);
  const errbarText = errorCount > 0
    ? t(errorCount === 1 ? 'bulk.errorSummaryOne' : 'bulk.errorSummary', { count: formatNumber(errorCount, 0) })
    : '';

  const pending = !!bulk.pending;
  const activeCell = bulk.activeCell;
  const activeHour = activeCell && Number.isInteger(activeCell.hour) ? activeCell.hour : null;
  const canFill = !pending && inProgress && activeHour !== null && activeHour >= 1 && activeHour < 24;
  const fillDownAria = canFill
    ? t('bulk.fillDownAria', { hour: pad2(activeHour), from: pad2(activeHour + 1), to: '24' })
    : t('bulk.fillDown');

  // Primary action: rows to save first; cancel-only edits swap to "Save cancellations (M)".
  const saveDisabled = pending || !inProgress || !(saveCount > 0 || cancelCount > 0);
  const saveLabel = pending
    ? t('bulk.saving')
    : saveCount > 0
      ? t('bulk.save', { count: formatNumber(saveCount, 0) })
      : cancelCount > 0
        ? t('bulk.saveCancel', { count: formatNumber(cancelCount, 0) })
        : t('bulk.save', { count: 0 });
  const saveAria = t('bulk.saveAria', { rows: formatNumber(saveCount, 0), cancels: formatNumber(cancelCount, 0) });

  return {
    filled,
    saveCount,
    cancelCount,
    singleCount,
    multiCount,
    emptyHint: !!gen && singleCount + multiCount === 0,
    totalsHtml,
    changesHtml,
    errorCount,
    errbarText,
    saveDisabled,
    saveLabel,
    saveAria,
    fillDownDisabled: !canFill,
    fillDownAria,
    clearAllDisabled: pending || !inProgress || !(anyText || singleCount > 0),
    toolbarLocked: pending || !inProgress,
  };
}

/** Footer + toolbar patch payload for in-place DOM updates (no full re-render). */
export function bulkFooterPatch() {
  const s = bulkComputeSummary();
  return {
    totalsHtml: s.totalsHtml,
    changesHtml: s.changesHtml,
    errbarHidden: s.errorCount === 0,
    errbarText: s.errbarText,
    saveDisabled: s.saveDisabled,
    saveLabel: s.saveLabel,
    saveAria: s.saveAria,
    fillDownDisabled: s.fillDownDisabled,
    fillDownAria: s.fillDownAria,
    clearAllDisabled: s.clearAllDisabled,
    toolbarLocked: s.toolbarLocked,
  };
}

function bulkRowHtml(h) {
  const bulk = state.bulkBid;
  const row = (bulk.rows && bulk.rows[h]) || { quantity_mw: '', price_eur_per_mwh: '' };
  const p = bulkRowPatch(h);
  const hour = pad2(h);
  const inputBase = 'type="text" inputmode="decimal" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"';
  return `<tr class="bulk-row" data-hour="${h}" data-bulk-row="${h}" data-state="${p.state}">
    <th scope="row" class="bulk-hour-cell"${p.tip ? ` title="${esc(p.tip)}"` : ''}>
      <span class="sr-only">${esc(hourLabel(h))}</span>
      <span class="bulk-hour" aria-hidden="true">${hour}</span>
      <span class="bulk-state-slot" id="bulk-row-state-${h}" ${p.stateHtml ? '' : 'hidden'}>${p.stateHtml}</span>
    </th>
    <td class="bulk-cell bulk-cell-qty">
      <input class="bulk-input" id="bulk-qty-${h}" ${inputBase} value="${esc(row.quantity_mw)}" data-bulk-field="qty" data-bulk-hour="${h}" aria-label="${esc(t('bulk.qtyAria', { hour }))}"${p.qtyInvalid ? ' aria-invalid="true"' : ''} ${describedBy(p.qtyDescribedBy)}>
      <p class="bulk-cell-err" id="bulk-qty-${h}-err" ${p.qtyErrorHtml ? '' : 'hidden'}>${p.qtyErrorHtml}</p>
      <p class="bulk-cell-err bulk-cell-warn" id="bulk-qty-${h}-warn" ${p.warnHtml ? '' : 'hidden'}>${p.warnHtml}</p>
    </td>
    <td class="bulk-cell bulk-cell-price">
      <input class="bulk-input" id="bulk-price-${h}" ${inputBase} value="${esc(row.price_eur_per_mwh)}" data-bulk-field="price" data-bulk-hour="${h}" aria-label="${esc(t('bulk.priceAria', { hour }))}"${p.priceInvalid ? ' aria-invalid="true"' : ''} ${describedBy(p.priceDescribedBy)}>
      <p class="bulk-cell-err" id="bulk-price-${h}-err" ${p.priceErrorHtml ? '' : 'hidden'}>${p.priceErrorHtml}</p>
    </td>
    <td class="bulk-cell-act">
      <button type="button" class="icon-btn icon-btn-danger bulk-clear" id="bulk-clear-${h}" data-action="bulk-clear-row" data-hour="${h}" tabindex="-1" aria-label="${esc(t('bulk.clearRowAria', { hour }))}" title="${esc(t('bulk.clearRow'))}" ${p.clearDisabled ? 'disabled' : ''}>${icon('trash', { size: 15 })}</button>
    </td>
  </tr>`;
}

function bidFormCard() {
  const g = state.game;
  const d = g.data;
  const bf = state.bidForm;
  const bulk = state.bulkBid;
  const inProgress = d.status === 'in_progress';
  const gens = Array.isArray(g.generators) ? g.generators : [];
  const selected = gens.find((x) => Number(x.id) === Number(bf.generatorId)) || null;
  const tableMode = !!bulk && bulk.mode === 'table';
  const err = bf.errors || { generator: '', form: '', blocks: [] };
  const blocks = Array.isArray(bf.blocks) && bf.blocks.length ? bf.blocks : [{ quantity_mw: '', price_eur_per_mwh: '' }];
  const editing = !!bf.editingBidId;
  const activeHours = new Set(
    (g.bids || []).filter((b) => b && Number(b.generator_id) === Number(bf.generatorId)).map((b) => Number(b.delivery_hour))
  );

  const cardHead = `<div class="card-head">
      <div>
        <p class="eyebrow">${esc(t('bid.eyebrow'))}</p>
        <h2 class="card-title" id="bid-form-heading">${esc(t('bid.title'))}</h2>
      </div>
      <span class="card-icon tone-amber" aria-hidden="true">${icon(tableMode ? 'layers' : 'send', { size: 20 })}</span>
    </div>`;
  const lockNotice = inProgress ? '' : `<div class="alert ${d.status === 'completed' ? 'alert-info' : 'alert-warn'}">${icon(d.status === 'completed' ? 'lock' : 'clock', { size: 18 })}<div>${esc(d.status === 'completed' ? t('bid.lockCompleted') : t('bid.lockSetup'))}</div></div>`;
  const tabs = bidModeTabs(tableMode ? 'table' : 'single');

  const editingGenName = bf.editingGenName || (bf.editingGenDefault ? t('gen.defaultName') : '');
  const editingLabel = `${hourLabel(bf.editingHour)} · ${editingGenName}`;
  const editBanner = editing
    ? `<div class="edit-banner" role="status">${icon('edit', { size: 16 })}<div><strong>${esc(t('bid.editingLabel'))}</strong> ${esc(editingLabel)} <span class="muted">${esc(t('bid.editingHint'))}</span></div><button type="button" class="btn btn-ghost btn-xs" data-action="bid-cancel-edit">${esc(t('common.cancel'))}</button></div>`
    : '';

  // Shared general error banner slot: the active mode's last server error.
  const bannerMsg = tableMode ? bulk.generalError : bf.generalError;
  const banner = bannerMsg
    ? `<div class="alert alert-error" role="alert">${icon('alert', { size: 18 })}<div>${esc(localizeMessage(bannerMsg))}</div></div>`
    : '';
  const genError = tableMode ? bulk.generatorError : err.generator;
  // While a bulk save is in flight the generator selector is locked too, so the visible
  // selection can never drift from the generator the pending request targets.
  const genField = bidGeneratorField({ gens, selected, error: genError, disabled: !inProgress || (tableMode && !!bulk.pending) });

  /* ---- single-hour panel (existing behaviour, untouched markup) ---- */
  const blockRows = blocks.map((block, i) => {
    const qErr = (err.blocks && err.blocks[i] && err.blocks[i].quantity_mw) || '';
    const pErr = (err.blocks && err.blocks[i] && err.blocks[i].price_eur_per_mwh) || '';
    return `<div class="block-row">
      <span class="block-index" aria-hidden="true">${i + 1}</span>
      <div class="block-cell">
        <label class="sr-only" for="bid-block-${i}-qty">${esc(t('bid.blockQtyAria', { n: i + 1 }))}</label>
        <div class="input-affix">
          <input class="input input-mono ${qErr ? 'is-invalid' : ''}" id="bid-block-${i}-qty" type="text" inputmode="decimal" autocomplete="off" placeholder="${esc(t('bid.blockQtyPh'))}" value="${esc(block.quantity_mw)}" data-bind="bidForm.blocks.${i}.quantity_mw" data-revalidate="bid" aria-invalid="${!!qErr}" ${describedBy(qErr ? `bid-block-${i}-qty-err` : '')}>
          <span class="affix" aria-hidden="true">MW</span>
        </div>
        ${qErr ? fieldError(`bid-block-${i}-qty-err`, qErr) : ''}
      </div>
      <div class="block-cell">
        <label class="sr-only" for="bid-block-${i}-price">${esc(t('bid.blockPriceAria', { n: i + 1 }))}</label>
        <div class="input-affix">
          <input class="input input-mono ${pErr ? 'is-invalid' : ''}" id="bid-block-${i}-price" type="text" inputmode="decimal" autocomplete="off" placeholder="${esc(t('bid.blockPricePh'))}" value="${esc(block.price_eur_per_mwh)}" data-bind="bidForm.blocks.${i}.price_eur_per_mwh" data-revalidate="bid" aria-invalid="${!!pErr}" ${describedBy(pErr ? `bid-block-${i}-price-err` : '')}>
          <span class="affix" aria-hidden="true">€/MWh</span>
        </div>
        ${pErr ? fieldError(`bid-block-${i}-price-err`, pErr) : ''}
      </div>
      <button type="button" class="icon-btn icon-btn-danger block-remove" data-action="bid-remove-block" data-index="${i}" aria-label="${esc(t('bid.removeBlockAria', { n: i + 1 }))}" ${blocks.length <= 1 ? 'disabled' : ''}>${icon('trash', { size: 16 })}</button>
    </div>`;
  }).join('');

  const hoursHtml = HOURS.map((h) => {
    const active = Number(bf.deliveryHour) === h;
    const hasBid = activeHours.has(h);
    const aria = hasBid ? t('bid.hourAriaActive', { hour: pad2(h) }) : t('bid.hourAria', { hour: pad2(h) });
    return `<button type="button" id="hour-btn-${h}" class="hour-btn ${active ? 'is-active' : ''} ${hasBid ? 'has-bid' : ''}" data-action="bid-hour" data-hour="${h}" aria-pressed="${active}" aria-label="${esc(aria)}">${pad2(h)}</button>`;
  }).join('');

  /* ---- Daily Table panel (order blotter + sticky ticket bar) ---- */
  const s = bulkComputeSummary();
  const mod = modKey();
  const rowsHtml = HOURS.map((h) => bulkRowHtml(h)).join('');
  const emptyHint = s.emptyHint
    ? `<p class="bulk-emptyhint">${icon('info', { size: 15 })}<span>${esc(t('bulk.emptyNoBids'))}</span></p>`
    : '';
  const saveIcon = bulk.pending ? spinner('spinner-sm') : icon('checkSimple', { size: 16 });
  const kbd = mod === '⌘' ? '⌘D' : 'Ctrl+D';
  const fillTitle = s.fillDownDisabled ? t('bulk.fillDown') : s.fillDownAria;

  return `<section class="card bid-form-card ${tableMode ? 'bid-form-card-table' : ''}" aria-labelledby="bid-form-heading">
    ${cardHead}
    ${tabs}
    <form class="bid-form bid-form-shared" data-form="bid" novalidate aria-labelledby="bid-form-heading">
      ${lockNotice}
      ${editBanner}
      ${banner}
      ${genField}
      <div class="bid-panel" id="bid-panel-single" role="tabpanel" aria-labelledby="bid-tab-single" ${tableMode ? 'hidden' : ''}>
        <fieldset class="bid-fieldset" ${inProgress ? '' : 'disabled'}>
          <legend class="sr-only">${esc(t('bid.legend'))}</legend>
          <p class="hint-strip">${icon('info', { size: 15 })}<span>${esc(t('bid.hint'))}</span></p>
          <div class="field">
            <div class="field-label-row">
              <span class="field-label" id="bid-hour-label">${esc(t('bid.hourLabel'))}</span>
              <span class="hour-legend"><i class="hour-dot" aria-hidden="true"></i> ${esc(t('bid.hourLegend'))}</span>
            </div>
            <div class="hour-grid" role="group" aria-labelledby="bid-hour-label">
              ${hoursHtml}
            </div>
          </div>

          <div class="field">
            <div class="blocks-head" aria-hidden="true"><span>#</span><span>${esc(t('bid.qtyCol'))}</span><span>${esc(t('bid.priceCol'))}</span><span></span></div>
            <div class="blocks-list">${blockRows}</div>
            <div class="blocks-foot">
              <button type="button" class="btn btn-ghost btn-sm" data-action="bid-add-block" ${blocks.length >= MAX_BID_BLOCKS ? 'disabled' : ''}>${icon('plus', { size: 15 })}<span>${esc(t('bid.addBlock'))}</span><span class="muted">(${blocks.length}/${MAX_BID_BLOCKS})</span></button>
              <div class="bid-total" id="bid-total">${bidTotalsHtml(selected, blocks)}</div>
            </div>
            <p class="field-hint">${esc(t('bid.rulesHint'))}</p>
            ${err.form ? `<p class="field-error" role="alert">${icon('alert', { size: 14 })}<span>${esc(localizeMessage(err.form))}</span></p>` : ''}
          </div>

          <div class="bid-actions">
            <button type="submit" class="btn btn-primary btn-lg" id="bid-submit" ${bf.pending ? 'disabled' : ''}>
              ${bf.pending ? `${spinner('spinner-sm')}<span>${esc(t('bid.submitting'))}</span>` : `${icon(editing ? 'checkSimple' : 'send', { size: 16 })}<span>${esc(editing ? t('bid.update') : t('bid.submit'))}</span>`}
            </button>
            <button type="button" class="btn btn-ghost" data-action="bid-reset" ${bf.pending ? 'disabled' : ''}>${icon('refresh', { size: 15 })}<span>${esc(t('bid.reset'))}</span></button>
          </div>
          <p class="bid-form-note">${esc(editing ? t('bid.updateNote') : t('bid.submitNote'))}</p>
        </fieldset>
      </div>

      <div class="bid-panel bulk-panel" id="bid-panel-table" role="tabpanel" aria-labelledby="bid-tab-table" ${tableMode ? '' : 'hidden'}>
        <fieldset class="bid-fieldset bulk-fieldset" ${inProgress && !bulk.pending ? '' : 'disabled'}>
          <legend class="sr-only">${esc(t('bulk.legend'))}</legend>
          ${emptyHint}
          <div class="bulk-sheet">
            <div class="bulk-toolbar" role="group" aria-label="${esc(t('bulk.toolbarAria'))}">
              <p class="bulk-hint" id="bulk-paste-hint">${icon('info', { size: 15 })}<span>${esc(t('bulk.hint', { mod }))}</span></p>
              <div class="bulk-tools">
                <button type="button" class="btn btn-secondary btn-sm" id="bulk-fill-down" data-action="bulk-fill-down" aria-label="${esc(s.fillDownAria)}" title="${esc(fillTitle)}" ${s.fillDownDisabled ? 'disabled' : ''}>${icon('arrowDown', { size: 15 })}<span>${esc(t('bulk.fillDown'))}</span><kbd class="kbd" aria-hidden="true">${esc(kbd)}</kbd></button>
                <button type="button" class="btn btn-ghost btn-sm btn-ghost-danger" id="bulk-clear-all" data-action="bulk-clear-all" ${s.clearAllDisabled ? 'disabled' : ''}>${icon('trash', { size: 15 })}<span>${esc(t('bulk.clearAll'))}</span></button>
              </div>
            </div>
            <div class="bulk-scroll" id="bulk-scroll" role="region" tabindex="0" aria-label="${esc(t('bulk.regionAria'))}" aria-describedby="bulk-paste-hint">
              <table class="bulk-table">
                <caption class="sr-only">${esc(t('bulk.caption'))}</caption>
                <thead>
                  <tr>
                    <th scope="col" class="bulk-col-hour">${esc(t('bulk.colHour'))}</th>
                    <th scope="col" class="bulk-col-qty">${esc(t('bid.qtyCol'))}</th>
                    <th scope="col" class="bulk-col-price">${esc(t('bid.priceCol'))}</th>
                    <th scope="col" class="bulk-col-act"><span class="sr-only">${esc(t('bulk.colActions'))}</span></th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
            <div class="bulk-savebar" id="bulk-savebar">
              <div class="bulk-errbar" id="bulk-errbar" role="alert" ${s.errorCount ? '' : 'hidden'}>
                ${icon('alert', { size: 16 })}
                <span id="bulk-errbar-text">${esc(s.errbarText)}</span>
                <button type="button" class="btn btn-ghost btn-xs" id="bulk-go-first-error" data-action="bulk-first-error">${esc(t('bulk.goFirstError'))}</button>
              </div>
              <div class="bulk-savebar-main">
                <p class="bulk-totals" id="bulk-totals">${s.totalsHtml}</p>
                <button type="button" class="btn btn-primary btn-lg bulk-save-btn" id="bulk-save" data-action="bulk-save" aria-label="${esc(s.saveAria)}" ${s.saveDisabled ? 'disabled' : ''}>
                  <span class="bulk-save-icon" aria-hidden="true">${saveIcon}</span>
                  <span id="bulk-save-label">${esc(s.saveLabel)}</span>
                </button>
              </div>
              <p class="bulk-changes" id="bulk-changes">${s.changesHtml}</p>
            </div>
          </div>
          <div class="bulk-notes">
            <p id="bulk-multi-note">${icon('info', { size: 14 })}<span>${esc(t('bulk.footnoteMulti'))}</span></p>
            <p id="bulk-paste-note">${icon('info', { size: 14 })}<span>${esc(t('bulk.footnotePaste'))}</span></p>
          </div>
          <p id="bulk-live" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></p>
        </fieldset>
      </div>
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
  const totalText = valid ? formatMw(total, 1) : '—';
  if (cap === null) {
    return `<div class="bid-total-row"><span>${esc(t('bid.totalQty'))}</span><span class="mono">${esc(totalText)}</span></div>`;
  }
  const pct = cap > 0 ? Math.min(100, Math.max(0, ((valid ? total : 0) / cap) * 100)) : 0;
  const overCap = valid && total > cap;
  const overAvail = valid && !overCap && avail !== null && total > avail + 1e-9;
  const meterClass = overCap ? 'meter-red' : overAvail ? 'meter-amber' : 'meter-teal';
  let note = '';
  if (overCap) note = `<p class="total-note total-note-danger">${icon('alert', { size: 13 })} ${esc(t('bid.overCap', { cap: formatMw(cap, 0) }))}</p>`;
  else if (overAvail) note = `<p class="total-note total-note-warn">${icon('info', { size: 13 })} ${esc(t('bid.overAvail', { avail: formatMw(avail, 1) }))}</p>`;
  else if (!valid) note = `<p class="total-note">${esc(t('bid.totalHint'))}</p>`;
  return `<div class="bid-total-row"><span>${esc(t('bid.totalQty'))}</span><span class="mono"><strong>${esc(totalText)}</strong> / ${esc(formatMw(cap, 0))} ${esc(t('bid.capacityWord'))}</span></div>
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
    listHtml = errorBanner(t('bids.loadError', { error: localizeMessage(g.bidsError) }), 'retry-game', t('common.refresh'));
  } else if (!bids.length) {
    const text = inProgress
      ? t('bids.emptyInProgress')
      : d.status === 'completed'
        ? t('bids.emptyCompleted')
        : t('bids.emptySetup');
    listHtml = emptyState({ iconName: 'send', title: t('bids.emptyTitle'), text, compact: true });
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
            <span class="bid-group-meta">${esc(t('bids.groupMeta', { count: formatNumber(list.length, 0), mw: formatNumber(hourTotal, 0) }))}</span>
          </div>
          ${list.map(bidItem).join('')}
        </div>`;
      }).join('')}
    </div>`;
  }

  return `<section class="card bids-list-card" aria-labelledby="bids-list-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">${esc(t('bids.activeEyebrow'))}</p>
        <h2 class="card-title" id="bids-list-heading">${esc(t('bids.bookTitle'))} <span class="count-chip">${bids.length}</span></h2>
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
  const name = bid.generator_name || (gen && gen.name) || t('bid.plantFallback', { id: bid.generator_id });
  const hour = hourLabel(bid.delivery_hour);
  return `<article class="bid-item ${editingThis ? 'is-editing' : ''}">
    <div class="bid-item-main">
      <div class="bid-item-top">
        <span class="bid-gen">${icon(genIconName(gen && gen.gen_type), { size: 14 })}<span>${esc(name)}</span></span>
        <span class="mono bid-total-mw">${esc(formatNumber(total, 0))} MW</span>
        ${editingThis ? `<span class="tag tag-edit">${esc(t('bid.editingTag'))}</span>` : ''}
      </div>
      <div class="bid-blocks">
        ${blocks.length
          ? blocks.map((b, i) => `<span class="block-chip"><span class="block-chip-idx">${i + 1}</span>${esc(formatNumber(b.quantity_mw, 0))} MW × ${esc(formatPrice(b.price_eur_per_mwh))}</span>`).join('')
          : `<span class="muted">${esc(t('bid.noBlocks'))}</span>`}
      </div>
    </div>
    <div class="bid-item-actions">
      <button type="button" class="btn btn-ghost btn-xs" data-action="bid-edit" data-bid-id="${esc(bid.id)}" aria-label="${esc(t('bid.editAria', { hour, gen: name }))}">${icon('edit', { size: 14 })}<span>${esc(t('bid.edit'))}</span></button>
      <button type="button" class="btn btn-ghost btn-xs btn-ghost-danger" data-action="bid-cancel" data-bid-id="${esc(bid.id)}" aria-label="${esc(t('bid.cancelAria', { hour, gen: name }))}">${icon('trash', { size: 14 })}<span>${esc(t('bid.cancelBtn'))}</span></button>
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
    panel = `<p class="inline-warn">${icon('alert', { size: 14 })} ${esc(t('history.loadError', { error: localizeMessage(g.bidsAllError) }))}</p>`;
  } else if (!history.length) {
    panel = `<p class="history-empty">${esc(t('history.empty'))}</p>`;
  } else {
    const shown = history.slice(0, 30);
    panel = `<div class="history-list">${shown.map(historyItem).join('')}</div>
      ${history.length > shown.length ? `<p class="field-hint">${esc(t('history.shown', { shown: shown.length, total: history.length }))}</p>` : ''}`;
  }

  return `<div class="bid-history">
    <button type="button" class="history-toggle" data-action="toggle-bid-history" aria-expanded="${!!g.showHistory}" aria-controls="bid-history-panel">
      ${icon('list', { size: 15 })}<span>${esc(t('history.toggle'))}</span><span class="count-chip count-chip-sm">${history.length}</span>
      <span class="history-caret ${g.showHistory ? 'is-open' : ''}" aria-hidden="true">${icon('chevronDown', { size: 15 })}</span>
    </button>
    <div id="bid-history-panel" class="history-panel" ${g.showHistory ? '' : 'hidden'}>${panel}</div>
  </div>`;
}

function historyItem(bid) {
  const g = state.game;
  const gen = (g.generators || []).find((x) => Number(x.id) === Number(bid.generator_id));
  const name = bid.generator_name || (gen && gen.name) || t('bid.plantFallback', { id: bid.generator_id });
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
      ${accepted !== null ? `<span class="history-accepted mono">${esc(t('history.accepted', { accepted: formatNumber(accepted, 0), total: formatNumber(total, 0) }))}</span>` : ''}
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
        <p class="eyebrow">${esc(t('market.eyebrow'))}</p>
        <h2 class="section-heading" id="market-heading">${esc(t('market.title'))}</h2>
      </div>
      <div class="section-title-meta">
        ${hasTurn ? `<span class="badge badge-teal">${icon('check', { size: 13 })} ${esc(t('market.lastTurnBadge', { turn: lp }))}</span>` : `<span class="badge badge-muted">${esc(t('market.noResultsBadge'))}</span>`}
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
    [t('stats.totalEnergy'), 'bolt', s ? formatMwh(s.total_energy_traded_mwh) : '—', t('stats.totalEnergySub')],
    [t('stats.avgMcp'), 'activity', s ? formatPrice(s.average_mcp) : '—', t('stats.avgMcpSub')],
    [t('stats.minMcp'), 'arrowDown', s ? formatPrice(s.min_mcp) : '—', t('stats.minMcpSub')],
    [t('stats.maxMcp'), 'arrowUp', s ? formatPrice(s.max_mcp) : '—', t('stats.maxMcpSub')],
    [t('stats.demandMet'), 'gauge', s ? formatPercent(s.demand_met_pct) : '—', t('stats.demandMetSub')],
    [t('stats.turnsCleared'), 'layers', s ? formatNumber(s.total_turns_cleared, 0) : '—', s ? t('stats.marketClears', { count: formatNumber(s.total_market_clears, 0) }) : t('stats.noTurns')],
  ];
  return `<div class="stat-grid-wrap">
    ${g.statsError ? errorBanner(t('stats.loadError', { error: localizeMessage(g.statsError) }), 'retry-game', t('common.refresh')) : ''}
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
      <h3 class="results-empty-title">${esc(t('results.emptyTitle'))}</h3>
      <p class="results-empty-text">${esc(d.status === 'setup' ? t('results.emptySetup') : t('results.emptyProgress'))}</p>
    </div>`;
  }

  if (g.resultsError) {
    return `<div class="card card-pad">${errorBanner(t('results.loadError', { turn: lp, error: localizeMessage(g.resultsError) }), 'retry-game', t('common.refresh'))}</div>`;
  }

  if (!g.results) {
    return `<div class="card card-pad results-loading" aria-busy="true">${spinner()}<span>${esc(t('results.loading', { turn: lp }))}</span></div>`;
  }

  const hours = (Array.isArray(g.results.hours) ? g.results.hours.slice() : [])
    .filter((h) => h && num(h.hour) !== null)
    .sort((a, b) => num(a.hour) - num(b.hour));

  if (!hours.length) {
    return `<div class="card results-empty-card">
      ${emptyChartArt()}
      <h3 class="results-empty-title">${esc(t('results.noneTitle', { turn: g.results.turn ?? lp }))}</h3>
      <p class="results-empty-text">${esc(t('results.noneText'))}</p>
    </div>`;
  }

  const turnNo = g.results.turn ?? lp;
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
        <p class="eyebrow">${esc(t('results.eyebrow', { turn: turnNo }))}</p>
        <h3 class="card-title card-title-md" id="results-chart-heading">${esc(t('results.chartTitle'))}</h3>
      </div>
      <div class="chart-meta">
        <span class="meta-chip">${esc(t('results.avgChip'))} <strong class="mono">${esc(formatPrice(avg))}</strong></span>
        ${peak ? `<span class="meta-chip">${esc(t('results.peakChip', { price: formatPrice(peak.clearing_price), hour: hourLabel(peak.hour) }))}</span>` : ''}
        <span class="meta-chip">${esc(t('results.totalAccepted'))} <strong class="mono">${esc(formatMwh(totalGen))}</strong></span>
      </div>
    </div>
    <div class="chart-scroll">${resultsChart(hours, { turn: turnNo })}</div>
    <p class="chart-scroll-hint">${icon('arrowRight', { size: 12 })} ${esc(t('results.scrollHint'))}</p>
    <details class="data-details">
      <summary>${icon('list', { size: 15 })}<span>${esc(t('results.tableSummary', { count: hours.length }))}</span></summary>
      <div class="table-wrap">
        <table class="data-table">
          <caption class="sr-only">${esc(t('results.tableCaption', { turn: turnNo }))}</caption>
          <thead><tr><th scope="col">${esc(t('results.colHour'))}</th><th scope="col" class="num">${esc(t('results.colMcp'))}</th><th scope="col" class="num">${esc(t('results.colForecast'))}</th><th scope="col" class="num">${esc(t('results.colDemand'))}</th><th scope="col" class="num">${esc(t('results.colGen'))}</th></tr></thead>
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
    body = errorBanner(t('ph.loadError', { error: localizeMessage(g.priceHistoryError) }), 'retry-game', t('common.refresh'));
  } else if (!ph) {
    body = `<div class="results-loading" aria-busy="true">${spinner()}<span>${esc(t('ph.loading'))}</span></div>`;
  } else if (!turns.length) {
    body = emptyState({ iconName: 'chart', title: t('ph.emptyTitle'), text: t('ph.emptyText'), compact: true });
  } else {
    const tableRows = turns.map((x) => `<tr>
      <th scope="row">${esc(t('unit.turn', { turn: x.turn }))}</th>
      <td class="num mono">${esc(formatNumber(x.avg, 2))}</td>
      <td class="num mono">${esc(formatNumber(x.min, 2))}</td>
      <td class="num mono">${esc(formatNumber(x.max, 2))}</td>
      <td class="num mono">${esc(formatNumber(x.count, 0))}</td>
    </tr>`).join('');
    body = `<div class="chart-scroll">${priceHistoryChart(rows)}</div>
      <p class="chart-scroll-hint">${icon('arrowRight', { size: 12 })} ${esc(t('ph.scrollHint'))}</p>
      <details class="data-details">
        <summary>${icon('list', { size: 15 })}<span>${esc(t('ph.tableSummary', { count: turns.length }))}</span></summary>
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">${esc(t('ph.tableCaption'))}</caption>
            <thead><tr><th scope="col">${esc(t('ph.colTurn'))}</th><th scope="col" class="num">${esc(t('ph.colAvg'))}</th><th scope="col" class="num">${esc(t('ph.colMin'))}</th><th scope="col" class="num">${esc(t('ph.colMax'))}</th><th scope="col" class="num">${esc(t('ph.colCount'))}</th></tr></thead>
            <tbody>${tableRows}</tbody>
          </table>
        </div>
      </details>`;
  }

  return `<section class="card chart-card history-chart-card" aria-labelledby="price-history-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">${esc(t('ph.eyebrow'))}</p>
        <h3 class="card-title card-title-md" id="price-history-heading">${esc(t('ph.title'))}</h3>
      </div>
      <span class="meta-chip">${esc(t('ph.lastTurns', { n: ph && ph.turns_requested ? ph.turns_requested : 10 }))}</span>
    </div>
    ${body}
  </section>`;
}

function eventsCard(lp) {
  const g = state.game;
  const events = Array.isArray(g.events) ? g.events : [];
  let body;
  if (g.eventsError) {
    body = errorBanner(t('events.loadError', { error: localizeMessage(g.eventsError) }), 'retry-game', t('common.refresh'));
  } else if (!events.length) {
    body = emptyState({
      iconName: 'shield',
      title: t('events.emptyTitle'),
      text: t('events.emptyText'),
      compact: true,
    });
  } else {
    body = `<ul class="event-list">${events.map(eventItem).join('')}</ul>`;
  }
  return `<section class="card events-card" aria-labelledby="events-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">${esc(t('events.eyebrow'))}</p>
        <h3 class="card-title card-title-md" id="events-heading">${esc(t('events.title', { turn: lp }))}</h3>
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
  const assetLabel = gen ? gen.name : assetId !== null ? t('events.assetFallback', { id: assetId }) : '';
  const description = translateEventDescription(ev.description, ev.event_type) || '—';
  const turnText = ev.turn !== null && ev.turn !== undefined ? t('unit.turn', { turn: ev.turn }) : t('unit.turn', { turn: '—' });
  return `<li class="event-item sev-${sev.tone}">
    <div class="event-top">
      <span class="sev-chip sev-${sev.tone}"><i aria-hidden="true"></i>${esc(sev.label)}</span>
      <span class="event-type">${esc(eventTypeLabel(ev.event_type))}</span>
      <span class="event-turn">${esc(turnText)}</span>
    </div>
    <p class="event-desc">${esc(description)}</p>
    ${assetLabel ? `<p class="event-asset">${icon('plant', { size: 13 })} ${esc(t('events.asset', { asset: assetLabel }))}</p>` : ''}
  </li>`;
}

/* ---- Leaderboard & performance ------------------------------------ */

function leaderboardSection() {
  return `<section class="game-section" id="section-siralama" aria-labelledby="leaderboard-heading">
    <div class="section-title-row">
      <div>
        <p class="eyebrow">${esc(t('lb.eyebrow'))}</p>
        <h2 class="section-heading" id="leaderboard-heading">${esc(t('lb.title'))}</h2>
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
  const options = sortOptions();
  const sortBy = options.some((o) => o.value === g.sortBy) ? g.sortBy : 'cash_balance';
  const metricLabel = (options.find((o) => o.value === sortBy) || options[0]).label;
  const rows = lb && Array.isArray(lb.data) ? lb.data : [];
  const myId = g.myPlayer ? g.myPlayer.id : null;

  let body;
  if (g.leaderboardError) {
    body = errorBanner(t('lb.loadError', { error: localizeMessage(g.leaderboardError) }), 'leaderboard-retry', t('common.refresh'));
  } else if (!lb) {
    body = `<div class="results-loading" aria-busy="true">${spinner()}<span>${esc(t('lb.loading'))}</span></div>`;
  } else if (!rows.length) {
    body = emptyState({ iconName: 'trophy', title: t('lb.emptyTitle'), text: t('lb.emptyText'), compact: true });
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
          <span class="company-name">${esc(r.player_name || t('common.playerFallback'))}</span>
          ${me ? `<span class="tag tag-you">${esc(t('common.youTag'))}</span>` : ''}
        </th>
        <td class="num mono">${esc(formatMoney(r.cash_balance))}</td>
        <td class="num mono ${net !== null && net < 0 ? 'text-red' : net !== null && net > 0 ? 'text-teal' : ''}">${esc(formatSignedMoney(r.net_profit))}</td>
        <td class="num">
          <span class="mono">${esc(formatPercent(r.market_share_pct))}</span>
          <span class="cell-bar" aria-hidden="true"><i style="width:${share === null ? 0 : Math.max(0, Math.min(100, share))}%"></i></span>
        </td>
        <td class="num">
          <span class="mono">${esc(formatPercent(r.acceptance_rate))}</span>
          <span class="cell-sub">${esc(t('lb.bidsRatio', { accepted: formatNumber(r.bids_accepted, 0), submitted: formatNumber(r.bids_submitted, 0) }))}</span>
        </td>
        <td class="num mono">${esc(formatNumber(r.total_generation_mwh, 0))}</td>
      </tr>`;
    }).join('');

    body = `<div class="table-wrap">
      <table class="lb-table">
        <caption class="sr-only">${esc(t('lb.caption', { metric: metricLabel }))}</caption>
        <thead>
          <tr>
            <th scope="col" class="rank-cell">${esc(t('lb.colRank'))}</th>
            <th scope="col">${esc(t('lb.colCompany'))}</th>
            <th scope="col" class="num">${esc(t('lb.colCash'))}</th>
            <th scope="col" class="num">${esc(t('lb.colNetProfit'))}</th>
            <th scope="col" class="num">${esc(t('lb.colShare'))}</th>
            <th scope="col" class="num">${esc(t('lb.colAcceptance'))}</th>
            <th scope="col" class="num">${esc(t('lb.colGen'))}</th>
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
    </div>`;
  }

  return `<section class="card leaderboard-card" aria-labelledby="leaderboard-card-heading">
    <div class="card-head leaderboard-head">
      <div>
        <p class="eyebrow">${esc(t('lb.eyebrow2'))}</p>
        <h3 class="card-title card-title-md" id="leaderboard-card-heading">${esc(t('lb.cardTitle'))}</h3>
      </div>
      <div class="sort-field">
        <label class="field-label" for="leaderboard-sort">${esc(t('lb.sortLabel'))}</label>
        <select class="input select select-sm" id="leaderboard-sort" data-bind="game.sortBy" data-change="leaderboard">
          ${options.map((o) => `<option value="${esc(o.value)}" ${sortBy === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
        </select>
      </div>
    </div>
    ${body}
    <p class="card-footnote">${icon('info', { size: 13 })} ${esc(t('lb.footnote'))}</p>
  </section>`;
}

function performanceCard() {
  const g = state.game;
  const perf = g.performance;
  let body;

  if (!g.joined) {
    body = emptyState({ iconName: 'chart', title: t('perf.emptyTitle'), text: t('perf.emptyText'), compact: true });
  } else if (g.performanceError) {
    body = errorBanner(t('perf.loadError', { error: localizeMessage(g.performanceError) }), 'retry-game', t('common.refresh'));
  } else if (!perf) {
    body = `<div class="results-loading" aria-busy="true">${spinner()}<span>${esc(t('perf.loading'))}</span></div>`;
  } else {
    const profit = num(perf.cumulative_profit);
    const net = num(perf.net_profit);
    body = `<div class="perf-hero">
        <p class="perf-label">${esc(t('perf.cash'))}</p>
        <p class="perf-cash mono">${esc(formatMoney(perf.cash_balance))}</p>
        <div class="perf-tags">
          <span class="perf-tag ${profit !== null && profit < 0 ? 'is-neg' : profit !== null && profit > 0 ? 'is-pos' : ''}">${esc(t('perf.cumulative', { value: formatSignedMoney(perf.cumulative_profit) }))}</span>
          <span class="perf-tag ${net !== null && net < 0 ? 'is-neg' : net !== null && net > 0 ? 'is-pos' : ''}">${esc(t('perf.net', { value: formatSignedMoney(perf.net_profit) }))}</span>
        </div>
      </div>
      <dl class="perf-list">
        <div><dt>${esc(t('perf.totalRevenue'))}</dt><dd class="mono">${esc(formatMoney(perf.total_revenue))}</dd></div>
        <div><dt>${esc(t('perf.totalCosts'))}</dt><dd class="mono">${esc(formatMoney(perf.total_costs))}</dd></div>
        <div><dt>${esc(t('perf.marketShare'))}</dt><dd class="mono">${esc(formatPercent(perf.market_share_pct))}</dd></div>
        <div><dt>${esc(t('perf.acceptance'))}</dt><dd class="mono">${esc(formatPercent(perf.acceptance_rate))} <span class="muted">${esc(t('perf.acceptanceCount', { a: formatNumber(perf.bids_accepted, 0), s: formatNumber(perf.bids_submitted, 0) }))}</span></dd></div>
        <div><dt>${esc(t('perf.totalGen'))}</dt><dd class="mono">${esc(formatMwh(perf.total_generation_mwh))}</dd></div>
      </dl>`;
  }

  return `<section class="card perf-card" aria-labelledby="perf-heading">
    <div class="card-head">
      <div>
        <p class="eyebrow">${esc(t('perf.eyebrow'))}</p>
        <h3 class="card-title card-title-md" id="perf-heading">${esc((perf && perf.player_name) || (g.joined && g.myPlayer && g.myPlayer.company_name) || t('perf.defaultTitle'))}</h3>
      </div>
      <span class="card-icon tone-teal" aria-hidden="true">${icon('chart', { size: 20 })}</span>
    </div>
    ${body}
  </section>`;
}
