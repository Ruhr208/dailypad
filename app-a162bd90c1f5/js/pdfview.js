/* PDF 미리보기 (pdf.js) — 사이드 패널/모달에서 페이지 확인 */
'use strict';
(() => {
  const { h } = App;
  const P = App.PDF = {};
  let ready = false;
  const lib = () => window['pdfjs-dist/build/pdf'] || window.pdfjsLib;
  function init() {
    if (ready) return !!lib();
    const L = lib(); if (!L) return false;
    try { L.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; } catch (e) { /* ignore */ }
    ready = true; return true;
  }
  const b64ToArr = (b64) => { const bin = atob(b64); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; };

  // src: { rel } (암호화 첨부) 또는 { data: base64 } 또는 { bytes: Uint8Array }
  P.open = async (src, name) => {
    if (!init()) { App.toast('PDF 미리보기를 쓸 수 없습니다. (프로그램에서 실행해 주세요)', 'info'); return; }
    let bytes;
    if (src.bytes) bytes = src.bytes;
    else if (src.data) bytes = b64ToArr(src.data);
    else if (src.rel) { const r = await window.api.readAttach(src.rel); if (!r || !r.ok) { App.toast('파일을 읽지 못했습니다.', 'err'); return; } bytes = b64ToArr(r.base64); }
    else return;

    const view = h('div', { class: 'pdfv-pages' }, h('div', { class: 'empty', style: 'padding:40px' }, '불러오는 중…'));
    const pageInfo = h('span', { class: 'muted small' }, '');
    let scale = 1.3, doc = null, rendering = false;
    const m = App.modal({
      title: name || 'PDF 미리보기', width: 900,
      body: h('div', { class: 'pdfv' },
        h('div', { class: 'pdfv-bar' },
          h('button', { class: 'btn sm', title: '축소', onclick: () => { scale = Math.max(0.5, scale - 0.2); render(); } }, '−'),
          h('button', { class: 'btn sm', title: '확대', onclick: () => { scale = Math.min(3, scale + 0.2); render(); } }, '+'),
          pageInfo, h('div', { class: 'grow' }),
          h('button', { class: 'btn sm', onclick: () => window.api.openAttach ? (src.rel ? window.api.openAttach(src.rel) : null) : null, style: src.rel ? '' : 'display:none' }, App.ic('open', 'sm'), '기본 앱으로 열기')),
        view),
      foot: [h('button', { class: 'btn primary', onclick: () => m.close() }, '닫기')],
    });
    async function render() {
      if (rendering || !doc) return; rendering = true;
      view.innerHTML = '';
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const vp = page.getViewport({ scale: scale * (window.devicePixelRatio || 1) });
        const canvas = h('canvas', { class: 'pdfv-canvas' });
        canvas.width = vp.width; canvas.height = vp.height;
        canvas.style.width = (vp.width / (window.devicePixelRatio || 1)) + 'px';
        view.appendChild(h('div', { class: 'pdfv-page' }, canvas));
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
      }
      rendering = false;
    }
    try {
      doc = await lib().getDocument({ data: bytes, isEvalSupported: false }).promise;
      pageInfo.textContent = `${doc.numPages}쪽`;
      await render();
    } catch (e) {
      view.innerHTML = '';
      view.appendChild(h('div', { class: 'empty', style: 'padding:40px' }, 'PDF를 열지 못했습니다. 손상되었거나 암호가 걸린 파일일 수 있습니다.'));
    }
  };

  // 텍스트 추출 (예산 PDF 파싱 등) — 줄 단위로, 들여쓰기 유지
  P.extractText = async (bytes) => {
    if (!init()) throw new Error('PDF 모듈을 불러오지 못했습니다.');
    const doc = await lib().getDocument({ data: bytes, isEvalSupported: false }).promise;
    const out = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const tc = await page.getTextContent();
      // y좌표로 줄 묶기 (위→아래), 같은 줄은 x순
      const lines = [];
      for (const it of tc.items) {
        if (!it.str) continue;
        const y = Math.round(it.transform[5]);
        let ln = lines.find(l => Math.abs(l.y - y) <= 3);
        if (!ln) { ln = { y, parts: [] }; lines.push(ln); }
        ln.parts.push({ x: it.transform[4], s: it.str });
      }
      lines.sort((a, b) => b.y - a.y);
      for (const l of lines) { l.parts.sort((a, b) => a.x - b.x); out.push(l.parts.map(p => p.s).join('').replace(/\s+/g, ' ').trim()); }
      out.push('[[PAGE]]');
    }
    return out.join('\n');
  };

  P.isPdf = (name) => /\.pdf$/i.test(name || '');
})();
