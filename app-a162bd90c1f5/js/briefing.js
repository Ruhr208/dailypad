/* 브리핑 : 오늘·이번 주 중요한 업무와 일정, 날씨 핵심을 짧게 정리 */
'use strict';
(() => {
  const { h, U } = App;
  const B = App.Briefing = {};

  const weekEnd = (s) => { const d = U.parse(s); return U.addDays(s, (7 - d.getDay()) % 7 || 7); }; // 이번 주 일요일(오늘이 일요일이면 다음 일요일)

  B.build = () => {
    const T = App.Tasks, Cal = App.Cal, W = App.Weather;
    const t0 = U.today(), t1 = U.addDays(t0, 1), y0 = U.addDays(t0, -1), we = weekEnd(t0);
    const open = App.db.tasks.filter(t => !T.isDone(t));
    const dueOf = (t) => t.due || t.periodEnd || '';
    const pri0 = (T.opts('priority')[0] || {}).id;
    const todayT = T.todayTasks();
    const overdue = open.filter(t => dueOf(t) && dueOf(t) < t0).sort((a, b) => dueOf(a).localeCompare(dueOf(b)));
    const dueToday = open.filter(t => dueOf(t) === t0);
    const dueTomorrow = open.filter(t => dueOf(t) === t1);
    const weekDue = open.filter(t => dueOf(t) > t1 && dueOf(t) <= we).sort((a, b) => dueOf(a).localeCompare(dueOf(b)));
    const important = open.filter(t => t.star || (pri0 && t.priorityId === pri0)).filter(t => !overdue.includes(t) && !dueToday.includes(t));
    const evToday = Cal.eventsOn(t0).filter(e => e.kind !== 'task');
    const evWeek = Cal.allEvents().filter(e => e.kind !== 'task' && e.start > t0 && e.start <= we).sort((a, b) => a.start.localeCompare(b.start));
    const doneY = App.db.tasks.filter(t => T.isDone(t) && t.doneAt && U.ymd(new Date(t.doneAt)) === y0);
    const newY = App.db.tasks.filter(t => t.createdAt && U.ymd(new Date(t.createdAt)) === y0);
    const lbl = (s) => { const n = U.diff(t0, s); return n === 0 ? '오늘' : n === 1 ? '내일' : n < 0 ? `${-n}일 지남` : `${U.parse(s).getMonth() + 1}/${U.parse(s).getDate()}(${U.dow[U.parse(s).getDay()]})`; };
    const task = (t, extra) => ({ text: (t.star ? '★ ' : '') + (t.name || '제목 없음'), sub: extra || (dueOf(t) ? '마감 ' + lbl(dueOf(t)) : T.periodText(t)), taskId: t.id, lv: dueOf(t) && dueOf(t) < t0 ? 'hot' : dueOf(t) === t0 ? 'warn' : '' });
    const ev = (e) => ({ text: e.title, sub: `${lbl(e.start)}${e.end !== e.start ? ' ~ ' + U.fmtDate(e.end, { short: true }) : ''} · ${Cal.cat(e.cat).name}`, eventId: e.id });

    const sec = [];
    const todayItems = [...overdue.map(t => task(t, `마감 ${lbl(dueOf(t))} · 기한 경과`)), ...dueToday.map(t => task(t, '오늘 마감')), ...todayT.filter(t => !overdue.includes(t) && !dueToday.includes(t)).map(t => task(t, '오늘 진행')), ...evToday.map(ev)];
    sec.push({ id: 'today', title: '오늘 꼭 볼 것', icon: 'flag', items: todayItems, empty: '오늘 예정된 업무와 일정이 없습니다.' });
    const weekItems = [...dueTomorrow.map(t => task(t, '내일 마감')), ...weekDue.map(t => task(t)), ...important.filter(t => !dueTomorrow.includes(t) && !weekDue.includes(t)).slice(0, 4).map(t => task(t, '중요 표시')), ...evWeek.slice(0, 6).map(ev)];
    sec.push({ id: 'week', title: `이번 주 (~${U.fmtDate(we, { short: true })})`, icon: 'calendar', items: weekItems, empty: '이번 주 마감·일정이 없습니다.' });
    // 날씨
    const wx = [];
    if (W && W.data) {
      const d = W.data, ti = d.daily.time.indexOf(t0), c = d.current;
      if (ti >= 0) wx.push({ text: `${W.code(c.weather_code).t} ${Math.round(c.temperature_2m)}℃ · 최고 ${Math.round(d.daily.temperature_2m_max[ti])}° / 최저 ${Math.round(d.daily.temperature_2m_min[ti])}° · 강수확률 ${d.daily.precipitation_probability_max[ti] ?? 0}%`, sub: (App.db.settings.weatherLoc || {}).name || '' });
    }
    if (W) W.localWarnings().forEach(w => wx.push({ text: `⚠ ${w.kind}${w.level} 발효`, sub: `${W.fmtT(w.effective)} 이후 · 해제예고 ${w.release}`, lv: w.level.includes('경보') ? 'hot' : 'warn' }));
    if (W && W.data) { const p = W.predict(); if (p) W.insights(p).filter(x => x.lv === 'hot' || x.lv === 'warn' || x.lv === 'task').slice(0, 4).forEach(x => wx.push({ text: x.text, lv: x.lv === 'task' ? '' : x.lv, taskId: x.taskId })); }
    sec.push({ id: 'weather', title: '날씨 핵심', icon: 'weather', items: wx, empty: W && W.error ? '날씨 정보를 불러오지 못했습니다.' : '날씨 정보를 불러오는 중…' });
    // 어제 정리
    const yItems = [...doneY.map(t => ({ text: '✔ ' + (t.name || '제목 없음'), sub: '어제 완료', taskId: t.id })), ...newY.filter(t => !doneY.includes(t)).map(t => ({ text: '＋ ' + (t.name || '제목 없음'), sub: '어제 새로 등록', taskId: t.id }))];
    sec.push({ id: 'yesterday', title: '어제 정리', icon: 'history', items: yItems, empty: '어제 완료하거나 새로 등록한 업무가 없습니다.' });

    // 한 줄 요약
    const parts = [];
    parts.push(`오늘 할 업무 ${todayT.length}건`);
    if (dueToday.length) parts.push(`오늘 마감 ${dueToday.length}건`);
    if (overdue.length) parts.push(`기한 지난 업무 ${overdue.length}건`);
    if (evToday.length) parts.push(`일정 ${evToday.length}건`);
    let head = parts.join(', ') + '이 있습니다.';
    const warns = W ? W.localWarnings() : [];
    if (warns.length) head += ` ${warns.map(w => w.kind + w.level).join('·')} 발효 중입니다.`;
    const tips = [];
    if (overdue.length) tips.push(`기한이 지난 '${overdue[0].name}'부터 정리하세요.`);
    else if (dueToday.length) tips.push(`오늘 마감인 '${dueToday[0].name}'을(를) 먼저 챙기세요.`);
    else if (dueTomorrow.length) tips.push(`내일 마감 '${dueTomorrow[0].name}' 준비가 필요합니다.`);
    const hot = sec[2].items.find(x => x.lv === 'hot' || x.lv === 'warn'); if (hot && !hot.text.startsWith('⚠')) tips.push(hot.text.split(' — ')[1] ? hot.text.split(' — ')[1] + '.' : hot.text);
    return { date: t0, head, tips, sections: sec };
  };

  const itemEl = (it) => h('div', { class: 'bf-item' + (it.lv ? ' lv-' + it.lv : '') + (it.taskId || it.eventId ? ' click' : ''), onclick: it.taskId ? () => App.Tasks.openPeek(it.taskId) : it.eventId ? () => App.Cal.editEvent(it.eventId) : null },
    h('span', { class: 'bf-t' }, it.text), it.sub ? h('span', { class: 'bf-s' }, it.sub) : null);

  // 브리핑 카드 (대시보드 팝업 · 브리핑 메뉴 공용)
  B.card = ({ onClose, full } = {}) => {
    const card = h('div', { class: 'card brief-card' + (full ? ' full' : '') });
    const draw = () => {
      const b = B.build(), lt = App.Lunar.text(b.date);
      card.innerHTML = '';
      const hr = new Date().getHours(); const hi = hr < 12 ? '좋은 아침입니다' : hr < 18 ? '좋은 오후입니다' : '오늘 하루도 수고하셨습니다';
      card.appendChild(h('div', { class: 'bf-top' },
        onClose ? h('button', { class: 'bf-x', title: '오늘 브리핑 닫기', html: App.icon('x', 'sm'), onclick: onClose }) : null,
        h('div', { class: 'bf-sun', html: App.icon('sun') }),
        h('div', { class: 'grow' }, h('div', { class: 'bf-hi' }, `${hi} · 오늘의 브리핑`), h('div', { class: 'bf-date' }, `${U.fmtKor(b.date)}  ${lt.lunar}${lt.term ? ' · ' + lt.term : ''}`)),
        !full ? h('button', { class: 'btn ghost sm', onclick: () => App.go('briefing') }, '자세히 →') : null));
      card.appendChild(h('div', { class: 'bf-head' }, b.head));
      if (b.tips.length) card.appendChild(h('div', { class: 'bf-tips' }, b.tips.map(t => h('div', null, App.ic('sparkle', 'xs'), ' ', t))));
      const grid = h('div', { class: 'bf-grid' });
      b.sections.forEach(s => {
        const list = full ? s.items : s.items.slice(0, 5);
        grid.appendChild(h('div', { class: 'bf-sec' }, h('div', { class: 'bf-sec-t' }, App.ic(s.icon, 'sm'), s.title, s.items.length ? h('span', { class: 'bf-n' }, s.items.length) : null),
          list.length ? list.map(itemEl) : h('div', { class: 'bf-empty' }, s.empty),
          !full && s.items.length > 5 ? h('div', { class: 'bf-more', onclick: () => App.go('briefing') }, `외 ${s.items.length - 5}건 더 보기`) : null));
      });
      card.appendChild(grid);
    };
    draw();
    const wxReady = Promise.all([App.Weather.load().catch(() => {}), App.Weather.loadWarnings().catch(() => {})]);
    wxReady.then(() => { if (card.isConnected) draw(); });
    return card;
  };

  B.shouldPop = () => App.db.settings.briefAuto !== false && App.db.settings.briefDismissed !== U.today();
  B.dismiss = () => { App.db.settings.briefDismissed = U.today(); App.save(); };

  App.pages.briefing = {
    render(root) {
      const s = App.db.settings;
      root.appendChild(App.pageHead('Daily Briefing', '어제까지 기록된 업무·일정과 날씨를 바탕으로 오늘과 이번 주에 챙길 것을 정리합니다.', [
        h('label', { class: 'row small', style: 'gap:6px;cursor:pointer' }, h('button', { class: 'switch' + (s.briefAuto !== false ? ' on' : ''), onclick: () => { s.briefAuto = s.briefAuto === false; App.save(); App.render(); } }, h('i')), '매일 처음 실행 시 대시보드에 띄우기'),
        h('button', { class: 'btn', onclick: () => { s.briefDismissed = null; App.save(); App.go('dashboard'); } }, App.ic('dashboard', 'sm'), '대시보드에 다시 띄우기'),
        h('button', { class: 'btn primary', onclick: () => { App.db.ai.ctx = { ...App.db.ai.ctx, today: true, tasks: true, calendar: true, weather: true }; App.save(); App.go('ai'); setTimeout(() => App.AI.send('오늘과 이번 주 업무, 일정, 날씨를 바탕으로 업무 브리핑을 해 주세요. 우선순위와 주의할 점, 오늘 바로 할 일 3가지를 알려 주세요.'), 100); } }, App.ic('ai', 'sm'), 'AI로 자세한 브리핑')]));
      root.appendChild(B.card({ full: true }));
    },
  };
})();
