/* فلوسي — الأساس: التخزين على الجهاز، الأرقام، التواريخ، التحقق، ومساعدات الواجهة */
'use strict';

const APP_VERSION = '0.3.2';
const DB_NAME = 'feloosi', DB_VER = 1, SCHEMA = 1;
let DB = null;

function idbReq(req) {
  return new Promise(function (res, rej) {
    req.onsuccess = function () { res(req.result); };
    req.onerror = function () { rej(req.error); };
  });
}
function openDB() {
  return new Promise(function (res, rej) {
    if (DB) return res(DB);
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = function (e) {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('tx')) {
        const s = db.createObjectStore('tx', { keyPath: 'id' });
        s.createIndex('ym', 'ym', { unique: false });
        s.createIndex('date', 'date', { unique: false });
      }
      ['cats', 'bills', 'jam', 'sol', 'meta'].forEach(function (n) {
        if (!db.objectStoreNames.contains(n)) {
          db.createObjectStore(n, { keyPath: n === 'meta' ? 'k' : 'id' });
        }
      });
    };
    r.onsuccess = function () { DB = r.result; res(DB); };
    r.onerror = function () { rej(r.error || new Error('db')); };
    r.onblocked = function () { rej(new Error('blocked')); };
  });
}
async function dbAll(store) {
  const db = await openDB();
  return idbReq(db.transaction(store, 'readonly').objectStore(store).getAll());
}
async function dbGet(store, key) {
  const db = await openDB();
  return idbReq(db.transaction(store, 'readonly').objectStore(store).get(key));
}
async function dbPut(store, rec) {
  const db = await openDB();
  const t = db.transaction(store, 'readwrite');
  t.objectStore(store).put(rec);
  return new Promise(function (res, rej) {
    t.oncomplete = function () { res(rec); };
    t.onerror = function () { rej(t.error); };
    t.onabort = function () { rej(t.error || new Error('abort')); };
  });
}
async function dbDel(store, key) {
  const db = await openDB();
  const t = db.transaction(store, 'readwrite');
  t.objectStore(store).delete(key);
  return new Promise(function (res, rej) {
    t.oncomplete = res; t.onerror = function () { rej(t.error); };
  });
}
/* كتابة كل الحاجات في معاملة واحدة: يا كله يا مفيش حاجة */
async function dbReplaceAll(payload) {
  const db = await openDB();
  const names = ['tx', 'cats', 'bills', 'jam', 'sol'];
  const t = db.transaction(names, 'readwrite');
  names.forEach(function (n) {
    const os = t.objectStore(n);
    os.clear();
    (payload[n] || []).forEach(function (rec) { os.put(rec); });
  });
  return new Promise(function (res, rej) {
    t.oncomplete = res;
    t.onerror = function () { rej(t.error); };
    t.onabort = function () { rej(t.error || new Error('abort')); };
  });
}
async function dbMergeAll(payload) {
  const db = await openDB();
  const names = ['tx', 'cats', 'bills', 'jam', 'sol'];
  const t = db.transaction(names, 'readwrite');
  names.forEach(function (n) {
    const os = t.objectStore(n);
    (payload[n] || []).forEach(function (rec) { os.put(rec); });
  });
  return new Promise(function (res, rej) {
    t.oncomplete = res;
    t.onerror = function () { rej(t.error); };
    t.onabort = function () { rej(t.error || new Error('abort')); };
  });
}

/* ---------- أدوات ---------- */
function uid() {
  return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function nowIso() { return new Date().toISOString(); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function bdi(x) { return '<bdi dir="ltr">' + esc(x) + '</bdi>'; }
function $(sel, root) { return (root || document).querySelector(sel); }
function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

/* ---------- الأرقام ---------- */
function normDigits(s) {
  return String(s == null ? '' : s)
    .replace(/[\u0660-\u0669]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
    .replace(/[\u06F0-\u06F9]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); })
    .replace(/\u066B/g, '.')
    .replace(/[\u066C\u060C,\u00A0\u202F\s_'\u2019\u02BC]/g, '');
}
/* يقبل ١٢٥٠ / 1,250 / 1250.50 / 1250٫5 — ومش بيقرّب من غير ما يقول */
function parseMoney(raw) {
  const s = normDigits(raw);
  if (s === '') return { ok: false, empty: true, bad: false, value: null, cents: null };
  if (!/^-?\d+(\.\d+)?$/.test(s) && !/^-?\.\d+$/.test(s)) {
    return { ok: false, empty: false, bad: true, value: null, cents: null };
  }
  const v = parseFloat(s);
  if (!isFinite(v)) return { ok: false, empty: false, bad: true, value: null, cents: null };
  const cents = Math.round(v * 100);
  const dec = (s.split('.')[1] || '').length;
  return {
    ok: true, empty: false, bad: false, value: v, cents: cents,
    extraDecimals: dec > 2, raw: String(raw).trim()
  };
}
function fmtMoney(cents) {
  const v = (Number(cents) || 0) / 100;
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (v < 0 ? '-' : '') + s;
}
function fmtMoneyCur(cents) { return fmtMoney(cents) + ' ' + S.currency; }
function fmtPct(p) { return (Math.round(p * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 }) + '%'; }

/* ---------- التواريخ ---------- */
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const DAYS_AR = ['الأحد', 'الاتنين', 'التلاتا', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function ymNow() { return todayStr().slice(0, 7); }
function ymOf(dateStr) { return String(dateStr || '').slice(0, 7); }
function isDateStr(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00').getTime()); }
function addMonths(ym, n) {
  const p = ym.split('-');
  const d = new Date(Number(p[0]), Number(p[1]) - 1 + n, 1);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
}
function daysInMonth(ym) {
  const p = ym.split('-');
  return new Date(Number(p[0]), Number(p[1]), 0).getDate();
}
function monthName(ym) {
  const p = String(ym || '').split('-');
  if (p.length < 2) return String(ym || '');
  return MONTHS_AR[Number(p[1]) - 1] + ' ' + p[0];
}
function dateLabel(ds) {
  const t = todayStr();
  if (ds === t) return S.today;
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (ds === y.getFullYear() + '-' + pad2(y.getMonth() + 1) + '-' + pad2(y.getDate())) return S.yesterday;
  const p = String(ds).split('-');
  if (p.length < 3) return String(ds);
  return Number(p[2]) + ' ' + MONTHS_AR[Number(p[1]) - 1];
}
function dayDiff(a, b) {
  const A = new Date(a + 'T00:00:00').getTime(), B = new Date(b + 'T00:00:00').getTime();
  return Math.round((A - B) / 86400000);
}
function clampDay(ym, day) { return Math.min(Math.max(1, Number(day) || 1), daysInMonth(ym)); }

/* ---------- التحقق ---------- */
/* يرجّع {block:[], warn:[]} — block للمستحيل، warn للمشكوك فيه */
function validateTx(draft, stats) {
  const block = [], warn = [];
  const p = parseMoney(draft.amountRaw);
  if (p.empty) block.push(T('v_amount_empty'));
  else if (!p.ok) block.push(T('bad_number'));
  else if (p.value <= 0) block.push(T('v_amount_zero'));
  else if (p.value > 1e9) block.push(T('v_amount_big', { v: fmtMoney(p.cents) }));

  if (!draft.cat_id) block.push(T('v_cat_empty'));
  if (!draft.date) block.push(T('v_date_empty'));
  else if (!isDateStr(draft.date)) block.push(T('v_date_bad'));
  if (draft.type !== 'expense' && draft.type !== 'income') block.push(T('err_title'));

  if (p.ok && p.value > 0 && isDateStr(draft.date)) {
    const dd = dayDiff(draft.date, todayStr());
    if (dd > 7) warn.push(T('w_future', { d: dateLabel(draft.date), n: dd }));
    if (dd < -730) warn.push(T('w_past', { d: dateLabel(draft.date), n: Math.abs(dd) }));
    if (p.extraDecimals) warn.push(T('w_decimals', { raw: p.raw, v: fmtMoney(p.cents) }));
    if (stats && stats.n >= 3 && stats.avg > 0) {
      const cap = Math.max(stats.avg * 4, stats.avg + 300000);
      if (p.cents > cap && p.cents >= 100000) {
        warn.push(T('w_high', { v: fmtMoney(p.cents), c: stats.catName, avg: fmtMoney(stats.avg), n: stats.n }));
      }
    }
  }
  return { block: block, warn: warn, cents: p.ok ? p.cents : null, value: p.ok ? p.value : null };
}
function validateBillDraft(d) {
  const block = [], warn = [];
  if (!String(d.name || '').trim()) block.push(T('v_name_empty'));
  const p = parseMoney(d.amountRaw);
  if (p.empty) block.push(T('v_amount_empty'));
  else if (!p.ok) block.push(T('bad_number'));
  else if (p.value <= 0) block.push(T('v_amount_zero'));
  if (p.ok && p.extraDecimals) warn.push(T('w_decimals', { raw: p.raw, v: fmtMoney(p.cents) }));
  const day = Number(normDigits(d.due_day));
  if (!day || day < 1 || day > 31) block.push(T('v_day_bad'));
  return { block: block, warn: warn, cents: p.ok ? p.cents : null };
}
function validateJamDraft(d) {
  const block = [], warn = [];
  if (!String(d.name || '').trim()) block.push(T('v_name_empty'));
  const p = parseMoney(d.amountRaw);
  if (p.empty) block.push(T('v_amount_empty'));
  else if (!p.ok) block.push(T('bad_number'));
  else if (p.value <= 0) block.push(T('v_amount_zero'));
  if (p.ok && p.extraDecimals) warn.push(T('w_decimals', { raw: p.raw, v: fmtMoney(p.cents) }));
  const members = Number(normDigits(d.members));
  const turn = Number(normDigits(d.my_turn));
  if (!members || members < 2) block.push(T('v_members_bad'));
  if (!turn || turn < 1 || (members && turn > members)) block.push(T('v_turn_bad'));
  if (!d.start_month || !/^\d{4}-\d{2}$/.test(d.start_month)) block.push(T('v_month_bad'));
  return { block: block, warn: warn, cents: p.ok ? p.cents : null, members: members, turn: turn };
}
function validateSolDraft(d) {
  const block = [], warn = [];
  if (!String(d.title || '').trim()) block.push(T('v_name_empty'));
  let cents = null;
  if (String(d.amountRaw || '').trim() !== '') {
    const p = parseMoney(d.amountRaw);
    if (!p.ok) block.push(T('bad_number'));
    else if (p.value < 0) block.push(T('v_amount_zero'));
    else { cents = p.cents; if (p.extraDecimals) warn.push(T('w_decimals', { raw: p.raw, v: fmtMoney(p.cents) })); }
  }
  return { block: block, warn: warn, cents: cents };
}

/* ---------- واجهة ---------- */
function toast(msg) {
  const root = document.getElementById('toastRoot');
  if (!root) return;
  root.innerHTML = '<div class="toast">' + esc(msg) + '</div>';
  clearTimeout(toast._t);
  toast._t = setTimeout(function () { root.innerHTML = ''; }, 2600);
}
function openModal(html) {
  const root = document.getElementById('modalRoot');
  root.innerHTML = '<div class="modal-ov"><div class="modal-box">' + html + '</div></div>';
  const ov = root.firstElementChild;
  ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
  return $('.modal-box', root);
}
function closeModal() {
  const root = document.getElementById('modalRoot');
  if (root) root.innerHTML = '';
}
function confirmDialog(opts) {
  return new Promise(function (res) {
    const box = openModal(
      '<h3>' + esc(opts.title || S.confirm) + '</h3>' +
      (opts.body ? '<div class="note">' + opts.body + '</div>' : '') +
      '<div class="row-actions">' +
      '<button class="btn ' + (opts.danger ? 'danger' : '') + '" id="cdOk">' + esc(opts.okText || S.yes) + '</button>' +
      '<button class="btn sec" id="cdNo">' + esc(opts.cancelText || S.no) + '</button></div>'
    );
    $('#cdOk', box).onclick = function () { closeModal(); res(true); };
    $('#cdNo', box).onclick = function () { closeModal(); res(false); };
  });
}
/* رسالة التحذير: المشكوك فيه بس، مع سبب واضح */
function warnDialog(list, onGo) {
  const box = openModal(
    '<h3>' + esc(S.warn_title) + '</h3>' +
    '<div class="msg warn">' + list.map(function (w) { return '• ' + esc(w); }).join('<br>') + '</div>' +
    '<div class="row-actions"><button class="btn" id="wGo">' + esc(S.warn_go) + '</button>' +
    '<button class="btn sec" id="wBack">' + esc(S.warn_back) + '</button></div>'
  );
  $('#wGo', box).onclick = function () { closeModal(); onGo(); };
  $('#wBack', box).onclick = function () { closeModal(); };
}
function showErrors(box, list) {
  $$('.err-inline', box).forEach(function (n) { n.remove(); });
  $$('.field-err', box).forEach(function (n) { n.classList.remove('field-err'); });
  if (!list.length) return;
  const d = document.createElement('div');
  d.className = 'msg bad';
  d.innerHTML = list.map(function (x) { return '• ' + esc(x); }).join('<br>');
  const actions = $('.row-actions', box);
  if (actions) box.insertBefore(d, actions); else box.appendChild(d);
}
function download(filename, text, mime) {
  const blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1200);
}
function stamp() {
  const d = new Date();
  return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes());
}
