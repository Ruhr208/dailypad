/* PC ↔ 구글 드라이브 ↔ 모바일 동기화 (v3.0.0)
 * - 드라이브의 앱 전용 숨김 폴더(appDataFolder)에 'dailypad-sync.dps' 한 개 + 첨부파일(att_*)을 둡니다.
 * - 파일은 Daily Pad 비밀번호로 만든 키(PBKDF2-SHA256 → AES-256-GCM, gzip 압축)로 암호화합니다.
 * - 변경 확인: 드라이브 파일의 rev(appProperties)·수정 시각만 먼저 확인하고, 바뀌었을 때만 내려받습니다.
 * - 병합: 마지막으로 맞춘 상태(base)와 이 기기(local)·드라이브(remote)를 비교하는 3-way 병합.
 *   한쪽만 바꾼 것은 그대로 반영, 같은 항목(같은 id의 같은 칸)을 양쪽에서 바꾼 경우만 더 나중에 고친 쪽을 택하고 기록합니다.
 * PC(Electron)와 모바일(Capacitor)이 같은 코드를 씁니다. 기기별 차이는 window.api.drive* 등에서 처리.
 */
'use strict';
(() => {
  const S = App.Sync = { busy: false, status: 'off', message: '', conflicts: [] };
  const FILE = 'dailypad-sync.dps';
  const ITER = 210000;
  // 기기마다 달라야 하는 값(화면 설정·표시 상태)은 동기화하지 않음
  S.LOCAL = ['settings', 'layouts', 'taskView', 'budget.view', 'annual.view', 'cards.view', 'vendors.view', 'personal.view', 'ai.models'];

  /* ── 유틸 ── */
  const enc = new TextEncoder();
  const b64 = (buf) => { const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const streamBytes = async (bytes, tf) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(tf)).arrayBuffer());
  const gz = (str) => streamBytes(enc.encode(str), new CompressionStream('gzip'));
  const gunz = async (bytes) => new TextDecoder().decode(await streamBytes(bytes, new DecompressionStream('gzip')));
  const clone = (v) => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
  const setPath = (o, p, v) => { const ks = p.split('.'); let a = o; for (let i = 0; i < ks.length - 1; i++) { if (a[ks[i]] == null || typeof a[ks[i]] !== 'object') a[ks[i]] = {}; a = a[ks[i]]; } if (v === undefined) delete a[ks[ks.length - 1]]; else a[ks[ks.length - 1]] = v; };
  S.sha = async (str) => b64(await crypto.subtle.digest('SHA-256', enc.encode(str))).replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);

  /* ── 암호화 ── */
  S.deriveKey = async (pw, saltB64) => {
    const base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
    return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(saltB64), iterations: ITER }, base, 256));
  };
  S.newSalt = () => b64(crypto.getRandomValues(new Uint8Array(16)));
  const aes = (keyB64) => crypto.subtle.importKey('raw', unb64(keyB64), 'AES-GCM', false, ['encrypt', 'decrypt']);
  S.seal = async (obj, key, salt) => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(key), await gz(JSON.stringify(obj)));
    return JSON.stringify({ format: 'dailypad-sync', v: 1, salt, iter: ITER, iv: b64(iv), ct: b64(ct) });
  };
  S.header = (text) => { const o = JSON.parse(text); if (o.format !== 'dailypad-sync') throw new Error('Daily Pad 동기화 파일이 아닙니다.'); return o; };
  S.open = async (text, key) => {
    const o = S.header(text);
    let plain; try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, await aes(key), unb64(o.ct)); }
    catch (e) { const err = new Error('동기화 비밀번호가 맞지 않습니다.'); err.badKey = true; throw err; }
    return JSON.parse(await gunz(new Uint8Array(plain)));
  };

  /* ── 3-way 병합 ── */
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isIdArr = (a) => Array.isArray(a) && a.every(x => isObj(x) && x.id != null);
  S.merge3 = (base, local, remote, prefer) => {
    const cache = new WeakMap();
    const canon = (v) => {
      if (v === undefined) return 'u'; if (v === null || typeof v !== 'object') return JSON.stringify(v);
      if (cache.has(v)) return cache.get(v);
      const s = Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
      cache.set(v, s); return s;
    };
    const conflicts = [];
    const m = (b, l, r, path) => {
      const cl = canon(l), cr = canon(r); if (cl === cr) return l;
      const cb = canon(b); if (cb === cl) return r; if (cb === cr) return l;
      if (isObj(l) && isObj(r)) {
        const bb = isObj(b) ? b : {}; const o = {};
        new Set([...Object.keys(l), ...Object.keys(r)]).forEach(k => { const v = m(bb[k], l[k], r[k], path ? path + '.' + k : k); if (v !== undefined) o[k] = v; });
        return o;
      }
      if (Array.isArray(l) && Array.isArray(r) && isIdArr(l) && isIdArr(r) && (l.length || r.length)) {
        const key = (x) => String(x.id);
        const mb = new Map((isIdArr(b) ? b : []).map(x => [key(x), x])), ml = new Map(l.map(x => [key(x), x])), mr = new Map(r.map(x => [key(x), x]));
        const oL = l.map(key), oR = r.map(key), oB = [...mb.keys()];
        const lOrderSame = oL.join('\u0001') === oB.filter(k => ml.has(k)).join('\u0001');
        const first = lOrderSame ? oR : oL, second = lOrderSame ? oL : oR;   // 순서를 바꾼 쪽 우선
        const order = [...first]; const seen = new Set(order);
        second.forEach((k, i) => { if (seen.has(k)) return; const prev = i > 0 ? second[i - 1] : null; const at = prev == null ? 0 : order.indexOf(prev) + 1; order.splice(at > 0 ? at : (prev == null ? 0 : order.length), 0, k); seen.add(k); });
        return order.map(k => m(mb.get(k), ml.get(k), mr.get(k), `${path}[${k}]`)).filter(v => v !== undefined);
      }
      // 양쪽이 같은 값을 다르게 바꿈 → 삭제보다 수정 우선, 그 외는 더 나중에 고친 쪽
      if (l === undefined) return r; if (r === undefined) return l;
      conflicts.push(path || '(전체)');
      return prefer === 'remote' ? r : l;
    };
    const out = m(base, local, remote, '');
    return { db: out, conflicts, canon };
  };

  /* ── 상태 저장 ── */
  S.cfg = () => { const s = App.db.settings; if (!s.sync) s.sync = { enabled: false, interval: 10, pushOnEdit: true }; return s.sync; };
  S.state = async () => { const sec = (await window.api.getSecrets()) || {}; return sec.sync || {}; };
  S.saveState = async (patch) => { const sec = (await window.api.getSecrets()) || {}; sec.sync = Object.assign(sec.sync || {}, patch); await window.api.setSecrets(sec); return sec.sync; };
  S.clearState = async () => { const sec = (await window.api.getSecrets()) || {}; delete sec.sync; await window.api.setSecrets(sec); await window.api.syncBaseSet(''); };
  S.loadBase = async () => { try { const t = await window.api.syncBaseGet(); return t ? JSON.parse(t) : null; } catch (e) { return null; } };
  S.saveBase = (o) => window.api.syncBaseSet(JSON.stringify(o));
  S.deviceName = () => (App.isMobile ? '모바일' : 'PC') + (App.account && App.account.id ? ` (${App.account.id})` : '');

  // v3.1.1: 화면 설정 중 PC·휴대폰 공통으로 맞출 것 (옵션 '화면 설정도 동기화', 기본 켜짐)
  S.SHARED_SETTINGS = ['theme', 'customTheme', 'navOrder', 'navCollapsed', 'clock24', 'weatherLoc', 'kmaStation', 'weatherAllWarnings', 'schoolUrl', 'schoolSkipHolidays', 'calLunar', 'calTerms', 'calMaxPerDay', 'calPersonalColor', 'calFilters', 'peekOutsideClose', 'briefAuto'];
  S.KEY_NAMES = ['openai', 'gemini', 'claude', 'kma'];   // 옵션 'AI·기상청 키도 동기화' (기본 꺼짐)
  S.collectUi = (db) => {
    const st = db.settings || {}; const ui = {};
    S.SHARED_SETTINGS.forEach(k => { if (st[k] !== undefined) ui[k] = clone(st[k]); });
    const bg = st.bgPhoto; if (!bg || !bg.enabled) ui.bg = null; else if (bg.kind === 'image') ui.bg = clone(bg);   // '내 사진'은 기기별
    if (db.ai && db.ai.models) ui.aiModels = clone(db.ai.models);
    return ui;
  };
  S.applyUi = (ui) => {
    if (!ui || typeof ui !== 'object') return;
    const st = App.db.settings;
    S.SHARED_SETTINGS.forEach(k => { if (ui[k] !== undefined) st[k] = clone(ui[k]); });
    if (ui.bg !== undefined && !(st.bgPhoto && st.bgPhoto.enabled && st.bgPhoto.kind === 'photo')) st.bgPhoto = ui.bg ? clone(ui.bg) : null;
    if (ui.aiModels) App.db.ai.models = Object.assign(App.db.ai.models || {}, clone(ui.aiModels));
  };
  S.pick = (db) => { const o = clone(db); S.LOCAL.forEach(p => setPath(o, p, undefined)); delete o.schema; if (S.cfgOf(db).shareUi !== false) o.ui = S.collectUi(db); return o; };
  S.cfgOf = (db) => (db && db.settings && db.settings.sync) || {};
  S.applyDb = (merged) => {
    const next = clone(merged); const keep = {};
    S.LOCAL.forEach(p => { keep[p] = clone(getPath(App.db, p)); setPath(next, p, clone(keep[p])); });
    next.schema = App.db.schema; const ui = next.ui; delete next.ui; delete next.keys;
    App.db = App.migrate(next);
    S.LOCAL.forEach(p => { if (keep[p] !== undefined) setPath(App.db, p, keep[p]); });   // 이 기기 화면 설정은 그대로
    if (S.cfgOf(App.db).shareUi !== false) S.applyUi(ui);   // 공통 화면 설정(테마·메뉴 등)은 맞춤
    if (App.Bg && App.Bg.apply) App.Bg.apply();
    if (App.renderNav) App.renderNav();
    App._applyingSync = true; try { App._saveNow(); } finally { App._applyingSync = false; }
    if (App.applyTheme) App.applyTheme();
    App.render();
  };

  const setStatus = (status, message) => { S.status = status; S.message = message || ''; S.paintBadge(); };

  /* ── 드라이브 ── */
  const findRemote = async () => { const r = await window.api.driveFind({ name: FILE }); if (!r || !r.ok) throw new Error((r && r.error) || '드라이브에 연결하지 못했습니다.'); return (r.files || [])[0] || null; };
  S.findRemote = findRemote;
  const put = async (o) => { const r = await window.api.drivePut(o); if (!r || !r.ok) throw new Error((r && r.error) || '드라이브에 올리지 못했습니다.'); return r; };
  const get = async (id) => { const r = await window.api.driveGet({ id }); if (!r || !r.ok) throw new Error((r && r.error) || '드라이브에서 받지 못했습니다.'); return r.text; };

  /* ── 첨부파일 ── */
  const syncAttachments = async (att, st) => {
    let changed = false; const out = Object.assign({}, att || {});
    const lr = await window.api.attachList(); const local = (lr && lr.ok && lr.files) || [];
    const localSet = new Set(local.map(f => f.rel));
    let up = 0, down = 0;
    for (const f of local) {
      if (out[f.rel] || f.size > 25 * 1024 * 1024) continue;
      const rd = await window.api.readAttach(f.rel); if (!rd || !rd.ok) continue;
      const text = await S.seal({ rel: f.rel, b64: rd.base64 }, st.key, st.salt);
      const r = await put({ name: 'att_' + await S.sha(f.rel), text, appProperties: { kind: 'att' } });
      out[f.rel] = { f: r.id, s: f.size }; changed = true; up++;
    }
    for (const [rel, meta] of Object.entries(out)) {
      if (localSet.has(rel) || !meta || !meta.f) continue;
      try { const o = await S.open(await get(meta.f), st.key); await window.api.writeAttach({ rel, base64: o.b64 }); down++; } catch (e) { console.warn('[sync] 첨부 받기 실패', rel, e); }
    }
    return { att: out, changed, up, down };
  };

  /* ── 동기화 1회 ── */
  S.run = async ({ reason = 'manual', mode } = {}) => {
    const c = S.cfg();
    if (S.busy || (!c.enabled && reason !== 'setup')) return { ok: false, skipped: true };
    if (!App.google || !App.google.loggedIn) { setStatus('error', '구글 계정 연동이 필요합니다.'); return { ok: false }; }
    const ae = document.activeElement;
    if (reason !== 'manual' && reason !== 'setup' && ae && ae.closest && ae.closest('#page, #peek, .modal') && (/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) || ae.isContentEditable)) { clearTimeout(S._retry); S._retry = setTimeout(() => S.run({ reason }), 30000); return { ok: false, deferred: true }; }
    S.busy = true; clearTimeout(S._push); S._push = null; setStatus('busy', '동기화 중…');
    try {
      if (App._dirty) await App._saveNow();
      let st = await S.state();
      if (c.gcal && Date.now() - (+st.gcalAt || 0) > 3600000) { try { if (await S.pullCalendar()) await App._saveNow(); st = await S.saveState({ gcalAt: Date.now() }); } catch (e) { console.warn('[sync] 구글 캘린더', e); } }
      if (!st.key) { setStatus('needkey', '동기화 비밀번호를 입력해 주세요.'); return { ok: false, needKey: true }; }
      if (!st.device) st = await S.saveState({ device: U.uid() });
      let result = { up: false, down: false, conflicts: [] };
      for (let attempt = 0; attempt < 3; attempt++) {
        const f = await findRemote();
        const base = mode === 'join' ? null : await S.loadBase();
        const local = S.pick(App.db);
        const uiOn = c.shareUi !== false, keysOn = !!c.syncKeys;
        // 꺼져 있으면 드라이브 값을 건드리지 않음. 방금 켠 경우(처음 한 번)는 드라이브에 있는 값을 받아들임(이 기기 값으로 덮어쓰지 않음)
        if (!uiOn) local.ui = base ? clone(base.db.ui) : undefined;
        else if (!st.uiOn && base && base.db.ui !== undefined) local.ui = clone(base.db.ui);
        const secNow = (await window.api.getSecrets()) || {};
        if (keysOn) { const k = {}; S.KEY_NAMES.forEach(n => { if (secNow[n]) k[n] = secNow[n]; }); local.keys = (!st.keysOn && base && base.db.keys) ? Object.assign(clone(base.db.keys), k) : k; }
        else local.keys = base ? clone(base.db.keys) : undefined;
        const joinUi = uiOn && !st.uiOn;
        const rrev = f ? (+((f.appProperties || {}).rev) || 0) : 0;
        let remote = null, merged = local, att = (base && base.att) || {}, conflicts = [], remoteChanged = false;
        if (f && (!base || rrev !== base.rev || f.id !== st.fileId)) {
          const doc = await S.open(await get(f.id), st.key);
          remote = doc.db; att = Object.assign({}, (base && base.att) || {}, doc.att || {}); remoteChanged = true;
          if (mode === 'useRemote') merged = remote;
          else if (mode === 'useLocal') merged = local;
          else {
            const prefer = (App._lastEdit || 0) > (+((f.appProperties || {}).editedAt) || Date.parse(f.modifiedTime) || 0) ? 'local' : 'remote';
            const r = S.merge3(base ? base.db : undefined, local, remote, prefer);
            merged = r.db; conflicts = r.conflicts;
          }
        }
        const ca = await syncAttachments(att, st); att = ca.att;
        const canon = S.merge3(null, null, null).canon;
        const mergedC = canon(merged), localC = canon(local);
        const needUp = !f || ca.changed || (remote ? mergedC !== canon(remote) : (!base || mergedC !== canon(base.db)));
        if (needUp) {
          // 올리기 직전 다시 확인: 그사이 다른 기기가 올렸으면 처음부터 다시
          const f2 = f ? await findRemote() : null;
          if (f && f2 && (+((f2.appProperties || {}).rev) || 0) !== rrev) continue;
          const rev = Math.max(rrev, (base && base.rev) || 0) + 1; const editedAt = String(Math.max(App._lastEdit || 0, Date.now() - 1000));
          const text = await S.seal({ db: merged, att, rev, device: st.device }, st.key, st.salt);
          const r = await put({ id: f ? f.id : undefined, name: FILE, text, appProperties: { rev: String(rev), editedAt, device: st.device, deviceName: S.deviceName() } });
          await S.saveBase({ rev, db: merged, att });
          st = await S.saveState({ fileId: r.id, rev, remoteModified: r.modifiedTime || new Date().toISOString() });
          result.up = true;
        } else {
          await S.saveBase({ rev: rrev, db: merged, att });
          st = await S.saveState({ fileId: f.id, rev: rrev, remoteModified: f.modifiedTime });
        }
        if (remoteChanged && mergedC !== localC) { S.applyDb(merged); result.down = true; }
        else if (joinUi && merged && merged.ui && canon(merged.ui) !== canon(S.collectUi(App.db))) { S.applyUi(merged.ui); App._applyingSync = true; try { App._saveNow(); } finally { App._applyingSync = false; } App.applyTheme && App.applyTheme(); App.Bg && App.Bg.apply && App.Bg.apply(); App.renderNav && App.renderNav(); App.render(); result.down = true; }
        if (c.syncKeys && merged && merged.keys && typeof merged.keys === 'object') {   // 받은 키를 이 기기 보관소에 반영
          const sec = (await window.api.getSecrets()) || {}; let ch = false;
          S.KEY_NAMES.forEach(n => { const v = merged.keys[n]; if (v && sec[n] !== v) { sec[n] = v; ch = true; } else if (!v && sec[n] && base && base.db.keys && base.db.keys[n]) { delete sec[n]; ch = true; } });
          if (ch) { await window.api.setSecrets(sec); result.keys = true; }
        }
        result.conflicts = conflicts; result.attUp = ca.up; result.attDown = ca.down;
        break;
      }
      const now = new Date().toISOString();
      if (result.conflicts.length) { S.conflicts = [{ at: now, paths: result.conflicts.slice(0, 30) }, ...(S.conflicts || [])].slice(0, 20); await S.saveState({ conflicts: S.conflicts }); }
      await S.saveState({ lastSyncAt: now, lastCheckAt: now, uiOn: c.shareUi !== false, keysOn: !!c.syncKeys });
      setStatus('ok', result.down && result.up ? '양쪽 변경을 합쳤습니다' : result.down ? '다른 기기 변경을 받았습니다' : result.up ? '드라이브에 올렸습니다' : '최신 상태입니다');
      if (reason === 'manual' || reason === 'setup') App.toast(S.message + (result.conflicts.length ? ` · 같은 항목을 양쪽에서 고친 ${result.conflicts.length}곳은 나중에 고친 쪽으로 맞췄습니다` : ''));
      return { ok: true, ...result };
    } catch (e) {
      console.error('[sync]', e);
      if (e.badKey) { await S.saveState({ key: '' }); setStatus('needkey', '동기화 비밀번호가 바뀌었습니다. 다시 입력해 주세요.'); }
      else setStatus('error', String(e.message || e));
      if (reason === 'manual' || reason === 'setup') App.toast(S.message, 'err');
      return { ok: false, error: S.message };
    } finally { S.busy = false; S.paintBadge(); }
  };

  /* ── 구글 캘린더 자동 가져오기 (지난달 1일 ~ 6개월 뒤 말일) ── */
  S.pullCalendar = async () => {
    const n = new Date(); const from = U.ymd(new Date(n.getFullYear(), n.getMonth() - 1, 1)), to = U.ymd(new Date(n.getFullYear(), n.getMonth() + 7, 0));
    const r = await window.api.googleCalendar({ timeMin: new Date(from + 'T00:00:00').toISOString(), timeMax: new Date(to + 'T23:59:59').toISOString() });
    if (!r || !r.ok) return false;
    const before = JSON.stringify(App.db.events.filter(ev => ev.source === 'google' && ev.start >= from && ev.start <= to));
    const keep = App.db.events.filter(ev => !(ev.source === 'google' && ev.start >= from && ev.start <= to));
    const add = r.items.map(it => ({ id: 'g_' + it.id, gid: it.id, title: it.title, start: it.start, end: it.end && it.end >= it.start ? it.end : it.start, detail: it.detail, cat: 'google', source: 'google' }));
    if (JSON.stringify(add) === before) return false;
    App.db.events = keep.concat(add); App._dirty = true; return true;
  };

  /* ── 처음 연결 (v3.1.0: 비어 있는 쪽은 자동 선택, 양쪽 다 데이터가 있을 때만 묻기) ── */
  const USER_PATHS = ['tasks', 'events', 'todos', 'memos', 'personal.items', 'cards.items', 'vendors.items', 'annual.items', 'annual.monthly.items', 'manuals'];
  S.countItems = (db) => {
    if (!db) return 0;
    let n = USER_PATHS.reduce((a, p) => { const v = getPath(db, p); return a + (Array.isArray(v) ? v.filter(x => !(x && x.source === 'google')).length : 0); }, 0);
    const sets = getPath(db, 'budget.sets'); if (sets && typeof sets === 'object') n += Object.keys(sets).length;
    return n;
  };
  S.setup = async ({ key, salt, quiet } = {}) => {
    if (!App.google || !App.google.loggedIn) { App.toast('먼저 구글 계정으로 로그인해 주세요.', 'err'); return false; }
    let f; try { f = await findRemote(); } catch (e) { App.toast(String(e.message || e), 'err'); return false; }
    let remote = null;
    if (!key) {
      const pw = await App.askPassword('동기화 켜기', f ? '이미 다른 기기에서 동기화를 켰습니다. 그때 쓴 Daily Pad 비밀번호를 입력해 주세요. (처음 한 번만)' : '동기화 파일은 지금 계정의 Daily Pad 비밀번호로 암호화됩니다. 처음 한 번만 입력하면 됩니다.', '동기화 켜기');
      if (!pw) return false;
      if (f) {
        const text = await get(f.id); salt = S.header(text).salt; key = await S.deriveKey(pw, salt);
        try { remote = await S.open(text, key); } catch (e) { App.toast(e.message, 'err'); return false; }
      } else {
        if (window.api.auth && window.api.auth.verify) { const v = await window.api.auth.verify({ pw }); if (!v || !v.ok) { App.toast('비밀번호가 맞지 않습니다.', 'err'); return false; } }
        salt = S.newSalt(); key = await S.deriveKey(pw, salt);
      }
    } else if (f) {
      try { remote = await S.open(await get(f.id), key); } catch (e) { App.toast('연결 정보가 드라이브 파일과 맞지 않습니다. PC에서 QR을 새로 띄워 다시 찍어 주세요.', 'err'); return false; }
    }
    let mode;
    if (f) {
      const st0 = await S.state();
      if (st0.fileId !== f.id) {
        const ln = S.countItems(S.pick(App.db)), rn = S.countItems(remote && remote.db);
        mode = ln === 0 ? 'useRemote' : rn === 0 ? 'useLocal' : await S.askJoin(f);
        if (!mode) return false;
      }
    }
    await S.saveState({ key, salt, device: (await S.state()).device || U.uid() });
    const c = S.cfg(); c.enabled = true; App.save();
    if (!quiet || mode) App.toast(mode === 'useRemote' ? '드라이브 내용을 받아오는 중…' : mode === 'useLocal' ? '이 기기 내용을 드라이브에 올리는 중…' : mode === 'merge' ? '양쪽 내용을 합치는 중…' : '동기화를 켜는 중…', 'info');
    const r = await S.run({ reason: 'setup', mode: mode === 'merge' ? 'join' : mode });
    S.start();
    return r.ok;
  };

  /* ── 휴대폰 연결용 QR (PC) / QR 읽어 연결 (휴대폰) ── */
  S.pairText = async () => {
    const st = await S.state(); if (!st.key) throw new Error('먼저 이 PC에서 동기화를 켜 주세요.');
    const gc = window.api.googleConfig ? await window.api.googleConfig() : {};
    const a = (gc && gc.android) || App.db.settings.googleAndroidId || '';
    const w = (gc && gc.web) || null;   // v3.3.3 아이폰·아이패드 웹 앱용 클라이언트
    const uc = gc && gc.updateCfg;   // v3.3.4 업데이트 폴더 (QR로 연결한 휴대폰·웹 앱도 자동 업데이트)
    return 'DPPAIR1:' + JSON.stringify({ k: st.key, s: st.salt, a, ...(w && w.clientId ? { w: w.clientId, ws: w.clientSecret || '' } : {}), ...(uc && uc.folderId && uc.apiKey ? { u: { f: uc.folderId, k: uc.apiKey } } : {}), e: (App.google && App.google.profile && App.google.profile.email) || '' });
  };
  S.showPairQR = async () => {
    let text; try { text = await S.pairText(); } catch (e) { App.toast(e.message, 'err'); return; }
    const payload = JSON.parse(text.slice(8));
    const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    const box = h('div', { class: 'pair-qr hidden', html: qr.createSvgTag({ cellSize: 6, margin: 4, scalable: true }) });
    const reveal = h('button', { class: 'btn primary pair-reveal', onclick: () => { box.classList.remove('hidden'); reveal.remove(); setTimeout(() => { try { m.close(); } catch (e) { /* */ } }, 180000); } }, App.ic('eye', 'sm'), 'QR 보이기');
    let m = App.modal({ title: '휴대폰 연결', width: 460, body: h('div', null,
      h('ol', { class: 'pair-steps' },
        h('li', null, '휴대폰에 Daily Pad 앱을 설치하고 계정을 만듭니다.'),
        h('li', null, '앱의 ', h('b', null, '[PC와 연결 (QR 촬영)]'), '을 누르고 아래 QR을 비춥니다.'),
        h('li', null, '구글 계정 선택 화면에서 ', h('b', null, payload.e || '이 PC와 같은 계정'), '을 고르면 끝입니다.')),
      !payload.a ? h('div', { class: 'sync-note', style: 'margin-bottom:10px' }, App.ic('alert', 'sm'), h('span', null, '구글 설정 파일에 안드로이드 클라이언트 ID가 없습니다. 휴대폰에서 클라이언트 ID를 직접 입력해야 합니다. (안드로이드 ID가 들어 있는 연동설정 파일을 불러와 주세요)')) : null,
      h('div', { class: 'pair-wrap' }, box, reveal),
      h('div', { class: 'muted small', style: 'margin-top:10px;line-height:1.6' }, '이 QR에는 동기화 파일을 여는 열쇠가 들어 있습니다. 본인 휴대폰으로만 찍고, 다른 사람에게 보이지 마세요. 3분 뒤 자동으로 닫힙니다.')),
      foot: [h('button', { class: 'btn', onclick: () => m.close() }, '닫기')] });
  };
  S.parsePair = (text) => {
    const t = String(text || '').trim(); if (!t.startsWith('DPPAIR1:')) throw new Error('Daily Pad 연결용 QR이 아닙니다.');
    const o = JSON.parse(t.slice(8)); if (!o.k || !o.s) throw new Error('QR 내용이 올바르지 않습니다.'); return o;
  };
  S.pairFromText = async (text) => {
    let o; try { o = S.parsePair(text); } catch (e) { App.toast(e.message, 'err'); return false; }
    const s = App.db.settings;
    if (o.a) { s.googleClientId = o.a; App.save(); }
    if (o.u && window.api.setUpdateConfig) { try { await window.api.setUpdateConfig(o.u); } catch (e) { /* */ } }
    const me = App.google && App.google.profile && App.google.profile.email;
    if (!App.google || !App.google.loggedIn || (o.e && me && me !== o.e)) {
      if (window.DP_WEB ? !o.w : !s.googleClientId) { App.toast(window.DP_WEB ? 'PC의 연동설정에 웹 앱용 클라이언트가 없습니다. 연동설정 파일에 웹 클라이언트를 넣어 PC에서 다시 불러온 뒤 QR을 찍어 주세요.' : '안드로이드 클라이언트 ID가 없습니다. [직접 연결]에서 입력해 주세요.', 'err'); return false; }
      App.toast('구글 계정을 선택해 주세요' + (o.e ? ` (${o.e})` : ''), 'info');
      const r = await window.api.googleLogin({ clientId: s.googleClientId, hint: o.e, webClientId: o.w, webSecret: o.ws, pair: text });
      if (!r || !r.ok) { App.toast((r && r.error) || '구글 로그인에 실패했습니다.', 'err'); return false; }
      await App.refreshGoogle();
      const now = App.google && App.google.profile && App.google.profile.email;
      if (o.e && now && now !== o.e) { App.toast(`PC는 ${o.e} 계정입니다. 같은 계정으로 다시 로그인해 주세요.`, 'err'); return false; }
    }
    let f; try { f = await findRemote(); } catch (e) { App.toast(String(e.message || e), 'err'); return false; }
    if (!f) { App.toast('드라이브에 동기화 파일이 아직 없습니다. PC에서 [지금 동기화]를 한 번 누른 뒤 다시 찍어 주세요.', 'err'); return false; }
    const ok = await S.setup({ key: o.k, salt: o.s, quiet: true });
    if (ok) App.toast('PC와 연결되었습니다. 이제 어디서 입력해도 서로 반영됩니다.');
    App.render();
    return ok;
  };
  S.scanAndPair = async () => {
    if (!window.api.scanQR) { App.toast('QR 촬영은 휴대폰 앱에서만 됩니다.', 'err'); return false; }
    const r = await window.api.scanQR(); if (!r.ok) { App.toast(r.error, 'err'); return false; }
    return S.pairFromText(r.text);
  };
  S.askJoin = (f) => new Promise((res) => {
    const ap = f.appProperties || {}; let m;
    const pick = (v) => { res(v); m.close(); };   // 먼저 선택값을 확정한 뒤 닫기 (닫힐 때의 '취소' 처리보다 앞서야 함)
    const opt = (v, title, desc, primary) => h('button', { class: 'sync-join' + (primary ? ' primary' : ''), onclick: () => pick(v) }, h('b', null, title), h('span', null, desc));
    m = App.modal({ title: '드라이브에 다른 기기의 데이터가 있습니다', width: 520, onClose: () => res(null),
      body: h('div', null,
        h('div', { class: 'muted small', style: 'margin-bottom:12px' }, `마지막으로 올린 기기: ${ap.deviceName || '알 수 없음'} · ${new Date(f.modifiedTime).toLocaleString('ko-KR')}`),
        h('div', { class: 'sync-joins' },
          opt('merge', '합치기 (권장)', '이 기기와 드라이브의 내용을 모두 살려 합칩니다. 같은 항목은 나중에 고친 쪽으로.', true),
          opt('useRemote', '드라이브 내용으로 시작', '이 기기의 업무·일정 등을 드라이브 내용으로 바꿉니다. (화면 설정은 그대로)'),
          opt('useLocal', '이 기기 내용으로 덮어쓰기', '드라이브의 내용을 이 기기 내용으로 바꿉니다. 다른 기기에서만 입력한 내용은 사라집니다.'))),
      foot: [h('button', { class: 'btn', onclick: () => pick(null) }, '취소')] });
  });
  S.unlock = async () => {
    let f; try { f = await findRemote(); } catch (e) { App.toast(String(e.message || e), 'err'); return false; }
    if (!f) return S.setup();
    const pw = await App.askPassword('동기화 비밀번호', '드라이브 동기화 파일을 열 Daily Pad 비밀번호를 입력해 주세요. (처음 동기화를 켤 때 쓴 비밀번호)');
    if (!pw) return false;
    const text = await get(f.id); const hdr = S.header(text); const key = await S.deriveKey(pw, hdr.salt);
    try { await S.open(text, key); } catch (e) { App.toast(e.message, 'err'); return false; }
    await S.saveState({ key, salt: hdr.salt }); return (await S.run({ reason: 'manual' })).ok;
  };
  S.disable = async (forget) => { const c = S.cfg(); c.enabled = false; App.save(); clearInterval(S._t); if (forget) await S.clearState(); setStatus('off', ''); };

  /* ── 자동 실행 ── */
  S.start = async () => {
    clearInterval(S._t); const c = S.cfg();
    if (!c.enabled) { setStatus('off', ''); return; }
    const st = await S.state(); S.conflicts = st.conflicts || [];
    if (!st.key) setStatus('needkey', '동기화 비밀번호를 입력해 주세요.'); else setStatus('idle', st.lastSyncAt ? '' : '아직 동기화하지 않았습니다');
    if (+c.interval > 0) S._t = setInterval(() => S.run({ reason: 'interval' }), +c.interval * 60000);
    setTimeout(() => S.run({ reason: 'start' }), 2500);
  };
  S.onEdited = () => {
    App._lastEdit = Date.now();
    const c = App.db && App.db.settings && App.db.settings.sync;
    if (!c || !c.enabled || !c.pushOnEdit || App._applyingSync) return;
    clearTimeout(S._push); S._push = setTimeout(() => S.run({ reason: 'edit' }), 60000);   // 고친 뒤 1분 지나면 올림
    S.paintBadge(true);
  };
  const onWake = async () => {
    const c = App.db && App.db.settings && App.db.settings.sync; if (!c || !c.enabled || S.busy) return;
    const st = await S.state(); if (Date.now() - Date.parse(st.lastCheckAt || 0) > 60000) S.run({ reason: 'focus' });
  };
  window.addEventListener('focus', onWake);
  document.addEventListener('dp-resume', onWake);   // 모바일 앱으로 돌아왔을 때
  document.addEventListener('dp-pause', () => { const c = App.db && App.db.settings && App.db.settings.sync; if (c && c.enabled && (S._push || App._dirty)) { clearTimeout(S._push); S._push = null; S.run({ reason: 'hide' }); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) onWake(); else { const c = App.db && App.db.settings && App.db.settings.sync; if (c && c.enabled && S._push) { clearTimeout(S._push); S._push = null; S.run({ reason: 'hide' }); } } });

  /* ── 상태 표시 (왼쪽 메뉴 아래) ── */
  S.rel = (iso) => { if (!iso) return '없음'; const d = (Date.now() - Date.parse(iso)) / 1000; if (d < 60) return '방금'; if (d < 3600) return Math.floor(d / 60) + '분 전'; if (d < 86400) return Math.floor(d / 3600) + '시간 전'; return new Date(iso).toLocaleDateString('ko-KR'); };
  S.paintBadge = async (pending) => {
    const el = document.getElementById('syncBadge'); if (!el) return;
    const c = App.db && App.db.settings && App.db.settings.sync;
    if (!c || !c.enabled) { el.style.display = 'none'; return; }
    el.style.display = '';
    const st = await S.state();
    el.className = 'sync-badge ' + S.status + (pending || S._push ? ' pending' : '');
    el.title = (S.message ? S.message + '\n' : '') + `마지막 동기화: ${st.lastSyncAt ? new Date(st.lastSyncAt).toLocaleString('ko-KR') : '없음'}\n드라이브 파일 수정: ${st.remoteModified ? new Date(st.remoteModified).toLocaleString('ko-KR') : '-'}\n누르면 지금 동기화`;
    el.innerHTML = '';
    el.appendChild(h('span', { class: 'sb-ic', html: App.icon(S.status === 'busy' ? 'refresh' : S.status === 'error' || S.status === 'needkey' ? 'alert' : 'cloud', 'sm') }));
    el.appendChild(h('span', { class: 'sb-tx' }, S.status === 'busy' ? '동기화 중…' : S.status === 'needkey' ? '비밀번호 필요' : S.status === 'error' ? '동기화 오류' : (pending || S._push) ? '변경 사항 대기' : '동기화 ' + S.rel(st.lastSyncAt)));
  };
  setInterval(() => S.paintBadge(), 60000);
  S.badge = () => h('button', { id: 'syncBadge', class: 'sync-badge', style: 'display:none', onclick: () => { if (S.status === 'needkey') S.unlock(); else S.run({ reason: 'manual' }); } });
})();
