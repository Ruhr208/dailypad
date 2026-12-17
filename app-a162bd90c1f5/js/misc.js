/* 업무이력(보류) · 업무 관련 법령 · 공문 작성 도우미 · 계산기 · 바로가기  (업무 매뉴얼은 manual.js) */
'use strict';
(() => {
  const { h, U } = App;

  const holdPage = (title, icon, msg) => ({
    render(root) {
      root.appendChild(App.pageHead(title));
      root.appendChild(h('div', { class: 'card', style: 'padding:60px 20px' }, h('div', { class: 'empty' }, App.ic(icon), h('div', { style: 'font-size:16px;font-weight:700;color:var(--text-2);margin-bottom:6px' }, '준비 중인 메뉴입니다'), msg)));
    },
  });
  App.pages.history = holdPage('업무이력', 'history', '기획 확정 후 추가될 예정입니다. 완료된 업무는 [업무관리 › 업무완료] 탭에서 확인할 수 있어요.');

  /* ───────── 숫자 입력 (콤마 자동) ───────── */
  App.moneyInput = (value, onInput, attrs = {}) => {
    const inp = h('input', { class: 'input', inputmode: 'numeric', value: value ? U.won(value) : '', ...attrs, style: 'text-align:right;font-variant-numeric:tabular-nums;' + (attrs.style || '') });
    inp.addEventListener('input', () => {
      const pos = inp.value.length - inp.selectionStart;
      const raw = inp.value.replace(/[^\d.-]/g, '');
      const n = raw === '' || raw === '-' ? '' : Number(raw);
      inp.value = n === '' ? raw : (raw.includes('.') ? raw : U.won(n));
      inp.setSelectionRange(Math.max(0, inp.value.length - pos), Math.max(0, inp.value.length - pos));
      onInput(n === '' ? 0 : n);
    });
    return inp;
  };

  /* 금액 한글 표기 */
  App.korMoney = (n) => {
    n = Math.floor(Math.abs(Number(n) || 0)); if (!n) return '영';
    const d = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'], u = ['', '십', '백', '천'], big = ['', '만', '억', '조', '경'];
    let out = '', g = 0;
    while (n > 0) {
      const part = n % 10000; n = Math.floor(n / 10000);
      if (part) { let s = ''; const ds = String(part).padStart(4, '0'); for (let i = 0; i < 4; i++) { const v = +ds[i]; if (v) s += d[v] + u[3 - i]; } out = s + big[g] + out; }
      g++;
    }
    return out;
  };

  /* ───────── 업무 관련 법령 ───────── */
  let lawQ = '', lawCat = '';
  const lawUrl = (l) => l.url || `https://www.law.go.kr/법령/${encodeURIComponent(l.name.replace(/\s/g, ''))}`;
  const editLaw = (law) => {
    const d = law ? U.clone(law) : { name: '', category: '', url: '', memo: '' };
    const name = h('input', { class: 'input', value: d.name, placeholder: '예) 건축법, 소방시설 설치 및 관리에 관한 법률' });
    const cat = h('input', { class: 'input', value: d.category, placeholder: '예) 시설, 안전, 회계', list: 'law-cats' });
    const dl = h('datalist', { id: 'law-cats' }, [...new Set(App.db.laws.map(l => l.category).filter(Boolean))].map(c => h('option', { value: c })));
    const url = h('input', { class: 'input', value: d.url, placeholder: '비워두면 국가법령정보센터 주소가 자동으로 연결됩니다' });
    const memo = h('textarea', { class: 'textarea', rows: 3, placeholder: '주요 조항, 메모 (예: 제22조 사용승인)' }, d.memo || '');
    const save = () => {
      if (!name.value.trim()) { name.focus(); return; }
      let u = url.value.trim(); if (u && !/^https?:\/\//.test(u)) u = 'https://' + u;
      const o = { name: name.value.trim(), category: cat.value.trim(), url: u, memo: memo.value };
      if (law) Object.assign(law, o); else App.db.laws.push({ id: U.uid(), ...o, createdAt: Date.now() });
      App.save(); m.close(); App.render(); App.toast('저장이 완료되었습니다.');
    };
    const m = App.modal({ title: law ? '법령 수정' : '법령 등록', width: 520, body: h('div', null, dl,
      h('div', { class: 'field' }, h('label', null, '법령명'), name), h('div', { class: 'field' }, h('label', null, '분류'), cat),
      h('div', { class: 'field' }, h('label', null, '링크 (공식 홈페이지)'), url), h('div', { class: 'field' }, h('label', null, '메모'), memo)),
    foot: [law ? h('button', { class: 'btn danger left', onclick: async () => { if (await App.confirm('삭제할까요?', { danger: true, ok: '삭제' })) { App.db.laws = App.db.laws.filter(x => x.id !== law.id); App.save(); m.close(); App.render(); } } }, '삭제') : null,
      h('button', { class: 'btn', onclick: () => m.close() }, '취소'), h('button', { class: 'btn primary', onclick: save }, '저장')] });
  };
  App.pages.laws = {
    render(root) {
      root.appendChild(App.pageHead('업무 관련 법령', '자주 보는 법령을 등록해 두고 공식 홈페이지로 바로 이동하세요.', [
        h('button', { class: 'btn', onclick: () => window.api.openExternal('https://www.law.go.kr') }, App.ic('globe', 'sm'), '국가법령정보센터'),
        h('button', { class: 'btn primary', onclick: () => editLaw(null) }, App.ic('plus', 'sm'), '법령 등록')]));
      const cats = [...new Set(App.db.laws.map(l => l.category).filter(Boolean))];
      const search = h('input', { class: 'input', style: 'max-width:320px', placeholder: '법령명·메모 검색', value: lawQ });
      search.addEventListener('input', U.debounce(() => { lawQ = search.value; App.render(); setTimeout(() => { const s = document.getElementById('law-q'); s && (s.focus(), s.setSelectionRange(99, 99)); }, 0); }, 250));
      search.id = 'law-q';
      root.appendChild(h('div', { class: 'row wrap', style: 'margin-bottom:14px' }, search,
        h('div', { class: 'seg' }, h('button', { class: lawCat === '' ? 'on' : '', onclick: () => { lawCat = ''; App.render(); } }, '전체'), cats.map(c => h('button', { class: lawCat === c ? 'on' : '', onclick: () => { lawCat = c; App.render(); } }, c)))));
      const list = App.db.laws.filter(l => (!lawCat || l.category === lawCat) && (!lawQ || (l.name + ' ' + (l.memo || '')).toLowerCase().includes(lawQ.toLowerCase())));
      if (!App.db.laws.length) {
        root.appendChild(h('div', { class: 'card' }, h('div', { class: 'empty' }, App.ic('law'), '등록된 법령이 없습니다. [법령 등록]을 눌러 추가해 보세요.', h('br'), h('span', { class: 'small' }, '법령명만 입력해도 국가법령정보센터의 해당 법령 페이지로 연결됩니다.'))));
        return;
      }
      root.appendChild(h('div', { class: 'tiles', style: 'grid-template-columns:repeat(auto-fill,minmax(320px,1fr))' }, list.map(l => h('div', { class: 'tile', style: 'align-items:flex-start', onclick: () => window.api.openExternal(lawUrl(l)) },
        h('div', { class: 'tile-ic', style: 'background:var(--accent)', html: App.icon('law') }),
        h('div', { style: 'min-width:0;flex:1' }, h('div', { class: 'nm' }, l.name), h('div', { class: 'row', style: 'margin:4px 0' }, l.category ? h('span', { class: 'tag', style: App.chipStyle('blue') }, l.category) : null),
          l.memo ? h('div', { class: 'small', style: 'color:var(--text-2);white-space:pre-line;line-height:1.5' }, l.memo) : null, h('div', { class: 'url', style: 'margin-top:4px' }, (() => { try { return decodeURI(lawUrl(l)); } catch (e) { return lawUrl(l); } })().replace(/^https?:\/\//, ''))),
        h('button', { class: 'btn ghost sm icon menu-btn', html: App.icon('edit', 'sm'), title: '수정', onclick: (e) => { e.stopPropagation(); editLaw(l); } })))));
    },
  };

  /* ───────── 공문 작성 도우미 ───────── */
  const BUILTIN_DOCS = [
    { cat: '기본', title: '항목 구분 순서', content: '첫째 항목  1., 2., 3., …\n둘째 항목  가., 나., 다., …\n셋째 항목  1), 2), 3), …\n넷째 항목  가), 나), 다), …\n다섯째 항목  (1), (2), (3), …\n여섯째 항목  (가), (나), (다), …\n일곱째 항목  ①, ②, ③, …\n여덟째 항목  ㉮, ㉯, ㉰, …\n\n※ 하위 항목은 상위 항목 위치에서 오른쪽으로 2타씩 옮겨 시작\n※ 항목 기호와 내용 사이는 1타 띄움' },
    { cat: '기본', title: '날짜 · 시간 표기', content: '날짜: 숫자로 쓰되 연·월·일 글자를 생략하고 그 자리에 온점(.)\n  예) 2026. 12. 5.   요일 표기 시 2026. 12. 5.(토)\n\n시간: 24시각제, 시·분 글자를 생략하고 쌍점(:)\n  예) 09:00, 14:30\n\n기간: 2026. 12. 1.(화) ~ 12. 31.(목)' },
    { cat: '기본', title: '금액 표기', content: '아라비아 숫자로 쓰되, 숫자 다음에 괄호를 하고 한글로 기재\n  예) 금113,560원(금일십일만삼천오백육십원)\n\n※ 아래 [금액 한글 변환] 도구를 이용하면 자동으로 만들 수 있어요.' },
    { cat: '기본', title: '"끝" 표시와 붙임', content: '본문이 끝나면 1자(2타) 띄우고 "끝." 표시\n  예) …을 보고합니다.  끝.\n\n붙임이 있으면 붙임 표시문 다음에 1자(2타) 띄우고 "끝." 표시\n  붙임  1. 사업계획서 1부.\n        2. 예산집행현황 1부.  끝.\n\n본문이 표로 끝나면 표 아래 왼쪽 기본선에서 1자 띄우고 "끝."' },
    { cat: '구성', title: '공문서 구성', content: '두문: 행정기관명, 수신(경유)\n본문: 제목, 내용, 붙임\n결문: 발신명의, 기안자·검토자·협조자·결재권자의 직위(직급)와 서명, 시행 처리과명-일련번호(시행일), 접수, 우편번호·주소, 홈페이지, 전화·팩스, 전자우편, 공개구분' },
    { cat: '문구', title: '자주 쓰는 본문 시작', content: '1. 관련: ○○팀-1234(2026. 12. 1.)\n2. 위 호와 관련하여 ○○○을 다음과 같이 보고합니다.\n\n  가. 기간: 2026. 12. 1.(화) ~ 12. 31.(목)\n  나. 장소: ○○관 ○○호\n  다. 내용: \n\n붙임  ○○○ 계획서 1부.  끝.' },
    { cat: '문구', title: '협조 요청 문구', content: '1. 귀 부서의 무궁한 발전을 기원합니다.\n2. ○○○ 추진과 관련하여 아래와 같이 협조를 요청하오니 ○○○까지 회신하여 주시기 바랍니다.\n\n  가. 협조 내용: \n  나. 회신 기한: 2026. 12. 10.(목)까지\n  다. 담당자: ○○팀 ○○○(☎ 0000)' },
  ];
  App.pages.docs = {
    render(root) {
      const mine = App.db.docRefs || (App.db.docRefs = []);
      const editDoc = (d) => {
        const title = h('input', { class: 'input', value: d ? d.title : '', placeholder: '제목' });
        const cat = h('input', { class: 'input', value: d ? d.cat : '내 참고', placeholder: '분류' });
        const content = h('textarea', { class: 'textarea', rows: 10, placeholder: '자주 쓰는 문구, 양식 등' }, d ? d.content : '');
        const m = App.modal({ title: d ? '참고자료 수정' : '참고자료 추가', width: 600, body: h('div', null, h('div', { class: 'row' }, h('div', { class: 'field grow' }, h('label', null, '제목'), title), h('div', { class: 'field', style: 'width:150px' }, h('label', null, '분류'), cat)), h('div', { class: 'field' }, h('label', null, '내용'), content)),
          foot: [d ? h('button', { class: 'btn danger left', onclick: async () => { if (await App.confirm('삭제할까요?', { danger: true, ok: '삭제' })) { App.db.docRefs = mine.filter(x => x.id !== d.id); App.save(); m.close(); App.render(); } } }, '삭제') : null,
            h('button', { class: 'btn', onclick: () => m.close() }, '취소'), h('button', { class: 'btn primary', onclick: () => { if (!title.value.trim()) return; const o = { title: title.value.trim(), cat: cat.value.trim() || '내 참고', content: content.value }; if (d) Object.assign(d, o); else mine.push({ id: U.uid(), ...o }); App.save(); m.close(); App.render(); App.toast('저장이 완료되었습니다.'); } }, '저장')] });
      };
      root.appendChild(App.pageHead('공문 작성 도우미', '공문서 작성 기준과 자주 쓰는 문구를 모아 두었습니다. [복사]를 눌러 바로 붙여넣으세요.', [h('button', { class: 'btn primary', onclick: () => editDoc(null) }, App.ic('plus', 'sm'), '내 참고자료 추가')]));
      // 도구
      let amt = 0;
      const out = h('div', { class: 'calc-result' }, h('div', { class: 'r' }, h('span', { class: 'muted' }, '공문 표기'), h('b', { id: 'kor-out' }, '-')));
      const copyBtn = h('button', { class: 'btn sm', onclick: () => { const t = document.getElementById('kor-out').textContent; if (t !== '-') { navigator.clipboard.writeText(t); App.toast('복사되었습니다.'); } } }, App.ic('copy', 'sm'), '복사');
      const dIn = h('input', { class: 'input', type: 'date', value: U.today() });
      const dOut = h('b', null, '');
      const updD = () => { if (!dIn.value) return; const d = U.parse(dIn.value); dOut.textContent = `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.(${U.dow[d.getDay()]})`; };
      dIn.oninput = updD; updD();
      root.appendChild(h('div', { class: 'grid', style: 'grid-template-columns:1fr 1fr;margin-bottom:18px' },
        h('div', { class: 'card' }, h('div', { class: 'card-title', style: 'margin-bottom:12px' }, '금액 한글 변환'),
          h('div', { class: 'row' }, App.moneyInput(0, (n) => { amt = n; document.getElementById('kor-out').textContent = n ? `금${U.won(n)}원(금${App.korMoney(n)}원)` : '-'; }, { placeholder: '금액 입력' }), copyBtn), out),
        h('div', { class: 'card' }, h('div', { class: 'card-title', style: 'margin-bottom:12px' }, '날짜 표기 변환'),
          h('div', { class: 'row' }, dIn, h('button', { class: 'btn sm', onclick: () => { navigator.clipboard.writeText(dOut.textContent); App.toast('복사되었습니다.'); } }, App.ic('copy', 'sm'), '복사')),
          h('div', { class: 'calc-result' }, h('div', { class: 'r' }, h('span', { class: 'muted' }, '공문 표기'), dOut)))));
      const all = [...BUILTIN_DOCS.map(d => ({ ...d, builtin: true })), ...mine];
      root.appendChild(h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fill,minmax(380px,1fr))' }, all.map(d => h('div', { class: 'doc-card' },
        h('div', { class: 'row' }, h('span', { class: 'tag', style: App.chipStyle(d.builtin ? 'blue' : 'green') }, d.cat), h('b', { class: 'grow' }, d.title),
          d.builtin ? null : h('button', { class: 'btn ghost xs', onclick: () => editDoc(d) }, '수정'),
          h('button', { class: 'btn ghost xs', onclick: () => { navigator.clipboard.writeText(d.content); App.toast('복사되었습니다.'); } }, App.ic('copy', 'xs'), '복사')),
        h('pre', null, d.content)))));
      root.appendChild(h('div', { class: 'muted small', style: 'margin-top:14px' }, '※ 기본 참고자료는 「행정업무의 운영 및 혁신에 관한 규정」 및 시행규칙의 일반 기준을 요약한 것입니다. 기관별 기준이 다를 수 있습니다.'));
    },
  };

  /* ───────── 업무용 계산기 ───────── */
  const cs = { vatMode: 'total', vatAmt: 0, vatRate: 10, rows: [{ name: '', price: 0, qty: 1 }], gBase: 0, gRate: 10 };
  App.pages.calc = {
    render(root) {
      root.appendChild(App.pageHead('업무용 계산기', '자주 쓰는 계산을 빠르게. 결과 옆 [복사]로 바로 붙여넣을 수 있어요.', [App.Layout.button('calc')]));
      const CW = {}; const grid = { appendChild: (() => { const ids = ['vat', 'qty', 'guar']; let i = 0; return (el) => { CW[ids[i++]] = el; }; })() };
      const copyable = (label, val, cls = '') => h('div', { class: 'r ' + cls }, h('span', { class: 'muted' }, label), h('span', { class: 'row' }, h('b', null, U.won(val) + '원'), h('button', { class: 'btn ghost xs icon', title: '복사', html: App.icon('copy', 'xs'), onclick: () => { navigator.clipboard.writeText(U.won(val)); App.toast('복사되었습니다.'); } })));

      // 부가세
      const vatRes = h('div', { class: 'calc-result' });
      const calcVat = () => {
        const r = (Number(cs.vatRate) || 0) / 100; const a = cs.vatAmt;
        let supply, vat, total;
        if (cs.vatMode === 'total') { total = a; supply = Math.round(a / (1 + r)); vat = total - supply; }
        else { supply = a; vat = Math.floor(a * r); total = supply + vat; }
        vatRes.innerHTML = ''; vatRes.append(copyable('공급가액', supply), copyable('부가세', vat), copyable('합계', total, 'total'));
      };
      const rateIn = h('input', { class: 'input', type: 'number', value: cs.vatRate, min: 0, step: 0.1, style: 'width:90px;text-align:right', oninput: (e) => { cs.vatRate = e.target.value; calcVat(); } });
      const seg = h('div', { class: 'seg' },
        h('button', { class: cs.vatMode === 'total' ? 'on' : '', onclick: () => { cs.vatMode = 'total'; App.render(); } }, '합계(부가세 포함) 입력'),
        h('button', { class: cs.vatMode === 'supply' ? 'on' : '', onclick: () => { cs.vatMode = 'supply'; App.render(); } }, '공급가액 입력'));
      grid.appendChild(h('div', { class: 'card' }, h('div', { class: 'card-title', style: 'margin-bottom:12px' }, '부가세 계산기'), seg,
        h('div', { class: 'row', style: 'margin:12px 0 4px' }, App.moneyInput(cs.vatAmt, (n) => { cs.vatAmt = n; calcVat(); }, { placeholder: cs.vatMode === 'total' ? '부가세 포함 금액' : '공급가액' }), h('span', { class: 'muted small', style: 'white-space:nowrap' }, '세율'), rateIn, h('span', null, '%')),
        vatRes, h('div', { class: 'muted small', style: 'margin-top:8px' }, cs.vatMode === 'total' ? '합계 ÷ (1+세율) = 공급가액 (원 단위 반올림)' : '공급가액 × 세율 = 부가세 (원 미만 절사)')));
      calcVat();

      // 단가 x 수량
      const qtyRes = h('div', { class: 'calc-result' });
      const qtyBox = h('div');
      const calcQty = () => { const sum = cs.rows.reduce((s, r) => s + (r.price || 0) * (Number(r.qty) || 0), 0); qtyRes.innerHTML = ''; qtyRes.append(copyable('합계', sum, 'total')); };
      const drawQty = () => {
        qtyBox.innerHTML = '';
        cs.rows.forEach((r, i) => {
          const line = h('span', { class: 'muted small', style: 'width:110px;text-align:right' }, U.won(r.price * r.qty) + '원');
          qtyBox.appendChild(h('div', { class: 'row', style: 'margin-bottom:6px' },
            h('input', { class: 'input', style: 'width:110px', placeholder: '품명', value: r.name, oninput: (e) => { r.name = e.target.value; } }),
            App.moneyInput(r.price, (n) => { r.price = n; line.textContent = U.won(r.price * r.qty) + '원'; calcQty(); }, { placeholder: '단가(원)' }),
            h('span', null, '×'),
            h('input', { class: 'input', type: 'number', min: 0, value: r.qty, style: 'width:76px;text-align:right', oninput: (e) => { r.qty = Number(e.target.value) || 0; line.textContent = U.won(r.price * r.qty) + '원'; calcQty(); } }),
            line, cs.rows.length > 1 ? h('button', { class: 'btn ghost xs icon', html: App.icon('x', 'xs'), onclick: () => { cs.rows.splice(i, 1); drawQty(); calcQty(); } }) : null));
        });
      };
      drawQty(); calcQty();
      grid.appendChild(h('div', { class: 'card' }, h('div', { class: 'card-title', style: 'margin-bottom:12px' }, '단가 × 수량'),
        h('div', { class: 'muted small', style: 'margin-bottom:8px' }, '단가(원) × 수량(개)'), qtyBox,
        h('button', { class: 'btn sm', onclick: () => { cs.rows.push({ name: '', price: 0, qty: 1 }); drawQty(); } }, App.ic('plus', 'sm'), '품목 추가'), qtyRes));

      // 보증금
      const gRes = h('div', { class: 'calc-result' });
      const calcG = () => { gRes.innerHTML = ''; gRes.append(copyable('보증금', Math.floor(cs.gBase * (Number(cs.gRate) || 0) / 100), 'total')); };
      const gRate = h('input', { class: 'input', type: 'number', min: 0, step: 0.1, value: cs.gRate, style: 'width:90px;text-align:right', oninput: (e) => { cs.gRate = e.target.value; calcG(); } });
      const preset = (label, v) => h('button', { class: 'btn xs', onclick: () => { cs.gRate = v; gRate.value = v; calcG(); } }, label);
      grid.appendChild(h('div', { class: 'card' }, h('div', { class: 'card-title', style: 'margin-bottom:12px' }, '계약보증금 / 하자보증금'),
        h('div', { class: 'field' }, h('label', null, '기준금액 (계약금액)'), App.moneyInput(cs.gBase, (n) => { cs.gBase = n; calcG(); }, { placeholder: '기준금액' })),
        h('div', { class: 'field' }, h('label', null, '적용요율'), h('div', { class: 'row wrap' }, gRate, h('span', null, '%'), preset('계약 10%', 10), preset('계약 15%', 15), preset('하자 2%', 2), preset('하자 3%', 3), preset('하자 5%', 5))),
        gRes, h('div', { class: 'muted small', style: 'margin-top:8px' }, '기준금액 × 적용요율 (원 미만 절사) · 요율은 계약 조건에 따라 확인하세요.')));
      calcG();
      root.appendChild(App.Layout.grid('calc', [
        { id: 'vat', title: '부가세 계산기', icon: 'calc', w: 4, render: () => CW.vat },
        { id: 'qty', title: '단가 × 수량', icon: 'calc', w: 4, render: () => CW.qty },
        { id: 'guar', title: '계약보증금 / 하자보증금', icon: 'calc', w: 4, render: () => CW.guar },
      ]));
    },
  };

  /* ───────── 업무 바로가기 ───────── */
  const editLink = (l) => {
    const name = h('input', { class: 'input', value: l ? l.name : '', placeholder: '예) 학교 그룹웨어' });
    const url = h('input', { class: 'input', value: l ? l.url : '', placeholder: 'https://… 또는 폴더 경로 (예: D:\\업무자료)' });
    let color = l ? l.color : App.COLORS[(App.db.links.length + 7) % 10].id;
    const pal = h('div');
    const drawPal = () => { pal.innerHTML = ''; pal.appendChild(App.palette(color, (c) => { color = c; drawPal(); })); };
    drawPal();
    const save = () => {
      if (!name.value.trim() || !url.value.trim()) { App.toast('이름과 주소를 입력해 주세요.', 'info'); return; }
      let u = url.value.trim(); if (!/^(https?:|mailto:|[a-zA-Z]:\\|\\\\|\/)/.test(u)) u = 'https://' + u;
      const o = { name: name.value.trim(), url: u, color };
      if (l) Object.assign(l, o); else App.db.links.push({ id: U.uid(), ...o });
      App.save(); m.close(); App.render(); App.toast('저장이 완료되었습니다.');
    };
    const m = App.modal({ title: l ? '바로가기 수정' : '바로가기 추가', width: 460, body: h('div', null, h('div', { class: 'field' }, h('label', null, '이름'), name), h('div', { class: 'field' }, h('label', null, '주소'), url), h('div', { class: 'field' }, h('label', null, '색상'), pal)),
      foot: [l ? h('button', { class: 'btn danger left', onclick: async () => { if (await App.confirm('삭제할까요?', { danger: true, ok: '삭제' })) { App.db.links = App.db.links.filter(x => x.id !== l.id); App.save(); m.close(); App.render(); } } }, '삭제') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, '취소'), h('button', { class: 'btn primary', onclick: save }, '저장')] });
  };
  App.pages.links = {
    render(root) {
      root.appendChild(App.pageHead('업무 바로가기', '자주 가는 사이트나 폴더를 등록하세요. 누르면 바로 열립니다.', [h('button', { class: 'btn primary', onclick: () => editLink(null) }, App.ic('plus', 'sm'), '바로가기 추가')]));
      const links = App.db.links;
      if (!links.length) { root.appendChild(h('div', { class: 'card' }, h('div', { class: 'empty' }, App.ic('link'), '등록된 바로가기가 없습니다.'))); return; }
      let dragI = null;
      root.appendChild(h('div', { class: 'tiles' }, links.map((l, i) => h('div', { class: 'tile', draggable: 'true', title: l.url, onclick: () => window.api.openExternal(l.url),
        ondragstart: () => { dragI = i; }, ondragover: (e) => e.preventDefault(), ondrop: () => { if (dragI != null && dragI !== i) { const [x] = links.splice(dragI, 1); links.splice(i, 0, x); App.save(); App.render(); } } },
        h('div', { class: 'tile-ic', style: `background:${App.color(l.color)}` }, (l.name || '?').trim().charAt(0)),
        h('div', { style: 'min-width:0' }, h('div', { class: 'nm' }, l.name), h('div', { class: 'url' }, l.url.replace(/^https?:\/\//, ''))),
        h('button', { class: 'btn ghost sm icon menu-btn', html: App.icon('edit', 'sm'), title: '수정', onclick: (e) => { e.stopPropagation(); editLink(l); } })))));
      root.appendChild(h('div', { class: 'muted small', style: 'margin-top:12px' }, '타일을 끌어서 순서를 바꿀 수 있어요.'));
    },
  };
})();
