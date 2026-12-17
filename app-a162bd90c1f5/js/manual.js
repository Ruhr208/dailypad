/* 업무 매뉴얼 (v1.1.2) : 게시판 + 글쓰기(서식·표·그림·첨부) + 인쇄/PDF + 한글(HWPX) 내보내기/가져오기 */
'use strict';
(() => {
  const { h, U } = App;
  const M = App.Manual = { mode: 'list', id: null, q: '', cat: '' };
  const list = () => App.db.manuals;
  const SIZES = [9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32];

  /* ───── HTML 정리 (붙여넣기·가져오기·표시에 공통) ───── */
  const ALLOWED = new Set(['P', 'DIV', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'SPAN', 'FONT', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'UL', 'OL', 'LI', 'IMG', 'H1', 'H2', 'H3', 'H4', 'HR', 'BLOCKQUOTE', 'SUB', 'SUP']);
  const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'TITLE', 'HEAD', 'SVG', 'MATH', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT']);
  const STYLE_OK = ['font-size', 'color', 'text-align', 'width', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'background-color', 'vertical-align'];
  M.clean = (html) => {
    const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
    const walk = (node) => {
      for (const c of [...node.childNodes]) {
        if (c.nodeType === 8) { c.remove(); continue; }
        if (c.nodeType !== 1) continue;
        if (DROP.has(c.tagName)) { c.remove(); continue; }
        walk(c);
        if (!ALLOWED.has(c.tagName)) { c.replaceWith(...c.childNodes); continue; }
        if (c.tagName === 'FONT') { // 오래된 <font> → span
          const sp = doc.createElement('span');
          if (c.getAttribute('color')) sp.style.color = c.getAttribute('color');
          sp.append(...c.childNodes); c.replaceWith(sp); continue;
        }
        const keep = {};
        if (c.tagName === 'IMG') { const src = c.getAttribute('src') || ''; if (!/^data:image\/(png|jpe?g|gif|bmp|webp);base64,/i.test(src)) { c.remove(); continue; } keep.src = src; }
        if (/^T[DH]$/.test(c.tagName)) { for (const a of ['colspan', 'rowspan']) if (c.getAttribute(a)) keep[a] = String(Math.min(50, parseInt(c.getAttribute(a), 10) || 1)); }
        const st = [];
        for (const k of STYLE_OK) { const v = c.style.getPropertyValue(k); if (v && !/url\(|expression/i.test(v)) st.push(`${k}:${v}`); }
        for (const a of [...c.attributes]) c.removeAttribute(a.name);
        for (const [k, v] of Object.entries(keep)) c.setAttribute(k, v);
        if (st.length) c.setAttribute('style', st.join(';'));
        if (c.tagName === 'TABLE') c.setAttribute('class', 'mn-tbl');
      }
    };
    walk(doc.body.firstChild);
    return doc.body.firstChild.innerHTML;
  };
  const textOf = (html) => { const d = document.createElement('div'); d.innerHTML = html || ''; return (d.textContent || '').replace(/\s+/g, ' ').trim(); };

  /* ───── 그림 넣기: 큰 그림은 줄여서 저장 ───── */
  const imgToData = (file) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const MAX = 1400; let { width: w, height: hh } = img;
        if (w <= MAX && hh <= MAX && file.size < 400 * 1024) return res(r.result);
        const k = Math.min(1, MAX / Math.max(w, hh)); w = Math.round(w * k); hh = Math.round(hh * k);
        const cv = document.createElement('canvas'); cv.width = w; cv.height = hh;
        const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, hh); ctx.drawImage(img, 0, 0, w, hh);
        res(cv.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = rej; img.src = r.result;
    };
    r.onerror = rej; r.readAsDataURL(file);
  });

  /* ───── 한글(HWPX)로 내보내기: 화면의 서식을 읽어 문단·표·그림 목록으로 바꿈 ───── */
  const rgbHex = (c) => { const m = String(c).match(/\d+/g); return m ? '#' + m.slice(0, 3).map(x => (+x).toString(16).padStart(2, '0')).join('') : '#000000'; };
  M.toModel = (title, html) => {
    const box = h('div', { class: 'mn-content', style: 'position:fixed;left:-10000px;top:0;width:794px;color:#000;background:#fff;font-size:11pt' });
    box.innerHTML = html; document.body.appendChild(box);
    const blocks = [];
    const runStyle = (el) => { const cs = getComputedStyle(el); return { b: (parseInt(cs.fontWeight, 10) || 400) >= 600, i: cs.fontStyle === 'italic', u: /underline/.test(cs.textDecorationLine || cs.textDecoration || ''), size: Math.round(parseFloat(cs.fontSize) * 0.75 * 2) / 2, color: rgbHex(cs.color) }; };
    const inlineRuns = (node, out, paras) => { // paras: [[runs]] — <br>마다 새 문단
      for (const c of node.childNodes) {
        if (c.nodeType === 3) { const t = c.textContent.replace(/\s+/g, ' '); if (t) paras[paras.length - 1].push({ text: t, ...runStyle(c.parentElement) }); }
        else if (c.nodeType === 1) {
          if (c.tagName === 'BR') { if (c.nextSibling) paras.push([]); } // 끝에 붙은 줄바꿈은 무시
          else if (c.tagName === 'IMG') out.push({ img: c });
          else inlineRuns(c, out, paras);
        }
      }
    };
    const alignOf = (el) => ({ left: 'LEFT', start: 'LEFT', center: 'CENTER', right: 'RIGHT', end: 'RIGHT', justify: 'JUSTIFY' }[getComputedStyle(el).textAlign] || 'LEFT');
    const imgBlock = (img) => { const m = img.src.match(/^data:image\/(\w+);base64,(.*)$/); if (!m) return null; return { type: 'img', ext: m[1], data: m[2], w: img.getBoundingClientRect().width || img.naturalWidth, h: img.getBoundingClientRect().height || img.naturalHeight, align: alignOf(img.parentElement) }; };
    const para = (el, prefix) => {
      const imgs = []; const paras = [[]];
      inlineRuns(el, imgs, paras);
      const al = alignOf(el);
      if (imgs.length && paras.every(p => !p.length)) { imgs.forEach(x => { const b = imgBlock(x.img); if (b) blocks.push(b); }); return; }
      paras.forEach((runs, i) => { if (prefix && i === 0) runs.unshift({ text: prefix, ...runStyle(el) }); blocks.push({ type: 'p', align: al, runs: runs.map(r => ({ ...r, text: i === 0 && runs.indexOf(r) === 0 ? r.text.replace(/^\s+/, '') : r.text })) }); });
      imgs.forEach(x => { const b = imgBlock(x.img); if (b) blocks.push(b); });
    };
    const walkBlock = (el) => {
      for (const c of el.childNodes) {
        if (c.nodeType === 3) { if (c.textContent.trim()) blocks.push({ type: 'p', runs: [{ text: c.textContent.trim(), ...runStyle(el) }] }); continue; }
        if (c.nodeType !== 1) continue;
        const tg = c.tagName;
        if (tg === 'TABLE') {
          const rows = [...c.rows].map(tr => [...tr.cells].map(td => { const ps = [[]]; inlineRuns(td, [], ps); return ps.map(r => r.length ? r : [{ text: '' }]); }));
          blocks.push({ type: 'table', rows });
        } else if (tg === 'UL' || tg === 'OL') {
          [...c.children].forEach((li, i) => para(li, tg === 'UL' ? '• ' : `${i + 1}. `));
        } else if (tg === 'IMG') { const b = imgBlock(c); if (b) blocks.push(b); }
        else if (tg === 'HR') blocks.push({ type: 'p', runs: [{ text: '─'.repeat(40), color: '#888888' }] });
        else if (tg === 'DIV' && c.querySelector('p,div,table,ul,ol,h1,h2,h3')) walkBlock(c);
        else para(c);
      }
    };
    walkBlock(box);
    box.remove();
    return { title, blocks };
  };

  /* ───── 한글 문서 가져오기 → HTML ───── */
  const esc = U.esc;
  M.fromHwp = (r) => {
    if (r.xml) { // HWPX: 글자 모양·정렬·표·그림까지
      const P = new DOMParser();
      const hd = r.header ? P.parseFromString(r.header, 'application/xml') : null;
      const chars = {}, paras = {};
      if (hd) {
        for (const c of hd.getElementsByTagName('hh:charPr')) chars[c.getAttribute('id')] = { size: (+c.getAttribute('height') || 1000) / 100, color: c.getAttribute('textColor') || '#000000', b: c.getElementsByTagName('hh:bold').length > 0, i: c.getElementsByTagName('hh:italic').length > 0, u: [...c.getElementsByTagName('hh:underline')].some(u => u.getAttribute('type') && u.getAttribute('type') !== 'NONE') };
        for (const p of hd.getElementsByTagName('hh:paraPr')) { const a = p.getElementsByTagName('hh:align')[0]; paras[p.getAttribute('id')] = a ? a.getAttribute('horizontal') : 'JUSTIFY'; }
      }
      const css = (id) => { const c = chars[id]; if (!c) return ''; const st = []; if (c.size && c.size !== 10) st.push(`font-size:${c.size}pt`); if (c.color && !/^#0{6}$/i.test(c.color) && c.color !== 'none') st.push(`color:${c.color}`); if (c.b) st.push('font-weight:700'); if (c.i) st.push('font-style:italic'); if (c.u) st.push('text-decoration:underline'); return st.join(';'); };
      const kids = (el, name) => [...el.childNodes].filter(n => n.nodeType === 1 && n.localName === name);
      const pHtml = (p) => {
        let inner = ''; const after = [];
        for (const run of kids(p, 'run')) {
          const st = css(run.getAttribute('charPrIDRef'));
          for (const n of run.childNodes) {
            if (n.nodeType !== 1) continue;
            if (n.localName === 't') { const t = esc(n.textContent); if (t) inner += st ? `<span style="${st}">${t}</span>` : t; }
            else if (n.localName === 'tbl') after.push(tblHtml(n));
            else if (n.localName === 'pic') { const im = n.getElementsByTagName('hc:img')[0]; const b = im && r.bin && r.bin[im.getAttribute('binaryItemIDRef')]; if (b) { const sz = n.getElementsByTagName('hp:curSz')[0]; const w = sz ? Math.round(+sz.getAttribute('width') / 75) : 0; after.push(`<p style="text-align:center"><img src="data:image/${b.ext === 'jpg' ? 'jpeg' : b.ext};base64,${b.data}"${w ? ` style="width:${Math.min(100, Math.round(w / 6.8))}%"` : ''}></p>`); } }
          }
        }
        const al = { CENTER: 'center', RIGHT: 'right', LEFT: 'left' }[paras[p.getAttribute('paraPrIDRef')]];
        return (inner || !after.length ? `<p${al ? ` style="text-align:${al}"` : ''}>${inner || '<br>'}</p>` : '') + after.join('');
      };
      const tblHtml = (tbl) => '<table class="mn-tbl"><tbody>' + kids(tbl, 'tr').map(tr => '<tr>' + kids(tr, 'tc').map(tc => {
        const sp = tc.getElementsByTagName('hp:cellSpan')[0];
        const cs = sp ? +sp.getAttribute('colSpan') : 1, rs = sp ? +sp.getAttribute('rowSpan') : 1;
        const sub = kids(tc, 'subList')[0];
        const inner = sub ? kids(sub, 'p').map(p => pHtml(p).replace(/^<p[^>]*>|<\/p>$/g, '')).join('<br>') : '';
        return `<td${cs > 1 ? ` colspan="${cs}"` : ''}${rs > 1 ? ` rowspan="${rs}"` : ''}>${inner || '<br>'}</td>`;
      }).join('') + '</tr>').join('') + '</tbody></table>';
      const out = [];
      for (const x of r.xml) { const d = P.parseFromString(x, 'application/xml'); for (const p of kids(d.documentElement, 'p')) out.push(pHtml(p)); }
      return out.join('');
    }
    // HWP(5.0): 문단과 표 (글자 서식 제외)
    const blocks = r.blocks || (r.lines || []).map(t => ({ type: 'p', text: t }));
    return blocks.map(b => b.type === 'table'
      ? '<table class="mn-tbl"><tbody>' + b.rows.map(row => '<tr>' + row.map(c => `<td>${esc(c) || '<br>'}</td>`).join('') + '</tr>').join('') + '</tbody></table>'
      : `<p>${esc(b.text) || '<br>'}</p>`).join('');
  };
  async function importHwp() {
    if (!window.api.parseHwp) { App.toast('한글 문서는 프로그램(exe)에서만 가져올 수 있습니다.', 'info'); return; }
    const f = await window.api.pickRead({ filters: [{ name: '한글 문서', extensions: ['hwp', 'hwpx'] }] });
    if (!f.ok) return;
    const bin = Uint8Array.from(atob(f.base64), c => c.charCodeAt(0));
    const r = await window.api.parseHwp({ data: bin, name: f.name });
    if (!r.ok) { App.toast('한글 문서를 읽지 못했습니다: ' + (r.error || ''), 'err'); return; }
    const html = M.clean(M.fromHwp(r));
    const id = U.uid();
    list().unshift({ id, title: f.name.replace(/\.(hwpx?|HWPX?)$/, ''), cat: '', html, attachments: [], createdAt: Date.now(), updatedAt: Date.now(), imported: true });
    App.save(); M.mode = 'edit'; M.id = id; M.dirty = false; App.render();
    App.toast(/\.hwp$/i.test(f.name) ? '가져왔습니다. (HWP 파일은 글자 서식 없이 문단과 표만 가져옵니다)' : '한글 문서를 가져왔습니다. 확인 후 저장해 주세요.', 'info');
  }

  /* ───── 인쇄 / PDF / 한글 ───── */
  const PRINT_CSS = `.mn-content { font-size: 11pt; line-height: 1.7; } .mn-content p { margin: 0 0 4px; } .mn-content img { max-width: 100%; }
    table.mn-tbl { border-collapse: collapse; width: 100%; margin: 6px 0; } table.mn-tbl td, table.mn-tbl th { border: 1px solid #555; padding: 5px 8px; vertical-align: top; }
    .meta { color: #666; font-size: 11px; margin-bottom: 16px; padding-bottom: 8px; border-bottom: 2px solid #222; } .att { margin-top: 24px; padding-top: 8px; border-top: 1px solid #aaa; font-size: 11px; color: #444; }`;
  const printHtml = (d) => App.printDoc(d.title, `<h1>${esc(d.title || '제목 없음')}</h1><div class="meta">${d.cat ? esc(d.cat) + ' · ' : ''}최종 수정 ${esc(U.fmtStamp(d.updatedAt))}</div><div class="mn-content">${M.clean(d.html)}</div>${(d.attachments || []).length ? `<div class="att"><b>첨부파일</b> ${d.attachments.map(a => esc(a.name)).join(', ')}</div>` : ''}`, PRINT_CSS);
  M.print = (d, pdf) => window.api.print({ html: printHtml(d), pdf, fileName: d.title || '업무매뉴얼' });
  M.exportHwp = async (d) => {
    if (window.api.browserMode) { App.toast('한글 내보내기는 프로그램(exe)에서만 사용할 수 있습니다.', 'info'); return; }
    const model = M.toModel(d.title || '', M.clean(d.html));
    const r = await window.api.exportHwpx({ model, fileName: d.title || '업무매뉴얼' });
    if (r.ok) App.toast('한글 문서(HWPX)로 저장했습니다.'); else if (!r.canceled) App.toast(r.error || '내보내기에 실패했습니다.', 'err');
  };

  const attachList = (d, editable) => {
    const box = h('div', { class: 'mn-att' },
      h('div', { class: 'mn-att-head' }, App.ic('clip', 'sm'), h('b', null, '첨부파일'), h('span', { class: 'muted small' }, `${(d.attachments || []).length}개`),
        editable ? h('button', { class: 'btn sm', style: 'margin-left:auto', onclick: async () => {
          const got = await window.api.pickAttach('manual-' + d.id);
          if (got && got.length) { d.attachments = [...(d.attachments || []), ...got]; M.dirty = true; App.render(); }
        } }, App.ic('plus', 'sm'), '파일 첨부') : null),
      (d.attachments || []).length ? h('div', { class: 'mn-att-list' }, d.attachments.map(a => h('div', { class: 'mn-att-item' },
        App.ic('file', 'sm'), h('span', { class: 'grow', style: 'cursor:pointer', onclick: () => window.api.openAttach(a.rel), title: '눌러서 열기' }, a.name), h('span', { class: 'muted small' }, a.size > 1048576 ? (a.size / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(a.size / 1024)) + 'KB'),
        App.PDF && App.PDF.isPdf(a.name) ? h('button', { class: 'btn ghost sm icon', html: App.icon('eye', 'sm'), title: '미리보기', onclick: (e) => { e.stopPropagation(); App.PDF.open({ rel: a.rel }, a.name); } }) : null,
        editable ? h('button', { class: 'btn ghost sm icon', html: App.icon('x', 'sm'), title: '첨부 삭제', onclick: async (e) => { e.stopPropagation(); if (!(await App.confirm(`'${a.name}' 첨부파일을 삭제할까요?`, { danger: true, ok: '삭제' }))) return; d.attachments = d.attachments.filter(x => x !== a); d._removed = [...(d._removed || []), a.rel]; M.dirty = true; App.render(); } }) : null)))
        : h('div', { class: 'muted small', style: 'padding:6px 2px' }, editable ? '업무에 필요한 양식·자료 파일을 여기로 드래그하거나 [파일 첨부]로 넣을 수 있습니다.' : '첨부파일이 없습니다.'));
    if (editable) App.attachDrop(box, 'manual-' + d.id, (files) => { d.attachments = [...(d.attachments || []), ...files]; M.dirty = true; App.render(); });
    return box;
  };

  /* ───── 목록 ───── */
  function renderList(root) {
    root.appendChild(App.pageHead('업무 매뉴얼', '업무 절차와 노하우를 글·표·그림으로 정리해 두는 게시판입니다. 한글 문서로 내보내거나 가져올 수 있어요.', [
      h('button', { class: 'btn', onclick: importHwp }, App.ic('hwp', 'sm'), '한글 문서 가져오기'),
      h('button', { class: 'btn primary', onclick: () => { M.mode = 'edit'; M.id = null; M.draft = null; M.dirty = false; App.render(); } }, App.ic('plus', 'sm'), '새 매뉴얼')]));
    const cats = [...new Set(list().map(d => d.cat).filter(Boolean))].sort();
    const q = h('input', { class: 'input sm mn-search', placeholder: '제목·내용 검색', value: M.q, style: 'width:220px', oninput: U.debounce((e) => { M.q = e.target.value; App.render(); setTimeout(() => { const i = document.querySelector('.mn-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 250) });
    root.appendChild(h('div', { class: 'pc-bar' },
      h('div', { class: 'row wrap', style: 'gap:6px' }, h('button', { class: 'pc-cat' + (!M.cat ? ' on' : ''), onclick: () => { M.cat = ''; App.render(); } }, `전체 ${list().length}`),
        cats.map(c => h('button', { class: 'pc-cat' + (M.cat === c ? ' on' : ''), onclick: () => { M.cat = M.cat === c ? '' : c; App.render(); } }, c))),
      h('div', { class: 'grow' }), q));
    let rows = list().filter(d => !M.cat || d.cat === M.cat);
    if (M.q) { const k = M.q.toLowerCase(); rows = rows.filter(d => ((d.title || '') + ' ' + textOf(d.html)).toLowerCase().includes(k)); }
    rows.sort((a, b) => (!!b.pinned - !!a.pinned) || (b.updatedAt - a.updatedAt));
    const open = (d) => { M.mode = 'view'; M.id = d.id; d.views = (d.views || 0) + 1; App.save(); App.render(); };
    const n0 = rows.filter(d => !d.pinned).length; let n = n0 + 1;
    root.appendChild(h('div', { class: 'card', style: 'padding:0;overflow:hidden' }, h('table', { class: 'tbl mn-board' },
      h('thead', null, h('tr', null, h('th', { style: 'width:64px;text-align:center' }, '번호'), h('th', { style: 'width:120px' }, '분류'), h('th', null, '제목'), h('th', { style: 'width:70px;text-align:center' }, '첨부'), h('th', { style: 'width:120px' }, '작성일'), h('th', { style: 'width:120px' }, '수정일'), h('th', { style: 'width:64px;text-align:center' }, '조회'))),
      h('tbody', null, rows.length ? rows.map(d => h('tr', { class: d.pinned ? 'pinned' : '', onclick: () => open(d) },
        h('td', { style: 'text-align:center' }, d.pinned ? h('span', { class: 'mn-notice' }, '고정') : String(--n)),
        h('td', null, d.cat ? h('span', { class: 'chip', style: App.chipStyle('blue') }, d.cat) : h('span', { class: 'muted' }, '-')),
        h('td', null, h('div', { class: 'mn-title' }, d.title || '제목 없음'), h('div', { class: 'muted small mn-snip' }, textOf(d.html).slice(0, 90))),
        h('td', { style: 'text-align:center' }, (d.attachments || []).length ? h('span', { class: 'muted', style: 'display:inline-flex;gap:3px;align-items:center' }, App.ic('clip', 'sm'), String(d.attachments.length)) : ''),
        h('td', { class: 'muted' }, U.fmtDate(U.ymd(new Date(d.createdAt)))),
        h('td', { class: 'muted' }, U.fmtDate(U.ymd(new Date(d.updatedAt)))),
        h('td', { class: 'muted', style: 'text-align:center' }, String(d.views || 0))))
        : h('tr', null, h('td', { colspan: 7, class: 'empty', style: 'padding:56px' }, M.q || M.cat ? '조건에 맞는 매뉴얼이 없습니다.' : '등록된 매뉴얼이 없습니다. [새 매뉴얼]을 눌러 첫 매뉴얼을 작성해 보세요.'))))));
  }

  /* ───── 보기 ───── */
  function renderView(root) {
    const d = list().find(x => x.id === M.id); if (!d) { M.mode = 'list'; return renderList(root); }
    root.appendChild(App.pageHead('업무 매뉴얼', null, [
      h('button', { class: 'btn', onclick: () => { M.mode = 'list'; App.render(); } }, App.ic('chevL', 'sm'), '목록'),
      h('button', { class: 'btn', onclick: () => M.print(d, false) }, App.ic('print', 'sm'), '인쇄'),
      h('button', { class: 'btn', onclick: () => M.print(d, true) }, App.ic('pdf', 'sm'), 'PDF'),
      h('button', { class: 'btn', onclick: () => M.exportHwp(d) }, App.ic('hwp', 'sm'), '한글로 내보내기'),
      h('button', { class: 'btn primary', onclick: () => { M.mode = 'edit'; M.dirty = false; App.render(); } }, App.ic('edit', 'sm'), '수정')]));
    const more = h('button', { class: 'btn ghost sm icon', html: App.icon('more', 'sm') });
    more.onclick = () => App.menu(more, [
      { text: d.pinned ? '맨 위 고정 해제' : '맨 위에 고정', icon: 'pin', onClick: () => { d.pinned = !d.pinned; App.save(); App.render(); } },
      { text: '삭제', icon: 'trash', danger: true, onClick: async () => { if (!(await App.confirm(`'${d.title}' 매뉴얼을 삭제할까요?\n첨부파일도 함께 삭제됩니다.`, { danger: true, ok: '삭제' }))) return; for (const a of d.attachments || []) window.api.deleteAttach(a.rel); App.db.manuals = list().filter(x => x.id !== d.id); App.save(); M.mode = 'list'; App.render(); App.toast('삭제되었습니다.'); } },
    ], { align: 'right' });
    const body = h('div', { class: 'mn-content mn-view' }); body.innerHTML = M.clean(d.html) || '<p class="muted">내용이 없습니다.</p>';
    root.appendChild(h('div', { class: 'card mn-paper' },
      h('div', { class: 'mn-vhead' }, h('div', { class: 'grow' }, d.cat ? h('span', { class: 'chip', style: App.chipStyle('blue') + 'margin-bottom:8px' }, d.cat) : null, h('h2', { class: 'mn-vtitle' }, d.pinned ? h('span', { class: 'mn-notice', style: 'margin-right:8px' }, '고정') : null, d.title || '제목 없음'),
        h('div', { class: 'muted small' }, `작성 ${U.fmtStamp(d.createdAt)} · 수정 ${U.fmtStamp(d.updatedAt)} · 조회 ${d.views || 0}`)), more),
      body, attachList(d, false)));
  }

  /* ───── 글쓰기 / 수정 ───── */
  function renderEdit(root) {
    const orig = M.id ? list().find(x => x.id === M.id) : null;
    if (!M.draft || M.draft.id !== (orig ? orig.id : M.draft && M.draft.id)) M.draft = orig ? U.clone(orig) : { id: U.uid(), title: '', cat: '', html: '', attachments: [] };
    const d = M.draft;
    const leave = async (to) => {
      if (M.dirty && !(await App.confirm('저장하지 않은 내용이 있습니다. 나갈까요?', { ok: '저장하지 않고 나가기', danger: true }))) return;
      // 새로 첨부했다가 저장 안 한 파일 정리
      const keep = new Set(((orig && orig.attachments) || []).map(a => a.rel));
      for (const a of d.attachments || []) if (!keep.has(a.rel)) window.api.deleteAttach(a.rel);
      M.draft = null; M.dirty = false; M.mode = to; if (to === 'list' && !orig) M.id = null; App.render();
    };
    const ed = h('div', { class: 'mn-content mn-editor', contenteditable: 'true', spellcheck: 'false', 'data-ph': '내용을 입력하세요. 위 도구로 글씨 크기·굵게·밑줄·정렬을 바꾸고 표와 그림을 넣을 수 있습니다.' });
    ed.innerHTML = M.clean(d.html) || '<p><br></p>';
    const sync = () => { d.html = ed.innerHTML; M.dirty = true; };
    ed.addEventListener('input', sync);
    const title = h('input', { class: 'input mn-title-in', value: d.title, placeholder: '제목을 입력하세요', oninput: (e) => { d.title = e.target.value; M.dirty = true; } });
    const cats = [...new Set(list().map(x => x.cat).filter(Boolean))];
    const dl = h('datalist', { id: 'mn-cats' }, cats.map(c => h('option', { value: c })));
    const cat = h('input', { class: 'input', value: d.cat || '', placeholder: '분류 (예: 시설, 예산, 계약)', list: 'mn-cats', style: 'width:220px', oninput: (e) => { d.cat = e.target.value; M.dirty = true; } });

    // 선택 영역 기억 (도구 버튼을 눌러도 커서 위치 유지)
    let saved = null;
    const keepSel = () => { const s = getSelection(); if (s.rangeCount && ed.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange(); };
    document.addEventListener('selectionchange', keepSel);
    const restore = () => { ed.focus(); if (saved) { const s = getSelection(); s.removeAllRanges(); s.addRange(saved); } };
    const cmd = (c, v) => { restore(); document.execCommand('styleWithCSS', false, true); document.execCommand(c, false, v); sync(); updTools(); };
    const tbtn = (icon, title, fn, extra = {}) => h('button', { class: 'mn-tb', title, html: App.icon(icon, 'sm'), onmousedown: (e) => e.preventDefault(), onclick: fn, ...extra });
    const setSize = (pt) => {
      restore();
      const s = getSelection(); if (!s.rangeCount) return;
      if (s.isCollapsed) { // 커서만 있으면 이어 쓸 글자에 적용
        const sp = h('span', { style: `font-size:${pt}pt` }, '​'); s.getRangeAt(0).insertNode(sp);
        const r = document.createRange(); r.setStart(sp.firstChild, 1); r.collapse(true); s.removeAllRanges(); s.addRange(r);
      } else {
        document.execCommand('styleWithCSS', false, false); document.execCommand('fontSize', false, '7');
        const made = [];
        ed.querySelectorAll('font[size="7"]').forEach(f => { const sp = document.createElement('span'); sp.style.fontSize = pt + 'pt'; sp.append(...f.childNodes); f.replaceWith(sp); made.push(sp); sp.querySelectorAll('span').forEach(x => { x.style.fontSize = ''; if (!x.getAttribute('style')) x.replaceWith(...x.childNodes); }); });
        if (made.length) { // 바뀐 글자를 다시 선택해 두어 이어서 굵게·밑줄 등을 줄 수 있게
          const r = document.createRange(); r.setStartBefore(made[0]); r.setEndAfter(made[made.length - 1]);
          s.removeAllRanges(); s.addRange(r); saved = r.cloneRange();
        }
      }
      sync(); updTools();
    };
    const sizeSel = h('select', { class: 'mn-size', title: '글씨 크기', onchange: (e) => setSize(+e.target.value) }, SIZES.map(s => h('option', { value: s }, s + 'pt')));
    const colorBtn = h('button', { class: 'mn-tb mn-color', title: '글자 색', onmousedown: (e) => e.preventDefault() }, h('span', { class: 'mn-a' }, '가'), h('i', { class: 'mn-cbar' }));
    const COLS = ['#000000', '#444444', '#888888', '#e03131', '#f76707', '#d4a106', '#2f9e44', '#1971c2', '#3b5bdb', '#9c36b5', '#c2255c', '#0c8599'];
    colorBtn.onclick = () => App.pop(colorBtn, h('div', { class: 'mn-colors' }, COLS.map(c => h('button', { style: `background:${c}`, title: c, onmousedown: (e) => e.preventDefault(), onclick: () => { App.closePop(); cmd('foreColor', c); colorBtn.querySelector('.mn-cbar').style.background = c; } }))));
    const tablePick = () => {
      const grid = h('div', { class: 'mn-tgrid' }); const lbl = h('div', { class: 'small muted', style: 'text-align:center;margin-top:6px' }, '표 크기를 고르세요');
      for (let r = 1; r <= 8; r++) for (let c = 1; c <= 8; c++) grid.appendChild(h('i', { 'data-r': r, 'data-c': c, onmouseenter: () => { grid.querySelectorAll('i').forEach(x => x.classList.toggle('on', +x.dataset.r <= r && +x.dataset.c <= c)); lbl.textContent = `${r}줄 × ${c}칸`; }, onclick: () => { App.closePop(); insertTable(r, c); } }));
      App.pop(tblBtn, h('div', { style: 'padding:4px' }, grid, lbl));
    };
    const insertTable = (r, c) => {
      const html = `<table class="mn-tbl"><tbody>${Array.from({ length: r }, () => `<tr>${'<td><br></td>'.repeat(c)}</tr>`).join('')}</tbody></table><p><br></p>`;
      cmd('insertHTML', html);
    };
    const tblBtn = tbtn('table', '표 넣기', () => tablePick());
    const imgIn = h('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none', onchange: async (e) => { for (const f of e.target.files) { try { const src = await imgToData(f); cmd('insertHTML', `<img src="${src}" style="width:60%">`); } catch (err) { App.toast('그림을 넣지 못했습니다.', 'err'); } } e.target.value = ''; } });
    // 표 편집 (커서가 표 안에 있을 때)
    const curCell = () => { const s = getSelection(); let n = s.anchorNode; while (n && n !== ed) { if (n.nodeType === 1 && /^T[DH]$/.test(n.tagName)) return n; n = n.parentNode; } return null; };
    const tblOps = h('div', { class: 'mn-tops' });
    const tOp = (label, fn) => h('button', { class: 'mn-tb txt', onmousedown: (e) => e.preventDefault(), onclick: () => { restore(); const td = curCell(); if (!td) return; fn(td, td.closest('table'), td.parentElement); sync(); updTools(); } }, label);
    tblOps.append(h('span', { class: 'small muted', style: 'margin:0 4px' }, '표:'),
      tOp('위에 줄', (td, t, tr) => { const n = tr.cloneNode(true); n.querySelectorAll('td,th').forEach(x => { x.innerHTML = '<br>'; }); tr.before(n); }),
      tOp('아래 줄', (td, t, tr) => { const n = tr.cloneNode(true); n.querySelectorAll('td,th').forEach(x => { x.innerHTML = '<br>'; }); tr.after(n); }),
      tOp('왼쪽 칸', (td, t) => { const i = td.cellIndex; [...t.rows].forEach(r => { const c = r.cells[Math.min(i, r.cells.length - 1)]; const n = document.createElement(c.tagName); n.innerHTML = '<br>'; c.before(n); }); }),
      tOp('오른쪽 칸', (td, t) => { const i = td.cellIndex; [...t.rows].forEach(r => { const c = r.cells[Math.min(i, r.cells.length - 1)]; const n = document.createElement(c.tagName); n.innerHTML = '<br>'; c.after(n); }); }),
      tOp('줄 삭제', (td, t, tr) => { if (t.rows.length > 1) tr.remove(); else t.remove(); }),
      tOp('칸 삭제', (td, t) => { const i = td.cellIndex; if (t.rows[0].cells.length <= 1) { t.remove(); return; } [...t.rows].forEach(r => { if (r.cells[i]) r.cells[i].remove(); }); }),
      tOp('머리글 칸', (td, t, tr) => { [...tr.cells].forEach(c => { const n = document.createElement(c.tagName === 'TH' ? 'td' : 'th'); n.innerHTML = c.innerHTML; c.replaceWith(n); }); }),
      tOp('표 삭제', (td, t) => t.remove()));
    // 그림 크기 (그림을 누르면)
    let selImg = null;
    const imgOps = h('div', { class: 'mn-tops' }, h('span', { class: 'small muted', style: 'margin:0 4px' }, '그림:'),
      ...[25, 50, 75, 100].map(p => h('button', { class: 'mn-tb txt', onmousedown: (e) => e.preventDefault(), onclick: () => { if (selImg) { selImg.style.width = p + '%'; sync(); } } }, p + '%')),
      h('button', { class: 'mn-tb txt', onmousedown: (e) => e.preventDefault(), onclick: () => { if (selImg) { selImg.remove(); selImg = null; sync(); updTools(); } } }, '삭제'));
    ed.addEventListener('click', (e) => { ed.querySelectorAll('img.sel').forEach(x => x.classList.remove('sel')); if (e.target.tagName === 'IMG') { selImg = e.target; selImg.classList.add('sel'); } else selImg = null; updTools(); });
    const states = {};
    const toggleBtn = (icon, title, c) => { const b = tbtn(icon, title, () => cmd(c)); states[c] = b; return b; };
    const alignBtns = [['alignL', '왼쪽 정렬', 'justifyLeft'], ['alignC', '가운데 정렬', 'justifyCenter'], ['alignR', '오른쪽 정렬', 'justifyRight']].map(([i, t, c]) => toggleBtn(i, t, c));
    const updTools = () => {
      for (const [c, b] of Object.entries(states)) { let on = false; try { on = document.queryCommandState(c); } catch (e) { /* */ } b.classList.toggle('on', on); }
      tblOps.style.display = curCell() ? '' : 'none';
      imgOps.style.display = selImg ? '' : 'none';
      const s = getSelection(); const n = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
      if (n && ed.contains(n)) { const pt = Math.round(parseFloat(getComputedStyle(n).fontSize) * 0.75); const best = SIZES.reduce((a, b) => Math.abs(b - pt) < Math.abs(a - pt) ? b : a, 11); sizeSel.value = best; }
    };
    ed.addEventListener('keyup', updTools); ed.addEventListener('mouseup', updTools);
    // 붙여넣기: 그림은 그대로, 글은 서식 정리
    ed.addEventListener('paste', async (e) => {
      const cd = e.clipboardData; if (!cd) return;
      const files = [...cd.files].filter(f => f.type.startsWith('image/'));
      if (files.length) { e.preventDefault(); for (const f of files) cmd('insertHTML', `<img src="${await imgToData(f)}" style="width:60%">`); return; }
      const html = cd.getData('text/html');
      if (html) { e.preventDefault(); cmd('insertHTML', M.clean(html.replace(/<!--StartFragment-->|<!--EndFragment-->/g, ''))); }
    });
    ed.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') { e.preventDefault(); const td = curCell(); if (td) { const cells = [...td.closest('table').querySelectorAll('td,th')]; const nx = cells[cells.indexOf(td) + (e.shiftKey ? -1 : 1)]; if (nx) { const r = document.createRange(); r.selectNodeContents(nx); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } } else cmd('insertText', '    '); }
      if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); saveBtn.click(); }
    });

    const toolbar = h('div', { class: 'mn-toolbar' },
      sizeSel, h('span', { class: 'mn-sep' }),
      toggleBtn('bold', '굵게 (Ctrl+B)', 'bold'), toggleBtn('italic', '기울임 (Ctrl+I)', 'italic'), toggleBtn('underline', '밑줄 (Ctrl+U)', 'underline'), colorBtn,
      h('span', { class: 'mn-sep' }), ...alignBtns,
      h('span', { class: 'mn-sep' }), toggleBtn('list', '글머리 목록', 'insertUnorderedList'), toggleBtn('olist', '번호 목록', 'insertOrderedList'),
      h('span', { class: 'mn-sep' }), tblBtn, tbtn('image', '그림 넣기', () => { keepSel(); imgIn.click(); }), tbtn('hr', '구분선', () => cmd('insertHorizontalRule')),
      h('span', { class: 'mn-sep' }), tbtn('undo', '되돌리기 (Ctrl+Z)', () => cmd('undo')), imgIn,
      h('div', { class: 'mn-sub' }, tblOps, imgOps));

    const saveBtn = h('button', { class: 'btn primary', onclick: () => {
      d.html = M.clean(ed.innerHTML.replace(/​/g, ''));
      if (!d.title.trim()) { App.toast('제목을 입력해 주세요.', 'info'); title.focus(); return; }
      for (const rel of d._removed || []) window.api.deleteAttach(rel);
      delete d._removed;
      const now = Date.now();
      if (orig) Object.assign(orig, d, { title: d.title.trim(), updatedAt: now });
      else list().unshift({ ...d, title: d.title.trim(), createdAt: now, updatedAt: now, views: 0 });
      App.save(); M.id = d.id; M.draft = null; M.dirty = false; M.mode = 'view'; App.render(); App.toast('저장이 완료되었습니다.');
    } }, App.ic('check', 'sm'), '저장');
    root.appendChild(App.pageHead(orig ? '매뉴얼 수정' : '새 매뉴얼', null, [
      h('button', { class: 'btn', onclick: () => leave(orig ? 'view' : 'list') }, '취소'),
      h('button', { class: 'btn', title: '지금 내용 그대로 인쇄', onclick: () => M.print({ ...d, html: ed.innerHTML, updatedAt: Date.now() }, false) }, App.ic('print', 'sm'), '인쇄'),
      h('button', { class: 'btn', onclick: () => M.print({ ...d, html: ed.innerHTML, updatedAt: Date.now() }, true) }, App.ic('pdf', 'sm'), 'PDF'),
      h('button', { class: 'btn', onclick: () => M.exportHwp({ ...d, html: ed.innerHTML }) }, App.ic('hwp', 'sm'), '한글로 내보내기'),
      saveBtn]));
    root.appendChild(h('div', { class: 'card mn-paper' },
      h('div', { class: 'row', style: 'gap:10px;margin-bottom:12px' }, title, cat, dl),
      toolbar, ed, attachList(d, true)));
    setTimeout(() => { updTools(); if (!d.title) title.focus(); }, 30);
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* */ }
    // 페이지를 떠나면 선택 감시 해제
    const stop = new MutationObserver(() => { if (!document.body.contains(ed)) { document.removeEventListener('selectionchange', keepSel); stop.disconnect(); } });
    stop.observe(document.getElementById('page'), { childList: true });
  }

  App.pages.manual = {
    render(root, params) {
      if (M._p !== params) { // 메뉴에서 새로 들어오면 목록부터 (작성 중인 글은 유지)
        M._p = params;
        if (params && params.id) { M.mode = 'view'; M.id = params.id; } else if (!(M.mode === 'edit' && M.dirty)) { M.mode = 'list'; M.draft = null; }
      }
      if (M.mode === 'edit') renderEdit(root);
      else if (M.mode === 'view') renderView(root);
      else renderList(root);
    },
  };
})();
