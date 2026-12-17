/* 예산 : 집행현황 / 세부현황 (예산집행현황 양식은 budget-sheet.js) */
'use strict';
(() => {
  const { h, U } = App;
  const B = App.Budget = {};
  const FUNDS = ['등록금', '비등록금'];
  const BTYPES = ['본예산', '추가경정 1차', '추가경정 2차'];
  const COLS = [
    { key: 'account', label: '계정과목', w: 130 }, { key: 'basis', label: '산출근거', w: 300 }, { key: 'innov', label: '발전/혁신', w: 90 },
    { key: 'div', label: '구분', w: 80 }, { key: 'fund', label: '재원', w: 90 },
    { key: 'budget', label: '예산', w: 140, num: true }, { key: 'exec', label: '집행 금액', w: 140, num: true },
    { key: 'remain', label: '잔액', w: 130, num: true, ro: true }, { key: 'rate', label: '집행률', w: 130, ro: true },
  ];
  COLS.forEach((c, i) => { c.letter = App.Formula.colName(i); });
  const LET = { budget: COLS.find(c => c.key === 'budget').letter, exec: COLS.find(c => c.key === 'exec').letter };
  B.COLS = COLS;

  const bd = () => App.db.budget;
  const view = () => bd().view;
  B.key = (y = view().year, f = view().fund, bt = view().btype) => `${y}|${f}|${bt}`;
  B.set = (k = B.key()) => bd().sets[k];
  B.years = () => { const ys = new Set(Object.keys(bd().sets).map(k => k.split('|')[0])); ys.add(String(new Date().getFullYear())); ys.add(view().year); return [...ys].sort(); };

  /* ───── 행 유형 ───── */
  B.type = (r) => { const s = String(r.basis || '').trim(); if (/^[oOㅇ○●◦•]/.test(s)) return 'o'; if (/^[-–·ㆍ]/.test(s)) return 'd'; return 'n'; };
  B.bizName = (r) => String(r.basis || '').trim().replace(/^[-–·ㆍoOㅇ○●◦•]\s*/, '');
  // '건물매입비 합계' → '건물매입비'
  B.sumBase = (acc) => { const m = String(acc || '').trim().match(/^(.*?)\s*합\s*계$/); return m && m[1].trim() ? m[1].trim() : null; };
  // 합계 행 표시 문구 ('구축물매입비 합계') — 계정과목/산출근거 어느 칸에 적었든
  B.sumLabel = (r) => (B.sumBase(r.account) != null ? String(r.account) : String(r.basis || '')).trim() || (r._sum + ' 합계');
  B.structure = (rows) => {
    const children = {}; let cur = null;
    rows.forEach(r => { const t = B.type(r); if (r._sum != null) { cur = null; return; } if (t === 'o') { cur = r; children[r.id] = []; } else if (t === 'd' && cur) children[cur.id].push(r); else if (t === 'n') cur = null; });
    return children;
  };
  B.rowExec = (r) => {
    if (r.sheet && r.execLink !== false && App.BudgetSheet) {
      const f = App.BudgetSheet.compute(r.sheet, B.ctx(r)).fields; const ef = r.sheet.execField;
      let v; if (ef && ef !== '집행액' && typeof f[ef] === 'number') v = f[ef];
      else v = U.num(f['기지출총액']) + U.num(f['금회지출예정총액']); // 실제 집행 = 기지출 + 금회지출
      if (typeof v === 'number') return v;
    }
    return U.num(r.exec);
  };

  /* ───── 계산식 (세부현황) : 내부 저장 '@b:행id' / '@e:행id', 화면 표시 'G5' / 'H5' ───── */
  B.fxToDisplay = (fx, rows) => String(fx || '').replace(/@([be]):([\w]+)/g, (m, f, id) => { const i = rows.findIndex(r => r.id === id); return i < 0 ? '#삭제' : (f === 'b' ? LET.budget : LET.exec) + (i + 1); });
  B.fxFromInput = (txt, rows) => {
    let s = String(txt).trim().replace(/^=/, '');
    const refId = (L, n) => { const r = rows[+n - 1]; if (!r) throw new Error(`${L}${n} 행이 없습니다`); const f = L.toUpperCase() === LET.budget ? 'b' : L.toUpperCase() === LET.exec ? 'e' : null; if (!f) throw new Error(`${LET.budget}(예산) 또는 ${LET.exec}(집행금액) 열만 참조할 수 있습니다`); return `@${f}:${r.id}`; };
    s = s.replace(/\b([A-Za-z])(\d+):([A-Za-z])(\d+)\b/g, (m, L1, n1, L2, n2) => { const a = Math.min(+n1, +n2), b = Math.max(+n1, +n2); const out = []; for (let n = a; n <= b; n++) out.push(refId(L1, n)); return '(' + out.join('+') + ')'; });
    s = s.replace(/\b([A-Za-z])(\d+)\b/g, (m, L, n) => refId(L, n));
    return s;
  };
  B.evalRowFx = (fx, get) => {
    const src = String(fx).replace(/@([be]):([\w]+)/g, (m, f, id) => `(${get(id, f === 'b' ? 'budget' : 'exec')})`);
    return App.Formula.safe(src, { ref: () => 0, range: () => [], name: () => 0 }).v;
  };

  B.calc = (set) => {
    const rows = set ? set.rows : [];
    let grp = '';
    // v2.2.0: 'xxxx 합계' 문구는 산출근거 칸에 둔다 (계정과목 칸에 있던 기존 데이터는 자동 이동)
    rows.forEach(r => { if (B.sumBase(r.account) != null && !String(r.basis || '').trim()) { r.basis = String(r.account).trim(); r.account = ''; } });
    rows.forEach((r, i) => { r._n = i + 1; let b = B.sumBase(r.account); if (b == null && !String(r.account || '').trim() && B.type(r) === 'n') b = B.sumBase(r.basis); if (b != null) { r._sum = b; grp = b; } else { delete r._sum; if (String(r.account || '').trim()) grp = r.account.trim(); } r._acc = grp; });
    const kids = B.structure(rows);
    const byId = Object.fromEntries(rows.map(r => [r.id, r]));
    const hasKids = (r) => B.type(r) === 'o' && kids[r.id] && kids[r.id].length > 0;
    const isLeaf = (r) => r._sum == null && !hasKids(r);
    const memo = {}, busy = new Set();
    const kind = (r, f) => r[f + 'F'] ? 'fx' : r[f + 'Manual'] ? null : r._sum != null ? 'sum' : hasKids(r) ? 'kids' : (f === 'exec' && r.sheet && r.execLink !== false) ? 'link' : null;
    const get = (r, f) => {
      const k = r.id + f; if (memo[k] !== undefined) return memo[k];
      if (busy.has(k)) return 0; busy.add(k);
      let v; const kd = kind(r, f);
      if (kd === 'fx') v = B.evalRowFx(r[f + 'F'], (id, ff) => byId[id] ? get(byId[id], ff) : 0);
      else if (kd === 'sum') { const os = rows.filter(x => x._sum == null && x._acc === r._sum && B.type(x) === 'o'); const src = os.length ? os : rows.filter(x => x._acc === r._sum && isLeaf(x)); v = src.reduce((s, x) => s + get(x, f), 0); }
      else if (kd === 'kids') v = kids[r.id].reduce((s, c) => s + get(c, f), 0);
      else v = f === 'exec' ? B.rowExec(r) : U.num(r.budget);
      busy.delete(k); memo[k] = v; return v;
    };
    const val = {};
    rows.forEach(r => { val[r.id] = { budget: get(r, 'budget'), exec: get(r, 'exec'), leaf: isLeaf(r), kb: kind(r, 'budget'), ke: kind(r, 'exec') }; });
    return { val, kids };
  };
  // 집행현황용: 계정과목별. 'xxxx 합계' 행은 따로 표시하지 않고 'xxxx'의 금액으로 사용
  B.byAccount = (set) => {
    const { val } = B.calc(set); const rows = set ? set.rows : [];
    const groups = [];
    rows.forEach(r => { const g = r._acc || '(미지정)'; if (!groups.includes(g)) groups.push(g); });
    return groups.map(g => {
      const sumRow = rows.find(r => r._sum === g);
      if (sumRow) return { account: g, budget: val[sumRow.id].budget, exec: val[sumRow.id].exec, synced: true };
      const leaves = rows.filter(r => (r._acc || '(미지정)') === g && val[r.id].leaf);
      return { account: g, budget: leaves.reduce((s, r) => s + val[r.id].budget, 0), exec: leaves.reduce((s, r) => s + val[r.id].exec, 0) };
    });
  };
  B.monthly = (set, year) => {
    const months = []; for (let i = 0; i < 12; i++) { const m = (2 + i) % 12; months.push({ y: +year + (m < 2 ? 1 : 0), m: m + 1, sum: 0 }); }
    (set ? set.rows : []).forEach(r => {
      if (!r.sheet || !App.BudgetSheet) return;
      const res = App.BudgetSheet.compute(r.sheet, B.ctx(r));
      r.sheet.sections.filter(s => s.role === 'spent').forEach(sec => {
        const di = sec.columns.findIndex(c => c.key === sec.dateKey) >= 0 ? sec.columns.findIndex(c => c.key === sec.dateKey) : sec.columns.findIndex(c => c.type === 'date');
        const ai = sec.columns.findIndex(c => c.key === sec.amountKey) >= 0 ? sec.columns.findIndex(c => c.key === sec.amountKey) : sec.columns.findIndex(c => c.type === 'num');
        if (di < 0 || ai < 0) return;
        sec.rows.forEach((row, ri) => {
          const d = String(res.cellVal(sec, ri, di) || '').replace(/[./]/g, '-').match(/(\d{4})-(\d{1,2})/); if (!d) return;
          const mo = months.find(x => x.y === +d[1] && x.m === +d[2]); if (mo) mo.sum += U.num(res.cellVal(sec, ri, ai));
        });
      });
    });
    return months;
  };
  B.ctx = (r) => ({ budget: U.num(r._budgetVal != null ? r._budgetVal : r.budget), exec: U.num(r.exec), bizName: B.bizName(r), account: r._acc || r.account || '', year: view().year, fund: r.fund || view().fund, basis: r.basis || '' });

  /* ───── 차트 ───── */
  const barChart = (data, { valueFmt = U.won, height = 230 } = {}) => {
    const W = 900, H = height, pad = { l: 64, r: 16, t: 22, b: 30 };
    const max = Math.max(1, ...data.map(d => d.v));
    const niceMax = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); return Math.ceil(max / p) * p; })();
    const bw = (W - pad.l - pad.r) / data.length;
    let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px">`;
    for (let i = 0; i <= 4; i++) { const y = pad.t + (H - pad.t - pad.b) * (1 - i / 4); svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}"/><text x="${pad.l - 8}" y="${y + 4}" text-anchor="end">${short(niceMax * i / 4)}</text>`; }
    data.forEach((d, i) => {
      const bh = (H - pad.t - pad.b) * d.v / niceMax; const x = pad.l + i * bw + bw * 0.22; const y = H - pad.b - bh;
      svg += `<rect class="b" x="${x}" y="${y}" width="${bw * 0.56}" height="${Math.max(0, bh)}" rx="4"><title>${U.esc(d.label)}: ${valueFmt(d.v)}원</title></rect>`;
      if (d.v) svg += `<text class="val" x="${x + bw * 0.28}" y="${y - 6}" text-anchor="middle">${short(d.v)}</text>`;
      svg += `<text x="${x + bw * 0.28}" y="${H - 10}" text-anchor="middle">${U.esc(d.label)}</text>`;
    });
    return h('div', { html: svg + '</svg>' });
  };
  const short = (n) => { n = Math.round(n); if (Math.abs(n) >= 1e8) return (n / 1e8).toFixed(n % 1e8 ? 1 : 0) + '억'; if (Math.abs(n) >= 1e4) return Math.round(n / 1e4).toLocaleString() + '만'; return n.toLocaleString(); };
  const rateCell = (b, e) => { const p = b ? e / b * 100 : 0; return h('div', { class: 'rate' }, h('div', { class: 'bar' }, h('i', { style: `width:${Math.min(100, p)}%;${p > 100 ? 'background:var(--danger)' : ''}` })), h('b', null, p.toFixed(1) + '%')); };

  // 가로 막대: 세로축 계정과목, 가로축 금액 (예산은 연한 막대, 집행은 진한 막대)
  const hbarChart = (accs) => {
    const max = Math.max(1, ...accs.map(a => Math.max(a.budget, a.exec)));
    const p10 = Math.pow(10, Math.floor(Math.log10(max))); const nice = Math.ceil(max / p10) * p10;
    const box = h('div', { class: 'hbar' });
    box.appendChild(h('div', { class: 'hbar-legend' }, h('i', { class: 'lg-b' }), '예산', h('i', { class: 'lg-e' }), '집행 금액'));
    accs.forEach(a => {
      const rate = a.budget ? a.exec / a.budget * 100 : 0;
      box.appendChild(h('div', { class: 'hbar-row', title: `${a.account}\n예산 ${U.won(a.budget)}원 / 집행 ${U.won(a.exec)}원 (${rate.toFixed(1)}%)` },
        h('div', { class: 'hbar-label' }, a.account),
        h('div', { class: 'hbar-track' }, h('div', { class: 'hbar-b', style: `width:${a.budget / nice * 100}%` }), h('div', { class: 'hbar-e', style: `width:${a.exec / nice * 100}%` + (a.exec > a.budget ? ';background:var(--danger)' : '') })),
        h('div', { class: 'hbar-val' }, h('b', null, short(a.exec)), h('span', { class: 'muted' }, ' / ' + short(a.budget)), h('em', null, rate.toFixed(1) + '%'))));
    });
    const ax = h('div', { class: 'hbar-axis' }, h('div', { class: 'hbar-label' }), h('div', { class: 'hbar-ticks' }, [0, 0.25, 0.5, 0.75, 1].map(f => h('span', { style: `left:${f * 100}%` }, short(nice * f)))), h('div', { class: 'hbar-val' }));
    box.appendChild(ax);
    return box;
  };
  // 계정과목별 '집행률' 그래프: 각 계정의 예산을 100% 기준으로 집행 금액을 표시 (예산 다 쓰면 가득 참)
  const accRateChart = (accs, onClick) => {
    const box = h('div', { class: 'accrate' });
    if (!accs.length) return h('div', { class: 'muted small', style: 'text-align:center;padding:20px' }, '표시할 계정과목이 없습니다.');
    accs.forEach(a => {
      const rate = a.budget ? a.exec / a.budget * 100 : (a.exec ? 100 : 0);
      const over = rate > 100.01;
      const row = h('div', { class: 'accrate-row' + (onClick ? ' click' : ''), title: `${a.account}\n예산 ${U.won(a.budget)}원 · 집행 ${U.won(a.exec)}원 · ${rate.toFixed(1)}%` + (onClick && !a._manual ? '\n클릭하면 세부현황으로 이동' : ''), onclick: onClick && !a._manual ? () => onClick(a.account) : null },
        h('div', { class: 'accrate-head' }, h('span', { class: 'accrate-name' }, a.account), h('span', { class: 'accrate-rate' + (over ? ' over' : '') }, rate.toFixed(1) + '%')),
        h('div', { class: 'accrate-track' }, h('div', { class: 'accrate-fill' + (over ? ' over' : ''), style: `width:${Math.max(a.exec ? 1.5 : 0, Math.min(100, rate))}%` })),
        h('div', { class: 'accrate-sub' }, `집행 ${U.won(a.exec)} / 예산 ${U.won(a.budget)}원 · 잔액 ${U.won(a.budget - a.exec)}원`));
      box.appendChild(row);
    });
    box.appendChild(h('div', { class: 'accrate-foot muted small' }, '※ 막대는 각 계정과목의 예산을 100% 기준으로 채워집니다. 100%를 넘으면 빨간색으로 표시됩니다.'));
    return box;
  };

  /* ───── 페이지 ───── */
  let chartMode = 'month';
  App.pages.budget = {
    render(root) {
      const tab = bd().tab || 'status';
      root.appendChild(App.pageHead('예산', '세부현황에 예산을 입력하면 집행현황에 계정과목별 집행률과 월별 집행금액이 자동으로 표시됩니다.'));
      root.appendChild(h('div', { class: 'tabs' },
        [['status', '집행현황', 'chart'], ['fav', '해당 업무 예산', 'star'], ['detail', '세부현황', 'table']].map(([k, label, ic]) => h('div', { class: 'tab' + (tab === k ? ' active' : ''), onclick: () => { bd().tab = k; App.save(); App.render(); } }, App.ic(ic, 'sm'), label))));
      if (tab === 'status') renderStatus(root); else renderDetail(root, tab === 'fav' ? 'fav' : 'detail');
    },
  };

  const yearFundBar = (editableYear) => {
    const v = view();
    const yearEl = editableYear
      ? h('input', { class: 'input sm', type: 'number', value: v.year, style: 'width:100px', onchange: (e) => { if (/^\d{4}$/.test(e.target.value)) { v.year = e.target.value; App.save(); App.render(); } } })
      : h('select', { class: 'select sm', style: 'width:110px', onchange: (e) => { v.year = e.target.value; App.save(); App.render(); } }, B.years().map(y => h('option', { value: y, selected: y === v.year }, y + '년')));
    return [h('b', { class: 'small' }, '회계연도'), yearEl,
      h('b', { class: 'small', style: 'margin-left:10px' }, '예산종류'),
      h('select', { class: 'select sm', style: 'width:130px', onchange: (e) => { v.btype = e.target.value; App.save(); App.render(); } }, BTYPES.map(b => h('option', { value: b, selected: b === v.btype }, b))),
      h('b', { class: 'small', style: 'margin-left:10px' }, '회계'),
      h('select', { class: 'select sm', style: 'width:110px', onchange: (e) => { v.fund = e.target.value; App.save(); App.render(); } }, FUNDS.map(f => h('option', { value: f, selected: f === v.fund }, f)))];
  };

  /* 집행현황 */
  const renderStatus = (root) => {
    const set = B.set();
    root.appendChild(h('div', { class: 'row wrap', style: 'margin-bottom:16px' }, yearFundBar(false)));
    if (!set || !set.rows.length) { root.appendChild(h('div', { class: 'card' }, h('div', { class: 'empty' }, App.ic('budget'), `${view().year}년 ${view().btype} · ${view().fund} 데이터가 없습니다.`, h('br'), h('button', { class: 'btn primary', style: 'margin-top:12px', onclick: () => { bd().tab = 'detail'; App.render(); } }, '세부현황에서 데이터 만들기')))); return; }
    const accs = B.byAccount(set);
    const accByName = {}; accs.forEach(a => { accByName[a.account] = a; });
    // 수기 추가 계정과목 (세부현황과 별개로 사용자가 직접 입력, 또는 세부현황 계정과 연동)
    set.extraAccs = set.extraAccs || [];
    const extraAccs = set.extraAccs.map(e => {
      const linked = e.linkAcc && accByName[e.linkAcc];
      return linked
        ? { account: e.linkAcc, budget: linked.budget, exec: linked.exec, _manual: true, _id: e.id, _link: e.linkAcc }
        : { account: e.account || '(미입력)', budget: U.num(e.budget), exec: U.num(e.exec), _manual: true, _id: e.id };
    });
    const allAccs = accs.concat(extraAccs);
    const tb = allAccs.reduce((s, a) => s + a.budget, 0), te = allAccs.reduce((s, a) => s + a.exec, 0);
    const gotoAccount = (name) => { if (!name) return; bd().jumpAcc = name; bd().tab = 'detail'; App.save(); App.render(); };
    root.appendChild(h('div', { class: 'stats', style: 'grid-template-columns:repeat(3,1fr)' },
      h('div', { class: 'card stat' }, h('div', { class: 'stat-label' }, App.ic('budget', 'sm'), '예산 총액'), h('div', { class: 'stat-value', style: 'font-size:24px' }, U.won(tb), h('small', null, '원'))),
      h('div', { class: 'card stat' }, h('div', { class: 'stat-label' }, App.ic('check', 'sm'), '집행 금액'), h('div', { class: 'stat-value', style: 'font-size:24px' }, U.won(te), h('small', null, '원'))),
      h('div', { class: 'card stat' }, h('div', { class: 'stat-label' }, App.ic('chart', 'sm'), '집행률 · 잔액 ' + U.won(tb - te) + '원'), h('div', { class: 'stat-value', style: 'font-size:24px' }, (tb ? te / tb * 100 : 0).toFixed(1), h('small', null, '%')), h('div', { class: 'stat-bar' }, h('i', { style: `width:${Math.min(100, tb ? te / tb * 100 : 0)}%` })))));
    const numInput = (val, on) => { const i = h('input', { class: 'input xs num', value: val ? U.won(val) : '', placeholder: '0', style: 'text-align:right;width:100%' }); i.addEventListener('focus', () => { i.value = val ? String(U.num(val)) : ''; i.select && i.select(); }); i.addEventListener('blur', () => { on(U.num(i.value)); }); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') i.blur(); }); return i; };
    const linkMenu = (e, eid) => { const cur = set.extraAccs.find(x => x.id === eid); App.menu({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, [
      { label: '세부현황 계정과목과 연동' },
      ...accs.map(ac => ({ text: ac.account, icon: 'link', onClick: () => { cur.linkAcc = ac.account; App.save(); App.render(); App.toast(`'${ac.account}' 세부현황과 연동했습니다.`); } })),
      cur && cur.linkAcc ? '-' : null, cur && cur.linkAcc ? { text: '연동 해제', icon: 'x', onClick: () => { cur.account = cur.linkAcc; delete cur.linkAcc; App.save(); App.render(); } } : null,
    ].filter(Boolean)); };
    const accRow = (a) => a._manual
      ? (a._link
        ? h('tr', { class: 'extra-acc linked', title: `세부현황 '${a._link}'과(와) 연동됨 (값은 세부현황에서 수정)` },
            h('td', null, h('div', { class: 'cell', style: 'font-weight:600' }, App.ic('link', 'xs'), a.account, h('span', { class: 'tag', style: App.chipStyle('blue') + ';margin-left:6px' }, '세부 연동'))),
            h('td', { class: 'num' }, h('div', { class: 'cell' }, U.won(a.budget))), h('td', { class: 'num' }, h('div', { class: 'cell' }, U.won(a.exec))), h('td', { class: 'num' }, h('div', { class: 'cell' }, U.won(a.budget - a.exec))),
            h('td', null, h('div', { class: 'cell', style: 'gap:6px' }, rateCell(a.budget, a.exec), h('button', { class: 'btn ghost xs', title: '연동 해제', onclick: (e) => linkMenu(e, a._id) }, App.ic('link', 'xs')), h('button', { class: 'btn ghost xs', title: '삭제', onclick: () => { set.extraAccs = set.extraAccs.filter(x => x.id !== a._id); App.save(); App.render(); } }, App.ic('trash', 'xs')))))
        : h('tr', { class: 'extra-acc' }, h('td', null, h('div', { class: 'cell' }, (() => { const nm = h('input', { class: 'input xs', value: a.account === '(미입력)' ? '' : a.account, placeholder: '계정과목명', style: 'width:100%' }); nm.addEventListener('blur', () => { const e = set.extraAccs.find(x => x.id === a._id); if (e) { e.account = nm.value.trim(); App.save(); App.render(); } }); nm.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') nm.blur(); }); return nm; })(), h('span', { class: 'tag', style: App.chipStyle('gray') + ';margin-left:6px' }, '수기'))),
          h('td', { class: 'num' }, h('div', { class: 'cell' }, numInput(a.budget, (v) => { const e = set.extraAccs.find(x => x.id === a._id); if (e) { e.budget = v; App.save(); App.render(); } }))),
          h('td', { class: 'num' }, h('div', { class: 'cell' }, numInput(a.exec, (v) => { const e = set.extraAccs.find(x => x.id === a._id); if (e) { e.exec = v; App.save(); App.render(); } }))),
          h('td', { class: 'num' }, h('div', { class: 'cell' }, U.won(a.budget - a.exec))),
          h('td', null, h('div', { class: 'cell', style: 'gap:6px' }, rateCell(a.budget, a.exec), accs.length ? h('button', { class: 'btn ghost xs', title: '세부현황 계정과 연동', onclick: (e) => linkMenu(e, a._id) }, App.ic('link', 'xs')) : null, h('button', { class: 'btn ghost xs', title: '삭제', onclick: () => { set.extraAccs = set.extraAccs.filter(x => x.id !== a._id); App.save(); App.render(); } }, App.ic('trash', 'xs'))))))
      : h('tr', { class: 'acc-click', title: '클릭하면 세부현황의 이 계정과목으로 이동합니다', onclick: () => gotoAccount(a.account) },
          h('td', null, h('div', { class: 'cell', style: 'font-weight:600' }, App.ic('arrowR', 'xs'), a.account, a.synced ? h('span', { class: 'sync-tag', title: `세부현황 '${a.account} 합계' 금액과 동기화` }, '합계 연동') : null)),
          h('td', { class: 'num' }, h('div', { class: 'cell' }, U.won(a.budget))), h('td', { class: 'num' }, h('div', { class: 'cell' }, U.won(a.exec))), h('td', { class: 'num' }, h('div', { class: 'cell' }, U.won(a.budget - a.exec))),
          h('td', null, h('div', { class: 'cell' }, rateCell(a.budget, a.exec))));
    const t = h('table', { class: 'tbl budget-tbl', style: 'width:100%' },
      h('colgroup', null, h('col', { style: 'width:28%' }), h('col', { style: 'width:18%' }), h('col', { style: 'width:18%' }), h('col', { style: 'width:16%' }), h('col', { style: 'width:20%' })),
      h('thead', null, h('tr', null, ['계정과목', '예산', '집행금액', '잔액', '집행률'].map((x, i) => h('th', null, h('div', { class: 'th', style: `cursor:default;${i && i < 4 ? 'justify-content:flex-end' : ''}` }, x))))),
      h('tbody', null, allAccs.map(accRow),
        h('tr', { class: 'lv-acc' }, h('td', null, h('div', { class: 'cell' }, '합 계')), h('td', { class: 'num' }, h('div', { class: 'cell' }, U.won(tb))), h('td', { class: 'num' }, h('div', { class: 'cell' }, U.won(te))), h('td', { class: 'num' }, h('div', { class: 'cell' }, U.won(tb - te))), h('td', null, h('div', { class: 'cell' }, rateCell(tb, te))))));
    const addRow = h('div', { class: 'new-row', onclick: () => { set.extraAccs.push({ id: U.uid(), account: '', budget: 0, exec: 0 }); App.save(); App.render(); } }, App.ic('plus', 'sm'), '계정과목 수기 추가');
    root.appendChild(h('div', { class: 'card', style: 'margin-bottom:18px' }, h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, '계정과목별 예산 · 집행현황'), h('span', { class: 'muted small' }, '계정과목을 클릭하면 세부현황으로 이동')), h('div', { class: 'tbl-wrap', style: 'box-shadow:none' }, t), addRow));
    const card = h('div', { class: 'card' });
    card.appendChild(h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, chartMode === 'month' ? '월별 집행 금액' : '계정과목별 집행률 (예산 대비)'),
      h('div', { class: 'seg' }, h('button', { class: chartMode === 'month' ? 'on' : '', onclick: () => { chartMode = 'month'; App.render(); } }, '월별'), h('button', { class: chartMode === 'acc' ? 'on' : '', onclick: () => { chartMode = 'acc'; App.render(); } }, '계정과목별'))));
    if (chartMode === 'month') {
      const md = B.monthly(set, view().year);
      card.appendChild(barChart(md.map(m => ({ label: `${m.m}월`, v: m.sum }))));
      if (!md.some(m => m.sum)) card.appendChild(h('div', { class: 'muted small', style: 'text-align:center;margin-top:6px' }, '세부현황의 \'-\' 사업을 [열기] → 예산집행현황의 기지출내역에 결의일자와 금액을 입력하면 월별로 집계됩니다. (회계연도 3월 ~ 다음해 2월)'));
    } else card.appendChild(accRateChart(allAccs, gotoAccount));
    root.appendChild(card);
  };

  /* 숨긴 행·열 관리 (체크박스로 선택 복원, 'o' 그룹별 정리) */
  const unhideModal = () => {
    const set = B.set(); if (!set) return;
    B.calc(set);
    const hCols = (bd().hiddenCols || []).slice();
    const hRows = new Set(bd().hiddenRows || []);
    const rowById = {}; set.rows.forEach(r => { rowById[r.id] = r; });
    const parentO = {}; { let o = null; set.rows.forEach(r => { const t = B.type(r); if (r._sum != null) { o = null; return; } if (t === 'o') o = r; else if (t === 'd' && o) parentO[r.id] = o.id; else if (t === 'n') o = null; }); }
    const colSel = {}, rowSel = {};
    const cbs = [];
    const body = h('div', { class: 'uh-body' });
    if (hCols.length) {
      const box = h('div', { class: 'uh-box' }, h('div', { class: 'uh-head' }, `숨긴 열 (${hCols.length})`));
      hCols.forEach(k => { const col = COLS.find(c => c.key === k); const cb = h('input', { type: 'checkbox', onchange: (e) => { colSel[k] = e.target.checked; } }); cbs.push({ cb, set: (v) => { cb.checked = v; colSel[k] = v; } });
        box.appendChild(h('label', { class: 'uh-row' }, cb, h('span', { class: 'tag', style: App.chipStyle('blue') }, '열'), col ? col.label : k)); });
      body.appendChild(box);
    }
    if (hRows.size) {
      // 'o' 그룹별로 묶기
      const byGroup = new Map();
      set.rows.forEach(r => { if (!hRows.has(r.id)) return; const t = B.type(r); let key = (t === 'd' && parentO[r.id]) ? parentO[r.id] : (t === 'o' ? r.id : 'etc'); if (!byGroup.has(key)) byGroup.set(key, { o: key !== 'etc' ? rowById[key] : null, rows: [] }); byGroup.get(key).rows.push(r); });
      const box = h('div', { class: 'uh-box' }, h('div', { class: 'uh-head' }, `숨긴 행 (${hRows.size}) — 체크해서 원하는 행만 복원`));
      const typeTag = (r) => { const t = B.type(r); return h('span', { class: 'tag', style: App.chipStyle(t === 'o' ? 'blue' : r._sum != null ? 'purple' : 'gray') }, r._sum != null ? '합계' : t === 'o' ? 'o' : t === 'd' ? '-' : '·'); };
      const label = (r) => ((r.account ? r.account + ' ' : '') + (r.basis || '')).trim() || '(빈 행)';
      byGroup.forEach(g => {
        const grp = h('div', { class: 'uh-group' });
        if (g.o) {
          const gcb = h('input', { type: 'checkbox', title: '이 사업의 숨긴 행 모두 선택' });
          const inGroup = [];
          grp.appendChild(h('label', { class: 'uh-row uh-grouphead' }, gcb, h('span', { class: 'uh-ctx' }, '사업'), (g.o.basis || '').replace(/^[oO○●\s]+/, '') || label(g.o)));
          g.rows.forEach(r => { const cb = h('input', { type: 'checkbox', onchange: (e) => { rowSel[r.id] = e.target.checked; } }); inGroup.push({ cb, id: r.id }); cbs.push({ cb, set: (v) => { cb.checked = v; rowSel[r.id] = v; } });
            grp.appendChild(h('label', { class: 'uh-row uh-child' }, cb, typeTag(r), label(r))); });
          gcb.onchange = (e) => { inGroup.forEach(x => { x.cb.checked = e.target.checked; rowSel[x.id] = e.target.checked; }); };
        } else {
          g.rows.forEach(r => { const cb = h('input', { type: 'checkbox', onchange: (e) => { rowSel[r.id] = e.target.checked; } }); cbs.push({ cb, set: (v) => { cb.checked = v; rowSel[r.id] = v; } });
            grp.appendChild(h('label', { class: 'uh-row' }, cb, typeTag(r), label(r))); });
        }
        box.appendChild(grp);
      });
      body.appendChild(box);
    }
    const selectAll = h('button', { class: 'btn ghost sm', onclick: () => cbs.forEach(x => x.set(true)) }, '전체 선택');
    const m = App.modal({ title: '숨긴 항목 관리', width: 580,
      body: h('div', null, h('div', { class: 'row', style: 'margin-bottom:8px' }, selectAll, h('div', { class: 'muted small' }, '체크한 항목만 다시 표시됩니다.')), body),
      foot: [
        h('button', { class: 'btn', onclick: () => m.close() }, '닫기'),
        h('button', { class: 'btn', onclick: () => { bd().hiddenCols = []; bd().hiddenRows = []; App.save(); m.close(); App.render(); App.toast('숨긴 항목을 모두 복원했습니다.'); } }, '모두 복원'),
        h('button', { class: 'btn primary', onclick: () => {
          const nc = (bd().hiddenCols || []).filter(k => !colSel[k]).length, nr = (bd().hiddenRows || []).filter(id => !rowSel[id]).length;
          bd().hiddenCols = (bd().hiddenCols || []).filter(k => !colSel[k]);
          bd().hiddenRows = (bd().hiddenRows || []).filter(id => !rowSel[id]);
          App.save(); m.close(); App.render(); App.toast('선택한 항목을 복원했습니다.');
        } }, App.ic('check', 'sm'), '선택 복원'),
      ] });
  };

  /* 행 메모 입력 */
  const editRowMemo = (r) => {
    const ta = h('textarea', { class: 'textarea', rows: 4, placeholder: '이 행에 대한 메모 (담당, 참고, 진행상황 등)' }); ta.value = r.memo || '';
    const m = App.modal({ title: '행 메모', width: 460,
      body: h('div', null, h('div', { class: 'muted small', style: 'margin-bottom:6px' }, (r.account || r.basis || '해당 행').replace(/^[oO○●\-\s]+/, '') + ' — 메모'), ta),
      foot: [
        r.memo ? h('button', { class: 'btn danger', style: 'margin-right:auto', onclick: () => { delete r.memo; App.save(); m.close(); App.render(); } }, '메모 삭제') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, '취소'),
        h('button', { class: 'btn primary', onclick: () => { const t = ta.value.trim(); if (t) r.memo = t; else delete r.memo; App.save(); m.close(); App.render(); } }, App.ic('check', 'sm'), '저장'),
      ].filter(Boolean) });
    setTimeout(() => ta.focus(), 0);
  };

  /* 세부현황 / 즐겨찾기 (mode: 'detail' | 'fav') */
  const renderDetail = (root, mode = 'detail') => {
    const set = B.set();
    if (set) set.favRows = set.favRows || [];
    const isSupp = /추가경정|추경/.test(view().btype);
    const nHidden = (bd().hiddenCols || []).length + (bd().hiddenRows || []).length;
    const searchInp = (set && set.rows.length) ? h('input', { class: 'input sm bud-search', placeholder: '계정과목·산출근거 검색', value: bd().search || '', style: 'width:220px',
      oninput: U.debounce((e) => { bd().search = e.target.value; App.render(); setTimeout(() => { const i = document.querySelector('.bud-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 220) }) : null;
    const hasGroups = set && set.rows.some(r => B.type(r) === 'o');
    root.appendChild(h('div', { class: 'row wrap', style: 'margin-bottom:16px' }, yearFundBar(true), searchInp, h('div', { class: 'grow' }),
      hasGroups ? h('button', { class: 'btn sm', title: "'o' 사업의 하위 '-' 세부사업을 모두 접거나 펼칩니다", onclick: () => { const groups = {}; let o = null; set.rows.forEach(r => { const t = B.type(r); if (r._sum != null) { o = null; return; } if (t === 'o') { o = r; groups[r.id] = 0; } else if (t === 'd' && o) groups[o.id]++; else if (t === 'n') o = null; }); const withKids = Object.keys(groups).filter(id => groups[id] > 0); const cur = new Set(bd().collapsed || []); const allColl = withKids.length && withKids.every(id => cur.has(id)); bd().collapsed = allColl ? [] : withKids; App.save(); App.render(); } }, App.ic('layers', 'sm'), '전체 접기 / 펼치기') : null,
      nHidden ? h('button', { class: 'btn sm', title: '숨긴 행·열 관리 (선택 복원)', onclick: () => unhideModal() }, App.ic('eye', 'sm'), `숨김 ${(bd().hiddenCols || []).length}열·${(bd().hiddenRows || []).length}행`) : null,
      isSupp && set && set.rows.length && mode !== 'fav' ? h('button', { class: 'btn sm', title: '본예산의 예산집행현황 작성 내용을 같은 산출근거의 추경 항목으로 복사', onclick: B.syncFromMain }, App.ic('sync', 'sm'), '본예산 ↔ 추경 동기화') : null,
      set && set.rows.length ? h('button', { class: 'btn sm', onclick: () => exportExcel(set) }, App.ic('download', 'sm'), '엑셀로 내보내기') : null,
      mode !== 'fav' ? h('button', { class: 'btn sm primary', onclick: createData }, App.ic('plus', 'sm'), '데이터 생성') : null));
    if (!set) {
      const emptyCard = h('div', { class: 'card budget-drop', style: 'padding:60px 20px' }, h('div', { class: 'empty' }, App.ic('table'),
        h('div', { style: 'font-size:17px;font-weight:700;color:var(--text-2);margin-bottom:6px' }, '데이터 없음'),
        '신규 데이터를 입력하거나, ', h('b', null, '실행예산서 PDF · 엑셀 파일을 이 화면으로 끌어다 놓으면'), ' 바로 가져옵니다.', h('br'),
        h('button', { class: 'btn primary', style: 'margin-top:16px', onclick: createData }, App.ic('plus', 'sm'), '데이터 생성')));
      attachFileDrop(emptyCard, B.key());
      root.appendChild(emptyCard);
      return;
    }
    const { val } = B.calc(set);
    const widths = bd().colW || (bd().colW = {});
    const sq = (bd().search || '').trim().toLowerCase();
    const isMatch = (r) => sq && ((r.account || '') + ' ' + (r.basis || '')).toLowerCase().includes(sq);
    let matchCount = 0;
    const hiddenCols = new Set(bd().hiddenCols || []);
    const hiddenRows = new Set(bd().hiddenRows || []);
    const vcols = COLS.filter(c => !hiddenCols.has(c.key));
    // ── 'o' 그룹 매핑 (o → 하위 '-' 자식) ──
    const rowById = {}; set.rows.forEach(r => { rowById[r.id] = r; });
    const parentO = {}, childrenOf = {};
    { let o = null; set.rows.forEach(r => { const t = B.type(r); if (r._sum != null) { o = null; return; } if (t === 'o') { o = r; childrenOf[r.id] = childrenOf[r.id] || []; } else if (t === 'd' && o) { parentO[r.id] = o.id; childrenOf[o.id].push(r.id); } else if (t === 'n') o = null; }); }
    const collapsed = new Set(bd().collapsed || []);
    // ── 검색: 보일 행 집합 ('o' 그룹 기준으로 필터, 미해당은 숨김) ──
    let searchVis = null;
    if (sq) {
      searchVis = new Set();
      set.rows.forEach(r => {
        if (B.type(r) !== 'o') return;
        const kids = childrenOf[r.id] || [];
        if (isMatch(r)) { searchVis.add(r.id); kids.forEach(id => searchVis.add(id)); }
        else { const km = kids.filter(id => isMatch(rowById[id])); if (km.length) { searchVis.add(r.id); km.forEach(id => searchVis.add(id)); } }
      });
      set.rows.forEach(r => { const t = B.type(r); if (t === 'd' && !parentO[r.id] && isMatch(r)) searchVis.add(r.id); if (t === 'n' && r._sum == null && isMatch(r)) searchVis.add(r.id); });
      const accVis = new Set(); set.rows.forEach(r => { if (searchVis.has(r.id) && r._acc != null) accVis.add(r._acc); });
      set.rows.forEach(r => { const t = B.type(r); if (t === 'n' && r._sum == null && String(r.account || '').trim() && accVis.has(r._acc)) searchVis.add(r.id); if (r._sum != null && accVis.has(r._sum)) searchVis.add(r.id); });
      matchCount = set.rows.filter(r => isMatch(r)).length;
    }
    const colgroup = h('colgroup', null, h('col', { style: 'width:46px' }), h('col', { style: 'width:34px' }), vcols.map(c => h('col', { 'data-k': c.key, style: `width:${widths[c.key] || c.w}px` })));
    const oneLine = new Set(bd().oneLine || []);
    const wrapOn = (c) => !c.num && !c.ro && !oneLine.has(c.key);
    const colMenu = (e, c) => { e.preventDefault(); App.menu({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, [
      { label: c.label + ' 열' },
      { text: (wrapOn(c) ? '✓ ' : '') + '칸에 맞춰 줄바꿈 (여러 줄로 보기)', icon: 'wrap', onClick: () => { bd().oneLine = (bd().oneLine || []).filter(k => k !== c.key); App.save(); App.render(); } },
      { text: (!wrapOn(c) ? '✓ ' : '') + '한 줄로 보기 (칸을 넓혀서 보기)', icon: 'arrowR', onClick: () => { bd().oneLine = [...new Set([...(bd().oneLine || []), c.key])]; App.save(); App.render(); } },
      '-', { text: '이 열 숨기기', icon: 'eyeOff', onClick: () => { bd().hiddenCols = [...new Set([...(bd().hiddenCols || []), c.key])]; App.save(); App.render(); } },
      { text: '이 열 너비 기본값으로', icon: 'refresh', onClick: () => { delete widths[c.key]; App.save(); App.render(); } },
    ]); };
    const thead = h('thead', null, h('tr', null, h('th', { class: 'rn' }, h('div', { class: 'th', style: 'justify-content:center;cursor:default' }, '#')),
      h('th', { class: 'star-col nogrip', title: '해당 업무 예산(산출근거별 모아보기)' }, h('div', { class: 'th', style: 'justify-content:center;cursor:default', html: App.icon('star', 'xs') })),
      vcols.map(c => h('th', { oncontextmenu: (e) => colMenu(e, c), title: '우클릭: 줄바꿈 / 한 줄 보기 / 열 숨기기' }, h('div', { class: 'th', style: `cursor:default;${c.num ? 'justify-content:flex-end' : ''}`, title: c.key === 'budget' || c.key === 'exec' ? `계산식에서 ${c.letter}행번호로 참조 (예: =${c.letter}3+${c.letter}7)` : '' },
        (c.key === 'budget' || c.key === 'exec') ? h('span', { class: 'col-letter' }, c.letter) : null, c.label)))));
    const tbody = h('tbody');
    const favRows = set.favRows = set.favRows || [];
    // 별표는 산출근거(행) 기준 — 산출근거가 있는 행(o/d)만 대상
    const canFav = (r) => { const t = B.type(r); return r._sum == null && (t === 'o' || t === 'd') && String(r.basis || '').trim(); };
    const isFav = (r) => favRows.includes(r.id);
    let visRows;
    if (mode === 'fav') {
      // 해당 업무 예산 탭: 즐겨찾기한 행을 사용자가 지정한 순서(favRows)대로 표시
      visRows = favRows.map(id => rowById[id]).filter(r => r && !hiddenRows.has(r.id));
    } else {
      visRows = set.rows.filter(r => {
        if (hiddenRows.has(r.id)) return false;
        if (searchVis && !searchVis.has(r.id)) return false;
        if (parentO[r.id] && collapsed.has(parentO[r.id]) && !searchVis) return false;
        return true;
      });
    }
    // 계정과목 셀 병합: 그 계정의 첫 행 ~ 'xxxx 합계' 행까지(합계 포함) 하나로. 합계 행이 없으면 다음 계정 전까지.
    // 단 해당 업무 예산(fav) 탭은 개별 표시(병합 안 함)
    const acctSpan = {}, acctSkip = new Set();
    if (mode !== 'fav') for (let i = 0; i < visRows.length; i++) {
      const r0 = visRows[i]; const acc = String(r0.account || '').trim();
      if (!acc || r0._sum != null) continue;
      let span = 1, j = i + 1;
      for (; j < visRows.length; j++) {
        const x = visRows[j];
        if (x._sum != null) { if (x._sum === acc) { span++; acctSkip.add(x.id); j++; } break; }
        if (String(x.account || '').trim()) break;
        span++; acctSkip.add(x.id);
      }
      acctSpan[r0.id] = span; i = j - 1;
    }
    if (mode === 'fav' && !visRows.length) {
      root.appendChild(h('div', { class: 'card', style: 'padding:50px 20px' }, h('div', { class: 'empty' }, App.ic('star'),
        h('div', { style: 'font-size:16px;font-weight:700;margin:8px 0 4px' }, '등록된 해당 업무 예산이 없습니다.'),
        '세부현황에서 ', h('span', { style: 'color:#facc15', html: App.icon('star', 'sm') }), ' 별표(계정과목 왼쪽 칸)를 누르면 그 산출근거가 여기에 모여요. 여기서도 세부현황과 똑같이 편집할 수 있고, 수정하면 양쪽에 함께 반영됩니다. 행을 끌어 순서도 바꿀 수 있어요.', h('br'),
        h('button', { class: 'btn primary', style: 'margin-top:14px', onclick: () => { bd().tab = 'detail'; App.save(); App.render(); } }, App.ic('table', 'sm'), '세부현황으로'))));
      return;
    }
    let rn = 0;
    visRows.forEach((r) => {
      const idx = set.rows.indexOf(r);
      rn++;
      const ty = B.type(r); const v = val[r.id];
      const mt = isMatch(r);
      const kidCount = (childrenOf[r.id] || []).length;
      const isColl = collapsed.has(r.id);
      const tr = h('tr', { class: (r._sum != null ? 'lv-sum ' : '') + (ty === 'o' ? 'lv-o' : ty === 'd' ? 'lv-d hover-row' : '') + (mt && sq ? ' row-match' : '') + (r.memo ? ' has-memo' : '') + (mode === 'fav' ? ' fav-row' : ''), 'data-id': r.id });
      const rnInner = mode === 'fav'
        ? h('div', { class: 'cell drag-rn', style: 'justify-content:center;cursor:grab', title: '끌어서 순서 변경', html: App.icon('drag', 'xs') })
        : (ty === 'o' && kidCount && !searchVis)
        ? h('button', { class: 'o-toggle', title: isColl ? '펼치기' : '접기', onclick: (e) => { e.stopPropagation(); const c = new Set(bd().collapsed || []); if (c.has(r.id)) c.delete(r.id); else c.add(r.id); bd().collapsed = [...c]; App.save(); App.render(); } }, App.ic(isColl ? 'chevR' : 'chevD', 'xs'))
        : h('div', { class: 'cell', style: 'justify-content:center' }, rn);
      tr.appendChild(h('td', { class: 'rn' }, rnInner));
      // 별표 열 (# 과 계정과목 사이) — 산출근거(행) 기준 즐겨찾기
      const starTd = h('td', { class: 'star-col' });
      if (canFav(r)) {
        const fav = isFav(r);
        const star = h('button', { class: 'row-fav' + (fav ? ' on' : ''), title: fav ? '해당 업무 예산에서 빼기' : '해당 업무 예산에 추가', html: App.icon('star', 'xs') });
        star.onclick = (e) => { e.stopPropagation(); if (isFav(r)) set.favRows = favRows.filter(x => x !== r.id); else set.favRows = [...favRows, r.id]; App.save(); App.render(); if (!fav) App.toast('해당 업무 예산에 추가했습니다. (예산 › 해당 업무 예산 탭)'); };
        starTd.appendChild(star);
      }
      tr.appendChild(starTd);
      vcols.forEach(c => {
        if (c.key === 'account' && acctSkip.has(r.id)) return; // 병합되어 생략
        const td = h('td', { class: (c.num ? 'num ' : '') + (c.ro ? 'ro ' : '') + (!c.num && !c.ro && !oneLine.has(c.key) ? 'wrap' : '') });
        if (c.key === 'account' && acctSpan[r.id] > 1) td.rowSpan = acctSpan[r.id];
        let content; const kd = c.key === 'budget' ? v.kb : c.key === 'exec' ? v.ke : null;
        if (c.key === 'remain') content = U.won(v.budget - v.exec);
        else if (c.key === 'rate') content = v.budget ? rateCell(v.budget, v.exec) : '';
        else if (kd) {
          const tip = kd === 'fx' ? '계산식: =' + B.fxToDisplay(r[c.key + 'F'], set.rows) : kd === 'sum' ? `계정과목 '${r._sum}'의 'o' 사업 예산 합계 (자동)` : kd === 'kids' ? "아래 '-' 세부사업의 합계 (자동)" : '예산집행현황의 집행액(기지출+금회지출)과 연동됨';
          content = h('span', { class: 'auto-val k-' + kd, title: tip }, kd === 'fx' ? App.ic('fx', 'xs') : kd === 'link' ? App.ic('link', 'xs') : App.ic('sync', 'xs'), U.won(v[c.key]));
        }
        else if (c.key === 'exec') content = U.won(v.exec);
        else if (r._sum != null && c.key === 'basis') content = h('b', { class: 'sum-label' }, B.sumLabel(r));
        else if (r._sum != null && c.key === 'account') content = r._sum;
        else content = c.num ? (r[c.key] !== '' && r[c.key] != null ? U.won(r[c.key]) : '') : (r[c.key] || '');
        // 해당 업무 예산 탭: 하위('-') 행의 빈 계정과목에 소속 계정 표시(맥락 제공)
        if (mode === 'fav' && c.key === 'account' && !String(content).trim() && r._acc) content = h('span', { class: 'muted' }, r._acc);
        const cell = h('div', { class: 'cell' + (c.key === 'basis' ? ' basis' : '') }, h('span', { class: 'txt' }, content));
        if (!c.ro && !(r._sum != null && c.key === 'account')) cell.addEventListener('click', (e) => { if (e.target.closest('.open-btn') || e.target.closest('.row-fav') || e.target.closest('.row-memo-ic')) return; editCell(cell, r, c, set); });
        if (c.key === 'basis' && ty === 'd') { const ob = h('span', { class: 'open-btn', onclick: (e) => { e.stopPropagation(); App.BudgetSheet.open(B.key(), r.id); } }, App.ic('peek', 'xs'), '열기'); App.tip(ob, '사이드에서 보기 열기'); cell.appendChild(ob); }
        if (c.key === 'basis' && ty === 'o' && isColl && kidCount) cell.appendChild(h('span', { class: 'coll-badge', onclick: (e) => { e.stopPropagation(); const cc = new Set(bd().collapsed || []); cc.delete(r.id); bd().collapsed = [...cc]; App.save(); App.render(); } }, `▸ 세부 ${kidCount}건 접힘 (펼치기)`));
        // ④ 행 메모 아이콘
        if (c.key === 'basis' && r.memo) { const mi = h('span', { class: 'row-memo-ic', onclick: (e) => { e.stopPropagation(); editRowMemo(r); } }, App.ic('memo', 'xs')); App.tip(mi, r.memo); cell.appendChild(mi); }
        td.appendChild(cell); tr.appendChild(td);
      });
      tr.addEventListener('contextmenu', (e) => { e.preventDefault(); rowMenu(e, set, r, idx); });
      tbody.appendChild(tr);
    });
    let tb, te;
    if (mode === 'fav') { tb = visRows.reduce((s, r) => s + ((val[r.id] && val[r.id].budget) || 0), 0); te = visRows.reduce((s, r) => s + ((val[r.id] && val[r.id].exec) || 0), 0); }
    else { const accs0 = B.byAccount(set); tb = accs0.reduce((s, a) => s + a.budget, 0); te = accs0.reduce((s, a) => s + a.exec, 0); }
    tbody.appendChild(h('tr', { class: 'lv-acc' }, h('td'), h('td', { class: 'star-col' }), vcols.map(c => h('td', { class: c.num ? 'num' : '' }, h('div', { class: 'cell' }, c.key === 'account' ? (mode === 'fav' ? '해당 업무 예산 계' : '총 계') : c.key === 'budget' ? U.won(tb) : c.key === 'exec' ? U.won(te) : c.key === 'remain' ? U.won(tb - te) : c.key === 'rate' ? rateCell(tb, te) : '')))));
    const table = h('table', { class: 'tbl budget-tbl' }, colgroup, thead, tbody);
    if (mode !== 'fav') { [...bsel].forEach(id => { if (!set.rows.some(r => r.id === id)) bsel.delete(id); }); attachBudgetSelect(tbody, visRows.map(r => r.id), set); tbody.querySelectorAll('tr[data-id]').forEach(tr => tr.classList.toggle('selected', bsel.has(tr.dataset.id))); }
    App.gridResize(table, { onCol: (idx, w, done) => { const c = vcols[idx - 2]; if (!c) return; widths[c.key] = Math.max(50, w); if (done) App.save(); } });
    if (mode === 'fav') App.dragSort(tbody, 'tr.fav-row', (from, to) => {
      const ids = visRows.map(r => r.id); const [moved] = ids.splice(from, 1); ids.splice(to, 0, moved);
      const hidden = favRows.filter(id => !ids.includes(id)); set.favRows = [...ids, ...hidden]; App.save(); App.render();
    });
    const wrap = h('div', { class: 'tbl-wrap budget-drop' }, table,
      mode !== 'fav' ? h('div', { class: 'new-row', onclick: () => { set.rows.push(newRow(set.rows[set.rows.length - 1])); App.save(); App.render(); } }, App.ic('plus', 'sm'), '행 추가') : null);
    attachFileDrop(wrap, B.key());
    if (sq) root.appendChild(h('div', { class: 'bud-search-info ' + (matchCount ? 'ok' : 'none') }, App.ic('search', 'sm'),
      matchCount ? `'${bd().search}' — ${matchCount}개 행이 일치합니다. 해당 'o' 사업과 함께만 표시하고 나머지는 숨겼습니다.` : `'${bd().search}'와(과) 일치하는 계정과목·산출근거가 없습니다.`,
      h('button', { class: 'btn ghost xs', style: 'margin-left:8px', onclick: () => { bd().search = ''; App.render(); } }, '검색 해제')));
    root.appendChild(wrap);
    root.appendChild(App.stickyScroll(wrap));
    if (bd().jumpAcc) { const target = String(bd().jumpAcc).trim(); delete bd().jumpAcc;
      setTimeout(() => { const row = set.rows.find(r => (r.account || '').trim() === target) || set.rows.find(r => r._acc === target); if (row) { const tr = wrap.querySelector(`tr[data-id="${row.id}"]`); if (tr) { tr.scrollIntoView({ block: 'center', behavior: 'smooth' }); tr.classList.add('row-flash'); setTimeout(() => tr.classList.remove('row-flash'), 1800); } } }, 60); }
    root.appendChild(h('div', { class: 'muted small', style: 'margin-top:10px;line-height:1.8' },
      "· 열 머리글의 세로 경계선을 끌면 칸 너비가 바뀌고, 두 번 누르면 내용에 맞춰집니다. 머리글 우클릭 → 줄바꿈 / 한 줄로 보기를 고를 수 있어요. 행에서 마우스 오른쪽 버튼을 누르면 행 추가·삭제·연결 메뉴가 나옵니다.", h('br'),
      "· 'o' 사업은 아래 '-' 세부사업 합계, 'xxxx 합계' 행은 계정과목 xxxx의 'o' 사업 합계가 자동으로 들어갑니다.", h('br'),
      `· 예산·집행 칸에 =${LET.budget}3+${LET.budget}7, =SUM(${LET.budget}3:${LET.budget}9) 처럼 계산식을 넣거나, 우클릭 → [금액 연결]로 여러 행을 골라 더할 수 있어요. 숫자를 직접 입력하면 수동 값이 됩니다.`));
  };
  const newRow = (ref) => ({ id: U.uid(), account: '', basis: '', innov: '', div: ref ? ref.div : '', fund: ref ? ref.fund : '', budget: '', exec: '' });

  /* ───── 세부현황 다중 선택 (드래그 / Ctrl+클릭 / Shift+클릭 → 우클릭 일괄) ───── */
  const bsel = B.sel = new Set(); let bAnchor = null;
  const bPaint = () => document.querySelectorAll('.budget-tbl tr[data-id]').forEach(tr => tr.classList.toggle('selected', bsel.has(tr.dataset.id)));
  B.clearSel = () => { if (!bsel.size) return; bsel.clear(); bAnchor = null; bPaint(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && bsel.size && !document.querySelector('.modal-back, .pop')) B.clearSel(); });
  const bulkMenu = (pt, set) => {
    const list = set.rows.filter(r => bsel.has(r.id)); if (!list.length) return;
    const favAble = list.filter(r => r._sum == null && ['o', 'd'].includes(B.type(r)) && String(r.basis || '').trim());
    App.menu(pt, [
      { label: `선택한 행 ${list.length}개` },
      { text: '선택 행 숨기기', icon: 'eyeOff', onClick: () => { bd().hiddenRows = [...new Set([...(bd().hiddenRows || []), ...list.map(r => r.id)])]; bsel.clear(); App.save(); App.render(); App.toast(`${list.length}개 행을 숨겼습니다. (합계 계산에는 그대로 반영됩니다)`); } },
      favAble.length ? { text: `해당 업무 예산에 추가 (${favAble.length})`, icon: 'star', onClick: () => { set.favRows = [...new Set([...(set.favRows || []), ...favAble.map(r => r.id)])]; bsel.clear(); App.save(); App.render(); App.toast('해당 업무 예산에 추가했습니다.'); } } : null,
      { text: '선택 해제', icon: 'x', onClick: () => B.clearSel() },
      '-',
      { text: `선택 행 ${list.length}개 삭제`, icon: 'trash', danger: true, onClick: async () => {
        const nSheet = list.filter(r => r.sheet).length;
        if (!(await App.confirm(`선택한 ${list.length}개 행을 삭제할까요?` + (nSheet ? `
작성된 예산집행현황 ${nSheet}건도 함께 삭제됩니다.` : ''), { danger: true, ok: '삭제' }))) return;
        const ids = new Set(list.map(r => r.id)); set.rows = set.rows.filter(r => !ids.has(r.id)); set.favRows = (set.favRows || []).filter(id => !ids.has(id)); bsel.clear(); App.save(); App.render(); App.toast(`${list.length}개 행을 삭제했습니다.`);
      } },
    ].filter(Boolean));
  };
  const attachBudgetSelect = (tbody, ids, set) => {
    let start = null, dragging = false;
    const rowOf = (el) => el && el.closest && el.closest('tr[data-id]');
    const range = (a, b) => { const i = ids.indexOf(a), j = ids.indexOf(b); if (i < 0 || j < 0) return [b]; return ids.slice(Math.min(i, j), Math.max(i, j) + 1); };
    tbody.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.target.closest('input, textarea, select, .col-grip, .row-fav, .open-btn, .o-toggle, .drag-rn')) return;
      const tr = rowOf(e.target); if (!tr || tr.classList.contains('fav-row')) return;
      const id = tr.dataset.id;
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopPropagation(); if (bsel.has(id)) bsel.delete(id); else bsel.add(id); bAnchor = id; bPaint(); return; }
      if (e.shiftKey && bAnchor) { e.preventDefault(); e.stopPropagation(); range(bAnchor, id).forEach(x => bsel.add(x)); bPaint(); return; }
      start = id; dragging = false;
    }, true);
    tbody.addEventListener('mousemove', (e) => {
      if (!start || !(e.buttons & 1)) return;
      const tr = rowOf(document.elementFromPoint(e.clientX, e.clientY)); if (!tr || !tbody.contains(tr)) return;
      if (tr.dataset.id !== start || dragging) { if (!dragging) { dragging = true; document.body.classList.add('sel-dragging'); window.getSelection && window.getSelection().removeAllRanges(); } bsel.clear(); range(start, tr.dataset.id).forEach(x => bsel.add(x)); bAnchor = start; bPaint(); }
    });
    document.addEventListener('mouseup', () => {
      if (!start) return;
      if (dragging) { const block = (ce) => { ce.stopPropagation(); ce.preventDefault(); }; document.addEventListener('click', block, true); setTimeout(() => document.removeEventListener('click', block, true), 0); }
      else if (bsel.size && !bsel.has(start)) B.clearSel();
      start = null; dragging = false; document.body.classList.remove('sel-dragging');
    });
    tbody.addEventListener('click', (e) => { if ((e.ctrlKey || e.metaKey || e.shiftKey) && rowOf(e.target) && !e.target.closest('input, textarea')) { e.stopPropagation(); e.preventDefault(); } }, true);
    tbody.addEventListener('contextmenu', (e) => {
      const tr = rowOf(e.target); if (!tr) return;
      if (bsel.size > 1 && bsel.has(tr.dataset.id)) { e.preventDefault(); e.stopPropagation(); bulkMenu({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, set); }
      else if (bsel.size && !bsel.has(tr.dataset.id)) B.clearSel();
    }, true);
  };

  const rowMenu = (e, set, r, idx) => {
    const ty = B.type(r);
    const at = { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY };
    const { val } = B.calc(set); const v = val[r.id];
    App.menu(at, [
      { text: '위에 행 추가', icon: 'arrowUp', onClick: () => { set.rows.splice(idx, 0, newRow(r)); App.save(); App.render(); } },
      { text: '아래에 행 추가', icon: 'arrowDown', onClick: () => { set.rows.splice(idx + 1, 0, newRow(r)); App.save(); App.render(); } },
      { text: "'-' 세부사업 행 추가", icon: 'plus', onClick: () => { const n = newRow(r); n.basis = '- '; set.rows.splice(idx + 1, 0, n); App.save(); App.render(); } },
      ty === 'd' ? { text: '예산집행현황 열기', icon: 'peek', onClick: () => App.BudgetSheet.open(B.key(), r.id) } : null,
      '-',
      { text: r.memo ? '메모 수정' : '메모 입력', icon: 'memo', onClick: () => editRowMemo(r) },
      (r._sum == null && (ty === 'o' || ty === 'd') && String(r.basis || '').trim()) ? (() => { const favR = set.favRows = set.favRows || []; const on = favR.includes(r.id); return { text: on ? '해당 업무 예산에서 빼기' : '해당 업무 예산에 추가', icon: 'star', onClick: () => { if (on) set.favRows = favR.filter(x => x !== r.id); else set.favRows = [...favR, r.id]; App.save(); App.render(); } }; })() : null,
      '-',
      { text: '예산 금액 연결 (여러 행 더하기)…', icon: 'link', onClick: () => linkPicker(set, r, 'budget') },
      { text: '집행 금액 연결 (여러 행 더하기)…', icon: 'link', onClick: () => linkPicker(set, r, 'exec') },
      (r.budgetF || r.budgetManual || r.execF || r.execManual) && (r._sum != null || ty === 'o') ? { text: '자동 합계로 되돌리기', icon: 'sync', onClick: () => { delete r.budgetF; delete r.budgetManual; delete r.execF; delete r.execManual; App.save(); App.render(); App.toast('자동 합계로 되돌렸습니다.'); } } : null,
      (r.budgetF || r.execF) && r._sum == null && ty !== 'o' ? { text: '계산식 지우기', icon: 'x', onClick: () => { delete r.budgetF; delete r.execF; App.save(); App.render(); } } : null,
      '-', { text: '이 행 숨기기', icon: 'eyeOff', onClick: () => { bd().hiddenRows = [...new Set([...(bd().hiddenRows || []), r.id])]; App.save(); App.render(); App.toast('행을 숨겼습니다. (합계 계산에는 그대로 반영됩니다)'); } },
      { text: '행 삭제', icon: 'trash', danger: true, onClick: async () => { if (await App.confirm('이 행을 삭제할까요?' + (r.sheet ? '\n작성된 예산집행현황도 함께 삭제됩니다.' : ''), { danger: true, ok: '삭제' })) { set.rows.splice(idx, 1); App.save(); App.render(); } } },
    ].filter(Boolean));
  };

  // 하이퍼링크(연결) : 더할 행을 골라 계산식을 만듦
  const linkPicker = (set, r, f) => {
    const { val } = B.calc(set);
    const cur = new Set([...String(r[f + 'F'] || '').matchAll(/@[be]:([\w]+)/g)].map(m => m[1]));
    if (!cur.size && r._sum != null) set.rows.filter(x => x._sum == null && x._acc === r._sum && B.type(x) === 'o').forEach(x => cur.add(x.id));
    let q = '', onlyO = false;
    const list = h('div', { style: 'max-height:420px;overflow:auto;border:1px solid var(--border);border-radius:10px' });
    const total = h('b');
    const upd = () => { total.textContent = U.won([...cur].reduce((s, id) => s + (val[id] ? val[id][f] : 0), 0)) + '원'; };
    const draw = () => {
      list.innerHTML = '';
      set.rows.forEach((x, i) => {
        if (x === r) return;
        if (onlyO && B.type(x) !== 'o') return;
        const txt = `${x._acc} ${x.basis}`; if (q && !txt.includes(q)) return;
        list.appendChild(h('label', { class: 'li', style: 'cursor:pointer' }, h('input', { type: 'checkbox', checked: cur.has(x.id), onchange: (e) => { e.target.checked ? cur.add(x.id) : cur.delete(x.id); upd(); } }),
          h('span', { class: 'muted small', style: 'width:28px' }, i + 1), h('span', { class: 'tag', style: App.chipStyle(B.type(x) === 'o' ? 'blue' : x._sum != null ? 'purple' : 'gray') }, x._sum != null ? '합계' : B.type(x) === 'o' ? 'o' : B.type(x) === 'd' ? '-' : '·'),
          h('div', { style: 'min-width:0;flex:1' }, h('div', { class: 'li-title' }, x.basis || x.account || '(빈 행)'), h('div', { class: 'li-sub' }, x._acc)), h('b', { class: 'small' }, U.won(val[x.id][f]))));
      });
    };
    const search = h('input', { class: 'input sm', placeholder: '계정과목·산출근거 검색', oninput: (e) => { q = e.target.value; draw(); } });
    const m = App.modal({ title: `${f === 'budget' ? '예산' : '집행 금액'} 연결 — 더할 행 선택`, width: 640, body: h('div', null,
      h('div', { class: 'row', style: 'margin-bottom:10px' }, search, h('label', { class: 'row small', style: 'white-space:nowrap' }, h('input', { type: 'checkbox', onchange: (e) => { onlyO = e.target.checked; draw(); } }), "'o' 사업만")),
      list, h('div', { class: 'row', style: 'margin-top:10px;justify-content:flex-end' }, h('span', { class: 'muted' }, '선택 합계'), total)),
      foot: [h('button', { class: 'btn', onclick: () => m.close() }, '취소'), h('button', { class: 'btn primary', onclick: () => {
        if (!cur.size) { delete r[f + 'F']; } else { r[f + 'F'] = [...cur].map(id => `@${f === 'budget' ? 'b' : 'e'}:${id}`).join('+'); delete r[f + 'Manual']; }
        App.save(); m.close(); App.render(); App.toast('연결되었습니다.');
      } }, '연결')] });
    draw(); upd();
  };

  const editCell = (cell, r, c, set) => {
    if (cell.querySelector('input')) return;
    const isAmt = c.key === 'budget' || c.key === 'exec';
    let init = c.num ? (r[c.key] !== '' && r[c.key] != null ? U.won(r[c.key]) : '') : (r[c.key] || '');
    if (isAmt && r[c.key + 'F']) init = '=' + B.fxToDisplay(r[c.key + 'F'], set.rows);
    else if (isAmt) { const v = B.calc(set).val[r.id]; const kd = c.key === 'budget' ? v.kb : v.ke; if (kd) init = U.won(v[c.key]); }
    const inp = h('input', { class: 'cell-in', value: init, style: c.num ? 'text-align:right' : '', placeholder: isAmt ? '숫자 또는 =계산식' : '' });
    cell.innerHTML = ''; cell.appendChild(inp); inp.focus(); inp.select();
    let done = false;
    const commit = (ok) => {
      if (done) return; done = true;
      if (ok && inp.value !== init) {
        const t = inp.value.trim();
        if (isAmt && t.startsWith('=')) {
          try { r[c.key + 'F'] = B.fxFromInput(t, set.rows); delete r[c.key + 'Manual']; } catch (err) { App.toast(err.message, 'err'); done = false; inp.focus(); return; }
        } else if (isAmt) {
          delete r[c.key + 'F'];
          const auto = r._sum != null || B.type(r) === 'o' || (c.key === 'exec' && r.sheet && r.execLink !== false);
          if (t === '') { delete r[c.key + 'Manual']; r[c.key] = ''; }
          else { r[c.key] = U.num(t); if (auto) { r[c.key + 'Manual'] = true; if (c.key === 'exec' && r.sheet) r.execLink = false; } }
        } else r[c.key] = c.num ? (t === '' ? '' : U.num(t)) : inp.value;
        App.save();
      }
      App.render();
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) commit(true); if (e.key === 'Escape') commit(false); });
    inp.addEventListener('blur', () => commit(true));
  };

  /* 데이터 생성 */
  const createData = async () => {
    const k = B.key();
    if (B.set(k) && B.set(k).rows.length) {
      if (!(await App.confirm(`${view().year}년 ${view().fund} 데이터가 이미 있습니다.\n새로 생성하면 기존 데이터(작성된 예산집행현황 포함)가 모두 삭제됩니다.\n계속할까요?`, { title: '⚠ 기존 데이터 경고', ok: '계속', danger: true }))) return;
    }
    const tile = (bg, icon, title, sub, fn) => h('div', { class: 'tile', style: 'flex-direction:column;align-items:flex-start;gap:6px', onclick: () => { m.close(); fn(); } },
      h('div', { class: 'tile-ic', style: 'background:' + bg, html: App.icon(icon) }), h('b', null, title), h('span', { class: 'muted small' }, sub));
    const dz = h('div', { class: 'budget-dropzone' }, App.ic('upload'),
      h('div', { style: 'margin-top:8px;font-weight:650' }, '여기로 PDF · 엑셀 파일을 끌어다 놓으세요'),
      h('div', { class: 'muted small', style: 'margin-top:4px' }, '실행예산서 PDF는 자동 분석, 엑셀(.xlsx·.csv)은 자동 인식'));
    dz.addEventListener('dragover', (e) => { if ([...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; dz.classList.add('drag-over'); } });
    dz.addEventListener('dragleave', (e) => { if (e.target === dz) dz.classList.remove('drag-over'); });
    dz.addEventListener('drop', async (e) => { e.preventDefault(); dz.classList.remove('drag-over'); const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) { m.close(); await B.importFile(k, f, { confirmReplace: false }); } });
    const m = App.modal({ title: `데이터 생성 — ${view().year}년 ${view().btype} · ${view().fund}`, width: 640, body: h('div', null,
      h('div', { class: 'grid', style: 'grid-template-columns:1fr 1fr 1fr' },
        tile('var(--accent)', 'edit', '직접입력', '빈 표에 직접 입력합니다.', () => { bd().sets[k] = { rows: Array.from({ length: 6 }, () => newRow()), createdAt: Date.now() }; App.save(); App.render(); App.toast('빈 표가 생성되었습니다.'); }),
        tile('#c0392b', 'file', 'PDF 가져오기', '실행예산서(글자 PDF)를 읽어 자동으로 표를 만듭니다.', () => uploadPdf(k)),
        tile('#30a46c', 'upload', '엑셀 업로드', '엑셀 파일을 넣으면 자동으로 표를 만듭니다.', () => uploadExcel(k))),
      dz) });
  };

  const norm = (s) => String(s || '').replace(/\s/g, '').replace(/[()]/g, '');
  B.parseExcel = (wb) => {
    const MAP = { account: ['계정과목', '계정', '과목'], basis: ['산출근거'], innov: ['발전/혁신', '발전혁신'], div: ['구분'], fund: ['재원'], budget: ['금액', '예산', '예산액', '예산금액', '추경예산', '추가경정예산'] };
    for (const sn of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' });
      for (let hi = 0; hi < Math.min(40, rows.length); hi++) {
        const hdr = rows[hi].map(norm);
        if (!hdr.includes('산출근거') && !(hdr.includes('계정과목') && (hdr.includes('금액') || hdr.includes('예산')))) continue;
        const idx = {};
        for (const [k, names] of Object.entries(MAP)) { const i = hdr.findIndex(x => names.map(norm).includes(x)); if (i >= 0) idx[k] = i; }
        if (idx.basis == null && idx.account == null) continue;
        const out = [];
        for (let ri = hi + 1; ri < rows.length; ri++) {
          const row = rows[ri];
          const get = (k) => idx[k] == null ? '' : String(row[idx[k]] ?? '').trim();
          if (!row.some(c => String(c).trim())) continue;
          const acc = get('account');
          if (/^(합\s*계|총\s*계|소\s*계|계)$/.test(acc.replace(/\s/g, '')) || /^(합\s*계|총\s*계)$/.test(get('basis').replace(/\s/g, ''))) continue;
          out.push({ id: U.uid(), account: acc, basis: get('basis'), innov: get('innov'), div: get('div'), fund: get('fund'), budget: idx.budget == null ? '' : (String(row[idx.budget]).trim() === '' ? '' : U.num(row[idx.budget])), exec: '' });
        }
        return { sheet: sn, rows: out };
      }
    }
    return null;
  };
  const processExcel = async (k, f) => {
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const res = B.parseExcel(wb);
      if (!res || !res.rows.length) { App.modal({ title: '엑셀을 읽지 못했습니다', width: 460, body: h('div', { style: 'line-height:1.8;color:var(--text-2)' }, '첫 줄(머리글)에 다음 항목 이름이 있는지 확인해 주세요.', h('br'), h('b', null, '계정과목, 산출근거, 발전/혁신, 구분, 재원, 금액(또는 예산·추경예산)')) }); return; }
      bd().sets[k] = { rows: res.rows, createdAt: Date.now(), source: f.name };
      App.save(); App.render(); App.toast(`${res.rows.length}개 행을 불러왔습니다.`);
    } catch (e) { App.toast('엑셀 파일을 여는 중 오류가 발생했습니다.', 'err'); }
  };
  const uploadExcel = (k) => {
    const inp = h('input', { type: 'file', accept: '.xlsx,.xls,.xlsm,.csv' });
    inp.onchange = () => { const f = inp.files[0]; if (f) processExcel(k, f); };
    inp.click();
  };
  // 드롭 또는 데이터 생성 메뉴에서 공통으로 쓰는 파일 가져오기 (PDF·엑셀 자동 분기)
  B.importFile = async (k, f, { confirmReplace = true } = {}) => {
    if (!f) return;
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    const isPdf = ext === 'pdf';
    const isXls = ['xlsx', 'xls', 'xlsm', 'csv'].includes(ext);
    if (!isPdf && !isXls) { App.toast('PDF 또는 엑셀(xlsx·xls·csv) 파일만 넣을 수 있습니다.', 'info'); return; }
    if (confirmReplace && B.set(k) && B.set(k).rows.length) {
      if (!(await App.confirm(`${view().year}년 ${view().btype} · ${view().fund} 데이터가 이미 있습니다.\n'${f.name}'(으)로 새로 생성하면 기존 데이터(작성된 예산집행현황 포함)가 모두 삭제됩니다.\n계속할까요?`, { title: '⚠ 기존 데이터 경고', ok: '가져오기', danger: true }))) return;
    }
    if (isPdf) await processPdf(k, f); else await processExcel(k, f);
  };
  // 세부현황 화면에 파일을 끌어다 놓으면 바로 가져오기
  const attachFileDrop = (el, k) => {
    el.addEventListener('dragover', (e) => { if ([...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; el.classList.add('drag-over'); } });
    el.addEventListener('dragleave', (e) => { if (e.target === el) el.classList.remove('drag-over'); });
    el.addEventListener('drop', async (e) => { e.preventDefault(); el.classList.remove('drag-over'); const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) await B.importFile(k, f); });
  };
  const exportExcel = (set) => {
    const { val } = B.calc(set);
    const aoa = [['계정과목', '산출근거', '발전/혁신', '구분', '재원', '예산', '집행금액', '잔액', '집행률(%)']];
    set.rows.forEach(r => { const v = val[r.id]; aoa.push([r.account, r.basis, r.innov, r.div, r.fund, v.budget, v.exec, v.budget - v.exec, v.budget ? +(v.exec / v.budget * 100).toFixed(1) : '']); });
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = [14, 40, 10, 10, 10, 14, 14, 14, 10].map(w => ({ wch: w }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '세부현황');
    const b64 = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
    window.api.saveFile({ base64: b64, fileName: `예산_세부현황_${view().year}_${view().fund}.xlsx`, filters: [{ name: 'Excel', extensions: ['xlsx'] }] }).then(r => { if (r && r.ok) App.toast('엑셀 저장이 완료되었습니다.'); });
  };
  /* ───── 실행예산서 PDF 파서 (본예산/추경) ───── */
  B.parsePdf = (text, mode) => { // mode: 'main' | 'supp'
    const lines = text.split('\n').map(l => l.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()).filter(l => l);
    const headerRe = /(?:일반사업|\S*사업)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)/;
    const noiseRe = /^(부서명|출력일자|세\s*목\s*사업명|\(2\)|부서합계|총\s*합\s*계|\[\[PAGE\]\]|등록금|비등록금|주\)|작성자)/;
    const isMainTitle = (l) => /실행예산서/.test(l) && !/추경/.test(l);
    const isSuppTitle = (l) => /추경실행예산서/.test(l);
    const clean = (x) => String(x || '').replace(/\s/g, '');
    const blocks = []; let section = null, cur = null, prefix = '', curBasis = null, state = 'start', aMode = false;
    const want = () => mode === 'supp' ? section === 'supp' : section === 'main';
    const markerType = (l) => { const t = l.trim(); if (/^[oO0ㅇ○●◦•]\s/.test(t)) return 'o'; if (/^[-–·ㆍ]\s/.test(t)) return 'd'; return null; };
    const parseBasis = (line) => {
      const t = line.trim(); const marker = /^[oO0ㅇ○●◦•]/.test(t) ? 'o' : 'd';
      const body = t.replace(/^[oO0ㅇ○●◦•\-–·ㆍ]\s*/, '');
      const ci = body.lastIndexOf(':');
      const name = ci >= 0 ? body.slice(0, ci).trim() : body.trim();
      const rest = ci >= 0 ? body.slice(ci + 1).trim() : '';
      const am = rest.match(/^([\d,]+)\s*원/); const amount = am ? U.num(am[1]) : 0;
      let tail = am ? rest.slice(rest.indexOf('원') + 1) : rest;
      tail = tail.replace(/^\s*\d+\s*/, ' ');
      const innov = clean((tail.match(/\[([^\]]+)\]/) || [])[1] || '');
      const tail2 = tail.replace(/\[[^\]]*\]/g, '');
      const div = clean((tail2.match(/\(([^)]*)\)/) || [])[1] || '');
      const fund = clean((tail2.match(/-\s*([^()\s\[\]]+)/) || [])[1] || '');
      return { marker, basis: (marker === 'o' ? 'o ' : '- ') + name, budget: marker === 'o' ? '' : amount, innov, div, fund };
    };
    const flush = () => { if (curBasis && cur) cur.rows.push(parseBasis(curBasis)); curBasis = null; };
    const splitAcct = (line) => { const t = line.replace(/\s+/g, ' ').trim(); const re = /([oO]|[-–])\s+/g; let m, best = -1; while ((m = re.exec(t))) { if (t.slice(m.index).includes(':')) { best = m.index; break; } } if (best > 0) return { suffix: t.slice(0, best), basis: t.slice(best) }; if (best === 0) return { suffix: '', basis: t }; return { suffix: t.replace(/\s*\d+\s*$/, '') }; };
    for (const raw of lines) {
      if (isSuppTitle(raw)) { section = 'supp'; flush(); continue; }
      if (isMainTitle(raw)) { section = 'main'; flush(); continue; }
      if (noiseRe.test(raw)) continue;
      const hm = raw.match(headerRe);
      if (hm && /사업\s+-?[\d,]+/.test(raw)) {
        flush(); curBasis = null; aMode = false; state = 'acct';
        if (!want()) { cur = null; prefix = ''; continue; }
        const ii = raw.indexOf('일반사업'); const before = (ii >= 0 ? raw.slice(0, ii) : raw.slice(0, raw.search(/\S*사업\s+-?[\d,]+/))).trim();
        cur = { account: clean(prefix + before), headerBudget: U.num(hm[1]), rows: [] }; prefix = '';
        blocks.push(cur); continue;
      }
      if (!want() || !cur) { continue; }
      if (/^[A-Z]\.\s/.test(raw)) { flush(); aMode = /^A\./.test(raw); state = 'block'; prefix = ''; continue; }
      if (/^소\s*계/.test(raw)) { flush(); state = 'sub'; prefix = ''; continue; }
      const mt = markerType(raw);
      if (mt) { flush(); if (mode === 'supp' && !aMode) { curBasis = null; continue; } curBasis = raw; state = 'basis'; continue; }
      if (curBasis) { curBasis += ' ' + raw; }
      else if (cur && cur.rows.length === 0 && state !== 'basis') { const sp = splitAcct(raw); cur.account += clean(sp.suffix); if (sp.basis && !(mode === 'supp' && !aMode)) { curBasis = sp.basis; state = 'basis'; } }
      else if (state !== 'basis' && (!cur || cur.rows.length === 0)) { prefix += raw; }
    }
    flush();
    const rows = [];
    for (const b of blocks) {
      if (!b.rows.length) { rows.push({ id: U.uid(), account: b.account, basis: '', innov: '', div: '', fund: '', budget: b.headerBudget || '', exec: '' }); continue; }
      let first = true;
      for (const r of b.rows) { rows.push({ id: U.uid(), account: first ? b.account : '', basis: r.basis, innov: r.innov, div: r.div, fund: r.fund, budget: r.budget, exec: '' }); first = false; }
      rows.push({ id: U.uid(), account: '', basis: b.account + ' 합계', innov: '', div: '', fund: '', budget: '', exec: '' });
    }
    return { blocks, rows };
  };
  const processPdf = async (k, f) => {
      if (!App.PDF || window.api.browserMode) { App.toast('PDF 가져오기는 프로그램(exe)에서 사용할 수 있습니다.', 'info'); return; }
      App.toast('PDF를 읽는 중…', 'info');
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const text = await App.PDF.extractText(bytes);
        if (!text || text.replace(/\[\[PAGE\]\]/g, '').replace(/\s/g, '').length < 20) {
          App.modal({ title: '읽을 수 없는 PDF', width: 480, body: h('div', { style: 'line-height:1.8;color:var(--text-2)' }, '이 PDF에는 글자 텍스트가 없어 읽지 못했습니다.', h('br'), '스캔(이미지)으로 만든 PDF가 아니라, 한글·엑셀에서 ', h('b', null, 'PDF로 저장'), '한 글자 PDF(실행예산서)를 넣어 주세요.') });
          return;
        }
        const mode = /추가경정|추경/.test(view().btype) ? 'supp' : 'main';
        const res = B.parsePdf(text, mode);
        if (!res.rows.length) {
          App.modal({ title: 'PDF를 읽지 못했습니다', width: 500, body: h('div', { style: 'line-height:1.8;color:var(--text-2)' },
            `선택한 예산종류는 '${view().btype}'입니다. PDF에 ${mode === 'supp' ? '추경실행예산서' : '실행예산서(본예산)'} 내용이 있는지 확인해 주세요.`, h('br'),
            '세목·산출근거(o/-)가 있는 실행예산서 양식만 자동 인식됩니다.') });
          return;
        }
        bd().sets[k] = { rows: res.rows, createdAt: Date.now(), source: f.name, from: 'pdf' };
        App.save(); App.render();
        App.toast(`PDF에서 세목 ${res.blocks.length}개 · ${res.rows.length}행을 불러왔습니다.`);
      } catch (e) { App.toast('PDF를 읽는 중 오류가 발생했습니다: ' + (e.message || e), 'err'); }
  };
  const uploadPdf = (k) => {
    const inp = h('input', { type: 'file', accept: '.pdf' });
    inp.onchange = () => { const f = inp.files[0]; if (f) processPdf(k, f); };
    inp.click();
  };

  // 본예산 → 추경 예산집행현황 동기화
  B.syncFromMain = async () => {
    if (!/추가경정|추경/.test(view().btype)) return;
    const supp = B.set(); if (!supp || !supp.rows.length) { App.toast('먼저 추경 세부현황을 만들어 주세요.', 'info'); return; }
    let srcKey = null, srcName = '';
    if (view().btype === '추가경정 2차') { for (const bt of ['추가경정 1차', '본예산']) { const kk = B.key(view().year, view().fund, bt); if (B.set(kk) && B.set(kk).rows.length) { srcKey = kk; srcName = bt; break; } } }
    else { const kk = B.key(view().year, view().fund, '본예산'); if (B.set(kk) && B.set(kk).rows.length) { srcKey = kk; srcName = '본예산'; } }
    if (!srcKey) { App.toast('동기화할 본예산 데이터가 없습니다.', 'info'); return; }
    const okSync = await App.confirm(h('div', { style: 'line-height:1.75' },
      `'${srcName}'의 예산집행현황 작성 내용을 현재 '${view().btype}'의 같은 산출근거 '-' 항목으로 복사합니다.`,
      h('div', { style: 'color:#d92d20;font-weight:700;margin-top:12px' }, '⚠ 본예산과 추경의 산출근거(세목·사업명)가 다르면 동기화되지 않습니다.'),
      h('div', { style: 'color:#d92d20;font-weight:700;margin-top:6px' }, '⚠ 추경에 이미 작성한 같은 항목의 예산집행현황은 덮어씌워집니다.')),
      { ok: '동기화', title: '본예산 ↔ 추경 동기화' });
    if (!okSync) return;
    const src = B.set(srcKey);
    const keyOf = (r) => (r._acc || r.account || '').replace(/\s/g, '') + '|' + B.bizName(r).replace(/\s/g, '');
    B.calc(src); B.calc(supp);
    const srcMap = {}; src.rows.forEach(r => { if (B.type(r) === 'd' && r.sheet) srcMap[keyOf(r)] = r.sheet; });
    let n = 0;
    supp.rows.forEach(r => { if (B.type(r) === 'd') { const sh = srcMap[keyOf(r)]; if (sh) { r.sheet = U.clone(sh); r.execLink = true; delete r.execManual; n++; } } });
    App.save(); App.render();
    App.toast(n ? `${n}개 항목의 예산집행현황을 동기화했습니다.` : '일치하는 산출근거 항목이 없습니다.', n ? 'ok' : 'info');
  };

  B.reset = () => { if (App.BudgetSheet) App.BudgetSheet.reset(); };
  B.openSheet = (k, id) => App.BudgetSheet.open(k, id);
})();
