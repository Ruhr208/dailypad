/* 디지털 명함집 (v1.3.0) : 명함을 수동으로 입력·보관하고 검색 (OCR 없음) */
'use strict';
(() => {
  const { h, U } = App;
  const C = App.Cards = {};
  const D = () => App.db.cards;

  C.cat = (id) => D().cats.find(c => c.id === id) || { id: '', name: '미분류', color: 'gray' };
  const chip = (name, color) => h('span', { class: 'chip', style: App.chipStyle(color) }, name);

  // 입력 항목 정의
  const FIELDS = [
    { key: 'name', label: '이름', ph: '홍길동', req: true },
    { key: 'title', label: '직급 · 직책', ph: '팀장 / 주무관' },
    { key: 'org', label: '회사 · 기관', ph: '○○주식회사 / ○○시청' },
    { key: 'dept', label: '부서', ph: '시설관리팀' },
    { key: 'mobile', label: '휴대전화', ph: '010-0000-0000', type: 'tel' },
    { key: 'phone', label: '전화 (대표 · 사무실)', ph: '031-000-0000', type: 'tel' },
    { key: 'fax', label: '팩스', ph: '031-000-0000', type: 'tel' },
    { key: 'email', label: '이메일', ph: 'name@example.com', type: 'email' },
    { key: 'addr', label: '주소', ph: '경기도 ○○시 ○○로 00', wide: true },
    { key: 'web', label: '홈페이지', ph: 'www.example.com', wide: true },
  ];

  const blank = () => ({ id: U.uid(), name: '', title: '', org: '', dept: '', mobile: '', phone: '', fax: '', email: '', addr: '', web: '', memo: '', catId: D().cats[0] ? D().cats[0].id : '', star: false, img: '', createdAt: Date.now() });

  // 명함 OCR 결과(텍스트) → 항목 자동 분류 (오프라인, 휴리스틱)
  const TITLE_RE = /(대표이사|대표|회장|부회장|사장|부사장|전무|상무이사|상무|이사|감사|실장|본부장|센터장|소장|원장|국장|부장|차장|과장|팀장|계장|대리|주임|사원|주무관|주사|서기관|사무관|주사보|담당|매니저|수석|책임|선임|연구원|교수|강사|기사|기술사|변호사|세무사|회계사|노무사|CEO|CTO|CFO|COO|Manager|Director|President|Engineer)/;
  const ORG_RE = /(주식회사|㈜|\(주\)|\(사\)|재단법인|사단법인|유한회사|합자회사|협동조합|센터|시청|구청|군청|도청|교육청|주민센터|공사|공단|진흥원|연구원|연구소|대학교|대학|재단|조합|상사|산업|엔지니어링|건설|설비|시스템|테크|그룹|상회|기업|Inc\.?|Corp\.?|Co\.|Ltd\.?|LLC|Company|University)/i;
  const ADDR_RE = /(특별시|광역시|특별자치|자치도|[가-힣]+시\s|[가-힣]+도\s|[가-힣]+구\s|[가-힣]+군\s|[가-힣]+읍|[가-힣]+면|[가-힣]+동|[가-힣]+로|[가-힣]+길|번지|\d+층|\d+호)/;
  const PHONE_RE = /(?:\+?82[-\s]?)?0\d{1,2}[-.\s)]?\s?\d{3,4}[-.\s]?\d{4}/g;
  C.parseCard = (text) => {
    const raw = String(text || '').replace(/[|·•∙]/g, ' ');
    const lines = raw.split('\n').map(s => s.trim()).filter(Boolean);
    const all = lines.join(' ');
    const out = { name: '', title: '', org: '', dept: '', mobile: '', phone: '', fax: '', email: '', addr: '', web: '' };
    const em = all.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/); if (em) out.email = em[0];
    const web = all.match(/(?:https?:\/\/)?www\.[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?:\/[^\s]*)?/); if (web) out.web = web[0];
    // 전화/휴대/팩스 분류 — 숫자 바로 앞 라벨로 판단
    const used = new Set();
    lines.forEach(ln => {
      const re = new RegExp(PHONE_RE.source, 'g'); let m;
      while ((m = re.exec(ln))) {
        const num = m[0]; const d = num.replace(/\D/g, '').replace(/^82/, '0');
        if (used.has(d)) continue; used.add(d);
        const near = ln.slice(Math.max(0, m.index - 9), m.index).toLowerCase();
        const isMobile = /^01[016789]/.test(d);
        const faxN = /fax|팩스|f\s*[).:]|\bf\s*$/.test(near);
        if (faxN) { if (!out.fax) out.fax = num; }
        else if (isMobile) { if (!out.mobile) out.mobile = num; }
        else if (!out.phone) out.phone = num;
        else if (!out.fax) out.fax = num;
      }
    });
    // 조직
    for (const ln of lines) { if (ORG_RE.test(ln)) { out.org = ln.replace(/\s{2,}/g, ' ').trim(); break; } }
    // 직급
    for (const ln of lines) { const t = ln.match(TITLE_RE); if (t) { out.title = t[0]; break; } }
    // 이름 (한글 2~4자; 직급어 제거 후)
    for (const ln of lines) {
      const cl = ln.replace(TITLE_RE, '').replace(/[A-Za-z0-9@._()\-\/]/g, '').replace(/\s+/g, '');
      if (/^[가-힣]{2,4}$/.test(cl) && cl !== out.org) { out.name = cl; break; }
    }
    // 주소
    for (const ln of lines) { if (ADDR_RE.test(ln) && /\d/.test(ln) && ln.length > 6 && ln !== out.org) { out.addr = ln.replace(/^\s*(주\s*소|address|addr)\s*[:.]?\s*/i, '').trim(); break; } }
    // 부서
    for (const ln of lines) {
      const d = ln.match(/([가-힣A-Za-z]{1,12}(?:팀|부서|과|실|본부|센터|부(?![가-힣])))/);
      if (d && d[1] !== out.org && !(out.title && out.title.indexOf(d[1]) >= 0)) { out.dept = d[1]; break; }
    }
    return out;
  };

  /* ───── 명함 추가 · 편집 ───── */
  C.edit = (id) => {
    const isNew = !id;
    const src = isNew ? blank() : D().items.find(x => x.id === id);
    if (!src) return;
    const c = U.clone(src);

    const inputs = {};
    const field = (f) => {
      const inp = h('input', { class: 'input', type: f.type || 'text', placeholder: f.ph || '', value: c[f.key] || '', oninput: (e) => { c[f.key] = e.target.value; } });
      inputs[f.key] = inp;
      return h('label', { class: 'fld' + (f.wide ? ' wide' : '') }, h('span', { class: 'fld-l' }, f.label, f.req ? h('b', { style: 'color:var(--accent)' }, ' *') : null), inp);
    };

    // 분류 선택
    const catSel = h('select', { class: 'select', onchange: (e) => { c.catId = e.target.value; } },
      D().cats.map(x => h('option', { value: x.id, selected: x.id === c.catId }, x.name)));

    // 명함 이미지
    const imgBox = h('div', { class: 'card-img-box' });
    const drawImg = () => {
      imgBox.innerHTML = '';
      if (c.img) {
        imgBox.appendChild(h('img', { src: c.img, class: 'card-img' }));
        imgBox.appendChild(h('button', { class: 'btn ghost xs', style: 'position:absolute;top:6px;right:6px', onclick: () => { c.img = ''; drawImg(); } }, App.ic('trash', 'xs'), '제거'));
      } else {
        imgBox.appendChild(h('div', { class: 'card-img-empty' }, App.ic('idcard'), h('div', { class: 'muted small', style: 'margin-top:6px' }, '명함 사진을 끌어다 놓거나 아래 버튼으로 추가')));
      }
    };
    const readImg = (file) => {
      if (!file || !/^image\//.test(file.type)) { App.toast('이미지 파일만 넣을 수 있습니다.', 'info'); return; }
      const r = new FileReader(); r.onload = () => { c.img = String(r.result); drawImg(); }; r.readAsDataURL(file);
    };
    imgBox.addEventListener('dragover', (e) => { e.preventDefault(); imgBox.classList.add('drag-over'); });
    imgBox.addEventListener('dragleave', () => imgBox.classList.remove('drag-over'));
    imgBox.addEventListener('drop', (e) => { e.preventDefault(); imgBox.classList.remove('drag-over'); if (e.dataTransfer.files[0]) readImg(e.dataTransfer.files[0]); });
    drawImg();
    const pickImg = h('button', { class: 'btn sm', onclick: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => i.files[0] && readImg(i.files[0]); i.click(); } }, App.ic('plus', 'sm'), '명함 사진 추가');

    // 사진에서 정보 자동 입력 (오프라인 OCR — 인터넷 불필요)
    const ocrBtn = h('button', { class: 'btn sm', onclick: () => runOcr() }, App.ic('idcard', 'sm'), '사진에서 정보 읽기');
    const runOcr = async () => {
      if (!c.img) { App.toast('먼저 명함 사진을 추가해 주세요.', 'info'); return; }
      if (!window.api.ocrRecognize) { App.toast('사진 자동 입력은 프로그램(exe)에서 사용할 수 있습니다.', 'info'); return; }
      const mm = /^data:[^;]+;base64,(.*)$/.exec(c.img || '');
      if (!mm) { App.toast('이미지를 읽을 수 없습니다. 다시 추가해 주세요.', 'err'); return; }
      ocrBtn.disabled = true; const old = ocrBtn.innerHTML; ocrBtn.textContent = '사진 분석 중… (처음엔 잠시 걸려요)';
      try {
        const r = await window.api.ocrRecognize({ base64: mm[1] });
        if (!r.ok) { App.toast('자동 입력 실패: ' + (r.error || '오류'), 'err'); return; }
        const data = C.parseCard(r.text || '');
        let n = 0;
        FIELDS.forEach(f => { const val = (data[f.key] || '').trim(); if (val) { c[f.key] = val; if (inputs[f.key]) inputs[f.key].value = val; n++; } });
        App.toast(n ? `${n}개 항목을 채웠습니다. 내용을 확인·수정한 뒤 저장하세요.` : '글자를 읽지 못했습니다. 더 밝고 선명한 사진으로 다시 시도해 주세요.', n ? 'ok' : 'info');
      } catch (e) { App.toast('자동 입력 중 오류: ' + (e.message || e), 'err'); }
      finally { ocrBtn.disabled = false; ocrBtn.innerHTML = old; }
    };

    const memo = h('textarea', { class: 'textarea', rows: 3, placeholder: '메모 (만난 자리, 특이사항 등)', value: c.memo || '' , oninput: (e) => { c.memo = e.target.value; } });

    const m = App.modal({
      title: isNew ? '명함 추가' : '명함 편집', width: 720,
      body: h('div', { class: 'card-form' },
        h('div', { class: 'card-form-grid' }, FIELDS.map(field)),
        h('div', { class: 'fld wide' }, h('span', { class: 'fld-l' }, '분류'), catSel),
        h('div', { class: 'fld wide' }, h('span', { class: 'fld-l' }, '메모'), memo),
        h('div', { class: 'fld wide' }, h('span', { class: 'fld-l' }, '명함 사진'), imgBox, h('div', { class: 'row', style: 'margin-top:8px;gap:8px' }, pickImg, ocrBtn),
          h('div', { class: 'muted small', style: 'margin-top:6px' }, '※ [사진에서 정보 읽기]는 AI 비서에 등록한 키로 사진을 분석해 칸을 자동으로 채웁니다. 결과는 확인 후 저장하세요.'))),
      foot: [
        !isNew ? h('button', { class: 'btn danger', style: 'margin-right:auto', onclick: async () => { if (await App.confirm(`'${src.name || '이 명함'}'을(를) 삭제할까요?`, { danger: true, ok: '삭제' })) { D().items = D().items.filter(x => x.id !== src.id); App.save(); m.close(); App.render(); App.toast('삭제되었습니다.'); } } }, App.ic('trash', 'sm'), '삭제') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, '취소'),
        h('button', { class: 'btn primary', onclick: () => {
          if (!(c.name || '').trim()) { App.toast('이름을 입력해 주세요.', 'info'); inputs.name && inputs.name.focus(); return; }
          if (isNew) D().items.push(c); else { const i = D().items.findIndex(x => x.id === src.id); if (i >= 0) D().items[i] = c; }
          App.save(); m.close(); App.render(); App.toast(isNew ? '명함이 추가되었습니다.' : '저장되었습니다.');
        } }, App.ic('check', 'sm'), isNew ? '추가' : '저장'),
      ].filter(Boolean),
    });
    setTimeout(() => inputs.name && inputs.name.focus(), 0);
  };

  /* ───── 분류 관리 ───── */
  const editCats = () => {
    const list = h('div', { class: 'ne-list' });
    const draw = () => {
      list.innerHTML = '';
      D().cats.forEach((cc, i) => {
        const sw = h('button', { class: 'color-sw', style: `background:${App.color(cc.color)}`, onclick: () => App.pop(sw, App.palette(cc.color, (col) => { cc.color = col; sw.style.background = App.color(col); App.save(); App.closePop(); })) });
        const nm = h('input', { class: 'input sm', value: cc.name, onchange: (e) => { cc.name = e.target.value.trim() || cc.name; App.save(); } });
        list.appendChild(h('div', { class: 'ne-row' }, h('span', { class: 'ne-drag', html: App.icon('drag', 'sm') }), sw, nm,
          h('button', { class: 'btn ghost xs', onclick: async () => {
            const n = D().items.filter(x => x.catId === cc.id).length;
            if (n && !(await App.confirm(`'${cc.name}' 분류의 명함 ${n}장은 '미분류'가 됩니다. 삭제할까요?`, { danger: true, ok: '삭제' }))) return;
            D().items.forEach(x => { if (x.catId === cc.id) x.catId = ''; });
            D().cats.splice(i, 1); App.save(); draw();
          } }, App.ic('trash', 'xs'))));
      });
      App.dragSort(list, '.ne-row', (f, t) => { const [x] = D().cats.splice(f, 1); D().cats.splice(t, 0, x); App.save(); draw(); });
    };
    draw();
    App.modal({ title: '분류 관리', width: 460,
      body: h('div', null, list, h('button', { class: 'btn sm', style: 'margin-top:10px', onclick: () => { D().cats.push({ id: U.uid(), name: '새 분류', color: App.COLORS[(D().cats.length * 3) % 10].id }); App.save(); draw(); } }, App.ic('plus', 'sm'), '분류 추가')),
      onClose: () => App.render() });
  };

  /* ───── 페이지 ───── */
  App.pages.cards = {
    render(root) {
      const v = D().view; v.sort = v.sort || null;
      root.appendChild(App.pageHead('명함집', '명함을 직접 입력해 보관하고, 이름·회사·전화·메모로 빠르게 찾을 수 있어요.', [
        h('button', { class: 'btn', onclick: editCats }, App.ic('edit', 'sm'), '분류 관리'),
        h('button', { class: 'btn primary', onclick: () => C.edit(null) }, App.ic('plus', 'sm'), '명함 추가')]));

      const items = D().items;
      root.appendChild(h('div', { class: 'stats', style: 'grid-template-columns:repeat(4,1fr);margin-bottom:18px' },
        stat('전체 명함', items.length, '장'),
        ...D().cats.slice(0, 3).map(cc => stat(cc.name, items.filter(x => x.catId === cc.id).length, '장', App.color(cc.color)))));

      // 상단바 : 탭(보기 모드) · 분류 필터 · 검색
      const q = h('input', { class: 'input sm cardsearch', placeholder: '이름·회사·부서·전화·메모 검색', value: v.q || '', style: 'width:230px',
        oninput: U.debounce((e) => { v.q = e.target.value; App.render(); setTimeout(() => { const i = document.querySelector('.cardsearch'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 250) });
      const modeBar = h('div', { class: 'tabs', style: 'margin:0' }, [['grid', '카드 보기', 'idcard'], ['list', '목록 보기', 'table']].map(([k, l, ic]) =>
        h('div', { class: 'tab' + (v.mode === k ? ' active' : ''), onclick: () => { v.mode = k; App.save(); App.render(); } }, App.ic(ic, 'sm'), l)));
      const sortSel = h('select', { class: 'select sm', style: 'width:130px', onchange: (e) => { v.sort = e.target.value || null; App.save(); App.render(); } },
        [['', '기본 순서'], ['name', '이름순'], ['org', '회사순'], ['recent', '최근 추가순']].map(([val, lab]) => h('option', { value: val, selected: (v.sort || '') === val }, lab)));
      root.appendChild(h('div', { class: 'pc-bar' }, modeBar, h('div', { class: 'grow' }),
        h('div', { class: 'row wrap', style: 'gap:6px' },
          h('button', { class: 'pc-cat' + (!v.cat ? ' on' : ''), onclick: () => { v.cat = ''; App.save(); App.render(); } }, '전체'),
          D().cats.map(cc => h('button', { class: 'pc-cat' + (v.cat === cc.id ? ' on' : ''), onclick: () => { v.cat = v.cat === cc.id ? '' : cc.id; App.save(); App.render(); } }, h('span', { class: 'dot', style: `background:${App.color(cc.color)}` }), cc.name))),
        sortSel, q));

      // 필터 · 정렬
      let list = items.slice();
      if (v.cat) list = list.filter(x => x.catId === v.cat);
      if (v.q) { const k = v.q.toLowerCase(); list = list.filter(x => [x.name, x.org, x.dept, x.title, x.mobile, x.phone, x.email, x.memo].filter(Boolean).join(' ').toLowerCase().includes(k)); }
      const byStar = (a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0);
      if (v.sort === 'name') list.sort((a, b) => byStar(a, b) || (a.name || '').localeCompare(b.name || ''));
      else if (v.sort === 'org') list.sort((a, b) => byStar(a, b) || (a.org || '').localeCompare(b.org || ''));
      else if (v.sort === 'recent') list.sort((a, b) => byStar(a, b) || (b.createdAt || 0) - (a.createdAt || 0));
      else list.sort(byStar);

      if (!list.length) {
        root.appendChild(h('div', { class: 'card', style: 'padding:60px 20px' }, h('div', { class: 'empty' }, App.ic('idcard'),
          h('div', { style: 'font-size:16px;font-weight:700;margin:8px 0 4px' }, items.length ? '검색 결과가 없습니다.' : '등록된 명함이 없습니다.'),
          items.length ? '다른 검색어나 분류를 선택해 보세요.' : '[명함 추가]로 첫 명함을 입력해 보세요.',
          !items.length ? h('div', null, h('button', { class: 'btn primary', style: 'margin-top:14px', onclick: () => C.edit(null) }, App.ic('plus', 'sm'), '명함 추가')) : null)));
        return;
      }

      if (v.mode === 'grid') root.appendChild(grid(list));
      else root.appendChild(listView(list));
    },
  };

  const stat = (label, val, sub, color) => h('div', { class: 'card stat' }, h('div', { class: 'stat-label' }, label), h('div', { class: 'stat-value', style: color ? `color:${color}` : '' }, String(val), h('small', null, sub || '')));

  const starBtn = (it) => h('button', { class: 'star-btn' + (it.star ? ' on' : ''), title: '중요 표시', html: App.icon('star', 'sm'), onclick: (e) => { e.stopPropagation(); it.star = !it.star; App.save(); App.render(); } });
  const line = (icon, text) => text ? h('div', { class: 'cc-line' }, App.ic(icon, 'xs'), h('span', null, text)) : null;

  // 카드(그리드) 보기
  const grid = (list) => h('div', { class: 'card-grid' }, list.map(it => {
    const cc = C.cat(it.catId);
    return h('div', { class: 'namecard' + (it.star ? ' star' : ''), onclick: () => C.edit(it.id) },
      h('div', { class: 'nc-top' }, chip(cc.name, cc.color), starBtn(it)),
      it.img ? h('img', { src: it.img, class: 'nc-thumb' }) : null,
      h('div', { class: 'nc-name' }, it.name || '이름 없음', it.title ? h('span', { class: 'nc-title' }, ' ' + it.title) : null),
      (it.org || it.dept) ? h('div', { class: 'nc-org' }, [it.org, it.dept].filter(Boolean).join(' · ')) : null,
      h('div', { class: 'nc-lines' },
        line('phone', it.mobile), it.mobile && it.phone ? null : line('phone', it.phone),
        line('mail', it.email)));
  }));

  // 목록 보기 — 열 너비 조절 · 열 순서 드래그 · 메모 열 지원
  const LCOLS = {
    star: { label: '', fixed: true, w: 36 },
    name: { label: '이름', cell: (it) => h('td', null, h('div', { style: 'font-weight:650' }, it.name || '이름 없음')) },
    title: { label: '직급', cell: (it) => h('td', { class: 'muted' }, it.title || '-') },
    org: { label: '회사 · 기관', cell: (it) => h('td', null, it.org || h('span', { class: 'muted' }, '-')) },
    dept: { label: '부서', cell: (it) => h('td', { class: 'muted' }, it.dept || '-') },
    mobile: { label: '휴대전화', cell: (it) => h('td', { style: 'white-space:nowrap' }, it.mobile || h('span', { class: 'muted' }, '-')) },
    phone: { label: '전화', cell: (it) => h('td', { style: 'white-space:nowrap' }, it.phone || h('span', { class: 'muted' }, '-')) },
    email: { label: '이메일', cell: (it) => h('td', { style: 'white-space:nowrap' }, it.email || h('span', { class: 'muted' }, '-')) },
    cat: { label: '분류', cell: (it) => { const cc = C.cat(it.catId); return h('td', null, chip(cc.name, cc.color)); } },
    memo: { label: '메모', cell: (it) => it.memo ? h('td', null, h('div', { class: 'muted small cell-memo', title: it.memo }, it.memo.split('\n')[0])) : h('td', null, h('span', { class: 'muted' }, '-')) },
    edit: { label: '', fixed: true, w: 40, cell: () => h('td', { style: 'width:40px' }, h('span', { class: 'muted', html: App.icon('edit', 'sm') })) },
  };
  const LMOVABLE = ['name', 'org', 'dept', 'title', 'mobile', 'phone', 'email', 'cat', 'memo'];
  const listView = (list) => {
    const v = D().view; v.cols = v.cols || {}; v.hidden = v.hidden || [];
    v.order = (v.order || []).filter(k => LMOVABLE.includes(k));
    LMOVABLE.forEach(k => { if (!v.order.includes(k)) v.order.push(k); });
    const keys = ['star', ...v.order, 'edit'].filter(k => !v.hidden.includes(k));

    const th = (k) => {
      const col = LCOLS[k];
      if (col.fixed) return h('th', { class: 'nogrip', style: `width:${col.w}px` });
      const t = h('th', { 'data-k': k, draggable: 'true', style: v.cols[k] ? `width:${v.cols[k]}px` : '' }, h('div', { class: 'th', title: '끌기: 순서 변경 · 우클릭: 열 숨기기' }, col.label));
      t.addEventListener('dragstart', (e) => { C._dragCol = k; t.classList.add('col-dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'col'); });
      t.addEventListener('dragend', () => { t.classList.remove('col-dragging'); document.querySelectorAll('.drop-l,.drop-r').forEach(x => x.classList.remove('drop-l', 'drop-r')); C._dragCol = null; });
      t.addEventListener('dragover', (e) => { if (!C._dragCol || C._dragCol === k) return; e.preventDefault(); const r = t.getBoundingClientRect(); const right = e.clientX > r.left + r.width / 2; t.classList.toggle('drop-r', right); t.classList.toggle('drop-l', !right); });
      t.addEventListener('dragleave', () => t.classList.remove('drop-l', 'drop-r'));
      t.addEventListener('drop', (e) => { e.preventDefault(); const from = C._dragCol; if (!from || from === k) return; const r = t.getBoundingClientRect(); const right = e.clientX > r.left + r.width / 2; const ord = v.order.filter(x => x !== from); ord.splice(ord.indexOf(k) + (right ? 1 : 0), 0, from); v.order = ord; C._dragCol = null; App.save(); App.render(); });
      t.oncontextmenu = (e) => { e.preventDefault(); App.menu(t, [{ text: '이 열 숨기기', icon: 'eyeOff', onClick: () => { v.hidden.push(k); App.save(); App.render(); } }]); };
      return t;
    };
    const tbl = h('table', { class: 'tbl cards-tbl' },
      h('thead', null, h('tr', null, keys.map(th))),
      h('tbody', null, list.map(it => h('tr', { onclick: () => C.edit(it.id) }, keys.map(k => k === 'star' ? h('td', { style: 'width:36px' }, starBtn(it)) : LCOLS[k].cell(it))))));
    const restore = v.hidden.length ? h('div', { class: 'row', style: 'padding:8px 12px' }, h('button', { class: 'btn ghost sm', onclick: () => { v.hidden = []; App.save(); App.render(); } }, App.ic('eye', 'sm'), `숨긴 열 ${v.hidden.length} 다시 보기`)) : null;
    const card = h('div', { class: 'card', style: 'padding:0;overflow:auto' }, tbl, restore);
    App.gridResize(tbl, { onCol: (idx, w) => { const k = keys[idx]; if (k && !LCOLS[k].fixed) { v.cols[k] = Math.max(60, w); App.save(); } } });
    return card;
  };
})();
