/* فلوسي — التشغيل: التنقل، الأحداث، المظهر، الأوفلاين */
'use strict';

/* دوسة مطوّلة على يوم في المرتب = تسجيل إضافي له اليوم ده */
let lpFired = false;
function bindSalaryLongPress() {
  const mainEl = document.getElementById('main');
  let timer = null;
  const clear = function () { if (timer) { clearTimeout(timer); timer = null; } };
  mainEl.addEventListener('pointerdown', function (e) {
    const cell = e.target && e.target.closest ? e.target.closest('[data-act="sal-day"]') : null;
    if (!cell || cell.disabled) return;
    clear();
    timer = setTimeout(function () {
      timer = null;
      lpFired = true;
      otForm(cell.dataset.date);
    }, 500);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { mainEl.addEventListener(ev, clear); });
  mainEl.addEventListener('scroll', clear, true);
}

function onMainClick(e) {
  const navBtn = e.target.closest('[data-nav]');
  if (navBtn) {
    ui.route = navBtn.dataset.nav;
    if (ui.route === 'month' || ui.route === 'bills' || ui.route === 'report') ui.month = ui.month || ymNow();
    render();
    return;
  }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const id = el.dataset.id;
  switch (act) {
    case 'add-expense': txForm(null, 'expense'); break;
    case 'add-income': txForm(null, 'income'); break;
    case 'go': ui.route = el.dataset.route; render(); break;
    case 'month-prev': ui.month = addMonths(ui.month, -1); render(); break;
    case 'month-next': ui.month = addMonths(ui.month, 1); render(); break;
    case 'tx-open': {
      const t = state.tx.find(function (x) { return x.id === id; });
      if (t) txForm(t);
      break;
    }
    case 'add-bill': billForm(null); break;
    case 'bill-open': {
      const b = state.bills.find(function (x) { return x.id === id; });
      if (b) billForm(b);
      break;
    }
    case 'bill-paid': {
      const b = state.bills.find(function (x) { return x.id === id; });
      if (!b) break;
      const st = billState(b, ui.month);
      setBillPaid(b, ui.month, st.state !== 'paid').then(function () {
        toast(st.state !== 'paid' ? S.bill_paid_toast : S.bill_unpaid_toast);
        render();
      });
      break;
    }
    case 'add-jam': jamForm(null); break;
    case 'jam-open': {
      const j = state.jam.find(function (x) { return x.id === id; });
      if (j) jamForm(j);
      break;
    }
    case 'round-toggle': {
      const j = state.jam.find(function (x) { return x.id === id; });
      if (!j) break;
      const n = Number(el.dataset.n);
      const wasPaid = (j.paid_rounds || []).indexOf(n) >= 0;
      toggleRound(j, n).then(function () {
        toast(wasPaid ? S.jam_round_unpaid : S.jam_round_paid);
        render();
      });
      break;
    }
    case 'add-sol': solForm(null); break;
    case 'sol-open': {
      const s = state.sol.find(function (x) { return x.id === id; });
      if (s) solForm(s);
      break;
    }
    case 'sol-filter': ui.solFilter = el.dataset.v; render(); break;
    case 'add-cat': catForm(null, el.dataset.kind); break;
    case 'cat-open': {
      const c = state.cats.find(function (x) { return x.id === id; });
      if (!c) break;
      const used = catUsage(c.id);
      if (used) { toast(T('cat_used', { n: used })); }
      catForm(c);
      break;
    }
    case 'theme': toggleTheme(); render(); break;
    case 'about': showAbout(); break;
    case 'go-salary': ui.route = 'salary'; render(); break;
    case 'sal-settings': salarySettingsForm(); break;
    case 'mgr-settings': mgrForm(); break;
    case 'ai-settings': aiForm(); break;
    case 'ai-run': aiRun(); break;
    case 'sal-ot-add': otForm(); break;
    case 'sal-cyc-prev': ui.salSel = cycleShift(cycleByKey(ui.salSel).key, -1); render(); break;
    case 'sal-cyc-next': ui.salSel = cycleShift(cycleByKey(ui.salSel).key, 1); render(); break;
    case 'sal-cyc-today': {
      ui.salSel = null;
      render();
      const tc = document.querySelector('.dcell.today');
      if (tc && tc.scrollIntoView) tc.scrollIntoView({ block: 'center' });
      break;
    }
    case 'sal-day': {
      /* الدوسة الطويلة بتفتح الإضافي، مش بتحوّل اليوم */
      if (lpFired) { lpFired = false; break; }
      const cyc = cycleByKey(ui.salSel);
      const dt = el.dataset.date;
      if (!isDateStr(dt)) break;
      const att = attOf(cyc.key);
      const i = att.absent.indexOf(dt);
      if (i >= 0) att.absent.splice(i, 1); else att.absent.push(dt);
      setAtt(cyc.key, { absent: att.absent }).then(async function () {
        toast(i >= 0 ? S.sal_saved : S.sal_absent + ': ' + dateLabel(dt));
        await syncCycle(cyc, true);
        try { await syncSalaryIncome(); } catch (e) {}
        render();
      });
      break;
    }
    case 'sal-ot-del': {
      const cyc = cycleByKey(ui.salSel);
      const dt = el.dataset.date;
      const att = attOf(cyc.key);
      delete att.ot[dt];
      setAtt(cyc.key, { ot: att.ot }).then(async function () {
        await syncCycle(cyc, true);
        try { await syncSalaryIncome(); } catch (e) {}
        render();
      });
      break;
    }
    case 'sal-record': {
      const cyc = cycleByKey(ui.salSel);
      const st = cycleStats(cyc);
      if (!st.total) { toast(S.sal_ot_none); break; }
      const cat = (catsOf('income').find(function (c) { return c.name === S.sal_cat; }) || catsOf('income')[0] || {}).id;
      /* المبلغ = المستحق الفعلي (أيام الحضور + الإضافي)، ومتوسم إنه دفعة دورة عشان ميتحسبش أساس شهري */
      txForm(null, 'income', {
        type: 'income', amt: st.total, cat_id: cat, date: cyc.payday,
        note: cyc.label + ' — ' + dateLabel(cyc.start) + ' ← ' + dateLabel(cyc.end) +
          ' — ' + st.present + ' يوم حضور' + (st.otHours ? ' + ' + st.otHours + ' ساعة إضافي' : ''),
        kind: 'salary_cycle', cycle_key: cyc.key
      });
      break;
    }
    case 'export-json': exportJSON(); break;
    case 'export-csv': exportCSV(); break;
    case 'import-pick': {
      const f = document.getElementById('importFile');
      if (f) f.click();
      break;
    }
    case 'import-cancel': ui.importData = null; render(); break;
    case 'import-merge': applyImport('merge'); break;
    case 'import-replace': {
      confirmDialog({
        title: S.import_replace,
        body: S.import_replace_hint,
        danger: true,
        okText: S.import_replace
      }).then(function (yes) { if (yes) applyImport('replace'); });
      break;
    }
  }
}

function showAbout() {
  const box = openModal(
    '<h3>' + S.app + '</h3>' +
    '<div class="note">' + S.sub + ' — ' + S.data_on_device + '</div>' +
    '<div class="note sm" style="margin-top:10px">' + S.version + ' ' + esc(APP_VERSION) + '</div>' +
    '<div class="note sm" style="margin-top:10px">التطبيق بيسجّل ويلخّص بس: مفيش نصايح مالية، ولا حسابات فوائد، ولا ربط بنوك.</div>' +
    '<div class="row-actions"><button class="btn" id="abOk">' + S.ok + '</button></div>'
  );
  box.querySelector('#abOk').onclick = closeModal;
}

function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('feloosi.theme', t); } catch (e) {}
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#0f1020' : '#4f46e5');
}
function toggleTheme() {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
}

async function boot() {
  let t = 'light';
  try { t = localStorage.getItem('feloosi.theme') || 'light'; } catch (e) {}
  applyTheme(t);
  document.getElementById('themeBtn').addEventListener('click', function () { toggleTheme(); render(); });
  const upd = document.getElementById('updBtn');
  if (upd) upd.addEventListener('click', checkForUpdate);
  const pill = document.getElementById('verPill');
  if (pill) pill.textContent = 'v' + APP_VERSION;
  /* على مستوى الصفحة كلها: أزرار الشريط السفلي بره #main، ولو سمعنا على #main بس التبويبات مش هتفتح */
  document.addEventListener('click', onMainClick);
  bindSalaryLongPress();
  document.getElementById('main').addEventListener('change', function (e) {
    if (e.target && e.target.id === 'importFile') {
      const f = e.target.files && e.target.files[0];
      if (!f) { toast(S.import_no_file); return; }
      readImportFile(f).then(function (res) {
        if (!res.ok) { toast(res.error || S.import_bad_shape); return; }
        ui.importData = res;
        render();
      });
    }
  });
  try {
    await loadAll();
    try { await syncSalaryIncome(); } catch (e) {}
  } catch (err) {
    document.getElementById('main').innerHTML =
      '<div class="card"><div class="msg bad">مش قادر أفتح قاعدة البيانات على الجهاز. جرّب تقفل التطبيق وتفتحه تاني.</div></div>';
    return;
  }
  render();
  silentVersionCheck();
  /* التسجيل من غير انتظار حدث load: boot بيشتغل بعد DOMContentLoaded، وload ممكن يكون فات */
  if ('serviceWorker' in navigator) {
    try {
      /* لو الـservice worker الجديد خد السيطرة، نعمل reload مرة واحدة بس عشان الصفحة تبقى على آخر ملفات */
      if (navigator.serviceWorker.controller) {
        let reloadedOnce = false;
        navigator.serviceWorker.addEventListener('controllerchange', function () {
          if (reloadedOnce) return;
          reloadedOnce = true;
          location.reload();
        });
      }
      navigator.serviceWorker.register('sw.js').catch(function () {});
    } catch (e) {}
  }
}
document.addEventListener('DOMContentLoaded', boot);
