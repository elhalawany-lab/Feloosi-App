/* فلوسي — البيانات والحسابات. كل رقم هنا بيتحسب من سجلات محمود نفسه. */
'use strict';

const state = { tx: [], cats: [], bills: [], jam: [], sol: [], meta: {}, loaded: false };

const DEFAULT_CATS = [
  { name: 'أكل وشرب', kind: 'expense' },
  { name: 'مواصلات', kind: 'expense' },
  { name: 'فواتير', kind: 'expense' },
  { name: 'صحة', kind: 'expense' },
  { name: 'بيت', kind: 'expense' },
  { name: 'تعليم', kind: 'expense' },
  { name: 'ترفيه', kind: 'expense' },
  { name: 'ملابس', kind: 'expense' },
  { name: 'أخرى', kind: 'expense' },
  { name: 'مرتب', kind: 'income' },
  { name: 'شغل إضافي', kind: 'income' },
  { name: 'هدية', kind: 'income' },
  { name: 'أخرى', kind: 'income' }
];

async function loadAll() {
  const [tx, cats, bills, jam, sol, meta] = await Promise.all([
    dbAll('tx'), dbAll('cats'), dbAll('bills'), dbAll('jam'), dbAll('sol'), dbAll('meta')
  ]);
  state.tx = tx; state.cats = cats; state.bills = bills; state.jam = jam; state.sol = sol;
  state.meta = {};
  meta.forEach(function (m) { state.meta[m.k] = m.v; });
  state.loaded = true;
  await ensureSeed();
}
async function ensureSeed() {
  if (state.meta.seeded) return;
  if (!state.cats.length) {
    const cats = DEFAULT_CATS.map(function (c, i) {
      return { id: uid(), name: c.name, kind: c.kind, builtin: true, ord: i, created_at: nowIso() };
    });
    for (let i = 0; i < cats.length; i++) await dbPut('cats', cats[i]);
    state.cats = cats;
  }
  await setMeta('seeded', true);
  await setMeta('schema', SCHEMA);
}
async function setMeta(k, v) {
  state.meta[k] = v;
  await dbPut('meta', { k: k, v: v });
}

/* ---------- الفئات ---------- */
function catsOf(kind) {
  return state.cats.filter(function (c) { return c.kind === kind; })
    .sort(function (a, b) { return (a.ord || 0) - (b.ord || 0); });
}
function catById(id) {
  const c = state.cats.find(function (x) { return x.id === id; });
  return c || null;
}
function catName(id) { const c = catById(id); return c ? c.name : S.none; }
function catUsage(id) {
  return state.tx.filter(function (t) { return t.cat_id === id; }).length;
}

/* ---------- الحركات ---------- */
function txOfMonth(ym) {
  return state.tx.filter(function (t) { return t.ym === ym; })
    .sort(function (a, b) { return (b.date + b.created_at).localeCompare(a.date + a.created_at); });
}
function monthTotals(ym) {
  let inc = 0, out = 0, n = 0;
  state.tx.forEach(function (t) {
    if (t.ym !== ym) return;
    n++;
    if (t.type === 'income') inc += t.amt; else out += t.amt;
  });
  return { in: inc, out: out, left: inc - out, count: n };
}
function catTotals(ym, kind) {
  const map = {};
  state.tx.forEach(function (t) {
    if (t.ym !== ym || t.type !== (kind || 'expense')) return;
    map[t.cat_id] = (map[t.cat_id] || 0) + t.amt;
  });
  return Object.keys(map).map(function (id) {
    return { cat_id: id, name: catName(id), total: map[id] };
  }).sort(function (a, b) { return b.total - a.total; });
}
function biggestCat(ym) {
  const arr = catTotals(ym, 'expense');
  return arr.length ? arr[0] : null;
}
function biggestTx(ym) {
  const arr = state.tx.filter(function (t) { return t.ym === ym && t.type === 'expense'; })
    .sort(function (a, b) { return b.amt - a.amt; });
  return arr.length ? arr[0] : null;
}
/* متوسط ونطاق الحركة في نفس الفئة لآخر 90 يوم — أساس تحذير «المبلغ كبير أوي» */
function usualStats(type, cat_id, dateStr) {
  const base = dateStr && isDateStr(dateStr) ? dateStr : todayStr();
  const from = new Date(base + 'T00:00:00'); from.setDate(from.getDate() - 90);
  const fromStr = from.getFullYear() + '-' + pad2(from.getMonth() + 1) + '-' + pad2(from.getDate());
  const rows = state.tx.filter(function (t) {
    return t.type === type && t.cat_id === cat_id && t.date >= fromStr && t.date <= base;
  });
  const sum = rows.reduce(function (a, t) { return a + t.amt; }, 0);
  return { n: rows.length, avg: rows.length ? Math.round(sum / rows.length) : 0, catName: catName(cat_id) };
}
async function saveTx(rec) {
  await dbPut('tx', rec);
  const i = state.tx.findIndex(function (t) { return t.id === rec.id; });
  if (i >= 0) state.tx[i] = rec; else state.tx.push(rec);
}
async function deleteTx(id) {
  await dbDel('tx', id);
  state.tx = state.tx.filter(function (t) { return t.id !== id; });
}

/* ---------- الفواتير والأقساط ---------- */
function billDueDate(bill, ym) {
  return ym + '-' + pad2(clampDay(ym, bill.due_day));
}
/* الفاتورة بتتحسب في الشهر لو متكررة، أو لو الشهر هو شهر بدايتها */
function billActiveIn(bill, ym) {
  if (bill.recurring === false) return (bill.start_month || ym) === ym;
  return true;
}
function billState(bill, ym, today) {
  const t = today || todayStr();
  const due = billDueDate(bill, ym);
  const paidMap = bill.paid || {};
  if (paidMap[ym]) return { state: 'paid', due: due };
  if (ym < t.slice(0, 7)) return { state: 'overdue', due: due };
  if (ym > t.slice(0, 7)) return { state: 'later', due: due };
  if (due < t) return { state: 'overdue', due: due };
  if (dayDiff(due, t) <= 7) return { state: 'soon', due: due };
  return { state: 'later', due: due };
}
function billsForMonth(ym) {
  return state.bills.filter(function (b) { return billActiveIn(b, ym); })
    .map(function (b) {
      const st = billState(b, ym);
      return { bill: b, state: st.state, due: st.due };
    })
    .sort(function (a, b) {
      const rank = { overdue: 0, soon: 1, later: 2, paid: 3 };
      const d = rank[a.state] - rank[b.state];
      return d !== 0 ? d : a.due.localeCompare(b.due);
    });
}
function billsSummary(ym) {
  const rows = billsForMonth(ym);
  let overdue = 0, dueSum = 0, paidSum = 0, paidN = 0, openN = 0, overdueN = 0;
  rows.forEach(function (r) {
    if (r.state === 'paid') { paidSum += r.bill.amt; paidN++; return; }
    dueSum += r.bill.amt; openN++;
    if (r.state === 'overdue') { overdue += r.bill.amt; overdueN++; }
  });
  return { rows: rows, overdueSum: overdue, dueSum: dueSum, paidSum: paidSum, paidN: paidN, openN: openN, overdueN: overdueN };
}
async function setBillPaid(bill, ym, paid) {
  const b = Object.assign({}, bill);
  b.paid = Object.assign({}, b.paid || {});
  if (paid) b.paid[ym] = true; else delete b.paid[ym];
  b.updated_at = nowIso();
  await dbPut('bills', b);
  const i = state.bills.findIndex(function (x) { return x.id === b.id; });
  if (i >= 0) state.bills[i] = b;
  return b;
}
async function saveBill(rec) {
  await dbPut('bills', rec);
  const i = state.bills.findIndex(function (x) { return x.id === rec.id; });
  if (i >= 0) state.bills[i] = rec; else state.bills.push(rec);
}
async function deleteBill(id) {
  await dbDel('bills', id);
  state.bills = state.bills.filter(function (b) { return b.id !== id; });
}

/* ---------- الجمعية ---------- */
function jamRounds(j) {
  const members = Math.max(1, Number(j.members) || 1);
  const out = [];
  for (let n = 1; n <= members; n++) {
    out.push({
      n: n,
      ym: addMonths(j.start_month, n - 1),
      paid: (j.paid_rounds || []).indexOf(n) >= 0,
      mine: Number(j.my_turn) === n
    });
  }
  return out;
}
function jamStatus(j) {
  const members = Math.max(1, Number(j.members) || 1);
  const total = (Number(j.amt) || 0) * members;
  const paidN = (j.paid_rounds || []).length;
  const paid = (Number(j.amt) || 0) * paidN;
  const myTurnYm = addMonths(j.start_month, Math.max(0, Number(j.my_turn) - 1));
  const monthsToTurn = (function () {
    const a = myTurnYm.split('-').map(Number), b = ymNow().split('-').map(Number);
    return (a[0] - b[0]) * 12 + (a[1] - b[1]);
  })();
  return {
    total: total, paid: paid, remaining: total - paid, paidN: paidN,
    members: members, myTurnYm: myTurnYm, monthsToTurn: monthsToTurn
  };
}
async function saveJam(rec) {
  await dbPut('jam', rec);
  const i = state.jam.findIndex(function (x) { return x.id === rec.id; });
  if (i >= 0) state.jam[i] = rec; else state.jam.push(rec);
}
async function deleteJam(id) {
  await dbDel('jam', id);
  state.jam = state.jam.filter(function (j) { return j.id !== id; });
}
async function toggleRound(j, n) {
  const rec = Object.assign({}, j);
  const paid = (rec.paid_rounds || []).slice();
  const i = paid.indexOf(n);
  if (i >= 0) paid.splice(i, 1); else paid.push(n);
  rec.paid_rounds = paid.sort(function (a, b) { return a - b; });
  rec.updated_at = nowIso();
  await dbPut('jam', rec);
  const k = state.jam.findIndex(function (x) { return x.id === rec.id; });
  if (k >= 0) state.jam[k] = rec;
  return rec;
}

/* ---------- الحلول ---------- */
function solFiltered(status) {
  let rows = state.sol.slice();
  if (status && status !== 'all') rows = rows.filter(function (s) { return s.status === status; });
  return rows.sort(function (a, b) {
    return (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || '');
  });
}
function solCounts() {
  const c = { idea: 0, working: 0, done: 0, all: state.sol.length };
  state.sol.forEach(function (s) { if (c[s.status] != null) c[s.status]++; });
  return c;
}
async function saveSol(rec) {
  await dbPut('sol', rec);
  const i = state.sol.findIndex(function (x) { return x.id === rec.id; });
  if (i >= 0) state.sol[i] = rec; else state.sol.push(rec);
}
async function deleteSol(id) {
  await dbDel('sol', id);
  state.sol = state.sol.filter(function (s) { return s.id !== id; });
}

/* ---------- الفئات: إضافة/تعديل/حذف ---------- */
async function saveCat(rec) {
  await dbPut('cats', rec);
  const i = state.cats.findIndex(function (c) { return c.id === rec.id; });
  if (i >= 0) state.cats[i] = rec; else state.cats.push(rec);
}
async function deleteCat(id) {
  await dbDel('cats', id);
  state.cats = state.cats.filter(function (c) { return c.id !== id; });
}
