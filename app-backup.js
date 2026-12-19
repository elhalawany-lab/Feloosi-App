/* فلوسي — نسخة احتياطية واستيراد. الملف بيتفحص بالكامل قبل أي كتابة، والكتابة في معاملة واحدة. */
'use strict';

function buildPayload() {
  return {
    app: 'feloosi',
    schema: SCHEMA,
    exported_at: nowIso(),
    counts: {
      tx: state.tx.length, cats: state.cats.length, bills: state.bills.length,
      jam: state.jam.length, sol: state.sol.length
    },
    data: {
      tx: state.tx, cats: state.cats, bills: state.bills, jam: state.jam, sol: state.sol
    }
  };
}
function exportJSON() {
  const p = buildPayload();
  download('feloosi-backup-' + stamp() + '.json', JSON.stringify(p, null, 2));
  toast(S.export_done);
}
function csvCell(v) {
  const s = String(v == null ? '' : v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function exportCSV() {
  const rows = state.tx.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
  const head = [S.date, S.type, S.amount, S.category, S.note];
  const lines = [head.map(csvCell).join(',')];
  rows.forEach(function (t) {
    lines.push([
      t.date,
      t.type === 'income' ? S.income : S.expense,
      (t.amt / 100).toFixed(2),
      catName(t.cat_id),
      t.note || ''
    ].map(csvCell).join(','));
  });
  /* BOM عشان إكسل يفتح العربي صح */
  download('feloosi-transactions-' + stamp() + '.csv', '\ufeff' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  toast(S.csv_done);
}

/* فحص كامل قبل أي كتابة */
function validatePayload(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, error: S.import_bad_shape };
  if (o.app !== 'feloosi') return { ok: false, error: S.import_bad_shape };
  if (o.schema != null && Number(o.schema) > SCHEMA) return { ok: false, error: 'النسخة دي أحدث من التطبيق. حدّث التطبيق الأول.' };
  const d = o.data;
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, error: S.import_bad_shape };
  const out = {};
  const keys = ['tx', 'cats', 'bills', 'jam', 'sol'];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i], a = d[k];
    if (a == null) { out[k] = []; continue; }
    if (!Array.isArray(a)) return { ok: false, error: S.import_bad_shape };
    out[k] = a;
  }
  let bad = 0, ex = '';
  out.tx.forEach(function (t) {
    const okRow = t && typeof t.id === 'string' && t.id &&
      typeof t.amt === 'number' && isFinite(t.amt) && t.amt >= 0 &&
      (t.type === 'expense' || t.type === 'income') && isDateStr(String(t.date || ''));
    if (!okRow) { bad++; if (!ex) ex = 'حركة بتاريخ ' + String((t && t.date) || '؟'); }
  });
  out.cats.forEach(function (c) {
    if (!c || typeof c.id !== 'string' || typeof c.name !== 'string' || !c.name.trim() ||
      (c.kind !== 'expense' && c.kind !== 'income')) { bad++; if (!ex) ex = 'فئة'; }
  });
  out.bills.forEach(function (b) {
    if (!b || typeof b.id !== 'string' || typeof b.name !== 'string' ||
      typeof b.amt !== 'number' || !isFinite(b.amt)) { bad++; if (!ex) ex = 'فاتورة'; }
  });
  out.jam.forEach(function (j) {
    if (!j || typeof j.id !== 'string' || typeof j.amt !== 'number' ||
      typeof j.members !== 'number' || !/^\d{4}-\d{2}$/.test(String(j.start_month || ''))) { bad++; if (!ex) ex = 'جمعية'; }
  });
  out.sol.forEach(function (s) {
    if (!s || typeof s.id !== 'string' || typeof s.title !== 'string' || !s.title.trim()) { bad++; if (!ex) ex = 'حل'; }
  });
  if (bad) return { ok: false, error: T('import_bad_item', { n: bad, ex: ex || '—' }) };
  out.tx = out.tx.map(function (t) { return Object.assign({}, t, { ym: ymOf(t.date) }); });
  const dates = out.tx.map(function (t) { return t.date; }).sort();
  const counts = { tx: out.tx.length, cats: out.cats.length, bills: out.bills.length, jam: out.jam.length, sol: out.sol.length };
  if (!counts.tx && !counts.cats && !counts.bills && !counts.jam && !counts.sol) return { ok: false, error: S.import_empty };
  return {
    ok: true, data: out, counts: counts,
    range: dates.length ? [dates[0], dates[dates.length - 1]] : null,
    exported_at: o.exported_at || null
  };
}

function readImportFile(file) {
  return new Promise(function (res) {
    const r = new FileReader();
    r.onerror = function () { res({ ok: false, error: S.import_read_err }); };
    r.onload = function () {
      let obj;
      try { obj = JSON.parse(String(r.result || '')); }
      catch (e) { return res({ ok: false, error: S.import_bad_json }); }
      res(validatePayload(obj));
    };
    r.readAsText(file, 'utf-8');
  });
}

async function applyImport(mode) {
  const payload = ui.importData;
  if (!payload) return;
  const before = { tx: state.tx.length, cats: state.cats.length, bills: state.bills.length, jam: state.jam.length, sol: state.sol.length };
  try {
    if (mode === 'replace') await dbReplaceAll(payload.data);
    else await dbMergeAll(payload.data);
  } catch (err) {
    toast('حصلت مشكلة في الكتابة — بياناتك زي ما هي');
    return;
  }
  await loadAll();
  const after = { tx: state.tx.length, cats: state.cats.length, bills: state.bills.length, jam: state.jam.length, sol: state.sol.length };
  ui.importData = null;
  if (mode === 'replace') {
    const same = after.tx === payload.counts.tx && after.cats === payload.counts.cats &&
      after.bills === payload.counts.bills && after.jam === payload.counts.jam && after.sol === payload.counts.sol;
    if (!same) { toast('في فرق بين الملف واللي اتخزن — راجع البيانات'); }
    else { toast(T('import_ok_replace', { a: after.tx, c: after.cats })); }
  } else {
    toast(T('import_ok_merge', { a: Math.max(0, after.tx - before.tx), b: payload.counts.tx - Math.max(0, after.tx - before.tx) }));
  }
  render();
}
