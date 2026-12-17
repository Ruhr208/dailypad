/* 자동 업데이트 화면 (v3.2.0) — PC·휴대폰 공용
 * 켤 때(10초 뒤)와 하루 한 번, 업데이트 폴더에 새 버전이 있는지 확인 → 알림 → [지금 업데이트]
 * 검증(서명·손상·버전·호환)은 window.api.update* 쪽(PC: main/updater.js, 휴대폰: mobile/api.js)에서 함.
 */
'use strict';
(() => {
  const UP = App.Update = { info: null, avail: null, busy: false };
  const api = () => window.api || {};
  const supported = () => !!api().updateInfo;
  const fmtMB = (n) => !n ? '' : n < 1048576 ? Math.max(1, Math.round(n / 1024)) + 'KB' : (n / 1048576).toFixed(1) + 'MB';
  const cfg = () => { const s = App.db && App.db.settings; if (!s) return {}; if (!s.update) s.update = { auto: true }; return s.update; };

  UP.refreshInfo = async () => { if (!supported()) return null; try { UP.info = await api().updateInfo(); } catch (e) { UP.info = null; } UP.paint(); return UP.info; };

  UP.check = async ({ manual } = {}) => {
    if (!supported() || UP.busy) return null;
    UP.busy = true; UP.paint();
    try {
      const r = await api().updateCheck();
      cfg().lastCheck = new Date().toISOString(); App._applyingSync = true; try { App.save(); } finally { App._applyingSync = false; }
      if (!r || !r.ok) { if (manual) App.toast((r && r.error) || '업데이트를 확인하지 못했습니다.', 'err'); return r; }
      UP.avail = r.available ? r : null;
      if (!r.available) { if (manual) App.toast(`최신 버전(v${r.version})입니다.`); }
      else if (manual || cfg().skip !== r.version) UP.prompt(r);
      return r;
    } catch (e) { if (manual) App.toast(String(e.message || e), 'err'); return null; }
    finally { UP.busy = false; UP.paint(); }
  };

  const notesEl = (notes) => {
    if (!notes || !(notes.items || []).length) return h('div', { class: 'muted small' }, '변경 내용 정보가 없습니다.');
    return h('div', { class: 'upd-notes' }, notes.title ? h('div', { class: 'upd-title' }, notes.title) : null,
      h('ul', null, notes.items.map(([k, v]) => h('li', null, h('b', null, k), ' ', h('span', null, v)))));
  };

  UP.prompt = (r) => {
    let m;
    const cur = (UP.info && UP.info.version) || App.version || '';
    const blocked = r.needFull || r.needApk;
    m = App.modal({ title: `새 버전 v${r.version}이 있습니다`, width: 560, body: h('div', null,
      h('div', { class: 'upd-ver' }, h('span', null, `지금 v${cur}`), App.ic('arrowR', 'sm'), h('b', null, `v${r.version}`), r.size ? h('span', { class: 'muted small' }, ` · ${fmtMB(r.size)}`) : null),
      blocked ? h('div', { class: 'sync-note', style: 'margin:10px 0;color:var(--danger)' }, App.ic('alert', 'sm'), h('span', null, r.reason || '이 업데이트는 자동으로 적용할 수 없습니다.')) : null,
      notesEl(r.notes),
      !blocked ? h('div', { class: 'muted small', style: 'margin-top:10px;line-height:1.6' }, App.isMobile ? '받은 뒤 앱 화면이 새 버전으로 다시 열립니다. 데이터는 그대로입니다.' : '받은 파일을 검사한 뒤 프로그램을 다시 시작하면 적용됩니다. 적용 전에 자동 백업을 만들고, 새 버전이 켜지지 않으면 이전 버전으로 되돌립니다.') : null),
      foot: blocked ? [
        r.folderUrl ? h('button', { class: 'btn', onclick: () => api().openExternal(r.folderUrl) }, App.isMobile ? '새 앱 받으러 가기' : '설치 파일 받으러 가기') : null,
        h('button', { class: 'btn primary', onclick: () => m.close() }, '닫기')].filter(Boolean) : [
        h('button', { class: 'btn', onclick: () => { cfg().skip = r.version; App.save(); m.close(); } }, '이 버전 건너뛰기'),
        h('button', { class: 'btn', onclick: () => m.close() }, '나중에'),
        h('button', { class: 'btn primary', onclick: () => { m.close(); UP.download(r); } }, App.ic('download', 'sm'), '지금 업데이트')] });
  };

  // 받기·검사·준비 진행 창
  const progressModal = (title) => {
    const bar = h('div', { class: 'upd-bar' }, h('i')); const label = h('div', { class: 'muted small', style: 'margin-top:8px' }, '준비 중…');
    const m = App.modal({ title, width: 460, body: h('div', null, bar, label), foot: [] });
    const off = api().onUpdateProgress ? api().onUpdateProgress(({ pct, phase }) => { bar.firstChild.style.width = Math.round((pct || 0) * 100) + '%'; label.textContent = phase === 'download' ? '받는 중…' : phase === 'stage' || phase === 'unpack' ? '검사하고 준비하는 중…' : phase === 'done' ? '준비 완료' : '진행 중…'; }) : null;
    return { close: () => { try { off && off(); } catch (e) { /* */ } m.close(); } };
  };
  const finish = async (r) => {
    if (!r || !r.ok) { if (r && !r.canceled) App.toast(r.error || '업데이트를 준비하지 못했습니다.', 'err'); return; }
    await UP.refreshInfo();
    let m;
    if (App.isMobile || window.DP_WEB || (UP.info && UP.info.mobile)) {
      m = App.modal({ title: `v${r.version} 준비 완료`, width: 440, body: h('div', null, h('p', null, '지금 적용하면 앱 화면이 새 버전으로 다시 열립니다. 입력한 데이터는 그대로입니다.')),
        foot: [h('button', { class: 'btn', onclick: () => m.close() }, '나중에'), h('button', { class: 'btn primary', onclick: async () => { m.close(); if (App._dirty) await App._saveNow(); if (App.Sync && App.Sync.cfg().enabled) { try { await App.Sync.run({ reason: 'manual' }); } catch (e) { /* */ } } const a = await api().updateApply({ now: true }); if (!a.ok) App.toast(a.error, 'err'); else if (a.dry) App.toast('미리보기 환경이라 실제로 바꾸지는 않았습니다.', 'info'); } }, '지금 적용')] });
      return;
    }
    if (r.dry) { App.toast(`v${r.version} 업데이트 파일을 검사했습니다. (개발 실행이라 적용은 하지 않음)`, 'info'); return; }
    m = App.modal({ title: `v${r.version} 준비 완료`, width: 460, body: h('div', null, h('p', null, '프로그램을 다시 시작하면 새 버전이 적용됩니다.'), h('p', { class: 'muted small' }, '[끌 때 적용]을 고르면 오늘 일을 마치고 프로그램을 끌 때 적용됩니다.')),
      foot: [h('button', { class: 'btn', onclick: async () => { await api().updateApply({ now: false }); m.close(); App.toast('프로그램을 끌 때 업데이트가 적용됩니다.'); UP.paint(); } }, '끌 때 적용'),
        h('button', { class: 'btn primary', onclick: async () => { m.close(); if (App._dirty) await App._saveNow(); if (App.Sync && App.Sync.cfg().enabled) { try { await App.Sync.run({ reason: 'manual' }); } catch (e) { /* */ } } const a = await api().updateApply({ now: true }); if (!a.ok) App.toast(a.error, 'err'); } }, App.ic('refresh', 'sm'), '지금 다시 시작')] });
  };
  UP.download = async (r) => {
    if (UP.busy) return; UP.busy = true;
    const p = progressModal(`v${r.version} 업데이트`);
    let res; try { res = await api().updateDownload({ fileId: r.fileId }); } catch (e) { res = { ok: false, error: String(e.message || e) }; }
    p.close(); UP.busy = false; await finish(res);
  };
  UP.openFile = async () => {
    if (!supported()) return;
    const p = progressModal('업데이트 파일 열기');
    let res; try { res = await api().updateOpenFile(); } catch (e) { res = { ok: false, error: String(e.message || e) }; }
    p.close(); await finish(res);
  };

  // 왼쪽 메뉴 아래 알림
  UP.paint = () => {
    const el = document.getElementById('updBadge'); if (!el) return;
    const i = UP.info || {}; const staged = i.staged && i.staged.version;
    const show = staged || UP.avail;
    el.style.display = show ? '' : 'none';
    el.className = 'upd-badge' + (staged ? ' staged' : '');
    el.textContent = staged ? (App.isMobile ? `v${staged} 적용 대기` : `v${staged} · 다시 시작하면 적용`) : UP.avail ? `새 버전 v${UP.avail.version}` : '';
  };
  UP.badge = () => h('button', { id: 'updBadge', class: 'upd-badge', style: 'display:none', onclick: () => { const i = UP.info || {}; if (i.staged) finish({ ok: true, version: i.staged.version }); else if (UP.avail) UP.prompt(UP.avail); } });

  UP.start = async () => {
    if (!supported()) return;
    const i = await UP.refreshInfo();
    if (i && i.failed) App.toast('지난 업데이트를 적용하지 못해 이전 버전으로 되돌렸습니다. 업데이트 파일을 준 사람에게 알려 주세요.', 'err');
    if (cfg().auto === false || !(i && i.hasConfig)) return;
    const due = () => Date.now() - Date.parse(cfg().lastCheck || 0) > 20 * 3600000;
    setTimeout(() => { if (due()) UP.check(); }, 10000);
    setInterval(() => { if (due()) UP.check(); }, 3600000);
  };

  // 환경설정 › 업데이트
  UP.section = (section, toggle) => {
    const i = UP.info || {}; const c = cfg();
    const st = h('div', { class: 'sync-info' },
      h('div', { class: 'sync-kv' }, h('span', null, '지금 버전'), h('b', null, 'v' + (i.version || App.version || ''))),
      h('div', { class: 'sync-kv' }, h('span', null, '상태'), h('b', null, i.staged ? `v${i.staged.version} 적용 대기` : UP.avail ? `새 버전 v${UP.avail.version} 있음` : '최신')),
      h('div', { class: 'sync-kv' }, h('span', null, '마지막 확인'), h('b', null, c.lastCheck ? new Date(c.lastCheck).toLocaleString('ko-KR') : '없음')));
    const sec = section('업데이트', i.hasConfig ? '업데이트 폴더에 올라온 새 버전을 켤 때와 하루 한 번 확인합니다. 업데이트 파일은 개발자 서명을 확인한 뒤에만 적용됩니다.' : '연동설정 파일에 업데이트 폴더 정보가 없어 자동 확인을 하지 않습니다. 받은 업데이트 파일(.dppatch)을 직접 열어 적용할 수는 있습니다.', st,
      h('div', { class: 'opt-row' }, h('div', { class: 'grow' }, h('div', { style: 'font-weight:650' }, '자동으로 확인'), h('div', { class: 'muted small', style: 'margin-top:2px' }, '새 버전이 있으면 알려 줍니다. 설치는 [지금 업데이트]를 눌러야 진행됩니다.')),
        toggle(c.auto !== false, () => { c.auto = c.auto === false; App.save(); App.render(); })),
      h('div', { class: 'row wrap', style: 'gap:8px;margin-top:10px' },
        i.hasConfig ? h('button', { class: 'btn primary', onclick: (e) => { e.currentTarget.disabled = true; UP.check({ manual: true }).then(() => App.render()); } }, App.ic('refresh', 'sm'), '지금 확인') : null,
        h('button', { class: 'btn', onclick: () => UP.openFile() }, App.ic('upload', 'sm'), '업데이트 파일 직접 열기'),
        i.staged ? h('button', { class: 'btn', onclick: () => finish({ ok: true, version: i.staged.version }) }, '준비된 업데이트 적용') : null,
        i.web && window.api.webReset ? h('button', { class: 'btn', title: '받아 둔 업데이트를 지우고 처음 올린(GitHub) 버전으로 엽니다', onclick: async () => { if (await App.confirm('받아 둔 업데이트를 지우고 기본 버전으로 다시 열까요?\n(입력한 데이터는 그대로입니다)', { ok: '되돌리기' })) window.api.webReset(); } }, '기본 버전으로 되돌리기') : null),
      i.web && !i.hasConfig ? h('div', { class: 'muted small', style: 'margin-top:8px' }, 'PC 화면의 [휴대폰 연결 (QR)]을 다시 찍으면 업데이트 폴더 정보가 들어와 자동으로 확인합니다.') : null);
    return sec;
  };
})();
