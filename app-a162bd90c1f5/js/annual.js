/* 정기업무(연간/월간) (v2.2.0→v2.2.1 이름 변경) : 연간일정표(매월 정기/단년 업무) + 월간일정표(매월 n일 업무) */
'use strict';
(() => {
  const { h, U } = App;
  const A = App.Annual = {};
  const D = () => App.db.annual;
  const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

  A.cat = (id) => D().cats.find(c => c.id === id) || { id: '', name: '미분류', color: 'gray' };
  const chip = (name, color) => h('span', { class: 'chip', style: App.chipStyle(color) }, name);

  // 완료 처리 — 발생 월(YYYY-MM)별로 기록. 대시보드 집계에서만 제외(연간일정표 자체에는 표시 안 함)
  A.doneKey = (it, cy, cm) => it.id + '@' + cy + '-' + String(cm).padStart(2, '0');
  A.isDone = (it, cy, cm) => { const d = D().done; return !!(d && d[A.doneKey(it, cy, cm)]); };
  A.setDone = (it, cy, cm, v) => { const d = D(); if (!d.done) d.done = {}; const k = A.doneKey(it, cy, cm); if (v) d.done[k] = true; else delete d.done[k]; App.save(); };

  // 레거시(cycle 문자열) → 신규 모델(repeat/intervalN/intervalUnit)로 정규화
  A.norm = (it) => {
    if (it.repeat === undefined) {
      if (!it.cycle || it.cycle === 'yearly') { it.repeat = true; it.intervalUnit = 'year'; it.intervalN = 1; }
      else if (/^n(\d+)$/.test(it.cycle)) { it.repeat = true; it.intervalUnit = 'year'; it.intervalN = +RegExp.$1; }
      else { it.repeat = true; it.intervalUnit = 'year'; it.intervalN = 1; }
      it.baseYear = it.baseYear || new Date().getFullYear();
    }
    it.intervalN = Math.max(1, it.intervalN || 1);
    it.intervalUnit = it.intervalUnit === 'month' ? 'month' : 'year';
    return it;
  };
  A.cycleText = (it) => { A.norm(it); if (!it.repeat) return '단년'; return it.intervalUnit === 'month' ? (it.intervalN === 1 ? '매월' : `${it.intervalN}개월마다`) : (it.intervalN === 1 ? '매년' : `${it.intervalN}년마다`); };

  // 특정 '달력' 연·월(cy, cm)에 이 업무가 해당되는가
  A.occursInMonth = (it, cy, cm) => {
    A.norm(it);
    if (!it.repeat) return cy === it.baseYear && cm === it.month;
    if (it.intervalUnit === 'year') return cm === it.month && cy >= it.baseYear && (cy - it.baseYear) % it.intervalN === 0;
    // 개월 주기: 기준(baseYear, month)로부터 N개월마다
    const base = it.baseYear * 12 + (it.month - 1), target = cy * 12 + (cm - 1), diff = target - base;
    return diff >= 0 && diff % it.intervalN === 0;
  };

  // 표시 연도의 월 셀 목록 (학년도: 3월~익년2월 / 년도: 1~12월)
  const cellsFor = (year, type) => type === 'school'
    ? [3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => ({ cy: year, cm: m })).concat([1, 2].map(m => ({ cy: year + 1, cm: m })))
    : MONTHS.map(m => ({ cy: year, cm: m }));
  const yearLabel = (year, type) => type === 'school' ? `${year}학년도` : `${year}년`;
  // 오늘이 속한 표시연도
  const curYearOf = (type) => { const d = new Date(), y = d.getFullYear(), m = d.getMonth() + 1; return type === 'school' ? (m >= 3 ? y : y - 1) : y; };
  // 학년도 ↔ 실제 연도 (학년도 2026의 1·2월 = 2027년)
  const toCal = (schoolY, month) => month <= 2 ? schoolY + 1 : schoolY;
  const toSchool = (calY, month) => month <= 2 ? calY - 1 : calY;
  const view = () => D().view;
  const isSchool = () => (view().yearType || 'school') === 'school';

  const blank = (month, calY) => ({ id: U.uid(), month: month || (new Date().getMonth() + 1), catId: D().cats[0] ? D().cats[0].id : '', title: '', repeat: true, intervalN: 1, intervalUnit: 'year', baseYear: calY || new Date().getFullYear(), note: '', star: false, createdAt: Date.now() });

  /* 추가 · 편집 — presetYear: 누른 칸의 실제 연도 */
  A.edit = (id, presetMonth, presetYear) => {
    const isNew = !id;
    const src = isNew ? blank(presetMonth, presetYear) : A.norm(D().items.find(x => x.id === id));
    if (!src) return;
    const c = U.clone(src);
    const school = isSchool();
    const titleInp = h('textarea', { class: 'textarea', rows: 2, placeholder: '주요 계획 (예: 재학생 등록금 고지서 발송 및 수납 관리)', value: c.title || '', oninput: (e) => { c.title = e.target.value; } });
    const catSel = h('select', { class: 'select', onchange: (e) => { c.catId = e.target.value; } }, D().cats.map(x => h('option', { value: x.id, selected: x.id === c.catId }, x.name)));
    // 기준(시작) 연도: 학년도 보기면 '학년도'로 입력받고 실제 연도로 바꿔 저장
    const shownY = () => school ? toSchool(c.baseYear, c.month) : c.baseYear;
    const baseInp = h('input', { class: 'input', type: 'number', min: '2000', max: '2100', style: 'width:96px', value: shownY() });
    const guide = h('div', { class: 'ann-guide' });
    const updGuide = () => {
      const sy = +baseInp.value || new Date().getFullYear();
      c.baseYear = school ? toCal(sy, c.month) : sy;
      const start = `${c.baseYear}년 ${c.month}월`;
      guide.innerHTML = '';
      guide.appendChild(h('span', null, App.ic('info', 'xs'), school
        ? ` 학년도 기준 입력입니다. ${sy}학년도 = ${sy}년 3월 ~ ${sy + 1}년 2월 → 이 업무는 ${start}${c.repeat ? '부터 반복됩니다' : '에만 표시됩니다'}.`
        : ` 년도(1~12월) 기준 입력입니다. 이 업무는 ${start}${c.repeat ? '부터 반복됩니다' : '에만 표시됩니다'}.`));
    };
    baseInp.addEventListener('input', updGuide);
    const monthSel = h('select', { class: 'select', onchange: (e) => { const sy = +baseInp.value; c.month = +e.target.value; c.baseYear = school ? toCal(sy, c.month) : sy; updGuide(); } }, MONTHS.map(m => h('option', { value: m, selected: m === c.month }, m + '월')));
    // 반복 여부 + 주기 직접 입력
    const repChk = h('input', { type: 'checkbox', checked: c.repeat ? 'checked' : null });
    const nInp = h('input', { class: 'input', type: 'number', min: '1', max: '120', value: c.intervalN || 1, style: 'width:72px', oninput: (e) => { c.intervalN = Math.max(1, +e.target.value || 1); } });
    const unitSel = h('select', { class: 'select', style: 'width:92px', onchange: (e) => { c.intervalUnit = e.target.value; } }, [['year', '년'], ['month', '개월']].map(([v, l]) => h('option', { value: v, selected: v === c.intervalUnit }, l)));
    const repWrap = h('div', { class: 'ann-rep', style: c.repeat ? '' : 'display:none' }, h('span', null, '주기'), nInp, unitSel, h('span', { class: 'muted small' }, '마다'));
    repChk.addEventListener('change', () => { c.repeat = repChk.checked; repWrap.style.display = c.repeat ? '' : 'none'; updGuide(); });
    const baseRow = h('div', { class: 'row', style: 'gap:8px;align-items:center;margin-top:8px' }, h('span', { class: 'small', style: 'font-weight:600' }, school ? '기준(시작) 학년도' : '기준(시작) 연도'), baseInp, h('span', { class: 'muted small' }, school ? '학년도' : '년'));
    updGuide();

    const noteInp = h('textarea', { class: 'textarea', rows: 2, placeholder: '메모 (담당, 참고사항 등)', value: c.note || '', oninput: (e) => { c.note = e.target.value; } });
    const starBtn = h('button', { class: 'btn' + (c.star ? ' primary' : ''), onclick: () => { c.star = !c.star; starBtn.className = 'btn' + (c.star ? ' primary' : ''); } }, App.ic('star', 'sm'), '중요');

    const m = App.modal({
      title: isNew ? '월별 업무 추가' : '월별 업무 편집', width: 640,
      body: h('div', { class: 'card-form' }, h('div', { class: 'card-form-grid' },
        h('label', { class: 'fld' }, h('span', { class: 'fld-l' }, '월'), monthSel),
        h('label', { class: 'fld' }, h('span', { class: 'fld-l' }, '업무별(분류)'), catSel),
        h('div', { class: 'fld wide' }, h('label', { class: 'ann-rep-chk' }, repChk, h('b', null, ' 반복 업무'), h('span', { class: 'muted small' }, ' — 체크 해제 시 단년(1회) 업무')), repWrap, baseRow, guide),
        h('div', { class: 'fld wide' }, h('span', { class: 'fld-l' }, '주요 계획'), titleInp),
        h('div', { class: 'fld wide' }, h('span', { class: 'fld-l' }, '메모'), noteInp),
        h('div', { class: 'fld wide' }, starBtn))),
      foot: [
        !isNew ? h('button', { class: 'btn danger', style: 'margin-right:auto', onclick: async () => { if (await App.confirm('이 업무를 삭제할까요?', { danger: true, ok: '삭제' })) { D().items = D().items.filter(x => x.id !== src.id); App.save(); m.close(); App.render(); } } }, App.ic('trash', 'sm'), '삭제') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, '취소'),
        h('button', { class: 'btn primary', onclick: () => { if (!(c.title || '').trim()) { App.toast('주요 계획을 입력해 주세요.', 'info'); return; } updGuide(); if (isNew) D().items.push(c); else { const i = D().items.findIndex(x => x.id === src.id); if (i >= 0) D().items[i] = c; } App.save(); m.close(); App.render(); App.toast(isNew ? '추가되었습니다.' : '저장되었습니다.'); } }, App.ic('check', 'sm'), isNew ? '추가' : '저장'),
      ].filter(Boolean),
    });
    setTimeout(() => titleInp.focus(), 0);
  };

  /* ───────── 월간일정표: 매월 n일 처리 업무 (렌탈료·인건비 등) ───────── */
  const MD = () => D().monthly;
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const ym = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
  A.mNorm = (it) => { it.day = it.day == null ? 1 : it.day; it.intervalN = Math.max(1, it.intervalN || 1); it.weekend = it.weekend || 'keep'; it.startYm = it.startYm || ''; it.endYm = it.endYm || ''; return it; };
  // 이 달에 해당되는가 (시작·종료 월, n개월마다)
  A.mActive = (it, y, m) => {
    A.mNorm(it); const cur = ym(y, m);
    if (it.startYm && cur < it.startYm) return false;
    if (it.endYm && cur > it.endYm) return false;
    if (it.intervalN > 1 && it.startYm) { const [sy, sm] = it.startYm.split('-').map(Number); const diff = (y * 12 + m) - (sy * 12 + sm); if (diff % it.intervalN !== 0) return false; }
    return true;
  };
  // 실제 처리일 (말일·없는 날은 말일로, 주말이면 앞/뒤 평일로)
  A.mDate = (it, y, m) => {
    A.mNorm(it); const last = new Date(y, m, 0).getDate();
    let d = it.day === 0 ? last : Math.min(it.day, last);
    let dt = new Date(y, m - 1, d);
    if (it.weekend !== 'keep') { const step = it.weekend === 'prev' ? -1 : 1; while (dt.getDay() === 0 || dt.getDay() === 6) dt = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + step); }
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  };
  A.mDayText = (it) => { A.mNorm(it); return (it.intervalN > 1 ? `${it.intervalN}개월마다 ` : '매월 ') + (it.day === 0 ? '말일' : it.day + '일') + (it.weekend === 'prev' ? ' (주말→앞 평일)' : it.weekend === 'next' ? ' (주말→다음 평일)' : ''); };
  A.monthlyFor = (y, m) => (MD().items || []).filter(it => A.mActive(it, y, m)).map(it => ({ it, date: A.mDate(it, y, m) })).sort((a, b) => a.date.localeCompare(b.date) || (b.it.star ? 1 : 0) - (a.it.star ? 1 : 0));
  A.mDoneKey = (it, y, m) => it.id + '@' + ym(y, m);
  A.mIsDone = (it, y, m) => !!(MD().done && MD().done[A.mDoneKey(it, y, m)]);
  A.mSetDone = (it, y, m, v) => { const d = MD(); if (!d.done) d.done = {}; const k = A.mDoneKey(it, y, m); if (v) d.done[k] = true; else delete d.done[k]; App.save(); };
  const fmtMD = (ds) => { const d = U.parse(ds); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };

  A.mEdit = (id, presetDay) => {
    const isNew = !id;
    const now = new Date();
    const src = isNew ? { id: U.uid(), day: presetDay ?? now.getDate(), catId: D().cats[0] ? D().cats[0].id : '', title: '', note: '', star: false, weekend: 'keep', intervalN: 1, startYm: '', endYm: '', createdAt: Date.now() } : A.mNorm(MD().items.find(x => x.id === id));
    if (!src) return;
    const c = U.clone(src);
    const titleInp = h('textarea', { class: 'textarea', rows: 2, placeholder: '업무 내용 (예: 복합기 렌탈료 지급, 계약직 인건비 지급)', value: c.title || '', oninput: (e) => { c.title = e.target.value; } });
    const catSel = h('select', { class: 'select', onchange: (e) => { c.catId = e.target.value; } }, D().cats.map(x => h('option', { value: x.id, selected: x.id === c.catId }, x.name)));
    const daySel = h('select', { class: 'select', onchange: (e) => { c.day = +e.target.value; upd(); } }, [...Array.from({ length: 31 }, (_, i) => [i + 1, (i + 1) + '일']), [0, '말일']].map(([v, l]) => h('option', { value: v, selected: v === c.day }, l)));
    const wkSel = h('select', { class: 'select', onchange: (e) => { c.weekend = e.target.value; upd(); } }, [['keep', '그대로'], ['prev', '앞 평일(금)로'], ['next', '다음 평일(월)로']].map(([v, l]) => h('option', { value: v, selected: v === c.weekend }, l)));
    const nInp = h('input', { class: 'input', type: 'number', min: '1', max: '12', value: c.intervalN, style: 'width:70px', oninput: (e) => { c.intervalN = Math.max(1, +e.target.value || 1); if (c.intervalN > 1 && !c.startYm) { c.startYm = ym(now.getFullYear(), now.getMonth() + 1); sInp.value = c.startYm; } upd(); } });
    const sInp = h('input', { class: 'input', type: 'month', value: c.startYm, style: 'width:150px', oninput: (e) => { c.startYm = e.target.value; upd(); } });
    const eInp = h('input', { class: 'input', type: 'month', value: c.endYm, style: 'width:150px', oninput: (e) => { c.endYm = e.target.value; upd(); } });
    const guide = h('div', { class: 'ann-guide' });
    const upd = () => { const ups = []; let y = now.getFullYear(), m = now.getMonth() + 1; for (let i = 0; i < 24 && ups.length < 3; i++) { if (A.mActive(c, y, m)) ups.push(fmtMD(A.mDate(c, y, m))); m++; if (m > 12) { m = 1; y++; } } guide.textContent = `${A.mDayText(c)} · 다음 처리일: ${ups.join(', ') || '없음'}`; };
    upd();
    const noteInp = h('textarea', { class: 'textarea', rows: 2, placeholder: '메모 (금액, 거래처, 결재 방법 등)', value: c.note || '', oninput: (e) => { c.note = e.target.value; } });
    const starBtn = h('button', { class: 'btn' + (c.star ? ' primary' : ''), onclick: () => { c.star = !c.star; starBtn.className = 'btn' + (c.star ? ' primary' : ''); } }, App.ic('star', 'sm'), '중요');
    const m = App.modal({
      title: isNew ? '월간 업무 추가' : '월간 업무 편집', width: 640,
      body: h('div', { class: 'card-form' }, h('div', { class: 'card-form-grid' },
        h('label', { class: 'fld' }, h('span', { class: 'fld-l' }, '처리일 (매월)'), daySel),
        h('label', { class: 'fld' }, h('span', { class: 'fld-l' }, '업무별(분류)'), catSel),
        h('label', { class: 'fld' }, h('span', { class: 'fld-l' }, '주말이면'), wkSel),
        h('div', { class: 'fld' }, h('span', { class: 'fld-l' }, '반복 간격'), h('div', { class: 'row', style: 'gap:6px;align-items:center' }, nInp, h('span', { class: 'muted small' }, '개월마다 (1 = 매월)'))),
        h('div', { class: 'fld wide' }, h('span', { class: 'fld-l' }, '기간 (선택)'), h('div', { class: 'row', style: 'gap:6px;align-items:center' }, sInp, h('span', null, '~'), eInp, h('span', { class: 'muted small' }, '비우면 계속'))),
        h('div', { class: 'fld wide' }, guide),
        h('div', { class: 'fld wide' }, h('span', { class: 'fld-l' }, '업무 내용'), titleInp),
        h('div', { class: 'fld wide' }, h('span', { class: 'fld-l' }, '메모'), noteInp),
        h('div', { class: 'fld wide' }, starBtn))),
      foot: [
        !isNew ? h('button', { class: 'btn danger', style: 'margin-right:auto', onclick: async () => { if (await App.confirm('이 월간 업무를 삭제할까요?', { danger: true, ok: '삭제' })) { MD().items = MD().items.filter(x => x.id !== src.id); App.save(); m.close(); App.render(); } } }, App.ic('trash', 'sm'), '삭제') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, '취소'),
        h('button', { class: 'btn primary', onclick: () => { if (!(c.title || '').trim()) { App.toast('업무 내용을 입력해 주세요.', 'info'); return; } if (c.endYm && c.startYm && c.endYm < c.startYm) { App.toast('기간의 끝이 시작보다 빠릅니다.', 'info'); return; } if (isNew) MD().items.push(c); else { const i = MD().items.findIndex(x => x.id === src.id); if (i >= 0) MD().items[i] = c; } App.save(); m.close(); App.render(); App.toast(isNew ? '추가되었습니다.' : '저장되었습니다.'); } }, App.ic('check', 'sm'), isNew ? '추가' : '저장'),
      ].filter(Boolean),
    });
    setTimeout(() => titleInp.focus(), 0);
  };

  /* 분류 관리 (연간·월간 공용) */
  const editCats = () => {
    const list = h('div', { class: 'ne-list' });
    const used = (id) => D().items.filter(x => x.catId === id).length + (MD().items || []).filter(x => x.catId === id).length;
    const draw = () => {
      list.innerHTML = '';
      D().cats.forEach((cc, i) => {
        const sw = h('button', { class: 'color-sw', style: `background:${App.color(cc.color)}`, onclick: () => App.pop(sw, App.palette(cc.color, (col) => { cc.color = col; sw.style.background = App.color(col); App.save(); App.closePop(); })) });
        const nm = h('input', { class: 'input sm', value: cc.name, onchange: (e) => { cc.name = e.target.value.trim() || cc.name; App.save(); } });
        list.appendChild(h('div', { class: 'ne-row' }, h('span', { class: 'ne-drag', html: App.icon('drag', 'sm') }), sw, nm,
          h('button', { class: 'btn ghost xs', onclick: async () => { const n = used(cc.id); if (n && !(await App.confirm(`'${cc.name}' 분류의 업무 ${n}건은 '미분류'가 됩니다. 삭제할까요?`, { danger: true, ok: '삭제' }))) return; D().items.forEach(x => { if (x.catId === cc.id) x.catId = ''; }); (MD().items || []).forEach(x => { if (x.catId === cc.id) x.catId = ''; }); D().cats.splice(i, 1); App.save(); draw(); } }, App.ic('trash', 'xs'))));
      });
      App.dragSort(list, '.ne-row', (f, t) => { const [x] = D().cats.splice(f, 1); D().cats.splice(t, 0, x); App.save(); draw(); });
    };
    draw();
    App.modal({ title: '업무별(분류) 관리', width: 460, body: h('div', null, list, h('button', { class: 'btn sm', style: 'margin-top:10px', onclick: () => { D().cats.push({ id: U.uid(), name: '새 분류', color: App.COLORS[(D().cats.length * 3) % 10].id }); App.save(); draw(); } }, App.ic('plus', 'sm'), '분류 추가')), onClose: () => App.render() });
  };

  // 이번 달 대상 박스 (완료 체크 → 이 박스에서만 취소선, 대시보드 집계에서 제외)
  const nowBox = (title, rows) => h('div', { class: 'card ann-now', style: 'margin-bottom:16px' },
    h('div', { class: 'card-title', style: 'margin-bottom:4px' }, App.ic('flag', 'sm'), title),
    h('div', { class: 'muted small', style: 'margin-bottom:8px' }, '처리한 업무는 체크하세요. 체크한 업무는 대시보드에서 숨겨집니다. (아래 일정표에는 영향 없음)'),
    h('div', { class: 'ann-now-list' }, rows));
  const nowRow = ({ done, onToggle, tag, title, sub, onOpen, overdue }) => {
    const cb = h('input', { type: 'checkbox', class: 'ann-chk', checked: done ? 'checked' : null, title: '완료 처리', onclick: (e) => e.stopPropagation(), onchange: () => onToggle(cb.checked) });
    return h('div', { class: 'li sm ann-now-row' + (done ? ' done' : '') + (overdue && !done ? ' overdue' : '') }, cb, tag,
      h('div', { class: 'li-title', style: 'flex:1;min-width:0;cursor:pointer', onclick: onOpen }, title), sub ? h('span', { class: 'muted small' }, sub) : null);
  };

  /* 페이지: 정기업무 (연간일정표 | 월간일정표) */
  App.pages.annual = {
    render(root) {
      const v = view(); v.sub = v.sub || 'year';
      root.appendChild(App.pageHead('정기업무(연간/월간)', v.sub === 'month' ? '매월 같은 날짜에 처리하는 업무(렌탈료·인건비 등)를 관리합니다. 말일·주말 처리 규칙과 n개월마다 반복도 정할 수 있어요.' : '매월 정기/단년 업무를 등록해 해마다 놓치지 않게 관리합니다. 반복 주기(개월·년)를 직접 정할 수 있고, 학년도/년도 기준을 바꿔 볼 수 있어요.', [
        h('button', { class: 'btn', onclick: editCats }, App.ic('edit', 'sm'), '분류 관리'),
        h('button', { class: 'btn primary', onclick: () => v.sub === 'month' ? A.mEdit(null) : A.edit(null, new Date().getMonth() + 1, new Date().getFullYear()) }, App.ic('plus', 'sm'), '업무 추가')]));
      root.appendChild(h('div', { class: 'tabs', style: 'margin-bottom:16px' },
        [['year', '연간일정표', 'annual'], ['month', '월간일정표', 'calendar']].map(([k, l, ic]) => h('div', { class: 'tab' + (v.sub === k ? ' active' : ''), onclick: () => { v.sub = k; App.save(); App.render(); } }, App.ic(ic, 'sm'), l))));
      if (v.sub === 'month') renderMonthly(root); else renderYearly(root);
    },
  };

  const renderYearly = (root) => {
    const v = view(); const type = v.yearType = (v.yearType || 'school'); const mode = v.mode = (v.mode || 'grid');
    v.year = v.year || curYearOf(type);
    const year = v.year, curY = curYearOf(type);
    const items = D().items;
    const cells = cellsFor(year, type);
    const dueCount = items.filter(it => cells.some(cl => A.occursInMonth(it, cl.cy, cl.cm))).length;
    const nowCell = cells.find(cl => cl.cy === new Date().getFullYear() && cl.cm === new Date().getMonth() + 1);
    const thisMonthItems = nowCell && year === curY ? items.filter(it => A.occursInMonth(it, nowCell.cy, nowCell.cm)) : [];

    root.appendChild(h('div', { class: 'row wrap', style: 'justify-content:space-between;margin-bottom:16px;gap:12px' },
      h('div', { class: 'row', style: 'gap:10px' },
        h('div', { class: 'yearnav' },
          h('button', { class: 'btn ghost sm', onclick: () => { v.year = year - 1; App.save(); App.render(); } }, App.ic('chevL', 'sm')),
          h('b', { style: 'min-width:96px;text-align:center' }, yearLabel(year, type)),
          h('button', { class: 'btn ghost sm', onclick: () => { v.year = year + 1; App.save(); App.render(); } }, App.ic('chevR', 'sm')),
          year !== curY ? h('button', { class: 'btn ghost sm', onclick: () => { v.year = curY; App.save(); App.render(); } }, '올해') : null),
        h('div', { class: 'ann-switch' },
          h('button', { class: type === 'school' ? 'on' : '', onclick: () => { if (type !== 'school') { v.yearType = 'school'; v.year = year; App.save(); App.render(); } } }, '학년도'),
          h('button', { class: type === 'cal' ? 'on' : '', onclick: () => { if (type !== 'cal') { v.yearType = 'cal'; v.year = year; App.save(); App.render(); } } }, '년도'))),
      h('div', { class: 'row', style: 'gap:8px' },
        h('span', { class: 'ann-sum' }, `${yearLabel(year, type)} 대상 `, h('b', null, dueCount), '건'),
        h('div', { class: 'seg' },
          h('button', { class: mode === 'grid' ? 'on' : '', onclick: () => { v.mode = 'grid'; App.save(); App.render(); } }, App.ic('idcard', 'sm'), '카드'),
          h('button', { class: mode === 'list' ? 'on' : '', onclick: () => { v.mode = 'list'; App.save(); App.render(); } }, App.ic('table', 'sm'), '목록')))));

    if (thisMonthItems.length) {
      const pend = thisMonthItems.filter(it => !A.isDone(it, nowCell.cy, nowCell.cm)).length;
      const sorted = [...thisMonthItems].sort((a, b) => (A.isDone(a, nowCell.cy, nowCell.cm) ? 1 : 0) - (A.isDone(b, nowCell.cy, nowCell.cm) ? 1 : 0));
      root.appendChild(nowBox(`${nowCell.cm}월 업무 — 이번 달 대상 ${thisMonthItems.length}건` + (pend < thisMonthItems.length ? ` (완료 ${thisMonthItems.length - pend})` : ''),
        sorted.map(it => nowRow({ done: A.isDone(it, nowCell.cy, nowCell.cm), onToggle: (val) => { A.setDone(it, nowCell.cy, nowCell.cm, val); App.render(); },
          tag: h('span', { class: 'tag', style: App.chipStyle(A.cat(it.catId).color) }, A.cat(it.catId).name), title: it.title, sub: A.cycleText(it), onOpen: () => A.edit(it.id) }))));
    }
    if (mode === 'list') root.appendChild(listView(items, cells, year, type));
    else root.appendChild(gridView(items, cells, year, type));
  };

  const renderMonthly = (root) => {
    const v = view(); const mode = v.mMode = (v.mMode || 'grid');
    const now = new Date(); if (!v.mYm) v.mYm = ym(now.getFullYear(), now.getMonth() + 1);
    let [y, m] = v.mYm.split('-').map(Number);
    const isCurMonth = y === now.getFullYear() && m === now.getMonth() + 1;
    const go = (d) => { m += d; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } v.mYm = ym(y, m); App.save(); App.render(); };
    const list = A.monthlyFor(y, m);
    const today = U.today();
    root.appendChild(h('div', { class: 'row wrap', style: 'justify-content:space-between;margin-bottom:16px;gap:12px' },
      h('div', { class: 'yearnav' },
        h('button', { class: 'btn ghost sm', onclick: () => go(-1) }, App.ic('chevL', 'sm')),
        h('b', { style: 'min-width:110px;text-align:center' }, `${y}년 ${m}월`),
        h('button', { class: 'btn ghost sm', onclick: () => go(1) }, App.ic('chevR', 'sm')),
        !isCurMonth ? h('button', { class: 'btn ghost sm', onclick: () => { v.mYm = ym(now.getFullYear(), now.getMonth() + 1); App.save(); App.render(); } }, '이번 달') : null),
      h('div', { class: 'row', style: 'gap:8px' },
        h('span', { class: 'ann-sum' }, `${m}월 대상 `, h('b', null, list.length), '건'),
        h('div', { class: 'seg' },
          h('button', { class: mode === 'grid' ? 'on' : '', onclick: () => { v.mMode = 'grid'; App.save(); App.render(); } }, App.ic('idcard', 'sm'), '카드'),
          h('button', { class: mode === 'list' ? 'on' : '', onclick: () => { v.mMode = 'list'; App.save(); App.render(); } }, App.ic('table', 'sm'), '목록')))));
    if (list.length) {
      const pend = list.filter(x => !A.mIsDone(x.it, y, m)).length;
      const sorted = [...list].sort((a, b) => (A.mIsDone(a.it, y, m) ? 1 : 0) - (A.mIsDone(b.it, y, m) ? 1 : 0) || a.date.localeCompare(b.date));
      root.appendChild(nowBox(`${m}월 업무 — ${isCurMonth ? '이번 달' : '이 달'} 대상 ${list.length}건` + (pend < list.length ? ` (완료 ${list.length - pend})` : ''),
        sorted.map(({ it, date }) => nowRow({ done: A.mIsDone(it, y, m), overdue: isCurMonth && date < today, onToggle: (val) => { A.mSetDone(it, y, m, val); App.render(); },
          tag: h('span', { class: 'ann-date' + (date === today ? ' today' : '') }, fmtMD(date)), title: h('span', null, h('span', { class: 'tag', style: App.chipStyle(A.cat(it.catId).color) + ';margin-right:6px' }, A.cat(it.catId).name), it.title), sub: A.mDayText(it), onOpen: () => A.mEdit(it.id) }))));
    }
    const all = (MD().items || []).map(A.mNorm).sort((a, b) => (a.day === 0 ? 32 : a.day) - (b.day === 0 ? 32 : b.day));
    if (!all.length) { root.appendChild(h('div', { class: 'card', style: 'padding:50px 20px' }, h('div', { class: 'empty' }, App.ic('calendar'), h('div', { style: 'font-size:16px;font-weight:700;margin:8px 0 4px' }, '등록된 월간 업무가 없습니다.'), '렌탈료·인건비처럼 매달 같은 날 처리하는 업무를 [업무 추가]로 등록해 보세요.'))); return; }
    if (mode === 'list') {
      root.appendChild(h('div', { class: 'card', style: 'padding:0;overflow:auto' }, h('table', { class: 'tbl ann-list' },
        h('colgroup', null, h('col', { style: 'width:110px' }), h('col', { style: 'width:110px' }), h('col', { style: 'width:120px' }), h('col', null), h('col', { style: 'width:170px' })),
        h('thead', null, h('tr', null, ['처리일', `${m}월 날짜`, '업무별', '업무 내용', '규칙'].map(x => h('th', null, h('div', { class: 'th', style: 'cursor:default' }, x))))),
        h('tbody', null, all.map(it => { const act = A.mActive(it, y, m); const ds = act ? A.mDate(it, y, m) : null; return h('tr', { class: (it.star ? 'ann-star ' : '') + (act ? '' : 'inactive'), onclick: () => A.mEdit(it.id) },
          h('td', null, h('div', { class: 'cell', style: 'font-weight:700' }, it.day === 0 ? '말일' : it.day + '일')),
          h('td', null, h('div', { class: 'cell' }, ds ? fmtMD(ds) : h('span', { class: 'muted small' }, '이 달 없음'))),
          h('td', null, h('div', { class: 'cell' }, chip(A.cat(it.catId).name, A.cat(it.catId).color))),
          h('td', null, h('div', { class: 'cell' }, it.star ? h('span', { style: 'color:#facc15;margin-right:4px', html: App.icon('star', 'xs') }) : null, it.title || '(제목 없음)')),
          h('td', null, h('div', { class: 'cell muted small' }, A.mDayText(it)))); })))));
      return;
    }
    // 카드: 처리일(날짜)별 묶음
    const groups = {}; list.forEach(x => { (groups[x.date] = groups[x.date] || []).push(x.it); });
    const grid = h('div', { class: 'ann-grid' });
    Object.keys(groups).sort().forEach(ds => {
      const d = U.parse(ds); const isT = ds === today;
      grid.appendChild(h('div', { class: 'ann-month' + (isT ? ' cur' : '') },
        h('div', { class: 'ann-month-head' }, h('span', { class: 'ann-month-n' }, `${d.getDate()}일`, h('span', { class: 'muted small' }, ` (${WD[d.getDay()]})`), isT ? h('span', { class: 'ann-cur-badge' }, '오늘') : null), h('button', { class: 'btn ghost xs', title: '이 날 업무 추가', onclick: () => A.mEdit(null, d.getDate()) }, App.ic('plus', 'xs'))),
        h('div', { class: 'ann-items' }, groups[ds].map(it => h('div', { class: 'ann-item' + (it.star ? ' ann-star' : ''), onclick: () => A.mEdit(it.id) },
          h('div', { class: 'ann-item-top' }, chip(A.cat(it.catId).name, A.cat(it.catId).color), it.star ? h('span', { style: 'color:#facc15', html: App.icon('star', 'xs') }) : null, h('span', { class: 'ann-cyc' }, A.mDayText(it))),
          h('div', { class: 'ann-item-title' }, it.title || '(제목 없음)'))))));
    });
    const inactive = all.filter(it => !A.mActive(it, y, m));
    root.appendChild(grid);
    if (inactive.length) root.appendChild(h('div', { class: 'muted small', style: 'margin-top:10px' }, `이 달에 해당하지 않는 업무 ${inactive.length}건 (기간 밖이거나 n개월마다 업무) — 목록 보기에서 확인할 수 있어요.`));
  };

  const itemRow = (it) => h('div', { class: 'ann-item' + (it.star ? ' ann-star' : ''), onclick: () => A.edit(it.id) },
    h('div', { class: 'ann-item-top' }, chip(A.cat(it.catId).name, A.cat(it.catId).color),
      it.star ? h('span', { style: 'color:#facc15', html: App.icon('star', 'xs') }) : null,
      h('span', { class: 'ann-cyc' + (it.repeat ? '' : ' once') }, A.cycleText(it))),
    h('div', { class: 'ann-item-title' }, it.title || '(제목 없음)'));

  // 카드(그리드) 보기 — 완료 체크와 무관하게 표시 (일정표 자체에는 표시 안 함)
  const gridView = (items, cells, year, type) => {
    const grid = h('div', { class: 'ann-grid' });
    const nowY = new Date().getFullYear(), nowM = new Date().getMonth() + 1;
    cells.forEach(cl => {
      const list = items.filter(it => A.occursInMonth(it, cl.cy, cl.cm)).sort((a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0) || A.cat(a.catId).name.localeCompare(A.cat(b.catId).name));
      const isCur = cl.cy === nowY && cl.cm === nowM;
      grid.appendChild(h('div', { class: 'ann-month' + (isCur ? ' cur' : '') },
        h('div', { class: 'ann-month-head' }, h('span', { class: 'ann-month-n' }, cl.cm + '월', type === 'school' && cl.cm <= 2 ? h('span', { class: 'muted small' }, `'${String(cl.cy).slice(2)}`) : null, isCur ? h('span', { class: 'ann-cur-badge' }, '이번 달') : null), h('button', { class: 'btn ghost xs', title: `${cl.cy}년 ${cl.cm}월 업무 추가`, onclick: () => A.edit(null, cl.cm, cl.cy) }, App.ic('plus', 'xs'))),
        list.length ? h('div', { class: 'ann-items' }, list.map(it => itemRow(it))) : h('div', { class: 'ann-empty', onclick: () => A.edit(null, cl.cm, cl.cy) }, '+ 업무 없음')));
    });
    return grid;
  };

  // 목록 보기 (월 | 업무별 | 주요 계획 | 주기)
  const listView = (items, cells, year, type) => {
    const nowY = new Date().getFullYear(), nowM = new Date().getMonth() + 1;
    const rows = [];
    cells.forEach(cl => {
      const list = items.filter(it => A.occursInMonth(it, cl.cy, cl.cm)).sort((a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0));
      const isCur = cl.cy === nowY && cl.cm === nowM;
      list.forEach((it, i) => rows.push(h('tr', { class: (isCur ? 'cur ' : '') + (it.star ? 'ann-star' : ''), onclick: () => A.edit(it.id) },
        i === 0 ? h('td', { class: 'ann-l-m', rowSpan: list.length }, h('div', { class: 'cell', style: 'font-weight:700;justify-content:center' }, cl.cm + '월', isCur ? h('span', { class: 'ann-cur-badge', style: 'margin-left:4px' }, '이번 달') : null)) : null,
        h('td', null, h('div', { class: 'cell' }, chip(A.cat(it.catId).name, A.cat(it.catId).color))),
        h('td', null, h('div', { class: 'cell' }, it.star ? h('span', { style: 'color:#facc15;margin-right:4px', html: App.icon('star', 'xs') }) : null, it.title || '(제목 없음)')),
        h('td', null, h('div', { class: 'cell' }, h('span', { class: 'ann-cyc' + (it.repeat ? '' : ' once') }, A.cycleText(it)))))));
      if (!list.length) rows.push(h('tr', { class: isCur ? 'cur' : '', onclick: () => A.edit(null, cl.cm, cl.cy) }, h('td', { class: 'ann-l-m' }, h('div', { class: 'cell', style: 'font-weight:700;justify-content:center' }, cl.cm + '월')), h('td', { colspan: 3 }, h('div', { class: 'cell muted' }, '— 등록된 업무 없음 (클릭하여 추가)'))));
    });
    return h('div', { class: 'card', style: 'padding:0;overflow:auto' }, h('table', { class: 'tbl ann-list' },
      h('colgroup', null, h('col', { style: 'width:90px' }), h('col', { style: 'width:120px' }), h('col', null), h('col', { style: 'width:120px' })),
      h('thead', null, h('tr', null, ['월', '업무별', '주요 계획', '주기'].map(x => h('th', null, h('div', { class: 'th', style: 'cursor:default' }, x))))),
      h('tbody', null, rows)));
  };
})();
