/* فلوسي — تحليل بالـAI على أرقام التطبيق.
   المفتاح بيتحفظ على جهاز محمود بس (localStorage)، والصفحة بتنادي مزود الخدمة مباشرة.
   المفتاح مش بيتطبع ولا بيظهر في الواجهة ولا بيتبعت لأي حد غير المزود نفسه.
   اللي بيتبعت للتحليل هو أرقام محسوبة جوه التطبيق — مفيش تخمين ولا أرقام من بره. */
'use strict';

const AI_STORE = 'feloosi.ai';
const AI_PROVIDER = {
  id: 'groq',
  name: 'Groq',
  url: 'https://api.groq.com/openai/v1/chat/completions',
  model: 'openai/gpt-oss-120b',
  keysUrl: 'https://console.groq.com/keys'
};

function aiCfg() {
  try {
    const raw = localStorage.getItem(AI_STORE);
    const o = raw ? JSON.parse(raw) : null;
    return {
      key: (o && typeof o.key === 'string') ? o.key : '',
      model: (o && typeof o.model === 'string' && o.model) ? o.model : AI_PROVIDER.model
    };
  } catch (e) {
    return { key: '', model: AI_PROVIDER.model };
  }
}
function aiSave(key, model) {
  try {
    localStorage.setItem(AI_STORE, JSON.stringify({ key: key, model: model || AI_PROVIDER.model, saved_at: nowIso() }));
    return true;
  } catch (e) { return false; }
}
function aiClear() { try { localStorage.removeItem(AI_STORE); } catch (e) {} }
function aiMask(k) { return k ? '••••' + k.slice(-4) : ''; }

/* الأرقام اللي بتتبعت — كلها من دوال التطبيق، مفيش رقم مكتوب بإيد */
function aiPayload() {
  const d = mgrData();
  const ym = ymNow();
  const tot = monthTotals(ym);
  const cats = catTotals(ym, 'expense').slice(0, 5);
  const prevCats = catTotals(addMonths(ym, -1), 'expense').slice(0, 5);
  const cyc = cycleForDate(todayStr());
  const sal = cycleStats(cyc);
  const egp = function (c) { return Math.round(c) / 100; };
  return {
    الشهر: monthName(ym),
    شهور_المتوسط: d.cfg.months,
    متوسط_الدخل: egp(d.avgIn),
    متوسط_المصاريف: egp(d.avgOut),
    التزامات_جاية: egp(d.commits.total),
    عدد_الالتزامات: d.commits.list.length,
    احتياطي_الأمان: egp(d.buffer),
    نسبة_الاحتياطي: d.cfg.pct,
    المرتب_الآمن: egp(d.safe),
    دخل_الشهر: egp(tot.in),
    مصاريف_الشهر: egp(tot.out),
    أكبر_فئات_المصروف: cats.map(function (c) { return { الفئة: c.name, المبلغ: egp(c.total) }; }),
    فئات_الشهر_اللي_فات: prevCats.map(function (c) { return { الفئة: c.name, المبلغ: egp(c.total) }; }),
    دورة_المرتب: { من: cyc.start, إلى: cyc.end, يوم_الصرف: cyc.payday, أيام_الحضور: sal.present, ساعات_إضافي: sal.otHours, مستحق_الدورة: egp(sal.total) }
  };
}
function aiUsedLine(p) {
  return T('ai_used', {
    d: T('ai_used_items', {
      i: fmtMoney(p['متوسط_الدخل'] * 100), o: fmtMoney(p['متوسط_المصاريف'] * 100),
      c: fmtMoney(p['التزامات_جاية'] * 100), s: fmtMoney(p['المرتب_الآمن'] * 100), n: p['شهور_المتوسط']
    })
  });
}

function aiFmt(text) {
  const inline = function (s) { return esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>'); };
  const lines = String(text || '').split(/\r?\n/);
  let out = '', inList = false;
  lines.forEach(function (raw) {
    const line = raw.trim();
    if (!line) { if (inList) { out += '</ul>'; inList = false; } return; }
    const h = line.match(/^#{1,6}\s*(.+)$/);
    if (h) { if (inList) { out += '</ul>'; inList = false; } out += '<h4>' + inline(h[1]) + '</h4>'; return; }
    const b = line.match(/^[-•*]\s+(.+)$/);
    if (b) { if (!inList) { out += '<ul>'; inList = true; } out += '<li>' + inline(b[1]) + '</li>'; return; }
    if (inList) { out += '</ul>'; inList = false; }
    out += '<p>' + inline(line) + '</p>';
  });
  if (inList) out += '</ul>';
  return out;
}

/* ---------- الشاشة ---------- */
function aiCard() {
  const cfg = aiCfg();
  const hasData = mgrData().hasData;
  let out = '<div class="card"><h2>' + S.ai_title +
    '<button class="h-act" type="button" data-act="ai-settings">⚙ ' + S.ai_settings + '</button></h2>' +
    '<div class="note sm">' + S.ai_sub + '</div>';
  /* الزرار بيظهر دايمًا: التحليل جزء من الصفحة، مش مخبّي ورا وجود بيانات أو مفتاح */
  if (!hasData) out += '<div class="note">' + S.ai_need_data + '</div>';
  if (cfg.key) out += '<div class="note sm">' + esc(T('ai_saved_key', { m: aiMask(cfg.key) })) + '</div>';
  else out += '<div class="note">' + S.ai_no_key + '</div>';
  out += '<div class="row-actions">' +
    '<button class="btn" type="button" data-act="ai-run"' + (ui.aiLoading ? ' disabled' : '') + '>' +
    (ui.aiLoading ? S.ai_loading : S.ai_run) + '</button>' +
    (cfg.key ? '' : '<button class="btn sec" type="button" data-act="ai-settings">' + S.ai_connect + '</button>') +
    '</div>';
  if (ui.aiError) out += '<div class="msg bad" style="margin-top:8px">' + esc(ui.aiError) + '</div>';
  if (ui.aiResult) {
    out += '<div class="ai-out" style="margin-top:10px">' + aiFmt(ui.aiResult) + '</div>' +
      (ui.aiUsed ? '<div class="note sm" style="margin-top:8px">' + esc(ui.aiUsed) + '</div>' : '') +
      (ui.aiAt ? '<div class="note sm">' + esc(T('ai_at', { d: ui.aiAt })) + '</div>' : '');
  }
  out += '<div class="note sm" style="margin-top:8px">' + S.ai_disclaimer + '</div></div>';
  return out;
}

function aiForm() {
  const cfg = aiCfg();
  const box = openModal(
    '<h3>' + S.ai_form_title + '</h3>' +
    '<label for="aiKey">' + S.ai_form_key + ' <span class="req">*</span></label>' +
    '<input id="aiKey" type="password" autocomplete="off" dir="ltr" value="' + esc(cfg.key) + '" placeholder="gsk_...">' +
    '<div class="hint">' + S.ai_form_hint + '</div>' +
    '<label for="aiModel">' + S.ai_form_model + '</label>' +
    '<input id="aiModel" dir="ltr" value="' + esc(cfg.model) + '">' +
    '<div class="note sm"><a href="' + AI_PROVIDER.keysUrl + '" target="_blank" rel="noopener">' + S.ai_form_get + '</a></div>' +
    '<div class="row-actions">' +
    '<button class="btn" id="aiSave">' + S.save + '</button>' +
    (cfg.key ? '<button class="btn sec" id="aiClear">' + S.ai_clear + '</button>' : '') +
    '<button class="btn sec" id="aiCancel">' + S.cancel + '</button></div>'
  );
  $('#aiCancel', box).onclick = closeModal;
  const clr = $('#aiClear', box);
  if (clr) clr.onclick = function () { aiClear(); closeModal(); toast(S.ai_cleared); render(); };
  $('#aiSave', box).onclick = function () {
    const k = $('#aiKey', box).value.trim();
    const m = $('#aiModel', box).value.trim() || AI_PROVIDER.model;
    if (!k) { showErrors(box, [S.ai_need_key]); return; }
    if (!aiSave(k, m)) { showErrors(box, [S.ai_err_generic]); return; }
    closeModal(); toast(S.saved); render();
  };
}

async function aiRun() {
  const cfg = aiCfg();
  if (!mgrData().hasData) { ui.aiError = S.ai_need_data; ui.aiResult = ''; render(); return; }
  if (!cfg.key) { aiForm(); return; }
  if (ui.aiLoading) return;
  ui.aiLoading = true; ui.aiError = ''; render();
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline');
    const p = aiPayload();
    const body = {
      model: cfg.model,
      temperature: 0.2,
      max_tokens: 900,
      messages: [
        { role: 'system', content: S.ai_system },
        { role: 'user', content: S.ai_user_intro + '\n' + JSON.stringify(p, null, 1) }
      ]
    };
    const res = await fetch(AI_PROVIDER.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.key },
      body: JSON.stringify(body)
    });
    if (res.status === 401 || res.status === 403) { ui.aiError = S.ai_err_key; }
    else if (res.status === 404) { ui.aiError = T('ai_err_model', { m: cfg.model }); }
    else if (res.status === 429) { ui.aiError = S.ai_err_busy; }
    else if (!res.ok) { ui.aiError = T('ai_err_generic', { m: res.status }); }
    else {
      const j = await res.json();
      const txt = j && j.choices && j.choices[0] && j.choices[0].message ? j.choices[0].message.content : '';
      if (!txt) ui.aiError = S.ai_err_generic.replace('{m}', 'empty');
      else { ui.aiResult = txt; ui.aiUsed = aiUsedLine(p); ui.aiAt = nowLabel(); }
    }
  } catch (e) {
    ui.aiError = (e && e.message === 'offline') ? S.ai_offline : S.ai_err_net;
  }
  ui.aiLoading = false; render();
}
function nowLabel() {
  const d = new Date();
  return dateLabel(todayStr()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
