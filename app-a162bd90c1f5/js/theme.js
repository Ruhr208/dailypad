/* 색상 테마 : 기본 4종 + 모노 + 무지개 + 직접 만들기 */
'use strict';
(() => {
  const hex = (h) => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
  const toHex = (rgb) => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const A = hex(a), B = hex(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };
  const lum = (c) => { const [r, g, b] = hex(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const rgba = (c, a) => { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${a})`; };
  App.color2 = { mix, lum, rgba };

  App.THEMES = [
    { id: 'dayline', name: '기본 테마', gen: { side: '#141b3a', bg: '#f6f5f2', acc: '#ef6a3a', card: '#ffffff' }, brand: true },
    { id: 'blue', name: '블루', css: true, prev: { side: '#13284a', bg: '#f3f5f9', acc: '#2f5bea', card: '#ffffff' } },
    { id: 'white', name: '화이트', css: true, prev: { side: '#fbfbfa', bg: '#f6f6f4', acc: '#191917', card: '#ffffff' } },
    { id: 'black', name: '블랙', css: true, prev: { side: '#0a0b0e', bg: '#0b0d11', acc: '#5b8cff', card: '#13161c' } },
    { id: 'pink', name: '분홍', css: true, prev: { side: '#ffe4ec', bg: '#fdf3f6', acc: '#e0457b', card: '#ffffff' } },
    { id: 'mono', name: '회색', gen: { side: '#2a2a2e', bg: '#f2f2f3', acc: '#4b4b52', card: '#ffffff' } },
    { id: 'red', name: '빨강', gen: { side: '#4a1414', bg: '#fbf3f2', acc: '#d63b35', card: '#ffffff' } },
    { id: 'orange', name: '주황', gen: { side: '#4a2410', bg: '#fdf5ef', acc: '#e8691c', card: '#ffffff' } },
    { id: 'yellow', name: '노랑', gen: { side: '#3d3108', bg: '#fdfaee', acc: '#c99400', card: '#ffffff' } },
    { id: 'green', name: '초록', gen: { side: '#0f3324', bg: '#f1f8f4', acc: '#1f9d61', card: '#ffffff' } },
    { id: 'indigo', name: '남색', gen: { side: '#151a4a', bg: '#f2f3fb', acc: '#3d46c4', card: '#ffffff' } },
    { id: 'violet', name: '보라', gen: { side: '#2c1446', bg: '#f7f2fc', acc: '#8b3fd9', card: '#ffffff' } },
    { id: 'custom', name: '직접 만들기', custom: true },
  ];
  App.CUSTOM_PAL = {
    side: ['#13284a', '#0f1e3a', '#1f2937', '#2a2a2e', '#0f3324', '#4a1414', '#2c1446', '#3d3108', '#ffffff', '#f4f4f5', '#ffe4ec', '#e8f0fe'],
    bg: ['#f3f5f9', '#f6f6f4', '#ffffff', '#f2f2f3', '#fbf3f2', '#fdf5ef', '#fdfaee', '#f1f8f4', '#eef6fb', '#f7f2fc', '#fdf3f6', '#0b0d11'],
    acc: ['#2f5bea', '#3d46c4', '#8b3fd9', '#e0457b', '#d63b35', '#e8691c', '#c99400', '#1f9d61', '#0e9aa7', '#0ea5e9', '#4b4b52', '#111111'],
    card: ['#ffffff', '#fffdf7', '#fafafa', '#f8fafc', '#16191f', '#1e1e24'],
  };
  App.CUSTOM_LABEL = { side: '메뉴(왼쪽)', bg: '배경', acc: '강조(버튼·선택 박스)', card: '카드·표' };

  // 색 4개로 화면 전체 색 변수를 만듦
  App.themeVars = (c) => {
    const dark = lum(c.card) < 0.2;
    const sideDark = lum(c.side) < 0.35;
    const v = { _base: dark ? 'black' : 'blue' };
    v['--accent'] = c.acc; v['--accent-2'] = mix(c.acc, '#000000', 0.15);
    v['--accent-soft'] = dark ? mix(c.acc, c.card, 0.78) : mix(c.acc, '#ffffff', 0.88);
    v['--accent-text'] = lum(c.acc) > 0.55 ? '#111111' : '#ffffff';
    v['--today'] = c.acc; v['--ring'] = `0 0 0 3px ${rgba(c.acc, 0.18)}`;
    v['--side-bg'] = sideDark ? `linear-gradient(180deg, ${mix(c.side, '#000000', 0.15)} 0%, ${c.side} 60%, ${mix(c.side, '#000000', 0.08)} 100%)` : c.side;
    v['--side-text'] = sideDark ? 'rgba(255,255,255,.74)' : mix(c.side, '#111111', 0.78);
    v['--side-text-2'] = sideDark ? 'rgba(255,255,255,.42)' : mix(c.side, '#111111', 0.45);
    v['--side-active'] = sideDark ? 'rgba(255,255,255,.11)' : (lum(c.side) > 0.9 ? mix(c.acc, '#ffffff', 0.86) : '#ffffff');
    v['--side-hover'] = sideDark ? 'rgba(255,255,255,.06)' : rgba('#000000', 0.04);
    v['--side-active-text'] = sideDark ? '#ffffff' : mix(c.acc, '#000000', 0.15);
    v['--bg'] = c.bg; v['--surface'] = c.card;
    v['--surface-2'] = dark ? mix(c.card, '#ffffff', 0.04) : mix(c.bg, c.card, 0.45);
    v['--surface-3'] = dark ? mix(c.card, '#ffffff', 0.08) : mix(c.bg, '#000000', 0.035);
    if (!dark) { v['--border'] = mix(c.bg, '#000000', 0.07); v['--border-2'] = mix(c.bg, '#000000', 0.13); }
    v._sideDark = sideDark;
    return v;
  };

  App.applyTheme = () => {
    const s = App.db.settings, root = document.documentElement;
    const id = s.theme || 'blue';
    root.removeAttribute('style');
    const t = App.THEMES.find(x => x.id === id) || App.THEMES[0];
    root.dataset.brand = t.brand ? 'dayline' : '';
    if (t.css) { root.dataset.theme = id; root.dataset.side = ''; return; }
    const cfg = t.custom ? (s.customTheme || { side: '#13284a', bg: '#f3f5f9', acc: '#2f5bea', card: '#ffffff' }) : t.gen;
    const v = App.themeVars(cfg);
    root.dataset.theme = v._base;
    root.dataset.side = v._sideDark ? 'dark' : 'light';
    for (const [k, val] of Object.entries(v)) if (k.startsWith('--')) root.style.setProperty(k, val);
  };
  const _apply = App.applyTheme;
  App.applyTheme = () => { _apply(); if (App.Bg) App.Bg.apply(); };

  // 미리보기 샘플
  App.themePreview = (c, big) => {
    const v = App.themeVars(c);
    const el = document.createElement('div');
    el.className = 'tp' + (big ? ' big' : '');
    el.innerHTML = `<div class="tp-side" style="background:${v['--side-bg']}"><i style="background:${c.acc}"></i><span style="background:${v['--side-active']};${v._sideDark ? '' : 'box-shadow:0 1px 2px rgba(0,0,0,.08)'}"></span><span style="background:${v['--side-text-2']};opacity:.35"></span><span style="background:${v['--side-text-2']};opacity:.35"></span></div>
      <div class="tp-main" style="background:${c.bg}"><div class="tp-card" style="background:${c.card};border-color:${v['--border'] || 'rgba(255,255,255,.08)'}"><b style="background:${lum(c.card) < 0.2 ? '#e8ebf0' : '#1f2937'}"></b><em style="background:${v['--accent-soft']}"></em><em style="background:${v['--accent-soft']};width:55%"></em></div>${big ? `<div class="tp-row"><span class="tp-btn" style="background:${c.acc};color:${v['--accent-text']}">버튼</span><span class="tp-sel" style="border-color:${c.acc};background:${v['--accent-soft']}">선택</span></div>` : `<div class="tp-btn-s" style="background:${c.acc}"></div>`}</div>`;
    return el;
  };
})();
