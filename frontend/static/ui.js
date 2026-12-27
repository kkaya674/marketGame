/**
 * marketGame — UI primitives outside the main app tree:
 * toasts (aria-live region) and accessible modal dialogs (help + confirm).
 */

import { icon } from './icons.js';
import { esc } from './format.js';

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
let toastSeq = 0;

function removeToastNode(node) {
  if (!node || !node.parentNode) return;
  const id = node.getAttribute('data-toast-id');
  if (id && toastTimers.has(id)) {
    clearTimeout(toastTimers.get(id));
    toastTimers.delete(id);
  }
  node.remove();
}

function dismissToast(id) {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const node = region.querySelector(`[data-toast-id="${id}"]`);
  if (!node) return;
  if (toastTimers.has(id)) {
    clearTimeout(toastTimers.get(id));
    toastTimers.delete(id);
  }
  node.classList.add('is-leaving');
  setTimeout(() => node.remove(), prefersReducedMotion() ? 0 : 180);
}

/**
 * Show a transient notification. Message is inserted with textContent (never as HTML).
 * @param {string} message
 * @param {'success'|'error'|'warn'|'info'} [tone]
 */
export function toast(message, tone = 'info') {
  const region = document.getElementById('toast-region');
  if (!region || !message) return null;
  const t = TOAST_ICONS[tone] ? tone : 'info';

  // Keep the region short: drop the oldest toast when at capacity.
  while (region.children.length >= MAX_TOASTS) {
    removeToastNode(region.firstElementChild);
  }

  const id = ++toastSeq;
  const el = document.createElement('div');
  el.className = `toast toast-${t}`;
  el.setAttribute('data-toast-id', String(id));
  el.setAttribute('role', t === 'error' ? 'alert' : 'status');

  const iconEl = document.createElement('span');
  iconEl.className = 'toast-icon';
  iconEl.innerHTML = icon(TOAST_ICONS[t], { size: 18 });

  const msg = document.createElement('p');
  msg.className = 'toast-message';
  msg.textContent = String(message);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Bildirimi kapat');
  closeBtn.innerHTML = icon('x', { size: 15 });
  closeBtn.addEventListener('click', () => dismissToast(id));

  el.append(iconEl, msg, closeBtn);
  region.appendChild(el);

  const timer = setTimeout(() => dismissToast(id), TOAST_DURATIONS[t]);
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
    title: 'Nasıl Oynanır?',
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
  confirmLabel = 'Onayla',
  cancelLabel = 'Vazgeç',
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

export function setModalBusy(busy, busyLabel = 'İşleniyor…') {
  if (!modal) return;
  modal.busy = !!busy;
  modal.busyLabel = busy ? busyLabel : '';
  if (busy) modal.error = '';
  renderModal();
}

export function setModalError(message) {
  if (!modal) return;
  modal.busy = false;
  modal.error = message || 'İşlem tamamlanamadı.';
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
    if (modal) setModalError(err && err.message ? err.message : 'İşlem tamamlanamadı.');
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
    ? `<span class="spinner spinner-sm" aria-hidden="true"></span><span>${esc(modal.busyLabel || 'İşleniyor…')}</span>`
    : `<span>${esc(modal.confirmLabel || 'Onayla')}</span>`;

  const actions = isHelp
    ? `<button type="button" class="btn btn-primary" data-action="modal-cancel" data-autofocus>Anladım, oyuna dön</button>`
    : `<button type="button" class="btn btn-ghost" data-action="modal-cancel" data-autofocus ${modal.busy ? 'disabled' : ''}>${esc(modal.cancelLabel || 'Vazgeç')}</button>
       <button type="button" class="btn ${confirmClass}" data-action="modal-confirm" ${modal.busy ? 'disabled' : ''}>${confirmInner}</button>`;

  root.innerHTML = `<div class="modal-backdrop" data-action="modal-backdrop">
    <div class="modal modal-${isHelp ? 'help' : 'confirm'}" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1">
      <div class="modal-head">
        <span class="modal-icon tone-${toneClass}">${icon(modal.iconName || 'info', { size: 22 })}</span>
        <h2 class="modal-title" id="modal-title">${esc(modal.title)}</h2>
        <button type="button" class="icon-btn modal-close" data-action="modal-cancel" aria-label="Pencereyi kapat" ${modal.busy ? 'disabled' : ''}>${icon('x', { size: 18 })}</button>
      </div>
      <div class="modal-body" id="modal-body">${modal.bodyHtml || ''}</div>
      ${modal.error ? `<div class="alert alert-error modal-alert" role="alert">${icon('alert', { size: 18 })}<div>${esc(modal.error)}</div></div>` : ''}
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
  const steps = [
    {
      title: 'Kayıt olun',
      text: 'Kullanıcı adı, e-posta ve rolle (üretici, perakendeci, trader ya da gözlemci) hesap açın. Giriş yaptığınızda lobiye yönlendirilirsiniz.',
    },
    {
      title: 'Oyun kurun ya da katılın',
      text: 'Lobide yeni bir oyun oluşturun (varsayılan 24 tur) ya da hazırlık aşamasındaki bir oyuna şirket adıyla katılın. Katıldığınızda size otomatik olarak başlangıç santralleri atanır.',
    },
    {
      title: 'Santrallerinizi görün',
      text: 'Her santralin kapasitesi, marjinal maliyeti, doluluk oranı ve durumu vardır. Kullanılabilir kapasite = kapasite × doluluk oranı. Çevrimdışı ya da bakımdaki santrallerden teklif veremezsiniz.',
    },
    {
      title: 'Saatlik teklif verin',
      text: 'Oyun başladığında 1–24 saatlerinin her biri için bir santral seçip miktar (MW) ve fiyat (€/MWh) blokları gönderin. Blok fiyatları artan sırada olmalı, miktar en az 1 MW, fiyat 0–500 €/MWh aralığında olmalı ve toplam miktar kapasiteyi aşmamalıdır. Aynı santral ve saat için yeni teklif öncekinin yerine geçer; aktif tekliflerinizi düzenleyebilir veya iptal edebilirsiniz.',
    },
    {
      title: 'Oyun yöneticisi turu ilerletsin',
      text: 'Oyunu kuran kişi (oyun yöneticisi) “Turu İlerlet” ile o turun takasını çalıştırır: yapay zekâ rakipler teklif verir, talep gerçekleşir, teklifler maliyet sırasına göre eşleşir (MCP), kabul edilen üretim gelir yazar ve maliyetler düşülür. İşlem geri alınamaz.',
    },
    {
      title: 'Sonuçları ve sıralamayı izleyin',
      text: 'Piyasa Sonuçları bölümünde saatlik MCP, talep ve kabul edilen üretim grafiğini, olay akışını ve son 10 turun fiyat geçmişini görün. Sıralama bölümünde nakit, kümülatif kâr ve piyasa payına göre kimin önde olduğunu karşılaştırın.',
    },
  ];

  const stepsHtml = steps
    .map(
      (s, i) => `<li class="help-step">
        <span class="help-step-num" aria-hidden="true">${i + 1}</span>
        <div><h3 class="help-step-title">${esc(s.title)}</h3><p class="help-step-text">${esc(s.text)}</p></div>
      </li>`
    )
    .join('');

  return `<p class="help-lead">marketGame, elektrik gün öncesi (day-ahead) piyasasını 24 saatlik turlarla simüle eder. Santrallerinizi verimli kullanın, doğru fiyattan teklif verin ve şebekeyi dengede tutarken kârınızı büyütün.</p>
    <ol class="help-steps">${stepsHtml}</ol>
    <div class="alert alert-info help-callout">${icon('ai', { size: 18 })}<div><strong>Yapay zekâ rakibi:</strong> Oyunu tek insan oyuncuyla başlatırsanız size otomatik olarak <em>AI Balanced</em> eklenir ve tüm saatler için kendisi teklif verir. İki ya da daha fazla insan oyuncu varsa ek rakip eklenmez.</div></div>
    <dl class="help-terms">
      <div><dt>MCP</dt><dd>Piyasa Takas Fiyatı — talebin karşılandığı son kabul edilen teklifin fiyatı (€/MWh).</dd></div>
      <div><dt>Gün Öncesi (Day-Ahead)</dt><dd>Bir sonraki günün 24 saati için bugünden verilen saatlik teklifler.</dd></div>
      <div><dt>Kabul edilen üretim</dt><dd>Takasta eşleşen miktar; gelir = kabul edilen miktar × MCP.</dd></div>
    </dl>`;
}
