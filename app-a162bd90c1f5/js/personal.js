/* 개인일정관리 (v1.1.2) : 여행·보험 만기·자동차 정비 등 개인 일정 → 통합 캘린더 연동 */
'use strict';
(() => {
  const { h, U } = App;
  const P = App.Personal = {};
  const D = () => App.db.personal;
  const REPEAT = { none: '반복 없음', yearly: '매년', monthly: '매월' };
  const REMIND = [[0, '당일'], [1, '1일 전'], [3, '3일 전'], [7, '7일 전'], [14, '14일 전'], [30, '30일 전'], [60, '60일 전']];
  const STATUS = { plan: { name: '예정', color: 'blue' }, doing: { name: '진행 중', color: 'yellow' }, done: { name: '완료', color: 'green' } };

  P.cat = (id) => D().cats.find(c => c.id === id) || { id: '', name: '미분류', color: 'gray' };
  const STORDER = { plan: 0, doing: 1, done: 2 };
  // 행 끌어서 순서 변경 → 수동 순서 모드로 전환 (업무관리와 동일)
  P.reorderRow = (dragId, targetId) => {
    const arr = D().items;
    const fi = arr.findIndex(x => x.id === dragId), ti = arr.findIndex(x => x.id === targetId);
    if (fi < 0 || ti < 0 || fi === ti) return;
    const [x] = arr.splice(fi, 1); arr.splice(arr.findIndex(y => y.id === targetId) + (fi < ti ? 1 : 0), 0, x);
    const v = D().view; let note = '순서를 변경했습니다.';
    if (v.sort && v.sort.key !== 'manual') { note = '정렬을 해제하고 수동 순서로 변경했습니다.'; }
    v.sort = { key: 'manual', dir: 'asc' };
    App.save(); App.render(); App.toast(note);
  };
  const span = (it) => Math.max(0, U.diff(it.start, it.end && it.end >= it.start ? it.end : it.start));
  const shift = (ds, it, k) => { // 반복 k번째 회차 시작일
    const d = U.parse(it.start);
    if (it.repeat === 'yearly') { const t = new Date(d.getFullYear() + k, d.getMonth(), 1); t.setDate(Math.min(d.getDate(), new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate())); return U.ymd(t); }
    if (it.repeat === 'monthly') { const t = new Date(d.getFullYear(), d.getMonth() + k, 1); t.setDate(Math.min(d.getDate(), new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate())); return U.ymd(t); }
    return ds;
  };
  // 오늘(또는 기준일) 이후 다가오는 회차 { start, end } — 진행 중인 회차 포함
  P.next = (it, from = U.today()) => {
    if (!it.start) return null;
    const len = span(it);
    if (!it.repeat || it.repeat === 'none') return { start: it.start, end: U.addDays(it.start, len) };
    for (let k = 0; k < 1200; k++) {
      const s = shift(it.start, it, k), e = U.addDays(s, len);
      if (it.doneUntil && s <= it.doneUntil) continue;
      if (e >= from) return { start: s, end: e };
    }
    return null;
  };
  P.isDone = (it) => it.status === 'done' && (!it.repeat || it.repeat === 'none');
  P.dday = (occ) => {
    if (!occ) return { text: '-', n: null };
    const t = U.today();
    if (occ.start <= t && t <= occ.end) return { text: occ.start === occ.end ? 'D-Day' : '진행 중', n: 0 };
    const n = U.diff(t, occ.start);
    return { text: n === 0 ? 'D-Day' : n > 0 ? `D-${n}` : `D+${-n}`, n };
  };

  // 통합 캘린더용 (반복은 앞뒤 기간만 펼침)
  P.calendarItems = () => {
    const out = []; const now = new Date();
    const lo = U.ymd(new Date(now.getFullYear() - 1, 0, 1)), hi = U.ymd(new Date(now.getFullYear() + 3, 11, 31));
    for (const it of D().items) {
      if (!it.start) continue;
      const len = span(it); const col = P.cat(it.catId).color;
      const base = { kind: 'personal', pid: it.id, cat: 'personal', catColor: col, title: it.title || '제목 없음', detail: it.memo || '' };
      if (!it.repeat || it.repeat === 'none') { out.push({ ...base, id: 'p:' + it.id, start: it.start, end: U.addDays(it.start, len), done: P.isDone(it) }); continue; }
      for (let k = 0; k < 600; k++) {
        const s = shift(it.start, it, k); if (s > hi) break; if (s < lo) continue;
        out.push({ ...base, id: `p:${it.id}:${k}`, start: s, end: U.addDays(s, len), done: !!(it.doneUntil && s <= it.doneUntil) });
      }
    }
    return out;
  };
  // 알림 기간에 들어온 다가오는 일정 (대시보드·브리핑)
  P.alerts = (days = 7) => {
    const t = U.today(); const out = [];
    for (const it of D().items) {
      if (P.isDone(it)) continue;
      const occ = P.next(it); if (!occ) continue;
      const n = U.diff(t, occ.start);
      const win = Math.max(days, it.remind || 0);
      if (occ.end >= t && n <= win) out.push({ it, occ, n });
    }
    return out.sort((a, b) => a.occ.start.localeCompare(b.occ.start));
  };

  const chip = (name, color) => h('span', { class: 'chip', style: App.chipStyle(color) }, h('span', { class: 'dot', style: `background:${App.color(color)}` }), name);
  const fmtRange = (occ) => !occ ? '-' : occ.start === occ.end ? U.fmtDate(occ.start) : `${U.fmtDate(occ.start)} ~ ${U.fmtDate(occ.end).slice(5)}`;

  /* ───── 등록 · 수정 ───── */
  P.edit = (id, preset = {}) => {
    const isNew = !id;
    const src = isNew ? { id: U.uid(), title: '', catId: D().cats[0] && D().cats[0].id, start: U.today(), end: '', repeat: 'none', remind: 7, status: 'plan', amount: '', place: '', memo: '', star: false, ...preset } : D().items.find(x => x.id === id);
    if (!src) return;
    const it = U.clone(src);
    const title = h('input', { class: 'input', value: it.title, placeholder: '예: 제주도 가족여행, 자동차 보험 만기, 엔진오일 교체' });
    const catBox = h('div', { class: 'row wrap', style: 'gap:6px' });
    const drawCats = () => { catBox.innerHTML = ''; D().cats.forEach(c => catBox.appendChild(h('button', { class: 'pc-cat' + (it.catId === c.id ? ' on' : ''), style: it.catId === c.id ? `border-color:${App.color(c.color)};background:color-mix(in srgb, ${App.color(c.color)} 14%, transparent)` : '', onclick: () => { it.catId = c.id; drawCats(); } }, h('span', { class: 'dot', style: `background:${App.color(c.color)}` }), c.name))); };
    drawCats();
    const start = h('input', { class: 'input', type: 'date', value: it.start || '' });
    const end = h('input', { class: 'input', type: 'date', value: it.end || '' });
    const rep = h('select', { class: 'input' }, Object.entries(REPEAT).map(([v, l]) => h('option', { value: v, selected: it.repeat === v }, l)));
    const rem = h('select', { class: 'input' }, REMIND.map(([v, l]) => h('option', { value: v, selected: +it.remind === v }, l)));
    const amount = h('input', { class: 'input', value: it.amount ? U.won(it.amount) : '', placeholder: '예: 보험료·여행 경비 (선택)', oninput: (e) => { const n = U.num(e.target.value); e.target.value = e.target.value.trim() ? U.won(n) : ''; } });
    const place = h('input', { class: 'input', value: it.place || '', placeholder: '장소, 업체, 연락처 등 (선택)' });
    const memo = h('textarea', { class: 'textarea', rows: 4, placeholder: '준비물, 계약 번호, 확인할 내용…' }, it.memo || '');
    const stSeg = h('div', { class: 'seg' });
    const drawSt = () => { stSeg.innerHTML = ''; Object.entries(STATUS).forEach(([k, v]) => stSeg.appendChild(h('button', { class: it.status === k ? 'on' : '', onclick: () => { it.status = k; drawSt(); } }, v.name))); };
    drawSt();
    const star = h('button', { class: 'btn sm' + (it.star ? ' on-star' : ''), onclick: () => { it.star = !it.star; star.classList.toggle('on-star', it.star); } }, App.ic('star', 'sm'), '중요');
    const repNote = h('div', { class: 'muted small', style: 'margin-top:4px' });
    const upd = () => { repNote.textContent = rep.value === 'none' ? '' : rep.value === 'yearly' ? '매년 같은 날짜에 캘린더에 표시됩니다. (보험 만기, 기념일 등)' : '매달 같은 날짜에 표시됩니다. (납부일 등)'; };
    rep.onchange = upd; upd();
    const F = (l, c, wide) => h('div', { class: 'field', style: wide ? 'grid-column:1/-1' : '' }, h('label', null, l), c);
    const save = () => {
      if (!title.value.trim()) { App.toast('일정명을 입력해 주세요.', 'info'); title.focus(); return; }
      if (!start.value) { App.toast('날짜를 입력해 주세요.', 'info'); return; }
      Object.assign(it, { title: title.value.trim(), start: start.value, end: end.value && end.value > start.value ? end.value : '', repeat: rep.value, remind: +rem.value, amount: U.num(amount.value) || '', place: place.value.trim(), memo: memo.value, updatedAt: Date.now() });
      if (it.status === 'done' && !src.doneAt) it.doneAt = Date.now();
      if (isNew) { it.createdAt = Date.now(); D().items.push(it); } else Object.assign(src, it);
      App.save(); m.close(); App.render(); App.toast(isNew ? '일정이 등록되었습니다.' : '저장이 완료되었습니다.');
    };
    const isRep = it.repeat && it.repeat !== 'none';
    const occ = !isNew && isRep ? P.next(src) : null;
    const m = App.modal({
      title: isNew ? '개인 일정 등록' : '개인 일정', width: 620,
      body: h('div', { class: 'grid', style: 'grid-template-columns:1fr 1fr;gap:4px 14px' },
        F('일정명', h('div', { class: 'row' }, title, star), true),
        F('분류', catBox, true),
        F('시작일', start), F('종료일 (하루면 비워 두기)', end),
        F('반복', h('div', null, rep, repNote)), F('미리 알림 (대시보드·브리핑)', rem),
        F('금액', amount), F('장소 · 연락처', place),
        F('메모', memo, true),
        isRep ? F('이번 회차', h('div', { class: 'row' }, h('span', { class: 'muted' }, occ ? fmtRange(occ) : '-'),
          occ ? h('button', { class: 'btn sm', onclick: () => { src.doneUntil = occ.start; App.save(); m.close(); App.render(); App.toast('이번 회차를 완료했습니다. 다음 회차로 넘어갑니다.'); } }, App.ic('check', 'sm'), '이번 회차 완료') : null), true)
          : F('상태', stSeg, true)),
      foot: [
        !isNew ? h('button', { class: 'btn danger', style: 'margin-right:auto', onclick: async () => { if (await App.confirm(`'${src.title}' 일정을 삭제할까요?`, { danger: true, ok: '삭제' })) { D().items = D().items.filter(x => x.id !== src.id); App.save(); m.close(); App.render(); App.toast('삭제되었습니다.'); } } }, App.ic('trash', 'sm'), '삭제') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, '취소'), h('button', { class: 'btn primary', onclick: save }, isNew ? '등록' : '저장')],
    });
  };

  /* ───── 분류 관리 ───── */
  function editCats() {
    const list = h('div');
    const draw = () => {
      list.innerHTML = '';
      D().cats.forEach((c, i) => {
        const sw = h('button', { class: 'dot-btn', style: `background:${App.color(c.color)}`, title: '색 바꾸기' });
        sw.onclick = () => App.pop(sw, App.palette(c.color, (col) => { c.color = col; App.closePop(); draw(); }));
        list.appendChild(h('div', { class: 'ne-row' }, h('span', { class: 'ne-drag', html: App.icon('drag', 'sm') }), sw,
          h('input', { class: 'input sm', value: c.name, style: 'flex:1', onchange: (e) => { c.name = e.target.value.trim() || c.name; } }),
          h('span', { class: 'muted small', style: 'width:52px;text-align:right' }, D().items.filter(x => x.catId === c.id).length + '건'),
          h('button', { class: 'btn ghost sm icon', html: App.icon('trash', 'sm'), title: '삭제', onclick: async () => {
            const n = D().items.filter(x => x.catId === c.id).length;
            if (n && !(await App.confirm(`'${c.name}' 분류의 일정 ${n}건은 '미분류'가 됩니다. 삭제할까요?`, { danger: true, ok: '삭제' }))) return;
            D().cats.splice(i, 1); draw();
          } })));
      });
      App.dragSort(list, '.ne-row', (f, t) => { const [x] = D().cats.splice(f, 1); D().cats.splice(t, 0, x); draw(); });
    };
    draw();
    const m = App.modal({
      title: '분류 관리', width: 460,
      body: h('div', null, list, h('button', { class: 'btn sm', style: 'margin-top:10px', onclick: () => { D().cats.push({ id: U.uid(), name: '새 분류', color: App.COLORS[(D().cats.length * 3) % 10].id }); draw(); } }, App.ic('plus', 'sm'), '분류 추가')),
      foot: [h('button', { class: 'btn primary', onclick: () => m.close() }, '완료')],
      onClose: () => { App.save(); App.render(); },
    });
  }

  /* ───── 화면 ───── */
  App.pages.personal = {
    render(root) {
      const v = D().view; const t = U.today();
      root.appendChild(App.pageHead('개인일정관리', '여행, 보험 만기, 자동차 정비처럼 개인적인 일정을 기록하면 통합 캘린더에 함께 표시됩니다.', [
        h('button', { class: 'btn', onclick: () => App.go('calendar') }, App.ic('calendar', 'sm'), '캘린더에서 보기'),
        h('button', { class: 'btn', onclick: editCats }, App.ic('edit', 'sm'), '분류 관리'),
        h('button', { class: 'btn primary', onclick: () => P.edit(null) }, App.ic('plus', 'sm'), '새 일정')]));

      const rows = D().items.map(it => ({ it, occ: P.next(it), done: P.isDone(it) }));
      const active = rows.filter(r => !r.done && r.occ);
      const within = (n) => active.filter(r => { const d = U.diff(t, r.occ.start); return r.occ.end >= t && d <= n; }).length;
      const stat = (label, val, sub, color) => h('div', { class: 'card stat' }, h('div', { class: 'stat-label' }, label), h('div', { class: 'stat-value', style: color ? `color:${color}` : '' }, String(val), h('small', null, sub || '건')));
      const nearest = active.filter(r => r.occ.end >= t).sort((a, b) => a.occ.start.localeCompare(b.occ.start))[0];
      root.appendChild(h('div', { class: 'stats', style: 'margin-bottom:18px' },
        stat('오늘', within(0)), stat('7일 이내', within(7), null, within(7) ? 'var(--accent)' : ''), stat('30일 이내', within(30)),
        h('div', { class: 'card stat', style: nearest ? 'cursor:pointer' : '', onclick: () => nearest && P.edit(nearest.it.id) }, h('div', { class: 'stat-label' }, '가장 가까운 일정'),
          nearest ? h('div', { style: 'margin-top:6px' }, h('div', { style: 'font-weight:750;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, nearest.it.title), h('div', { class: 'muted small', style: 'margin-top:2px' }, `${fmtRange(nearest.occ)} · ${P.dday(nearest.occ).text}`)) : h('div', { class: 'muted', style: 'margin-top:10px' }, '없음'))));

      const tabs = [['upcoming', '다가오는 일정'], ['all', '전체'], ['past', '지난 · 완료']];
      const q = h('input', { class: 'input sm', placeholder: '일정명·메모 검색', value: v.q || '', style: 'width:200px', oninput: U.debounce((e) => { v.q = e.target.value; App.render(); setTimeout(() => { const i = document.querySelector('.pc-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 250) });
      q.classList.add('pc-search');
      v.hidden = v.hidden || []; v.cols = v.cols || {};
      const tabBar = h('div', { class: 'tabs', style: 'margin:0' }, tabs.map(([k, l]) => h('div', { class: 'tab' + (v.tab === k ? ' active' : ''), onclick: () => { v.tab = k; App.save(); App.render(); } }, l)));
      const restoreBtn = v.hidden.length ? h('button', { class: 'btn ghost sm', title: '숨긴 열 다시 보이기', onclick: () => { v.hidden = []; App.save(); App.render(); } }, App.ic('eye', 'sm'), `숨긴 열 ${v.hidden.length}`) : null;
      const sortClearBtn = (v.sort && v.sort.key !== 'manual') || (v.sort && v.sort.key === 'manual') ? h('button', { class: 'btn ghost sm', onclick: () => { v.sort = null; App.save(); App.render(); } }, App.ic('x', 'sm'), v.sort && v.sort.key === 'manual' ? '수동순서 해제' : '정렬 해제') : null;
      root.appendChild(h('div', { class: 'pc-bar' },
        tabBar,
        h('div', { class: 'grow' }),
        h('div', { class: 'row wrap', style: 'gap:6px' },
          h('button', { class: 'pc-cat' + (!v.cat ? ' on' : ''), onclick: () => { v.cat = ''; App.save(); App.render(); } }, '전체'),
          D().cats.map(c => h('button', { class: 'pc-cat' + (v.cat === c.id ? ' on' : ''), onclick: () => { v.cat = v.cat === c.id ? '' : c.id; App.save(); App.render(); } }, h('span', { class: 'dot', style: `background:${App.color(c.color)}` }), c.name))),
        sortClearBtn, restoreBtn, q));

      let list = rows.filter(r => !v.cat || r.it.catId === v.cat);
      if (v.q) { const k = v.q.toLowerCase(); list = list.filter(r => (r.it.title + ' ' + (r.it.memo || '') + ' ' + (r.it.place || '')).toLowerCase().includes(k)); }
      if (v.tab === 'upcoming') list = list.filter(r => !r.done && r.occ && r.occ.end >= t);
      if (v.tab === 'past') list = list.filter(r => r.done || !r.occ || r.occ.end < t);

      const dateCmp = (a, b) => (a.occ ? a.occ.start : '9').localeCompare(b.occ ? b.occ.start : '9');
      const COLS = [
        { key: 'star', label: '', fixed: true, w: 54 },
        { key: 'title', label: '일정명', cmp: (a, b) => (a.it.title || '').localeCompare(b.it.title || '') },
        { key: 'cat', label: '분류', hideable: true, cmp: (a, b) => P.cat(a.it.catId).name.localeCompare(P.cat(b.it.catId).name) },
        { key: 'date', label: '날짜', cmp: dateCmp },
        { key: 'dday', label: 'D-day', hideable: true, cmp: dateCmp },
        { key: 'repeat', label: '반복', hideable: true, cmp: (a, b) => String(a.it.repeat || 'none').localeCompare(String(b.it.repeat || 'none')) },
        { key: 'amount', label: '금액', hideable: true, cmp: (a, b) => U.num(a.it.amount) - U.num(b.it.amount) },
        { key: 'status', label: '상태', hideable: true, cmp: (a, b) => (STORDER[a.it.status] || 0) - (STORDER[b.it.status] || 0) },
        { key: 'memo', label: '메모', hideable: true, cmp: (a, b) => (a.it.memo || '').localeCompare(b.it.memo || '') },
        { key: 'edit', label: '', fixed: true, w: 40 },
      ];
      const byKey = Object.fromEntries(COLS.map(c => [c.key, c]));
      const MOVABLE = ['title', 'cat', 'date', 'dday', 'repeat', 'amount', 'status', 'memo'];
      v.order = (v.order || []).filter(k => MOVABLE.includes(k));
      MOVABLE.forEach(k => { if (!v.order.includes(k)) v.order.push(k); });
      const ordered = [byKey.star, ...v.order.map(k => byKey[k]).filter(Boolean), byKey.edit];
      const vis = ordered.filter(c => !v.hidden.includes(c.key));
      const sort = v.sort || { key: 'date', dir: v.tab === 'past' ? 'desc' : 'asc' };
      if (sort.key === 'manual') { const idx = (r) => D().items.indexOf(r.it); list.sort((a, b) => (b.it.star - a.it.star) || (idx(a) - idx(b))); }
      else { const col = COLS.find(c => c.key === sort.key) || COLS[3]; const dir = sort.dir === 'desc' ? -1 : 1; list.sort((a, b) => (b.it.star - a.it.star) || dir * (col.cmp ? col.cmp(a, b) : dateCmp(a, b))); }

      const sortTh = (col) => {
        if (col.fixed) return h('th', { class: 'nogrip', style: `width:${col.w}px` });
        const act = sort.key === col.key;
        const th = h('th', { 'data-k': col.key, draggable: 'true', title: '끌어서 열 순서 변경', style: v.cols[col.key] ? `width:${v.cols[col.key]}px` : '' },
          h('div', { class: 'th', title: '클릭: 정렬 · 끌기: 순서 변경 · 우클릭: 열 메뉴', onclick: () => { v.sort = { key: col.key, dir: act && sort.dir === 'asc' ? 'desc' : 'asc' }; App.save(); App.render(); } },
            col.label, act ? App.ic(sort.dir === 'asc' ? 'arrowUp' : 'arrowDown', 'xs') : null));
        th.addEventListener('dragstart', (e) => { P._dragCol = col.key; th.classList.add('col-dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'col'); });
        th.addEventListener('dragend', () => { th.classList.remove('col-dragging'); document.querySelectorAll('.drop-l,.drop-r').forEach(x => x.classList.remove('drop-l', 'drop-r')); P._dragCol = null; });
        th.addEventListener('dragover', (e) => { if (!P._dragCol || P._dragCol === col.key) return; e.preventDefault(); const r = th.getBoundingClientRect(); const right = e.clientX > r.left + r.width / 2; th.classList.toggle('drop-r', right); th.classList.toggle('drop-l', !right); });
        th.addEventListener('dragleave', () => th.classList.remove('drop-l', 'drop-r'));
        th.addEventListener('drop', (e) => { e.preventDefault(); const from = P._dragCol; if (!from || from === col.key) return; const r = th.getBoundingClientRect(); const right = e.clientX > r.left + r.width / 2; const ord = v.order.filter(k => k !== from); ord.splice(ord.indexOf(col.key) + (right ? 1 : 0), 0, from); v.order = ord; P._dragCol = null; App.save(); App.render(); });
        th.oncontextmenu = (e) => { e.preventDefault(); App.menu(th, [
          { text: '오름차순 정렬', icon: 'arrowUp', onClick: () => { v.sort = { key: col.key, dir: 'asc' }; App.save(); App.render(); } },
          { text: '내림차순 정렬', icon: 'arrowDown', onClick: () => { v.sort = { key: col.key, dir: 'desc' }; App.save(); App.render(); } },
          act ? { text: '정렬 해제', icon: 'x', onClick: () => { v.sort = null; App.save(); App.render(); } } : null,
          col.hideable ? '-' : null,
          col.hideable ? { text: '이 열 숨기기', icon: 'eyeOff', onClick: () => { v.hidden.push(col.key); App.save(); App.render(); } } : null,
        ].filter(Boolean)); };
        return th;
      };
      const cellFor = (col, { it, occ, done }) => {
        const c = P.cat(it.catId); const dd = P.dday(occ);
        const st = (it.repeat && it.repeat !== 'none') ? { name: '반복 중', color: 'purple' } : STATUS[it.status] || STATUS.plan;
        switch (col.key) {
          case 'star': { const grip = h('span', { class: 'row-grip', title: '끌어서 순서 변경', draggable: 'true', html: App.icon('drag', 'xs') });
            grip.addEventListener('click', (e) => e.stopPropagation());
            grip.addEventListener('dragstart', (e) => { P._dragRow = it.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', it.id); });
            grip.addEventListener('dragend', () => { document.querySelectorAll('tr.row-drop').forEach(r => r.classList.remove('row-drop')); P._dragRow = null; });
            return h('td', { class: 'nowrap', style: 'width:54px' }, h('div', { style: 'display:flex;align-items:center;gap:2px' }, grip, h('button', { class: 'star-btn' + (it.star ? ' on' : ''), html: App.icon('star', 'sm'), onclick: (e) => { e.stopPropagation(); it.star = !it.star; App.save(); App.render(); } }))); }
          case 'title': return h('td', null, h('div', { class: 'cell-1line', style: 'font-weight:650' }, it.title || '제목 없음', it.place ? h('span', { class: 'muted small', style: 'font-weight:400;margin-left:6px' }, it.place) : null));
          case 'cat': return h('td', null, chip(c.name, c.color));
          case 'date': return h('td', { style: 'white-space:nowrap' }, fmtRange(occ));
          case 'dday': return h('td', null, done ? h('span', { class: 'muted' }, '-') : h('span', { class: 'dday' + (dd.n != null && dd.n <= 3 && dd.n >= 0 ? ' hot' : '') }, dd.text));
          case 'repeat': return h('td', { class: 'muted' }, it.repeat && it.repeat !== 'none' ? REPEAT[it.repeat] : '-');
          case 'amount': return h('td', { style: 'text-align:right;white-space:nowrap' }, it.amount ? U.won(it.amount) + '원' : h('span', { class: 'muted' }, '-'));
          case 'status': return h('td', null, chip(st.name, st.color));
          case 'memo': return h('td', null, it.memo ? h('div', { class: 'muted small cell-memo', title: it.memo }, it.memo.split('\n')[0]) : h('span', { class: 'muted' }, '-'));
          case 'edit': return h('td', { style: 'width:40px' }, h('span', { class: 'muted', html: App.icon('edit', 'sm') }));
        }
      };
      const tbody = h('tbody', null, list.length ? list.map((r) => {
        const tr = h('tr', { class: r.done ? 'done-row' : '', 'data-id': r.it.id, onclick: () => P.edit(r.it.id) }, vis.map(col => cellFor(col, r)));
        tr.addEventListener('dragover', (e) => { if (!P._dragRow || P._dragRow === r.it.id) return; e.preventDefault(); tr.classList.add('row-drop'); });
        tr.addEventListener('dragleave', () => tr.classList.remove('row-drop'));
        tr.addEventListener('drop', (e) => { if (!P._dragRow || P._dragRow === r.it.id) return; e.preventDefault(); tr.classList.remove('row-drop'); P.reorderRow(P._dragRow, r.it.id); P._dragRow = null; });
        return tr;
      }) : h('tr', null, h('td', { colspan: vis.length, class: 'empty', style: 'padding:40px' }, v.tab === 'upcoming' ? '다가오는 개인 일정이 없습니다. [새 일정]으로 추가해 보세요.' : '일정이 없습니다.')));
      const tbl = h('table', { class: 'tbl pc-tbl' }, h('thead', null, h('tr', null, vis.map(sortTh))), tbody);
      root.appendChild(h('div', { class: 'card', style: 'padding:0;overflow:auto' }, tbl));
      App.gridResize(tbl, { onCol: (idx, w, done) => { const col = vis[idx]; if (!col || col.fixed) return; v.cols[col.key] = Math.max(60, w); if (done) App.save(); } });
    },
  };

  /* 대시보드 위젯 */
  P.widget = () => {
    const al = P.alerts(14).slice(0, 6);
    return h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, '다가오는 개인 일정'), h('button', { class: 'link', onclick: () => App.go('personal') }, '전체 보기 →')),
      al.length ? al.map(({ it, occ }) => { const c = P.cat(it.catId); const dd = P.dday(occ); return h('div', { class: 'li', onclick: () => P.edit(it.id) },
        h('span', { class: 'dot', style: `width:8px;height:8px;border-radius:50%;flex:none;background:${App.color(c.color)}` }),
        h('div', { style: 'min-width:0;flex:1' }, h('div', { class: 'li-title' }, it.title), h('div', { class: 'li-sub' }, `${c.name} · ${fmtRange(occ)}`)),
        h('span', { class: 'dday' + (dd.n <= 3 ? ' hot' : '') }, dd.text)); })
        : h('div', { class: 'empty' }, '14일 이내 개인 일정이 없습니다.'));
  };
})();
