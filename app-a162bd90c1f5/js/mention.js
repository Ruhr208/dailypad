/* @태그 입력기 : @오늘/@어제/@내일/날짜, 다른 업무 링크 */
'use strict';
(() => {
  const { h, U } = App;
  const L = '⟦', R = '⟧';
  const RE = /⟦([dt]):([^⟧]+)⟧/g;
  const M = App.Mention = {};

  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const weekStart = (ds) => { const x = U.parse(ds); return U.addDays(ds, -((x.getDay() + 6) % 7)); }; // 월요일 기준 주 시작
  M.dateLabel = (s) => {
    const diff = U.diff(U.today(), s);
    if (diff === 0) return '오늘';
    if (diff === -1) return '어제';
    if (diff === -2) return '그제';
    if (diff === 1) return '내일';
    if (diff === 2) return '모레';
    const d = U.parse(s);
    const wk = Math.round(U.diff(weekStart(U.today()), weekStart(s)) / 7);
    if (wk === -1) return '지난주 ' + WD[d.getDay()] + '요일';
    if (wk === 0) return '이번주 ' + WD[d.getDay()] + '요일';
    if (wk === 1) return '다음주 ' + WD[d.getDay()] + '요일';
    return `${d.getFullYear()}년${d.getMonth() + 1}월${d.getDate()}일`;
  };
  M.token = (type, val) => `${L}${type}:${val}${R}`;
  M.chip = (type, val) => {
    let label;
    if (type === 'd') label = '@' + M.dateLabel(val);
    else { const t = App.db.tasks.find(x => x.id === val); label = '@' + (t ? (t.name || '제목 없음') : '삭제된 업무'); }
    const s = h('span', { class: 'mention' + (type === 't' ? ' task' : ''), contenteditable: 'false', 'data-type': type, 'data-val': val }, label);
    if (type === 'd') s.title = U.fmtKor(val);
    return s;
  };
  M.toPlain = (text) => String(text || '').replace(RE, (m, type, val) => type === 'd' ? '@' + M.dateLabel(val) : '@' + ((App.db.tasks.find(x => x.id === val) || {}).name || '업무'));
  M.toHtml = (text) => {
    let out = '', last = 0; const s = String(text || '');
    s.replace(RE, (m, type, val, idx) => { out += U.esc(s.slice(last, idx)); out += `<b>${U.esc(M.toPlain(m))}</b>`; last = idx + m.length; });
    return out + U.esc(s.slice(last));
  };
  M.render = (el, text) => {
    el.innerHTML = '';
    const s = String(text || ''); let last = 0, m;
    RE.lastIndex = 0;
    while ((m = RE.exec(s))) {
      if (m.index > last) el.appendChild(document.createTextNode(s.slice(last, m.index)));
      el.appendChild(M.chip(m[1], m[2]));
      last = m.index + m[0].length;
    }
    if (last < s.length) el.appendChild(document.createTextNode(s.slice(last)));
  };
  M.serialize = (el) => {
    let out = '';
    el.childNodes.forEach(n => {
      if (n.nodeType === 3) out += n.textContent;
      else if (n.classList && n.classList.contains('mention')) out += M.token(n.dataset.type, n.dataset.val);
      else if (n.nodeName === 'BR') out += ' ';
      else out += n.textContent;
    });
    return out.replace(/ /g, ' ');
  };
  M.firstDate = (text) => { RE.lastIndex = 0; let m; while ((m = RE.exec(String(text || '')))) if (m[1] === 'd') return m[2]; return null; };

  // 편집기에 @ 기능 연결
  M.attach = (el, { onChange, onDate, onEnter, onBackspaceEmpty, excludeTaskId }) => {
    el.contentEditable = 'true';
    let pop = null, items = [], sel = 0, ctx = null;

    const closePop = () => { if (pop) { pop._close && pop._close(); pop = null; } };
    const caretCtx = () => {
      const s = window.getSelection();
      if (!s.rangeCount) return null;
      const r = s.getRangeAt(0);
      const node = r.startContainer;
      if (node.nodeType !== 3 || !el.contains(node)) return null;
      const before = node.textContent.slice(0, r.startOffset);
      const m = before.match(/@([^\s@]{0,20})$/);
      if (!m) return null;
      return { node, start: r.startOffset - m[0].length, end: r.startOffset, q: m[1] };
    };
    const insertChip = (type, val) => {
      if (!ctx) return;
      const { node, start, end } = ctx;
      const after = node.splitText(start);
      after.textContent = after.textContent.slice(end - start);
      const chip = M.chip(type, val);
      const space = document.createTextNode(' ');
      node.parentNode.insertBefore(chip, after);
      node.parentNode.insertBefore(space, after);
      const r = document.createRange(); r.setStart(space, 1); r.collapse(true);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      closePop();
      if (type === 'd' && onDate) onDate(val);
      onChange && onChange(M.serialize(el));
    };
    const build = () => {
      const q = ctx.q;
      const t = U.today();
      const dates = [
        { label: '오늘', sub: U.fmtDate(t), type: 'd', val: t }, { label: '어제', sub: U.fmtDate(U.addDays(t, -1)), type: 'd', val: U.addDays(t, -1) },
        { label: '그제', sub: U.fmtDate(U.addDays(t, -2)), type: 'd', val: U.addDays(t, -2) },
        { label: '내일', sub: U.fmtDate(U.addDays(t, 1)), type: 'd', val: U.addDays(t, 1) }, { label: '모레', sub: U.fmtDate(U.addDays(t, 2)), type: 'd', val: U.addDays(t, 2) },
        { label: '날짜 선택…', sub: '달력에서 고르기', type: 'pick' },
      ].filter(d => !q || d.label.includes(q));
      // 숫자 날짜 입력 (예: @12.3, @2026.12.3)
      const dm = q.match(/^(?:(\d{4})[.\-/])?(\d{1,2})[.\-/](\d{1,2})$/);
      if (dm) { const y = dm[1] || new Date().getFullYear(); const v = `${y}-${U.pad(dm[2])}-${U.pad(dm[3])}`; if (U.parse(v) && !isNaN(U.parse(v))) dates.unshift({ label: M.dateLabel(v), sub: U.fmtDate(v), type: 'd', val: v }); }
      const tasks = App.db.tasks.filter(x => x.id !== excludeTaskId && (x.name || '').toLowerCase().includes(q.toLowerCase())).slice(0, 8)
        .map(x => ({ label: x.name || '제목 없음', sub: '업무', type: 't', val: x.id }));
      items = [...dates, ...tasks];
      sel = Math.min(sel, Math.max(0, items.length - 1));
      const box = h('div', { style: 'min-width:230px' });
      if (dates.length) box.appendChild(h('div', { class: 'pop-label' }, '날짜'));
      items.forEach((it, i) => {
        if (i === dates.length && tasks.length) box.appendChild(h('div', { class: 'pop-label' }, '업무 연결'));
        box.appendChild(h('div', { class: 'pop-item' + (i === sel ? ' sel' : ''), onmousedown: (e) => { e.preventDefault(); choose(i); } },
          App.ic(it.type === 't' ? 'file' : 'calendar', 'sm'), h('span', null, it.label), h('span', { class: 'muted small', style: 'margin-left:auto' }, it.sub)));
      });
      if (!items.length) box.appendChild(h('div', { class: 'pop-label' }, '결과 없음'));
      return box;
    };
    const show = () => {
      const s = window.getSelection(); const r = s.getRangeAt(0).cloneRange();
      const rect = r.getBoundingClientRect();
      const anchorRect = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom || rect.top + 18 };
      if (pop) pop.remove();
      pop = App.pop(anchorRect, build(), { onClose: () => { pop = null; } });
    };
    const choose = (i) => {
      const it = items[i]; if (!it) return;
      if (it.type === 'pick') {
        const savedCtx = ctx; closePop();
        const rect = el.getBoundingClientRect();
        App.datePicker({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }, U.today(), (d) => { if (d) { ctx = savedCtx; insertChip('d', d); } }, { allowClear: false });
        return;
      }
      insertChip(it.type, it.val);
    };

    el.addEventListener('input', () => {
      ctx = caretCtx();
      if (ctx) { sel = 0; show(); } else closePop();
      onChange && onChange(M.serialize(el));
    });
    el.addEventListener('keydown', (e) => {
      if (pop && ctx) {
        if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); show(); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % Math.max(1, items.length); show(); return; }
        if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(sel); return; }
        if (e.key === 'Escape') { e.preventDefault(); closePop(); return; }
      }
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); onEnter && onEnter(); }
      if (e.key === 'Backspace' && !el.textContent.length && onBackspaceEmpty) { e.preventDefault(); onBackspaceEmpty(); }
    });
    el.addEventListener('blur', () => setTimeout(closePop, 150));
    el.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\n/g, ' ')); });
    el.addEventListener('click', (e) => {
      const m = e.target.closest('.mention');
      if (m && m.dataset.type === 't') { const t = App.db.tasks.find(x => x.id === m.dataset.val); if (t) App.Tasks.openPeek(t.id); else App.toast('삭제된 업무입니다.', 'info'); }
    });
  };
})();
