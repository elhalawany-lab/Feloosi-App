/* فلوسي — صفحة المرتب.
   دورتين كل شهر: ٥ → ٢٠ (تتصرف ٣٠)، و٢١ → ٤ من الشهر اللي بعده (تتصرف ١٥) — وافتراضي إن يوم ٥ تابع للدورة اللي بتبدأ فيه.
   الأساس الشهري مصدره واحد واضح: حركة دخل متوسمة «مرتب» (مش دفعة دورة)، أو رقم ثابت المستخدم حفظه. */
'use strict';

/* ---------- حدود الدورة ---------- */
function salBoundary() {
  return (state.meta.salary || {}).boundary === 'inclusive' ? 'inclusive' : 'exclusive';
}
function cycleForDate(ds) {
  const d = isDateStr(ds) ? ds : todayStr();
  const ym = d.slice(0, 7), day = Number(d.slice(8, 10));
  const b = salBoundary();
  let kind, startYm;
  if (day >= 5 && day <= 20 && !(b === 'inclusive' && day === 5)) { kind = 'A'; startYm = ym; }
  else if (day >= 21) { kind = 'B'; startYm = ym; }
  else { kind = 'B'; startYm = addMonths(ym, -1); }
  let cyc;
  if (kind === 'A') {
    cyc = {
      kind: 'A', startYm: startYm, key: startYm + '-A',
      start: startYm + '-05', end: startYm + '-20',
      payday: startYm + '-' + pad2(Math.min(30, daysInMonth(startYm)))
    };
  } else {
    const nextYm = addMonths(startYm, 1);
    const endDay = b === 'inclusive' ? 5 : 4;
    cyc = {
      kind: 'B', startYm: startYm, key: startYm + '-B',
      start: startYm + '-21', end: nextYm + '-' + pad2(endDay),
      payday: nextYm + '-15'
    };
  }
  cyc.days = dayDiff(cyc.end, cyc.start) + 1;
  const t = todayStr();
  cyc.dayIndex = Math.min(cyc.days, Math.max(1, dayDiff(t, cyc.start) + 1));
  cyc.remainingDays = Math.max(0, cyc.days - cyc.dayIndex);
  cyc.daysToPay = dayDiff(cyc.payday, t);
  cyc.label = cyc.kind === 'A' ? S.sal_cycle_a : S.sal_cycle_b;
  return cyc;
}

/* ---------- الأساس الشهري: مصدر واحد ---------- */
function isSalaryCat(tx) {
  const c = catById(tx.cat_id);
  return !!c && c.name === S.sal_cat;
}
function isCyclePayment(tx) {
  return tx && (tx.kind === 'salary_cycle' || /^دورة\s/.test(String(tx.note || '')));
}
/* آخر حركة دخل متوسمة «مرتب» ومش دفعة دورة */
function salaryIncomeTx() {
  const tagged = state.tx.filter(function (t) {
    return t.type === 'income' && isSalaryCat(t) && !isCyclePayment(t);
  });
  if (!tagged.length) return null;
  return tagged.slice().sort(function (a, b) {
    return (b.date + (b.created_at || '')).localeCompare(a.date + (a.created_at || ''));
  })[0];
}
function salarySettings() {
  const s = state.meta.salary || {};
  return {
    mode: s.mode || 'div30',
    customDaily: s.customDaily || null,
    manual: s.manual || null,
    boundary: s.boundary === 'inclusive' ? 'inclusive' : 'exclusive'
  };
}
function salaryAmount() {
  const tx = salaryIncomeTx();
  if (tx) return { amt: tx.amt, from: 'record', tx: tx };
  const st = salarySettings();
  if (st.manual) return { amt: st.manual, from: 'manual', tx: null };
  return { amt: null, from: null, tx: null };
}
function wageOf(cyc, amount) {
  const st = salarySettings();
  if (st.mode === 'custom' && st.customDaily) {
    return { daily: st.customDaily, base: st.customDaily, div: null, label: S.sal_mode_custom };
  }
  if (st.mode === 'cycle') {
    return { daily: Math.round(amount / cyc.days), base: amount, div: cyc.days, label: T('sal_mode_cycle', { d: cyc.days }) };
  }
  return { daily: Math.round(amount / 30), base: amount, div: 30, label: S.sal_mode_div30 };
}
function salAdj(key) {
  const all = state.meta.salaryAdj || {};
  const a = all[key] || {};
  return { abs: Number(a.abs) || 0, worked: (a.worked == null ? null : Number(a.worked)) };
}
async function setSalAdj(key, patch) {
  const all = Object.assign({}, state.meta.salaryAdj || {});
  all[key] = Object.assign(salAdj(key), patch);
  await setMeta('salaryAdj', all);
}
function cycleMoney(cyc) {
  const sal = salaryAmount();
  if (!sal.amt) return null;
  const wage = wageOf(cyc, sal.amt);
  const adj = salAdj(cyc.key);
  let workedDays = (adj.worked == null ? cyc.dayIndex - adj.abs : adj.worked);
  workedDays = Math.max(0, Math.min(cyc.days, workedDays));
  return {
    sal: sal, wage: wage, adj: adj, workedDays: workedDays,
    accrued: wage.daily * workedDays,
    cycleTotal: wage.daily * cyc.days,
    remaining: Math.max(0, wage.daily * cyc.days - wage.daily * workedDays)
  };
}
/* هل اتصرف فعلاً؟ لازم مطابقة حقيقية: دخل + فئة المرتب + يوم الصرف + مبلغ قريب من المستحق */
function paydayMatch(cyc) {
  const m = cycleMoney(cyc);
  const expected = m ? m.accrued : null;
  const hits = state.tx.filter(function (t) {
    if (t.type !== 'income' || t.date !== cyc.payday || !isSalaryCat(t)) return false;
    if (expected == null) return true;
    const tol = Math.max(Math.round(expected * 0.1), 5000);
    return Math.abs(t.amt - expected) <= tol;
  });
  return { recorded: hits.length > 0, tx: hits[0] || null, expected: expected };
}

/* ---------- الشاشة ---------- */
function estTag() { return ' <span class="badge mut">' + S.sal_est + '</span>'; }

function viewSalary() {
  const cyc = cycleForDate(todayStr());
  const m = cycleMoney(cyc);
  const st = salarySettings();
  let out = '<div class="card"><h2>' + S.sal_title +
    '<button class="h-act" type="button" data-act="sal-settings">⚙ ' + S.sal_settings + '</button></h2>' +
    '<div class="note sm">' + esc(T('sal_explain2', { d: cyc.days })) + '</div></div>';

  if (!m) {
    out += '<div class="card"><h2>' + S.sal_need_title + '</h2>' +
      '<div class="note">' + S.sal_need_body + '</div>' +
      '<label for="salFirst">' + S.sal_monthly + ' <span class="req">*</span></label>' +
      '<input id="salFirst" inputmode="decimal" autocomplete="off" dir="ltr" placeholder="0.00">' +
      '<div class="hint">' + S.amount_hint + '</div>' +
      '<div class="row-actions"><button class="btn" type="button" data-act="sal-save-first">' + S.save + '</button></div>' +
      '</div>';
    return out;
  }

  out += '<div class="card"><h2>' + cyc.label + '</h2>' +
    '<div class="rows">' +
    '<div class="kv"><span class="k">' + S.sal_from + '</span><span class="v txt">' + esc(dateLabel(cyc.start)) + ' ← ' + esc(dateLabel(cyc.end)) + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_day_of + '</span><span class="v">' + cyc.dayIndex + ' / ' + cyc.days + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_days_left + '</span><span class="v">' + cyc.remainingDays + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_payday + '</span><span class="v txt">' + esc(dateLabel(cyc.payday)) +
      (cyc.daysToPay >= 0 ? ' · ' + T('sal_days_to_pay', { n: cyc.daysToPay }) : ' · ' + T('sal_pay_late', { n: Math.abs(cyc.daysToPay) })) + '</span></div>' +
    '</div>' +
    '<div class="note sm" style="margin-top:8px">' + esc(T('sal_days_note', { d: cyc.days })) + '</div></div>';

  out += '<div class="card"><h2>' + S.sal_money + '</h2><div class="rows">' +
    '<div class="kv"><span class="k">' + S.sal_monthly + '</span><span class="v">' + fmtMoney(m.sal.amt) + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_source + '</span><span class="v txt">' +
      (m.sal.from === 'record'
        ? esc(T('sal_src_record', { d: dateLabel(m.sal.tx.date), c: catName(m.sal.tx.cat_id) }))
        : esc(S.sal_src_manual)) + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_daily + estTag() + '</span><span class="v">' + fmtMoney(m.wage.daily) + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_worked + '</span><span class="v">' + m.workedDays + ' / ' + cyc.days + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_accrued + estTag() + '</span><span class="v">' + fmtMoney(m.accrued) + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_remaining + estTag() + '</span><span class="v">' + fmtMoney(m.remaining) + '</span></div>' +
    '</div>' +
    '<div class="msg info" style="margin-top:12px">' + esc(m.wage.div
      ? T('sal_formula', { a: fmtMoney(m.wage.base), d: m.wage.div, x: fmtMoney(m.wage.daily) })
      : T('sal_formula_custom', { x: fmtMoney(m.wage.daily) })) + '<br>' +
      esc(T('sal_formula_acc', { x: fmtMoney(m.wage.daily), n: m.workedDays, t: fmtMoney(m.accrued) })) +
      (st.mode === 'cycle' ? '<br>' + esc(S.sal_cycle_mode_note) : '') + '</div>' +
    '<div class="row-actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">' +
    '<button class="btn small sec" type="button" data-act="sal-abs-add">− ' + S.sal_abs_add + '</button>' +
    '<button class="btn small sec" type="button" data-act="sal-abs-del">+ ' + S.sal_abs_del + '</button>' +
    '</div>' +
    '<div class="note sm" style="margin-top:8px">' + esc(T('sal_abs_note', { n: m.adj.abs })) + '</div>' +
    '</div>';

  const pay = paydayMatch(cyc);
  out += '<div class="card"><h2>' + S.sal_pay_title + '</h2>' +
    (pay.recorded
      ? '<div class="msg ok">' + esc(T('sal_pay_done', { d: dateLabel(cyc.payday), v: fmtMoney(pay.tx.amt) })) + '</div>'
      : '<div class="note">' + esc(T('sal_pay_body', { d: dateLabel(cyc.payday), v: fmtMoney(m.accrued) })) + '</div>' +
        '<div class="row-actions"><button class="btn" type="button" data-act="sal-record">' + S.sal_pay_btn + '</button></div>') +
    '</div>';
  return out;
}

/* ---------- الإعدادات ---------- */
function salarySettingsForm() {
  const st = salarySettings();
  const sal = salaryAmount();
  const box = openModal(
    '<h3>' + S.sal_settings + '</h3>' +
    (sal.from === 'record'
      ? '<div class="msg info">' + esc(T('sal_src_record', { d: dateLabel(sal.tx.date), c: catName(sal.tx.cat_id) })) + ' — ' + fmtMoneyCur(sal.amt) + '</div>'
      : '') +
    '<label for="slMode">' + S.sal_mode_label + '</label>' +
    '<select id="slMode">' +
    '<option value="div30"' + (st.mode === 'div30' ? ' selected' : '') + '>' + S.sal_mode_div30 + '</option>' +
    '<option value="cycle"' + (st.mode === 'cycle' ? ' selected' : '') + '>' + S.sal_mode_cycle + '</option>' +
    '<option value="custom"' + (st.mode === 'custom' ? ' selected' : '') + '>' + S.sal_mode_custom + '</option>' +
    '</select>' +
    '<div class="hint">' + S.sal_cycle_mode_note + '</div>' +
    '<label for="slDaily">' + S.sal_custom_daily + ' ' + S.optional + '</label>' +
    '<input id="slDaily" inputmode="decimal" dir="ltr" placeholder="0.00" value="' + (st.customDaily ? fmtMoney(st.customDaily) : '') + '">' +
    '<label for="slBound">' + S.sal_boundary + '</label>' +
    '<select id="slBound">' +
    '<option value="exclusive"' + (st.boundary === 'exclusive' ? ' selected' : '') + '>' + S.sal_bound_excl + '</option>' +
    '<option value="inclusive"' + (st.boundary === 'inclusive' ? ' selected' : '') + '>' + S.sal_bound_incl + '</option>' +
    '</select>' +
    '<label for="slManual">' + S.sal_manual_label + '</label>' +
    '<input id="slManual" inputmode="decimal" dir="ltr" placeholder="0.00" value="' + (st.manual ? fmtMoney(st.manual) : '') + '">' +
    (sal.from === 'record' ? '<div class="hint">' + S.sal_from_record_note + '</div>' : '') +
    '<div class="row-actions">' +
    '<button class="btn" id="slSave">' + S.save + '</button>' +
    '<button class="btn sec" id="slCancel">' + S.cancel + '</button></div>'
  );
  $('#slCancel', box).onclick = closeModal;
  $('#slSave', box).onclick = async function () {
    const mode = $('#slMode', box).value;
    const dailyP = parseMoney($('#slDaily', box).value);
    const manP = parseMoney($('#slManual', box).value);
    if (mode === 'custom' && (!dailyP.ok || dailyP.value <= 0)) { showErrors(box, [S.v_amount_zero]); return; }
    if (!manP.empty && (!manP.ok || manP.value <= 0)) { showErrors(box, [S.v_amount_zero]); return; }
    await setMeta('salary', {
      mode: mode,
      customDaily: (mode === 'custom' && dailyP.ok) ? dailyP.cents : null,
      manual: manP.ok ? manP.cents : null,
      boundary: $('#slBound', box).value === 'inclusive' ? 'inclusive' : 'exclusive'
    });
    closeModal(); toast(S.sal_saved); render();
  };
}
