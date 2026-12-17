/* 예산집행현황 (양식 8) : 엑셀식 계산 · 칸 크기 조절 · 글자 크기 · 엑셀/PDF 출력 */
'use strict';
(() => {
  const { h, U } = App;
  const F = App.Formula;
  const S = App.BudgetSheet = {};
  const bd = () => App.db.budget;
  /* ───── A4 고정 레이아웃: 편집 화면과 출력물이 같은 CSS·같은 폭을 쓴다 ───── */
  const MM = 96 / 25.4;                       // 1mm = 3.7795px (CSS 기준)
  S.MARGIN_MM = 14;                           // 용지 여백 (인쇄 @page 와 동일)
  S.PAGE_H = (297 - S.MARGIN_MM * 2) * MM;    // 한 쪽에 들어가는 내용 높이(px)
  S.PAGE_W = 210 * MM;
  S.CSS = `
.sheet.a4{width:210mm;min-height:297mm;padding:14mm;box-sizing:border-box;background:#fff;color:#111;border:none;border-radius:0;margin:0;position:relative;
  font-family:'Malgun Gothic','맑은 고딕','Apple SD Gothic Neo','Pretendard',sans-serif;font-size:13px;line-height:1.35;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet.a4 .form-no{font-size:12px;margin:0 0 8px;line-height:1.4}
.sheet.a4 h1{text-align:center;letter-spacing:.5em;font-size:26px;margin:4px 0 22px;font-weight:800;line-height:1.3}
.sheet.a4 table{width:100%;border-collapse:collapse;table-layout:fixed}
.sheet.a4 td,.sheet.a4 th{border:1px solid #333;padding:0;height:32px;font-size:var(--sfs,13px);text-align:center;font-weight:500;vertical-align:middle;line-height:1.35;position:relative;box-sizing:border-box;background:none}
.sheet.a4 .outer{border:2px solid #111}
.sheet.a4 .lbl{background:#fafafa;letter-spacing:.1em}
.sheet.a4 .linked{background:#f5f8ff}
.sheet.a4 .sec-h{letter-spacing:.4em;height:36px;border-top:3px double #111}
.sheet.a4 .sec-h .unit{position:absolute;right:12px;top:50%;transform:translateY(-50%);letter-spacing:0}
.sheet.a4 .cellta{display:block;width:100%;box-sizing:border-box;min-height:30px;margin:0;padding:5px 6px;border:none;background:transparent;resize:none;overflow:hidden;
  font:inherit;font-size:inherit;line-height:1.35;color:#111;text-align:center;white-space:pre-wrap;word-break:break-all;outline:none}
.sheet.a4 .cellta.one{white-space:pre;height:30px;min-height:0;line-height:30px;padding:0 6px}
.sheet.a4 .cellta.num{text-align:right;font-variant-numeric:tabular-nums}
.sheet.a4 .cellta.left{text-align:left}
.sheet.a4 .cellta.calc{color:#1d4ed8;font-weight:700}
.sheet.a4 .cellta.err{color:#dc2626}
.sheet.a4 .sub-in{display:block;width:100%;box-sizing:border-box;height:30px;margin:0;border:none;background:transparent;font:inherit;font-weight:700;text-align:right;padding:0 6px;line-height:30px;color:#1d4ed8;outline:none;font-variant-numeric:tabular-nums}
.sheet.a4 .foot{margin-top:10px;font-weight:700;font-size:13px;line-height:1.4;white-space:pre-wrap}
.sheet.a4 .sign-date{margin-top:30px;font-size:15px;font-weight:700;text-align:center;line-height:1.4}
.sheet.a4 .sign-who{margin-top:26px;font-size:20px;font-weight:700;letter-spacing:.3em;text-align:center;line-height:1.4}
.sheet.a4 .date-line{display:inline-block;box-sizing:border-box;width:240px;height:28px;padding:3px;border:none;background:transparent;font:inherit;text-align:center;color:#111;outline:none;vertical-align:middle;letter-spacing:0}
.sheet.a4 .signer{display:inline-block;box-sizing:border-box;width:140px;height:28px;border:none;border-bottom:1px solid #111;background:transparent;font:inherit;font-size:16px;text-align:center;color:#111;outline:none;letter-spacing:0;vertical-align:middle}
.sheet.a4 .in-sign{font-size:12px;letter-spacing:0}
.sheet.a4 .sign{margin:0;padding:0;font-size:inherit;text-align:left;font-weight:inherit}
.sheet.a4 .date-wrap{display:inline-block;position:relative;gap:0}
.sheet.a4 .date-line,.sheet.a4 .signer,.sheet.a4 .sub-in{min-height:0}
.sheet.a4 .foot,.sheet.a4 .sign-date,.sheet.a4 .sign-who{padding:0}
.sheet.a4.print .cellta.calc,.sheet.a4.print .sub-in{color:#111}
.sheet.a4.print{width:182mm;min-height:0;padding:0}
.sheet.a4.print [data-pb="1"]{break-before:page}
.sheet.a4.print tr{break-inside:avoid}
`;
  S.injectCss = () => { if (document.getElementById('sheet-a4-css')) return; const st_ = document.createElement('style'); st_.id = 'sheet-a4-css'; st_.textContent = S.CSS; document.head.appendChild(st_); };
  S.FOOT_DEF = { note: { al: 'left', mt: 10, fs: 13 }, date: { al: 'center', mt: 30, fs: 15 }, who: { al: 'center', mt: 26, fs: 20 } };

  const TEXT_SOURCES = { '사업명': c => c.bizName, '계정과목': c => c.account, '회계연도': c => c.year, '재원': c => c.fund, '산출근거': c => c.basis };

  /* ───── 기본 양식 ───── */
  S.defaultTemplate = () => {
    const col = (key, label, type = 'text', formula = '') => ({ id: U.uid(), key, label, type, formula });
    const rows = (n) => Array.from({ length: n }, () => ({ id: U.uid(), cells: {} }));
    return {
      formNo: '【양식 8】', title: '예산집행현황', execField: '집행액', fontSize: 13, autoFit: true, showAddr: true, cs: {}, fieldW: {}, fieldH: {},
      fieldRows: [
        [{ id: U.uid(), key: '사업명', label: '사 업 명', type: 'text', formula: '사업명', value: '' }],
        [{ id: U.uid(), key: '관련공문', label: '관련공문', type: 'text', formula: '', value: '' }],
        [
          { id: U.uid(), key: '총지출예정액', label: '총지출예정액', type: 'num', formula: '예산' },
          { id: U.uid(), key: '기지출총액', label: '기 지 출\n총 액', type: 'num', formula: 'SUM(기지출.세부집행액)' },
          { id: U.uid(), key: '금회지출예정총액', label: '금회지출\n예정총액', type: 'num', formula: 'SUM(금회.금회지출액)' },
          { id: U.uid(), key: '잔액', label: '잔 액', type: 'num', formula: '총지출예정액-(기지출총액+금회지출예정총액)' },
        ],
      ],
      sections: [
        { id: U.uid(), key: '금회', title: '금 회 지 출 예 정 현 황', unit: '(단위: 원)', role: 'plan', subtotal: false,
          columns: [col('예산과목', '예산과목'), col('세부내역', '세부내역'), col('지출예정액', '세부내역별\n지출예정액\n(A)', 'num', '총지출예정액'), col('기지출액', '세부내역별\n기지출액\n(B)', 'num', '기지출총액'), col('금회지출액', '세부내역별\n금회지출액\n(C)', 'num'), col('잔액', '잔 액\n(A-(B+C))', 'num', '지출예정액-(기지출액+금회지출액)')], rows: rows(1) },
        { id: U.uid(), key: '기지출', title: '기 지 출 내 역 현 황 (B)', unit: '(단위: 원)', role: 'spent', subtotal: true, dateKey: '결의일자', amountKey: '세부집행액',
          columns: [col('예산과목', '예산과목'), col('결의서번호', '결의서번호/\n대장번호'), col('집행액', '집행(예정)액', 'num'), col('결의일자', '결의일자', 'date'), col('세부내역', '세부내역'), col('세부집행액', '세부내역\n집 행 액', 'num')], rows: rows(9) },
      ],
      note: '주) 1. 관련공문사본 첨부 요망', dateLine: '20    년     월     일', signer: '',
    };
  };
  S.refreshIds = (t) => {
    const fmap = {};
    t.fieldRows.forEach(r => r.forEach(f => { const n = U.uid(); fmap[f.id] = n; f.id = n; }));
    const cs = {};
    t.sections.forEach(s => { s.id = U.uid(); const map = {}; s.columns.forEach(c => { const n = U.uid(); map[c.id] = n; c.id = n; }); if (s.colW) { const w = {}; for (const [k, v] of Object.entries(s.colW)) if (map[k]) w[map[k]] = v; s.colW = w; } s.rows.forEach(r => { r.id = U.uid(); const cells = {}; for (const [k, v] of Object.entries(r.cells || {})) if (map[k]) cells[map[k]] = v; r.cells = cells; }); });
    for (const [k, v] of Object.entries(t.cs || {})) { const m = k.match(/^([fl]):(.+)$/); if (m && fmap[m[2]]) cs[m[1] + ':' + fmap[m[2]]] = v; }
    t.cs = cs;
    return t;
  };
  S.newSheet = () => S.refreshIds(U.clone(bd().template || S.defaultTemplate()));
  S.norm = (sh) => { sh.cs = sh.cs || {}; sh.fieldW = sh.fieldW || {}; sh.fieldH = sh.fieldH || {}; if (sh.fontSize == null) sh.fontSize = 13; if (sh.autoFit == null) sh.autoFit = true; if (sh.showAddr == null) sh.showAddr = true; return sh; };

  /* ───── 계산 ───── */
  S.compute = (sh, ctx) => {
    const secByKey = {}; sh.sections.forEach(s => { secByKey[s.key] = s; });
    const memo = new Map(), busy = new Set(), errs = {};
    const fields = sh.fieldRows.flat();
    const cellVal = (sec, ri, ci) => {
      const row = sec.rows[ri], col = sec.columns[ci]; if (!row || !col) return 0;
      const key = row.id + ':' + col.id;
      if (memo.has(key)) return memo.get(key);
      if (busy.has(key)) { errs[key] = '순환 참조'; return 0; }
      busy.add(key);
      const raw = row.cells[col.id]; let v;
      const run = (src) => { const r = F.safe(src, mk(sec, ri)); if (r.err) errs[key] = r.err; return r.v; };
      if (typeof raw === 'string' && raw.trim().startsWith('=')) v = run(raw);
      else if ((raw === undefined || raw === '' || raw === null) && col.formula) v = run(col.formula);
      else if (col.type === 'num') v = U.num(raw);
      else v = raw ?? '';
      busy.delete(key); memo.set(key, v); return v;
    };
    const rawColSum = (sec, ci) => sec.rows.reduce((s, _, ri) => s + U.num(cellVal(sec, ri, ci)), 0);
    const colSum = (sec, ci) => { const col = sec.columns[ci]; const ov = sec.subOverride && col && sec.subOverride[col.id]; return (ov !== undefined && ov !== '' && ov !== null) ? U.num(ov) : rawColSum(sec, ci); };
    const fmemo = {}, fbusy = new Set();
    const fieldVal = (f) => {
      if (fmemo[f.id] !== undefined) return fmemo[f.id];
      if (fbusy.has(f.id)) { errs['f:' + f.id] = '순환 참조'; return 0; }
      fbusy.add(f.id); let v;
      if (f.formula) {
        if (f.type === 'text') v = TEXT_SOURCES[f.formula.trim()] ? TEXT_SOURCES[f.formula.trim()](ctx) : (() => { const r = F.safe(f.formula, mk(null)); if (r.err) return f.formula; return r.v; })();
        else { const r = F.safe(f.formula, mk(null)); if (r.err) errs['f:' + f.id] = r.err; v = r.v; }
      } else v = f.type === 'num' ? U.num(f.value) : (f.value || '');
      fbusy.delete(f.id); fmemo[f.id] = v; return v;
    };
    const nameVal = (name, sec, ri) => {
      if (sec && ri != null) { const ci = sec.columns.findIndex(c => c.key === name); if (ci >= 0) return cellVal(sec, ri, ci); }
      const f = fields.find(x => x.key === name); if (f) return fieldVal(f);
      if (name === '예산') return ctx.budget;
      if (name === '집행금액') return ctx.exec;
      if (name.includes('.')) { const [sk, ck] = name.split('.'); const s = secByKey[sk]; if (s) { const ci = s.columns.findIndex(c => c.key === ck); if (ci >= 0) return colSum(s, ci); } }
      throw new Error(`'${name}'을(를) 찾을 수 없습니다`);
    };
    const secOf = (sheet, sec) => { const s = sheet ? secByKey[sheet] : sec; if (!s) throw new Error(sheet ? `표 '${sheet}'이(가) 없습니다` : '머리 칸에서는 표이름!C3 처럼 표 이름을 붙여 주세요'); return s; };
    const mk = (sec, ri) => ({
      ref: (sheet, c, r) => cellVal(secOf(sheet, sec), r, c),
      range: (sheet, c1, r1, c2, r2) => { const s = secOf(sheet, sec); const out = []; for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) out.push(cellVal(s, r, c)); return out; },
      name: (n) => nameVal(n, sec, ri),
    });
    const out = { cellVal, colSum, rawColSum, fieldVal, errs, fields: {} };
    fields.forEach(f => { out.fields[f.key] = fieldVal(f); });
    return out;
  };

  /* ───── 사이드 보기 ───── */
  let st = null; // { key, rowId, layout, sel }
  const peekEl = () => document.getElementById('peek');
  S.open = (key, rowId) => {
    if (App.Tasks.peekId) App.Tasks.peekId = null;
    st = { key, rowId, layout: false, sel: null, hist: { undo: [], redo: [], last: null, t: 0 }, scale: 1 };
    const p = peekEl();
    p.className = 'peek' + (App.db.settings.peekSide === 'right' ? ' right' : '') + (S.full ? ' full' : '');
    S.render();
    requestAnimationFrame(() => p.classList.add('open'));
  };
  S.reset = () => { st = null; };
  S.close = () => { st = null; peekEl().classList.remove('open'); App.render(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st && !document.querySelector('.modal-back') && !document.querySelector('.pop') && !(document.activeElement && document.activeElement.closest('.sheet, .fx-bar'))) S.close(); });
  const refreshMain = U.debounce(() => { if (App.current === 'budget') App.render(); }, 600);
  document.addEventListener('mouseup', () => { /* 끌기 종료 */ });
  document.addEventListener('keydown', (e) => { if (st && S._keys) S._keys(e); }, true);

  S.render = () => {
    const set = App.Budget.set(st.key); const r = set && set.rows.find(x => x.id === st.rowId);
    const p = peekEl();
    if (!r) { S.close(); return; }
    App.Budget.calc(set);
    if (!r.sheet) { r.sheet = S.newSheet(); App.save(); }
    const sh = S.norm(r.sheet);
    const L = st.layout;
    const scroll = p.querySelector('.peek-body') ? p.querySelector('.peek-body').scrollTop : 0;
    p.innerHTML = '';
    const cells = []; // { inp, key, show(res) }
    let res = null;
    const recompute = () => { res = S.compute(sh, App.Budget.ctx(r)); };
    const refresh = () => { recompute(); cells.forEach(c => { if (document.activeElement !== c.inp) c.show(res); }); };
    // ── 되돌리기(Ctrl+Z)/다시 실행(Ctrl+Y): 시트 전체 상태를 저장할 때마다 기록 (0.6초 안의 연속 입력은 한 번으로) ──
    const H = st.hist; if (H.last == null) H.last = JSON.stringify(r.sheet);
    const pushHist = (force) => { const cur = JSON.stringify(r.sheet); if (cur === H.last) return; const now = Date.now(); if (!force && now - H.t < 600 && H.undo.length) { H.last = cur; } else { H.undo.push(H.last); if (H.undo.length > 100) H.undo.shift(); H.last = cur; } H.t = now; H.redo = []; };
    const saveH = () => { pushHist(); App.save(); };
    const applySnap = (json) => { r.sheet = JSON.parse(json); H.last = json; H.t = 0; App.save(); refreshMain(); S.render(); };
    const undo = () => { pushHist(); if (!H.undo.length) { App.toast('되돌릴 작업이 없습니다.', 'info'); return; } const prev = H.undo.pop(); H.redo.push(H.last); applySnap(prev); };
    const redo = () => { if (!H.redo.length) { App.toast('다시 실행할 작업이 없습니다.', 'info'); return; } const nx = H.redo.pop(); H.undo.push(H.last); applySnap(nx); };
    S.injectCss();
    // 사용자 지정 쪽 나누기: 이 줄(항목) '앞'에서 다음 쪽으로
    sh.pageBreaks = Array.isArray(sh.pageBreaks) ? sh.pageBreaks : [];
    const isPB = (pk) => sh.pageBreaks.includes(pk);
    const togglePB = (pk, on) => { const set = new Set(sh.pageBreaks); if (on ?? !set.has(pk)) set.add(pk); else set.delete(pk); sh.pageBreaks = [...set]; changed(true); };
    sh.foot = sh.foot || {};
    const changed = (rerender) => { pushHist(!!rerender); App.save(); refreshMain(); if (rerender) S.render(); else refresh(); };

    /* 상단 도구 */
    const sizeLbl = h('span', { class: 'fs-lbl', title: '선택한 칸의 글자 크기 (선택 없으면 전체)' });
    const curFs = () => st.sel && st.sel.styleKey ? ((sh.cs[st.sel.styleKey] || {}).fs || sh.fontSize) : sh.fontSize;
    const showFs = () => {
      sizeLbl.textContent = (st.sel && st.sel.styleKey ? '' : '전체 ') + curFs();
      const al = st.sel && st.sel.styleKey ? (sh.cs[st.sel.styleKey] || {}).al : null;
      p.querySelectorAll('.al-btn').forEach(b => b.classList.toggle('on', b.dataset.al === al));
    };
    const setAlign = (al) => {
      if (!st.sel || !st.sel.styleKey) { App.toast('먼저 정렬할 칸을 선택하세요.', 'info'); return; }
      const k = st.sel.styleKey; sh.cs[k] = { ...(sh.cs[k] || {}), al }; saveH(); applyFonts(); showFs();
    };
    const setFs = (d) => {
      if (st.sel && st.sel.styleKey) { const k = st.sel.styleKey; sh.cs[k] = { ...(sh.cs[k] || {}), fs: Math.max(7, Math.min(28, curFs() + d)) }; }
      else sh.fontSize = Math.max(8, Math.min(24, sh.fontSize + d));
      saveH(); applyFonts(); showFs();
    };
    const closeBtn = h('button', { class: 'btn ghost sm icon-only', onclick: S.close }, App.ic('x', 'sm'));
    App.tip(closeBtn, '닫기');
    const fullBtn = h('button', { class: 'btn ghost sm icon-only', onclick: () => { S.full = !S.full; p.classList.toggle('full', S.full); S.render(); } }, App.ic(S.full ? 'shrink' : 'expand', 'sm'));
    App.tip(fullBtn, S.full ? '사이드 보기로' : '전체페이지로 열기');
    p.appendChild(h('div', { class: 'peek-top' },
      closeBtn, fullBtn,
      h('button', { class: 'btn ghost xs icon', title: '되돌리기 (Ctrl+Z) — 칸 입력·줄 추가/삭제·붙여넣기·칸 크기 등', html: App.icon('undo', 'sm'), onmousedown: (e) => e.preventDefault(), onclick: () => undo() }),
      h('button', { class: 'btn ghost xs icon', title: '다시 실행 (Ctrl+Y)', html: App.icon('redo', 'sm'), onmousedown: (e) => e.preventDefault(), onclick: () => redo() }),
      h('div', { class: 'grow' }),
      h('div', { class: 'tool-grp' }, h('button', { class: 'btn ghost xs', title: '글자 작게', onmousedown: (e) => e.preventDefault(), onclick: () => setFs(-1) }, 'A−'), sizeLbl, h('button', { class: 'btn ghost xs', title: '글자 크게', onmousedown: (e) => e.preventDefault(), onclick: () => setFs(1) }, 'A+')),
      h('div', { class: 'tool-grp' }, [['left', 'alL', '왼쪽 정렬'], ['center', 'alC', '가운데 정렬'], ['right', 'alR', '오른쪽 정렬']].map(([al, ic, t]) => h('button', { class: 'btn ghost xs icon al-btn', 'data-al': al, title: t + ' (선택한 칸, 선택 없으면 안내)', html: App.icon(ic, 'xs'), onmousedown: (e) => e.preventDefault(), onclick: () => setAlign(al) }))),
      h('button', { class: 'btn ghost sm' + (sh.autoFit ? ' on' : ''), title: '칸보다 긴 글자는 자동으로 작게 표시', onclick: () => { sh.autoFit = !sh.autoFit; changed(true); } }, sh.autoFit ? '자동맞춤 ✓' : '자동맞춤'),
      h('button', { class: 'btn ghost sm' + (sh.showAddr ? ' on' : ''), title: '열 문자(A,B,C…)와 줄 번호 표시 (인쇄되지 않음)', onclick: () => { sh.showAddr = !sh.showAddr; changed(true); } }, '셀 주소'),
      h('button', { class: 'btn sm' + (L ? ' primary' : ''), onclick: () => { st.layout = !L; S.render(); } }, App.ic('layout', 'sm'), L ? '편집 끝' : '레이아웃'),
      h('button', { class: 'btn ghost sm icon', title: '양식 메뉴', html: App.icon('more', 'sm'), onclick: (e) => App.menu(e.currentTarget, [
        { text: '현재 양식을 기본 양식으로 저장', icon: 'download', onClick: () => { const t = U.clone(sh); t.sections.forEach(s => s.rows.forEach(rw => { rw.cells = {}; })); t.fieldRows.flat().forEach(f => { if (!f.formula) f.value = ''; }); t.signer = ''; bd().template = t; saveH(); App.toast('기본 양식으로 저장했습니다.'); } },
        { text: '기본 양식 다시 적용 (내용 초기화)', icon: 'refresh', onClick: async () => { if (await App.confirm('현재 작성 내용이 지워지고 기본 양식으로 바뀝니다. 계속할까요?', { danger: true, ok: '적용' })) { r.sheet = S.newSheet(); changed(true); } } },
        { text: '처음 제공 양식(양식 8)으로 되돌리기', icon: 'refresh', onClick: async () => { if (await App.confirm('현재 작성 내용이 지워지고 처음 제공된 양식 8로 바뀝니다. 계속할까요?', { danger: true, ok: '되돌리기' })) { r.sheet = S.defaultTemplate(); changed(true); } } },
        { text: '모든 칸 크기·글자 크기 초기화', icon: 'refresh', onClick: () => { sh.cs = {}; sh.fieldW = {}; sh.fieldH = {}; sh.fontSize = 13; sh.sections.forEach(s => { delete s.colW; delete s.headH; s.rows.forEach(rw => delete rw.h); }); changed(true); } },
      ], { align: 'right' }) }),
      h('button', { class: 'btn sm', onclick: (e) => App.menu(e.currentTarget, [
        { text: '미리보기', icon: 'eye', onClick: () => previewSheet() },
        { text: '인쇄', icon: 'print', onClick: () => printSheet(false) },
        { text: 'PDF로 저장', icon: 'pdf', onClick: () => printSheet(true) },
        '-',
        { text: '엑셀로 내보내기 (.xlsx)', icon: 'download', onClick: () => exportXlsx() },
        { text: '엑셀 파일 올리기 (수정본 반영)', icon: 'upload', onClick: () => importXlsx() },
        r._sheetBackup ? { text: '엑셀 올리기 전으로 되돌리기', icon: 'refresh', onClick: () => { r.sheet = r._sheetBackup; delete r._sheetBackup; changed(true); App.toast('올리기 전 내용으로 되돌렸습니다.'); } } : null,
      ].filter(Boolean), { align: 'right' }) }, App.ic('download', 'sm'), '출력 · 내보내기', App.ic('chevD', 'xs'))));

    /* 수식 입력줄 */
    const fxAddr = h('span', { class: 'fx-addr' }, '-');
    const fxIn = h('input', { class: 'fx-in', placeholder: '칸을 선택하면 값이나 계산식(=B1+B2, =SUM(C1:C4), =기지출총액)이 여기 표시됩니다' });
    fxIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && st.sel && st.sel.commit) { st.sel.commit(fxIn.value); fxIn.blur(); refresh(); } if (e.key === 'Escape' && st.sel) fxIn.value = st.sel.getRaw ? st.sel.getRaw() : ''; });
    fxIn.addEventListener('blur', () => { if (st.sel && st.sel.commit && st.sel.getRaw && fxIn.value !== st.sel.getRaw()) { st.sel.commit(fxIn.value); refresh(); } });
    const helperBtn = h('button', { class: 'btn ghost xs', title: '쓸 수 있는 이름·함수 보기', onmousedown: (e) => e.preventDefault(), onclick: (e) => helper(e.currentTarget) }, App.ic('fx', 'xs'), '도우미');
    p.appendChild(h('div', { class: 'fx-bar' }, fxAddr, h('span', { class: 'fx-sym' }, 'fx'), fxIn, helperBtn));
    const select = (sel) => { st.sel = sel; fxAddr.textContent = sel ? sel.addr : '-'; fxIn.value = sel && sel.getRaw ? sel.getRaw() : ''; fxIn.disabled = !(sel && sel.commit); showFs(); };

    const body = h('div', { class: 'peek-body sheet-body' });
    body.appendChild(h('div', { class: 'row wrap small', style: 'margin-bottom:12px;color:var(--text-2)' },
      h('span', { class: 'tag', style: App.chipStyle('blue') }, r._acc || '계정과목 없음'), h('b', null, App.Budget.bizName(r) || '(산출근거 없음)'), h('span', null, `· 예산 ${U.won(r.budget)}원`), h('span', { class: 'grow' }),
      h('label', { class: 'row', style: 'gap:5px;cursor:pointer' }, h('input', { type: 'checkbox', checked: r.execLink !== false, onchange: (e) => { r.execLink = e.target.checked; if (e.target.checked) delete r.execManual; changed(); } }), `세부현황 '집행 금액'에 [${sh.execField === '집행액' ? '집행액(기지출+금회지출)' : ((sh.fieldRows.flat().find(f => f.key === sh.execField) || {}).label || '총지출예정액').replace(/\s|\n/g, '')}] 자동 반영`)));
    if (L) body.appendChild(h('div', { class: 'card small', style: 'padding:12px 16px;margin-bottom:12px;line-height:1.7;color:var(--text-2)' },
      h('b', null, '레이아웃 편집 중 · '), '제목·항목명을 직접 고칠 수 있어요. 열 머리글을 누르면 이름·형식·계산식을 바꾸거나 삭제할 수 있고, ', h('span', { class: 'kbd' }, '+칸'), ' ', h('span', { class: 'kbd' }, '+열'), ' ', h('span', { class: 'kbd' }, '+줄'), ' 버튼으로 항목을 추가합니다.'));
    const sheetEl = h('div', { class: 'sheet a4 edit' + (L ? ' layout' : '') + (sh.showAddr ? ' addr-on' : '') });

    /* 글자 크기 적용 · 자동 맞춤 */
    const fitInput = (inp, fs) => {
      inp.style.fontSize = fs + 'px';
      if (!sh.autoFit || !inp.value) return;
      let f = fs;
      while (inp.scrollWidth > inp.clientWidth + 1 && f > 7) { f -= 0.5; inp.style.fontSize = f + 'px'; }
    };
    const applyFonts = () => {
      sheetEl.style.setProperty('--sfs', sh.fontSize + 'px');
      sheetEl.querySelectorAll('[data-sk]').forEach(el => {
        const fs = (sh.cs[el.dataset.sk] || {}).fs || sh.fontSize;
        const al = (sh.cs[el.dataset.sk] || {}).al; el.style.textAlign = al || '';
        if (el.classList.contains('cellta')) { if (document.activeElement === el || !el.classList.contains('one')) { el.style.fontSize = fs + 'px'; autoH(el); } else fitInput(el, fs); } else el.style.fontSize = fs + 'px';
      });
    };

    const labelEl = (obj, prop, tag = 'div', extra = {}, styleKey) => {
      if (!L) {
        const el = h(tag, { ...extra, 'data-sk': styleKey || null }, ...String(obj[prop] || '').split('\n').flatMap((ln, i) => i ? [h('br'), ln] : [ln]));
        if (styleKey) el.addEventListener('mousedown', () => select({ addr: '글자', styleKey }));
        return el;
      }
      const ta = h('textarea', { rows: String(obj[prop] || '').split('\n').length, class: 'lbl-edit' });
      ta.value = obj[prop] || '';
      ta.oninput = () => { obj[prop] = ta.value; ta.rows = ta.value.split('\n').length; saveH(); };
      return h(tag, extra, ta);
    };

    /* 값 칸 (엑셀처럼: 선택하면 계산식, 아니면 결과) */
    /* 칸 입력: 기본은 칸에 맞춰 줄바꿈(Enter = 다음 줄), 우클릭 → '한 줄로 입력'이면 한 줄 + 자동 글자 축소 */
    const isOne = (styleKey, isNum) => { const c = sh.cs[styleKey] || {}; return c.one != null ? c.one : !!isNum; };
    const autoH = (ta) => { if (ta.classList.contains('one')) { ta.style.height = ''; return; } ta.style.height = 'auto'; const td = ta.closest('td'); const min = td ? Math.max(30, (parseFloat(td.style.height) || 0) - 2) : 30; ta.style.height = Math.max(min, ta.scrollHeight) + 'px'; };
    const valueCell = ({ key, addr, styleKey, isNum, align, getRaw, commit, display, isCalc, errKey, pos }) => {
      const inp = h('textarea', { rows: 1, class: 'cellta' + (isNum ? ' num' : '') + (align === 'left' ? ' left' : ''), 'data-sk': styleKey, spellcheck: 'false' });
      if (pos) { inp.dataset.sec = pos.sec.id; inp.dataset.r = pos.r; inp.dataset.c = pos.c; }
      const mode = () => { const one = isOne(styleKey, isNum); inp.classList.toggle('one', one); inp.setAttribute('wrap', one ? 'off' : 'soft'); return one; };
      const show = (rs) => {
        const e = rs.errs[errKey];
        inp.value = e ? '#오류' : display(rs);
        inp.title = e ? '계산식 오류: ' + e : (isCalc() ? '계산식: ' + getRaw() : '');
        inp.classList.toggle('calc', !!isCalc()); inp.classList.toggle('err', !!e);
        const fs = (sh.cs[styleKey] || {}).fs || sh.fontSize;
        if (mode()) fitInput(inp, fs); else { inp.style.fontSize = fs + 'px'; requestAnimationFrame(() => autoH(inp)); }
        inp.style.textAlign = (sh.cs[styleKey] || {}).al || '';
      };
      let before = '';
      inp.addEventListener('focus', () => { before = getRaw(); inp._before = before; inp.value = before; inp.style.fontSize = ((sh.cs[styleKey] || {}).fs || sh.fontSize) + 'px'; autoH(inp); select({ addr, styleKey, getRaw, commit: (v) => { commit(v); before = getRaw(); }, pos }); });
      inp.addEventListener('input', () => { fxIn.value = inp.value; autoH(inp); });
      inp.addEventListener('blur', () => { if (inp.value !== before) { commit(inp.value); changed(); } else refresh(); show(res); });
      const move = (d) => { const all = [...sheetEl.querySelectorAll('textarea.cellta')]; const i = all.indexOf(inp); inp.blur(); const nx = all[i + d]; if (nx) nx.focus(); };
      const moveV = (d) => {
        if (pos) { const nx = sheetEl.querySelector(`textarea.cellta[data-sec="${pos.sec.id}"][data-r="${pos.r + d}"][data-c="${pos.c}"]`); if (nx) { inp.blur(); nx.focus(); return; } }
        move(d);
      };
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing && (e.altKey || e.ctrlKey)) { if (!inp.classList.contains('one')) { e.preventDefault(); const a = inp.selectionStart, b = inp.selectionEnd; inp.value = inp.value.slice(0, a) + '\n' + inp.value.slice(b); inp.selectionStart = inp.selectionEnd = a + 1; fxIn.value = inp.value; autoH(inp); } return; }
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); moveV(e.shiftKey ? -1 : 1); }
        if (e.key === 'Tab') { e.preventDefault(); move(e.shiftKey ? -1 : 1); }
        if (e.key === 'Escape') { inp.value = before; inp.blur(); }
      });
      inp.addEventListener('paste', (e) => { const t = e.clipboardData.getData('text/plain'); if (pos && gridLike(t)) { e.preventDefault(); inp.value = before; inp.blur(); pasteGrid(pos.sec, pos.r, pos.c, t); } });
      inp.addEventListener('contextmenu', (e) => { e.preventDefault(); inp.focus(); cellMenu(e, { styleKey, isNum, inp, pos, commit }); });
      cells.push({ inp, show });
      return inp;
    };
    const cellMenu = (e, { styleKey, isNum, inp, pos, commit }) => {
      const one = isOne(styleKey, isNum);
      const at = { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY };
      const setCs = (patch) => { sh.cs[styleKey] = { ...(sh.cs[styleKey] || {}), ...patch }; saveH(); };
      App.menu(at, [
        { text: (one ? '☑ ' : '☐ ') + '한 줄로 입력 (넘치면 글자가 작아짐)', icon: 'arrowR', onClick: () => { setCs({ one: !one }); changed(true); } },
        '-',
        { text: '왼쪽 정렬', icon: 'alL', onClick: () => { setCs({ al: 'left' }); applyFonts(); } },
        { text: '가운데 정렬', icon: 'alC', onClick: () => { setCs({ al: 'center' }); applyFonts(); } },
        { text: '오른쪽 정렬', icon: 'alR', onClick: () => { setCs({ al: 'right' }); applyFonts(); } },
        '-',
        rng && rng.secId ? { text: `선택한 ${rangeCount()}칸 복사`, icon: 'copy', onClick: () => copyRange() } : { text: '복사', icon: 'copy', onClick: () => { window.api.clipWrite ? window.api.clipWrite(inp.value) : navigator.clipboard.writeText(inp.value); App.toast('복사되었습니다.'); } },
        { text: '붙여넣기', icon: 'download', onClick: async () => { const t = window.api.clipRead ? await window.api.clipRead() : await navigator.clipboard.readText(); if (pos && gridLike(t)) pasteGrid(pos.sec, pos.r, pos.c, t); else { commit(t); changed(); } } },
        rng && rng.secId ? { text: `선택한 ${rangeCount()}칸 지우기`, icon: 'trash', onClick: () => clearCells() } : { text: '지우기', icon: 'trash', onClick: () => { commit(''); changed(); } },
        '-',
        ((pk) => pk ? (isPB(pk) ? { text: '이 줄의 쪽 나누기 해제', icon: 'x', onClick: () => togglePB(pk, false) } : { text: '이 줄부터 다음 쪽으로 (쪽 나누기)', icon: 'arrowR', onClick: () => togglePB(pk, true) }) : null)((inp.closest('tr') || {}).dataset ? inp.closest('tr').dataset.pk : null),
      ].filter(Boolean));
    };

    /* ───── 여러 칸 선택 · 복사 · 붙여넣기 (엑셀처럼) ───── */
    let rng = null, dragFrom = null;
    const secById = (id) => sh.sections.find(x => x.id === id);
    const posOf = (ta) => ({ secId: ta.dataset.sec, r: +ta.dataset.r, c: +ta.dataset.c });
    const rangeCount = () => rng ? (Math.abs(rng.r2 - rng.r1) + 1) * (Math.abs(rng.c2 - rng.c1) + 1) : 0;
    const paintRange = () => {
      sheetEl.querySelectorAll('td.in-range').forEach(td => td.classList.remove('in-range'));
      if (!rng) return;
      const [r1, r2] = [Math.min(rng.r1, rng.r2), Math.max(rng.r1, rng.r2)], [c1, c2] = [Math.min(rng.c1, rng.c2), Math.max(rng.c1, rng.c2)];
      sheetEl.querySelectorAll(`textarea.cellta[data-sec="${rng.secId}"]`).forEach(ta => { const p = posOf(ta); if (p.r >= r1 && p.r <= r2 && p.c >= c1 && p.c <= c2) ta.closest('td').classList.add('in-range'); });
      const sec = secById(rng.secId);
      fxAddr.textContent = `${sec.key}!${F.colName(c1)}${r1 + 1}:${F.colName(c2)}${r2 + 1}`; fxIn.value = `${rangeCount()}칸 선택됨 · Ctrl+C 복사 · Ctrl+V 붙여넣기 · Delete 지우기`; fxIn.disabled = true;
    };
    const setRange = (a, b) => { rng = { secId: a.secId, r1: a.r, c1: a.c, r2: b.r, c2: b.c }; paintRange(); };
    const clearRange = () => { if (!rng) return; rng = null; paintRange(); };
    const gridLike = (t) => /\t/.test(t) || (/\n/.test(t.replace(/\r?\n$/, '')) && /\r?\n$/.test(t));
    const parseTSV = (t) => {
      const rows = []; let row = [], cur = '', q = false;
      t = t.replace(/\r\n/g, '\n').replace(/\n$/, '');
      for (let i = 0; i < t.length; i++) {
        const ch = t[i];
        if (q) { if (ch === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; continue; }
        if (ch === '"' && cur === '') { q = true; continue; }
        if (ch === '\t') { row.push(cur); cur = ''; continue; }
        if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; continue; }
        cur += ch;
      }
      row.push(cur); rows.push(row);
      return rows;
    };
    const commitCell = (row, c, v) => {
      const t = String(v).trim();
      if (c.formula && t === '=' + c.formula) { delete row.cells[c.id]; return; }
      if (t === '') delete row.cells[c.id];
      else if (t.startsWith('=')) row.cells[c.id] = t;
      else if (c.type === 'num' || c.formula) row.cells[c.id] = /^[-\d,.\s]+$/.test(t) ? U.num(t) : t;
      else if (c.type === 'date') row.cells[c.id] = t.replace(/-/g, '.');
      else row.cells[c.id] = String(v).replace(/\r\n/g, '\n');
    };
    const pasteGrid = (sec, r0, c0, text) => {
      if (rng && rng.secId === sec.id) { r0 = Math.min(rng.r1, rng.r2); c0 = Math.min(rng.c1, rng.c2); }
      const grid = parseTSV(text); let n = 0;
      grid.forEach((cols, i) => {
        const r = r0 + i; while (sec.rows.length <= r) sec.rows.push({ id: U.uid(), cells: {} });
        cols.forEach((v, j) => { const c = sec.columns[c0 + j]; if (!c) return; commitCell(sec.rows[r], c, v); n++; });
      });
      rng = null; changed(true); App.toast(`${n}칸에 붙여넣었습니다.`);
    };
    const copyRange = () => {
      if (!rng) return; const sec = secById(rng.secId); const out = [];
      for (let r = Math.min(rng.r1, rng.r2); r <= Math.max(rng.r1, rng.r2); r++) {
        const cols = [];
        for (let c = Math.min(rng.c1, rng.c2); c <= Math.max(rng.c1, rng.c2); c++) { const v = res.cellVal(sec, r, c); let sv = typeof v === 'number' ? (v ? String(v) : '') : String(v ?? ''); if (/[\t\n"]/.test(sv)) sv = '"' + sv.replace(/"/g, '""') + '"'; cols.push(sv); }
        out.push(cols.join('\t'));
      }
      const txt = out.join('\r\n') + '\r\n';
      window.api.clipWrite ? window.api.clipWrite(txt) : navigator.clipboard.writeText(txt);
      App.toast(`${rangeCount()}칸을 복사했습니다.`);
    };
    const clearCells = () => {
      if (!rng) return; const sec = secById(rng.secId);
      for (let r = Math.min(rng.r1, rng.r2); r <= Math.max(rng.r1, rng.r2); r++) for (let c = Math.min(rng.c1, rng.c2); c <= Math.max(rng.c1, rng.c2); c++) { const row = sec.rows[r], col = sec.columns[c]; if (row && col) delete row.cells[col.id]; }
      rng = null; changed(true);
    };
    sheetEl.addEventListener('mousedown', (e) => {
      const ta = e.target.closest('textarea.cellta[data-sec]');
      if (!ta) { if (!e.target.closest('.rowdel')) clearRange(); return; }
      if (e.button !== 0) return;
      const p = posOf(ta);
      if (e.shiftKey && st.sel && st.sel.pos && st.sel.pos.sec.id === p.secId) { e.preventDefault(); const a = { secId: p.secId, r: st.sel.pos.r, c: st.sel.pos.c }; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); setRange(a, p); return; }
      clearRange(); dragFrom = p;
    });
    if (S._mu) document.removeEventListener('mouseup', S._mu); S._mu = () => { dragFrom = null; }; document.addEventListener('mouseup', S._mu);
    sheetEl.addEventListener('mouseover', (e) => {
      if (!dragFrom || !(e.buttons & 1)) return;
      const ta = e.target.closest('textarea.cellta[data-sec]'); if (!ta) return;
      const p = posOf(ta); if (p.secId !== dragFrom.secId) return;
      if (p.r === dragFrom.r && p.c === dragFrom.c && !rng) return;
      if (document.activeElement && document.activeElement.classList.contains('cellta')) document.activeElement.blur();
      const sel = window.getSelection(); if (sel) sel.removeAllRanges();
      setRange(dragFrom, p);
    });
    S._keys = (e) => {
      const kk = (e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (kk === 'z' || kk === 'y')) {
        const ae = document.activeElement; const pk = peekEl();
        if (ae && ae !== document.body && !pk.contains(ae)) return;            // 다른 화면 입력 중이면 관여 안 함
        const isRedo = kk === 'y' || (kk === 'z' && e.shiftKey);
        if (ae && ae.classList && ae.classList.contains('cellta')) {
          if (!isRedo && ae.value !== (ae._before ?? ae.value)) return;         // 칸 안에서 글자 입력 중 → 글자 되돌리기(기본 동작)
          e.preventDefault(); ae.value = ae._before ?? ae.value; ae.blur();
        } else if (ae && /^(TEXTAREA|INPUT)$/.test(ae.tagName)) return;          // 날짜·작성자 등 일반 입력칸은 기본 동작
        else e.preventDefault();
        e.stopPropagation();
        if (isRedo) redo(); else undo();
        return;
      }
      if (!rng || (document.activeElement && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName))) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'c') { e.preventDefault(); copyRange(); }
      else if ((e.ctrlKey || e.metaKey) && k === 'v') { e.preventDefault(); (window.api.clipRead ? window.api.clipRead() : navigator.clipboard.readText()).then(t => { const sec = secById(rng.secId); pasteGrid(sec, 0, 0, t); }); }
      else if (k === 'delete' || k === 'backspace') { e.preventDefault(); clearCells(); }
      else if (k === 'escape') clearRange();
    };

    sheetEl.appendChild(labelEl(sh, 'formNo', 'div', { class: 'form-no' }));
    sheetEl.appendChild(labelEl(sh, 'title', 'h1'));

    /* 비율 유지 칸 너비 조절 (한 칸이 커지면 옆 칸이 줄어듦) */
    const pairResize = (table, getArr, saveArr) => {
      let w0 = null;
      App.gridResize(table, {
        scale: () => st.scale || 1,
        onStart: () => { w0 = [...table.querySelectorAll(':scope > colgroup > col')].map(c => c.getBoundingClientRect().width / (st.scale || 1)); },
        onCol: (idx, w, done) => {
          const cols = [...table.querySelectorAll(':scope > colgroup > col')];
          const ws = w0.slice(); const dx = w - w0[idx];
          if (idx + 1 < ws.length) { const nx = Math.max(24, w0[idx + 1] - dx); ws[idx] = w0[idx] + (w0[idx + 1] - nx); ws[idx + 1] = nx; } else ws[idx] = Math.max(24, w);
          const sum = ws.reduce((a, b) => a + b, 0);
          cols.forEach((c, i) => { c.style.width = (ws[i] / sum * 100) + '%'; });
          if (done) saveArr(ws.map(x => Math.round(x)));
        },
        onRow: (tr, hh, done) => { tr.querySelectorAll(':scope > td, :scope > th').forEach(td => { td.style.height = hh + 'px'; }); if (done) { const f = tr._saveH; if (f) f(Math.round(hh)); } },
        minH: 20,
      });
      const ws = getArr();
      if (ws) { const cols = [...table.querySelectorAll(':scope > colgroup > col')]; const sum = ws.reduce((a, b) => a + b, 0); cols.forEach((c, i) => { if (ws[i]) c.style.width = (ws[i] / sum * 100) + '%'; }); }
    };
    const setRowH = (tr, hh, save) => { if (hh) tr.querySelectorAll(':scope > td, :scope > th').forEach(td => { td.style.height = hh + 'px'; }); tr._saveH = save; };

    /* 머리 칸 */
    const outer = h('div', { class: 'outer' });
    sh.fieldRows.forEach((fr, ri) => {
      const tbl = h('table', null);
      const n = fr.length;
      tbl.appendChild(h('colgroup', null, fr.flatMap(() => [h('col', { style: `width:${n === 1 ? 16 : 42 / n}%` }), h('col', { style: `width:${n === 1 ? 84 : 58 / n}%` })])));
      const tr = h('tr', { 'data-pk': 'f:' + ri });
      fr.forEach((f, fi) => {
        tr.appendChild(h('td', { class: 'lbl' }, labelEl(f, 'label', 'div', {}, 'l:' + f.id),
          L ? h('div', { class: 'layout-ctl', style: 'gap:2px;justify-content:center;margin-top:2px' },
            h('button', { class: 'mini', onclick: (e) => fieldMenu(e.currentTarget, f, fr, fi) }, '설정'),
            h('button', { class: 'mini', onclick: () => { fr.splice(fi + 1, 0, { id: U.uid(), key: '항목' + Math.floor(Math.random() * 900 + 100), label: '새 항목', type: 'text', formula: '', value: '' }); delete sh.fieldW[ri]; changed(true); } }, '+칸')) : null));
        const vtd = h('td', { class: f.formula ? 'linked' : '' });
        vtd.appendChild(valueCell({
          key: f.id, addr: f.key, styleKey: 'f:' + f.id, isNum: f.type === 'num', align: f.type === 'text' ? 'left' : null, errKey: 'f:' + f.id,
          getRaw: () => f.formula ? '=' + f.formula : (f.type === 'num' ? (f.value ? String(f.value) : '') : (f.value || '')),
          commit: (v) => { const t = String(v).trim(); if (t.startsWith('=')) { if (!f.defFormula && f.formula) f.defFormula = f.formula; f.formula = t.slice(1); } else { if (f.formula && !f.defFormula) f.defFormula = f.formula; f.formula = ''; f.value = f.type === 'num' ? (t === '' ? '' : U.num(t)) : t; } },
          display: (rs) => { const v = rs.fields[f.key]; return f.type === 'num' ? U.won(v) : String(v ?? ''); },
          isCalc: () => !!f.formula,
        }));
        if (f.defFormula && !f.formula) vtd.appendChild(h('span', { class: 'restore', title: `원래 계산식으로 되돌리기 (=${f.defFormula})`, onclick: () => { f.formula = f.defFormula; changed(true); } }, '↺'));
        tr.appendChild(vtd);
      });
      setRowH(tr, sh.fieldH[ri], (hh) => { sh.fieldH[ri] = hh; saveH(); });
      tbl.appendChild(tr);
      if (ri > 0) tbl.style.marginTop = '-1px';
      pairResize(tbl, () => sh.fieldW[ri], (ws) => { sh.fieldW[ri] = ws; saveH(); });
      outer.appendChild(tbl);
    });
    if (L) outer.appendChild(h('div', { class: 'layout-ctl', style: 'padding:4px' }, h('button', { class: 'mini', onclick: () => { sh.fieldRows.push([{ id: U.uid(), key: '항목' + Math.floor(Math.random() * 900 + 100), label: '새 항목', type: 'text', formula: '', value: '' }]); changed(true); } }, '+줄 (머리 칸 줄 추가)')));

    /* 표 */
    sh.sections.forEach((sec, si) => {
      const tbl = h('table', { style: 'margin-top:-1px' });
      const n = sec.columns.length;
      tbl.appendChild(h('colgroup', null, sec.columns.map(() => h('col', { style: `width:${100 / n}%` }))));
      tbl.appendChild(h('tr', { 'data-pk': sec.id + ':t' }, h('td', { colspan: n, class: 'sec-h' }, labelEl(sec, 'title', 'span'), h('span', { class: 'unit' }, sec.unit),
        sh.showAddr ? h('span', { class: 'addr sec-name', title: '다른 표에서 이 표를 부를 때 쓰는 이름 (예: ' + sec.key + '!C3)' }, sec.key) : null,
        L ? h('span', { class: 'layout-ctl', style: 'position:absolute;left:8px;top:50%;transform:translateY(-50%);gap:2px' },
          h('button', { class: 'mini', onclick: (e) => sectionMenu(e.currentTarget, sec, si) }, '표 설정'),
          h('button', { class: 'mini', onclick: () => { sec.columns.push({ id: U.uid(), key: '열' + (sec.columns.length + 1), label: '새 열', type: 'text', formula: '' }); delete sec.colW; changed(true); } }, '+열')) : null)));
      const htr = h('tr', { 'data-pk': sec.id + ':h' }, sec.columns.map((c, ci) => h('th', { class: 'lbl hd', title: L ? '눌러서 열 설정' : (c.formula ? '열 계산식: =' + c.formula : ''), onclick: L ? (e) => columnMenu(e.currentTarget, sec, c, ci) : null },
        sh.showAddr ? h('span', { class: 'addr col-letter' }, F.colName(ci)) : null,
        labelEl(c, 'label', 'div', {}, 'h:' + c.id), c.formula && L ? h('div', { style: 'font-size:10px;color:#1d4ed8' }, '= ' + c.formula) : null)));
      setRowH(htr, sec.headH, (hh) => { sec.headH = hh; saveH(); });
      tbl.appendChild(htr);
      sec.rows.forEach((row, rwi) => {
        const tr = h('tr', { 'data-pk': sec.id + ':' + rwi });
        sec.columns.forEach((c, ci) => {
          const td = h('td');
          if (ci === 0 && sh.showAddr) td.appendChild(h('span', { class: 'addr row-num' }, rwi + 1));
          const addr = `${sec.key}!${F.colName(ci)}${rwi + 1}`;
          td.appendChild(valueCell({
            key: row.id + c.id, addr, styleKey: 'c:' + row.id + ':' + c.id, isNum: c.type === 'num' || !!c.formula, errKey: row.id + ':' + c.id, pos: { sec, r: rwi, c: ci },
            getRaw: () => { const raw = row.cells[c.id]; if (raw === undefined || raw === '' || raw === null) return c.formula ? '=' + c.formula : ''; return typeof raw === 'number' ? String(raw) : String(raw); },
            commit: (v) => commitCell(row, c, v),
            display: (rs) => { const v = rs.cellVal(sec, rwi, ci); if (typeof v === 'number') return v ? U.won(v) : ''; return String(v ?? ''); },
            isCalc: () => { const raw = row.cells[c.id]; return (typeof raw === 'string' && raw.startsWith('=')) || ((raw === undefined || raw === '') && !!c.formula); },
          }));
          if (c.type === 'date') td.lastChild.addEventListener('dblclick', (e) => App.datePicker(e.target, '', (d) => { if (d) { row.cells[c.id] = d.replace(/-/g, '.'); changed(); } }));
          if (ci === n - 1) td.appendChild(h('button', { class: 'rowdel', title: '줄 삭제', html: App.icon('x', 'xs'), onclick: () => { sec.rows.splice(rwi, 1); changed(true); } }));
          tr.appendChild(td);
        });
        setRowH(tr, row.h, (hh) => { row.h = hh; saveH(); });
        tbl.appendChild(tr);
      });
      if (sec.subtotal) {
        sec.subOverride = sec.subOverride || {};
        const st_ = h('tr', { 'data-pk': sec.id + ':s' }, sec.columns.map((c, ci) => {
          if (ci === 0) return h('td', { class: 'lbl', style: 'letter-spacing:.5em' }, '소 계');
          if (c.type === 'num' || c.formula) {
            const inp = h('input', { class: 'cellval calc sub-in', title: '소계 (줄을 추가하면 자동으로 포함됩니다. 직접 입력하면 그 값으로 고정되고, 지우면 다시 자동 합계로 돌아갑니다)' });
            cells.push({ inp, show: (rs) => { if (document.activeElement === inp) return; const ov = sec.subOverride[c.id]; const manual = ov !== undefined && ov !== '' && ov !== null; const v = manual ? U.num(ov) : rs.rawColSum(sec, ci); inp.value = v ? U.won(v) : ''; inp.classList.toggle('sub-manual', manual); } });
            inp.addEventListener('focus', () => { const ov = sec.subOverride[c.id]; inp.value = String((ov !== undefined && ov !== '') ? U.num(ov) : (res.rawColSum(sec, ci) || '')); setTimeout(() => inp.select(), 0); });
            inp.addEventListener('blur', () => { const t = inp.value.trim(); const auto = res.rawColSum(sec, ci); if (t === '' || U.num(t) === auto) { delete sec.subOverride[c.id]; } else { sec.subOverride[c.id] = U.num(t); } changed(); });
            inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
            return h('td', null, inp);
          }
          return h('td');
        }));
        tbl.appendChild(st_);
      }
      pairResize(tbl, () => sec.colW && sec.columns.map(c => sec.colW[c.id] || 100), (ws) => { sec.colW = Object.fromEntries(sec.columns.map((c, i) => [c.id, ws[i]])); saveH(); });
      outer.appendChild(tbl);
      outer.appendChild(h('div', { class: 'add-line' }, h('button', { class: 'mini', onclick: () => { sec.rows.push({ id: U.uid(), cells: {} }); changed(true); } }, '+줄')));
    });
    sheetEl.appendChild(outer);
    if (L) sheetEl.appendChild(h('div', { class: 'layout-ctl', style: 'margin-top:6px' }, h('button', { class: 'mini', onclick: () => { sh.sections.push({ id: U.uid(), key: '표' + (sh.sections.length + 1), title: '새 표', unit: '(단위: 원)', role: 'plan', subtotal: false, columns: [{ id: U.uid(), key: '항목', label: '항목', type: 'text', formula: '' }, { id: U.uid(), key: '금액', label: '금액', type: 'num', formula: '' }], rows: [{ id: U.uid(), cells: {} }, { id: U.uid(), cells: {} }] }); changed(true); } }, '+ 표 추가')));
    // 하단 블록 설정 (레이아웃 모드에서 ⚙ 조정)
    const fcfg = (k) => ({ ...S.FOOT_DEF[k], ...(sh.foot[k] || {}) });
    const footStyle = (el, k) => { const c = fcfg(k); el.style.textAlign = c.al; el.style.marginTop = c.mt + 'px'; el.style.fontSize = c.fs + 'px'; if (c.hide) { if (L) el.style.opacity = '.35'; else el.style.display = 'none'; } };
    const footCtl = (k, name) => {
      if (!L) return null;
      const b = h('button', { class: 'mini foot-adj', title: name + ' 위치·크기 조정' }, '⚙ ' + name);
      b.onclick = () => {
        const c = fcfg(k); const set = (patch) => { sh.foot[k] = { ...(sh.foot[k] || {}), ...patch }; changed(true); };
        const num = (label, val, step, min, max, key) => h('div', { class: 'row', style: 'gap:6px;align-items:center;margin:4px 0' }, h('span', { class: 'small', style: 'width:62px' }, label),
          h('button', { class: 'btn ghost xs', onclick: () => set({ [key]: Math.max(min, val - step) }) }, '−'), h('b', { class: 'small', style: 'min-width:30px;text-align:center' }, val), h('button', { class: 'btn ghost xs', onclick: () => set({ [key]: Math.min(max, val + step) }) }, '+'));
        App.pop(b, h('div', { style: 'padding:6px 8px;min-width:220px' }, h('div', { class: 'pop-label' }, name),
          h('div', { class: 'row', style: 'gap:4px;margin:4px 0' }, [['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']].map(([v, t]) => h('button', { class: 'btn xs' + (c.al === v ? ' primary' : ''), onclick: () => set({ al: v }) }, t))),
          num('위 간격', c.mt, 4, 0, 200, 'mt'), num('글자 크기', c.fs, 1, 8, 32, 'fs'),
          h('label', { class: 'pop-item' }, h('input', { type: 'checkbox', checked: c.hide ? null : 'checked', onchange: (e) => set({ hide: !e.target.checked }) }), '출력에 표시'),
          h('label', { class: 'pop-item' }, h('input', { type: 'checkbox', checked: isPB('foot:' + k) ? 'checked' : null, onchange: (e) => { App.closePop && App.closePop(); togglePB('foot:' + k, e.target.checked); } }), '이 항목부터 다음 쪽으로'),
          h('div', { class: 'pop-item', onclick: () => { delete sh.foot[k]; changed(true); } }, App.ic('refresh', 'sm'), '기본값으로')));
      };
      return b;
    };
    const noteEl = labelEl(sh, 'note', 'div', { class: 'foot', 'data-pk': 'foot:note' }); footStyle(noteEl, 'note');
    if (L) noteEl.appendChild(footCtl('note', '주석'));
    sheetEl.appendChild(noteEl);
    const dateIn = h('input', { class: 'date-line', value: sh.dateLine || '', placeholder: '20    년     월     일', oninput: (e) => { sh.dateLine = e.target.value; saveH(); } });
    const dateBlk = h('div', { class: 'sign-date', 'data-pk': 'foot:date' }, h('span', { class: 'date-wrap' }, dateIn,
      h('button', { class: 'mini date-today', title: '오늘 날짜 넣기', onclick: () => { const d = new Date(); sh.dateLine = `${d.getFullYear()}년  ${d.getMonth() + 1}월  ${d.getDate()}일`; dateIn.value = sh.dateLine; saveH(); } }, '오늘')), footCtl('date', '날짜'));
    footStyle(dateBlk, 'date'); dateIn.style.fontSize = 'inherit';
    const signer = h('input', { class: 'signer', value: sh.signer || '', oninput: (e) => { sh.signer = e.target.value; saveH(); } });
    const whoBlk = h('div', { class: 'sign-who', 'data-pk': 'foot:who' }, L ? h('input', { class: 'lbl-edit who-lbl', value: sh.signerLabel ?? '작 성 자', style: 'width:120px;display:inline-block', oninput: (e) => { sh.signerLabel = e.target.value; saveH(); } }) : (sh.signerLabel ?? '작 성 자') + ' ', signer, h('span', { class: 'in-sign' }, '(인)'), footCtl('who', '작성자'));
    footStyle(whoBlk, 'who');
    const sign = h('div', { class: 'sign' }, dateBlk, whoBlk);
    sheetEl.appendChild(sign);
    const pageInfo = h('span', { class: 'pg-info' });
    const a4wrap = h('div', { class: 'a4-wrap' }, sheetEl);
    body.appendChild(h('div', { class: 'a4-bar' }, h('span', { class: 'muted small' }, 'A4 실제 크기 · 화면과 출력이 같습니다'), pageInfo));
    body.appendChild(a4wrap);
    // 패널이 A4보다 좁으면 레이아웃은 그대로 두고 화면만 축소
    const fit = () => {
      const avail = body.clientWidth - 40; const k = Math.min(1, avail / S.PAGE_W); st.scale = k;
      sheetEl.style.transform = k < 1 ? `scale(${k})` : ''; sheetEl.style.transformOrigin = 'top left';
      a4wrap.style.width = (S.PAGE_W * k) + 'px'; a4wrap.style.height = (sheetEl.offsetHeight * k) + 'px';
    };
    // 쪽 나누기: 표의 줄 단위로 A4 한 쪽(내용 높이 269mm)을 넘는 지점에서 다음 쪽으로 — 출력 때도 같은 곳에서 나눔
    const paginate = () => {
      sheetEl.querySelectorAll('.pg-mark').forEach(n => n.remove());
      sheetEl.querySelectorAll('[data-pb]').forEach(n => n.removeAttribute('data-pb'));
      const k = st.scale || 1, top0 = sheetEl.getBoundingClientRect().top, pad = S.MARGIN_MM * MM;
      const units = [...sheetEl.querySelectorAll('.form-no, h1, .outer > table > tr, .outer > table > tbody > tr, .outer > .layout-ctl, .add-line, .foot, .sign-date, .sign-who')];
      let shift = 0, pageStart = pad, firstOnPage = 0; const breaks = []; const manual = new Set();
      const rel = (el) => { const b = el.getBoundingClientRect(); return { t: (b.top - top0) / k - shift, b: (b.bottom - top0) / k - shift, h: b.height / k }; };
      const isHead = (el) => el.tagName === 'TR' && !!el.querySelector('.sec-h, th.hd');
      const vis = [];
      units.forEach((el, i) => {
        if (el.classList.contains('add-line') || el.classList.contains('layout-ctl')) { shift += el.getBoundingClientRect().height / k; return; }   // 화면 전용 요소
        if (getComputedStyle(el).display === 'none') return;
        const p_ = rel(el); vis.push(el);
        if (el.dataset.pk && isPB(el.dataset.pk) && i > firstOnPage) { breaks.push(el); manual.add(el); pageStart = p_.t; firstOnPage = i; return; }   // 사용자 지정
        if (p_.b - pageStart > S.PAGE_H + 0.5 && i > firstOnPage) {
          let j = i;   // 표 제목·머리글 줄이 앞 쪽 끝에 홀로 남지 않게 함께 넘김
          while (j - 1 > firstOnPage && isHead(units[j - 1]) && units[j - 1].parentElement === el.parentElement) j--;
          breaks.push(units[j]); pageStart = rel(units[j]).t; firstOnPage = j;
        }
      });
      breaks.forEach((el, n) => {
        el.setAttribute('data-pb', '1');
        const y = (el.getBoundingClientRect().top - top0) / k; const man = manual.has(el);
        const prev = vis[vis.indexOf(el) - 1];
        const lab = h('span', { title: '눌러서 쪽 나누는 위치 조정' }, `${man ? '직접 지정 · ' : ''}${n + 1}쪽 끝 · ${n + 2}쪽 시작 ▾`);
        lab.onclick = (ev) => App.menu(ev.currentTarget, [
          prev && prev.dataset.pk ? { text: '한 줄 위에서 나누기', icon: 'arrowUp', onClick: () => { const set = new Set(sh.pageBreaks); if (el.dataset.pk) set.delete(el.dataset.pk); set.add(prev.dataset.pk); sh.pageBreaks = [...set]; changed(true); } } : null,
          man && el.dataset.pk ? { text: '이 쪽 나누기 해제 (자동으로)', icon: 'x', onClick: () => togglePB(el.dataset.pk, false) } : null,
          { label: '※ 한 쪽에 다 들어가지 않으면 자동으로 다시 나뉩니다' },
        ].filter(Boolean));
        sheetEl.appendChild(h('div', { class: 'pg-mark' + (man ? ' manual' : ''), style: `top:${y}px` }, lab));
      });
      pageInfo.textContent = `총 ${breaks.length + 1}쪽`; pageInfo.classList.toggle('multi', breaks.length > 0);
      st.pages = breaks.length + 1;
    };
    const relayout = () => { fit(); paginate(); fit(); };
    if (S._ro) S._ro.disconnect();
    S._ro = new ResizeObserver(() => requestAnimationFrame(relayout)); S._ro.observe(body); S._ro.observe(sheetEl);
    body.appendChild(h('div', { class: 'muted small', style: 'margin-top:12px;line-height:1.8' },
      '· 칸을 누르면 위 입력줄(fx)에 값 또는 계산식이 보입니다. =B1+B2, =C1-C2, =SUM(C1:C4), =기지출!C3, =기지출총액 처럼 엑셀과 같이 쓸 수 있어요.', h('br'),
      '· 파란 글씨는 계산식 칸입니다. 계산식 칸에 숫자를 직접 넣으면 그 값이 쓰이고, 지우면 원래 계산식으로 돌아갑니다.', h('br'),
      '· 칸 경계(세로선)를 끌면 열 너비, 아래쪽 선을 끌면 줄 높이가 바뀝니다. 결의일자 칸은 두 번 누르면 달력이 열립니다.', h('br'), '· Enter = 아래 칸, Shift+Enter = 위 칸, Tab = 옆 칸, Alt+Enter = 칸 안에서 줄바꿈. Ctrl+Z / Ctrl+Y 로 칸 조작까지 되돌리거나 다시 실행합니다.', h('br'), '· 빨간 점선은 쪽이 나뉘는 위치입니다. 인쇄·PDF도 같은 곳에서 나뉩니다.'));
    p.appendChild(body);
    body.scrollTop = scroll;
    sheetEl.addEventListener('mousedown', (e) => { if (!e.target.closest('input, [data-sk], button, textarea')) select(null); });
    recompute(); cells.forEach(c => c.show(res)); applyFonts(); select(null);
    requestAnimationFrame(() => { applyFonts(); cells.forEach(c => c.show(res)); relayout(); });

    /* ───── 도우미 · 설정 메뉴 ───── */
    function helper(anchor) {
      const items = [];
      items.push({ t: '예산', d: '이 사업의 예산 (세부현황)' }, { t: '집행금액', d: '세부현황에 직접 입력한 집행금액' });
      sh.fieldRows.flat().forEach(x => items.push({ t: x.key, d: '머리 칸: ' + x.label.replace(/\n/g, ' ') }));
      sh.sections.forEach(s => { items.push({ t: `SUM(${s.key}!C1:C${s.rows.length})`, d: `'${s.title.replace(/\s/g, '')}' 표 C열 합계 (예시)` }); s.columns.filter(c => c.type === 'num' || c.formula).forEach(c => items.push({ t: `${s.key}.${c.key}`, d: `${s.title.replace(/\s/g, '')} › ${c.label.replace(/\n/g, '')} 합계` })); });
      ['SUM()', 'AVERAGE()', 'MIN()', 'MAX()', 'ROUND(값,0)', 'ROUNDDOWN(값,-1)', 'ABS()'].forEach(fn => items.push({ t: fn, d: '함수' }));
      const box = h('div', { style: 'width:360px' }, h('div', { class: 'pop-label' }, '눌러서 입력줄에 넣기 (선택한 칸이 있어야 합니다)'),
        h('div', { style: 'max-height:320px;overflow:auto' }, items.map(it => h('div', { class: 'pop-item', onclick: () => { if (!st.sel || !st.sel.commit) { App.toast('먼저 값을 넣을 칸을 선택하세요.', 'info'); return; } let v = fxIn.value || '='; if (!v.startsWith('=')) v = '='; if (v.length > 1 && !/[+\-*/(,=]$/.test(v)) v += '+'; fxIn.value = v + it.t; fxIn.focus(); } }, h('b', { class: 'small' }, it.t), h('span', { class: 'muted small', style: 'margin-left:auto;overflow:hidden;text-overflow:ellipsis' }, it.d)))));
      App.pop(anchor, box, { align: 'right' });
    }
    function fieldMenu(anchor, f, fr, fi) {
      const key = h('input', { class: 'input sm', value: f.key });
      const type = h('select', { class: 'select sm' }, h('option', { value: 'text', selected: f.type === 'text' }, '글자'), h('option', { value: 'num', selected: f.type === 'num' }, '금액(숫자)'));
      const box = h('div', { style: 'width:260px;padding:6px' },
        h('div', { class: 'pop-label' }, '계산식에서 부를 이름'), key, h('div', { class: 'pop-label' }, '형식'), type,
        h('div', { class: 'row', style: 'margin-top:8px' },
          h('button', { class: 'btn sm danger', onclick: () => { fr.splice(fi, 1); const ri = sh.fieldRows.indexOf(fr); delete sh.fieldW[ri]; if (!fr.length) sh.fieldRows.splice(ri, 1); q._close(); changed(true); } }, '칸 삭제'),
          h('span', { class: 'grow' }),
          h('button', { class: 'btn sm primary', onclick: () => { const nk = key.value.trim().replace(/[\s+\-*/().!:,]/g, ''); if (nk && nk !== f.key) { renameKey(f.key, nk); f.key = nk; } f.type = type.value; q._close(); changed(true); } }, '적용')));
      const q = App.pop(anchor, box);
    }
    function renameKey(oldK, newK) {
      const re = new RegExp(`(^|[^A-Za-z0-9가-힣_.!])${oldK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^A-Za-z0-9가-힣_.!])`, 'g');
      sh.fieldRows.flat().forEach(x => { if (x.formula) x.formula = x.formula.replace(re, `$1${newK}`); });
      if (sh.execField === oldK) sh.execField = newK;
    }
    function columnMenu(anchor, sec, c, ci) {
      const label = h('textarea', { class: 'textarea', rows: 3, style: 'min-height:60px' }); label.value = c.label;
      const key = h('input', { class: 'input sm', value: c.key });
      const type = h('select', { class: 'select sm' }, [['text', '글자'], ['num', '금액(숫자)'], ['date', '날짜']].map(([v, l]) => h('option', { value: v, selected: c.type === v }, l)));
      const formula = h('input', { class: 'input sm', value: c.formula || '', placeholder: '예) 지출예정액-(기지출액+금회지출액)' });
      const box = h('div', { style: 'width:320px;padding:6px' },
        h('div', { class: 'pop-label' }, '열 이름 (줄바꿈 가능)'), label,
        h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'pop-label' }, '부를 이름'), key), h('div', { style: 'width:110px' }, h('div', { class: 'pop-label' }, '형식'), type)),
        h('div', { class: 'pop-label' }, '열 전체 계산식 (같은 줄의 다른 열 이름: ' + sec.columns.filter(x => x !== c).map(x => x.key).join(', ') + ')'), formula,
        h('div', { class: 'row', style: 'margin-top:8px' },
          h('button', { class: 'btn xs', onclick: () => { if (ci > 0) { [sec.columns[ci - 1], sec.columns[ci]] = [sec.columns[ci], sec.columns[ci - 1]]; q._close(); changed(true); } } }, '◀'),
          h('button', { class: 'btn xs', onclick: () => { if (ci < sec.columns.length - 1) { [sec.columns[ci + 1], sec.columns[ci]] = [sec.columns[ci], sec.columns[ci + 1]]; q._close(); changed(true); } } }, '▶'),
          h('button', { class: 'btn xs danger', onclick: () => { if (sec.columns.length <= 1) return; sec.columns.splice(ci, 1); delete sec.colW; q._close(); changed(true); } }, '열 삭제'),
          h('span', { class: 'grow' }),
          h('button', { class: 'btn sm primary', onclick: () => {
            c.label = label.value; const nk = key.value.trim().replace(/[\s+\-*/().!:,]/g, '');
            if (nk && nk !== c.key) { const re = new RegExp(`(^|[^A-Za-z0-9가-힣_])${c.key}(?=$|[^A-Za-z0-9가-힣_])`, 'g'); sec.columns.forEach(x => { if (x.formula) x.formula = x.formula.replace(re, `$1${nk}`); }); sh.fieldRows.flat().forEach(x => { if (x.formula) x.formula = x.formula.split(`${sec.key}.${c.key}`).join(`${sec.key}.${nk}`); }); if (sec.dateKey === c.key) sec.dateKey = nk; if (sec.amountKey === c.key) sec.amountKey = nk; c.key = nk; }
            c.type = type.value; c.formula = formula.value.trim().replace(/^=/, ''); q._close(); changed(true);
          } }, '적용')));
      const q = App.pop(anchor, box);
    }
    function sectionMenu(anchor, sec, si) {
      const key = h('input', { class: 'input sm', value: sec.key });
      const unit = h('input', { class: 'input sm', value: sec.unit });
      const sub = h('input', { type: 'checkbox', checked: !!sec.subtotal });
      const spent = h('input', { type: 'checkbox', checked: sec.role === 'spent' });
      const box = h('div', { style: 'width:300px;padding:6px' },
        h('div', { class: 'pop-label' }, '계산식에서 부를 표 이름'), key, h('div', { class: 'pop-label' }, '단위 표시'), unit,
        h('label', { class: 'pop-item' }, sub, '맨 아래 소계 줄 표시'),
        h('label', { class: 'pop-item' }, spent, '월별 집행 그래프에 집계 (날짜·금액 열 사용)'),
        h('div', { class: 'row', style: 'margin-top:8px' },
          h('button', { class: 'btn xs', onclick: () => { if (si > 0) { [sh.sections[si - 1], sh.sections[si]] = [sh.sections[si], sh.sections[si - 1]]; q._close(); changed(true); } } }, '위로'),
          h('button', { class: 'btn xs', onclick: () => { if (si < sh.sections.length - 1) { [sh.sections[si + 1], sh.sections[si]] = [sh.sections[si], sh.sections[si + 1]]; q._close(); changed(true); } } }, '아래로'),
          h('button', { class: 'btn xs danger', onclick: async () => { q._close(); if (await App.confirm('이 표를 삭제할까요?', { danger: true, ok: '삭제' })) { sh.sections.splice(si, 1); changed(true); } } }, '표 삭제'),
          h('span', { class: 'grow' }),
          h('button', { class: 'btn sm primary', onclick: () => {
            const nk = key.value.trim().replace(/[\s+\-*/().!:,]/g, '');
            if (nk && nk !== sec.key) {
              sh.fieldRows.flat().forEach(x => { if (x.formula) x.formula = x.formula.split(`${sec.key}.`).join(`${nk}.`).split(`${sec.key}!`).join(`${nk}!`); });
              sh.sections.forEach(s2 => s2.rows.forEach(rw => { for (const [k, v] of Object.entries(rw.cells)) if (typeof v === 'string' && v.startsWith('=')) rw.cells[k] = v.split(`${sec.key}!`).join(`${nk}!`).split(`${sec.key}.`).join(`${nk}.`); }));
              sec.key = nk;
            }
            sec.unit = unit.value; sec.subtotal = sub.checked; sec.role = spent.checked ? 'spent' : 'plan';
            if (sec.role === 'spent') { sec.dateKey = sec.dateKey || (sec.columns.find(c => c.type === 'date') || {}).key; sec.amountKey = sec.amountKey || (sec.columns.find(c => c.type === 'num') || {}).key; }
            q._close(); changed(true);
          } }, '적용')));
      const q = App.pop(anchor, box);
    }

    /* ───── 미리보기 / PDF / 인쇄 ───── */
    function buildPrint() {
      refresh(); relayout();
      const clone = sheetEl.cloneNode(true);
      clone.classList.remove('layout', 'addr-on', 'edit'); clone.classList.add('print');
      clone.style.transform = ''; clone.style.transformOrigin = '';
      clone.querySelectorAll('.layout-ctl, .rowdel, .addr, .restore, .add-line, button, .pg-mark').forEach(n => n.remove());
      clone.querySelectorAll('td.in-range').forEach(n => n.classList.remove('in-range'));
      const srcIns = [...sheetEl.querySelectorAll('input, textarea')];
      clone.querySelectorAll('input, textarea').forEach((n, i) => {
        const src = srcIns[i]; const val = src ? src.value : n.value;
        const keep = ['cellta', 'one', 'num', 'left', 'calc', 'err', 'sub-in', 'date-line', 'signer'].filter(c => n.classList.contains(c));
        const d = document.createElement(n.classList.contains('date-line') || n.classList.contains('signer') || n.classList.contains('who-lbl') ? 'span' : 'div');
        d.className = keep.join(' ');
        d.textContent = val;
        if (src) { if (src.style.fontSize) d.style.fontSize = src.style.fontSize; if (src.style.textAlign) d.style.textAlign = src.style.textAlign; }
        if (n.classList.contains('lbl-edit') && !n.classList.contains('who-lbl')) d.style.whiteSpace = 'pre-wrap';
        n.replaceWith(d);
      });
      const css = S.CSS + `\nbody{margin:0;background:#fff} @page{size:A4;margin:${S.MARGIN_MM}mm}`;
      return { bodyHtml: clone.outerHTML, css, fileName: `예산집행현황_${App.Budget.bizName(r).slice(0, 30).replace(/[\\/:*?"<>|]/g, '_')}` };
    }
    function printSheet(pdf) {
      const { bodyHtml, css, fileName } = buildPrint();
      window.api.print({ html: App.printDoc(sh.title || '예산집행현황', bodyHtml, css), pdf, fileName, marginMM: S.MARGIN_MM }).then(rs => { if (rs && rs.ok && pdf) App.toast('PDF 저장이 완료되었습니다.'); });
    }
    async function previewSheet() {
      const { bodyHtml, css, fileName } = buildPrint();
      if (window.api.printPdfData && App.PDF && App.PDF.open) {
        const rs = await window.api.printPdfData({ html: App.printDoc(sh.title || '예산집행현황', bodyHtml, css), marginMM: S.MARGIN_MM });
        if (rs && rs.ok) { App.PDF.open({ data: rs.base64 }, `인쇄 미리보기 — ${fileName} (${st.pages || 1}쪽)`); return; }
      }
      const frame = h('div', { class: 'sheet-preview' });
      frame.innerHTML = `<style>${css} .sheet-preview-inner{background:#fff;color:#111;padding:28px 30px;box-shadow:0 2px 14px rgba(0,0,0,.12);margin:0 auto;max-width:900px}</style><div class="sheet-preview-inner">${bodyHtml}</div>`;
      const m = App.modal({ title: '인쇄 미리보기', width: 1000, body: frame,
        foot: [h('button', { class: 'btn', onclick: () => m.close() }, '닫기'),
          h('button', { class: 'btn', onclick: () => { m.close(); printSheet(true); } }, App.ic('pdf', 'sm'), 'PDF로 저장'),
          h('button', { class: 'btn primary', onclick: () => { m.close(); printSheet(false); } }, App.ic('print', 'sm'), '인쇄')] });
    }

    /* ───── 엑셀 파일 올리기 (수정본 반영) ───── */
    async function importXlsx() {
      const ok = await App.confirm('엑셀 파일을 올리면 이 예산집행현황의 내용이\n올린 엑셀 파일의 내용으로 바뀌고, 지금 작성된 내용은 삭제됩니다.\n\n(바로 직전 내용은 [엑셀 ▾ › 올리기 전으로 되돌리기]로 한 번 복구할 수 있습니다)\n\n계속할까요?', { title: '⚠ 엑셀 파일 올리기', ok: '파일 선택', danger: true });
      if (!ok) return;
      const inp = h('input', { type: 'file', accept: '.xlsx' });
      inp.onchange = async () => {
        const file = inp.files[0]; if (!file) return;
        try {
          const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await file.arrayBuffer());
          const ws = wb.worksheets[0]; if (!ws) throw new Error('시트가 없습니다');
          const norm = (x) => String(x ?? '').replace(/\s+/g, '');
          const cv = (c) => { let v = c.value; if (v && typeof v === 'object') { if (v instanceof Date) v = `${v.getFullYear()}.${U.pad(v.getMonth() + 1)}.${U.pad(v.getDate())}`; else if ('result' in v) v = v.result; else if (v.richText) v = v.richText.map(t => t.text).join(''); else if ('text' in v) v = v.text; else v = ''; } return v ?? ''; };
          const rows = [];
          for (let rn = 1; rn <= ws.rowCount; rn++) { const row = ws.getRow(rn); const cells = []; for (let cn = 1; cn <= Math.max(ws.columnCount, row.cellCount); cn++) { const c = row.getCell(cn); if (c.isMerged && c.master && c.master.address !== c.address) continue; cells.push(cv(c)); } while (cells.length && String(cells[cells.length - 1]).trim() === '') cells.pop(); rows.push(cells); }
          const next = U.clone(sh);
          const res0 = S.compute(sh, App.Budget.ctx(r));
          let nF = 0, nC = 0;
          // 머리 칸
          next.fieldRows.flat().forEach(f => {
            for (const cells of rows) { const i = cells.findIndex(x => norm(x) === norm(f.label)); if (i < 0) continue; const v = cells[i + 1];
              if (f.formula) { const cur = res0.fields[f.key]; const same = f.type === 'num' ? U.num(v) === U.num(cur) : String(v) === String(cur); if (!same && String(v).trim() !== '') { f.defFormula = f.defFormula || f.formula; f.formula = ''; f.value = f.type === 'num' ? U.num(v) : String(v); nF++; } }
              else { f.value = f.type === 'num' ? (String(v).trim() === '' ? '' : U.num(v)) : String(v ?? ''); nF++; }
              break; }
          });
          // 표
          const titleRow = (sec) => rows.findIndex(cells => cells.length && norm(cells[0]) === norm(sec.title));
          next.sections.forEach((sec, si) => {
            const ti = titleRow(sec); if (ti < 0) return;
            const others = next.sections.filter(x => x !== sec).map(x => norm(x.title));
            const data = [];
            for (let ri = ti + 2; ri < rows.length; ri++) {
              const cells = rows[ri]; const first = norm(cells[0]);
              if (first === '소계' || others.includes(first) || /^주\)/.test(first) || /년.*월.*일/.test(first) || /작성자/.test(first)) break;
              data.push(cells);
            }
            // 마지막 표(소계 없음)는 내보내기 때 넣은 빈 줄 1개를 제외
            const isLast = si === next.sections.length - 1;
            if (isLast && !sec.subtotal && data.length && data[data.length - 1].every(x => String(x).trim() === '')) data.pop();
            const old = sec.rows;
            sec.rows = data.map((cells, i) => ({ id: (old[i] || {}).id || U.uid(), h: (old[i] || {}).h, cells: {} }));
            if (!sec.rows.length) sec.rows = old.map(o => ({ id: o.id, h: o.h, cells: {} }));
            data.forEach((cells, i) => sec.columns.forEach((c, ci) => {
              const v = cells[ci]; if (v === undefined || String(v).trim() === '') return;
              if (c.formula) return; // 계산 열은 아래에서 비교 후 반영
              sec.rows[i].cells[c.id] = c.type === 'num' ? (typeof v === 'number' ? v : U.num(v)) : c.type === 'date' ? String(v).replace(/-/g, '.') : String(v); nC++;
            }));
            sec._xl = data;
          });
          // 계산 열: 엑셀 값이 계산 결과와 다르면 그 값으로 덮어씀
          const res1 = S.compute(next, App.Budget.ctx(r));
          next.sections.forEach(sec => { (sec._xl || []).forEach((cells, i) => sec.columns.forEach((c, ci) => { if (!c.formula) return; const v = cells[ci]; if (v === undefined || String(v).trim() === '') return; if (U.num(v) !== U.num(res1.cellVal(sec, i, ci))) { sec.rows[i].cells[c.id] = U.num(v); nC++; } })); delete sec._xl; });
          rows.forEach(cells => { const t = cells.map(String).join(' ').trim(); if (/^주\)/.test(norm(cells[0]))) next.note = String(cells[0]); else if (/^20.*년.*월.*일/.test(t) && t.length < 30) next.dateLine = t; else if (/작\s*성\s*자/.test(t)) { const m = t.match(/작\s*성\s*자\s*(.*?)\s*\(인\)/); if (m) next.signer = m[1].trim(); } });
          r._sheetBackup = U.clone(sh); r.sheet = next;
          changed(true);
          App.toast(`엑셀 내용을 반영했습니다. (머리 칸 ${nF}개, 표 칸 ${nC}개)`);
        } catch (err) { App.toast('엑셀 파일을 읽지 못했습니다: ' + err.message, 'err'); }
      };
      inp.click();
    }

    /* ───── 엑셀(.xlsx) 내보내기 ───── */
    async function exportXlsx() {
      if (!window.ExcelJS) { App.toast('엑셀 모듈을 불러오지 못했습니다.', 'err'); return; }
      refresh();
      const gcd = (a, b) => b ? gcd(b, a % b) : a; const lcm = (a, b) => a / gcd(a, b) * b;
      const widthsNeeded = [...sh.fieldRows.map(fr => fr.length * 2), ...sh.sections.map(s => s.columns.length)];
      let N = widthsNeeded.reduce(lcm, 1); if (N > 48) N = Math.max(...widthsNeeded) * 2;
      const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('예산집행현황', { pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 }, horizontalCentered: true } });
      for (let i = 1; i <= N; i++) ws.getColumn(i).width = 92 / N;
      const font = { name: '맑은 고딕', size: 10 };
      const thin = { style: 'thin', color: { argb: 'FF333333' } };
      const box = { top: thin, left: thin, bottom: thin, right: thin };
      let row = 1;
      const put = (r, c1, c2, value, opt = {}) => {
        if (c2 > c1) ws.mergeCells(r, c1, r, c2);
        const cell = ws.getCell(r, c1); cell.value = value;
        cell.font = { ...font, ...(opt.font || {}) };
        cell.alignment = { vertical: 'middle', horizontal: opt.align || 'center', wrapText: true };
        if (typeof value === 'number') cell.numFmt = '#,##0';
        if (opt.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: opt.fill } };
        if (opt.border !== false) for (let c = c1; c <= c2; c++) ws.getCell(r, c).border = box;
      };
      const spans = (ws_, n) => { const sum = ws_ ? ws_.reduce((a, b) => a + b, 0) : n; let acc = 0, prev = 0; return Array.from({ length: n }, (_, i) => { acc += ws_ ? ws_[i] : 1; const end = i === n - 1 ? N : Math.max(prev + 1, Math.round(acc / sum * N)); const s = [prev + 1, end]; prev = end; return s; }); };
      put(row, 1, N, sh.formNo, { border: false, align: 'left' }); row++;
      put(row, 1, N, sh.title, { border: false, font: { size: 20, bold: true } }); ws.getRow(row).height = 40; row += 2;
      sh.fieldRows.forEach((fr, ri) => {
        const n = fr.length * 2; const wsArr = sh.fieldW[ri] || (fr.length === 1 ? [16, 84] : fr.flatMap(() => [42, 58]));
        const sp = spans(wsArr.length === n ? wsArr : null, n);
        fr.forEach((f, fi) => {
          const v = res.fields[f.key];
          put(row, sp[fi * 2][0], sp[fi * 2][1], f.label.replace(/\n/g, ' '), { fill: 'FFF7F7F7' });
          put(row, sp[fi * 2 + 1][0], sp[fi * 2 + 1][1], f.type === 'num' ? U.num(v) : String(v ?? ''), { align: (sh.cs['f:' + f.id] || {}).al || (f.type === 'num' ? 'right' : 'left') });
        });
        ws.getRow(row).height = Math.max(24, (sh.fieldH[ri] || 34) * 0.75); row++;
      });
      sh.sections.forEach(sec => {
        const n = sec.columns.length;
        put(row, 1, N - 2, sec.title, { fill: 'FFFFFFFF' }); put(row, N - 1, N, sec.unit, { font: { size: 9 }, align: 'right' }); ws.getRow(row).height = 26; row++;
        const sp = spans(sec.colW ? sec.columns.map(c => sec.colW[c.id] || 100) : null, n);
        sec.columns.forEach((c, ci) => put(row, sp[ci][0], sp[ci][1], c.label.replace(/\n/g, ' '), { fill: 'FFF7F7F7' }));
        ws.getRow(row).height = Math.max(30, (sec.headH || 56) * 0.75); row++;
        sec.rows.forEach((rw, ri) => {
          sec.columns.forEach((c, ci) => { const v = res.cellVal(sec, ri, ci); put(row, sp[ci][0], sp[ci][1], typeof v === 'number' ? (v || null) : String(v ?? ''), { align: (sh.cs['c:' + rw.id + ':' + c.id] || {}).al || (typeof v === 'number' ? 'right' : 'center') }); });
          ws.getRow(row).height = Math.max(20, (rw.h || 34) * 0.75); row++;
        });
        if (sec.subtotal) { sec.columns.forEach((c, ci) => put(row, sp[ci][0], sp[ci][1], ci === 0 ? '소 계' : (c.type === 'num' || c.formula) ? (res.colSum(sec, ci) || null) : '', { align: ci === 0 ? 'center' : 'right', fill: ci === 0 ? 'FFF7F7F7' : undefined })); row++; }
      });
      const fh = (k) => (sh.foot && sh.foot[k] && sh.foot[k].hide);
      row++; if (!fh('note')) { put(row, 1, N, sh.note, { border: false, align: 'left', font: { bold: true } }); row += 2; }
      if (!fh('date')) { put(row, 1, N, sh.dateLine, { border: false, font: { bold: true, size: 12 } }); row += 2; }
      if (!fh('who')) put(row, 1, N, `${sh.signerLabel ?? '작 성 자'}   ${sh.signer || '            '}   (인)`, { border: false, font: { bold: true, size: 14 } });
      const buf = await wb.xlsx.writeBuffer();
      const bytes = new Uint8Array(buf); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      const rs = await window.api.saveFile({ base64: btoa(bin), fileName: `예산집행현황_${App.Budget.bizName(r).slice(0, 30).replace(/[\\/:*?"<>|]/g, '_') || '양식'}.xlsx`, filters: [{ name: 'Excel 통합 문서', extensions: ['xlsx'] }] });
      if (rs && rs.ok) App.toast('엑셀 저장이 완료되었습니다.');
    }
  };
})();
