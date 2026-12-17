/* 대시보드 (메인 화면) */
'use strict';
(() => {
  const { h, U } = App;

  const taskItem = (t, { showCheck } = {}) => {
    const T = App.Tasks;
    const d = t.due || t.periodEnd;
    const n = d ? U.diff(U.today(), d) : null;
    return h('div', { class: 'li', onclick: () => T.openPeek(t.id) },
      showCheck ? h('input', { type: 'checkbox', style: 'width:17px;height:17px;accent-color:var(--accent)', title: '완료 처리', onclick: (e) => e.stopPropagation(), onchange: () => {
        const doneOpt = T.opts('status').find(o => o.done); if (doneOpt) T.setField(t, 'statusId', doneOpt.id);
      } }) : null,
      t.star ? h('span', { style: 'color:#facc15', html: App.icon('star', 'xs') }) : null,
      h('div', { style: 'min-width:0;flex:1' }, h('div', { class: 'li-title' }, t.name || '제목 없음'),
        h('div', { class: 'li-sub row', style: 'gap:6px' }, T.chip('status', t.statusId), T.chip('priority', t.priorityId), T.periodText(t) ? h('span', null, T.periodText(t)) : null)),
      d && n != null ? h('span', { class: 'dday' + (n <= 1 ? ' hot' : '') }, T.dday(d)) : null);
  };

  App.pages.dashboard = {
    render(root) {
      const T = App.Tasks, Cal = App.Cal, st = Cal.state;
      const today = U.today();
      const lt = App.Lunar.text(today);
      const sub = h('div', { class: 'dash-sub' },
        h('span', { class: 'pill date-pill' }, h('b', null, U.fmtKor(today)), h('small', null, lt.lunar, lt.term ? h('em', { class: lt.isTerm ? 'term on' : 'term' }, lt.term) : null)),
        App.clock(), App.Weather.chip(), App.Weather.ticker());
      const W = {}; const put = (id, el) => { W[id] = el; };
      root.appendChild(App.pageHead('대시보드', sub, [
        !App.Briefing.shouldPop() ? h('button', { class: 'btn', title: '오늘 브리핑 다시 보기', onclick: () => { App.db.settings.briefDismissed = null; App.save(); App.render(); } }, App.ic('sun', 'sm'), '브리핑') : null,
        App.Layout.button('dashboard'),
        h('button', { class: 'btn', onclick: () => Cal.editEvent(null, st.sel) }, App.ic('plus', 'sm'), '일정'),
        h('button', { class: 'btn primary', onclick: () => { const t = T.create({ periodStart: today, periodEnd: today }); App.render(); T.openPeek(t.id, true); } }, App.ic('plus', 'sm'), '업무'),
      ]));

      // ───── 요약 숫자 타일 (일정 / 업무 / 월간 정기업무 / 기한 경과) — 클릭 시 상세 팝업 ─────
      const P = App.Personal;
      const todayEvents = Cal.allEvents().filter(e => e.kind === 'event' && e.start <= today && today <= (e.end || e.start));
      const todayTasks = T.todayTasks();
      const starTasks = App.db.tasks.filter(t => t.star && !T.isDone(t));
      const normalToday = todayTasks.filter(t => !t.star);
      const overdue = T.overdue();
      const pToday = (App.db.personal.items || []).map(it => ({ it, occ: P.next(it) })).filter(x => x.occ && x.occ.start <= today && today <= x.occ.end);
      const dot = (color) => h('span', { class: 'ds-dot', style: `background:${App.color(color)}` });

      // 월간 정기 업무: 정기업무(연간의 이번 달 대상 + 월간) 중 아직 완료 체크 안 한 것 — 팝업에서 바로 체크 가능 (v2.2.1)
      const AN = App.Annual; const tm = new Date().getMonth() + 1, ty = new Date().getFullYear();
      const annAll = AN && AN.occursInMonth ? (App.db.annual.items || []).filter(it => AN.occursInMonth(it, ty, tm)) : [];
      const annPending = annAll.filter(it => !AN.isDone(it, ty, tm));
      const monAll = AN && AN.monthlyFor ? AN.monthlyFor(ty, tm) : [];
      const monPending = monAll.filter(x => !AN.mIsDone(x.it, ty, tm));
      const regCount = annPending.length + monPending.length, regDone = (annAll.length - annPending.length) + (monAll.length - monPending.length);

      // 타일
      const tile = (label, num, sub, color, onClick) => h('div', { class: 'card ds-tile', onclick: onClick, style: onClick ? 'cursor:pointer' : '' },
        h('div', { class: 'ds-tile-top' }, h('span', { class: 'ds-tile-label' }, label), onClick ? App.ic('chevR', 'xs') : null),
        h('div', { class: 'ds-tile-num', style: (color && num) ? `color:${color}` : '' }, num, h('span', { class: 'ds-tile-unit' }, '건')),
        sub ? h('div', { class: 'ds-tile-sub' }, sub) : null);
      const subItem = (label, n, color) => h('span', { class: 'ds-sub-item' }, dot(color), label, ' ', h('b', null, n), '건');

      // 팝업 (참고2 스타일 목록)
      const listModal = (title, rows, emptyMsg) => { const m = App.modal({ title, width: 480,
        body: h('div', null, rows.length ? rows : h('div', { class: 'empty', style: 'padding:20px' }, emptyMsg)),
        foot: [h('button', { class: 'btn', onclick: () => m.close() }, '닫기')] }); return m; };

      const schedPopup = () => { let m; const rows = [];
        pToday.forEach(x => rows.push(h('div', { class: 'li', style: 'cursor:pointer', onclick: () => { m.close(); P.edit(x.it.id); } },
          dot(P.cat(x.it.catId).color), h('div', { style: 'min-width:0;flex:1' }, h('div', { class: 'li-title' }, x.it.title || '제목 없음'), h('div', { class: 'li-sub' }, '개인일정 · ' + P.dday(x.occ).text)))));
        todayEvents.forEach(e => rows.push(h('div', { class: 'li', style: 'cursor:pointer', onclick: () => { m.close(); Cal.openItem(e); } },
          h('span', { class: 'tag', style: App.chipStyle(Cal.cat(e.cat).color) }, Cal.cat(e.cat).name), h('div', { style: 'min-width:0;flex:1' }, h('div', { class: 'li-title' }, e.title), h('div', { class: 'li-sub' }, '업무일정')))));
        m = listModal(`오늘 일정 (${rows.length})`, rows, '오늘 일정이 없습니다.'); };

      const annPopup = () => { let m, dirty = false;
        const body = h('div');
        const row = ({ done, onToggle, open, lead, title, sub, late }) => {
          const cb = h('input', { type: 'checkbox', class: 'ann-chk', checked: done ? 'checked' : null, title: done ? '완료 취소' : '완료 체크' });
          const el = h('div', { class: 'li ann-pop-row' + (done ? ' done' : ''), style: late && !done ? 'color:var(--danger)' : '' },
            h('label', { class: 'ann-chk-wrap', onclick: (e) => e.stopPropagation() }, cb),
            lead, h('div', { style: 'min-width:0;flex:1;cursor:pointer', onclick: () => { m.close(); open(); } }, h('div', { class: 'li-title' }, title), h('div', { class: 'li-sub' }, sub)));
          cb.onchange = () => { onToggle(cb.checked); el.classList.toggle('done', cb.checked); dirty = true; upd(); };
          return el;
        };
        const items = [];
        monAll.forEach(({ it, date }) => items.push({ done: AN.mIsDone(it, ty, tm), it, kind: 'm', date }));
        annAll.forEach(it => items.push({ done: AN.isDone(it, ty, tm), it, kind: 'a' }));
        items.sort((x, y) => (x.done ? 1 : 0) - (y.done ? 1 : 0));
        const cnt = h('div', { class: 'muted small', style: 'margin-bottom:8px' });
        const upd = () => { const n = body.querySelectorAll('.ann-pop-row:not(.done)').length; cnt.textContent = `체크하면 완료 처리됩니다. 남은 업무 ${n}건 · 완료 ${items.length - n}건`; };
        body.appendChild(cnt);
        items.forEach(x => body.appendChild(x.kind === 'm'
          ? row({ done: x.done, onToggle: (v) => AN.mSetDone(x.it, ty, tm, v), open: () => { App.db.annual.view.sub = 'month'; App.go('annual'); }, late: x.date < today,
              lead: h('span', { class: 'ann-date' + (x.date === today ? ' today' : '') }, `${+x.date.slice(5, 7)}/${+x.date.slice(8)}`), title: x.it.title || '제목 없음', sub: h('span', null, h('span', { class: 'tag', style: App.chipStyle(AN.cat(x.it.catId).color) + ';margin-right:6px' }, AN.cat(x.it.catId).name), '월간 · ' + AN.mDayText(x.it)) })
          : row({ done: x.done, onToggle: (v) => AN.setDone(x.it, ty, tm, v), open: () => { App.db.annual.view.sub = 'year'; App.go('annual'); },
              lead: null, title: x.it.title || '제목 없음', sub: h('span', null, h('span', { class: 'tag', style: App.chipStyle(AN.cat(x.it.catId).color) + ';margin-right:6px' }, AN.cat(x.it.catId).name), '연간 · ' + AN.cycleText(x.it)) })));
        upd();
        m = App.modal({ title: `${tm}월 정기 업무`, width: 520, body,
          onClose: () => { if (dirty) App.render(); },
          foot: [h('button', { class: 'btn', onclick: () => { m.close(); App.go('annual'); } }, '정기업무 열기'), h('button', { class: 'btn primary', onclick: () => m.close() }, '닫기')] });
      };

      put('stats', h('div', { class: 'ds-tiles' },
        tile('오늘 일정', pToday.length + todayEvents.length, h('span', null, subItem('개인일정', pToday.length, 'sky'), subItem('업무일정', todayEvents.length, 'blue')), null,
          (pToday.length + todayEvents.length) ? schedPopup : null),
        tile('오늘 업무', starTasks.length + normalToday.length, h('span', null, subItem('중요', starTasks.length, 'yellow'), subItem('일반', normalToday.length, 'gray')), null,
          (starTasks.length + normalToday.length) ? () => T.listPopup('오늘 업무', [...starTasks, ...normalToday]) : null),
        tile('월간 정기 업무', regCount, regDone ? h('span', { class: 'muted small' }, `완료 ${regDone}건 제외`) : null, null,
          (annAll.length + monAll.length) ? annPopup : null),
        tile('기한 경과', overdue.length, null, overdue.length ? 'var(--danger)' : null,
          overdue.length ? () => T.listPopup('기한 경과 업무', overdue) : null)));


      // 선택 날짜 일정 (캘린더 바로 아래에 붙여 클릭 즉시 확인)
      const dayEvs = Cal.eventsOn(st.sel);
      const dayPanel = h('div', { class: 'cal-daypanel' },
        h('div', { class: 'card-head', style: 'margin-top:4px' }, h('div', { class: 'card-title', style: 'font-size:14px' }, `${U.fmtDate(st.sel)} 일정`, h('span', { class: 'muted small' }, dayEvs.length + '건')), h('button', { class: 'link', onclick: () => Cal.editEvent(null, st.sel) }, '+ 등록')),
        dayEvs.length ? dayEvs.map(e => h('div', { class: 'li', onclick: () => Cal.openItem(e) },
          h('span', { class: 'tag', style: App.chipStyle(Cal.cat(e.cat).color) }, Cal.cat(e.cat).name),
          h('div', { style: 'min-width:0;flex:1' }, h('div', { class: 'li-title' }, e.title), h('div', { class: 'li-sub' }, U.fmtDate(e.start) + (e.end !== e.start ? ' ~ ' + U.fmtDate(e.end) : '') + (e.detail ? ' · ' + e.detail.slice(0, 40) : ''))),
          h('span', { class: 'muted small' }, e.kind === 'event' ? '수정' : '열기'))) : h('div', { class: 'empty', style: 'padding:14px' }, '등록된 일정이 없습니다.'));

      // 캘린더 (약식) — 날짜를 누르면 바로 아래 패널이 그 자리에서 갱신 (스크롤 유지)
      const calCard = h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, '통합 캘린더'), h('button', { class: 'link', onclick: () => App.go('calendar') }, '전체 보기 →')),
        Cal.toolbar(() => App.render(), { compact: true }), Cal.filters(() => App.render()),
        Cal.month({ y: st.y, m: st.m, sel: st.sel, compact: true, onCell: (ds) => { st.sel = ds; App.render(); }, onCellDbl: (ds) => Cal.editEvent(null, ds) }),
        h('div', { class: 'muted small', style: 'margin:8px 0' }, '날짜를 누르면 바로 아래에 해당 날짜 일정이 표시됩니다(화면 위치는 그대로). 두 번 누르면 바로 등록할 수 있어요.'),
        dayPanel);
      put('calendar', calCard);

      // 빠른 메모
      const mi = h('textarea', { class: 'textarea', rows: 2, placeholder: '잊지 말아야 할 내용, 전화 메모…', style: 'min-height:64px' });
      const saveMemo = () => {
        const v = mi.value.trim(); if (!v) return;
        const [first, ...rest] = v.split('\n');
        App.db.memos.unshift({ id: U.uid(), title: first.slice(0, 40), body: rest.length ? rest.join('\n') : (first.length > 40 ? first : ''), pinned: false, createdAt: Date.now(), updatedAt: Date.now() });
        App.save(); App.render(); App.toast('저장이 완료되었습니다.');
      };
      mi.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) saveMemo(); });
      const memos = App.db.memos.slice().sort((a, b) => (b.pinned - a.pinned) || (b.updatedAt - a.updatedAt)).slice(0, 4);
      put('memo', h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, '빠른 메모'), h('button', { class: 'link', onclick: () => App.go('memo') }, '전체 보기 →')),
        h('div', { class: 'row', style: 'align-items:stretch' }, mi, h('button', { class: 'btn primary', style: 'height:auto', onclick: saveMemo }, '저장')),
        h('div', { style: 'margin-top:10px' }, memos.length ? memos.map(m => h('div', { class: 'li', style: 'align-items:flex-start' },
          m.pinned ? h('span', { style: 'color:var(--danger);margin-top:2px', html: App.icon('pin', 'sm') }) : null,
          h('div', { style: 'min-width:0;flex:1', onclick: () => App.go('memo', { id: m.id }) }, h('div', { class: 'li-title' }, m.title || '제목 없음'), m.body ? h('div', { class: 'li-sub', style: 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, m.body) : null, h('div', { class: 'li-sub' }, U.fmtDate(U.ymd(new Date(m.updatedAt))))),
          h('button', { class: 'link small', style: 'color:var(--text-3)', onclick: () => { m.pinned = !m.pinned; App.save(); App.render(); } }, m.pinned ? '해제' : '고정'),
          h('button', { class: 'link small', style: 'color:var(--text-3);margin-left:8px', onclick: () => App.go('memo', { id: m.id }) }, '수정'))) : h('div', { class: 'empty', style: 'padding:14px' }, '메모가 없습니다.'))));

      // 오늘 브리핑 (하루 한 번 팝업처럼 뜸, x 누르면 위로 사라짐)
      const brief = () => {
        if (!App.Briefing.shouldPop()) return null;
        const card = App.Briefing.card({ onClose: () => {
          const inner = card.closest('.lay-inner') || card;
          inner.style.height = inner.offsetHeight + 'px'; inner.style.overflow = 'hidden'; void inner.offsetHeight;
          inner.style.transition = 'height .45s cubic-bezier(.4,0,.2,1), opacity .3s, transform .45s'; inner.style.height = '0px'; inner.style.opacity = '0'; inner.style.transform = 'translateY(-12px)';
          setTimeout(() => { App.Briefing.dismiss(); App.render(); }, 470);
        } });
        card.classList.add('bf-pop');
        return card;
      };
      // v3.1.0: 휴대폰에서 아직 PC와 연결하지 않았으면 안내
      { const sy = App.db.settings.sync; if (App.isMobile && !(sy && sy.enabled) && !App.db.settings.hidePairBanner) root.appendChild(h('div', { class: 'dash-pair' },
        h('div', { class: 'pair-ic', html: App.icon('qr') }),
        h('div', { class: 'grow' }, h('b', null, 'PC와 연결하기'), h('span', null, 'PC 화면의 QR을 찍으면 PC의 업무·일정·메모를 이 휴대폰에서도 볼 수 있어요.')),
        h('button', { class: 'btn primary sm', onclick: () => App.Sync.scanAndPair() }, 'QR 촬영'),
        h('button', { class: 'icon-btn', title: '닫기', html: App.icon('x', 'sm'), onclick: () => { App.db.settings.hidePairBanner = true; App.save(); App.render(); } }))); }
      root.appendChild(App.Layout.grid('dashboard', [
        { id: 'brief', title: '오늘의 브리핑', icon: 'sun', w: 12, render: brief },
        { id: 'stats', title: '요약 숫자', icon: 'chart', w: 12, render: () => W.stats },
        { id: 'calendar', title: '통합 캘린더', icon: 'calendar', w: 8, render: () => W.calendar },
        { id: 'memo', title: '빠른 메모', icon: 'memo', w: 4, render: () => W.memo },
      ]));
    },
  };
})();
