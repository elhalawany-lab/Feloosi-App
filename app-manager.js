/* فلوسي — مديرك المالي.
   صفحة قراءة بس: بتحسب من حركاته وفواتيره المسجلة، ومش بتضيف ولا بتعدّل أي حاجة.
   كل رقم هنا بيتعرض معاه من فين جاله (المعادلة وسطور الحساب).
   مفيش أرقام من عندنا: لو البيانات مش كفاية، الصفحة تقول كده بدل ما تخمّن. */
'use strict';

const MGR_COMMIT_DAYS = 30;      /* الالتزامات الجاية: قد إيه يوم قدام */
const MGR_BUFFER_DEF = 10;       /* احتياطي الأمان: نسبة من متوسط الدخل */
const MGR_MONTHS_DEF = 3;        /* المتوسط على كام شهر */

function mgrCfg() {
  const c = state.meta.manager || {};
  return {
    bufferPct: (c.bufferPct != null && c.bufferPct >= 0 && c.bufferPct <= 90) ? c.bufferPct : MGR_BUFFER_DEF,
    months: (c.months >= 1 && c.months <= 12) ? Math.round(c.months) : MGR_MONTHS_DEF
  };
}
/* الفواتير اللي لسه ما اتدفعتش واللي جاية في المدة الجاية (وكمان اللي فاتت وما اتدفعتش) */
function mgrCommitments(days) {
  const t = todayStr();
  const yms = [ymNow(), addMonths(ymNow(), 1)];
  const seen = {};
  const list = [];
  state.bills.forEach(function (b) {
    yms.forEach(function (ym) {
      if (!billActiveIn(b, ym)) return;
      if ((b.paid || {})[ym]) return;
      const due = billDueDate(b, ym);
      const d = dayDiff(due, t);
      if (d > days) return;
      const key = (b.name || '') + '|' + due;
      if (seen[key]) return;
      seen[key] = 1;
      list.push({ name: b.name || S.none, amt: b.amt, due: due, days: d });
    });
  });
  list.sort(function (a, b) { return a.due.localeCompare(b.due); });
  let total = 0;
  list.forEach(function (x) { total += x.amt; });
  return { list: list, total: total };
}
/* المتوسطات + المرتب الآمن */
/* دخل متسجل بتاريخ جاي (زي مرتب دورة بيتقبض يوم 15) — مش داخل في المتوسط، بس بنقوله */
function mgrUpcoming() {
  const t = todayStr();
  const lim = addDaysStr(t, 62);
  const rows = state.tx.filter(function (x) { return x.type === 'income' && x.date > t && x.date <= lim; })
    .sort(function (a, b) { return a.date.localeCompare(b.date); });
  let sum = 0;
  rows.forEach(function (x) { sum += x.amt; });
  return { rows: rows, sum: sum };
}
function mgrData() {
  const cfg = mgrCfg();
  const months = [];
  for (let i = 0; i < cfg.months; i++) months.push(addMonths(ymNow(), -i));
  let inc = 0, out = 0, nIn = 0, nOut = 0;
  state.tx.forEach(function (t) {
    if (months.indexOf(t.ym) < 0) return;
    if (t.type === 'income') { inc += t.amt; nIn++; } else { out += t.amt; nOut++; }
  });
  const avgIn = Math.round(inc / cfg.months);
  const avgOut = Math.round(out / cfg.months);
  const buffer = Math.round(avgIn * cfg.bufferPct / 100);
  const commits = mgrCommitments(MGR_COMMIT_DAYS);
  const safe = avgIn - avgOut - commits.total - buffer;
  return {
    cfg: cfg, months: months, avgIn: avgIn, avgOut: avgOut, buffer: buffer,
    commits: commits, safe: safe, nIn: nIn, nOut: nOut,
    hasData: (nIn + nOut) > 0
  };
}
/* توصية الأسبوع: بتتغير مع الأسبوع، وكل واحدة مبنية على رقم من أرقامه */
function mgrWeekNo() {
  return Math.floor(dayDiff(todayStr(), '2026-01-01') / 7);
}
function mgrRec(d) {
  const ym = ymNow();
  const cands = [];
  const bs = billsSummary(ym);
  /* فاتورة متأخرة أهم من أي حاجة تانية — بتظهر على طول، مش في الدور */
  if (bs.overdueN > 0) {
    return T('mgr_rec_overdue', { n: bs.overdueN, v: fmtMoneyCur(bs.overdueSum) });
  }
  const cur = catTotals(ym, 'expense');
  const prev = catTotals(addMonths(ym, -1), 'expense');
  const prevMap = {};
  prev.forEach(function (c) { prevMap[c.cat_id] = c.total; });
  let up = null;
  cur.forEach(function (c) {
    const before = prevMap[c.cat_id] || 0;
    if (before > 0 && c.total > before) {
      const diff = c.total - before;
      if (!up || diff > up.diff) up = { c: c, before: before, diff: diff };
    }
  });
  if (up) {
    cands.push({ t: T('mgr_rec_cat_up', { c: up.c.name, a: fmtMoneyCur(up.c.total), b: fmtMoneyCur(up.before), d: fmtMoneyCur(up.diff) }) });
  }
  const tot = monthTotals(ym);
  if (tot.in > 0) {
    const pct = Math.round((tot.out / tot.in) * 100);
    const left = daysInMonth(ym) - Number(todayStr().slice(8, 10));
    if (left > 0) cands.push({ t: T('mgr_rec_pace', { p: pct, n: left }) });
    const saved = tot.in - tot.out;
    if (saved > 0) cands.push({ t: T('mgr_rec_save', { p: Math.round((saved / tot.in) * 100), v: fmtMoneyCur(saved) }) });
  }
  const btx = biggestTx(ym);
  if (btx) cands.push({ t: T('mgr_rec_big', { c: catName(btx.cat_id), v: fmtMoneyCur(btx.amt), d: dateLabel(btx.date) }) });
  if (!cands.length) return null;
  return cands[mgrWeekNo() % cands.length].t;
}

/* ---------- الشاشة ---------- */
function upcomingCard() {
  const up = mgrUpcoming();
  if (up.sum <= 0) return '';
  return '<div class="card"><h2>' + S.mgr_up_title + '</h2><div class="rows">' +
    up.rows.slice(0, 4).map(function (x) {
      return '<div class="kv"><span class="k">' + esc(dateLabel(x.date)) + '</span><span class="v">' + fmtMoney(x.amt) + '</span></div>';
    }).join('') +
    '</div><div class="note sm" style="margin-top:6px">' + S.mgr_up_note + '</div></div>';
}
function viewManager() {
  const d = mgrData();
  const ym = ymNow();
  let out = '<div class="card"><h2>' + S.mgr_title +
    '<button class="h-act" type="button" data-act="mgr-settings">⚙ ' + S.mgr_set + '</button></h2>' +
    '<div class="note sm">' + S.mgr_sub + '</div></div>';

  if (!d.hasData) {
    out += '<div class="card"><h2>' + S.mgr_safe_title + '</h2>' +
      '<div class="msg">' + S.mgr_no_data + '</div>' +
      '<div class="note sm">' + S.mgr_no_data_hint + '</div></div>';
    out += upcomingCard();
    out += aiCard();
    out += '<div class="card"><div class="note sm">' + S.mgr_note + '</div></div>';
    return out;
  }

  /* المرتب الآمن */
  out += '<div class="card"><h2>' + S.mgr_safe_title + '</h2>' +
    (d.safe > 0
      ? '<div class="msg ok">' + esc(T('mgr_safe_ok', { v: fmtMoneyCur(d.safe) })) + '</div>'
      : '<div class="msg bad">' + esc(T('mgr_safe_neg', { v: fmtMoneyCur(Math.abs(d.safe)) })) + '</div>') +
    '<div class="rows">' +
    '<div class="kv"><span class="k">' + esc(T('mgr_avg_in', { n: d.cfg.months })) + '</span><span class="v">' + fmtMoney(d.avgIn) + '</span></div>' +
    '<div class="kv"><span class="k">' + esc(T('mgr_avg_out', { n: d.cfg.months })) + '</span><span class="v">− ' + fmtMoney(d.avgOut) + '</span></div>' +
    '<div class="kv"><span class="k">' + esc(T('mgr_commit', { n: MGR_COMMIT_DAYS })) + '</span><span class="v">− ' + fmtMoney(d.commits.total) + '</span></div>' +
    '<div class="kv"><span class="k">' + esc(T('mgr_buffer', { p: d.cfg.bufferPct })) + '</span><span class="v">− ' + fmtMoney(d.buffer) + '</span></div>' +
    '</div>' +
    '<div class="note sm" style="margin-top:6px">' + S.mgr_formula_label + ' ' +
      '<bdi dir="ltr">' + esc(T('mgr_formula', { i: fmtMoney(d.avgIn), o: fmtMoney(d.avgOut), c: fmtMoney(d.commits.total), b: fmtMoney(d.buffer), v: fmtMoney(d.safe) })) + '</bdi></div>' +
    '<div class="note sm">' + esc(T('mgr_src', { a: d.nIn, b: d.nOut, n: d.cfg.months })) + '</div>' +
    '</div>';

  /* الالتزامات الجاية */
  out += '<div class="card"><h2>' + S.mgr_commit_title + '</h2>' +
    (d.commits.list.length
      ? '<div class="rows">' + d.commits.list.map(function (c) {
          const when = c.days < 0 ? T('mgr_late', { n: Math.abs(c.days) })
            : c.days === 0 ? S.mgr_today_due : T('mgr_in_days', { n: c.days });
          return '<div class="kv"><span class="k">' + esc(c.name) + '<span class="note sm"> · ' + esc(dateLabel(c.due)) + ' · ' + esc(when) + '</span></span>' +
            '<span class="v">' + fmtMoney(c.amt) + '</span></div>';
        }).join('') +
        '<div class="kv"><span class="k"><b>' + S.mgr_commit_total + '</b></span><span class="v"><b>' + fmtMoney(d.commits.total) + '</b></span></div></div>'
      : '<div class="note">' + S.mgr_commit_none + '</div>') +
    '</div>';

  /* توصية الأسبوع */
  out += upcomingCard();

  const rec = mgrRec(d);
  out += '<div class="card"><h2>' + S.mgr_week_title + '</h2>' +
    '<div class="note">' + esc(rec || S.mgr_week_none) + '</div></div>';

  out += aiCard();

  out += '<div class="card"><div class="note sm">' + S.mgr_note + '</div>' +
    '<div class="note sm" style="margin-top:6px">' + S.mgr_readonly + '</div></div>';
  return out;
}

function mgrForm() {
  const cfg = mgrCfg();
  const box = openModal(
    '<h3>' + S.mgr_set + '</h3>' +
    '<label for="mgrBuf">' + S.mgr_buffer_pct + '</label>' +
    '<input id="mgrBuf" inputmode="numeric" dir="ltr" value="' + cfg.bufferPct + '">' +
    '<label for="mgrMonths">' + S.mgr_months + '</label>' +
    '<input id="mgrMonths" inputmode="numeric" dir="ltr" value="' + cfg.months + '">' +
    '<div class="note sm">' + S.mgr_settings_hint + '</div>' +
    '<div class="row-actions">' +
    '<button class="btn" id="mgrSave">' + S.save + '</button>' +
    '<button class="btn sec" id="mgrCancel">' + S.cancel + '</button></div>'
  );
  $('#mgrCancel', box).onclick = closeModal;
  $('#mgrSave', box).onclick = async function () {
    const pct = Number(normDigits($('#mgrBuf', box).value));
    const mo = Number(normDigits($('#mgrMonths', box).value));
    const errs = [];
    if (!(pct >= 0 && pct <= 90)) errs.push(S.v_mgr_buffer);
    if (!(mo >= 1 && mo <= 12)) errs.push(S.v_mgr_months);
    if (errs.length) { showErrors(box, errs); return; }
    await setMeta('manager', { bufferPct: pct, months: Math.round(mo) });
    closeModal(); toast(S.saved); render();
  };
}
