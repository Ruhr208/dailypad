/* 통합 캘린더 */
'use strict';
(() => {
  const { h, U } = App;
  const Cal = App.Cal = {};
  const state = { y: new Date().getFullYear(), m: new Date().getMonth(), sel: U.today() };
  Cal.state = state;

  Cal.cat = (id) => App.db.eventCats.find(c => c.id === id) || App.db.eventCats[0];
  Cal.visible = (catId) => App.db.settings.calFilters[catId] !== false;

  // 모든 일정 (직접 등록 + 업무관리 연동)
  Cal.allEvents = () => {
    const out = [];
    for (const e of App.db.events) { if (e.repeat && e.repeat.type === 'monthly') out.push(...Cal.expandMonthly(e)); else out.push({ ...e, end: e.end && e.end >= e.start ? e.end : e.start, kind: 'event' }); }
    for (const t of App.db.tasks) {
      if (App.Tasks && App.Tasks.isDone(t)) continue; // 완료 업무는 캘린더에서 숨김
      const s = t.periodStart || t.periodEnd || t.due; if (!s) continue;
      let e = t.periodEnd || t.periodStart || t.due;
      if (!t.periodStart && !t.periodEnd) e = t.due;
      out.push({ id: 'task:' + t.id, taskId: t.id, title: t.name || '제목 없음', start: s <= e ? s : e, end: s <= e ? e : s, cat: 'work', kind: 'task', star: !!t.star });
    }
    if (App.Personal) out.push(...App.Personal.calendarItems());
    return out.filter(e => e.start && Cal.visible(e.cat));
  };
  // 매월 반복 일정 펼치기: 시작일의 '일'을 매달 반복(그 달에 없는 날은 말일), 기간(일수)은 유지
  Cal.expandMonthly = (e) => {
    const out = []; if (!e.start) return out;
    const dur = Math.max(0, U.diff(e.start, e.end && e.end >= e.start ? e.end : e.start));
    const s0 = U.parse(e.start), day = s0.getDate();
    const limit = e.repeat.until || U.addDays(U.today(), 366 * 3);
    const skip = new Set(e.repeat.except || []);
    for (let i = 0; i < 600; i++) {
      const y = s0.getFullYear() + Math.floor((s0.getMonth() + i) / 12), mo = (s0.getMonth() + i) % 12;
      const last = new Date(y, mo + 1, 0).getDate();
      const ds = `${y}-${String(mo + 1).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
      if (ds > limit) break;
      if (skip.has(ds)) continue;
      out.push({ ...e, start: ds, end: U.addDays(ds, dur), kind: 'event', occ: ds, repeatLabel: '매월 ' + day + '일' });
    }
    return out;
  };
  Cal.openItem = (e) => { if (e.kind === 'task') App.Tasks.openPeek(e.taskId); else if (e.kind === 'personal') App.Personal.edit(e.pid); else Cal.editEvent(e.id, null, e.occ); };
  Cal.eventsOn = (day) => Cal.allEvents().filter(e => e.start <= day && day <= e.end);

  /* ───── 월간 달력 그리기 ───── */
  Cal.month = ({ y, m, sel, compact, onCell, onCellDbl }) => {
    const laneH = 22, headH = 30;
    let cellH, maxLanes;
    if (compact) { cellH = 112; maxLanes = Math.floor((cellH - headH - 4) / laneH); }
    else { maxLanes = Math.max(1, Math.min(8, App.db.settings.calMaxPerDay || 3)); cellH = headH + laneH * maxLanes + 24; }
    const first = new Date(y, m, 1);
    const start = new Date(y, m, 1 - first.getDay());
    const weeks = Math.ceil((first.getDay() + new Date(y, m + 1, 0).getDate()) / 7);
    const events = Cal.allEvents();
    const today = U.today();
    const wrap = h('div', { class: 'cal' }, h('div', { class: 'cal-dow' }, U.dow.map(d => h('div', null, d))));

    for (let w = 0; w < weeks; w++) {
      const ws = new Date(start); ws.setDate(start.getDate() + w * 7);
      const wsS = U.ymd(ws), weS = U.addDays(wsS, 6);
      const row = h('div', { class: 'cal-week', style: `height:${cellH}px` });
      for (let i = 0; i < 7; i++) {
        const ds = U.addDays(wsS, i); const d = U.parse(ds);
        const hol = App.holidays[ds];
        const cls = ['cal-cell', d.getMonth() !== m && 'other', i === 0 && 'sun', i === 6 && 'sat', hol && 'sun', ds === today && 'today', ds === sel && 'sel'].filter(Boolean).join(' ');
        let badge = null;
        if (App.db.settings.calTerms) { const tm = App.Lunar.term(ds); if (tm && tm.days === 0) badge = h('span', { class: 'cal-term' }, tm.name); }
        if (!badge && App.db.settings.calLunar) { const l = App.Lunar.lunar(ds); if (l) badge = h('span', { class: 'cal-lunar' }, l.d === 1 ? `${l.leap ? '윤' : ''}${l.m}.1` : String(l.d)); }
        row.appendChild(h('div', { class: cls, 'data-date': ds, onclick: () => onCell && onCell(ds), ondblclick: () => onCellDbl && onCellDbl(ds) },
          h('span', { class: 'cal-num' }, d.getDate()), badge, hol ? h('span', { class: 'cal-holiday' }, hol) : null));
      }
      // 레인 배치
      const evs = events.filter(e => U.overlap(e.start, e.end, wsS, weS))
        .sort((a, b) => ((b.star ? 1 : 0) - (a.star ? 1 : 0)) || a.start.localeCompare(b.start) || (U.diff(b.start, b.end) - U.diff(a.start, a.end)) || (a.kind === 'task' ? 1 : -1));
      const lanes = []; const hidden = {};
      for (const e of evs) {
        const s = e.start < wsS ? wsS : e.start, en = e.end > weS ? weS : e.end;
        const c0 = U.diff(wsS, s), c1 = U.diff(wsS, en);
        let lane = 0;
        while (lanes[lane] && lanes[lane].some(([a, b]) => c0 <= b && a <= c1)) lane++;
        (lanes[lane] = lanes[lane] || []).push([c0, c1]);
        if (lane >= maxLanes) { for (let c = c0; c <= c1; c++) hidden[c] = (hidden[c] || 0) + 1; continue; }
        const cat = Cal.cat(e.cat); const col = App.color((App.db.settings.calPersonalColor === 'cat' && e.catColor) ? e.catColor : (e.color || cat.color));
        const bar = h('div', {
          class: 'cal-bar' + (e.start < wsS ? ' cont-l' : '') + (e.end > weS ? ' cont-r' : ''),
          style: `left:calc(${c0 / 7 * 100}% + 3px);width:calc(${(c1 - c0 + 1) / 7 * 100}% - 6px);top:${headH + lane * laneH}px;background:color-mix(in srgb, ${col} 16%, var(--surface));color:color-mix(in srgb, ${col} 80%, var(--text));border-left-color:${col}`,
          title: `${e.title}\n${U.fmtDate(e.start)}${e.end !== e.start ? ' ~ ' + U.fmtDate(e.end) : ''}${e.detail ? '\n' + e.detail : ''}`,
          onclick: (ev) => { ev.stopPropagation(); Cal.openItem(e); },
        }, e.star ? h('span', { class: 'cal-star', html: App.icon('star', 'xs') }) : null, h('span', { class: e.done ? 'done' : '' }, (e.kind === 'task' ? '◆ ' : e.kind === 'personal' ? '● ' : '') + e.title));
        row.appendChild(bar);
      }
      for (const [c, n] of Object.entries(hidden)) {
        const ds = U.addDays(wsS, +c);
        row.appendChild(h('div', { class: 'cal-more', style: `left:calc(${c / 7 * 100}% + 2px);top:${headH + maxLanes * laneH - 1}px`, onclick: (ev) => { ev.stopPropagation(); Cal.dayList(ds); } }, `+${n}개 더보기`));
      }
      wrap.appendChild(row);
    }
    return wrap;
  };

  Cal.filters = (onChange, { editColor = true } = {}) => h('div', { class: 'cal-filters' }, App.db.eventCats.map(c =>
    h('label', null, h('input', { type: 'checkbox', checked: Cal.visible(c.id), onchange: (e) => { App.db.settings.calFilters[c.id] = e.target.checked; App.save(); onChange(); } }),
      editColor
        ? h('button', { class: 'dot-btn', title: c.name + ' 색상 바꾸기', style: `background:${App.color(c.color)}`, onclick: (e) => { e.preventDefault(); e.stopPropagation(); App.pop(e.currentTarget, App.palette(c.color, (col) => { c.color = col; App.save(); App.closePop(); onChange(); })); } })
        : h('span', { class: 'dot', style: `background:${App.color(c.color)}` }),
      c.name)));

  // 음력·절기 표기, 개인 일정 색상
  Cal.options = (onChange) => h('div', { class: 'cal-opts' },
    h('label', null, h('input', { type: 'checkbox', checked: !!App.db.settings.calLunar, onchange: (e) => { App.db.settings.calLunar = e.target.checked; App.save(); onChange(); } }), '음력 표기'),
    h('label', null, h('input', { type: 'checkbox', checked: !!App.db.settings.calTerms, onchange: (e) => { App.db.settings.calTerms = e.target.checked; App.save(); onChange(); } }), '24절기 표기'),
    h('label', { title: '하루에 보여줄 일정 개수' }, '하루 표시 개수', h('select', { class: 'cal-max', onchange: (e) => { App.db.settings.calMaxPerDay = +e.target.value; App.save(); onChange(); } }, [2, 3, 4, 5, 6, 8].map(n => h('option', { value: n, selected: (App.db.settings.calMaxPerDay || 3) === n }, n + '개')))));

  Cal.toolbar = (onChange, { compact } = {}) => h('div', { class: 'cal-toolbar' },
    h('button', { class: 'btn sm icon', html: App.icon('chevL', 'sm'), onclick: () => { state.m--; if (state.m < 0) { state.m = 11; state.y--; } onChange(); } }),
    h('div', { class: 'cal-month' }, `${state.y}년 ${state.m + 1}월`),
    h('button', { class: 'btn sm icon', html: App.icon('chevR', 'sm'), onclick: () => { state.m++; if (state.m > 11) { state.m = 0; state.y++; } onChange(); } }),
    h('button', { class: 'btn sm', onclick: () => { const t = new Date(); state.y = t.getFullYear(); state.m = t.getMonth(); state.sel = U.today(); onChange(); } }, '오늘'),
    h('div', { class: 'grow' }),
    h('button', { class: 'btn sm', onclick: () => Cal.syncSchool() }, App.ic('refresh', 'sm'), '학사일정 동기화'),
    compact ? null : h('button', { class: 'btn sm', onclick: () => Cal.importFile() }, App.ic('upload', 'sm'), '일정표 가져오기'),
    compact ? null : h('button', { class: 'btn sm primary', onclick: () => Cal.editEvent(null, state.sel) }, App.ic('plus', 'sm'), '일정 추가'));

  /* ───── 일정 편집 모달 ───── */
  Cal.editEvent = (id, date, occ) => {
    const ev = id ? App.db.events.find(e => e.id === id) : null;
    const d = ev ? U.clone(ev) : { title: '', start: date || U.today(), end: date || U.today(), detail: '', cat: 'work' };
    const title = h('input', { class: 'input', value: d.title, placeholder: '일정명을 입력하세요' });
    const cat = h('select', { class: 'select' }, App.db.eventCats.filter(c => c.id !== 'google' || d.cat === 'google').map(c => h('option', { value: c.id, selected: c.id === d.cat }, c.name)));
    const s = h('input', { class: 'input', type: 'date', value: d.start });
    const e = h('input', { class: 'input', type: 'date', value: d.end || d.start });
    s.addEventListener('change', () => { if (!e.value || e.value < s.value) e.value = s.value; });
    const detail = h('textarea', { class: 'textarea', placeholder: '상세내용', rows: 4 }, d.detail || '');
    const starChk = h('input', { type: 'checkbox', checked: !!d.star });
    const starField = h('label', { class: 'cbx-row', title: '중요로 표시하면 달력에서 별표와 함께 맨 위에 우선 표시됩니다.' }, starChk, h('span', { html: App.icon('star', 'sm') }), '중요 일정');
    // 매월 반복
    const rep = d.repeat && d.repeat.type === 'monthly';
    const repChk = h('input', { type: 'checkbox', checked: rep ? 'checked' : null });
    const untilInp = h('input', { class: 'input', type: 'date', value: (d.repeat && d.repeat.until) || '', style: 'width:160px' });
    const repInfo = h('span', { class: 'muted small' });
    const repBox = h('div', { class: 'row', style: 'gap:8px;align-items:center;margin-top:6px;' + (rep ? '' : 'display:none') }, h('span', { class: 'small' }, '반복 종료일'), untilInp, h('span', { class: 'muted small' }, '(비우면 계속 반복)'));
    const updInfo = () => { const dd = s.value ? U.parse(s.value).getDate() : null; repInfo.textContent = dd ? ` — 매월 ${dd}일${dd > 28 ? ' (그 달에 없는 날은 말일)' : ''}` : ''; };
    repChk.addEventListener('change', () => { repBox.style.display = repChk.checked ? '' : 'none'; });
    s.addEventListener('change', updInfo); updInfo();
    const repField = h('div', { style: 'margin-top:8px' }, h('label', { class: 'cbx-row', title: '렌탈료·인건비처럼 매달 같은 날짜에 처리할 일정' }, repChk, h('span', { html: App.icon('refresh', 'sm') }), '매월 반복', repInfo), repBox);
    const save = () => {
      if (!title.value.trim()) { title.focus(); App.toast('일정명을 입력해 주세요.', 'info'); return; }
      if (!s.value) { App.toast('시작일을 입력해 주세요.', 'info'); return; }
      const obj = { title: title.value.trim(), cat: cat.value, start: s.value, end: e.value && e.value >= s.value ? e.value : s.value, detail: detail.value, star: starChk.checked };
      if (repChk.checked) obj.repeat = { type: 'monthly', until: untilInp.value || '', except: (d.repeat && d.repeat.except) || [] }; else obj.repeat = null;
      if (ev) Object.assign(ev, obj); else App.db.events.push({ id: U.uid(), ...obj, createdAt: Date.now() });
      App.save(); m.close(); App.render(); App.toast('저장이 완료되었습니다.');
    };
    title.addEventListener('keydown', (k) => { if (k.key === 'Enter') save(); });
    const m = App.modal({
      title: ev ? '일정 수정' : '일정 등록', width: 500,
      body: h('div', null,
        h('div', { class: 'field' }, h('label', null, '일정명'), title),
        h('div', { class: 'row', style: 'gap:12px' }, h('div', { class: 'field grow' }, h('label', null, '시작일'), s), h('div', { class: 'field grow' }, h('label', null, '종료일'), e), h('div', { class: 'field', style: 'width:120px' }, h('label', null, '분류'), cat)),
        h('div', { class: 'field' }, h('label', null, '상세내용'), detail),
        starField, repField,
        ev && ev.repeat && occ ? h('div', { class: 'muted small', style: 'margin-top:6px' }, '반복 일정입니다. 수정하면 모든 회차에 적용됩니다. (특정 날짜만 빼려면 [삭제] → 이 날만 삭제)') : null,
        ev && ev.source ? h('div', { class: 'muted small' }, `가져온 일정 (${ev.source === 'school' ? '학사일정' : ev.source === 'google' ? '구글 캘린더' : '파일'})`) : null),
      foot: [
        ev ? h('button', { class: 'btn danger left', onclick: async (be) => {
          if (ev.repeat && ev.repeat.type === 'monthly' && occ) {
            App.menu(be.currentTarget, [
              { text: `${U.fmtKor ? U.fmtKor(occ) : occ} 이 날만 삭제`, icon: 'x', onClick: () => { ev.repeat.except = [...(ev.repeat.except || []), occ]; App.save(); m.close(); App.render(); App.toast('이 날짜의 반복 일정만 뺐습니다.'); } },
              { text: '반복 일정 전체 삭제', icon: 'trash', danger: true, onClick: async () => { if (await App.confirm('반복 일정 전체를 삭제할까요?', { danger: true, ok: '전체 삭제' })) { App.db.events = App.db.events.filter(x => x.id !== ev.id); App.save(); m.close(); App.render(); App.toast('삭제되었습니다.'); } } }]);
            return;
          }
          if (await App.confirm('이 일정을 삭제할까요?', { danger: true, ok: '삭제' })) { App.db.events = App.db.events.filter(x => x.id !== ev.id); App.save(); m.close(); App.render(); App.toast('삭제되었습니다.'); } } }, App.ic('trash', 'sm'), '삭제') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, '취소'),
        h('button', { class: 'btn primary', onclick: save }, '저장')],
    });
  };

  Cal.dayList = (ds, opt = {}) => {
    let list = Cal.eventsOn(ds);
    if (opt.eventsOnly) list = list.filter(e => e.kind === 'event');
    const m = App.modal({
      title: U.fmtKor(ds), width: 440,
      body: h('div', null, list.length ? list.map(e => h('div', { class: 'li', onclick: () => { m.close(); Cal.openItem(e); } },
        h('span', { class: 'tag', style: App.chipStyle(Cal.cat(e.cat).color) }, Cal.cat(e.cat).name),
        h('div', { style: 'min-width:0' }, h('div', { class: 'li-title' }, e.title), h('div', { class: 'li-sub' }, U.fmtDate(e.start) + (e.end !== e.start ? ' ~ ' + U.fmtDate(e.end) : ''))))) : h('div', { class: 'empty' }, '일정이 없습니다.')),
      foot: [h('button', { class: 'btn primary', onclick: () => { m.close(); Cal.editEvent(null, ds); } }, App.ic('plus', 'sm'), '일정 등록')],
    });
  };

  /* ───── 학사일정 / 파일 파싱 ───── */
  Cal.parseICS = (text) => {
    const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
    const out = []; let cur = null;
    const dt = (v) => { const m = v.match(/(\d{4})(\d{2})(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
    for (const ln of lines) {
      if (ln === 'BEGIN:VEVENT') cur = {};
      else if (ln === 'END:VEVENT') { if (cur && cur.start && cur.title) { if (!cur.end || cur.end < cur.start) cur.end = cur.start; out.push(cur); } cur = null; }
      else if (cur) {
        const i = ln.indexOf(':'); if (i < 0) continue;
        const key = ln.slice(0, i), val = ln.slice(i + 1).replace(/\\n/g, '\n').replace(/\\,/g, ',');
        if (key.startsWith('SUMMARY')) cur.title = val.trim();
        else if (key.startsWith('DTSTART')) cur.start = dt(val);
        else if (key.startsWith('DTEND')) { cur.end = dt(val); if (/VALUE=DATE/.test(key) || /^\d{8}$/.test(val)) cur.end = U.addDays(cur.end, -1); }
        else if (key.startsWith('DESCRIPTION')) cur.detail = val;
      }
    }
    return out;
  };

  // HWPX(XML) → 줄 목록: 표는 행 단위 'A | B | C', 나머지는 문단
  Cal.hwpxLines = (xmls) => {
    const out = [];
    for (const x of xmls) {
      const doc = new DOMParser().parseFromString(x, 'application/xml');
      const all = doc.getElementsByTagName('*');
      const isTag = (el, n) => el.localName === n;
      const text = (el) => [...el.getElementsByTagName('*')].filter(e => isTag(e, 't')).map(e => e.textContent).join('').replace(/\s+/g, ' ').trim();
      for (const el of all) {
        if (isTag(el, 'tr')) { const cells = [...el.children].filter(c => isTag(c, 'tc')).map(text); const l = cells.filter(Boolean).join(' | '); if (l) out.push(l); }
        else if (isTag(el, 'p')) { let a = el.parentElement, inTbl = false; while (a) { if (isTag(a, 'tbl')) { inTbl = true; break; } a = a.parentElement; } if (!inTbl) { const t = text(el); if (t) out.push(t); } }
      }
    }
    return out;
  };

  // 텍스트 줄들에서 "날짜 ~ 날짜 일정명" 형태를 찾아냄
  Cal.parseLines = (lines, baseYear) => {
    const out = [];
    let ctxYear = baseYear, ctxMonth = null, academic = false;
    const D = '(?:(\\d{4})\\s*[.\\-/년]\\s*)?(\\d{1,2})\\s*[.\\-/월]\\s*(\\d{1,2})\\s*일?\\.?(?:\\s*\\([^)]{1,4}\\))?';
    const RANGE = new RegExp(D + '(?:\\s*[~∼～\\-–]\\s*(?:' + D + '|(\\d{1,2})\\s*일?(?:\\s*\\([^)]{1,4}\\))?))?');
    for (let raw of lines) {
      let line = String(raw || '').replace(/\s+/g, ' ').trim();
      // 표에서 온 줄: '12월 | 21(월)~28(일) | 겨울방학' → '12월 21(월)~28(일) 겨울방학'
      line = line.replace(/^\|\s*/, '').replace(/(\d{1,2})\s*월\s*\|\s*/, '$1월 ').replace(/\s*\|\s*/g, ' | ');
      const mc = line.match(/^(\d{1,2})\s*월\s+(?=\d)/); if (mc) ctxMonth = +mc[1];
      if (!line || line.length > 200) continue;
      const ym = line.match(/(\d{4})\s*년\s*(\d{1,2})\s*월/) || line.match(/^(\d{4})[.\-](\d{1,2})$/);
      if (ym && line.length < 14) { ctxYear = +ym[1]; ctxMonth = +ym[2]; continue; }
      const yOnly = line.match(/(\d{4})\s*(학년도|년)/); if (yOnly && line.length < 30 && !RANGE.test(line.replace(yOnly[0], ''))) { ctxYear = +yOnly[1]; academic = yOnly[2] === '학년도'; }
      const mOnly = line.match(/^(\d{1,2})\s*월$/); if (mOnly) { ctxMonth = +mOnly[1]; continue; }
      const m = line.match(RANGE);
      let sy, sm, sd, ey, em, ed;
      if (m) {
        sm = +m[2]; sd = +m[3];
        sy = m[1] ? +m[1] : (academic && sm < 3 ? ctxYear + 1 : ctxYear);
        if (m[5]) { ey = m[4] ? +m[4] : sy; em = +m[5]; ed = +m[6]; if (!m[4] && em < sm) ey = sy + 1; }
        else if (m[7]) { ey = sy; em = sm; ed = +m[7]; }
        else {
          ey = sy; em = sm; ed = sd;
          // "2027.4.20 2027.4.26 내용" 처럼 공백으로 나뉜 종료일
          const rest = line.slice(m.index + m[0].length);
          const m2 = rest.match(/^\s*(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?\.?(?:\s*\([^)]{1,4}\))?/);
          if (m2) { ey = +m2[1]; em = +m2[2]; ed = +m2[3]; line = line.slice(0, m.index + m[0].length) + rest.slice(m2[0].length); }
        }
      } else if (ctxMonth) {
        const dm = line.match(/^(\d{1,2})\s*(?:일)?\s*\(([월화수목금토일])\)(?:\s*[~∼～\-]\s*(?:(\d{1,2})\s*[.\/월]\s*)?(\d{1,2})\s*(?:일)?(?:\s*\([월화수목금토일]\))?)?/);
        if (!dm) continue;
        sy = ctxYear; sm = ctxMonth; sd = +dm[1]; ey = sy; em = dm[3] ? +dm[3] : sm; ed = dm[4] ? +dm[4] : sd; if (em < sm) ey++;
        line = line.replace(dm[0], ' ');
      } else continue;
      if (sm < 1 || sm > 12 || sd < 1 || sd > 31 || em < 1 || em > 12 || ed < 1 || ed > 31) continue;
      const start = `${sy}-${U.pad(sm)}-${U.pad(sd)}`, end = `${ey}-${U.pad(em)}-${U.pad(ed)}`;
      let title = (m ? line.replace(m[0], ' ') : line).replace(/[~∼～]/g, ' ').replace(/^[\s\-–:·•|]+|[\s\-–:·•|]+$/g, '').replace(/\s+/g, ' ').trim();
      if (!title || title.length < 2 || /^[\d\s.\-/()]+$/.test(title)) continue;
      if (title.length > 60) title = title.slice(0, 60);
      out.push({ title, start, end: end >= start ? end : start, detail: '' });
    }
    const seen = new Set();
    return out.filter(e => { const k = e.title + e.start; if (seen.has(k)) return false; seen.add(k); return true; });
  };

  // K2Web 학사일정(대진대 등): <li><p class="box-year">2026</p> … <div class="list-box"><p class="list-date">12.21 (월) ~ 02-28 (일)</p><p class="list-content">겨울방학</p>
  Cal.parseK2 = (doc, { skipHolidays = true } = {}) => {
    const out = [];
    doc.querySelectorAll('.list-box').forEach(box => {
      const li = box.closest('li');
      const yEl = li && li.querySelector('.box-year');
      const dateEl = box.querySelector('.list-date'), cEl = box.querySelector('.list-content');
      if (!dateEl || !cEl) return;
      const title = cEl.textContent.replace(/\s+/g, ' ').trim();
      const ds = [...dateEl.textContent.matchAll(/(?:(\d{4})[.\-])?(\d{1,2})[.\-](\d{1,2})/g)];
      if (!ds.length || !title) return;
      const holiday = !!dateEl.querySelector('span.sun') && !!cEl.querySelector('span');
      if (holiday && skipHolidays) return;
      const y0 = ds[0][1] ? +ds[0][1] : (yEl ? +yEl.textContent.trim() : new Date().getFullYear());
      const sm = +ds[0][2], sd = +ds[0][3];
      let ey = y0, em = sm, ed = sd;
      if (ds[1]) { em = +ds[1][2]; ed = +ds[1][3]; ey = ds[1][1] ? +ds[1][1] : (em < sm ? y0 + 1 : y0); }
      const start = `${y0}-${U.pad(sm)}-${U.pad(sd)}`, end = `${ey}-${U.pad(em)}-${U.pad(ed)}`;
      out.push({ title, start, end: end >= start ? end : start, detail: '', holiday });
    });
    const seen = new Set();
    return out.filter(e => { const k = e.title + e.start; if (seen.has(k)) return false; seen.add(k); return true; });
  };

  Cal.parseHTML = (html, baseYear, opts) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script,style,noscript,header,footer,nav,[style*="display: none"],[style*="display:none"],.hidden,.blind').forEach(n => n.remove());
    if (doc.querySelector('.list-box .list-date')) return Cal.parseK2(doc, opts);
    const lines = [];
    doc.querySelectorAll('tr').forEach(tr => lines.push([...tr.children].map(c => c.textContent.trim()).join(' ')));
    doc.querySelectorAll('li, dt, dd, p, h2, h3, h4, caption, strong').forEach(n => { if (!n.querySelector('li,tr,p')) lines.push(n.textContent); });
    if (lines.length < 3) lines.push(...(doc.body ? doc.body.textContent.split(/\n/) : []));
    return Cal.parseLines(lines, baseYear);
  };

  Cal.previewImport = (items, source) => {
    if (!items.length) {
      App.modal({ title: '일정을 찾지 못했습니다', width: 480, body: h('div', { style: 'line-height:1.8;color:var(--text-2)' },
        '페이지에서 날짜와 일정명을 읽어내지 못했습니다.', h('br'),
        '학교 홈페이지가 일정을 자바스크립트로 불러오는 경우 직접 읽을 수 없습니다.', h('br'), h('br'),
        h('b', null, '대안: '), '학교 홈페이지의 일정표를 엑셀(.xlsx) 또는 iCal(.ics) 파일로 받아 ', h('b', null, '[일정표 가져오기]'), '로 넣어 주세요. 구글 캘린더를 쓰신다면 [로그인] 메뉴에서 구글 일정을 가져올 수도 있습니다.') });
      return;
    }
    const checks = items.map(() => true);
    const replace = h('input', { type: 'checkbox', checked: source === 'school' });
    const m = App.modal({
      title: `일정 ${items.length}건을 찾았습니다`, width: 600,
      body: h('div', null,
        h('div', { style: 'max-height:380px;overflow:auto;border:1px solid var(--border);border-radius:10px' }, items.map((it, i) =>
          h('label', { class: 'li', style: 'cursor:pointer' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { checks[i] = e.target.checked; } }),
            h('div', { style: 'min-width:0;flex:1' }, h('div', { class: 'li-title' }, it.title), h('div', { class: 'li-sub' }, U.fmtDate(it.start) + (it.end !== it.start ? ' ~ ' + U.fmtDate(it.end) : '')))))),
        h('label', { class: 'row small', style: 'margin-top:12px;color:var(--text-2)' }, replace, '기존에 가져온 학사일정을 지우고 새로 넣기')),
      foot: [h('button', { class: 'btn', onclick: () => m.close() }, '취소'), h('button', { class: 'btn primary', onclick: () => {
        if (replace.checked) App.db.events = App.db.events.filter(e => e.source !== 'school');
        const exist = new Set(App.db.events.map(e => e.title + e.start));
        let n = 0;
        items.forEach((it, i) => { if (checks[i] && !exist.has(it.title + it.start)) { const { holiday, ...ev } = it; App.db.events.push({ id: U.uid(), ...ev, cat: 'school', source: 'school', createdAt: Date.now() }); n++; } });
        App.save(); m.close(); App.render(); App.toast(`${n}건의 일정이 등록되었습니다.`);
      } }, '캘린더에 넣기')],
    });
  };

  Cal.syncSchool = async () => {
    const st = App.db.settings;
    const url = h('input', { class: 'input', value: st.schoolUrl || '', });
    const y = state.y;
    const yearSel = h('select', { class: 'select' }, [y - 1, y, y + 1].map(v => h('option', { value: v, selected: v === y }, v + '년')));
    const both = h('input', { type: 'checkbox', checked: true });
    const skip = h('input', { type: 'checkbox', checked: st.schoolSkipHolidays !== false });
    const run = async () => {
      if (window.DP_WEB) { App.toast('이 기기(아이폰·아이패드 웹 앱)에서는 학교 홈페이지를 직접 읽을 수 없습니다. PC에서 [학사일정 동기화]를 누르면 동기화로 들어옵니다.', 'info'); return; }
      let u = url.value.trim(); if (!u) { url.focus(); return; }
      if (!/^https?:\/\//.test(u)) u = 'https://' + u;
      st.schoolUrl = u; st.schoolSkipHolidays = skip.checked; App.save();
      const yy = +yearSel.value; const years = both.checked ? [yy, yy + 1] : [yy];
      btn.disabled = true; btn.textContent = '읽어오는 중…';
      let items = [];
      const r = await window.api.schoolFetch({ url: u, year: years });
      if (r && r.ok) {
        if (/BEGIN:VCALENDAR/.test(r.html)) items = Cal.parseICS(r.html);
        else items = Cal.parseHTML(r.html, yy, { skipHolidays: skip.checked });
      } else {
        const r2 = await window.api.fetchUrl(u);
        if (r2 && r2.ok) items = /BEGIN:VCALENDAR/.test(r2.text) ? Cal.parseICS(r2.text) : Cal.parseHTML(r2.text, yy, { skipHolidays: skip.checked });
        else { btn.disabled = false; btn.textContent = '가져오기'; App.modal({ title: '학사일정을 불러오지 못했습니다', width: 520, body: h('div', { style: 'line-height:1.8;color:var(--text-2)' }, '오류 내용: ', h('b', null, (r && r.error) || (r2 && (r2.error || ('응답 ' + r2.status))) || '알 수 없음'), h('br'), '주소가 맞는지, 인터넷이 연결되어 있는지 확인해 주세요. 이 화면을 캡처해 보내 주시면 원인 파악에 도움이 됩니다.') }); return; }
      }
      m.close();
      Cal.previewImport(items, 'school');
    };
    const btn = h('button', { class: 'btn primary', onclick: run }, '가져오기');
    const m = App.modal({ title: '학사일정 동기화', width: 520, body: h('div', null,
      h('div', { class: 'field' }, h('label', null, '학사일정 페이지 주소'), url),
      h('div', { class: 'row', style: 'gap:12px' }, h('div', { class: 'field', style: 'width:140px' }, h('label', null, '연도'), yearSel),
        h('div', { class: 'field grow' }, h('label', null, '옵션'), h('label', { class: 'row small' }, both, '다음 해 일정도 함께 (1~2월 일정용)'), h('label', { class: 'row small' }, skip, '공휴일(신정·설날 등) 제외'))),
      h('div', { class: 'muted small', style: 'line-height:1.6' }, '학교 홈페이지의 학사일정 페이지 주소(또는 .ics 주소)를 넣으면 됩니다. 일정은 미리보기에서 확인 후 넣을 수 있어요.')),
      foot: [h('button', { class: 'btn', onclick: () => m.close() }, '취소'), btn] });
  };

  Cal.importFile = () => {
    const inp = h('input', { type: 'file', accept: '.ics,.xlsx,.xls,.csv,.html,.htm,.txt,.hwp,.hwpx' });
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      const ext = f.name.split('.').pop().toLowerCase();
      let items = [];
      if (ext === 'ics') items = Cal.parseICS(await f.text());
      else if (ext === 'html' || ext === 'htm') items = Cal.parseHTML(await f.text(), state.y, { skipHolidays: App.db.settings.schoolSkipHolidays !== false });
      else if (ext === 'txt') items = Cal.parseLines((await f.text()).split(/\n/), state.y);
      else if (ext === 'hwp' || ext === 'hwpx') {
        if (!window.api.parseHwp) { App.toast('한글 문서는 프로그램(exe)에서만 읽을 수 있습니다.', 'info'); return; }
        const r = await window.api.parseHwp({ data: await f.arrayBuffer(), name: f.name });
        if (!r.ok) { App.toast('한글 문서를 읽지 못했습니다: ' + r.error, 'err'); return; }
        items = Cal.parseLines(r.xml ? Cal.hwpxLines(r.xml) : r.lines, state.y);
      }
      else {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
        const lines = [];
        for (const sn of wb.SheetNames) {
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' });
          for (const r of rows) lines.push(r.map(c => c instanceof Date ? `${c.getFullYear()}.${c.getMonth() + 1}.${c.getDate()}` : String(c)).filter(Boolean).join(' '));
        }
        items = Cal.parseLines(lines, state.y);
      }
      Cal.previewImport(items, 'school');
    };
    inp.click();
  };

  /* ───── 캘린더 페이지 ───── */
  App.pages.calendar = {
    render(root) {
      const draw = () => App.render();
      root.appendChild(App.pageHead('통합 캘린더', '일정과 업무관리의 업무기간이 함께 표시됩니다. 날짜를 누르면 일정을 등록할 수 있어요.'));
      const card = h('div', { class: 'card' });
      card.appendChild(Cal.toolbar(draw));
      card.appendChild(h('div', { class: 'cal-ctl' }, Cal.filters(draw), h('div', { class: 'grow' }), Cal.options(draw)));
      card.appendChild(Cal.month({ y: state.y, m: state.m, sel: state.sel, onCell: (ds) => { state.sel = ds; Cal.editEvent(null, ds); } }));
      card.appendChild(h('div', { class: 'muted small', style: 'margin-top:10px' }, '◆ 표시는 업무관리에서 연동된 업무입니다. 막대를 누르면 상세 내용을 볼 수 있어요. 공휴일 표시는 참고용입니다.'));
      root.appendChild(card);
    },
  };
})();
