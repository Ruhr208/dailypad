/* 배경 사진 테마 (v1.1.3)
   settings.bgPhoto = { enabled, kind:'photo'|'image'(v2.2.1, 'preset'은 자동 이전), image, mime, dark, scope:{login,side,banner,full}, blur, dim, autoText, glass, login(이 PC에 사진 저장) } */
'use strict';
(() => {
  const { h } = App;
  const B = App.Bg = {};
  B._url = null;      // 현재 배경 data URL (사진)
  B._loaded = false;

  // v2.2.1: 내장 감성 배경 이미지 (Daily Pad 자체 제작 렌더)
  B.IMAGES = [
    { id: 'milkyway', name: '은하수 밤하늘', dark: true },
    { id: 'rainwarm', name: '비 오는 창가', dark: true },
    { id: 'rainblue', name: '비 내리는 밤', dark: true },
    { id: 'city', name: '도시의 불빛', dark: true },
    { id: 'sunset', name: '노을 바다', dark: true },
    { id: 'aurora', name: '오로라 호수', dark: true },
    { id: 'moon', name: '달빛 구름', dark: true },
    { id: 'snow', name: '눈 내리는 밤', dark: true },
    { id: 'firefly', name: '반딧불 숲', dark: true },
    { id: 'mist', name: '새벽 안개 산', dark: false },
  ];
  B.image = (id) => B.IMAGES.find(x => x.id === id);
  B.imgUrl = (id) => new URL(`assets/bg/${id}.jpg`, location.href).href;
  B.thumbUrl = (id) => new URL(`assets/bg/${id}_t.jpg`, location.href).href;
  // 예전 그라데이션 프리셋 → 비슷한 분위기의 사진으로 이전
  B.LEGACY = { aurora: 'aurora', sunrise: 'sunset', ocean: 'rainblue', forest: 'firefly', dawn: 'mist', graphite: 'moon', rain: 'rainwarm', night: 'milkyway', space: 'milkyway', sunset: 'sunset' };
  B.migrate = () => { const c = App.db && App.db.settings && App.db.settings.bgPhoto; if (c && c.kind === 'preset') { c.kind = 'image'; c.image = B.LEGACY[c.preset] || 'milkyway'; c.dark = (B.image(c.image) || {}).dark !== false; delete c.preset; } };

  // 그라데이션 (색상 테마 → 직접 만들기에서 편집)
  B.GRAD_PRESETS = [
    { name: '오로라', angle: 135, stops: [['#1e3a8a', 0], ['#6d28d9', 50], ['#db2777', 100]] },
    { name: '일출', angle: 135, stops: [['#ff9a56', 0], ['#ff6a88', 55], ['#6a3093', 100]] },
    { name: '바다', angle: 135, stops: [['#0ea5e9', 0], ['#2563eb', 60], ['#1e3a8a', 100]] },
    { name: '숲', angle: 135, stops: [['#065f46', 0], ['#10b981', 60], ['#a7f3d0', 100]] },
    { name: '새벽', angle: 135, stops: [['#fde1d3', 0], ['#f3c6e2', 50], ['#c9d6ff', 100]] },
    { name: '밤하늘', angle: 180, stops: [['#0b1026', 0], ['#131a3a', 60], ['#2a3a66', 100]] },
    { name: '노을', angle: 160, stops: [['#ff7e5f', 0], ['#feb47b', 35], ['#c06c84', 70], ['#6c5b7b', 100]] },
    { name: '그라파이트', angle: 135, stops: [['#1f2937', 0], ['#374151', 60], ['#4b5563', 100]] },
    { name: '우주', type: 'radial', cx: 25, cy: 15, stops: [['#6d28d9', 0], ['#3b1d6e', 35], ['#05010f', 100]] },
    { name: '피치', angle: 120, stops: [['#ffecd2', 0], ['#fcb69f', 100]] },
  ];
  B.gradDefault = () => ({ on: true, type: 'linear', angle: 135, cx: 50, cy: 30, stops: [{ c: '#1e3a8a', p: 0 }, { c: '#6d28d9', p: 50 }, { c: '#db2777', p: 100 }], scope: { side: true, banner: true, full: false }, dim: 20, glass: false });
  B.fromPreset = (g, pr) => { g.type = pr.type || 'linear'; g.angle = pr.angle ?? 135; g.cx = pr.cx ?? 50; g.cy = pr.cy ?? 30; g.stops = pr.stops.map(([c, p]) => ({ c, p })); return g; };
  B.gradCss = (g) => {
    const st = [...(g.stops || [])].sort((a, b) => a.p - b.p).map(x => `${x.c} ${x.p}%`).join(', ');
    return g.type === 'radial' ? `radial-gradient(circle at ${g.cx ?? 50}% ${g.cy ?? 30}%, ${st})` : `linear-gradient(${g.angle ?? 135}deg, ${st})`;
  };
  B.gradDark = (g) => { const st = g.stops || []; if (!st.length) return true; let l = 0; st.forEach(x => { const m = /^#?([0-9a-f]{6})$/i.exec(x.c || ''); const n = m ? parseInt(m[1], 16) : 0; l += 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); }); return l / st.length < 150; };
  B.activeGrad = () => { const s = App.db.settings; const g = s.theme === 'custom' && s.customTheme && s.customTheme.grad; return g && g.on ? g : null; };
  // 로그인 화면용: 내장 이미지를 data URL로
  B.assetDataUrl = (id) => fetch(B.imgUrl(id)).then(r => r.blob()).then(b => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); }));
  const cfg = () => App.db.settings.bgPhoto;

  // 사진을 적당한 크기(JPEG)로 줄여 data URL 반환
  B.shrink = (file, max = 1920, q = 0.82) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => { const img = new Image(); img.onload = () => {
      let { width: w, height: hh } = img; const k = Math.min(1, max / Math.max(w, hh)); w = Math.round(w * k); hh = Math.round(hh * k);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = hh; const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0, w, hh);
      res({ dataUrl: cv.toDataURL('image/jpeg', q), w, h: hh, canvas: cv });
    }; img.onerror = rej; img.src = r.result; };
    r.onerror = rej; r.readAsDataURL(file);
  });

  // 평균 밝기 + 대표 색 추출
  B.analyze = (dataUrl) => new Promise((res) => {
    const img = new Image(); img.onload = () => {
      const n = 48, cv = document.createElement('canvas'); cv.width = n; cv.height = n;
      const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0, n, n);
      const d = ctx.getImageData(0, 0, n, n).data; let r = 0, g = 0, b = 0, lum = 0, c = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; lum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; c++; }
      r = Math.round(r / c); g = Math.round(g / c); b = Math.round(b / c);
      const hex = '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
      res({ dark: (lum / c) < 140, color: hex, rgb: [r, g, b] });
    }; img.onerror = () => res({ dark: true, color: '#333333' }); img.src = dataUrl;
  });

  // 사진 저장 (암호화) / 로그인 배경(선택 시 비암호화)
  B.savePhoto = async (dataUrl, mime, useLogin) => {
    const r = await window.api.bgSet({ dataUrl }); if (!r.ok) throw new Error(r.error || '사진을 저장하지 못했습니다.');
    B._url = dataUrl;
    if (useLogin) await window.api.bgSetLogin({ dataUrl }); else await window.api.bgSetLogin({ dataUrl: '' });
    return r.mime || mime;
  };
  B.loadPhoto = async () => {
    const c = cfg(); if (!c || c.kind !== 'photo') { B._url = null; return null; }
    if (B._url) return B._url;
    const r = await window.api.bgGet({ mime: c.mime }); B._url = r.ok ? r.dataUrl : null; return B._url;
  };

  // 적용: 배경 사진(내장/내 사진) 우선, 없으면 직접 만든 그라데이션
  B.apply = async () => {
    B.migrate();
    const c = cfg(); const body = document.body; const layer = document.getElementById('bg-layer');
    if (!layer) return;
    body.classList.remove('bg-on', 'bg-full', 'bg-side', 'bg-banner', 'bg-dark', 'bg-light', 'bg-glass', 'bg-grad');
    layer.style.backgroundImage = ''; document.documentElement.style.removeProperty('--bg-side'); document.documentElement.style.removeProperty('--bg-banner');
    let src = null;
    if (c && c.enabled) {
      let image = '';
      if (c.kind === 'image') image = B.image(c.image) ? `url("${B.imgUrl(c.image)}")` : '';
      else if (c.kind === 'photo') { const u = await B.loadPhoto(); image = u ? `url("${u}")` : ''; }
      if (image) src = { image, scope: c.scope || {}, blur: c.blur ?? 6, dim: c.dim ?? 45, dark: c.dark, autoText: c.autoText !== false, glass: c.glass };
    }
    if (!src) { const g = B.activeGrad(); if (g && (g.stops || []).length >= 2) { src = { image: B.gradCss(g), scope: g.scope || {}, blur: 0, dim: g.dim ?? 20, dark: B.gradDark(g), autoText: true, glass: g.glass }; body.classList.add('bg-grad'); } }
    if (!src) return;
    body.classList.add('bg-on');
    const sc = src.scope;
    if (sc.full) { body.classList.add('bg-full'); layer.style.backgroundImage = src.image; }
    if (sc.side) { body.classList.add('bg-side'); document.documentElement.style.setProperty('--bg-side', src.image); }
    if (sc.banner) { body.classList.add('bg-banner'); document.documentElement.style.setProperty('--bg-banner', src.image); }
    if (src.glass) body.classList.add('bg-glass');
    document.documentElement.style.setProperty('--bg-blur', src.blur + 'px');
    document.documentElement.style.setProperty('--bg-dim', (src.dim / 100));
    if (src.autoText) body.classList.add(src.dark ? 'bg-dark' : 'bg-light');
  };

  B.clear = async () => { App.db.settings.bgPhoto = null; B._url = null; await window.api.bgClear(); await window.api.bgSetLogin({ dataUrl: '' }); App.save(); B.apply(); };
})();
