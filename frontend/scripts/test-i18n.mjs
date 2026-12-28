#!/usr/bin/env node
/**
 * marketGame — i18n / locale formatting unit checks (no dependencies).
 *
 *   node frontend/scripts/test-i18n.mjs
 *
 * Exercises static/i18n.js + static/format.js directly under Node:
 *  - locale-aware number, currency, percent, date and hour formatting (tr-TR vs en-GB)
 *  - decimal comma AND dot accepted by parseLocaleNumber in both languages
 *  - translation of known backend `detail` errors and event description patterns (TR + EN)
 *  - raw fallback for unknown messages / unknown keys
 *  - deferred messages ({ key, params } / { raw }) resolving in the active language
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const staticDir = pathToFileURL(path.resolve(here, '..', 'static') + path.sep).href;
const i18n = await import(`${staticDir}i18n.js`);
const fmt = await import(`${staticDir}format.js`);
const { setLang, t, translateError, translateEventDescription, localizeMessage, DEFAULT_LANG, getLang, DICTS } = i18n;

let passed = 0;
function eq(actual, expected, label) {
  assert.equal(actual, expected, label);
  passed += 1;
}

/* ---- Türkçe (default, nothing stored) -------------------------------- */
eq(DEFAULT_LANG, 'tr', 'default language');
eq(getLang(), 'tr', 'initial language');
eq(fmt.formatMoney(1234567.89), '€1.234.567,89', 'TR currency');
eq(fmt.formatNumber(1234.5, 2), '1.234,50', 'TR number');
eq(fmt.formatPercent(35.04), '%35,0', 'TR percent');
eq(fmt.formatPercent(-12.3), '-%12,3', 'TR negative percent');
eq(fmt.formatPrice(52.4), '52,40 €/MWh', 'TR price');
eq(fmt.formatDate('2026-12-15T12:00:00Z').includes('Ara'), true, 'TR month name (Ara)');
eq(fmt.hourLabel(7), 'Saat 07', 'TR hour label');
eq(fmt.gameStatusMeta('in_progress').label, 'Devam Ediyor', 'TR status');
eq(fmt.roleLabel('genco'), 'Üretici', 'TR role');
eq(fmt.genTypeLabel('gas'), 'Doğal Gaz', 'TR gen type');
assert.deepEqual(fmt.registerRoles().map((r) => r.value), ['genco', 'retailer', 'trader', 'observer']);
assert.deepEqual(fmt.joinRoles().map((r) => r.value), ['genco', 'retailer', 'trader', 'tso']);
assert.deepEqual(fmt.sortOptions().map((o) => o.value), ['cash_balance', 'cumulative_profit', 'market_share']);
passed += 3;

// decimal comma and dot are both accepted in both languages; result is a JS number (serialized with ".")
eq(fmt.parseLocaleNumber('45,5'), 45.5, 'TR comma decimal');
eq(fmt.parseLocaleNumber('45.5'), 45.5, 'TR dot decimal');
eq(fmt.parseLocaleNumber(' 120,75 '), 120.75, 'TR padded comma decimal');
eq(fmt.parseLocaleNumber('1.234,5'), null, 'ambiguous mixed separators rejected');
eq(fmt.parseLocaleNumber('abc'), null, 'non-numeric rejected');

// backend `detail` translation (TR)
eq(translateError('Username already exists'), 'Bu kullanıcı adı zaten alınmış.');
eq(translateError('Incorrect username or password'), 'Kullanıcı adı veya şifre hatalı.');
eq(translateError('Game is not in progress'), 'Oyun devam etmiyor.');
eq(translateError('Total bid quantity 310.0 MW exceeds generator capacity 300.0 MW'), 'Toplam teklif miktarı 310.0 MW, santral kapasitesi 300.0 MW sınırını aşıyor.');
eq(translateError('Block 1: Price 600.0 exceeds maximum of €500/MWh'), 'Blok 1: 600.0 fiyatı €500/MWh üst sınırını aşıyor.');
eq(translateError('Generator Rüzgâr Santrali is not online (status: maintenance)'), 'Rüzgâr Santrali santrali çevrimiçi değil (durum: maintenance).');
eq(translateError('Some totally unknown backend message — ğüşıöç'), 'Some totally unknown backend message — ğüşıöç');
eq(translateError(''), '', 'empty detail');
eq(translateError(null), '', 'null detail');

// TES-80 bulk bid endpoint error details + bulk table microcopy (TR)
eq(translateError('Bulk request must include at least one row or cancel hour'), 'Toplu istek en az bir satır ya da iptal saati içermeli.');
eq(translateError('Bulk request exceeds maximum of 24 rows'), 'Toplu istek en fazla 24 satır içerebilir.');
eq(translateError('Duplicate delivery_hour 7 in bulk rows'), 'Toplu satırlarda 7. saat birden fazla kez geçiyor.');
eq(translateError('delivery_hour 5 cannot be both submitted and cancelled'), 'Saat 5 hem kaydedilecek hem iptal edilecek satırlarda olamaz.');
eq(translateError('Delivery hour must be between 1 and 24'), 'Teslim saati 1–24 arasında olmalı.');
eq(localizeMessage({ key: 'v.bulk.needPrice' }), 'Fiyat gerekli');
eq(localizeMessage({ key: 'v.bulk.needQty' }), 'Miktar gerekli');
eq(localizeMessage({ key: 'v.bulk.qtyOverCap', params: { cap: { num: 300, digits: 0 } } }), 'Kapasite: 300 MW');
eq(localizeMessage({ key: 'v.bulk.qtyMax', params: { max: { num: 100000, digits: 0 } } }), 'En fazla 100.000');
eq(localizeMessage({ key: 'v.bulk.overAvail', params: { avail: '225,0' } }), 'Kullanılabilir: 225,0 MW');
eq(t('bulk.save', { count: 24 }), 'Tabloyu Kaydet (24)');
eq(t('bulk.saveCancel', { count: 2 }), 'İptalleri Kaydet (2)');
eq(t('bulk.summaryHours', { filled: 5 }), '5 / 24 saat');
eq(t('bulk.changesRowsOne'), '1 satır kaydedilecek');
eq(t('bulk.changesCancel', { count: 2 }), '2 saat iptal edilecek');
eq(t('toast.bulkSaved', { count: 24 }), '24 saat kaydedildi');
eq(t('toast.bulkSavedOne'), '1 saat kaydedildi');
eq(t('toast.bulkCancelled', { count: 2 }), '2 saat iptal edildi');
eq(t('bulk.hint', { mod: '⌘' }), 'Excel’den kopyalayıp tabloya yapıştırabilirsiniz (⌘+V). Ok tuşlarıyla gezinin; ⌘+D satırı aşağı doldurur.');
eq(t('bulk.stateMulti'), 'Çok bloklu');
eq(t('bulk.stateCancel'), 'İptal');
eq(t('confirm.bulkClearAll.cancelNote', { count: 3 }), 'Kaydettiğinizde mevcut teklifi olan 3 saat iptal edilecek.');
eq(t('confirm.bulkGenSwitch.body'), 'Günlük tabloda kaydedilmemiş değişiklikler var. Santrali değiştirirseniz bu değişiklikler atılır ve yeni santralin teklifleri yüklenir.');
eq(t('confirm.bulkGenEdit.body'), 'Günlük tabloda kaydedilmemiş değişiklikler var. Bu teklifi düzenlemek için santral değiştirilir; değişiklikleriniz atılır ve seçilen teklif tek saatlik forma yüklenir.');
eq(t('confirm.bulkGenEdit.body') !== t('confirm.bulkGenSwitch.body'), true, 'edit-path confirmation uses dedicated body copy');

// review-round coverage: demand service + Pydantic 422 validation details (TR)
eq(translateError('No forecast demand found for game=7, turn=3, hour=14'), 'Oyun 7, tur 3, saat 14 için talep tahmini bulunamadı.');
eq(translateError('password: String should have at most 72 characters'), 'Şifre: en fazla 72 karakter olabilir.');
eq(translateError('company_name: String should have at most 100 characters'), 'Şirket adı: en fazla 100 karakter olabilir.');
eq(translateError('password: String should have at least 1 character'), 'Şifre: en az 1 karakter olmalı.');
eq(translateError('name: Field required'), 'Oyun adı gerekli.');
eq(translateError('name: Value error, Game name must not be empty'), 'Oyun adı gerekli.');
eq(translateError('company_name: Value error, company_name must not be empty'), 'Şirket adı gerekli.');
eq(translateError('max_turns: Input should be a valid integer, unable to parse string as an integer'), 'Tur sayısı bir tam sayı olmalı.');
eq(translateError('max_turns: Value error, max_turns must be an integer'), 'Tur sayısı bir tam sayı olmalı.');
eq(translateError('email: value is not a valid email address: An email address must have an @-sign.'), 'Geçerli bir e-posta adresi girin.');
eq(translateError('email: value is not a valid email address: The part after the @-sign is not valid. It should have a period.'), 'Geçerli bir e-posta adresi girin.');
eq(translateError('unknown_field: String should have at most 5 characters'), 'unknown_field: en fazla 5 karakter olabilir.');
eq(translateError('Not Found'), 'Bulunamadı.');
eq(translateError('Internal server error'), 'Sunucuda beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.');
eq(translateError('Not authenticated'), 'Bu işlem için oturum açmanız gerekiyor.');

// deferred params (number / lowercased label) resolve in the active language at render time
eq(
  localizeMessage({ key: 'v.bid.priceAscending', params: { prev: { num: 45, digits: 2 } } }),
  'Fiyat önceki bloktan yüksek olmalı (önceki: 45,00 €/MWh).'
);
eq(
  localizeMessage({ key: 'v.bid.totalOverCapacity', params: { total: { num: 310.5, digits: 1 }, cap: { num: 300, digits: 0 } } }),
  'Toplam miktar (310,5 MW) santral kapasitesini (300 MW) aşıyor.'
);
eq(
  localizeMessage({ key: 'v.bid.generatorOffline', params: { status: { key: fmt.genStatusKey('offline'), lower: true } } }),
  'Seçilen santral çevrimiçi değil (çevrimdışı); teklif verilemez.'
);
eq(fmt.genStatusKey('in_maintenance'), 'genstatus.maintenance', 'genStatusKey maintenance');
eq(fmt.genStatusKey('online'), 'genstatus.online', 'genStatusKey online');

// backend event description patterns (TR)
eq(translateEventDescription('Demand volatility detected: max ±15.2%', 'demand_volatility'), 'Talep oynaklığı tespit edildi: en yüksek sapma ±%15,2');
eq(translateEventDescription('Generator Gas CCGT (Gas) entering maintenance for 2 turns', 'maintenance'), 'Gas CCGT (Gas) santrali 2 tur boyunca bakıma giriyor');
eq(translateEventDescription('Generator Rüzgâr Santrali (Wind) entering maintenance for 1 turns', 'maintenance'), 'Rüzgâr Santrali (Wind) santrali 1 tur boyunca bakıma giriyor');
eq(translateEventDescription('Turn 3 processed: 24/24 hours cleared, 12345.6 MWh traded', 'turn_completed'), 'Tur 3 işlendi: 24 saatten 24 tanesi takas edildi, 12.345,6 MWh enerji işlem gördü');
eq(translateEventDescription('Custom raw text stays', 'weather'), 'Custom raw text stays');
eq(translateEventDescription('', 'maintenance'), '', 'empty event description');

// deferred, re-translatable messages
eq(localizeMessage({ key: 'v.bid.qtyMin' }), 'Miktar en az 1 MW olmalı.');
eq(localizeMessage({ raw: 'Username already exists' }), 'Bu kullanıcı adı zaten alınmış.');
eq(t('err.register.failed', { error: { raw: 'Username already exists' } }), 'Kayıt tamamlanamadı: Bu kullanıcı adı zaten alınmış.');
eq(t('players.loadWarn', { error: 'Boom raw' }), 'Oyuncu listesi yenilenemedi: Boom raw');
eq(t('no.such.key'), 'no.such.key', 'missing key stays visible');
eq(t('unit.turn', {}), 'Tur {turn}', 'missing param stays visible');

/* ---- English --------------------------------------------------------- */
eq(setLang('en'), true, 'switch returns changed=true');
eq(getLang(), 'en', 'language switched');
eq(fmt.formatMoney(1234567.89), '€1,234,567.89', 'EN currency');
eq(fmt.formatNumber(1234.5, 2), '1,234.50', 'EN number');
eq(fmt.formatPercent(35.04), '35.0%', 'EN percent');
eq(fmt.formatPrice(52.4), '52.40 €/MWh', 'EN price');
eq(fmt.formatDate('2026-12-15T12:00:00Z').includes('Dec'), true, 'EN month name (Dec)');
eq(fmt.hourLabel(7), 'Hour 07', 'EN hour label');
eq(fmt.gameStatusMeta('in_progress').label, 'In Progress', 'EN status');
eq(fmt.roleLabel('genco'), 'Generator', 'EN role');
eq(fmt.genTypeLabel('gas'), 'Natural Gas', 'EN gen type');
eq(fmt.eventTypeLabel('turn_completed'), 'Turn completed', 'EN event type');
eq(fmt.eventTypeLabel('some_unknown'), 'Some unknown', 'EN unknown event type humanized');
eq(fmt.parseLocaleNumber('45,5'), 45.5, 'EN comma decimal');
eq(fmt.parseLocaleNumber('45.5'), 45.5, 'EN dot decimal');
eq(translateError('Username already exists'), 'Username already exists.');
eq(translateError('Game is not in progress'), 'The game is not in progress.');
eq(translateError('Total bid quantity 310.0 MW exceeds generator capacity 300.0 MW'), 'Total bid quantity 310.0 MW exceeds generator capacity 300.0 MW.');
eq(translateError('Totally unknown ğüşıöç'), 'Totally unknown ğüşıöç');
eq(translateError('No forecast demand found for game=7, turn=3, hour=14'), 'No forecast demand found for game 7, turn 3, hour 14.');
// TES-80 bulk bid endpoint error details + bulk table microcopy (EN)
eq(translateError('Bulk request must include at least one row or cancel hour'), 'Bulk request must include at least one row or cancel hour.');
eq(translateError('Bulk request exceeds maximum of 24 rows'), 'Bulk request can contain at most 24 rows.');
eq(translateError('Duplicate delivery_hour 7 in bulk rows'), 'Delivery hour 7 appears more than once in the bulk rows.');
eq(translateError('delivery_hour 5 cannot be both submitted and cancelled'), 'Delivery hour 5 cannot be both submitted and cancelled.');
eq(localizeMessage({ key: 'v.bulk.needPrice' }), 'Price required');
eq(localizeMessage({ key: 'v.bulk.needQty' }), 'Quantity required');
eq(localizeMessage({ key: 'v.bulk.qtyOverCap', params: { cap: { num: 300, digits: 0 } } }), 'Capacity: 300 MW');
eq(localizeMessage({ key: 'v.bulk.qtyMax', params: { max: { num: 100000, digits: 0 } } }), 'Max 100,000');
eq(localizeMessage({ key: 'v.bulk.overAvail', params: { avail: '225.0' } }), 'Available: 225.0 MW');
eq(t('bulk.save', { count: 24 }), 'Save table (24)');
eq(t('bulk.saveCancel', { count: 2 }), 'Save cancellations (2)');
eq(t('bulk.summaryHours', { filled: 5 }), '5 / 24 hours');
eq(t('bulk.changesRowsOne'), '1 row to save');
eq(t('bulk.changesCancel', { count: 2 }), '2 hours to cancel');
eq(t('toast.bulkSaved', { count: 24 }), '24 hours saved');
eq(t('toast.bulkSavedOne'), '1 hour saved');
eq(t('toast.bulkCancelled', { count: 2 }), '2 hours cancelled');
eq(t('bulk.stateMulti'), 'Multi-block');
eq(t('bulk.stateCancel'), 'Cancel');
eq(t('confirm.bulkClearAll.cancelNote', { count: 3 }), 'When you save, 3 hours with existing bids will be cancelled.');
eq(t('confirm.bulkGenSwitch.body'), "The Daily Table has unsaved changes. Switching the power plant discards them and loads the new plant's bids.");
eq(t('confirm.bulkGenEdit.body'), 'The Daily Table has unsaved changes. Editing this bid switches the power plant, discards your changes and loads the selected bid into the single-hour form.');
eq(t('confirm.bulkGenEdit.body') !== t('confirm.bulkGenSwitch.body'), true, 'edit-path confirmation uses dedicated EN body copy');
eq(translateError('password: String should have at most 72 characters'), 'Password: must be at most 72 characters.');
eq(translateError('password: String should have at least 1 character'), 'Password: must be at least 1 character.');
eq(translateError('name: Field required'), 'Game name is required.');
eq(translateError('name: Value error, Game name must not be empty'), 'Game name is required.');
eq(translateError('company_name: Value error, company_name must not be empty'), 'Company name is required.');
eq(translateError('max_turns: Input should be a valid integer, unable to parse string as an integer'), 'Number of turns must be an integer.');
eq(translateError('email: value is not a valid email address: An email address must have an @-sign.'), 'Enter a valid email address.');
eq(translateError('Not Found'), 'Not found.');
eq(translateError('Internal server error'), 'An unexpected server error occurred. Please try again.');
eq(translateError('Not authenticated'), 'You need to be signed in to do that.');
eq(
  localizeMessage({ key: 'v.bid.priceAscending', params: { prev: { num: 45, digits: 2 } } }),
  'Price must be higher than the previous block (previous: 45.00 €/MWh).'
);
eq(
  localizeMessage({ key: 'v.bid.totalOverCapacity', params: { total: { num: 310.5, digits: 1 }, cap: { num: 300, digits: 0 } } }),
  'Total quantity (310.5 MW) exceeds plant capacity (300 MW).'
);
eq(
  localizeMessage({ key: 'v.bid.generatorOffline', params: { status: { key: fmt.genStatusKey('offline'), lower: true } } }),
  "The selected plant is not online (offline); you can't bid."
);
eq(translateEventDescription('Demand volatility detected: max ±15.2%', 'demand_volatility'), 'Demand volatility detected: max ±15.2%');
eq(translateEventDescription('Generator Gas CCGT (Gas) entering maintenance for 2 turns', 'maintenance'), 'Generator Gas CCGT (Gas) entering maintenance for 2 turns');
eq(translateEventDescription('Turn 3 processed: 24/24 hours cleared, 12345.6 MWh traded', 'turn_completed'), 'Turn 3 processed: 24/24 hours cleared, 12,345.6 MWh traded');
eq(localizeMessage({ key: 'v.bid.qtyMin' }), 'Quantity must be at least 1 MW.');
eq(localizeMessage({ raw: 'Username already exists' }), 'Username already exists.');
eq(t('err.register.failed', { error: { raw: 'Username already exists' } }), 'Registration failed: Username already exists.');
eq(t('lobby.listSubActive', { active: 3 }), '3 games in progress right now · newest first');

// switching back re-translates the very same deferred message objects
eq(setLang('tr'), true, 'switch back returns changed=true');
eq(localizeMessage({ raw: 'Username already exists' }), 'Bu kullanıcı adı zaten alınmış.');
eq(t('err.register.failed', { error: { raw: 'Username already exists' } }), 'Kayıt tamamlanamadı: Bu kullanıcı adı zaten alınmış.');
eq(
  localizeMessage({ key: 'v.bid.priceAscending', params: { prev: { num: 45, digits: 2 } } }),
  'Fiyat önceki bloktan yüksek olmalı (önceki: 45,00 €/MWh).'
);
passed += 4;

/* ---- toast dismissal cleans up its deferred message (numeric vs string key) ---- */
class FakeClassList {
  constructor() { this.set = new Set(); }
  add(...names) { names.forEach((n) => this.set.add(n)); }
  remove(...names) { names.forEach((n) => this.set.delete(n)); }
  contains(name) { return this.set.has(name); }
}
class FakeElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.attrs = new Map();
    this.handlers = {};
    this.classList = new FakeClassList();
    this.textContent = '';
    this.innerHTML = '';
  }
  get className() { return Array.from(this.classList.set).join(' '); }
  set className(value) { this.classList.set = new Set(String(value).split(/\s+/).filter(Boolean)); }
  get firstElementChild() { return this.children[0] || null; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  append(...nodes) { nodes.forEach((n) => this.appendChild(n)); }
  remove() {
    if (this.parentNode) {
      const i = this.parentNode.children.indexOf(this);
      if (i >= 0) this.parentNode.children.splice(i, 1);
      this.parentNode = null;
    }
  }
  addEventListener(type, fn) { (this.handlers[type] || (this.handlers[type] = [])).push(fn); }
  click() { for (const fn of this.handlers.click || []) fn({ preventDefault() {}, stopPropagation() {} }); }
  querySelector(selector) {
    const attr = /^\[data-toast-id="([^"]*)"\]$/.exec(selector);
    if (attr) return this.children.find((c) => c.getAttribute('data-toast-id') === attr[1]) || null;
    const cls = /^\.([\w-]+)$/.exec(selector);
    if (cls) {
      for (const c of this.children) {
        if (c.classList.contains(cls[1])) return c;
        const nested = c.querySelector(selector);
        if (nested) return nested;
      }
    }
    return null;
  }
}
const region = new FakeElement('div');
globalThis.window = { matchMedia: () => ({ matches: true }) };
globalThis.document = {
  getElementById: (id) => (id === 'toast-region' ? region : null),
  createElement: (tag) => new FakeElement(tag),
};
const ui = await import(`${staticDir}ui.js`);
const mapOps = [];
const origSet = Map.prototype.set;
const origDelete = Map.prototype.delete;
Map.prototype.set = function (key, value) { mapOps.push(['set', String(key), false]); return origSet.call(this, key, value); };
Map.prototype.delete = function (key) {
  const existed = this.has(key);
  mapOps.push(['delete', String(key), existed]);
  return origDelete.call(this, key);
};
const toastId = ui.toast({ key: 'toast.loggedOut' }, 'success');
eq(region.children.length, 1, 'toast added to region');
eq(region.firstElementChild.querySelector('.toast-message').textContent, 'Çıkış yapıldı. Görüşmek üzere.', 'toast text resolved in TR');
region.firstElementChild.querySelector('.toast-close').click();
await new Promise((resolve) => setTimeout(resolve, 20));
Map.prototype.set = origSet;
Map.prototype.delete = origDelete;
eq(region.children.length, 0, 'dismissed toast node removed');
eq(mapOps.some(([op, key, existed]) => op === 'delete' && key === String(toastId) && existed), true, 'dismiss deletes toastMessages/toastTimers with the string key');

// dictionary shape
assert.equal(Object.keys(DICTS.tr).length, Object.keys(DICTS.en).length);
assert.ok(Object.keys(DICTS.tr).length > 500, 'dictionary covers the whole UI');
console.log(`i18n/format unit checks passed: ${passed} assertions across ${Object.keys(DICTS.tr).length} keys × 2 locales`);
