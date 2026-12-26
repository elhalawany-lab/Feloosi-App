/* فلوسي — نماذج الإدخال. التحقق: يمنع المستحيل، ويحذّر من المشكوك فيه، وبقول السبب بالعربي. */
'use strict';

function moneyHintLive(box, inputSel, hintSel) {
  const inp = $(inputSel, box), hint = $(hintSel, box);
  if (!inp || !hint) return;
  const upd = function () {
    const p = parseMoney(inp.value);
    if (p.empty) { hint.textContent = S.amount_hint; hint.style.color = ''; return; }
    if (!p.ok) { hint.textContent = S.bad_number; hint.style.color = 'var(--bad)'; return; }
    hint.textContent = '= ' + fmtMoneyCur(p.cents) + (p.extraDecimals ? ' (هيتقرّب لأقرب قرشين)' : '');
    hint.style.color = '';
  };
  inp.addEventListener('input', upd);
  upd();
}

/* ---------- حركة: مصروف أو دخل ---------- */
function txForm(existing, presetType, preset) {
  const pre = (presetType && typeof presetType === 'object') ? presetType : (preset || {});
  const e = existing || pre;
  let type = e.type || (typeof presetType === 'string' ? presetType : 'expense');
  const box = openModal(`
    <h3>${existing ? (type === 'income' ? S.income : S.expense) + ' — ' + S.edit : (type === 'income' ? 'دخل جديد' : 'مصروف جديد')}</h3>
    <div class="seg" id="txSeg">
      <button type="button" data-v="expense" class="${type === 'expense' ? 'on' : ''}">${S.expense}</button>
      <button type="button" data-v="income" class="${type === 'income' ? 'on' : ''}">${S.income}</button>
    </div>
    <label for="txAmt">${S.amount} <span class="req">*</span></label>
    <input id="txAmt" inputmode="decimal" autocomplete="off" dir="ltr" placeholder="0.00" value="${e.amt != null ? fmtMoney(e.amt) : ''}">
    <div class="hint" id="txAmtHint">${S.amount_hint}</div>
    <label for="txCat">${S.category} <span class="req">*</span></label>
    <select id="txCat"></select>
    <button class="btn ghost small" type="button" id="txNewCat">＋ ${S.new_cat}</button>
    <div class="grid2">
      <div><label for="txDate">${S.date} <span class="req">*</span></label><input id="txDate" type="date" value="${e.date || todayStr()}"></div>
      <div><label for="txNote">${S.note}</label><input id="txNote" value="${esc(e.note || '')}" maxlength="120"></div>
    </div>
    <div class="row-actions">
      <button class="btn" id="txSave">${S.save}</button>
      ${existing ? '<button class="btn danger" id="txDel">' + S.del + '</button>' : ''}
      <button class="btn sec" id="txCancel">${S.cancel}</button>
    </div>
  `);
  const fillCats = function (selectId) {
    const sel = $('#txCat', box);
    const list = catsOf(type);
    sel.innerHTML = list.map(function (c) {
      return `<option value="${c.id}"${(selectId ? c.id === selectId : c.id === e.cat_id) ? ' selected' : ''}>${esc(c.name)}</option>`;
    }).join('');
  };
  fillCats();
  $$('#txSeg button', box).forEach(function (b) {
    b.onclick = function () {
      type = b.dataset.v;
      $$('#txSeg button', box).forEach(function (x) { x.classList.toggle('on', x === b); });
      fillCats();
    };
  });
  $('#txNewCat', box).onclick = function () {
    catForm(null, type, function (c) { fillCats(c.id); });
  };
  moneyHintLive(box, '#txAmt', '#txAmtHint');
  $('#txCancel', box).onclick = closeModal;
  if (existing) {
    $('#txDel', box).onclick = async function () {
      if (!(await confirmDialog({ title: S.confirm, body: esc(S.del_tx_confirm), danger: true, okText: S.del }))) return;
      await deleteTx(existing.id); closeModal(); toast(S.deleted); render();
    };
  }
  $('#txSave', box).onclick = function () {
    const draft = {
      type: type,
      amountRaw: $('#txAmt', box).value,
      cat_id: $('#txCat', box).value,
      date: $('#txDate', box).value,
      note: $('#txNote', box).value.trim()
    };
    const stats = draft.cat_id ? usualStats(draft.type, draft.cat_id, draft.date) : null;
    const v = validateTx(draft, stats);
    if (v.block.length) { showErrors(box, v.block); return; }
    const doSave = async function () {
      const rec = existing || { id: uid(), created_at: nowIso() };
      Object.assign(rec, {
        type: type, amt: v.cents, cat_id: draft.cat_id, date: draft.date,
        ym: ymOf(draft.date), note: draft.note, updated_at: nowIso()
      });
      /* لو عدّل حركة المرتب التلقائية بإيده، بقت حركته هو: بنشيل وسم الدورة عشان الحساب ميعدهاش */
      if (existing && rec.kind === 'salary_cycle') { delete rec.kind; delete rec.cycle_key; }
      if (!existing && pre.kind) rec.kind = pre.kind;
      if (!existing && pre.cycle_key) rec.cycle_key = pre.cycle_key;
      await saveTx(rec);
      closeModal(); toast(S.saved); render();
    };
    if (v.warn.length) warnDialog(v.warn, doSave); else doSave();
  };
}

/* ---------- فئة ---------- */
function catForm(existing, presetKind, onSaved) {
  const e = existing || {};
  let kind = e.kind || presetKind || 'expense';
  const box = openModal(`
    <h3>${existing ? S.edit + ' — ' + S.category : S.new_cat}</h3>
    <label for="ctName">${S.cat_name} <span class="req">*</span></label>
    <input id="ctName" value="${esc(e.name || '')}" maxlength="40">
    <label>${S.cat_kind}</label>
    <div class="seg" id="ctSeg">
      <button type="button" data-v="expense" class="${kind === 'expense' ? 'on' : ''}">${S.expense}</button>
      <button type="button" data-v="income" class="${kind === 'income' ? 'on' : ''}">${S.income}</button>
    </div>
    <div class="row-actions">
      <button class="btn" id="ctSave">${S.save}</button>
      <button class="btn sec" id="ctCancel">${S.cancel}</button>
    </div>
  `);
  $$('#ctSeg button', box).forEach(function (b) {
    b.onclick = function () {
      kind = b.dataset.v;
      $$('#ctSeg button', box).forEach(function (x) { x.classList.toggle('on', x === b); });
    };
  });
  $('#ctCancel', box).onclick = closeModal;
  $('#ctSave', box).onclick = async function () {
    const name = $('#ctName', box).value.trim();
    if (!name) { showErrors(box, [S.v_name_empty]); return; }
    const dup = state.cats.find(function (c) { return c.kind === kind && c.name.trim() === name && c.id !== e.id; });
    if (dup) { showErrors(box, ['فيه فئة بنفس الاسم في النوع ده.']); return; }
    const rec = existing || { id: uid(), builtin: false, created_at: nowIso(), ord: 99 };
    Object.assign(rec, { name: name, kind: kind, updated_at: nowIso() });
    await saveCat(rec);
    closeModal(); toast(S.saved);
    if (onSaved) onSaved(rec); else render();
  };
}

/* ---------- فاتورة / قسط ---------- */
function billForm(existing) {
  const e = existing || {};
  const box = openModal(`
    <h3>${existing ? S.edit_bill : S.new_bill}</h3>
    <label for="blName">${S.bill_name} <span class="req">*</span></label>
    <input id="blName" value="${esc(e.name || '')}" maxlength="60" placeholder="كهربا، نت، قسط تلفزيون...">
    <label for="blAmt">${S.amount} <span class="req">*</span></label>
    <input id="blAmt" inputmode="decimal" autocomplete="off" dir="ltr" placeholder="0.00" value="${e.amt != null ? fmtMoney(e.amt) : ''}">
    <div class="hint" id="blAmtHint">${S.amount_hint}</div>
    <div class="grid2">
      <div><label for="blDay">${S.due_day} <span class="req">*</span></label>
        <input id="blDay" inputmode="numeric" dir="ltr" value="${e.due_day || 1}"></div>
      <div><label for="blCat">${S.category}</label><select id="blCat"></select></div>
    </div>
    <label for="blNote">${S.note}</label>
    <input id="blNote" value="${esc(e.note || '')}" maxlength="120">
    <label style="display:flex;align-items:center;gap:8px;margin-top:14px">
      <input type="checkbox" id="blRec" style="width:auto" ${e.recurring === false ? '' : 'checked'}> ${S.recurring}
    </label>
    <div class="row-actions">
      <button class="btn" id="blSave">${S.save}</button>
      ${existing ? '<button class="btn danger" id="blDel">' + S.del + '</button>' : ''}
      <button class="btn sec" id="blCancel">${S.cancel}</button>
    </div>
  `);
  const cats = catsOf('expense');
  $('#blCat', box).innerHTML = '<option value="">' + S.none + '</option>' + cats.map(function (c) {
    return `<option value="${c.id}"${c.id === e.cat_id ? ' selected' : ''}>${esc(c.name)}</option>`;
  }).join('');
  moneyHintLive(box, '#blAmt', '#blAmtHint');
  $('#blCancel', box).onclick = closeModal;
  if (existing) {
    $('#blDel', box).onclick = async function () {
      if (!(await confirmDialog({ title: S.confirm, body: esc(T('del_bill_confirm', { n: existing.name })), danger: true, okText: S.del }))) return;
      await deleteBill(existing.id); closeModal(); toast(S.deleted); render();
    };
  }
  $('#blSave', box).onclick = function () {
    const draft = {
      name: $('#blName', box).value.trim(),
      amountRaw: $('#blAmt', box).value,
      due_day: $('#blDay', box).value
    };
    const v = validateBillDraft(draft);
    if (v.block.length) { showErrors(box, v.block); return; }
    const doSave = async function () {
      const rec = existing || { id: uid(), created_at: nowIso(), paid: {}, start_month: ymNow() };
      Object.assign(rec, {
        name: draft.name, amt: v.cents,
        due_day: Number(normDigits(draft.due_day)),
        cat_id: $('#blCat', box).value || null,
        note: $('#blNote', box).value.trim(),
        recurring: $('#blRec', box).checked,
        updated_at: nowIso()
      });
      await saveBill(rec);
      closeModal(); toast(S.saved); render();
    };
    if (v.warn.length) warnDialog(v.warn, doSave); else doSave();
  };
}

/* ---------- جمعية ---------- */
function jamForm(existing) {
  const e = existing || {};
  const box = openModal(`
    <h3>${existing ? S.jam_edit : S.jam_new}</h3>
    <label for="jmName">${S.jam_name} <span class="req">*</span></label>
    <input id="jmName" value="${esc(e.name || '')}" maxlength="60" placeholder="جمعية الشغل، جمعية العيلة...">
    <label for="jmAmt">${S.jam_monthly} <span class="req">*</span></label>
    <input id="jmAmt" inputmode="decimal" autocomplete="off" dir="ltr" placeholder="0.00" value="${e.amt != null ? fmtMoney(e.amt) : ''}">
    <div class="hint" id="jmAmtHint">${S.amount_hint}</div>
    <div class="grid2">
      <div><label for="jmMembers">${S.jam_members} <span class="req">*</span></label>
        <input id="jmMembers" inputmode="numeric" dir="ltr" value="${e.members || ''}"></div>
      <div><label for="jmTurn">${S.jam_turn} <span class="req">*</span></label>
        <input id="jmTurn" inputmode="numeric" dir="ltr" value="${e.my_turn || 1}"></div>
    </div>
    <label for="jmStart">${S.jam_start} <span class="req">*</span></label>
    <input id="jmStart" type="month" value="${e.start_month || ymNow()}">
    <label for="jmNote">${S.note}</label>
    <input id="jmNote" value="${esc(e.note || '')}" maxlength="120">
    <div class="row-actions">
      <button class="btn" id="jmSave">${S.save}</button>
      ${existing ? '<button class="btn danger" id="jmDel">' + S.del + '</button>' : ''}
      <button class="btn sec" id="jmCancel">${S.cancel}</button>
    </div>
  `);
  moneyHintLive(box, '#jmAmt', '#jmAmtHint');
  $('#jmCancel', box).onclick = closeModal;
  if (existing) {
    $('#jmDel', box).onclick = async function () {
      if (!(await confirmDialog({ title: S.confirm, body: esc(T('del_jam_confirm', { n: existing.name })), danger: true, okText: S.del }))) return;
      await deleteJam(existing.id); closeModal(); toast(S.deleted); render();
    };
  }
  $('#jmSave', box).onclick = function () {
    const draft = {
      name: $('#jmName', box).value.trim(),
      amountRaw: $('#jmAmt', box).value,
      members: $('#jmMembers', box).value,
      my_turn: $('#jmTurn', box).value,
      start_month: $('#jmStart', box).value
    };
    const v = validateJamDraft(draft);
    if (v.block.length) { showErrors(box, v.block); return; }
    const doSave = async function () {
      const rec = existing || { id: uid(), created_at: nowIso(), paid_rounds: [] };
      Object.assign(rec, {
        name: draft.name, amt: v.cents, members: v.members, my_turn: v.turn,
        start_month: draft.start_month, note: $('#jmNote', box).value.trim(),
        updated_at: nowIso()
      });
      await saveJam(rec);
      closeModal(); toast(S.saved); render();
    };
    if (v.warn.length) warnDialog(v.warn, doSave); else doSave();
  };
}

/* ---------- حل ---------- */
function solForm(existing) {
  const e = existing || {};
  const box = openModal(`
    <h3>${existing ? S.sol_edit : S.sol_new}</h3>
    <label for="slTitle">${S.sol_head} <span class="req">*</span></label>
    <input id="slTitle" value="${esc(e.title || '')}" maxlength="90">
    <label for="slDetails">${S.sol_details}</label>
    <textarea id="slDetails" maxlength="4000">${esc(e.details || '')}</textarea>
    <div class="grid2">
      <div><label for="slAmt">${S.sol_amount} ${S.optional}</label>
        <input id="slAmt" inputmode="decimal" autocomplete="off" dir="ltr" placeholder="0.00" value="${e.amt != null ? fmtMoney(e.amt) : ''}"></div>
      <div><label for="slStatus">${S.sol_status}</label>
        <select id="slStatus">
          <option value="idea"${e.status === 'idea' || !e.status ? ' selected' : ''}>${S.sol_st_idea}</option>
          <option value="working"${e.status === 'working' ? ' selected' : ''}>${S.sol_st_working}</option>
          <option value="done"${e.status === 'done' ? ' selected' : ''}>${S.sol_st_done}</option>
        </select></div>
    </div>
    <div class="hint">${S.sol_amount_hint}</div>
    <div class="row-actions">
      <button class="btn" id="slSave">${S.save}</button>
      ${existing ? '<button class="btn danger" id="slDel">' + S.del + '</button>' : ''}
      <button class="btn sec" id="slCancel">${S.cancel}</button>
    </div>
  `);
  $('#slCancel', box).onclick = closeModal;
  if (existing) {
    $('#slDel', box).onclick = async function () {
      if (!(await confirmDialog({ title: S.confirm, body: esc(T('del_sol_confirm', { n: existing.title })), danger: true, okText: S.del }))) return;
      await deleteSol(existing.id); closeModal(); toast(S.deleted); render();
    };
  }
  $('#slSave', box).onclick = function () {
    const draft = {
      title: $('#slTitle', box).value.trim(),
      details: $('#slDetails', box).value.trim(),
      amountRaw: $('#slAmt', box).value,
      status: $('#slStatus', box).value
    };
    const v = validateSolDraft(draft);
    if (v.block.length) { showErrors(box, v.block); return; }
    const doSave = async function () {
      const rec = existing || { id: uid(), created_at: nowIso() };
      Object.assign(rec, {
        title: draft.title, details: draft.details,
        amt: v.cents, status: draft.status, updated_at: nowIso()
      });
      await saveSol(rec);
      closeModal(); toast(S.saved); render();
    };
    if (v.warn.length) warnDialog(v.warn, doSave); else doSave();
  };
}
