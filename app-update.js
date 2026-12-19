/* فلوسي — زر التحديث: بيجيب رقم النسخة من السيرفر نفسه (من غير كاش) ويقارنه بالنسخة الشغالة.
   مفيش أي مسح بيانات هنا: بيانات المستخدم في IndexedDB ومش بتتلمس في أي مسار. */
'use strict';

const VERSION_URL = 'version.json';

function parseVer(v) {
  return String(v || '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
}
/* يرجّع > 0 لو a أحدث من b */
function verCmp(a, b) {
  const A = parseVer(a), B = parseVer(b);
  for (let i = 0; i < 3; i++) {
    const d = (A[i] || 0) - (B[i] || 0);
    if (d) return d;
  }
  return 0;
}
function updBusy(on) {
  const b = document.getElementById('updBtn');
  if (!b) return;
  b.classList.toggle('busy', !!on);
  b.disabled = !!on;
  b.setAttribute('aria-busy', on ? 'true' : 'false');
}
function updModal(title, bodyHtml, primary) {
  const box = openModal(
    '<h3>' + esc(title) + '</h3>' + bodyHtml +
    '<div class="row-actions">' +
    (primary
      ? '<button class="btn" id="upGo">' + esc(primary.label) + '</button>' +
        '<button class="btn sec" id="upLater">' + esc(primary.secondary) + '</button>'
      : '<button class="btn" id="upOk">' + S.ok + '</button>') +
    '</div>'
  );
  if (primary) {
    $('#upGo', box).onclick = function () { closeModal(); primary.fn(); };
    $('#upLater', box).onclick = closeModal;
  } else {
    $('#upOk', box).onclick = closeModal;
  }
}

async function checkForUpdate() {
  updBusy(true);
  let remote = null;
  try {
    /* ?nocache= عشان الطلب يروح للسيرفر نفسه، والـservice worker سايبه يعدي */
    const res = await fetch(VERSION_URL + '?nocache=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('http ' + res.status);
    const data = await res.json();
    remote = String((data && data.version) || '').trim();
    if (!/^\d+(\.\d+){0,2}$/.test(remote)) throw new Error('bad version');
  } catch (e) {
    updBusy(false);
    updModal(S.upd_title, '<div class="msg bad">' + esc(S.upd_err) + '</div>', null);
    return;
  }
  updBusy(false);
  if (verCmp(remote, APP_VERSION) > 0) {
    updModal(S.upd_new_title,
      '<div class="msg info">' + esc(T('upd_new_body', { n: remote, c: APP_VERSION })) + '</div>' +
      '<div class="note sm">' + esc(S.upd_safe) + '</div>',
      { label: S.upd_go, secondary: S.upd_later, fn: applyUpdate });
  } else {
    updModal(S.upd_title, '<div class="msg ok">' + esc(T('upd_latest', { v: APP_VERSION })) + '</div>', null);
  }
}

async function applyUpdate() {
  toast(S.upd_updating);
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(function (r) { return r.update().catch(function () {}); }));
      const reg = regs[0];
      if (reg && reg.waiting) {
        try { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {}
      }
      await new Promise(function (res) { setTimeout(res, 900); });
    }
  } catch (e) {}
  location.reload();
}

/* فحص هادي عند الفتح: لو فيه نسخة أحدث، شريط صغير فوق المحتوى — من غير أي reload تلقائي */
async function silentVersionCheck() {
  const bar = document.getElementById('updBanner');
  if (!bar) return;
  try {
    const res = await fetch(VERSION_URL + '?nocache=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const remote = String((data && data.version) || '').trim();
    if (!/^\d+(\.\d+){0,2}$/.test(remote)) return;
    if (verCmp(remote, APP_VERSION) <= 0) return;
    bar.innerHTML = '<span>' + esc(T('upd_banner', { v: remote, c: APP_VERSION })) + '</span>' +
      '<button type="button" id="updBannerGo">' + esc(S.upd_banner_btn) + '</button>';
    bar.hidden = false;
    const go = document.getElementById('updBannerGo');
    if (go) go.onclick = applyUpdate;
  } catch (e) { /* مفيش نت؟ مفيش شريط ومفيش إزعاج */ }
}
