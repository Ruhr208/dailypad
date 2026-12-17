/* 메모장 */
'use strict';
(() => {
  const { h, U } = App;
  let q = '', selId = null;
  const hl = (text, query) => {
    const s = String(text || ''); if (!query) return U.esc(s);
    const i = s.toLowerCase().indexOf(query.toLowerCase());
    if (i < 0) return U.esc(s);
    return U.esc(s.slice(0, i)) + '<mark>' + U.esc(s.slice(i, i + query.length)) + '</mark>' + U.esc(s.slice(i + query.length));
  };
  App.pages.memo = {
    render(root, params) {
      if (params && params.id) { selId = params.id; App.params = {}; }
      const memos = App.db.memos;
      const list = memos.filter(m => !q || (m.title || '').toLowerCase().includes(q.toLowerCase()) || (m.body || '').toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => (b.pinned - a.pinned) || (b.updatedAt - a.updatedAt));
      let cur = memos.find(m => m.id === selId) || list[0];
      const newMemo = () => { const m = { id: U.uid(), title: '', body: '', pinned: false, createdAt: Date.now(), updatedAt: Date.now() }; memos.unshift(m); selId = m.id; q = ''; App.save(); App.render(); setTimeout(() => { const t = document.querySelector('.memo-editor .title-in'); t && t.focus(); }, 0); };
      root.appendChild(App.pageHead('메모장', `전체 ${memos.length}개 · 중요한 메모는 상단에 고정할 수 있어요.`, [h('button', { class: 'btn primary', onclick: newMemo }, App.ic('plus', 'sm'), '새 메모')]));
      const lay = h('div', { class: 'memo-layout' });
      const search = h('input', { class: 'input', placeholder: '제목·내용 검색', value: q });
      search.addEventListener('input', U.debounce(() => { q = search.value; App.render(); setTimeout(() => { const s = document.querySelector('.memo-search input'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }, 0); }, 200));
      const left = h('div', { style: 'display:flex;flex-direction:column;gap:10px;min-height:0' },
        h('div', { class: 'memo-search', style: 'position:relative' }, search),
        h('div', { class: 'memo-list' }, list.length ? list.map(m => {
          const it = h('div', { class: 'memo-item' + (cur && m.id === cur.id ? ' active' : ''), onclick: () => { selId = m.id; App.render(); } },
            h('div', { class: 't' }, m.pinned ? h('span', { style: 'color:var(--danger)', html: App.icon('pin', 'xs') }) : null, h('span', { html: hl(m.title || '제목 없음', q) })),
            m.body ? h('div', { class: 'b', html: hl(m.body, q) }) : null,
            h('div', { class: 'd' }, U.fmtStamp(m.updatedAt)));
          return it;
        }) : h('div', { class: 'empty' }, q ? '검색 결과가 없습니다.' : '메모가 없습니다.')));
      lay.appendChild(left);
      const right = h('div', { class: 'card memo-editor' });
      if (cur) {
        const touch = () => { cur.updatedAt = Date.now(); App.save(); };
        const title = h('input', { class: 'title-in', value: cur.title, placeholder: '제목' });
        const liveList = () => { const a = document.querySelector('.memo-item.active'); if (!a) return; a.querySelector('.t span:last-child').textContent = cur.title || '제목 없음'; const b = a.querySelector('.b'); if (b) b.textContent = cur.body; };
        title.oninput = () => { cur.title = title.value; touch(); liveList(); };
        const body = h('textarea', { placeholder: '메모 내용을 입력하세요' }, cur.body || '');
        body.oninput = () => { cur.body = body.value; touch(); liveList(); };
        right.appendChild(h('div', { class: 'row', style: 'margin-bottom:6px' }, h('span', { class: 'muted small grow' }, '수정 ' + U.fmtStamp(cur.updatedAt) + ' · 자동 저장'),
          h('button', { class: 'btn sm' + (cur.pinned ? ' primary' : ''), onclick: () => { cur.pinned = !cur.pinned; App.save(); App.render(); App.toast(cur.pinned ? '상단에 고정했습니다.' : '고정을 해제했습니다.'); } }, App.ic('pin', 'sm'), cur.pinned ? '고정됨' : '상단 고정'),
          h('button', { class: 'btn sm danger', onclick: async () => { if (await App.confirm('이 메모를 삭제할까요?', { danger: true, ok: '삭제' })) { App.db.memos = memos.filter(m => m.id !== cur.id); selId = null; App.save(); App.render(); App.toast('삭제되었습니다.'); } } }, App.ic('trash', 'sm'), '삭제')));
        right.appendChild(title); right.appendChild(body);
      } else right.appendChild(h('div', { class: 'empty', style: 'margin:auto' }, App.ic('memo'), '왼쪽에서 메모를 선택하거나 새 메모를 만들어 보세요.'));
      lay.appendChild(right);
      root.appendChild(lay);
    },
  };
})();
