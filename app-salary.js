/* فلوسي — صفحة المرتب.
   نظام محمود: أجر يوم حضور (افتراضي ٥٠٠ ج.م)، دوام ١٠ ساعات (٨ص ← ٦م)، وأي شغل بعد كده إضافي بساعة ونص.
   المستحق في الدورة = (أيام الحضور × أجر اليوم) + (ساعات الإضافي × أجر ساعة الإضافي).
   الدورات: ٦ ← ٢٠ (تصرف ٣٠)، و٢١ ← ٥ من الشهر اللي بعده (تصرف ١٥). */
'use strict';

/* ---------- حدود الدورة ---------- */
/* الحدود كلها في المكان الواحد ده. لو الشركة بتحسب عدد أيام ثابت لكل دورة
   (مثلاً 15) اكتبه في fixedDays، والعد الفعلي بيتشال لوحده. */
const SAL_CYCLE = {
  a: { start: 6, end: 20, payday: 30 },   /* 6 ← 20، تصرف يوم 30 */
  b: { start: 21, end: 5, payday: 15 },   /* 21 ← 5 من الشهر اللي بعده، تصرف يوم 15 */
  fixedDays: null
};
function dayDate(cyc, i) {
  const d = new Date(cyc.start + 'T00:00:00');
  d.setDate(d.getDate() + (i - 1));
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function cycleForDate(ds) {
  const d = isDateStr(ds) ? ds : todayStr();
  const ym = d.slice(0, 7), day = Number(d.slice(8, 10));
  const A = SAL_CYCLE.a, B = SAL_CYCLE.b;
  let cyc;
  if (day >= A.start && day <= A.end) {
    cyc = {
      kind: 'A', startYm: ym, key: ym + '-A',
      start: ym + '-' + pad2(A.start), end: ym + '-' + pad2(A.end),
      payday: ym + '-' + pad2(Math.min(A.payday, daysInMonth(ym)))
    };
  } else {
    /* يوم 21 وطالع: الدورة بدأت الشهر ده. يوم 5 أو أقل: بدأت الشهر اللي فات. */
    const startYm = day >= B.start ? ym : addMonths(ym, -1);
    const endYm = addMonths(startYm, 1);
    cyc = {
      kind: 'B', startYm: startYm, key: startYm + '-B',
      start: startYm + '-' + pad2(B.start), end: endYm + '-' + pad2(B.end),
      payday: endYm + '-' + pad2(B.payday)
    };
  }
  /* عدد الأيام بالعد الفعلي (21 ديسمبر ← 5 يناير = 16، 6 ← 20 = 15) */
  cyc.daysCounted = dayDiff(cyc.end, cyc.start) + 1;
  cyc.days = (SAL_CYCLE.fixedDays > 0) ? SAL_CYCLE.fixedDays : cyc.daysCounted;
  const t = todayStr();
  cyc.dayIndex = Math.min(cyc.days, Math.max(1, dayDiff(t, cyc.start) + 1));
  cyc.remainingDays = Math.max(0, cyc.days - cyc.dayIndex);
  cyc.daysToPay = dayDiff(cyc.payday, t);
  cyc.label = cyc.kind === 'A' ? S.sal_cycle_a : S.sal_cycle_b;
  return cyc;
}

/* ---------- التنقل بين الدورات ---------- */
/* الدورة المختارة في الشاشة (ui.salSel = مفتاحها)، وnull معناها دورة النهارده. */
function cycleByKey(key) {
  const m = /^(\d{4}-\d{2})-(A|B)$/.exec(String(key || ''));
  if (!m) return cycleForDate(todayStr());
  /* تاريخ جوه الدورة عشان نبنيها بنفس دالة الحدود */
  const probe = m[2] === 'A' ? m[1] + '-10' : m[1] + '-25';
  const c = cycleForDate(probe);
  return c.key === key ? c : cycleForDate(todayStr());
}
function cycleShift(key, n) {
  const m = /^(\d{4}-\d{2})-(A|B)$/.exec(String(key || ''));
  if (!m) return cycleForDate(todayStr()).key;
  let ym = m[1], k = m[2];
  if (n > 0) {
    if (k === 'A') { k = 'B'; } else { ym = addMonths(ym, 1); k = 'A'; }
  } else {
    if (k === 'B') { k = 'A'; } else { ym = addMonths(ym, -1); k = 'B'; }
  }
  return ym + '-' + k;
}
function cycleStatus(cyc) {
  const t = todayStr();
  if (t < cyc.start) return 'up';
  if (t > cyc.end) return 'closed';
  return 'open';
}
function cycleHead(cyc) {
  const c = cyc.kind === 'A' ? SAL_CYCLE.a : SAL_CYCLE.b;
  return T('sal_cyc_head', { a: c.start, b: c.end, d: dateLabel(cyc.payday) });
}
function cycleBadge(cyc) {
  const stt = cycleStatus(cyc);
  const lbl = stt === 'open' ? S.sal_st_open : stt === 'closed' ? S.sal_st_closed : S.sal_st_up;
  return ' <span class="badge ' + (stt === 'open' ? 'ok' : 'mut') + '">' + esc(lbl) + '</span>';
}
/* خلية يوم واحدة: اسم اليوم + رقمه + التاريخ، وحالتها واضحة من لونها */
function dayCell(cyc, st, i) {
  const dt = dayDate(cyc, i);
  const wd = DAYS_AR[new Date(dt + 'T00:00:00').getDay()];
  const isFuture = i > st.elapsed;
  const isAbsent = st.absentDays.indexOf(dt) >= 0;
  const isToday = dt === todayStr();
  const otH = Number(st.att.ot[dt]) || 0;
  const state = isFuture ? 'future' : isAbsent ? 'absent' : 'present';
  const lbl = isFuture ? S.sal_day_future : isAbsent ? S.sal_day_absent : S.sal_day_present;
  return '<button type="button" class="dcell ' + state + (isToday ? ' today' : '') + (otH ? ' hasot' : '') + '"' +
    (isFuture ? ' disabled aria-disabled="true"' : ' data-act="sal-day" data-date="' + dt + '"') +
    ' aria-label="' + esc(wd + ' ' + dateLabel(dt) + ' — ' + lbl + (otH ? ' + ' + otH + ' ' + S.sal_hour_short : '')) + '">' +
    '<span class="dw">' + esc(wd) + '</span>' +
    '<span class="dn">' + i + '</span>' +
    '<span class="dd">' + dt.slice(8, 10) + '/' + dt.slice(5, 7) + '</span>' +
    (otH ? '<span class="otl">+' + otH + ' ' + S.sal_hour_short + '</span>' : '') +
    '</button>';
}
function dayCells(cyc, st) {
  const cells = [];
  for (let i = 1; i <= cyc.days; i++) cells.push(dayCell(cyc, st, i));
  return cells.join('');
}

/* ---------- الإعدادات ---------- */
/* النظام: أجر اليوم = أساسي + بدل مواصلات. ساعة العمل بتتحسب من الأساسي بس،
   وساعة الإضافي = ساعة العمل × 1.5. مثال بالافتراضي: ٤٢٠ + ٨٠ = ٥٠٠ يوم،
   ٤٢٠ ÷ ١٠ = ٤٢ ساعة العمل، و٤٢ × ١.٥ = ٦٣ ساعة الإضافي. */
const SAL_BASE_DEF = 42000, SAL_TRANSPORT_DEF = 8000, SAL_HOURS_DEF = 10;
function salCfg() {
  const s = state.meta.salary || {};
  const transport = (s.transport != null && s.transport >= 0) ? s.transport : SAL_TRANSPORT_DEF;
  let baseDay = (s.baseDay && s.baseDay > 0) ? s.baseDay : 0;
  if (!baseDay) {
    /* ترحيل من نسخة 0.2.4: كان فيه «أجر اليوم» الواحد بس (٥٠٠) — الأساسي = اليوم − المواصلات */
    baseDay = (s.dayRate && s.dayRate > 0) ? Math.max(0, s.dayRate - transport) : SAL_BASE_DEF;
  }
  const hours = (s.hours && s.hours > 0) ? s.hours : SAL_HOURS_DEF;
  const hourRate = Math.round(baseDay / hours);
  return {
    baseDay: baseDay,
    transport: transport,
    hours: hours,
    dayTotal: baseDay + transport,
    hourRate: hourRate,
    otRate: Math.round(hourRate * 1.5)
  };
}
/* ساعة العمل من الأساسي، والإضافي مرة ونص */
function otHourRate() { return salCfg().otRate; }
function otBaseHour() { return salCfg().hourRate; }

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
  const daysPay = present * cfg.dayTotal;
  let otHours = 0;
  Object.keys(att.ot).forEach(function (k) { otHours += Number(att.ot[k]) || 0; });
  otHours = Math.round(otHours * 100) / 100;
  const rate = cfg.otRate;
  const otPay = Math.round(otHours * rate);
  return {
    cfg: cfg, att: att, elapsed: elapsed, absentDays: absentDays,
    present: present, daysPay: daysPay,
    otHours: otHours, otRate: rate, otPay: otPay,
    total: daysPay + otPay,
    remainingDays: cyc.remainingDays,
    remainingPay: cyc.remainingDays * cfg.dayTotal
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

/* ---------- تسجيل دخل الدورة تلقائيًا ----------
   كل دورة بتسجّل حركة دخل واحدة بس، محسوبة من أيام الحضور + الإضافي.
   أي تعديل في الأيام أو الإضافي بيحدّث نفس الحركة (مش بيضيف واحدة تانية)،
   ولو الدورة بقت صفر بتتشال. ولو هو سجّل دخل مرتب بإيده في نفس الشهر، مش بنعمل نسخة تانية. */
function addDaysStr(ds, n) {
  const d = new Date(ds + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function salaryCatId() {
  const list = catsOf('income');
  const c = list.find(function (x) { return x.name === S.sal_cat; }) || list[0];
  return c ? c.id : null;
}
function autoTxOfCycle(key) {
  return state.tx.find(function (t) { return t.kind === 'salary_cycle' && t.cycle_key === key; });
}
function manualSalaryTx(ym, catId) {
  return state.tx.find(function (t) {
    return t.type === 'income' && t.ym === ym && t.cat_id === catId && t.kind !== 'salary_cycle';
  });
}
function autoNote(cyc, st) {
  return T('sal_tx_note', { l: cyc.label, n: st.present, d: fmtMoney(st.cfg.dayTotal) }) +
    (st.otHours ? ' ' + T('sal_tx_note_ot', { h: st.otHours }) : '');
}
async function syncCycle(cyc, allowCreate) {
  const st = cycleStats(cyc);
  const catId = salaryCatId();
  const auto = autoTxOfCycle(cyc.key);
  /* الفلوس بتتحسب في الشهر اللي بتتقبض فيه فعلاً (يوم الصرف)، مش شهر بداية الدورة:
     دورة 21 ← 5 بتتصرف 15 في الشهر اللي بعده، فمكانها شهر الصرف. */
  const payYm = cyc.payday.slice(0, 7);
  if (!st.total || st.total <= 0) {
    if (auto) await deleteTx(auto.id);
    return;
  }
  const note = autoNote(cyc, st);
  if (auto) {
    if (auto.amt === st.total && auto.cat_id === catId && auto.date === cyc.payday && auto.note === note) return;
    await saveTx(Object.assign({}, auto, {
      amt: st.total, cat_id: catId, date: cyc.payday, ym: payYm, note: note, updated_at: nowIso()
    }));
    return;
  }
  if (!allowCreate) return;
  /* فيه دخل مرتب بإيده في شهر الصرف؟ مش هنضيف نسخة تانية (كان بيحصل ازدواج لما يتسجل يوم الصرف) */
  if (manualSalaryTx(payYm, catId)) return;
  await saveTx({
    id: uid(), created_at: nowIso(), type: 'income', amt: st.total, cat_id: catId,
    date: cyc.payday, ym: payYm, note: note, kind: 'salary_cycle', cycle_key: cyc.key
  });
}
async function syncSalaryIncome() {
  if (!state.loaded) return;
  const cur = cycleForDate(todayStr());
  await syncCycle(cur, true);
  /* الدورة اللي فاتت: بنكمّل رقمها لو كان ناقص، بس مش بنكريت حركة لدورة قديمة */
  const prev = cycleForDate(addDaysStr(cur.start, -1));
  if (prev.key !== cur.key) await syncCycle(prev, false);
}

/* ---------- الشاشة ---------- */
function estTag() { return ' <span class="badge mut">' + S.sal_est + '</span>'; }

function viewSalary() {
  const cyc = cycleByKey(ui.salSel);
  const st = cycleStats(cyc);
  const status = cycleStatus(cyc);
  let out = '<div class="card"><h2>' + S.sal_title +
    '<button class="h-act" type="button" data-act="sal-settings">⚙ ' + S.sal_settings + '</button></h2>' +
    '<div class="note sm">' + esc(T('sal_explain3', { t: fmtMoney(st.cfg.dayTotal), b: fmtMoney(st.cfg.baseDay), m: fmtMoney(st.cfg.transport), h: st.cfg.hours, r: fmtMoney(st.otRate) })) + '</div></div>';

  out += '<div class="card"><h2>' + esc(cycleHead(cyc)) + cycleBadge(cyc) +
    (ui.salSel ? '<button class="h-act" type="button" data-act="sal-cyc-today">' + S.sal_cyc_today + '</button>' : '') + '</h2>' +
    '<div class="cyc-nav">' +
    '<button type="button" class="cyc-btn" data-act="sal-cyc-prev" aria-label="' + S.sal_cyc_prev + '">›</button>' +
    '<div class="cyc-mid">' + esc(dateLabel(cyc.start)) + ' ← ' + esc(dateLabel(cyc.end)) + '</div>' +
    '<button type="button" class="cyc-btn" data-act="sal-cyc-next" aria-label="' + S.sal_cyc_next + '">‹</button>' +
    '</div>' +
    (status === 'up' ? '<div class="note sm">' + esc(S.sal_cyc_up_note) + '</div>' : '') +
    (status === 'closed' ? '<div class="note sm">' + esc(S.sal_cyc_closed_note) + '</div>' : '') +
    '<div class="rows">' +
    '<div class="kv"><span class="k">' + S.sal_cycle_days + '</span><span class="v">' + cyc.days + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_day_of + '</span><span class="v">' + cyc.dayIndex + ' / ' + cyc.days + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_days_left + '</span><span class="v">' + cyc.remainingDays + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_payday + '</span><span class="v txt">' + esc(dateLabel(cyc.payday)) +
      (cyc.daysToPay >= 0 ? ' · ' + T('sal_days_to_pay', { n: cyc.daysToPay }) : ' · ' + T('sal_pay_late', { n: Math.abs(cyc.daysToPay) })) + '</span></div>' +
    '</div></div>';

  /* الحضور */
  out += '<div class="card"><h2>' + S.sal_att_title + '</h2>' +
    '<div class="note sm">' + esc(T('sal_att_hint', { d: fmtMoney(st.cfg.dayTotal) })) + '</div>' +
    '<div class="note sm">' + esc(T('sal_day_break', { t: fmtMoney(st.cfg.dayTotal), b: fmtMoney(st.cfg.baseDay), m: fmtMoney(st.cfg.transport) })) + '</div>' +
    '<div class="note sm" style="margin-top:8px">' + esc(S.sal_day_hint2) + '</div>' +
    '<div class="days">' + dayCells(cyc, st) + '</div>' +
    '<div class="rows" style="margin-top:10px">' +
    '<div class="kv"><span class="k">' + S.sal_present + '</span><span class="v">' + st.present + ' / ' + st.elapsed + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_absent + '</span><span class="v">' + st.absentDays.length + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_days_pay + estTag() + '</span><span class="v">' + fmtMoney(st.daysPay) + '</span></div>' +
    '</div>' +
    '<div class="note sm" style="margin-top:6px">' + esc(T('sal_att_formula', { n: st.present, d: fmtMoney(st.cfg.dayTotal), t: fmtMoney(st.daysPay) })) + '</div>' +
    '</div>';

  /* الإضافي */
  const otList = Object.keys(st.att.ot).sort();
  out += '<div class="card"><h2>' + S.sal_ot_title +
    '<button class="h-act" type="button" data-act="sal-ot-add">＋ ' + S.sal_ot_add + '</button></h2>' +
    '<div class="note sm">' + esc(T('sal_ot_hint', { r: fmtMoney(st.otRate), b: fmtMoney(st.cfg.baseDay), h: st.cfg.hours, bh: fmtMoney(st.cfg.hourRate) })) + '</div>' +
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
    '<div class="kv"><span class="k">' + S.sal_day_total + '</span><span class="v">' + fmtMoney(st.cfg.dayTotal) + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_days_pay + '</span><span class="v">' + fmtMoney(st.daysPay) + '</span></div>' +
    '<div class="kv"><span class="k">' + S.sal_ot_pay + '</span><span class="v">' + fmtMoney(st.otPay) + '</span></div>' +
    '<div class="kv"><span class="k"><b>' + S.sal_due_total + '</b></span><span class="v"><b>' + fmtMoney(st.total) + '</b></span></div>' +
    '<div class="kv"><span class="k">' + S.sal_rest_of_cycle + '</span><span class="v">' + fmtMoney(st.remainingPay) + '</span></div>' +
    '</div>' +
    '<div class="note sm" style="margin-top:6px">' + esc(st.remainingDays > 0
      ? T('sal_rest_note', { n: st.remainingDays, d: fmtMoney(st.remainingDays * st.cfg.dayTotal) })
      : S.sal_rest_none) + '</div>' +
    '</div>';

  const auto = autoTxOfCycle(cyc.key);
  const pay = paydayMatch(cyc, st);
  const manualSame = manualSalaryTx(cyc.payday.slice(0, 7), salaryCatId());
  out += '<div class="card"><h2>' + S.sal_pay_title + '</h2>' +
    (auto
      ? '<div class="msg ok">' + esc(T('sal_auto_ok', { v: fmtMoneyCur(auto.amt), d: dateLabel(auto.date) })) + '</div>' +
        '<div class="note sm">' + S.sal_auto_note + '</div>' +
        (manualSame ? '<div class="msg bad" style="margin-top:8px">' + S.sal_dup_warn + '</div>' : '')
      : pay.recorded
        ? '<div class="msg ok">' + esc(T('sal_pay_done', { d: dateLabel(cyc.payday), v: fmtMoney(pay.tx.amt) })) + '</div>' +
          '<div class="note sm">' + S.sal_auto_manual + '</div>'
        : '<div class="note">' + esc(T('sal_pay_body', { d: dateLabel(cyc.payday), v: fmtMoney(st.total) })) + '</div>' +
          '<div class="row-actions"><button class="btn" type="button" data-act="sal-record">' + S.sal_pay_btn + '</button></div>') +
    '</div>';
  return out;
}

/* ---------- تسجيل ساعات إضافي ---------- */
function otForm(dtArg) {
  const cyc = cycleByKey(ui.salSel);
  const st = cycleStats(cyc);
  const inCyc = function (d) { return isDateStr(d) && d >= cyc.start && d <= cyc.end; };
  const defDate = inCyc(dtArg) ? dtArg : (inCyc(todayStr()) ? todayStr() : cyc.start);
  const hadOt = Number(attOf(cyc.key).ot[defDate]) || 0;
  const box = openModal(
    '<h3>' + esc(dtArg ? T('sal_ot_day_title', { d: dateLabel(defDate) }) : S.sal_ot_add) + '</h3>' +
    '<div class="note sm">' + esc(T('sal_ot_form_hint', { s: dateLabel(cyc.start), e: dateLabel(cyc.end) })) + '</div>' +
    '<label for="otDate">' + S.date + '</label>' +
    '<input id="otDate" type="date" value="' + defDate + '" min="' + cyc.start + '" max="' + cyc.end + '">' +
    '<label for="otHours">' + S.sal_ot_hours + ' <span class="req">*</span></label>' +
    '<input id="otHours" inputmode="decimal" dir="ltr" placeholder="2" >' +
    '<div class="hint">' + esc(T('sal_ot_rate_hint', { r: fmtMoney(st.otRate), b: fmtMoney(st.cfg.baseDay), h: st.cfg.hours, bh: fmtMoney(st.cfg.hourRate) })) + '</div>' +
    (hadOt ? '<div class="note sm">' + esc(T('sal_ot_day_title', { d: dateLabel(defDate) }) + ' — ' + hadOt + ' ' + S.sal_hour_short) + '</div>' : '') +
    '<div class="row-actions">' +
    '<button class="btn" id="otSave">' + S.save + '</button>' +
    (hadOt ? '<button class="btn sec" id="otClear">' + S.sal_ot_day_clear + '</button>' : '') +
    '<button class="btn sec" id="otCancel">' + S.cancel + '</button></div>'
  );
  $('#otCancel', box).onclick = closeModal;
  if (hadOt) {
    $('#otClear', box).onclick = async function () {
      const att = attOf(cyc.key);
      delete att.ot[defDate];
      await setAtt(cyc.key, { ot: att.ot });
      await syncCycle(cyc, true);
      try { await syncSalaryIncome(); } catch (e) {}
      closeModal(); toast(S.saved); render();
    };
  }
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
    await syncCycle(cyc, true);
    try { await syncSalaryIncome(); } catch (e) {}
    closeModal(); toast(S.saved); render();
  };
}

/* ---------- الإعدادات ---------- */
/* في الإعدادات بنكتب الرقم نضيف (420) مش (420.00) */
function inputMoney(cents) {
  const v = (Number(cents) || 0) / 100;
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}
function salarySettingsForm() {
  const cfg = salCfg();
  const box = openModal(
    '<h3>' + S.sal_settings + '</h3>' +
    '<label for="slBase">' + S.sal_base + ' <span class="req">*</span></label>' +
    '<input id="slBase" inputmode="decimal" dir="ltr" value="' + inputMoney(cfg.baseDay) + '">' +
    '<label for="slTr">' + S.sal_transport + ' <span class="req">*</span></label>' +
    '<input id="slTr" inputmode="decimal" dir="ltr" value="' + inputMoney(cfg.transport) + '">' +
    '<label for="slHours">' + S.sal_hours + ' <span class="req">*</span></label>' +
    '<input id="slHours" inputmode="numeric" dir="ltr" value="' + cfg.hours + '">' +
    '<div class="hint">' + S.amount_hint + '</div>' +
    '<div class="msg" id="slPrev"></div>' +
    '<div class="note sm">' + S.sal_cycles_note + '</div>' +
    '<div class="row-actions">' +
    '<button class="btn" id="slSave">' + S.save + '</button>' +
    '<button class="btn sec" id="slCancel">' + S.cancel + '</button></div>'
  );
  const prev = function () {
    const b = parseMoney($('#slBase', box).value);
    const m = parseMoney($('#slTr', box).value);
    const h = Number(normDigits($('#slHours', box).value));
    const el = $('#slPrev', box);
    if (!b.ok || !m.ok || !(h > 0)) { el.textContent = ''; el.hidden = true; return; }
    const hr = Math.round(b.cents / h);
    const ot = Math.round(hr * 1.5);
    el.hidden = false;
    el.textContent = T('sal_calc_preview', { t: fmtMoney(b.cents + m.cents), bh: fmtMoney(hr), r: fmtMoney(ot) });
  };
  ['#slBase', '#slTr', '#slHours'].forEach(function (sel) { $(sel, box).oninput = prev; });
  prev();
  $('#slCancel', box).onclick = closeModal;
  $('#slSave', box).onclick = async function () {
    const b = parseMoney($('#slBase', box).value);
    const m = parseMoney($('#slTr', box).value);
    const h = Number(normDigits($('#slHours', box).value));
    const errs = [];
    if (!b.ok || b.value <= 0) errs.push(S.v_sal_base);
    if (!m.ok || m.value < 0) errs.push(S.v_sal_transport);
    if (!(h > 0) || h > 24) errs.push(S.v_sal_hours);
    if (errs.length) { showErrors(box, errs); return; }
    const meta = Object.assign({}, state.meta.salary || {}, {
      baseDay: b.cents, transport: m.cents, hours: h
    });
    delete meta.dayRate; delete meta.otBasis; delete meta.boundary;
    await setMeta('salary', meta);
    try { await syncSalaryIncome(); } catch (e) {}
    closeModal(); toast(S.saved); render();
  };
}
