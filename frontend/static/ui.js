/**
 * marketGame — UI primitives outside the main app tree:
 * toasts (aria-live region) and accessible modal dialogs (help + confirm).
 * All visible copy comes from the i18n dictionary.
 */

import { icon } from './icons.js';
import { esc } from './format.js';
import { t, localizeMessage } from './i18n.js';

export function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */

const MAX_TOASTS = 4;
const TOAST_ICONS = { success: 'check', error: 'alert', warn: 'alert', info: 'info' };
const TOAST_DURATIONS = { success: 4500, info: 5000, warn: 6500, error: 8000 };
const toastTimers = new Map();
/** Live toast messages keyed by toast id, kept so a language switch can re-render them. */
const toastMessages = new Map();
let toastSeq = 0;

/**
 * Resolve a toast message for the active language.
 * Accepts the same deferred forms as localizeMessage() — `{ key, params }`, `{ raw }` —
 * plus a function `() => string` for composite messages that need several dictionary
 * pieces (e.g. "Turn 3 processed · 24 hourly results. Next up: Turn 4.").
 */
function resolveToastText(message) {
  if (typeof message === 'function') {
    try {
      return localizeMessage(message());
    } catch (_err) {
      return '';
    }
  }
  return localizeMessage(message);
}

function removeToastNode(node) {
  if (!node || !node.parentNode) return;
  const id = node.getAttribute('data-toast-id');
  if (id && toastTimers.has(id)) {
    clearTimeout(toastTimers.get(id));
    toastTimers.delete(id);
  }
  if (id) toastMessages.delete(id);
  node.remove();
}

function dismissToast(id) {
  // Callers pass the numeric id returned by toast(); map keys and the DOM
  // attribute use the string form, so normalise once here.
  const key = String(id);
  const region = document.getElementById('toast-region');
  if (!region) return;
  const node = region.querySelector(`[data-toast-id="${key}"]`);
  if (!node) return;
  if (toastTimers.has(key)) {
    clearTimeout(toastTimers.get(key));
    toastTimers.delete(key);
  }
  node.classList.add('is-leaving');
  setTimeout(() => {
    node.remove();
    toastMessages.delete(key);
  }, prefersReducedMotion() ? 0 : 180);
}

/**
 * Re-render the text of every visible toast in the active language. Called from
 * switchLanguage() because the toast region lives outside #app.
 */
export function retranslateToasts() {
  const region = document.getElementById('toast-region');
  if (!region) return;
  for (const el of Array.from(region.children)) {
    const id = el.getAttribute('data-toast-id');
    if (!id || !toastMessages.has(id)) continue;
    const msg = el.querySelector('.toast-message');
    if (msg) msg.textContent = resolveToastText(toastMessages.get(id));
    const closeBtn = el.querySelector('.toast-close');
    if (closeBtn) closeBtn.setAttribute('aria-label', t('toast.dismissAria'));
  }
}

/**
 * Show a transient notification. Message is rendered with textContent (never as HTML)
 * and re-resolved whenever the UI language changes while the toast is still visible.
 * @param {string | {key: string, params?: object} | {raw: string} | (() => string)} message
 * @param {'success'|'error'|'warn'|'info'} [tone]
 */
export function toast(message, tone = 'info') {
  const region = document.getElementById('toast-region');
  if (!region || !message) return null;
  const text = resolveToastText(message);
  if (!text) return null;
  const toneKey = TOAST_ICONS[tone] ? tone : 'info';

  // Keep the region short: drop the oldest toast when at capacity.
  while (region.children.length >= MAX_TOASTS) {
    removeToastNode(region.firstElementChild);
  }

  const id = ++toastSeq;
  const el = document.createElement('div');
  el.className = `toast toast-${toneKey}`;
  el.setAttribute('data-toast-id', String(id));
  el.setAttribute('role', toneKey === 'error' ? 'alert' : 'status');

  const iconEl = document.createElement('span');
  iconEl.className = 'toast-icon';
  iconEl.innerHTML = icon(TOAST_ICONS[toneKey], { size: 18 });

  const msg = document.createElement('p');
  msg.className = 'toast-message';
  msg.textContent = text;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', t('toast.dismissAria'));
  closeBtn.innerHTML = icon('x', { size: 15 });
  closeBtn.addEventListener('click', () => dismissToast(id));

  el.append(iconEl, msg, closeBtn);
  region.appendChild(el);

  toastMessages.set(String(id), message);
  const timer = setTimeout(() => dismissToast(id), TOAST_DURATIONS[toneKey]);
  toastTimers.set(String(id), timer);
  return id;
}

/* ------------------------------------------------------------------ */
/* Modal dialogs (help + confirm)                                      */
/* ------------------------------------------------------------------ */

let modal = null;

export function isModalOpen() {
  return modal !== null;
}

export function openHelp() {
  modal = {
    kind: 'help',
    title: t('modal.help.title'),
    bodyHtml: helpBodyHtml(),
    tone: 'amber',
    iconName: 'help',
    busy: false,
    error: '',
    lastFocus: document.activeElement,
  };
  renderModal();
}

/**
 * Open a confirmation dialog. `bodyHtml` MUST be built from trusted templates with
 * every dynamic value escaped by the caller (views/app use esc()).
 */
export function openConfirm({
  title,
  bodyHtml = '',
  confirmLabel = t('common.confirm'),
  cancelLabel = t('common.cancel'),
  tone = 'primary',
  iconName = 'info',
  onConfirm,
}) {
  modal = {
    kind: 'confirm',
    title,
    bodyHtml,
    confirmLabel,
    cancelLabel,
    tone,
    iconName,
    onConfirm: typeof onConfirm === 'function' ? onConfirm : null,
    busy: false,
    busyLabel: '',
    error: '',
    lastFocus: document.activeElement,
  };
  renderModal();
}

export function closeModal(force = false) {
  if (!modal) return;
  if (modal.busy && !force) return;
  const last = modal.lastFocus;
  modal = null;
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
  document.documentElement.classList.remove('modal-open');
  if (last && document.contains(last) && typeof last.focus === 'function') {
    try {
      last.focus({ preventScroll: true });
    } catch (_e) {
      /* element may have been re-rendered; ignore */
    }
  }
}

export function setModalBusy(busy, busyLabel = t('common.working')) {
  if (!modal) return;
  modal.busy = !!busy;
  modal.busyLabel = busy ? busyLabel : '';
  if (busy) modal.error = '';
  renderModal();
}

export function setModalError(message) {
  if (!modal) return;
  modal.busy = false;
  modal.error = message || { key: 'error.actionFailed' };
  renderModal();
}

/** Run the confirm handler registered with openConfirm(); handlers control busy/close state. */
export async function runModalConfirm() {
  if (!modal || modal.busy || modal.kind !== 'confirm') return;
  const handler = modal.onConfirm;
  if (!handler) {
    closeModal(true);
    return;
  }
  try {
    await handler();
  } catch (err) {
    if (modal) setModalError(err && err.message ? err.message : t('error.actionFailed'));
  }
}

function renderModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  if (!modal) {
    root.innerHTML = '';
    document.documentElement.classList.remove('modal-open');
    return;
  }

  const isHelp = modal.kind === 'help';
  const toneClass = modal.tone === 'danger' ? 'danger' : modal.tone === 'teal' ? 'teal' : 'amber';
  const confirmClass =
    modal.tone === 'danger' ? 'btn-danger' : modal.tone === 'teal' ? 'btn-teal' : 'btn-primary';

  const confirmInner = modal.busy
    ? `<span class="spinner spinner-sm" aria-hidden="true"></span><span>${esc(modal.busyLabel || t('common.working'))}</span>`
    : `<span>${esc(modal.confirmLabel || t('common.confirm'))}</span>`;

  const actions = isHelp
    ? `<button type="button" class="btn btn-primary" data-action="modal-cancel" data-autofocus>${esc(t('modal.okHelp'))}</button>`
    : `<button type="button" class="btn btn-ghost" data-action="modal-cancel" data-autofocus ${modal.busy ? 'disabled' : ''}>${esc(modal.cancelLabel || t('common.cancel'))}</button>
       <button type="button" class="btn ${confirmClass}" data-action="modal-confirm" ${modal.busy ? 'disabled' : ''}>${confirmInner}</button>`;

  root.innerHTML = `<div class="modal-backdrop" data-action="modal-backdrop">
    <div class="modal modal-${isHelp ? 'help' : 'confirm'}" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1">
      <div class="modal-head">
        <span class="modal-icon tone-${toneClass}">${icon(modal.iconName || 'info', { size: 22 })}</span>
        <h2 class="modal-title" id="modal-title">${esc(modal.title)}</h2>
        <button type="button" class="icon-btn modal-close" data-action="modal-cancel" aria-label="${esc(t('modal.closeAria'))}" ${modal.busy ? 'disabled' : ''}>${icon('x', { size: 18 })}</button>
      </div>
      <div class="modal-body" id="modal-body">${modal.bodyHtml || ''}</div>
      ${modal.error ? `<div class="alert alert-error modal-alert" role="alert">${icon('alert', { size: 18 })}<div>${esc(localizeMessage(modal.error))}</div></div>` : ''}
      <div class="modal-actions">${actions}</div>
    </div>
  </div>`;

  document.documentElement.classList.add('modal-open');
  const dialog = root.querySelector('.modal');
  const focusTarget = root.querySelector('[data-autofocus]') || dialog;
  if (focusTarget && typeof focusTarget.focus === 'function') {
    try {
      focusTarget.focus({ preventScroll: true });
    } catch (_e) {
      /* ignore */
    }
  }
}

/** Keyboard handling for the open modal: Escape closes, Tab is trapped inside the dialog. */
export function handleModalKeydown(event) {
  if (!modal) return false;
  if (event.key === 'Escape') {
    event.preventDefault();
    if (!modal.busy) closeModal();
    return true;
  }
  if (event.key === 'Tab') {
    const root = document.getElementById('modal-root');
    const dialog = root ? root.querySelector('.modal') : null;
    if (!dialog) return false;
    const focusables = Array.from(
      dialog.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );
    if (!focusables.length) {
      event.preventDefault();
      dialog.focus();
      return true;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (!dialog.contains(active)) {
      event.preventDefault();
      first.focus();
      return true;
    }
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
      return true;
    }
    if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
      return true;
    }
  }
  return false;
}

function helpBodyHtml() {
  const steps = [1, 2, 3, 4, 5, 6].map((n) => ({
    title: t(`help.step${n}.title`),
    text: t(`help.step${n}.text`),
  }));

  const stepsHtml = steps
    .map(
      (s, i) => `<li class="help-step">
        <span class="help-step-num" aria-hidden="true">${i + 1}</span>
        <div><h3 class="help-step-title">${esc(s.title)}</h3><p class="help-step-text">${esc(s.text)}</p></div>
      </li>`
    )
    .join('');

  return `<p class="help-lead">${esc(t('help.lead'))}</p>
    <ol class="help-steps">${stepsHtml}</ol>
    <div class="alert alert-info help-callout">${icon('ai', { size: 18 })}<div>${esc(t('help.callout'))}</div></div>
    <dl class="help-terms">
      <div><dt>${esc(t('help.term.mcp'))}</dt><dd>${esc(t('help.term.mcpDef'))}</dd></div>
      <div><dt>${esc(t('help.term.dayAhead'))}</dt><dd>${esc(t('help.term.dayAheadDef'))}</dd></div>
      <div><dt>${esc(t('help.term.accepted'))}</dt><dd>${esc(t('help.term.acceptedDef'))}</dd></div>
    </dl>`;
}
