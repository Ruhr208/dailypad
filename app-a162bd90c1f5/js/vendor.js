/* 업무 관련 업체 정보 (v2.1.4) : 사업자등록증(OCR 자동입력)·담당자(명함 연동)·업무내용(다건) */
'use strict';
(() => {
  const { h, U } = App;
  const V = App.Vendor = {};
  const D = () => App.db.vendors;

  V.cat = (id) => D().cats.find(c => c.id === id) || { id: '', name: '미분류', color: 'gray' };
  const chip = (name, color) => h('span', { class: 'chip', style: App.chipStyle(color) }, name);
  const fmtBizNo = (s) => { const d = String(s || '').replace(/\D/g, '').slice(0, 10); if (d.length <= 3) return d; if (d.length <= 5) return d.slice(0, 3) + '-' + d.slice(3); return d.slice(0, 3) + '-' + d.slice(3, 5) + '-' + d.slice(5); };

  const blank = () => ({ id: U.uid(), name: '', bizNo: '', ceo: '', bizType: '', bizItem: '', addr: '', openDate: '', tel: '', fax: '', email: '', bizImg: '', contacts: [], works: [], catId: D().cats[0] ? D().cats[0].id : '', star: false, memo: '', createdAt: Date.now() });

  // 구버전 단일 work 문자열 → works 배열
  V.normWorks = (v) => { if (!Array.isArray(v.works)) v.works = []; if (v.work && typeof v.work === 'string' && v.work.trim()) { v.works.unshift({ id: U.uid(), text: v.work, date: '' }); delete v.work; } return v; };

  /* ───── 사업자등록증 OCR 파서 (오프라인, 휴리스틱) ───── */
  // OCR이 한 글자씩 띄워 인식하는 경우가 많아, 1글자 토큰들을 다시 붙여줌
  const smartJoin = (s) => {
    const toks = String(s || '').trim().split(/\s+/).filter(Boolean);
    const out = []; let buf = '';
    for (const t of toks) { if (t.length === 1 && /[가-힣A-Za-z0-9]/.test(t)) buf += t; else { if (buf) { out.push(buf); buf = ''; } out.push(t); } }
    if (buf) out.push(buf);
    return out.join(' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').trim();
  };
  // 값 앞쪽의 라벨 괄호((단체명) 등)와 구두점만 제거 — 뒤쪽 괄호((가양동) 등)는 보존
  const stripLabelVal = (v) => String(v || '').replace(/^(\s*\([^)]*\))+/, '').replace(/^[\s:：)\].,·ㆍ]+/, '').trim();

  V.parseBizCert = (text) => {
    const raw = String(text || '').replace(/[|·•∙ㅣ]/g, ' ');
    const lines = raw.split('\n').map(s => s.trim()).filter(Boolean);
    const all = lines.join(' ');
    const allNS = all.replace(/\s+/g, '');
    const out = { name: '', bizNo: '', ceo: '', bizType: '', bizItem: '', addr: '', openDate: '' };
    // 사업자등록번호 (3-2-5). 법인등록번호(6-7)는 제외
    const bn = all.match(/(\d{3})\s*[-–]\s*(\d{2})\s*[-–]\s*(\d{5})/); if (bn) out.bizNo = bn[1] + '-' + bn[2] + '-' + bn[3];
    // 라벨 뒤 값 (같은 줄에 없으면 다음 줄)
    const afterLabel = (re) => {
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(re); if (!m) continue;
        const rest = lines[i].slice(m.index + m[0].length).trim();
        if (stripLabelVal(rest)) return rest;
        for (let j = i + 1; j < lines.length; j++) if (lines[j]) return lines[j];
        return '';
      }
      return '';
    };
    // 상호(법인명/단체명)
    const nm = smartJoin(stripLabelVal(afterLabel(/법\s*인\s*명|상\s*호|단\s*체\s*명/)));
    if (nm) out.name = nm;
    // 대표자(성명)
    const ce = smartJoin(stripLabelVal(afterLabel(/대\s*표\s*자|성\s*명/)));
    const cem = ce.match(/[가-힣]{2,10}/); out.ceo = cem ? cem[0] : ce;
    // 개업연월일 (년/연 모두, 공백 제거본에서 추출)
    const dm = allNS.match(/개업(?:연월일|년월일)?[:：]?(\d{4})[년.\-]?\s*(\d{1,2})[월.\-]?\s*(\d{1,2})/);
    if (dm) out.openDate = dm[1] + '-' + String(dm[2]).padStart(2, '0') + '-' + String(dm[3]).padStart(2, '0');
    // 사업장/본점 소재지
    let ad = smartJoin(stripLabelVal(afterLabel(/사\s*업\s*장\s*(?:소\s*재\s*지|주\s*소)|본\s*점\s*소\s*재\s*지|소\s*재\s*지/)));
    ad = ad.replace(/(특별자치도|특별자치시|특별시|광역시)(?=[가-힣])/g, '$1 ').replace(/([가-힣]{2}(?:시|군|구))(?=[가-힣]{2})/g, '$1 ');
    if (ad && ad.length > 4) out.addr = ad;
    // 업태 / 종목 — 같은 줄에 붙어 나오는 경우가 많고 OCR이 '종목'을 '총목' 등으로 읽기도 함
    const btLine = lines.find(l => /업\s*태/.test(l)) || '';
    const dl = btLine.replace(/\s+/g, '').replace(/[\[\]()]/g, '');
    const mm = dl.match(/업태(.*?)(?:종목|총목|증목|종묵|종옥)(.*)/);
    if (mm) { out.bizType = mm[1]; out.bizItem = mm[2]; }
    else {
      out.bizType = smartJoin(stripLabelVal(afterLabel(/업\s*태/)));
      out.bizItem = smartJoin(stripLabelVal(afterLabel(/종\s*목|총\s*목/)));
    }
    // 여러 행(업태/종목 반복)이 이어 붙은 경우 첫 항목만 — 종목 뒤에 업태값이 다시 나오면 그 앞까지
    if (out.bizType && out.bizItem.indexOf(out.bizType) > 0) out.bizItem = out.bizItem.slice(0, out.bizItem.indexOf(out.bizType));
    out.bizType = (out.bizType || '').trim(); out.bizItem = (out.bizItem || '').trim();
    return out;
  };

  const cardOf = (cid) => App.db.cards.items.find(x => x.id === cid);
  const cardLabel = (cid) => { const c = cardOf(cid); return c ? (c.name || '이름없음') + (c.org ? ' · ' + c.org : '') : null; };
  const fillFromCard = (ct, card) => { if (!card) return; if (card.name) ct.name = card.name; if (card.title) ct.title = card.title; if (card.mobile) ct.mobile = card.mobile; else if (card.phone) ct.mobile = card.phone; if (card.email) ct.email = card.email; };

  /* 명함 검색·선택 (사람이 많을 때) */
  const pickCard = (onPick) => {
    const listWrap = h('div', { class: 'pickcard-list' });
    const draw = (q) => {
      q = (q || '').trim().toLowerCase();
      let cards = App.db.cards.items;
      if (q) cards = cards.filter(c => ((c.name || '') + ' ' + (c.org || '') + ' ' + (c.dept || '') + ' ' + (c.title || '') + ' ' + (c.mobile || '')).toLowerCase().includes(q));
      listWrap.innerHTML = '';
      if (!cards.length) { listWrap.appendChild(h('div', { class: 'muted small', style: 'padding:14px;text-align:center' }, '일치하는 명함이 없습니다.')); return; }
      cards.slice(0, 60).forEach(c => listWrap.appendChild(h('div', { class: 'pickcard-row', onclick: () => { onPick(c); mm.close(); } },
        h('div', { class: 'pickcard-name' }, c.name || '이름없음', c.title ? h('span', { class: 'muted small' }, ' ' + c.title) : null),
        h('div', { class: 'muted small' }, [c.org, c.mobile || c.phone].filter(Boolean).join(' · ')))));
      if (cards.length > 60) listWrap.appendChild(h('div', { class: 'muted small', style: 'padding:8px;text-align:center' }, `+${cards.length - 60}건 — 검색으로 좁혀 주세요`));
    };
    const search = h('input', { class: 'input', placeholder: '이름·회사·연락처 검색', oninput: (e) => draw(e.target.value) });
    draw('');
    const mm = App.modal({ title: '명함 연결', width: 440, body: h('div', null, search, h('div', { style: 'height:10px' }), listWrap) });
    setTimeout(() => search.focus(), 30);
  };

  /* 담당자 ↔ 명함집 연동 */
  const linkContact = (ven, ct, anchor, redraw) => {
    if (ct.cardId && cardOf(ct.cardId)) {
      App.menu(anchor, [
        { text: '명함 열기', icon: 'idcard', onClick: () => App.Cards.edit(ct.cardId) },
        { text: '명함 정보 다시 불러오기', icon: 'refresh', onClick: () => { fillFromCard(ct, cardOf(ct.cardId)); App.toast('명함 정보를 불러왔습니다.'); redraw(); } },
        { text: '연동 해제', icon: 'x', onClick: () => { ct.cardId = ''; redraw(); } },
      ]);
      return;
    }
    App.menu(anchor, [
      { text: '기존 명함에서 찾기', icon: 'search', onClick: () => pickCard((card) => { ct.cardId = card.id; fillFromCard(ct, card); App.toast('명함을 연결하고 정보를 불러왔습니다.'); redraw(); }) },
      { text: '새 명함으로 등록', icon: 'plus', onClick: () => {
        const card = { id: U.uid(), name: ct.name || '', title: ct.title || '', org: ven.name || '', dept: '', mobile: ct.mobile || '', phone: ven.tel || '', fax: ven.fax || '', email: ct.email || ven.email || '', addr: ven.addr || '', web: '', memo: `※ 업체정보 '${ven.name}' 연동`, catId: (App.db.cards.cats[0] || {}).id || '', star: false, img: '', createdAt: Date.now() };
        App.db.cards.items.unshift(card); ct.cardId = card.id; App.save(); App.toast('명함집에 등록했습니다.'); redraw();
      } },
    ]);
  };

  /* 추가 · 편집 */
  V.edit = (id) => {
    const isNew = !id;
    const src = isNew ? blank() : V.normWorks(D().items.find(x => x.id === id));
    if (!src) return;
    const c = U.clone(src); c.contacts = c.contacts || []; c.works = c.works || [];

    const inputs = {};
    const fld = (label, key, ph, opt = {}) => {
      const inp = h('input', { class: 'input', type: opt.type || 'text', placeholder: ph, value: opt.biz ? fmtBizNo(c[key]) : (c[key] || ''), oninput: (e) => { c[key] = opt.biz ? fmtBizNo(e.target.value) : e.target.value; if (opt.biz) e.target.value = c[key]; } });
      inputs[key] = inp;
      return h('label', { class: 'fld' + (opt.wide ? ' wide' : '') }, h('span', { class: 'fld-l' }, label), inp);
    };
    const setField = (key, val) => { c[key] = key === 'bizNo' ? fmtBizNo(val) : val; if (inputs[key]) inputs[key].value = c[key]; };

    // 사업자등록증 이미지 + OCR
    const imgWrap = h('div', { class: 'ven-img' });
    const ocrBtn = h('button', { class: 'btn sm', onclick: () => runOcr() }, App.ic('idcard', 'sm'), '사업자등록증에서 정보 읽기');
    const runOcr = async () => {
      if (!c.bizImg) { App.toast('먼저 사업자등록증 이미지를 첨부해 주세요.', 'info'); return; }
      if (!(window.api && window.api.ocrRecognize)) { App.toast('자동 읽기는 프로그램(exe)에서 사용할 수 있습니다.', 'info'); return; }
      const mm = /^data:[^;]+;base64,(.*)$/.exec(c.bizImg || '');
      if (!mm) { App.toast('이미지를 읽을 수 없습니다. 다시 첨부해 주세요.', 'err'); return; }
      ocrBtn.disabled = true; const old = ocrBtn.innerHTML; ocrBtn.textContent = '분석 중… (처음엔 잠시 걸려요)';
      try {
        const r = await window.api.ocrRecognize({ base64: mm[1] });
        if (!r.ok) { App.toast('자동 입력 실패: ' + (r.error || '오류'), 'err'); return; }
        const data = V.parseBizCert(r.text || '');
        let n = 0; ['name', 'bizNo', 'ceo', 'bizType', 'bizItem', 'addr', 'openDate'].forEach(k => { const val = (data[k] || '').trim(); if (val) { setField(k, val); n++; } });
        App.toast(n ? `${n}개 항목을 채웠습니다. 내용을 확인·수정한 뒤 저장하세요.` : '글자를 읽지 못했습니다. 더 밝고 선명한 사진으로 다시 시도해 주세요.', n ? 'ok' : 'info');
      } catch (e) { App.toast('자동 입력 중 오류: ' + (e.message || e), 'err'); }
      finally { ocrBtn.disabled = false; ocrBtn.innerHTML = old; }
    };
    const loadImgFile = (f) => { if (!f || !/^image\//.test(f.type)) { App.toast('이미지 파일만 첨부할 수 있습니다.', 'info'); return; } const rd = new FileReader(); rd.onload = () => { c.bizImg = rd.result; drawImg(); }; rd.readAsDataURL(f); };
    const drawImg = () => { imgWrap.innerHTML = '';
      if (c.bizImg) imgWrap.appendChild(h('div', { class: 'ven-img-has' },
        h('img', { src: c.bizImg, title: '클릭하면 원본 크기로 봅니다', onclick: () => App.lightbox(c.bizImg, (c.name || '사업자등록증') + '.png') }),
        h('div', { class: 'col', style: 'gap:6px' }, ocrBtn,
          h('button', { class: 'btn ghost xs', onclick: () => App.lightbox(c.bizImg, (c.name || '사업자등록증') + '.png') }, App.ic('search', 'xs'), '원본 보기'),
          h('button', { class: 'btn ghost xs', onclick: () => { c.bizImg = ''; drawImg(); } }, App.ic('trash', 'xs'), '이미지 제거'))));
      else {
        const drop = h('label', { class: 'ven-img-drop' }, App.ic('image', 'sm'), h('span', null, '사업자등록증 이미지 첨부 — 끌어다 놓거나 클릭 (첨부 후 자동 읽기)'),
          h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: (e) => loadImgFile(e.target.files[0]) }));
        drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('drag'); });
        drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
        drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('drag'); const f = e.dataTransfer.files[0]; loadImgFile(f); });
        imgWrap.appendChild(drop);
      }
    };
    drawImg();

    // 담당자
    const ctList = h('div', { class: 'ven-ct-list' });
    const drawCt = () => { ctList.innerHTML = '';
      if (!c.contacts.length) ctList.appendChild(h('div', { class: 'muted small', style: 'padding:6px 2px' }, '등록된 담당자가 없습니다.'));
      c.contacts.forEach((ct) => {
        const ins = {};
        const ci = (ph, key, st) => { const i = h('input', { class: 'input sm', placeholder: ph, value: ct[key] || '', style: st, oninput: (e) => { ct[key] = e.target.value; } }); ins[key] = i; return i; };
        const linkBtn = h('button', { class: 'btn ghost xs' + (ct.cardId ? ' linked' : ''), onclick: () => linkContact(c, ct, linkBtn, drawCt) }, App.ic(ct.cardId ? 'idcard' : 'link', 'xs'), ct.cardId ? (cardLabel(ct.cardId) ? '명함 연동됨' : '연동(삭제된 명함)') : '명함 연동');
        ctList.appendChild(h('div', { class: 'ven-ct' },
          ci('이름', 'name', 'width:86px'), ci('직급', 'title', 'width:84px'),
          ci('휴대전화', 'mobile', 'flex:1;min-width:104px'), ci('이메일', 'email', 'flex:1;min-width:120px'),
          linkBtn,
          h('button', { class: 'btn ghost xs danger', onclick: () => { c.contacts = c.contacts.filter(x => x !== ct); drawCt(); } }, App.ic('trash', 'xs'))));
      });
    };
    drawCt();

    // 업무 내용 (여러 건 — @ 업무·날짜 연결)
    const workList = h('div', { class: 'ven-work-list' });
    const drawWorks = () => { workList.innerHTML = '';
      if (!c.works.length) workList.appendChild(h('div', { class: 'muted small', style: 'padding:6px 2px' }, '등록된 업무 내용이 없습니다. [업무 추가]로 기록하세요.'));
      c.works.forEach((w) => {
        const dateInp = h('input', { class: 'input sm', type: 'date', value: w.date || '', style: 'width:150px', oninput: (e) => { w.date = e.target.value; } });
        const ed = h('div', { class: 'input mention-edit', 'data-ph': '업무 내용… @로 업무·날짜 연결', style: 'min-height:48px;align-items:flex-start;flex:1' });
        App.Mention.render(ed, w.text || '');
        App.Mention.attach(ed, { onChange: (t) => { w.text = t; } });
        workList.appendChild(h('div', { class: 'ven-work' },
          h('div', { class: 'ven-work-head' }, App.ic('calendar', 'xs'), dateInp, h('button', { class: 'btn ghost xs danger', style: 'margin-left:auto', onclick: () => { c.works = c.works.filter(x => x !== w); drawWorks(); } }, App.ic('trash', 'xs'))),
          ed));
      });
    };
    drawWorks();

    const catSel = h('select', { class: 'select', onchange: (e) => { c.catId = e.target.value; } }, D().cats.map(x => h('option', { value: x.id, selected: x.id === c.catId }, x.name)));
    const starBtn = h('button', { class: 'btn' + (c.star ? ' primary' : ''), onclick: () => { c.star = !c.star; starBtn.className = 'btn' + (c.star ? ' primary' : ''); } }, App.ic('star', 'sm'), '중요 업체');

    const m = App.modal({
      title: isNew ? '업체 정보 추가' : '업체 정보 편집', width: 780,
      body: h('div', { class: 'card-form ven-form' },
        h('div', { class: 'ven-sec-t' }, App.ic('budget', 'sm'), '사업자등록증 정보'),
        h('div', { class: 'fld wide' }, h('span', { class: 'fld-l' }, '사업자등록증 사본', h('span', { class: 'muted small' }, ' — 이미지를 첨부하면 내용을 자동으로 읽어 채웁니다')), imgWrap),
        h('div', { class: 'card-form-grid' },
          fld('상호(업체명)', 'name', '○○산업 / ○○엔지니어링', { wide: true }),
          fld('사업자등록번호', 'bizNo', '000-00-00000', { biz: true }),
          fld('대표자', 'ceo', '홍길동'),
          fld('업태', 'bizType', '제조 / 건설 / 도소매'),
          fld('종목', 'bizItem', '전기공사 / 소방시설 등'),
          fld('개업일', 'openDate', '2015-03-01'),
          fld('소재지', 'addr', '경기도 ○○시 ○○로 00', { wide: true }),
          fld('대표전화', 'tel', '031-000-0000', { type: 'tel' }),
          fld('팩스', 'fax', '031-000-0000', { type: 'tel' }),
          fld('이메일', 'email', 'info@example.com', { type: 'email' })),
        h('div', { class: 'ven-sec-t' }, App.ic('idcard', 'sm'), '담당자', h('span', { class: 'muted small' }, ' — 명함 연동 시 이름·직급·연락처·메일 자동 입력')),
        ctList,
        h('button', { class: 'btn sm', style: 'margin-top:6px', onclick: () => { c.contacts.push({ id: U.uid(), name: '', title: '', mobile: '', email: '', cardId: '' }); drawCt(); } }, App.ic('plus', 'sm'), '담당자 추가'),
        h('div', { class: 'ven-sec-t' }, App.ic('tasks', 'sm'), '업무 내용', h('span', { class: 'muted small' }, ' — 건별로 추가, @ 입력 시 업무·날짜 연결')),
        workList,
        h('button', { class: 'btn sm', style: 'margin-top:6px', onclick: () => { c.works.push({ id: U.uid(), text: '', date: '' }); drawWorks(); } }, App.ic('plus', 'sm'), '업무 추가'),
        h('div', { class: 'row', style: 'gap:12px;margin-top:16px;align-items:center' }, h('label', { class: 'fld', style: 'margin:0' }, h('span', { class: 'fld-l' }, '분류'), catSel), starBtn)),
      foot: [
        !isNew ? h('button', { class: 'btn danger', style: 'margin-right:auto', onclick: async () => { if (await App.confirm(`'${src.name || '이 업체'}' 정보를 삭제할까요?`, { danger: true, ok: '삭제' })) { D().items = D().items.filter(x => x.id !== src.id); App.save(); m.close(); App.render(); } } }, App.ic('trash', 'sm'), '삭제') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, '취소'),
        h('button', { class: 'btn primary', onclick: () => { if (!(c.name || '').trim()) { App.toast('상호(업체명)를 입력해 주세요.', 'info'); return; } c.contacts = c.contacts.filter(x => (x.name || '').trim() || (x.mobile || '').trim() || x.cardId); c.works = c.works.filter(w => (w.text || '').trim() || w.date); if (isNew) D().items.unshift(c); else { const i = D().items.findIndex(x => x.id === src.id); if (i >= 0) D().items[i] = c; } App.save(); m.close(); App.render(); App.toast(isNew ? '추가되었습니다.' : '저장되었습니다.'); } }, App.ic('check', 'sm'), isNew ? '추가' : '저장'),
      ].filter(Boolean),
    });
  };

  /* 분류 관리 */
  const editCats = () => {
    const list = h('div', { class: 'ne-list' });
    const draw = () => { list.innerHTML = '';
      D().cats.forEach((cc, i) => {
        const sw = h('button', { class: 'color-sw', style: `background:${App.color(cc.color)}`, onclick: () => App.pop(sw, App.palette(cc.color, (col) => { cc.color = col; sw.style.background = App.color(col); App.save(); App.closePop(); })) });
        const nm = h('input', { class: 'input sm', value: cc.name, onchange: (e) => { cc.name = e.target.value.trim() || cc.name; App.save(); } });
        list.appendChild(h('div', { class: 'ne-row' }, h('span', { class: 'ne-drag', html: App.icon('drag', 'sm') }), sw, nm,
          h('button', { class: 'btn ghost xs', onclick: async () => { const n = D().items.filter(x => x.catId === cc.id).length; if (n && !(await App.confirm(`'${cc.name}' 분류의 업체 ${n}곳은 '미분류'가 됩니다. 삭제할까요?`, { danger: true, ok: '삭제' }))) return; D().items.forEach(x => { if (x.catId === cc.id) x.catId = ''; }); D().cats.splice(i, 1); App.save(); draw(); } }, App.ic('trash', 'xs'))));
      });
      App.dragSort(list, '.ne-row', (f, t) => { const [x] = D().cats.splice(f, 1); D().cats.splice(t, 0, x); App.save(); draw(); });
    };
    draw();
    App.modal({ title: '업체 분류 관리', width: 460, body: h('div', null, list, h('button', { class: 'btn sm', style: 'margin-top:10px', onclick: () => { D().cats.push({ id: U.uid(), name: '새 분류', color: App.COLORS[(D().cats.length * 3) % 10].id }); App.save(); draw(); } }, App.ic('plus', 'sm'), '분류 추가')), onClose: () => App.render() });
  };

  /* 내보내기 / 가져오기 (사업자등록증 이미지 포함) */
  const exportVendors = () => {
    const items = D().items;
    if (!items.length) { App.toast('내보낼 업체가 없습니다.', 'info'); return; }
    const checks = {};
    const list = h('div', { class: 'ne-list', style: 'max-height:340px;overflow:auto' }, items.map(v => {
      checks[v.id] = true;
      const cb = h('input', { type: 'checkbox', checked: 'checked', onchange: () => { checks[v.id] = cb.checked; } });
      return h('label', { class: 'ne-row', style: 'cursor:pointer' }, cb, h('div', { style: 'flex:1;min-width:0' },
        h('b', null, v.name || '(상호 없음)'), v.bizNo ? h('span', { class: 'muted small' }, ' ' + fmtBizNo(v.bizNo)) : null,
        v.bizImg ? h('span', { class: 'muted small' }, ' · 사업자등록증 포함') : null));
    }));
    const setAll = (val) => list.querySelectorAll('input[type=checkbox]').forEach(i => { i.checked = val; i.dispatchEvent(new Event('change')); });
    const m = App.modal({ title: '업체 정보 내려받기', width: 540, body: h('div', null,
      h('div', { class: 'muted small', style: 'margin-bottom:10px;line-height:1.6' }, '선택한 업체 정보를 파일 하나로 저장합니다. 첨부된 사업자등록증 이미지도 함께 포함되어, 다른 PC에서 [가져오기]로 그대로 불러올 수 있습니다.'),
      h('div', { class: 'row', style: 'gap:8px;margin-bottom:8px' }, h('button', { class: 'btn ghost xs', onclick: () => setAll(true) }, '전체 선택'), h('button', { class: 'btn ghost xs', onclick: () => setAll(false) }, '전체 해제')),
      list),
      foot: [h('button', { class: 'btn', onclick: () => m.close() }, '취소'),
        h('button', { class: 'btn primary', onclick: async () => {
          const sel = items.filter(v => checks[v.id]); if (!sel.length) { App.toast('선택한 업체가 없습니다.', 'info'); return; }
          const payload = { format: 'dailypad-vendors', version: 1, exportedAt: new Date().toISOString(), cats: D().cats, items: sel };
          const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
          const fn = `업체정보_${sel.length}건_${U.ymd(new Date())}.json`;
          const r = await window.api.saveFile({ base64: b64, fileName: fn, filters: [{ name: '업체정보 파일', extensions: ['json'] }] });
          if (r && r.ok) { App.toast(`${sel.length}곳의 업체 정보를 저장했습니다.`); m.close(); }
        } }, App.ic('download', 'sm'), '선택 내려받기')] });
  };

  const importVendors = () => {
    const inp = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
    inp.onchange = () => { const f = inp.files[0]; if (!f) return;
      const rd = new FileReader(); rd.onload = async () => {
        let data; try { data = JSON.parse(rd.result); } catch (e) { App.toast('업체정보 파일을 읽을 수 없습니다.', 'err'); return; }
        const arr = Array.isArray(data) ? data : (Array.isArray(data.items) ? data.items : null);
        if (!arr || !arr.length) { App.toast('가져올 업체 정보가 없습니다.', 'info'); return; }
        if (!(await App.confirm(`${arr.length}곳의 업체 정보를 가져올까요? 기존 목록에 추가됩니다.`, { ok: '가져오기' }))) return;
        // 분류 병합 (없는 분류는 추가)
        const curCatIds = new Set(D().cats.map(c => c.id));
        (data.cats || []).forEach(c => { if (c && c.id && !curCatIds.has(c.id)) { D().cats.push(c); curCatIds.add(c.id); } });
        let n = 0;
        arr.forEach(v => { if (!v || !(v.name || v.bizNo)) return; const nv = Object.assign(blank(), v); nv.id = U.uid(); if (!curCatIds.has(nv.catId)) nv.catId = D().cats[0] ? D().cats[0].id : ''; V.normWorks(nv); D().items.unshift(nv); n++; });
        App.save(); App.render(); App.toast(`${n}곳의 업체 정보를 가져왔습니다.`);
      }; rd.readAsText(f); };
    inp.click();
  };

  const venCard = (v) => {
    V.normWorks(v);
    const ctn = (v.contacts || []).filter(x => (x.name || '').trim()).length;
    const wn = (v.works || []).filter(w => (w.text || '').trim()).length;
    return h('div', { class: 'ven-card' + (v.star ? ' star' : ''), onclick: () => V.edit(v.id) },
      v.bizImg ? h('div', { class: 'ven-card-img', style: `background-image:url(${v.bizImg})` }) : null,
      h('div', { class: 'ven-card-body' },
        h('div', { class: 'ven-card-top' }, chip(V.cat(v.catId).name, V.cat(v.catId).color), v.star ? h('span', { style: 'color:#facc15;margin-left:auto', html: App.icon('star', 'xs') }) : null),
        h('div', { class: 'ven-card-name' }, v.name || '(상호 없음)'),
        v.bizNo ? h('div', { class: 'ven-card-row muted small' }, App.ic('budget', 'xs'), fmtBizNo(v.bizNo), v.ceo ? ' · ' + v.ceo : '') : (v.ceo ? h('div', { class: 'ven-card-row muted small' }, '대표 ' + v.ceo) : null),
        v.tel ? h('div', { class: 'ven-card-row muted small' }, '☎ ' + v.tel) : null,
        h('div', { class: 'ven-card-foot muted small' }, ctn ? `담당자 ${ctn}명` : '담당자 없음', wn ? ` · 업무 ${wn}건` : '')));
  };

  App.pages.vendor = {
    render(root) {
      const v = D().view; v.mode = v.mode || 'grid';
      root.appendChild(App.pageHead('업무 관련 업체 정보', '거래처·공사·용역 업체의 사업자등록증과 담당자를 모아 두고, 담당자는 명함집과 연동하며 업무 내용을 건별로 기록합니다.', [
        h('button', { class: 'btn', onclick: importVendors }, App.ic('upload', 'sm'), '가져오기'),
        h('button', { class: 'btn', onclick: exportVendors }, App.ic('download', 'sm'), '내려받기'),
        h('button', { class: 'btn', onclick: editCats }, App.ic('edit', 'sm'), '분류 관리'),
        h('button', { class: 'btn primary', onclick: () => V.edit(null) }, App.ic('plus', 'sm'), '업체 추가')]));

      const items = D().items;
      const q = (v.q || '').trim().toLowerCase();
      const bar = h('div', { class: 'row wrap', style: 'gap:10px;margin-bottom:16px;align-items:center' },
        h('input', { class: 'input sm vensearch', placeholder: '상호·대표자·담당자 검색', value: v.q || '', style: 'width:230px',
          oninput: U.debounce((e) => { v.q = e.target.value; App.save(); App.render(); setTimeout(() => { const i = document.querySelector('.vensearch'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 250) }),
        h('div', { class: 'seg' }, [['', '전체']].concat(D().cats.map(x => [x.id, x.name])).map(([id, nm]) => h('button', { class: v.cat === id ? 'on' : '', onclick: () => { v.cat = id; App.save(); App.render(); } }, nm))));
      root.appendChild(bar);

      let list = items.filter(it => !v.cat || it.catId === v.cat);
      if (q) list = list.filter(it => (it.name + ' ' + it.ceo + ' ' + it.bizNo + ' ' + (it.contacts || []).map(c => c.name).join(' ')).toLowerCase().includes(q));
      list = list.sort((a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0) || (a.name || '').localeCompare(b.name || ''));

      if (!list.length) {
        root.appendChild(h('div', { class: 'card', style: 'padding:60px 20px' }, h('div', { class: 'empty' }, App.ic('vendor'),
          h('div', { style: 'font-size:16px;font-weight:700;margin:8px 0 4px' }, items.length ? '검색 결과가 없습니다.' : '등록된 업체가 없습니다.'),
          items.length ? '다른 검색어나 분류를 선택해 보세요.' : '[업체 추가]로 거래처·업체 정보를 입력해 보세요.',
          !items.length ? h('div', null, h('button', { class: 'btn primary', style: 'margin-top:14px', onclick: () => V.edit(null) }, App.ic('plus', 'sm'), '업체 추가')) : null)));
        return;
      }
      root.appendChild(h('div', { class: 'ven-grid' }, list.map(venCard)));
    },
  };
})();
