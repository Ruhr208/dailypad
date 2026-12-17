/* 업무관리 : 표 / 진행상황(보드) / 완료 + 사이드 보기 */
'use strict';
(() => {
  const { h, U } = App;
  const T = App.Tasks = {};
  const KIND_LABEL = { status: '상태', priority: '우선순위', effort: '노력수준' };

  T.opts = (kind) => App.db.taskOptions[kind];
  T.opt = (kind, id) => T.opts(kind).find(o => o.id === id);
  T.isDone = (t) => { const o = T.opt('status', t.statusId); return !!(o && o.done); };
  T.touch = (t) => { t.updatedAt = Date.now(); };
  T.firstOpenStatus = () => (T.opts('status').find(o => !o.done) || T.opts('status')[0] || {}).id;
  T.create = (extra = {}) => {
    const t = { id: U.uid(), star: false, name: '', statusId: T.firstOpenStatus(), periodStart: '', periodEnd: '', due: '', priorityId: '', effortId: '', desc: '', notes: [''], body: '', progress: [], attachments: [], createdAt: Date.now(), updatedAt: Date.now(), ...extra };
    App.db.tasks.push(t); App.save(); return t;
  };
  // 삭제되는 업무를 가리키던 @링크를 모든 데이터에서 '@업무명' 일반 텍스트로 바꿔 보존
  T.unlinkMentions = (ids) => {
    const names = {}; ids.forEach(id => { const t = App.db.tasks.find(x => x.id === id); names[id] = (t && t.name) || '제목 없음'; });
    const re = /⟦t:([^⟧]+)⟧/g;
    const walk = (o, depth) => {
      if (!o || typeof o !== 'object' || depth > 12) return;
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (typeof v === 'string') { if (v.indexOf('⟦t:') >= 0) o[k] = v.replace(re, (m, id) => names[id] != null ? '@' + names[id] : m); }
        else if (v && typeof v === 'object') walk(v, depth + 1);
      }
    };
    walk(App.db, 0);
  };
  // 여러 건 한 번에 삭제 (확인창 1회)
  T.removeMany = async (list, { confirm = true } = {}) => {
    if (!list.length) return false;
    if (confirm && !(await App.confirm(list.length === 1 ? `'${list[0].name || '제목 없음'}' 업무를 삭제할까요?\n첨부파일도 함께 삭제됩니다.` : `선택한 업무 ${list.length}건을 삭제할까요?\n첨부파일도 함께 삭제됩니다.`, { danger: true, ok: '삭제' }))) return false;
    const ids = list.map(t => t.id);
    T.unlinkMentions(ids);
    for (const t of list) for (const a of t.attachments || []) window.api.deleteAttach(a.rel);
    App.db.tasks = App.db.tasks.filter(x => !ids.includes(x.id));
    App.save(); if (ids.includes(T.peekId)) T.closePeek(); App.render(); App.toast(list.length > 1 ? `${list.length}건 삭제되었습니다.` : '삭제되었습니다.');
    return true;
  };
  T.remove = (t) => T.removeMany([t]);
  T.dday = (due) => { if (!due) return ''; const n = U.diff(U.today(), due); return n === 0 ? 'D-Day' : n > 0 ? `D-${n}` : `D+${-n}`; };
  // 오늘 해당 업무: 업무기간에 오늘이 포함되거나 마감일이 오늘
  T.todayTasks = (day = U.today()) => App.db.tasks.filter(t => {
    if (T.isDone(t)) return false;
    const s = t.periodStart || t.periodEnd, e = t.periodEnd || t.periodStart;
    return (s && s <= day && day <= e) || t.due === day;
  });
  T.upcoming = (days = 7) => { const t0 = U.today(), t1 = U.addDays(t0, days); return App.db.tasks.filter(t => !T.isDone(t)).map(t => ({ t, d: t.due || t.periodEnd })).filter(x => x.d && x.d >= t0 && x.d <= t1).sort((a, b) => a.d.localeCompare(b.d)); };
  T.overdue = () => App.db.tasks.filter(t => !T.isDone(t) && (t.due || t.periodEnd) && (t.due || t.periodEnd) < U.today());

  // 행 순서 수동 변경 (끌어다 놓기). 정렬이 걸려 있으면 해제하고 수동 순서로 전환
  T.reorderRow = (dragId, targetId) => {
    const arr = App.db.tasks;
    const fi = arr.findIndex(x => x.id === dragId), ti = arr.findIndex(x => x.id === targetId);
    if (fi < 0 || ti < 0 || fi === ti) return;
    const [x] = arr.splice(fi, 1); arr.splice(arr.findIndex(y => y.id === targetId) + (fi < ti ? 1 : 0), 0, x);
    const tab = App.db.taskTabs.find(t => t.id === App.db.settings.taskTab);
    let note = '순서를 변경했습니다.';
    if (tab && (tab.sorts || []).length) { tab.sorts = []; note = '정렬을 해제하고 수동 순서로 변경했습니다.'; }
    App.save(); App.render(); App.toast(note);
  };

  // 카테고리 (작업/공사 등, 사용자 정의)
  T.cats = () => (App.db.taskCats = App.db.taskCats || []);
  T.cat = (id) => T.cats().find(c => c.id === id);
  T.catName = (id) => { const c = T.cat(id); return c ? c.name : ''; };
  T.catPicker = (anchor, t) => {
    const box = h('div', { style: 'width:230px' });
    const draw = () => {
      box.innerHTML = '';
      box.appendChild(h('div', { class: 'pop-label' }, '카테고리'));
      const listEl = h('div', { class: 'opt-list' });
      T.cats().forEach((c) => {
        const colorBtn = h('button', { class: 'btn ghost xs icon', title: '색상', html: App.icon('palette', 'xs') });
        colorBtn.onclick = (e) => { e.stopPropagation(); App.pop(e.currentTarget, App.palette(c.color, (col) => { c.color = col; App.save(); App.closePop(); draw(); App.render(); })); };
        const renBtn = h('button', { class: 'btn ghost xs icon', title: '이름 변경', html: App.icon('edit', 'xs') });
        renBtn.onclick = (e) => { e.stopPropagation(); const nm = h('input', { class: 'input sm', value: c.name }); const q = App.pop(e.currentTarget, h('div', { style: 'padding:4px' }, nm), { onClose: () => { if (nm.value.trim()) { c.name = nm.value.trim(); App.save(); draw(); App.render(); } } }); nm.onkeydown = (ev) => { if (ev.key === 'Enter') q._close(); }; setTimeout(() => nm.focus(), 0); };
        const delBtn = h('button', { class: 'btn ghost xs icon danger', title: '삭제', html: App.icon('trash', 'xs') });
        delBtn.onclick = (e) => { e.stopPropagation(); App.db.taskCats = T.cats().filter(x => x.id !== c.id); App.db.tasks.forEach(x => { if (x.catId === c.id) x.catId = ''; }); App.save(); draw(); App.render(); };
        const chip = h('span', { class: 'chip', style: App.chipStyle(c.color) }, h('span', { class: 'dot', style: `background:${App.color(c.color)}` }), c.name);
        chip.onclick = () => { T.setField(t, 'catId', c.id); p._close(); };
        listEl.appendChild(h('div', { class: 'pop-item opt-item' + (t.catId === c.id ? ' sel' : '') },
          h('span', { class: 'grip', title: '끌어서 순서 변경', html: App.icon('drag', 'xs') }), chip, h('span', { class: 'grow' }), colorBtn, renBtn, delBtn));
      });
      box.appendChild(listEl);
      App.dragSort(listEl, '.opt-item', (from, to) => { const l = T.cats(); const [x] = l.splice(from, 1); l.splice(to, 0, x); App.save(); draw(); App.render(); });
      const add = h('input', { class: 'input sm', placeholder: '+ 새 카테고리 입력 후 Enter', style: 'margin:6px 4px 4px;width:calc(100% - 8px)',
        onkeydown: (e) => { if (e.key === 'Enter' && add.value.trim()) { const used = T.cats().map(x => x.color); const col = App.COLORS.find(c => !used.includes(c.id)) || App.COLORS[0]; const nc = { id: U.uid(), name: add.value.trim(), color: col.id }; T.cats().push(nc); App.save(); draw(); App.render(); setTimeout(() => box.querySelector('input').focus(), 0); } } });
      box.appendChild(add);
      if (t.catId) box.appendChild(h('div', { class: 'pop-item', style: 'color:var(--text-3)', onclick: () => { T.setField(t, 'catId', ''); p._close(); } }, App.ic('x', 'sm'), '선택 해제'));
    };
    draw();
    const p = App.pop(anchor, box);
  };

  const chip = (kind, id, empty = '') => {
    const o = T.opt(kind, id);
    if (!o) return h('span', { class: 'muted small' }, empty);
    return h('span', { class: 'chip', style: App.chipStyle(o.color) }, kind === 'status' ? h('span', { class: 'dot', style: `background:${App.color(o.color)}` }) : null, o.name);
  };
  T.chip = chip;

  // 목록 팝업 (대시보드 숫자 클릭 등)
  T.listPopup = (title, tasks) => {
    const m = App.modal({
      title: `${title} (${tasks.length})`, width: 480,
      body: h('div', null, tasks.length ? tasks.map(t => h('div', { class: 'li', style: 'cursor:pointer', onclick: () => { m.close(); T.openPeek(t.id); } },
        t.star ? h('span', { style: 'color:#e0a400;flex:none', html: App.icon('star', 'sm') }) : null,
        h('div', { style: 'min-width:0;flex:1' }, h('div', { class: 'li-title' }, t.name || '(제목 없음)'), h('div', { class: 'li-sub' }, [T.cat && T.catName ? T.catName(t.catId) : '', (t.periodStart || t.periodEnd) ? U.fmtDate(t.periodStart || t.periodEnd) + (t.periodEnd && t.periodEnd !== t.periodStart ? ' ~ ' + U.fmtDate(t.periodEnd) : '') : (t.due ? '마감 ' + U.fmtDate(t.due) : '')].filter(Boolean).join(' · '))),
        chip('status', t.statusId))) : h('div', { class: 'empty' }, '해당하는 업무가 없습니다.')),
      foot: [h('button', { class: 'btn', onclick: () => m.close() }, '닫기')],
    });
  };

  /* ───── 선택 항목 편집 팝오버 (상태/우선순위/노력수준) ───── */
  T.optionPicker = (anchor, kind, currentId, onPick) => {
    const box = h('div', { style: 'width:250px' });
    let p;
    const draw = () => {
      box.innerHTML = '';
      box.appendChild(h('div', { class: 'pop-label' }, `${KIND_LABEL[kind]} · 끌어서 순서 변경 (위일수록 정렬 시 먼저)`));
      const optList = h('div', { class: 'opt-list' });
      box.appendChild(optList);
      T.opts(kind).forEach((o, i) => {
        optList.appendChild(h('div', { class: 'pop-item opt-item' + (o.id === currentId ? ' sel' : ''), onclick: () => { p._close(); onPick(o.id); } },
          h('span', { class: 'grip', title: '끌어서 순서 변경', html: App.icon('drag', 'xs') }),
          h('span', { class: 'chip', style: App.chipStyle(o.color) }, o.name), o.done ? h('span', { class: 'muted small' }, '완료 처리') : null,
          h('span', { class: 'grow' }),
          h('button', { class: 'btn ghost xs icon', title: '편집', html: App.icon('more', 'xs'), onclick: (e) => { e.stopPropagation(); editOpt(o, i, e.currentTarget); } })));
      });
      App.dragSort(optList, '.opt-item', (from, to) => { const list = T.opts(kind); const [x] = list.splice(from, 1); list.splice(to, 0, x); App.save(); draw(); App.render(); });
      const add = h('input', { class: 'input sm', placeholder: '+ 새 항목 입력 후 Enter', style: 'margin:6px 4px 4px;width:calc(100% - 8px)',
        onkeydown: (e) => { if (e.key === 'Enter' && add.value.trim()) { const used = T.opts(kind).map(x => x.color); const c = App.COLORS.find(c => !used.includes(c.id)) || App.COLORS[0]; T.opts(kind).push({ id: U.uid(), name: add.value.trim(), color: c.id }); App.save(); draw(); App.render(); setTimeout(() => box.querySelector('input').focus(), 0); } } });
      box.appendChild(add);
      if (currentId) box.appendChild(h('div', { class: 'pop-item', style: 'color:var(--text-3)', onclick: () => { p._close(); onPick(''); } }, App.ic('x', 'sm'), '선택 해제'));
    };
    const editOpt = (o, i, btn) => {
      const name = h('input', { class: 'input sm', value: o.name, onkeydown: (e) => { if (e.key === 'Enter') { commit(); } } });
      const commit = () => { if (name.value.trim()) { o.name = name.value.trim(); App.save(); App.render(); } q._close(); };
      const list = T.opts(kind);
      const inner = h('div', { style: 'width:220px;padding:4px' }, name,
        h('div', { class: 'pop-label' }, '배경 색상'), App.palette(o.color, (c) => { o.color = c; App.save(); App.render(); q._close(); }),
        kind === 'status' ? h('label', { class: 'pop-item' }, h('input', { type: 'checkbox', checked: !!o.done, onchange: (e) => { o.done = e.target.checked; App.save(); App.render(); } }), '완료로 처리 (업무완료 탭으로 이동)') : null,
        h('div', { class: 'pop-sep' }),
        h('div', { class: 'pop-item danger', onclick: async () => {
          q._close();
          if (list.length <= 1) { App.toast('항목은 최소 1개가 필요합니다.', 'info'); return; }
          if (await App.confirm(`'${o.name}' 항목을 삭제할까요?\n이 항목을 사용하는 업무는 '비어 있음'이 됩니다.`, { danger: true, ok: '삭제' })) {
            App.db.taskOptions[kind] = list.filter(x => x.id !== o.id);
            const f = kind + 'Id'; App.db.tasks.forEach(t => { if (t[f] === o.id) t[f] = ''; });
            App.save(); App.render();
          }
        } }, App.ic('trash', 'sm'), '삭제'));
      const q = App.pop(btn, inner, { onClose: () => { if (name.value.trim() && name.value.trim() !== o.name) { o.name = name.value.trim(); App.save(); App.render(); } } });
      setTimeout(() => name.focus(), 0);
    };
    draw();
    p = App.pop(anchor, box);
    return p;
  };

  T.setField = (t, field, val, { quiet } = {}) => {
    const wasDone = T.isDone(t);
    t[field] = val; T.touch(t);
    if (field === 'statusId') { if (T.isDone(t) && !wasDone) t.doneAt = Date.now(); else if (!T.isDone(t)) delete t.doneAt; }
    App.save();
    if (field === 'statusId' && !wasDone && T.isDone(t) && !quiet) App.toast('업무완료로 이동했습니다.');
    App.render();
    if (T.peekId === t.id && field !== 'name') T.renderPeek();
  };

  T.periodPicker = (anchor, t, after) => {
    const s = h('input', { class: 'input sm', type: 'date', value: t.periodStart || '' });
    const e = h('input', { class: 'input sm', type: 'date', value: t.periodEnd || '' });
    s.addEventListener('change', () => { if (s.value && (!e.value || e.value < s.value)) e.value = s.value; });
    const apply = () => { t.periodStart = s.value; t.periodEnd = e.value && e.value >= s.value ? e.value : s.value; T.touch(t); App.save(); App.render(); after && after(); };
    const box = h('div', { style: 'padding:8px;width:250px' },
      h('div', { class: 'field' }, h('label', null, '시작일'), s), h('div', { class: 'field' }, h('label', null, '종료일'), e),
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('button', { class: 'link', style: 'color:var(--text-3)', onclick: () => { s.value = ''; e.value = ''; p._close(); } }, '지우기'), h('button', { class: 'btn primary sm', onclick: () => p._close() }, '적용')));
    const p = App.pop(anchor, box, { onClose: apply });
  };
  const periodText = (t) => !t.periodStart && !t.periodEnd ? '' : t.periodStart === t.periodEnd || !t.periodEnd ? U.fmtDate(t.periodStart) : `${U.fmtDate(t.periodStart)} → ${U.fmtDate(t.periodEnd)}`;
  T.periodText = periodText;

  /* ───── 정렬 ───── */
  const COLS = [
    { key: 'star', label: '중요', icon: 'star', min: 44 },
    { key: 'category', label: '카테고리', icon: 'tag', min: 80 },
    { key: 'name', label: '업무명', icon: 'type', min: 120 },
    { key: 'status', label: '상태', icon: 'status', min: 80 },
    { key: 'period', label: '업무기간', icon: 'calendar', min: 120 },
    { key: 'due', label: '마감일', icon: 'flag', min: 90 },
    { key: 'priority', label: '우선순위', icon: 'zap', min: 80 },
    { key: 'updated', label: '업데이트 시간', icon: 'clock', min: 120 },
    { key: 'effort', label: '노력수준', icon: 'chart', min: 80 },
    { key: 'desc', label: '설명', icon: 'text', min: 120 },
  ];
  T.COLS = COLS;
  T.colLabel = (c) => (App.db.taskView.labels || {})[c.key] || c.label;
  T.visibleCols = () => { const v = App.db.taskView; return v.order.map(k => COLS.find(c => c.key === k)).filter(c => c && !v.hidden.includes(c.key)); };
  const rank = (kind, id) => { const i = T.opts(kind).findIndex(o => o.id === id); return i < 0 ? 9999 : i; };
  const sortVal = (t, key) => ({
    star: t.star ? 0 : 1, category: T.catName(t.catId), name: t.name || '', status: rank('status', t.statusId), priority: rank('priority', t.priorityId), effort: rank('effort', t.effortId),
    period: t.periodStart || '9999', due: t.due || '9999', updated: t.updatedAt || 0, desc: t.desc || '',
  }[key]);
  T.sortTasks = (list, sorts = []) => list.slice().sort((a, b) => {
    if (a.star !== b.star) return a.star ? -1 : 1; // 중요는 항상 최상단
    for (const s of sorts) {
      const va = sortVal(a, s.key), vb = sortVal(b, s.key);
      let c = typeof va === 'string' ? va.localeCompare(vb, 'ko') : va - vb;
      if (s.dir === 'desc') c = -c;
      if (c) return c;
    }
    return (a.createdAt || 0) - (b.createdAt || 0);
  });

  /* ───── 표 보기 ───── */
  /* ───── 다중 선택 (드래그 / Ctrl+클릭 / Shift+클릭) ───── */
  T.sel = new Set();
  T.selAnchor = null;
  const paintSel = () => document.querySelectorAll('.tbl tr[data-id], .board-card[data-id]').forEach(el => el.classList.toggle('selected', T.sel.has(el.dataset.id)));
  T.clearSel = () => { if (!T.sel.size) return; T.sel.clear(); T.selAnchor = null; paintSel(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && T.sel.size && !document.querySelector('.modal-back, .pop')) T.clearSel(); });
  // 선택 항목 일괄 메뉴
  T.bulkMenu = (anchor) => {
    const list = App.db.tasks.filter(t => T.sel.has(t.id));
    if (!list.length) return;
    const setAll = (fn, msg) => { list.forEach(t => { fn(t); T.touch(t); }); App.save(); T.clearSel(); App.render(); if (msg) App.toast(msg); };
    App.menu(anchor, [
      { label: `선택한 업무 ${list.length}건` },
      ...T.opts('status').map(o => ({ text: `상태 → ${o.name}`, icon: 'status', onClick: () => setAll(t => { t.statusId = o.id; }, `${list.length}건의 상태를 '${o.name}'(으)로 바꿨습니다.`) })),
      '-',
      { text: '중요 표시', icon: 'star', onClick: () => setAll(t => { t.star = true; }) },
      { text: '중요 해제', icon: 'star', onClick: () => setAll(t => { t.star = false; }) },
      { text: '선택 해제', icon: 'x', onClick: () => T.clearSel() },
      '-',
      { text: `${list.length}건 삭제`, icon: 'trash', danger: true, onClick: async () => { if (await T.removeMany(list)) T.clearSel(); } },
    ]);
  };
  const ptMenu = (e) => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY });
  // 표(tbody)에 선택 동작 연결
  const attachSelect = (tbody, ids) => {
    let start = null, dragging = false;
    const rowOf = (el) => el && el.closest && el.closest('tr[data-id]');
    const range = (a, b) => { const i = ids.indexOf(a), j = ids.indexOf(b); if (i < 0 || j < 0) return [b]; return ids.slice(Math.min(i, j), Math.max(i, j) + 1); };
    tbody.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('input, textarea, select, .row-grip, .col-grip, .open-btn')) return;
      const tr = rowOf(e.target); if (!tr) return;
      const id = tr.dataset.id;
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopPropagation(); if (T.sel.has(id)) T.sel.delete(id); else T.sel.add(id); T.selAnchor = id; paintSel(); return; }
      if (e.shiftKey && T.selAnchor) { e.preventDefault(); e.stopPropagation(); range(T.selAnchor, id).forEach(x => T.sel.add(x)); paintSel(); return; }
      start = id; dragging = false;
    }, true);
    tbody.addEventListener('mousemove', (e) => {
      if (!start || !(e.buttons & 1)) return;
      const tr = rowOf(document.elementFromPoint(e.clientX, e.clientY)); if (!tr || !tbody.contains(tr)) return;
      if (tr.dataset.id !== start || dragging) {
        if (!dragging) { dragging = true; document.body.classList.add('sel-dragging'); window.getSelection && window.getSelection().removeAllRanges(); }
        T.sel = new Set(range(start, tr.dataset.id)); T.selAnchor = start; paintSel();
      }
    });
    const end = (e) => {
      if (!start) return;
      if (dragging) { const block = (ce) => { ce.stopPropagation(); ce.preventDefault(); }; document.addEventListener('click', block, true); setTimeout(() => document.removeEventListener('click', block, true), 0); }
      else if (T.sel.size && !T.sel.has(start)) T.clearSel();
      start = null; dragging = false; document.body.classList.remove('sel-dragging');
    };
    document.addEventListener('mouseup', end);
    // Ctrl/Shift 클릭은 선택 전용 — 셀 편집·선택창이 열리지 않게
    tbody.addEventListener('click', (e) => { if ((e.ctrlKey || e.metaKey || e.shiftKey) && rowOf(e.target) && !e.target.closest('input, textarea')) { e.stopPropagation(); e.preventDefault(); } }, true);
    // 우클릭: 선택된 행 위라면 일괄 메뉴
    tbody.addEventListener('contextmenu', (e) => {
      const tr = rowOf(e.target); if (!tr) return;
      if (T.sel.size > 1 && T.sel.has(tr.dataset.id)) { e.preventDefault(); e.stopPropagation(); T.bulkMenu(ptMenu(e)); }
      else if (T.sel.size && !T.sel.has(tr.dataset.id)) T.clearSel();
    }, true);
  };

  T.table = (tab, filter) => {
    const widths = App.db.taskCols;
    tab.sorts = tab.sorts || [];
    const list = T.sortTasks(App.db.tasks.filter(filter), tab.sorts);
    const wrap = h('div', { class: 'tbl-wrap' });
    const table = h('table', { class: 'tbl' });
    const vcols = T.visibleCols();
    const colgroup = h('colgroup', null, vcols.map(c => h('col', { 'data-k': c.key, style: `width:${widths[c.key]}px` })), h('col', { style: 'width:44px' }));
    table.appendChild(colgroup);
    const thr = h('tr');
    let dragKey = null;
    vcols.forEach(c => {
      const si = tab.sorts.findIndex(s => s.key === c.key);
      const s = tab.sorts[si];
      const label = T.colLabel(c);
      const th = h('th', { draggable: 'true', 'data-k': c.key }, h('div', { class: 'th', title: c.key === 'star' ? '중요 표시한 업무는 항상 맨 위에 표시됩니다' : '클릭: 정렬 · 끌기: 순서 변경 · 우클릭: 열 메뉴', onclick: () => {
        if (c.key === 'star') return;
        if (!s) tab.sorts.push({ key: c.key, dir: 'asc' });
        else if (s.dir === 'asc') s.dir = 'desc';
        else tab.sorts.splice(si, 1);
        App.save(); App.render();
      } }, c.key === 'star' ? null : App.ic(c.icon, 'sm'), h('span', { class: 'th-label', style: c.key === 'star' ? 'margin:0 auto' : '' }, label),
      s ? h('span', { class: 'sort' }, App.ic(s.dir === 'asc' ? 'arrowUp' : 'arrowDown', 'xs'), tab.sorts.length > 1 ? String(si + 1) : '') : null));
      th.addEventListener('dragstart', (e) => { dragKey = c.key; th.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.key); });
      th.addEventListener('dragend', () => { th.classList.remove('dragging'); thr.querySelectorAll('.drop-l,.drop-r').forEach(x => x.classList.remove('drop-l', 'drop-r')); });
      th.addEventListener('dragover', (e) => { if (!dragKey || dragKey === c.key) return; e.preventDefault(); const r = th.getBoundingClientRect(); const right = e.clientX > r.left + r.width / 2; th.classList.toggle('drop-r', right); th.classList.toggle('drop-l', !right); });
      th.addEventListener('dragleave', () => th.classList.remove('drop-l', 'drop-r'));
      th.addEventListener('drop', (e) => {
        e.preventDefault(); if (!dragKey || dragKey === c.key) return;
        const r = th.getBoundingClientRect(); const right = e.clientX > r.left + r.width / 2;
        const order = App.db.taskView.order.filter(k => k !== dragKey);
        order.splice(order.indexOf(c.key) + (right ? 1 : 0), 0, dragKey);
        App.db.taskView.order = order; dragKey = null; App.save(); App.render();
      });
      th.addEventListener('contextmenu', (e) => { e.preventDefault(); T.colMenu(th, c, tab); });
      thr.appendChild(th);
    });
    const hiddenCols = App.db.taskView.hidden.map(k => COLS.find(c => c.key === k)).filter(Boolean);
    const plus = h('th', { class: 'th-plus' }, h('div', { class: 'th', style: 'justify-content:center', title: '숨긴 열 보기 / 열 설정', html: App.icon(hiddenCols.length ? 'eye' : 'more', 'sm') }));
    plus.onclick = () => App.menu(plus, [
      { label: hiddenCols.length ? `숨긴 열 (${hiddenCols.length})` : '숨긴 열이 없습니다' },
      ...hiddenCols.map(c => ({ text: T.colLabel(c) + ' 표시', icon: 'eye', onClick: () => { App.db.taskView.hidden = App.db.taskView.hidden.filter(k => k !== c.key); App.save(); App.render(); } })),
      '-', { text: '열 설정 초기화 (순서·이름·숨김)', icon: 'refresh', onClick: () => { const d = App.defaultDB().taskView; App.db.taskView = d; App.save(); App.render(); } },
    ], { align: 'right' });
    thr.appendChild(plus);
    table.appendChild(h('thead', null, thr));
    const tb = h('tbody');
    list.forEach(t => tb.appendChild(T.row(t)));
    table.appendChild(tb);
    // 사라진 업무는 선택에서 제외
    const visIds = list.map(t => t.id); [...T.sel].forEach(id => { if (!App.db.tasks.some(x => x.id === id)) T.sel.delete(id); });
    attachSelect(tb, visIds);
    tb.querySelectorAll('tr[data-id]').forEach(tr => tr.classList.toggle('selected', T.sel.has(tr.dataset.id)));
    wrap.appendChild(table);
    App.gridResize(table, { onCol: (idx, w, done) => { const c = vcols[idx]; if (!c) return; App.db.taskCols[c.key] = Math.max(c.min, w); if (done) App.save(); } });
    if (tab.type !== 'done') wrap.appendChild(h('div', { class: 'new-row', onclick: () => { const t = T.create(); App.render(); setTimeout(() => { const c = document.querySelector(`tr[data-id="${t.id}"] td[data-k="name"] .cell`); c && c.click(); }, 0); } }, App.ic('plus', 'sm'), '새 업무'));
    else if (!list.length) wrap.appendChild(h('div', { class: 'empty' }, App.ic('archive'), '완료된 업무가 없습니다. 상태를 \'완료\'로 바꾸면 이곳으로 자동 이동합니다.'));
    return wrap;
  };

  T.colMenu = (anchor, c, tab) => {
    const v = App.db.taskView;
    const items = [];
    const nameInp = h('input', { class: 'input sm', value: T.colLabel(c), style: 'margin:4px 4px 6px;width:calc(100% - 8px)' });
    const commitName = () => { const nv = nameInp.value.trim(); if (nv && nv !== T.colLabel(c)) { v.labels = v.labels || {}; v.labels[c.key] = nv; App.save(); App.render(); } };
    nameInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { commitName(); p._close(); } });
    const it = (icon, text, fn, cls = '') => h('div', { class: 'pop-item ' + cls, onclick: () => { p._close(); fn(); } }, App.ic(icon, 'sm'), text);
    const setSort = (dir) => { tab.sorts = (tab.sorts || []).filter(s => s.key !== c.key); if (dir) tab.sorts.unshift({ key: c.key, dir }); App.save(); App.render(); };
    const box = h('div', { style: 'width:230px' }, h('div', { class: 'pop-label' }, '열 이름'), nameInp,
      c.key !== 'star' ? it('arrowUp', '오름차순 정렬', () => setSort('asc')) : null,
      c.key !== 'star' ? it('arrowDown', '내림차순 정렬', () => setSort('desc')) : null,
      (tab.sorts || []).some(s => s.key === c.key) ? it('x', '이 열 정렬 해제', () => setSort(null)) : null,
      h('div', { class: 'pop-sep' }),
      it('wrap', (v.wrap || []).includes(c.key) ? '콘텐츠 줄바꿈 끄기' : '콘텐츠 줄바꿈', () => { v.wrap = (v.wrap || []).includes(c.key) ? v.wrap.filter(k => k !== c.key) : [...(v.wrap || []), c.key]; App.save(); App.render(); }),
      it('chevL', '왼쪽으로 이동', () => { const i = v.order.indexOf(c.key); if (i > 0) { [v.order[i - 1], v.order[i]] = [v.order[i], v.order[i - 1]]; App.save(); App.render(); } }),
      it('chevR', '오른쪽으로 이동', () => { const i = v.order.indexOf(c.key); if (i < v.order.length - 1) { [v.order[i + 1], v.order[i]] = [v.order[i], v.order[i + 1]]; App.save(); App.render(); } }),
      c.key !== 'name' ? it('eyeoff', '숨기기', () => { v.hidden = [...new Set([...v.hidden, c.key])]; App.save(); App.render(); App.toast(`'${T.colLabel(c)}' 열을 숨겼습니다. 오른쪽 끝 버튼으로 다시 표시할 수 있어요.`, 'info'); }) : null,
      v.labels && v.labels[c.key] ? it('refresh', '원래 이름으로', () => { delete v.labels[c.key]; App.save(); App.render(); }) : null);
    const p = App.pop(anchor, box, { onClose: commitName });
    setTimeout(() => nameInp.select(), 0);
  };
  const startResize = (e, c, colgroup) => {
    e.preventDefault(); e.stopPropagation();
    const col = colgroup.querySelector(`col[data-k="${c.key}"]`);
    const x0 = e.clientX, w0 = App.db.taskCols[c.key];
    e.target.classList.add('on');
    const mv = (ev) => { const w = Math.max(c.min, w0 + ev.clientX - x0); col.style.width = w + 'px'; App.db.taskCols[c.key] = w; };
    const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); e.target.classList.remove('on'); App.save(); };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
  };

  const inlineEdit = (cell, t, field) => {
    if (cell.querySelector('input')) return;
    const inp = h('input', { class: 'cell-in', value: t[field] || '' });
    cell.replaceWith(inp); inp.focus(); inp.select();
    let done = false;
    const commit = (save) => { if (done) return; done = true; if (save && inp.value !== (t[field] || '')) { t[field] = inp.value; T.touch(t); App.save(); if (T.peekId === t.id) T.renderPeek(); } App.render(); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) commit(true); if (e.key === 'Escape') commit(false); });
    inp.addEventListener('blur', () => commit(true));
  };

  T.row = (t) => {
    const tr = h('tr', { 'data-id': t.id, class: t.star ? 'starred' : '' });
    const wrapSet = new Set(App.db.taskView.wrap || []);
    const td = (k, content, cls = '') => h('td', { 'data-k': k, class: cls + (wrapSet.has(k) ? ' wrap' : '') }, content);
    const cells = {}; const put = (el) => { cells[el.dataset.k] = el; };
    // 중요
    const grip = h('span', { class: 'row-grip', title: '끌어서 순서 변경', draggable: 'true', html: App.icon('drag', 'xs') });
    grip.addEventListener('dragstart', (e) => { T._dragRow = t.id; tr.classList.add('row-dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.id); });
    grip.addEventListener('dragend', () => { tr.classList.remove('row-dragging'); document.querySelectorAll('tr.row-drop').forEach(r => r.classList.remove('row-drop')); T._dragRow = null; });
    put(td('star', h('div', { class: 'cell click' }, grip, h('span', { class: 'star' + (t.star ? ' on' : ''), title: '중요', html: App.icon('star', 'sm'), onclick: () => { t.star = !t.star; T.touch(t); App.save(); App.render(); } }))));
    tr.addEventListener('dragover', (e) => { if (!T._dragRow || T._dragRow === t.id) return; e.preventDefault(); tr.classList.add('row-drop'); });
    tr.addEventListener('dragleave', () => tr.classList.remove('row-drop'));
    tr.addEventListener('drop', (e) => { if (!T._dragRow || T._dragRow === t.id) return; e.preventDefault(); tr.classList.remove('row-drop'); T.reorderRow(T._dragRow, t.id); T._dragRow = null; });
    // 카테고리
    const catCell = h('div', { class: 'cell click' }, t.catId && T.cat(t.catId) ? h('span', { class: 'chip', style: App.chipStyle(T.cat(t.catId).color) }, T.catName(t.catId)) : h('span', { class: 'muted small' }, '분류'));
    catCell.onclick = () => T.catPicker(catCell, t);
    put(td('category', catCell));
    // 업무명
    const openBtn = h('span', { class: 'open-btn', onclick: (e) => { e.stopPropagation(); T.openPeek(t.id); } }, App.ic('peek', 'xs'), '열기');
    App.tip(openBtn, '사이드에서 보기 열기');
    const nameCell = h('div', { class: 'cell', style: 'font-weight:600' }, h('span', { class: 'txt' + (t.name ? '' : ' muted') }, t.name || '제목 없음'), openBtn);
    nameCell.addEventListener('click', () => inlineEdit(nameCell, t, 'name'));
    put(td('name', nameCell));
    // 상태
    const sel = (kind, k) => { const c = h('div', { class: 'cell click' }, chip(kind, t[kind + 'Id'])); c.onclick = () => T.optionPicker(c, kind, t[kind + 'Id'], (id) => T.setField(t, kind + 'Id', id)); return td(k, c); };
    put(sel('status', 'status'));
    // 업무기간
    const pc = h('div', { class: 'cell click' }, h('span', { class: 'txt small' }, periodText(t)));
    pc.onclick = () => T.periodPicker(pc, t);
    put(td('period', pc));
    // 마감일
    const overdue = t.due && t.due < U.today() && !T.isDone(t);
    const dc = h('div', { class: 'cell click' }, h('span', { class: 'txt small', style: overdue ? 'color:var(--danger);font-weight:700' : '' }, t.due ? U.fmtDate(t.due) : ''), t.due && !T.isDone(t) ? h('span', { class: 'muted small', style: 'margin-left:auto' }, T.dday(t.due)) : null);
    dc.onclick = () => App.datePicker(dc, t.due, (d) => T.setField(t, 'due', d));
    put(td('due', dc));
    put(sel('priority', 'priority'));
    put(td('updated', h('div', { class: 'cell' }, h('span', { class: 'txt' }, U.fmtStamp(t.updatedAt))), 'ro'));
    put(sel('effort', 'effort'));
    const descCell = h('div', { class: 'cell' }, h('span', { class: 'txt' }, t.desc || ''));
    descCell.addEventListener('click', () => inlineEdit(descCell, t, 'desc'));
    put(td('desc', descCell));
    T.visibleCols().forEach(c => tr.appendChild(cells[c.key]));
    tr.appendChild(h('td', { class: 'filler' }));
    tr.addEventListener('contextmenu', (e) => { e.preventDefault(); App.menu({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, [
      { text: '사이드에서 보기 열기', icon: 'peek', onClick: () => T.openPeek(t.id) },
      { text: '복제', icon: 'copy', onClick: () => { const c = U.clone(t); c.id = U.uid(); c.name = t.name + ' (복사본)'; c.attachments = []; c.createdAt = Date.now(); T.touch(c); App.db.tasks.push(c); App.save(); App.render(); } },
      '-', { text: '삭제', icon: 'trash', danger: true, onClick: () => T.remove(t) }]); });
    return tr;
  };

  /* ───── 보드 보기 (업무진행상황) ───── */
  T.board = (tab) => {
    const wrap = h('div', { class: 'board' });
    let dragId = null;
    const hidden = (tab && tab.hiddenStatus) || [];
    for (const o of T.opts('status')) {
      if (hidden.includes(o.id)) continue;
      const items = T.sortTasks(App.db.tasks.filter(t => t.statusId === o.id), [{ key: 'priority', dir: 'asc' }]);
      const c = App.color(o.color);
      const col = h('div', { class: 'board-col', style: `background:color-mix(in srgb, ${c} 7%, var(--surface-2))` },
        h('div', { class: 'board-col-head' }, h('span', { class: 'chip', style: App.chipStyle(o.color) }, h('span', { class: 'dot', style: `background:${c}` }), o.name), h('span', { class: 'cnt' }, items.length),
          tab ? h('button', { class: 'btn ghost xs icon board-hide', title: '이 상태 숨기기', html: App.icon('eyeoff', 'xs'), onclick: (e) => { e.stopPropagation(); tab.hiddenStatus = [...new Set([...(tab.hiddenStatus || []), o.id])]; App.save(); App.render(); App.toast(`'${o.name}' 상태를 숨겼습니다. 위쪽 [숨긴 상태]에서 다시 표시할 수 있어요.`, 'info'); } }) : null),
        items.map(t => {
          const card = h('div', { class: 'board-card' + (T.sel.has(t.id) ? ' selected' : ''), 'data-id': t.id, draggable: 'true',
            onclick: (e) => { if (e.ctrlKey || e.metaKey) { if (T.sel.has(t.id)) T.sel.delete(t.id); else T.sel.add(t.id); paintSel(); return; } if (T.sel.size) { T.clearSel(); } T.openPeek(t.id); },
            oncontextmenu: (e) => { if (T.sel.size > 1 && T.sel.has(t.id)) { e.preventDefault(); T.bulkMenu(ptMenu(e)); } },
            ondragstart: (e) => { dragId = t.id; card.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; }, ondragend: () => card.classList.remove('dragging') },
          t.star ? h('span', { style: 'position:absolute;right:9px;top:9px;color:#facc15', html: App.icon('star', 'xs') }) : null,
          h('div', { class: 't' }, t.name || '제목 없음'),
          h('div', { class: 'row' }, chip('priority', t.priorityId, '우선순위 없음'), t.due ? h('span', { class: 'muted small', style: 'margin-left:auto' }, T.dday(t.due)) : null));
          return card;
        }),
        h('div', { class: 'new-row', style: 'border-radius:8px', onclick: () => { const t = T.create({ statusId: o.id }); App.render(); T.openPeek(t.id, true); } }, App.ic('plus', 'sm'), '새 업무'));
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', () => col.classList.remove('over'));
      col.addEventListener('drop', (e) => { e.preventDefault(); col.classList.remove('over'); const t = App.db.tasks.find(x => x.id === dragId); if (t && t.statusId !== o.id) T.setField(t, 'statusId', o.id); });
      wrap.appendChild(col);
    }
    return wrap;
  };

  /* ───── 업무관리 페이지 ───── */
  const TAB_TYPES = { table: { label: '진행업무', icon: 'table' }, board: { label: '업무진행상황', icon: 'board' }, done: { label: '업무완료', icon: 'archive' }, all: { label: '전체 업무', icon: 'tasks' } };
  App.pages.tasks = {
    render(root) {
      const tabs = App.db.taskTabs;
      let active = tabs.find(t => t.id === App.db.settings.taskTab) || tabs[0];
      root.appendChild(App.pageHead('업무관리', '업무를 한눈에 보고 추가하세요. 업무명에 마우스를 올리면 [열기]로 세부정보를 볼 수 있어요.',
        [h('button', { class: 'btn primary', onclick: () => { if (active.type === 'done' || active.type === 'board') { App.db.settings.taskTab = (tabs.find(t => t.type === 'table') || tabs[0]).id; } const t = T.create(); App.render(); T.openPeek(t.id, true); } }, App.ic('plus', 'sm'), '새 업무')]));
      const bar = h('div', { class: 'tabs' });
      tabs.forEach((tab, i) => {
        const cnt = tab.type === 'table' ? App.db.tasks.filter(t => !T.isDone(t)).length : tab.type === 'done' ? App.db.tasks.filter(T.isDone).length : App.db.tasks.length;
        const el = h('div', { class: 'tab' + (tab === active ? ' active' : ''), title: '더블클릭하여 이름 변경, 우클릭하여 탭 편집' }, App.ic(TAB_TYPES[tab.type].icon, 'sm'), h('span', null, tab.name), h('span', { class: 'cnt' }, cnt));
        el.onclick = () => { T.sel.clear(); App.db.settings.taskTab = tab.id; App.save(); App.render(); };
        const rename = () => {
          const inp = h('input', { value: tab.name });
          el.innerHTML = ''; el.appendChild(inp); inp.focus(); inp.select();
          const fin = () => { if (inp.value.trim()) tab.name = inp.value.trim(); App.save(); App.render(); };
          inp.onblur = fin; inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') { inp.value = tab.name; inp.blur(); } };
          inp.onclick = (e) => e.stopPropagation();
        };
        el.ondblclick = rename;
        // 탭 끌어서 순서 변경
        el.draggable = true;
        el.addEventListener('dragstart', (e) => { T._dragTab = i; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'tab'); });
        el.addEventListener('dragend', () => { el.classList.remove('dragging'); bar.querySelectorAll('.drop-l,.drop-r').forEach(x => x.classList.remove('drop-l', 'drop-r')); T._dragTab = null; });
        el.addEventListener('dragover', (e) => { if (T._dragTab == null || T._dragTab === i) return; e.preventDefault(); const r = el.getBoundingClientRect(); const right = e.clientX > r.left + r.width / 2; el.classList.toggle('drop-r', right); el.classList.toggle('drop-l', !right); });
        el.addEventListener('dragleave', () => el.classList.remove('drop-l', 'drop-r'));
        el.addEventListener('drop', (e) => {
          e.preventDefault(); const from = T._dragTab; if (from == null || from === i) return;
          const r = el.getBoundingClientRect(); let to = i + (e.clientX > r.left + r.width / 2 ? 1 : 0); if (from < to) to--;
          const [x] = tabs.splice(from, 1); tabs.splice(to, 0, x); T._dragTab = null; App.save(); App.render();
        });
        el.oncontextmenu = (e) => { e.preventDefault(); App.menu(el, [
          { text: '이름 변경', icon: 'edit', onClick: rename },
          { text: '보기 형식 변경', icon: 'layout', onClick: () => App.menu(el, Object.entries(TAB_TYPES).map(([k, v]) => ({ text: v.label + (tab.type === k ? ' ✓' : ''), icon: v.icon, onClick: () => { tab.type = k; App.save(); App.render(); } }))) },
          { text: '복제', icon: 'copy', onClick: () => { const c = U.clone(tab); c.id = U.uid(); c.name += ' 복사본'; tabs.splice(i + 1, 0, c); App.save(); App.render(); } },
          { text: '왼쪽으로 이동', icon: 'chevL', onClick: () => { if (i > 0) { [tabs[i - 1], tabs[i]] = [tabs[i], tabs[i - 1]]; App.save(); App.render(); } } },
          { text: '오른쪽으로 이동', icon: 'chevR', onClick: () => { if (i < tabs.length - 1) { [tabs[i + 1], tabs[i]] = [tabs[i], tabs[i + 1]]; App.save(); App.render(); } } },
          '-', { text: '탭 삭제', icon: 'trash', danger: true, onClick: async () => { if (tabs.length <= 1) { App.toast('탭은 최소 1개가 필요합니다.', 'info'); return; } if (await App.confirm(`'${tab.name}' 탭을 삭제할까요?\n(업무 데이터는 삭제되지 않습니다)`, { ok: '삭제', danger: true })) { tabs.splice(i, 1); App.save(); App.render(); } } }]); };
        bar.appendChild(el);
      });
      const add = h('div', { class: 'tab-add', title: '탭 추가', html: App.icon('plus', 'sm') });
      add.onclick = () => App.menu(add, [{ label: '추가할 탭 선택' }, ...['board', 'done', 'table', 'all'].map(k => ({ text: TAB_TYPES[k].label, icon: TAB_TYPES[k].icon, onClick: () => { const nt = { id: U.uid(), name: TAB_TYPES[k].label, type: k }; tabs.push(nt); App.db.settings.taskTab = nt.id; App.save(); App.render(); } }))]);
      bar.appendChild(add);
      bar.appendChild(h('div', { class: 'grow' }));
      if (active.type === 'board') {
        const hs = (active.hiddenStatus || []).filter(id => T.opts('status').some(o => o.id === id));
        const hb = h('button', { class: 'btn ghost sm' + (hs.length ? ' on' : ''), title: '상태별 표시/숨김' }, App.ic(hs.length ? 'eyeoff' : 'eye', 'sm'), hs.length ? `숨긴 상태 ${hs.length}` : '상태 표시');
        hb.onclick = () => { const box = h('div', { style: 'min-width:210px' }, h('div', { class: 'pop-label' }, '보드에 표시할 상태'),
          T.opts('status').map(o => h('label', { class: 'pop-item' }, h('input', { type: 'checkbox', checked: !(active.hiddenStatus || []).includes(o.id) ? 'checked' : null, onchange: (e) => { const set = new Set(active.hiddenStatus || []); if (e.target.checked) set.delete(o.id); else set.add(o.id); active.hiddenStatus = [...set]; App.save(); App.render(); } }), h('span', { class: 'chip', style: App.chipStyle(o.color) }, o.name)))); App.pop(hb, box); };
        bar.appendChild(hb);
        const mb = h('button', { class: 'btn ghost sm', title: '상태 항목 추가·이름·색상·순서 변경' }, App.ic('status', 'sm'), '상태 관리'); mb.onclick = () => T.optionPicker(mb, 'status', '', () => {}); bar.appendChild(mb); }
      if (active.type === 'done' || active.type === 'all' || active.type === 'table') {
        const sf = active.statusFilter && active.statusFilter.length ? active.statusFilter.filter(id => T.opts('status').some(o => o.id === id)) : null;
        const fb = h('button', { class: 'btn ghost sm' + (sf ? ' on' : ''), title: '원하는 상태만 골라 보기' }, App.ic('filter', 'sm'), sf ? `상태 필터 ${sf.length}` : '상태 필터');
        fb.onclick = () => {
          const def = T.opts('status').filter(o => active.type === 'done' ? o.done : active.type === 'table' ? !o.done : true).map(o => o.id);
          const cur = new Set(sf || def);
          const box = h('div', { style: 'min-width:220px' }, h('div', { class: 'pop-label' }, '이 탭에 모아 볼 상태'),
            T.opts('status').map(o => h('label', { class: 'pop-item' }, h('input', { type: 'checkbox', checked: cur.has(o.id) ? 'checked' : null, onchange: (e) => { if (e.target.checked) cur.add(o.id); else cur.delete(o.id); active.statusFilter = [...cur]; App.save(); App.render(); } }), h('span', { class: 'chip', style: App.chipStyle(o.color) }, o.name), o.done ? h('span', { class: 'muted small', style: 'margin-left:auto' }, '완료') : null)),
            h('div', { class: 'pop-sep' }),
            h('div', { class: 'pop-item', onclick: () => { delete active.statusFilter; App.save(); App.closePop && App.closePop(); App.render(); } }, App.ic('refresh', 'sm'), '기본값으로 (탭 기본 상태)'));
          App.pop(fb, box);
        };
        bar.appendChild(fb);
      }
      const search = h('input', { class: 'input sm task-search', placeholder: '업무명·카테고리 검색', value: App.db.settings.taskSearch || '', style: 'width:200px',
        oninput: U.debounce((e) => { App.db.settings.taskSearch = e.target.value; App.render(); setTimeout(() => { const i = document.querySelector('.task-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 220) });
      bar.appendChild(search);
      if ((active.type === 'table' || active.type === 'done' || active.type === 'all') && (active.sorts || []).length) bar.appendChild(h('button', { class: 'btn ghost sm', onclick: () => { active.sorts = []; App.save(); App.render(); } }, App.ic('x', 'sm'), '정렬 해제'));
      root.appendChild(bar);
      const q = (App.db.settings.taskSearch || '').trim().toLowerCase();
      const match = (t) => !q || (t.name || '').toLowerCase().includes(q) || T.catName(t.catId).toLowerCase().includes(q);
      const addT = (w) => { root.appendChild(w); root.appendChild(App.stickyScroll(w)); };
      const sfl = (active.statusFilter && active.statusFilter.length) ? new Set(active.statusFilter) : null;
      if (sfl && active.type !== 'board') addT(T.table(active, t => sfl.has(t.statusId) && match(t)));
      else if (active.type === 'table') addT(T.table(active, t => !T.isDone(t) && match(t)));
      else if (active.type === 'done') addT(T.table(active, t => T.isDone(t) && match(t)));
      else if (active.type === 'all') addT(T.table(active, match));
      else root.appendChild(T.board(active));
      if (active.type === 'table' && App.db.tasks.length === 0) root.appendChild(h('div', { class: 'muted small', style: 'margin-top:12px' }, '팁: 상태·우선순위·노력수준 칸을 누르면 항목을 추가/수정하고 색상을 바꿀 수 있어요. 열 경계를 드래그하면 너비가 조절됩니다.'));
    },
  };

  /* ───── 사이드 보기 (세부정보) ───── */
  const peekEl = () => document.getElementById('peek');
  T.openPeek = (id, focusTitle) => {
    if (App.Budget && App.Budget.reset) App.Budget.reset();
    T.peekId = id;
    const p = peekEl();
    p.className = 'peek' + (App.db.settings.peekSide === 'right' ? ' right' : '') + (T.peekFull ? ' full' : '');
    T.renderPeek(focusTitle);
    requestAnimationFrame(() => p.classList.add('open'));
  };
  T.closePeek = () => { T.peekId = null; peekEl().classList.remove('open'); App.render(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && T.peekId && !document.querySelector('.modal-back') && !document.querySelector('.pop')) T.closePeek(); });

  const refreshMain = U.debounce(() => App.render(), 400);

  T.renderPeek = (focusTitle) => {
    const t = App.db.tasks.find(x => x.id === T.peekId);
    const p = peekEl();
    if (!t) { T.closePeek(); return; }
    const scroll = p.querySelector('.peek-body') ? p.querySelector('.peek-body').scrollTop : 0;
    p.innerHTML = '';
    const changed = () => { T.touch(t); App.save(); refreshMain(); upd.textContent = '업데이트 ' + U.fmtStamp(t.updatedAt); };
    const top = h('div', { class: 'peek-top' },
      h('button', { class: 'btn ghost sm', onclick: T.closePeek }, App.ic('x', 'sm'), '닫기'),
      h('button', { class: 'btn ghost sm', onclick: () => { T.peekFull = !T.peekFull; p.classList.toggle('full', T.peekFull); T.renderPeek(); } }, App.ic(T.peekFull ? 'shrink' : 'expand', 'sm'), T.peekFull ? '사이드 보기로' : '전체페이지로 열기'),
      h('div', { class: 'grow' }),
      h('button', { class: 'btn ghost sm', onclick: () => T.print(t, true) }, App.ic('pdf', 'sm'), 'PDF'),
      h('button', { class: 'btn ghost sm', onclick: () => T.print(t, false) }, App.ic('print', 'sm'), '인쇄'),
      h('button', { class: 'btn ghost sm icon', html: App.icon('trash', 'sm'), title: '삭제', onclick: () => T.remove(t) }));
    p.appendChild(top);
    const body = h('div', { class: 'peek-body' });
    // 제목
    const title = h('input', { class: 'peek-title', value: t.name, placeholder: '업무명' });
    title.oninput = () => { t.name = title.value; changed(); };
    title.onkeydown = (e) => { if (e.key === 'Enter') title.blur(); };
    body.appendChild(h('div', { class: 'row' }, h('span', { class: 'star' + (t.star ? ' on' : ''), style: 'width:auto', html: App.icon('star'), onclick: (e) => { t.star = !t.star; changed(); e.currentTarget.classList.toggle('on', t.star); } }), title));
    const upd = h('div', { class: 'muted small' }, '업데이트 ' + U.fmtStamp(t.updatedAt));
    body.appendChild(upd);
    // 속성
    const props = h('div', { class: 'props' });
    const prop = (icon, label, valEl) => { props.appendChild(h('div', { class: 'prop-k' }, App.ic(icon, 'sm'), label)); props.appendChild(valEl); };
    const selProp = (kind) => { const v = h('div', { class: 'prop-v' }, chip(kind, t[kind + 'Id'], '비어 있음')); v.onclick = () => T.optionPicker(v, kind, t[kind + 'Id'], (id) => T.setField(t, kind + 'Id', id)); return v; };
    prop('status', '상태', selProp('status'));
    const pv = h('div', { class: 'prop-v' }, periodText(t) || h('span', { class: 'muted' }, '비어 있음'));
    pv.onclick = () => T.periodPicker(pv, t, () => T.renderPeek());
    prop('calendar', '업무기간', pv);
    const dv = h('div', { class: 'prop-v' }, t.due ? `${U.fmtDate(t.due)}  (${T.dday(t.due)})` : h('span', { class: 'muted' }, '비어 있음'));
    dv.onclick = () => App.datePicker(dv, t.due, (d) => T.setField(t, 'due', d));
    prop('flag', '마감일', dv);
    prop('zap', '우선순위', selProp('priority'));
    const desc = h('input', { value: t.desc || '', placeholder: '비어 있음' });
    desc.oninput = () => { t.desc = desc.value; changed(); };
    prop('text', '설명', h('div', { class: 'prop-v', style: 'cursor:text' }, desc));
    body.appendChild(props);
    // 메모 (한 줄씩)
    t.notes = t.notes && t.notes.length ? t.notes : [''];
    const notesBox = h('div', { style: 'border-top:1px solid var(--border);border-bottom:1px solid var(--border);padding:8px 0;margin-top:6px' });
    const drawNotes = (focusIdx) => {
      notesBox.innerHTML = '';
      t.notes.forEach((n, i) => {
        const inp = h('input', { value: n, placeholder: i === 0 ? '간단한 메모 (Enter로 다음 줄)' : '' });
        inp.oninput = () => { t.notes[i] = inp.value; changed(); };
        inp.onkeydown = (e) => {
          if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const pos = inp.selectionStart; const rest = inp.value.slice(pos); t.notes[i] = inp.value.slice(0, pos); t.notes.splice(i + 1, 0, rest); changed(); drawNotes(i + 1); }
          if (e.key === 'Backspace' && inp.value === '' && t.notes.length > 1) { e.preventDefault(); t.notes.splice(i, 1); changed(); drawNotes(Math.max(0, i - 1)); }
          if (e.key === 'ArrowUp' && i > 0) notesBox.querySelectorAll('input')[i - 1].focus();
          if (e.key === 'ArrowDown' && i < t.notes.length - 1) notesBox.querySelectorAll('input')[i + 1].focus();
        };
        notesBox.appendChild(h('div', { class: 'note-line' }, inp));
      });
      if (focusIdx != null) { const ins = notesBox.querySelectorAll('input'); const el = ins[focusIdx]; if (el) { el.focus(); el.setSelectionRange(0, 0); } }
    };
    drawNotes();
    body.appendChild(h('div', { class: 'prop-k', style: 'margin-top:8px' }, App.ic('memo', 'sm'), '메모'));
    body.appendChild(notesBox);
    // 작업 설명
    body.appendChild(h('div', { class: 'sec-title' }, '작업 설명'));
    const ta = h('textarea', { class: 'body-edit', placeholder: '작업에 대한 개요와 관련 상세정보를 작성하세요.' }, t.body || '');
    const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.max(120, ta.scrollHeight + 4) + 'px'; };
    ta.oninput = () => { t.body = ta.value; changed(); grow(); };
    setTimeout(grow, 0);
    body.appendChild(ta);
    // 진행경과
    t.progress = t.progress || [];
    const progBox = h('div');
    const done = t.progress.filter(x => x.done).length;
    body.appendChild(h('div', { class: 'sec-title' }, '진행경과', t.progress.length ? h('span', { class: 'muted small' }, `${done}/${t.progress.length} 완료`) : null,
      h('span', { class: 'muted small', style: 'margin-left:auto;font-weight:400' }, '@ 를 입력하면 날짜(@오늘·어제·그제·지난주 월요일 …)나 다른 업무를 연결할 수 있어요')));
    const drawProg = (focusId) => {
      progBox.innerHTML = '';
      t.progress.forEach((it, i) => {
        const ed = h('div', { class: 'mention-edit', 'data-ph': '진행 내용을 입력하세요 (@로 태그)' });
        App.Mention.render(ed, it.text);
        const dateBtn = h('span', { class: 'prog-date' + (it.date ? ' set' : ''), title: '날짜 선택' }, App.ic('calendar', 'xs'), it.date ? U.fmtDate(it.date) : '날짜');
        dateBtn.onclick = () => App.datePicker(dateBtn, it.date, (d) => { it.date = d; changed(); drawProg(); });
        const row = h('div', { class: 'prog' + (it.done ? ' checked' : '') },
          h('input', { type: 'checkbox', checked: it.done, onchange: (e) => { it.done = e.target.checked; changed(); row.classList.toggle('checked', it.done); } }),
          ed, dateBtn,
          h('button', { class: 'btn ghost xs icon del', title: '삭제', html: App.icon('x', 'xs'), onclick: () => { t.progress.splice(i, 1); changed(); drawProg(); } }));
        App.Mention.attach(ed, {
          excludeTaskId: t.id,
          onChange: (txt) => { it.text = txt; changed(); },
          onDate: (d) => { it.date = d; changed(); dateBtn.className = 'prog-date set'; dateBtn.innerHTML = App.icon('calendar', 'xs') + U.fmtDate(d); },
          onEnter: () => { const n = { id: U.uid(), done: false, text: '', date: '' }; t.progress.splice(i + 1, 0, n); changed(); drawProg(n.id); },
          onBackspaceEmpty: () => { const prev = t.progress[i - 1]; t.progress.splice(i, 1); changed(); drawProg(prev && prev.id); },
        });
        progBox.appendChild(row);
        if (focusId === it.id) setTimeout(() => { ed.focus(); const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, 0);
      });
      progBox.appendChild(h('div', { class: 'new-row', style: 'border-radius:8px', onclick: () => { const n = { id: U.uid(), done: false, text: '', date: '' }; t.progress.push(n); changed(); drawProg(n.id); } }, App.ic('plus', 'sm'), '진행경과 추가'));
    };
    drawProg();
    body.appendChild(progBox);
    // 첨부파일
    t.attachments = t.attachments || [];
    body.appendChild(h('div', { class: 'sec-title' }, '첨부파일'));
    const attBox = h('div');
    const drawAtt = () => {
      attBox.innerHTML = '';
      t.attachments.forEach((a, i) => attBox.appendChild(h('div', { class: 'attach' }, App.ic('clip', 'sm'),
        h('span', { class: 'nm', title: '눌러서 열기', onclick: () => window.api.openAttach(a.rel) }, a.name),
        h('span', { class: 'muted small' }, a.size ? (a.size > 1048576 ? (a.size / 1048576).toFixed(1) + 'MB' : Math.ceil(a.size / 1024) + 'KB') : ''),
        App.PDF && App.PDF.isPdf(a.name) ? h('button', { class: 'btn ghost xs icon', html: App.icon('eye', 'xs'), title: '미리보기', onclick: () => App.PDF.open({ rel: a.rel }, a.name) }) : null,
        h('button', { class: 'btn ghost xs icon', html: App.icon('trash', 'xs'), title: '삭제', onclick: async () => { if (await App.confirm(`'${a.name}' 파일을 삭제할까요?`, { danger: true, ok: '삭제' })) { window.api.deleteAttach(a.rel); t.attachments.splice(i, 1); changed(); drawAtt(); } } }))));
      attBox.appendChild(h('div', { class: 'drop-zone', onclick: async () => {
        if (window.api.browserMode) { App.toast('첨부는 프로그램(exe)에서 사용할 수 있습니다.', 'info'); return; }
        const files = await window.api.pickAttach(t.id); if (files.length) { t.attachments.push(...files); changed(); drawAtt(); App.toast('첨부가 완료되었습니다.'); }
      } }, App.ic('upload', 'sm'), ' 파일 첨부하기 (여기로 드래그하거나 눌러서 선택 · data 폴더에 사본 저장)'));
      App.attachDrop(attBox, t.id, (files) => { t.attachments.push(...files); changed(); drawAtt(); });
    };
    drawAtt();
    body.appendChild(attBox);
    p.appendChild(body);
    body.scrollTop = scroll;
    if (focusTitle) setTimeout(() => title.focus(), 280);
  };

  /* ───── PDF / 인쇄 ───── */
  T.print = (t, pdf) => {
    const o = (k) => (T.opt(k, t[k + 'Id']) || {}).name || '-';
    const notes = (t.notes || []).filter(Boolean);
    const html = `<h1>${U.esc(t.name || '제목 없음')}</h1><div class="muted">업데이트: ${U.fmtStamp(t.updatedAt)}</div>
<table style="margin-top:14px"><tr><th>상태</th><td>${U.esc(o('status'))}</td><th>우선순위</th><td>${U.esc(o('priority'))}</td></tr>
<tr><th>업무기간</th><td>${U.esc(periodText(t) || '-')}</td><th>마감일</th><td>${t.due ? U.fmtDate(t.due) : '-'}</td></tr>
<tr><th>노력수준</th><td>${U.esc(o('effort'))}</td><th>중요</th><td>${t.star ? '★' : '-'}</td></tr>
<tr><th>설명</th><td colspan="3">${U.esc(t.desc || '-')}</td></tr></table>
${notes.length ? `<h2>메모</h2><ul>${notes.map(n => `<li>${U.esc(n)}</li>`).join('')}</ul>` : ''}
<h2>작업 설명</h2><div class="pre">${U.esc(t.body || '-')}</div>
<h2>진행경과</h2>${(t.progress || []).length ? `<table>${t.progress.map(p => `<tr><td style="width:28px;text-align:center">${p.done ? '☑' : '☐'}</td><td>${App.Mention.toHtml(p.text)}</td><td style="width:100px">${p.date ? U.fmtDate(p.date) : ''}</td></tr>`).join('')}</table>` : '<div class="muted">-</div>'}
${(t.attachments || []).length ? `<h2>첨부파일</h2><ul>${t.attachments.map(a => `<li>${U.esc(a.name)}</li>`).join('')}</ul>` : ''}`;
    window.api.print({ html: App.printDoc(t.name || '업무', html), pdf, fileName: (t.name || '업무').replace(/[\\/:*?"<>|]/g, '_') }).then(r => { if (r && r.ok && pdf) App.toast('PDF 저장이 완료되었습니다.'); });
  };
})();
