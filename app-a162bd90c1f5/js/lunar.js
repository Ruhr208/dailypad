/* 음력 · 24절기 (한국천문연구원 기준, 2020~2050) */
'use strict';
(() => {
  const U = App.U;
  const L = App.Lunar = {};
  const base = U.parse(App.LUNAR_BASE);
  const off = (s) => Math.round((U.parse(s) - base) / 86400000);
  L.lunar = (s) => {
    const o = off(s), M = App.LUNAR_MONTHS;
    if (o < M[0][0] || o > M[M.length - 1][0] + 30) return null;
    let lo = 0, hi = M.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (M[mid][0] <= o) lo = mid; else hi = mid - 1; }
    const [st, ym, leap] = M[lo];
    return { y: 2000 + Math.floor(ym / 100), m: ym % 100, d: o - st + 1, leap: !!leap };
  };
  L.term = (s) => {
    const o = off(s), T = App.SOLAR_TERMS;
    const today = T.find(t => t[0] === o);
    if (today) return { name: today[1], days: 0 };
    const next = T.find(t => t[0] > o);
    return next ? { name: next[1], days: next[0] - o } : null;
  };
  L.text = (s) => {
    const l = L.lunar(s), t = L.term(s);
    const a = l ? `(음)${l.leap ? '윤' : ''}${l.m}월${l.d}일` : '';
    const b = t ? (t.days === 0 ? t.name : `${t.name} D-${t.days}`) : '';
    return { lunar: a, term: b, isTerm: t && t.days === 0 };
  };
})();
