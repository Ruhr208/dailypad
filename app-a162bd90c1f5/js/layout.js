/* 화면 레이아웃 편집 : 항목 끌어서 옮기기 · 크기 조절 · 숨기기/다시 보이기 · 초기화
   적용: 대시보드, 업무용 계산기, 날씨 */
'use strict';
(() => {
  const { h } = App;
  const Lay = App.Layout = { editing: {} };
  const ROW = 4, GAP = 18;
  const store = (pid) => { App.db.layouts = App.db.layouts || {}; return App.db.layouts[pid]; };

  // 페이지 머리의 [레이아웃 ▾] 버튼
  Lay.button = (pid) => {
    if (Lay.editing[pid]) return h('button', { class: 'btn primary', onclick: () => { Lay.editing[pid] = false; App.render(); App.toast('레이아웃이 저장되었습니다.'); } }, App.ic('check', 'sm'), '편집 완료');
    const b = h('button', { class: 'btn', title: '화면 항목 배치 바꾸기' }, App.ic('layout', 'sm'), '레이아웃', App.ic('chevD', 'xs'));
    b.onclick = () => App.menu(b, [
      { text: '변경 (끌어서 옮기기·크기 조절·숨기기)', icon: 'edit', onClick: () => { Lay.editing[pid] = true; App.render(); } },
      { text: '초기화', icon: 'refresh', onClick: async () => {
        if (await App.confirm('이 화면의 레이아웃이 처음 제공된 기본 레이아웃으로 변경됩니다.\n옮긴 위치·크기와 숨긴 항목이 모두 원래대로 돌아갑니다.\n\n실행하시겠습니까?', { title: '레이아웃 초기화', ok: '초기화', danger: true })) {
          delete App.db.layouts[pid]; Lay.editing[pid] = false; App.save(); App.render(); App.toast('기본 레이아웃으로 변경되었습니다.');
        }
      } },
    ], { align: 'right' });
    return b;
  };

  // widgets: [{ id, title, icon, w (1~12칸), render: () => Node }]
  Lay.grid = (pid, widgets) => {
    const st = store(pid) || {};
    const known = widgets.map(w => w.id);
    const order = [...(st.order || []).filter(id => known.includes(id)), ...known.filter(id => !(st.order || []).includes(id))];
    const hidden = (st.hidden || []).filter(id => known.includes(id));
    const W = st.w || {}, H = st.h || {};
    const editing = !!Lay.editing[pid];
    const save = (patch) => { App.db.layouts = App.db.layouts || {}; App.db.layouts[pid] = { order, hidden, w: W, h: H, ...(App.db.layouts[pid] || {}), ...patch }; App.save(); };
    const wrap = h('div', { class: 'lay-wrap' });
    if (editing) {
      const hid = widgets.filter(w => hidden.includes(w.id));
      wrap.appendChild(h('div', { class: 'lay-bar' }, App.ic('layout', 'sm'), h('b', null, '레이아웃 편집 중'),
        h('span', { class: 'muted small' }, '머리 부분을 끌어 옮기고, 오른쪽 아래 모서리를 끌어 크기를 바꿉니다. × 를 누르면 숨겨집니다.'),
        h('div', { class: 'grow' }),
        hid.length ? h('span', { class: 'small muted' }, '숨긴 항목:') : null,
        hid.map(w => h('button', { class: 'ctx-chip', onclick: () => { save({ hidden: hidden.filter(x => x !== w.id) }); App.render(); } }, App.ic('plus', 'xs'), w.title))));
    }
    const grid = h('div', { class: 'lay-grid' + (editing ? ' editing' : '') });
    let dragId = null;
    const items = [];
    order.forEach(id => {
      const w = widgets.find(x => x.id === id);
      if (!w || hidden.includes(id)) return;
      let content;
      try { content = w.render(); } catch (e) { content = h('div', { class: 'card' }, h('div', { class: 'empty' }, '표시 오류: ' + e.message)); }
      if (!content) return;
      const span = Math.max(2, Math.min(12, W[id] || w.w || 12));
      const fh = App.vw === 'phone' && !editing ? 0 : H[id];   // 휴대폰에서는 고정 높이 대신 내용만큼
      const inner = h('div', { class: 'lay-inner' + (fh ? ' fixed' : '') }, content);
      if (fh) inner.style.height = fh + 'px';
      const it = h('div', { class: 'lay-item', 'data-id': id, style: `grid-column: span ${App.vwSpan ? App.vwSpan(span) : span}` }, inner);
      if (editing) {
        const head = h('div', { class: 'lay-head', draggable: 'true', title: '끌어서 위치 이동' }, App.ic('drag', 'sm'), App.ic(w.icon || 'layout', 'sm'), h('span', null, w.title), h('span', { class: 'muted small' }, `${span}/12칸`),
          h('button', { class: 'lay-x', title: '이 항목 숨기기', html: App.icon('x', 'sm'), onclick: () => { save({ hidden: [...hidden, id] }); App.render(); } }));
        head.addEventListener('dragstart', (e) => { dragId = id; it.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); });
        head.addEventListener('dragend', () => { it.classList.remove('dragging'); grid.querySelectorAll('.drop-before,.drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after')); });
        it.addEventListener('dragover', (e) => { if (!dragId || dragId === id) return; e.preventDefault(); const r = it.getBoundingClientRect(); const after = (e.clientX - r.left) / r.width + (e.clientY - r.top) / r.height > 1; it.classList.toggle('drop-after', after); it.classList.toggle('drop-before', !after); });
        it.addEventListener('dragleave', () => it.classList.remove('drop-before', 'drop-after'));
        it.addEventListener('drop', (e) => {
          e.preventDefault(); if (!dragId || dragId === id) return;
          const r = it.getBoundingClientRect(); const after = (e.clientX - r.left) / r.width + (e.clientY - r.top) / r.height > 1;
          const o = order.filter(x => x !== dragId); o.splice(o.indexOf(id) + (after ? 1 : 0), 0, dragId);
          save({ order: o }); dragId = null; App.render();
        });
        const rz = h('div', { class: 'lay-rz', title: '끌어서 크기 조절 · 두 번 누르면 높이 자동' });
        rz.addEventListener('dblclick', () => { delete H[id]; save({ h: H }); App.render(); });
        rz.addEventListener('mousedown', (e) => {
          e.preventDefault(); e.stopPropagation();
          const gw = grid.getBoundingClientRect().width, colW = (gw + GAP) / 12;
          const r0 = it.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
          let nspan = span, nh = inner.getBoundingClientRect().height;
          it.classList.add('resizing');
          const mv = (ev) => {
            nspan = Math.max(2, Math.min(12, Math.round((r0.width + GAP + ev.clientX - x0) / colW)));
            nh = Math.max(120, Math.round(inner.getBoundingClientRect().height + 0) + 0);
            const th = Math.max(120, r0.height + ev.clientY - y0);
            it.style.gridColumn = `span ${nspan}`; inner.style.height = th + 'px'; inner.classList.add('fixed'); nh = th;
            head.lastChild.previousSibling.textContent = `${nspan}/12칸`;
            fit(it);
          };
          const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); it.classList.remove('resizing'); W[id] = nspan; H[id] = Math.round(nh); save({ w: W, h: H }); App.render(); };
          document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
        });
        it.prepend(head); it.appendChild(rz);
      }
      grid.appendChild(it); items.push(it);
    });
    // 벽돌식 배치: 내용 높이만큼 행을 차지
    const fit = (it) => { const inner = it.querySelector('.lay-inner'); const hh = inner.getBoundingClientRect().height + (it.querySelector('.lay-head') ? it.querySelector('.lay-head').offsetHeight : 0); it.style.gridRowEnd = `span ${Math.max(1, Math.ceil((hh + GAP) / ROW))}`; };
    if (window.ResizeObserver) { const ro = new ResizeObserver((ents) => ents.forEach(en => { const it = en.target.closest('.lay-item'); if (it) fit(it); })); items.forEach(it => ro.observe(it.querySelector('.lay-inner'))); }
    requestAnimationFrame(() => items.forEach(fit));
    wrap.appendChild(grid);
    if (!items.length) wrap.appendChild(h('div', { class: 'card' }, h('div', { class: 'empty' }, '모든 항목이 숨겨져 있습니다. [레이아웃 ▾ › 변경]에서 다시 표시하세요.')));
    return wrap;
  };
})();
