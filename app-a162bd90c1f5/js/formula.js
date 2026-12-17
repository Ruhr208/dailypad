/* 엑셀식 계산식 엔진
   지원: 숫자, + - * / ^ ( ), 셀 주소(B1), 범위(B1:B9), 다른 표 참조(기지출!C3),
         이름(기지출총액, 예산 …), 함수 SUM AVERAGE AVG MIN MAX ROUND ROUNDUP ROUNDDOWN ABS COUNT */
'use strict';
(() => {
  const F = App.Formula = {};
  const isL = (c) => /[A-Za-z가-힣_]/.test(c), isW = (c) => /[A-Za-z0-9가-힣_.]/.test(c);
  F.colIdx = (letters) => { let n = 0; for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  F.colName = (i) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const REF = /^([A-Za-z]{1,2})(\d{1,4})$/;

  F.tokenize = (src) => {
    const t = []; let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/\d/.test(c) || (c === '.' && /\d/.test(src[i + 1]))) {
        let j = i;
        while (j < src.length) {
          if (/[\d.]/.test(src[j])) { j++; continue; }
          // 1,000 처럼 콤마 뒤 숫자 3자리일 때만 천 단위 구분으로 봄 (ROUND(x,2)의 콤마와 구분)
          if (src[j] === ',' && /^\d{3}(?!\d)/.test(src.slice(j + 1))) { j += 4; continue; }
          break;
        }
        t.push({ k: 'num', v: Number(src.slice(i, j).replace(/,/g, '')) }); i = j; continue;
      }
      if (isL(c)) {
        let j = i; while (j < src.length && isW(src[j])) j++;
        let word = src.slice(i, j), sheet = null;
        if (src[j] === '!') { sheet = word; let k = j + 1; while (k < src.length && /[A-Za-z0-9]/.test(src[k])) k++; word = src.slice(j + 1, k); j = k; }
        const m = word.match(REF);
        if (m) {
          const ref = { sheet, c: F.colIdx(m[1]), r: +m[2] - 1 };
          if (src[j] === ':') { let k = j + 1; while (k < src.length && /[A-Za-z0-9]/.test(src[k])) k++; const m2 = src.slice(j + 1, k).match(REF); if (m2) { t.push({ k: 'range', sheet, c1: ref.c, r1: ref.r, c2: F.colIdx(m2[1]), r2: +m2[2] - 1 }); i = k; continue; } }
          t.push({ k: 'ref', ...ref }); i = j; continue;
        }
        if (sheet) { t.push({ k: 'name', v: sheet + '.' + word }); i = j; continue; }
        t.push({ k: 'name', v: word }); i = j; continue;
      }
      if ('+-*/^(),'.includes(c)) { t.push({ k: 'op', v: c }); i++; continue; }
      throw new Error('알 수 없는 문자: ' + c);
    }
    return t;
  };

  const FN = {
    SUM: (a) => a.reduce((s, x) => s + x, 0), AVERAGE: (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0,
    MIN: (a) => a.length ? Math.min(...a) : 0, MAX: (a) => a.length ? Math.max(...a) : 0, ABS: (a) => Math.abs(a[0] || 0), COUNT: (a) => a.length,
    ROUND: (a) => { const p = Math.pow(10, a[1] || 0); return Math.round((a[0] || 0) * p) / p; },
    ROUNDUP: (a) => { const p = Math.pow(10, a[1] || 0); return Math.ceil((a[0] || 0) * p) / p; },
    ROUNDDOWN: (a) => { const p = Math.pow(10, a[1] || 0); return Math.floor((a[0] || 0) * p) / p; },
  };
  FN.AVG = FN.AVERAGE;

  // ctx: { ref(sheet, c, r) → 값, range(sheet, c1, r1, c2, r2) → [값], name(이름) → 값 }
  F.eval = (src, ctx) => {
    src = String(src == null ? '' : src).trim().replace(/^=/, '');
    if (!src) return 0;
    const t = F.tokenize(src); let i = 0;
    const peek = () => t[i], next = () => t[i++];
    const isOp = (v) => t[i] && t[i].k === 'op' && t[i].v === v;
    const num = (v) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0; };
    const primary = () => {
      const tk = next();
      if (!tk) throw new Error('식이 끝나지 않았습니다');
      if (tk.k === 'num') return tk.v;
      if (tk.k === 'op' && tk.v === '(') { const v = expr(); if (!isOp(')')) throw new Error('괄호가 닫히지 않았습니다'); next(); return v; }
      if (tk.k === 'op' && tk.v === '-') return -unary();
      if (tk.k === 'op' && tk.v === '+') return unary();
      if (tk.k === 'ref') return num(ctx.ref(tk.sheet, tk.c, tk.r));
      if (tk.k === 'range') return FN.SUM(ctx.range(tk.sheet, tk.c1, tk.r1, tk.c2, tk.r2).map(num));
      if (tk.k === 'name') {
        if (isOp('(')) {
          next(); const fn = FN[tk.v.toUpperCase()]; if (!fn) throw new Error('지원하지 않는 함수: ' + tk.v);
          const args = [];
          if (!isOp(')')) do {
            if (peek() && peek().k === 'range' && (t[i + 1] && t[i + 1].k === 'op' && (t[i + 1].v === ',' || t[i + 1].v === ')'))) { const r = next(); args.push(...ctx.range(r.sheet, r.c1, r.r1, r.c2, r.r2).map(num)); }
            else args.push(expr());
          } while (isOp(',') && next());
          if (!isOp(')')) throw new Error('괄호가 닫히지 않았습니다'); next();
          return fn(args);
        }
        return num(ctx.name(tk.v));
      }
      throw new Error('식 오류');
    };
    const power = () => { let v = primary(); while (isOp('^')) { next(); v = Math.pow(v, unary()); } return v; };
    const unary = () => { if (isOp('-')) { next(); return -unary(); } if (isOp('+')) { next(); return unary(); } return power(); };
    const term = () => { let v = unary(); while (isOp('*') || isOp('/')) { const op = next().v; const r = unary(); v = op === '*' ? v * r : (r ? v / r : 0); } return v; };
    const expr = () => { let v = term(); while (isOp('+') || isOp('-')) { const op = next().v; const r = term(); v = op === '+' ? v + r : v - r; } return v; };
    const v = expr();
    if (i < t.length) throw new Error('식 오류');
    return isFinite(v) ? v : 0;
  };
  F.safe = (src, ctx) => { try { return { v: F.eval(src, ctx) }; } catch (e) { return { v: 0, err: e.message }; } };
})();
