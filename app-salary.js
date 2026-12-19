/* فلوسي — صفحة المرتب.
   نظام محمود: أجر يوم حضور (افتراضي ٥٠٠ ج.م)، دوام ١٠ ساعات (٨ص ← ٦م)، وأي شغل بعد كده إضافي بساعة ونص.
   المستحق في الدورة = (أيام الحضور × أجر اليوم) + (ساعات الإضافي × أجر ساعة الإضافي).
   الدورات: ٥ ← ٢٠ (تصرف ٣٠)، و٢١ ← ٤ من الشهر اللي بعده (تصرف ١٥). */
'use strict';

/* ---------- حدود الدورة ---------- */
function salBoundary() {
  return (state.meta.salary || {}).boundary === 'inclusive' ? 'inclusive' : 'exclusive';
}
function dayDate(cyc, i) {
  const d = new Date(cyc.start + 'T00:00:00');
  d.setDate(d.getDate() + (i - 1));
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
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

/* ---------- الإعدادات ---------- */
function salCfg() {
  const s = state.meta.salary || {};
  return {
    dayRate: (s.dayRate && s.dayRate > 0) ? s.dayRate : 50000,
    otBasis: s.otBasis === 'div8' ? 'div8' : 'div10',
    boundary: s.boundary === 'inclusive' ? 'inclusive' : 'exclusive'
  };
}
function otHourRate() {
  const cfg = salCfg();
  const base = Math.round(cfg.dayRate / (cfg.otBasis === 'div8' ? 8 : 10));
  return Math.round(base * 1.5);
}
function otBaseHour() {
  const cfg = salCfg();
  return Math.round(cfg.dayRate / (cfg.otBasis === 'div8' ? 8 : 10));
}

/* ---------- الحضور والإضافي (لكل دورة) ---------- */
function attOf(key) {
  const all = state.meta.att || {};
  const a = all[key] || {};
  return {
    absent: Array.isArray(a.absent) ? a.absent.slice() : [],
    ot: Object.assign({}, a.ot || {})
  };
}
async function setAtt(key, patch) {
  const all = Object.assign({}, state.meta.att || {});
  all[key] = Object.assign(attOf(key), patch);
  await setMeta('att', all);
}
function cycleStats(cyc) {
  const cfg = salCfg();
  const att = attOf(cyc.key);
  const elapsed = cyc.dayIndex;
  const absentDays = [];
  for (let i = 1; i <= elapsed; i++) {
    const dt = dayDate(cyc, i);
    if (att.absent.indexOf(dt) >= 0) absentDays.push(dt);
  }
  const present = Math.max(0, elapsed - absentDays.length);
  const daysPay = present * cfg.dayRate;
  let otHours = 0;
  Object.keys(att.ot).forEach(function (k) { otHours += Number(att.ot[k]) || 0; });
  otHours = Math.round(otHours * 100) / 100;
  const rate = otHourRate();
  const otPay = Math.round(otHours * rate);
  return {
    cfg: cfg, att: att, elapsed: elapsed, absentDays: absentDays,
    present: present, daysPay: daysPay,
    otHours: otHours, otRate: rate, otPay: otPay,
    total: daysPay + otPay,
    remainingDays: cyc.remainingDays,
    remainingPay: cyc.remainingDays * cfg.dayRate
  };
}

/* ---------- هل اتصرف فعلاً؟ ---------- */
function isSalaryCat(tx) {
  const c = catById(tx.cat_id);
  return !!c && c.name === S.sal_cat;
}
function paydayMatch(cyc, st) {
  const expected = st ? st.total : null;
  const hits = state.tx.filter(function (t) {
    if (t.type !== 'income' || t.date !== cyc.payday || !isSalaryCat(t)) return false;
    if (expected == null) return true;
    const tol = Math.max(Math.round(expected * 0.1), 5000);
    return Math.abs(t.amt - expected) <= tol;
  });
  return { recorded: hits.length > 0, tx: hits[0] || null };
}

/* ---------- الشاشة ---------- */
function estTag() { return ' <span class="badge mut">' + S.sal_est + '</span>'; }

function viewSalary() {
  const cyc = cycleForDate(todayStr());
  const st = cycleStats(cyc);
  let out = '<div class="card"><h2>' + S.sal_title +
    '<button class="h-act" type="button" data-act="sal-settings">⚙ ' + S.sal_settings + '</button></h2>' +
    '<div class="note sm">' + esc(T('sal_explain3', { d: fmtMoney(st.cfg.dayRate), h: st.cfg.otBasis === 'div8' ? 8 : 10, r: fmtMoney(st.otRate) })) + '</div></div>';

  out += '<div class="card"><h2>' + cyc.label + '</h2>' +
    '<div class="rows">' +
    '<div class="kv"><span class="k">' + S.sal_from + '</span><span class="v txt">' + esc(dateLabel(cyc.start)) + ' ← ' + esc(dateLabel(cyc.end)) + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_day_of + '</span><span class="v">' + cyc.dayIndex + ' / ' + cyc.days + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_days_left + '</span><span class="v">' + cyc.remainingDays + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_payday + '</span><span class="v txt">' + esc(dateLabel(cyc.payday)) +
      (cyc.daysToPay >= 0 ? ' · ' + T('sal_days_to_pay', { n: cyc.daysToPay }) : ' · ' + T('sal_pay_late', { n: Math.abs(cyc.daysToPay) })) + '</span></div>' +
    '</div></div>';

  /* الحضور */
  out += '<div class="card"><h2>' + S.sal_att_title + '</h2>' +
    '<div class="note sm">' + esc(T('sal_att_hint', { d: fmtMoney(st.cfg.dayRate) })) + '</div>' +
    '<div class="days">' + (function () {
      const cells = [];
      for (let i = 1; i <= cyc.days; i++) {
        const dt = dayDate(cyc, i);
        const isFuture = i > st.elapsed;
        const isAbsent = st.absentDays.indexOf(dt) >= 0;
        const isToday = dt === todayStr();
        cells.push('<button type="button" class="dcell ' + (isAbsent ? 'absent' : isFuture ? 'future' : 'present') + (isToday ? ' today' : '') + '"' +
          (isFuture ? ' disabled' : ' data-act="sal-day" data-date="' + dt + '"') + '>' +
          '<span class="dn">' + i + '</span><span class="dd">' + dt.slice(8, 10) + '/' + dt.slice(5, 7) + '</span></button>');
      }
      return cells.join('');
    })() + '</div>' +
    '<div class="rows" style="margin-top:10px">' +
    '<div class="kv"><span class="k">' + S.sal_present + '</span><span class="v">' + st.present + ' / ' + st.elapsed + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_absent + '</span><span class="v">' + st.absentDays.length + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_days_pay + estTag() + '</span><span class="v">' + fmtMoney(st.daysPay) + '</span></div>' +
    '</div>' +
    '<div class="note sm" style="margin-top:6px">' + esc(T('sal_att_formula', { n: st.present, d: fmtMoney(st.cfg.dayRate), t: fmtMoney(st.daysPay) })) + '</div>' +
    '</div>';

  /* الإضافي */
  const otList = Object.keys(st.att.ot).sort();
  out += '<div class="card"><h2>' + S.sal_ot_title +
    '<button class="h-act" type="button" data-act="sal-ot-add">＋ ' + S.sal_ot_add + '</button></h2>' +
    '<div class="note sm">' + esc(T('sal_ot_hint', { r: fmtMoney(st.otRate), b: fmtMoney(otBaseHour()) })) + '</div>' +
    (otList.length
      ? '<div class="rows" style="margin-top:8px">' + otList.map(function (d) {
          const h = Number(st.att.ot[d]) || 0;
          return '<div class="kv"><span class="k">' + esc(dateLabel(d)) + '</span>' +
            '<span class="v">' + h + ' ' + S.sal_hour_short + '</span>' +
            '<button class="btn small sec" type="button" data-act="sal-ot-del" data-date="' + d + '">' + S.del + '</button></div>';
        }).join('') + '</div>'
      : '<div class="empty" style="padding:14px">' + S.sal_ot_none + '</div>') +
    '<div class="rows" style="margin-top:6px">' +
    '<div class="kv"><span class="k">' + S.sal_ot_hours + '</span><span class="v">' + st.otHours + ' ' + S.sal_hour_short + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_ot_pay + estTag() + '</span><span class="v">' + fmtMoney(st.otPay) + '</span></div>' +
    '</div>' +
    '<div class="note sm" style="margin-top:6px">' + esc(T('sal_ot_formula', { h: st.otHours, r: fmtMoney(st.otRate), t: fmtMoney(st.otPay) })) + '</div>' +
    '</div>';

  /* الإجمالي */
  out += '<div class="card"><h2>' + S.sal_total_title + '</h2><div class="rows">' +
    '<div class="kv"><span class="k">' + S.sal_days_pay + '</span><span class="v">' + fmtMoney(st.daysPay) + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_ot_pay + '</span><span class="v">' + fmtMoney(st.otPay) + '</span></div>' +
    '<div class="kv"><span class="k"><b>' + S.sal_due_total + '</b></span><span class="v"><b>' + fmtMoney(st.total) + '</b></span></div>' +
    '<div class="kv"><span class="k">' + S.sal_rest_of_cycle + '</span><span class="v">' + fmtMoney(st.remainingPay) + '</span></div>' +
    '</div>' +
    '<div class="note sm" style="margin-top:6px">' + esc(T('sal_rest_note', { n: st.remainingDays, d: fmtMoney(st.cfg.dayRate) })) + '</div>' +
    '</div>';

  const pay = paydayMatch(cyc, st);
  out += '<div class="card"><h2>' + S.sal_pay_title + '</h2>' +
    (pay.recorded
      ? '<div class="msg ok">' + esc(T('sal_pay_done', { d: dateLabel(cyc.payday), v: fmtMoney(pay.tx.amt) })) + '</div>'
      : '<div class="note">' + esc(T('sal_pay_body', { d: dateLabel(cyc.payday), v: fmtMoney(st.total) })) + '</div>' +
        '<div class="row-actions"><button class="btn" type="button" data-act="sal-record">' + S.sal_pay_btn + '</button></div>') +
    '</div>';
  return out;
}

/* ---------- تسجيل ساعات إضافي ---------- */
function otForm() {
  const cyc = cycleForDate(todayStr());
  const st = cycleStats(cyc);
  const box = openModal(
    '<h3>' + S.sal_ot_add + '</h3>' +
    '<div class="note sm">' + esc(T('sal_ot_form_hint', { s: dateLabel(cyc.start), e: dateLabel(cyc.end) })) + '</div>' +
    '<label for="otDate">' + S.date + '</label>' +
    '<input id="otDate" type="date" value="' + todayStr() + '" min="' + cyc.start + '" max="' + cyc.end + '">' +
    '<label for="otHours">' + S.sal_ot_hours + ' <span class="req">*</span></label>' +
    '<input id="otHours" inputmode="decimal" dir="ltr" placeholder="2" >' +
    '<div class="hint">' + esc(T('sal_ot_rate_hint', { r: fmtMoney(st.otRate) })) + '</div>' +
    '<div class="row-actions">' +
    '<button class="btn" id="otSave">' + S.save + '</button>' +
    '<button class="btn sec" id="otCancel">' + S.cancel + '</button></div>'
  );
  $('#otCancel', box).onclick = closeModal;
  $('#otSave', box).onclick = async function () {
    const dt = $('#otDate', box).value;
    const p = parseMoney($('#otHours', box).value);
    if (!isDateStr(dt)) { showErrors(box, [S.v_date_bad]); return; }
    if (dt < cyc.start || dt > cyc.end) { showErrors(box, [T('sal_ot_date_out', { s: dateLabel(cyc.start), e: dateLabel(cyc.end) })]); return; }
    if (!p.ok || p.value <= 0) { showErrors(box, [S.v_amount_zero]); return; }
    if (p.value > 16) { showErrors(box, [S.sal_ot_too_many]); return; }
    const att = attOf(cyc.key);
    att.ot[dt] = Math.round(((Number(att.ot[dt]) || 0) + p.value) * 100) / 100;
    await setAtt(cyc.key, { ot: att.ot });
    closeModal(); toast(S.saved); render();
  };
}

/* ---------- الإعدادات ---------- */
function salarySettingsForm() {
  const cfg = salCfg();
  const box = openModal(
    '<h3>' + S.sal_settings + '</h3>' +
    '<label for="slDay">' + S.sal_day_rate + ' <span class="req">*</span></label>' +
    '<input id="slDay" inputmode="decimal" dir="ltr" value="' + fmtMoney(cfg.dayRate) + '">' +
    '<div class="hint">' + S.amount_hint + '</div>' +
    '<label for="slBasis">' + S.sal_ot_basis + '</label>' +
    '<select id="slBasis">' +
    '<option value="div10"' + (cfg.otBasis === 'div10' ? ' selected' : '') + '>' + S.sal_ot_div10 + '</option>' +
    '<option value="div8"' + (cfg.otBasis === 'div8' ? ' selected' : '') + '>' + S.sal_ot_div8 + '</option>' +
    '</select>' +
    '<div class="hint">' + esc(T('sal_ot_preview', { r: fmtMoney(otHourRate()) })) + '</div>' +
    '<label for="slBound">' + S.sal_boundary + '</label>' +
    '<select id="slBound">' +
    '<option value="exclusive"' + (cfg.boundary === 'exclusive' ? ' selected' : '') + '>' + S.sal_bound_excl + '</option>' +
    '<option value="inclusive"' + (cfg.boundary === 'inclusive' ? ' selected' : '') + '>' + S.sal_bound_incl + '</option>' +
    '</select>' +
    '<div class="row-actions">' +
    '<button class="btn" id="slSave">' + S.save + '</button>' +
    '<button class="btn sec" id="slCancel">' + S.cancel + '</button></div>'
  );
  $('#slCancel', box).onclick = closeModal;
  $('#slSave', box).onclick = async function () {
    const p = parseMoney($('#slDay', box).value);
    if (!p.ok || p.value <= 0) { showErrors(box, [S.v_amount_zero]); return; }
    await setMeta('salary', Object.assign({}, state.meta.salary || {}, {
      dayRate: p.cents,
      otBasis: $('#slBasis', box).value === 'div8' ? 'div8' : 'div10',
      boundary: $('#slBound', box).value === 'inclusive' ? 'inclusive' : 'exclusive'
    }));
    closeModal(); toast(S.saved); render();
  };
}
