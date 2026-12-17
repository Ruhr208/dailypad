/* Daily Pad 모바일(안드로이드) — PC 프로그램의 window.api를 휴대폰에서 대신하는 층 (v3.0.0)
 * PC 화면 코드(renderer)는 그대로 쓰고, 저장·암호화·구글 연동·네트워크만 여기서 처리합니다.
 * - 저장: 앱 전용 저장소(Capacitor Filesystem, DATA). 브라우저 미리보기에서는 localStorage.
 * - 암호화: 계정마다 무작위 데이터키(DEK, AES-256-GCM). DEK는 비밀번호/찾기 답으로 만든 키(PBKDF2-SHA256)로 감쌉니다.
 * - 외부 요청: CapacitorHttp(네이티브) → CORS 제한 없음.
 */
'use strict';
(() => {
  const VERSION = window.DP_VERSION || 'dev';
  const Cap = window.Capacitor;
  const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const WEB = !native && !!(window.DP_WEB || window.DP_WEB_CAPABLE);   // v3.3.3 아이폰·아이패드 웹 앱 (Safari)
  window.DP_WEB = WEB;   // 화면 코드가 보는 값 (안드로이드 앱에서는 false)
  // 번들러 없이 네이티브 플러그인 연결 (capacitor.js의 registerPlugin 사용)
  const reg = (n) => (native && Cap.registerPlugin ? ((Cap.Plugins && Cap.Plugins[n]) || Cap.registerPlugin(n)) : undefined);
  const P = native ? { Filesystem: reg('Filesystem'), App: reg('App'), Browser: reg('Browser'), Share: reg('Share'), CapacitorHttp: reg('CapacitorHttp') } : {};
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = (buf) => { const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const b64url = (u) => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
  const ITER = 200000;
  const err = (e) => ({ ok: false, error: String((e && e.message) || e) });
  const NOT = (what) => async () => ({ ok: false, error: `${what}은(는) 모바일 앱에서 지원하지 않습니다. PC 프로그램에서 해 주세요.` });

  /* ── 저장소 ── */
  const FS = P.Filesystem;
  const store = native && FS ? {
    read: async (path) => { try { return (await FS.readFile({ path, directory: 'DATA', encoding: 'utf8' })).data; } catch (e) { return null; } },
    write: (path, data) => FS.writeFile({ path, data, directory: 'DATA', encoding: 'utf8', recursive: true }),
    del: async (path) => { try { await FS.deleteFile({ path, directory: 'DATA' }); } catch (e) { /* 없음 */ } },
    rmdir: async (path) => { try { await FS.rmdir({ path, directory: 'DATA', recursive: true }); } catch (e) { /* 없음 */ } },
    list: async (dir) => {
      const out = [];
      const walk = async (d) => { let r; try { r = await FS.readdir({ path: d, directory: 'DATA' }); } catch (e) { return; } for (const f of r.files || []) { const name = typeof f === 'string' ? f : f.name; const p = d + '/' + name; if (f.type === 'directory') await walk(p); else out.push({ path: p, size: f.size || 0 }); } };
      await walk(dir); return out;
    },
  } : {
    read: async (p) => localStorage.getItem('mfs:' + p),
    write: async (p, d) => localStorage.setItem('mfs:' + p, d),
    del: async (p) => localStorage.removeItem('mfs:' + p),
    rmdir: async (p) => { Object.keys(localStorage).filter(k => k.startsWith('mfs:' + p + '/')).forEach(k => localStorage.removeItem(k)); },
    list: async (dir) => Object.keys(localStorage).filter(k => k.startsWith('mfs:' + dir + '/')).map(k => ({ path: k.slice(4), size: (localStorage.getItem(k) || '').length * 0.7 })),
  };

  /* ── 암호화 ── */
  const kdf = async (secret, salt) => { const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); };
  const aesKey = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const sealWith = async (key, bytes, aad) => { const iv = rand(12); const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad || '') }, key, bytes)); const o = new Uint8Array(12 + ct.length); o.set(iv); o.set(ct, 12); return b64(o); };
  const openWith = async (key, text, aad) => { const u = unb64(text); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: enc.encode(aad || '') }, key, u.subarray(12))); };
  const wrapKey = async (secret, dek, uid) => { const salt = rand(16); return { salt: b64(salt), box: await sealWith(await kdf(secret, salt), dek, 'dek:' + uid) }; };
  const unwrapKey = async (secret, w, uid) => openWith(await kdf(secret, unb64(w.salt)), w.box, 'dek:' + uid);

  /* ── 계정 ── */
  const normId = (s) => String(s || '').trim().toLowerCase();
  const normAns = (s) => String(s || '').normalize('NFC').replace(/\s+/g, '').toLowerCase();
  const checkPw = (pw) => { if (String(pw).length < 8) return '비밀번호는 8자 이상이어야 합니다.'; if ([/[a-zA-Z]/, /\d/, /[^a-zA-Z\d]/].filter(r => r.test(pw)).length < 2) return '비밀번호는 영문·숫자·특수문자 중 2가지 이상을 섞어 주세요.'; return null; };
  const checkRec = (rec) => { if (!rec || !['pin', 'question'].includes(rec.type)) return '비밀번호 찾기 방법을 골라 주세요.'; if (rec.type === 'pin' && !/^\d{6,8}$/.test(String(rec.answer || ''))) return 'PIN 번호는 숫자 6~8자리로 정해 주세요.'; if (rec.type === 'question' && (!String(rec.question || '').trim() || normAns(rec.answer).length < 2)) return '질문과 답(2자 이상)을 입력해 주세요.'; return null; };
  const recSecret = (u, answer) => u.rec.type === 'pin' ? String(answer).trim() : normAns(answer);
  const readAcc = async () => { try { return JSON.parse(await store.read('accounts.json')) || { users: [] }; } catch (e) { return { users: [] }; } };
  const writeAcc = (a) => store.write('accounts.json', JSON.stringify(a));
  const guard = (u) => { if (u.lockUntil && u.lockUntil > Date.now()) throw new Error(`여러 번 틀려서 잠시 잠겼습니다. ${Math.ceil((u.lockUntil - Date.now()) / 1000)}초 후에 다시 시도해 주세요.`); };
  const failed = async (a, u) => { u.fails = (u.fails || 0) + 1; if (u.fails >= 5) u.lockUntil = Date.now() + Math.min(30000 * 2 ** (u.fails - 5), 30 * 60000); await writeAcc(a); };

  // 세션: 앱이 켜져 있는 동안만 (앱을 완전히 닫으면 다시 로그인)
  const SS = 'dp.session';
  let session = null, sessKey = null;
  const loadSession = async () => { if (session) return session; try { session = JSON.parse(sessionStorage.getItem(SS)); } catch (e) { session = null; } if (session) sessKey = await aesKey(unb64(session.dek)); return session; };
  const startSession = async (u, dek, via) => { session = { uid: u.uid, id: u.id, dek: b64(dek), via: via || 'pw' }; sessionStorage.setItem(SS, JSON.stringify(session)); sessKey = await aesKey(dek); try { await syncAppCfg(); } catch (e) { /* ignore */ } return { ok: true, id: u.id }; };
  const need = async () => { if (!(await loadSession())) throw new Error('로그인이 필요합니다.'); return session; };
  const upath = (name) => `u/${session.uid}/${name}`;
  const readJSON = async (name, fb) => { await need(); const t = await store.read(upath(name)); if (!t) return fb; try { return JSON.parse(dec.decode(await openWith(sessKey, t, name))); } catch (e) { console.error('[mobile] 읽기 실패', name, e); return fb; } };
  const writeJSON = async (name, obj) => { await need(); await store.write(upath(name), await sealWith(sessKey, enc.encode(JSON.stringify(obj)), name)); return true; };
  // 기억하기: 아이디·비밀번호 (앱 전용 저장소, 기기 키로 한 번 더 감쌈)
  const devKey = async () => { let k = await store.read('device.key'); if (!k) { k = b64(rand(32)); await store.write('device.key', k); } return aesKey(unb64(k)); };
  const setRemember = async (id, pw, o) => { const a = await readAcc(); a.remember = { rememberId: !!o.rememberId, id: o.rememberId ? id : '', rememberPw: !!o.rememberPw, pw: o.rememberPw ? await sealWith(await devKey(), enc.encode(pw), 'rem') : '' }; await writeAcc(a); };
  const goApp = () => { setTimeout(() => { location.href = 'index.html'; }, 200); };   // 세션 저장이 끝난 뒤 이동

  const auth = {
    status: async () => { const a = await readAcc(); return { count: a.users.length, lastId: a.lastId || '', legacy: false, version: VERSION }; },
    remembered: async () => { const a = await readAcc(); const r = a.remember || {}; let pw = ''; if (r.rememberPw && r.pw) { try { pw = dec.decode(await openWith(await devKey(), r.pw, 'rem')); } catch (e) { pw = ''; } } return { rememberId: !!r.rememberId, id: r.id || '', rememberPw: !!pw, pw, canRememberPw: true }; },
    signup: async ({ id, pw, recovery, rememberId, rememberPw }) => { try {
      const a = await readAcc(); const nid = normId(id);
      if (!/^[a-z0-9._-]{3,20}$/.test(nid)) throw new Error('아이디는 영문 소문자·숫자·._- 로 3~20자 사이로 정해 주세요.');
      if (a.users.some(u => u.id === nid)) throw new Error('이미 있는 아이디입니다.');
      const e = checkPw(pw) || checkRec(recovery); if (e) throw new Error(e);
      const uid = b64url(rand(8)); const dek = rand(32);
      const u = { uid, id: nid, created: new Date().toISOString(), pw: await wrapKey(pw, dek, uid), rec: { type: recovery.type, question: recovery.type === 'question' ? String(recovery.question).trim() : '' } };
      Object.assign(u.rec, await wrapKey(recSecret(u, recovery.answer), dek, uid));
      a.users.push(u); a.lastId = nid; await writeAcc(a);
      await setRemember(nid, pw, { rememberId: rememberId !== false, rememberPw });
      const r = await startSession(u, dek); goApp(); return r;
    } catch (e) { return err(e); } },
    login: async ({ id, pw, rememberId, rememberPw }) => { try {
      const a = await readAcc(); const u = a.users.find(x => x.id === normId(id));
      if (!u) throw new Error('아이디 또는 비밀번호가 맞지 않습니다.');
      guard(u); let dek;
      try { dek = await unwrapKey(pw, u.pw, u.uid); } catch (e) { await failed(a, u); throw new Error('아이디 또는 비밀번호가 맞지 않습니다.'); }
      u.fails = 0; u.lockUntil = 0; u.lastLogin = new Date().toISOString(); a.lastId = u.id; await writeAcc(a);
      await setRemember(u.id, pw, { rememberId, rememberPw });
      const r = await startSession(u, dek); goApp(); return r;
    } catch (e) { return err(e); } },
    recoveryInfo: async ({ id }) => { const u = (await readAcc()).users.find(x => x.id === normId(id)); return u ? { ok: true, type: u.rec.type, question: u.rec.question } : err('등록되지 않은 아이디입니다.'); },
    recoveryCheck: async ({ id, answer }) => { try { const a = await readAcc(); const u = a.users.find(x => x.id === normId(id)); if (!u) throw new Error('등록되지 않은 아이디입니다.'); guard(u); try { await unwrapKey(recSecret(u, answer), u.rec, u.uid); } catch (e) { await failed(a, u); throw new Error(u.rec.type === 'pin' ? 'PIN 번호가 맞지 않습니다.' : '질문의 답이 맞지 않습니다.'); } u.fails = 0; await writeAcc(a); return { ok: true, type: u.rec.type }; } catch (e) { return err(e); } },
    reset: async ({ id, answer, newPw }) => { try { const a = await readAcc(); const u = a.users.find(x => x.id === normId(id)); if (!u) throw new Error('등록되지 않은 아이디입니다.'); guard(u); const e = checkPw(newPw); if (e) throw new Error(e); let dek; try { dek = await unwrapKey(recSecret(u, answer), u.rec, u.uid); } catch (x) { await failed(a, u); throw new Error('답이 맞지 않습니다.'); } u.pw = await wrapKey(newPw, dek, u.uid); u.fails = 0; await writeAcc(a); return startSession(u, dek); } catch (e) { return err(e); } },
    enter: async () => { goApp(); return { ok: true }; },
    current: async () => { await loadSession(); return session ? { id: session.id, uid: session.uid } : {}; },
    logout: async () => { sessionStorage.removeItem(SS); session = null; sessKey = null; location.href = 'login.html'; return true; },
    changePw: async ({ oldPw, newPw }) => { try { await need(); const a = await readAcc(); const u = a.users.find(x => x.uid === session.uid); try { await unwrapKey(oldPw, u.pw, u.uid); } catch (e) { throw new Error('현재 비밀번호가 맞지 않습니다.'); } const e = checkPw(newPw); if (e) throw new Error(e); u.pw = await wrapKey(newPw, unb64(session.dek), u.uid); await writeAcc(a); return { ok: true }; } catch (e) { return err(e); } },
    changeRecovery: async ({ pw, recovery }) => { try { await need(); const a = await readAcc(); const u = a.users.find(x => x.uid === session.uid); try { await unwrapKey(pw, u.pw, u.uid); } catch (e) { throw new Error('비밀번호가 맞지 않습니다.'); } const e = checkRec(recovery); if (e) throw new Error(e); u.rec = { type: recovery.type, question: recovery.type === 'question' ? String(recovery.question).trim() : '' }; Object.assign(u.rec, await wrapKey(recSecret(u, recovery.answer), unb64(session.dek), u.uid)); await writeAcc(a); return { ok: true }; } catch (e) { return err(e); } },
    verify: async ({ pw }) => { try { await need(); const u = (await readAcc()).users.find(x => x.uid === session.uid); await unwrapKey(pw, u.pw, u.uid); return { ok: true }; } catch (e) { return { ok: false }; } },
    remove: async ({ pw }) => { try { await need(); const a = await readAcc(); const u = a.users.find(x => x.uid === session.uid); try { await unwrapKey(pw, u.pw, u.uid); } catch (e) { throw new Error('비밀번호가 맞지 않습니다.'); } a.users = a.users.filter(x => x.uid !== u.uid); if (a.lastId === u.id) a.lastId = ''; await writeAcc(a); await store.rmdir('u/' + u.uid); sessionStorage.removeItem(SS); location.href = 'login.html'; return { ok: true }; } catch (e) { return err(e); } },
    importLegacy: async () => ({ ok: false }),
  };

  /* ── 네트워크 (네이티브 HTTP) ── */
  const Http = P.CapacitorHttp;
  const nfetch = async (url, opts = {}) => {
    if (!native || !Http) return fetch(url, opts);
    const headers = Object.assign({}, opts.headers || {});
    const r = await Http.request({ url, method: opts.method || 'GET', headers, data: opts.body, responseType: opts.binary ? 'arraybuffer' : 'text', dataType: typeof opts.body === 'string' ? undefined : undefined });
    const hd = {}; Object.entries(r.headers || {}).forEach(([k, v]) => { hd[k.toLowerCase()] = v; });
    const body = r.data;
    const asText = () => typeof body === 'string' ? body : JSON.stringify(body);
    return { ok: r.status >= 200 && r.status < 300, status: r.status, headers: { get: (k) => hd[String(k).toLowerCase()] || null }, text: async () => asText(), json: async () => (typeof body === 'string' ? JSON.parse(body) : body), arrayBuffer: async () => (opts.binary ? unb64(body).buffer : enc.encode(asText()).buffer) };
  };
  const UA = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36', 'Accept-Language': 'ko-KR,ko;q=0.9' };

  /* ── 구글 (OAuth: 시스템 브라우저 + PKCE, 안드로이드 클라이언트) ── */
  const SCOPES = ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/drive.appdata'];
  const CAL_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
  const REDIRECT = 'com.dailypad.app:/oauth2redirect';
  const form = (o) => Object.entries(o).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
  const gTok = async () => {
    const g = await readJSON('google', null); if (!g || !g.refresh_token) throw new Error('구글 계정 연동이 필요합니다.');
    if (g.access_token && g.expires_at > Date.now()) return g.access_token;
    const r = await nfetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ client_id: g.clientId, ...(g.clientSecret ? { client_secret: g.clientSecret } : {}), refresh_token: g.refresh_token, grant_type: 'refresh_token' }) });
    const j = await r.json(); if (!r.ok || !j.access_token) throw new Error('구글 인증이 만료되었습니다. 다시 연동해 주세요.');
    g.access_token = j.access_token; g.expires_at = Date.now() + (j.expires_in - 60) * 1000; await writeJSON('google', g); return g.access_token;
  };
  const gfetch = async (url, opts = {}) => { const t = await gTok(); const r = await nfetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${t}` } }); if (!r.ok) throw new Error(`구글 요청 실패 (${r.status})`); return r; };
  // 시스템 브라우저로 구글 로그인 → { tok, profile } (연동 화면·로그인 창이 함께 씀)
  // 웹 앱: 구글 로그인 페이지로 이동했다가 oauth.html → 원래 화면으로 돌아와 이어서 처리 (googleResume)
  const oauthWeb = async ({ clientId, clientSecret, scopes, hint, selectAccount, resume }) => {
    if (!clientId) return err('웹 앱용 구글 클라이언트 정보가 없습니다. PC 화면의 QR을 찍어 연결해 주세요.');
    const verifier = b64url(rand(32)); const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier)))); const state = b64url(rand(12));
    const redirect = new URL('oauth.html', location.href).href.split('?')[0];
    const back = /login\.html$/.test(location.pathname) ? 'login.html' : 'index.html';
    localStorage.setItem('dp.oauth.pending', JSON.stringify({ state, verifier, clientId, clientSecret: clientSecret || '', scopes, redirect, back, resume: resume || {}, at: Date.now() }));
    localStorage.removeItem('dp.oauth.cb');
    location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + form({ client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: scopes.join(' '), code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: selectAccount ? 'select_account consent' : 'consent', include_granted_scopes: 'true', ...(hint ? { login_hint: hint } : {}), state }));
    return new Promise(() => {});   // 페이지가 이동하므로 끝나지 않음
  };
  const oauthMobile = async ({ clientId, scopes, hint, selectAccount, clientSecret, resume }) => {
    if (WEB) return oauthWeb({ clientId, clientSecret, scopes, hint, selectAccount, resume });
    if (!P.Browser || !P.App) return err('이 기능은 설치된 모바일 앱에서만 쓸 수 있습니다.');
    const verifier = b64url(rand(32)); const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier)))); const state = b64url(rand(12));
    const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + form({ client_id: clientId, redirect_uri: REDIRECT, response_type: 'code', scope: scopes.join(' '), code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: selectAccount ? 'select_account consent' : 'consent', include_granted_scopes: 'true', ...(hint ? { login_hint: hint } : {}), state });
    return new Promise(async (resolve) => {
      let done = false; let handle;
      const finish = (v) => { if (done) return; done = true; try { handle && handle.remove(); } catch (e) { /* */ } try { P.Browser.close(); } catch (e) { /* */ } resolve(v); };
      handle = await P.App.addListener('appUrlOpen', async ({ url: back }) => {
        if (!back || !back.startsWith('com.dailypad.app:')) return;
        try {
          const q = new URL(back.replace('com.dailypad.app:/', 'https://x/')).searchParams;
          if (q.get('error')) throw new Error('구글 로그인이 취소되었습니다.');
          if (q.get('state') !== state) throw new Error('로그인 확인값이 맞지 않습니다.');
          const r = await nfetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ code: q.get('code'), client_id: clientId, redirect_uri: REDIRECT, grant_type: 'authorization_code', code_verifier: verifier }) });
          const tok = await r.json(); if (!r.ok || !tok.access_token) throw new Error((tok && (tok.error_description || tok.error)) || '토큰을 받지 못했습니다.');
          const pr = await (await nfetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tok.access_token}` } })).json();
          finish({ ok: true, tok, profile: { sub: pr.sub || '', email: pr.email, name: pr.name, picture: pr.picture } });
        } catch (e) { finish(err(e)); }
      });
      setTimeout(() => finish(err('로그인 시간이 지났습니다. 다시 시도해 주세요.')), 5 * 60000);
      await P.Browser.open({ url });
    });
  };
  async function finishLink({ clientId, clientSecret, scopes, tok, profile }) {
    const prev = await readJSON('google', null);
    const rt = tok.refresh_token || (prev && prev.clientId === clientId ? prev.refresh_token : ''); if (!rt) return err('구글에서 갱신 토큰을 받지 못했습니다. 다시 시도해 주세요.');
    await writeJSON('google', { clientId, ...(clientSecret ? { clientSecret } : {}), refresh_token: rt, access_token: tok.access_token, expires_at: Date.now() + (tok.expires_in - 60) * 1000, scopes: tok.scope || scopes.join(' '), profile });
    try { const ac = await readAppCfg(); if (WEB) { if (!ac || !ac.web || ac.web.clientId !== clientId) await writeAppCfg({ ...(ac || {}), web: { clientId, clientSecret: clientSecret || '' } }); } else if (!ac || !ac.android || ac.android.clientId !== clientId) await writeAppCfg({ ...(ac || {}), android: { clientId } }); } catch (e) { /* */ }   // QR로만 연결한 기기도 로그인 창에서 쓸 수 있게
    let unlock = false; try { unlock = !!(await ensureUnlock()).ok; } catch (e) { /* 다음에 다시 */ }
    return { ok: true, unlock };
  }
  const googleLogin = async ({ clientId, calendar, hint, webClientId, webSecret, pair } = {}) => {
    const prev = await readJSON('google', null);
    let secret = '';
    if (WEB) {
      const ac = await readAppCfg(); const gc = await readJSON('gconfig', null);
      clientId = webClientId || (prev && prev.clientSecret ? prev.clientId : '') || (gc && gc.web && gc.web.clientId) || (ac && ac.web && ac.web.clientId) || '';
      secret = webSecret || (prev && prev.clientId === clientId ? prev.clientSecret : '') || (gc && gc.web && gc.web.clientId === clientId ? gc.web.clientSecret : '') || (ac && ac.web && ac.web.clientId === clientId ? ac.web.clientSecret : '') || '';
      if (!clientId) return err('웹 앱용 구글 클라이언트 정보가 없습니다. PC의 연동설정 파일에 웹 클라이언트를 넣은 뒤 PC 화면의 QR을 찍어 연결해 주세요.');
    } else {
      if (!clientId && prev) clientId = prev.clientId;
      if (!clientId) { const gc = await readJSON('gconfig', null); if (gc && gc.android) clientId = gc.android.clientId; }
      if (!clientId) return err('PC 화면의 QR을 찍어 연결하거나, 안드로이드용 Google 클라이언트 ID를 입력해 주세요.');
    }
    const scopes = [...SCOPES, ...((calendar || (prev && prev.scopes && prev.scopes.includes('calendar'))) ? [CAL_SCOPE] : [])];
    const r = await oauthMobile({ clientId, clientSecret: secret, scopes, hint: hint || (prev && prev.profile && prev.profile.email) || '', resume: { kind: 'link', calendar: !!calendar, pair: pair || null } });
    if (!r.ok) return r;
    return finishLink({ clientId, clientSecret: secret, scopes, tok: r.tok, profile: r.profile });
  };

  /* ── v3.3.0 로그인 창 구글 로그인: 연동설정 공통 보관 + 드라이브 보조 키 ── */
  const APPCFG = 'gconfig-app.json';
  const readAppCfg = async () => { try { const t = await store.read(APPCFG); if (!t) return null; const j = JSON.parse(dec.decode(await openWith(await devKey(), t, 'appcfg'))); return j && ((j.android && j.android.clientId) || (j.web && j.web.clientId) || (j.update && j.update.folderId)) ? j : null; } catch (e) { return null; } };
  const writeAppCfg = async (cfg) => { try { await store.write(APPCFG, await sealWith(await devKey(), enc.encode(JSON.stringify(cfg)), 'appcfg')); } catch (e) { /* ignore */ } };
  async function syncAppCfg() { const v = await readJSON('gconfig', null); if (!v || !((v.android && v.android.clientId) || (v.web && v.web.clientId))) return; const a = await readAppCfg(); const k = (o) => JSON.stringify({ d: o.desktop || null, a: o.android || null, w: o.web || null, u: o.update || null }); if (!a || k(a) !== k(v)) await writeAppCfg(v); }
  const UNLOCK_NAME = (uid) => `dailypad-unlock-${uid}.key`;
  const tokFetch = (t) => async (url, opts = {}) => { const r = await nfetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${t}` } }); if (!r.ok) throw new Error(`구글 요청 실패 (${r.status})`); return r; };
  const dFind = async (f, name) => { const q = encodeURIComponent(`name='${String(name).replace(/'/g, "\\'")}' and trashed=false`); const j = await (await f(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime)`)).json(); return j.files || []; };
  const dPut = async (f, id, name, text, appProperties) => { const bd = 'dp' + Date.now() + Math.random().toString(16).slice(2); const meta = id ? { name, appProperties } : { name, parents: ['appDataFolder'], appProperties }; const body = `--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\nContent-Type: application/octet-stream\r\n\r\n${text}\r\n--${bd}--`; const url = (id ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(id)}` : 'https://www.googleapis.com/upload/drive/v3/files') + '?uploadType=multipart&fields=id'; return (await f(url, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${bd}` }, body })).json(); };
  async function ensureUnlock() {
    await need(); const g = await readJSON('google', null); if (!g || !g.refresh_token) return { ok: false, notLinked: true };
    if (!g.profile || !g.profile.sub) { const p = await (await gfetch('https://openidconnect.googleapis.com/v1/userinfo')).json(); const g2 = await readJSON('google', g); g2.profile = { ...(g2.profile || {}), sub: p.sub, email: p.email || (g2.profile || {}).email }; await writeJSON('google', g2); g.profile = g2.profile; }
    const a = await readAcc(); const u = a.users.find(x => x.uid === session.uid); const name = UNLOCK_NAME(session.uid);
    const files = await dFind(gfetch, name);
    if (u.glink && u.glink.sub === g.profile.sub && files.length) return { ok: true };
    const K = rand(32);
    await dPut(gfetch, files[0] && files[0].id, name, JSON.stringify({ format: 'dailypad-unlock', v: 1, uid: session.uid, k: b64(K) }), { kind: 'unlock', uid: session.uid });
    for (const f of files.slice(1)) { try { await gfetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}`, { method: 'DELETE' }); } catch (e) { /* */ } }
    const a2 = await readAcc(); const u2 = a2.users.find(x => x.uid === session.uid);
    u2.glink = { sub: g.profile.sub, email: g.profile.email || '', at: new Date().toISOString(), box: await sealWith(await aesKey(K), unb64(session.dek), 'dek:' + u2.uid) };
    await writeAcc(a2); K.fill(0); return { ok: true, created: true };
  }
  const googleUnlink = async () => {
    try { await need(); for (const f of await dFind(gfetch, UNLOCK_NAME(session.uid))) await gfetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}`, { method: 'DELETE' }); } catch (e) { /* 오프라인 등 */ }
    try { const a = await readAcc(); const u = a.users.find(x => x.uid === (session && session.uid)); if (u && u.glink) { delete u.glink; await writeAcc(a); } } catch (e) { /* */ }
    await store.del(upath('google')); return true;
  };
  auth.googleInfo = async () => { const a = await readAcc(); const c = await readAppCfg(); return { config: !!(c && (WEB ? c.web && c.web.clientId : c.android && c.android.clientId)), linked: a.users.filter(u => u.glink && u.glink.box).length }; };
  async function finishGoogleLogin(cfg, r, reset) {
    const a = await readAcc(); const linked = a.users.filter(u => u.glink && u.glink.box);
    const u = linked.find(x => r.profile.sub && x.glink.sub === r.profile.sub) || linked.find(x => !x.glink.sub && x.glink.email === r.profile.email);
    if (!u) throw new Error(`이 구글 계정(${r.profile.email})과 연결된 Daily Pad 계정이 이 기기에 없습니다. 아이디·비밀번호로 로그인한 뒤 구글 연동을 해 주세요.`);
    guard(u);
    const tf = tokFetch(r.tok.access_token); const files = await dFind(tf, UNLOCK_NAME(u.uid));
    if (!files.length) throw new Error('구글 드라이브에 이 계정의 보조 키가 없습니다. (드라이브 기록을 지웠거나 연동을 해제한 경우) 아이디·비밀번호로 한 번 로그인하면 다시 만들어집니다.');
    let K; try { K = unb64(JSON.parse(await (await tf(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(files[0].id)}?alt=media`)).text()).k); } catch (e) { throw new Error('구글 드라이브의 보조 키를 읽지 못했습니다. 잠시 후 다시 시도해 주세요.'); }
    let dek; try { dek = await openWith(await aesKey(K), u.glink.box, 'dek:' + u.uid); } catch (e) { throw new Error('구글 드라이브의 보조 키가 이 기기의 계정과 맞지 않습니다. 아이디·비밀번호로 로그인한 뒤 구글 연동을 다시 해 주세요.'); }
    u.fails = 0; u.lockUntil = 0; u.lastLogin = new Date().toISOString(); a.lastId = u.id; await writeAcc(a);
    const res = await startSession(u, dek, 'google');
    const prev = (await readJSON('google', null)) || {};
    await writeJSON('google', { ...prev, clientId: r.clientId, ...(r.clientSecret ? { clientSecret: r.clientSecret } : {}), refresh_token: r.tok.refresh_token || prev.refresh_token || '', access_token: r.tok.access_token, expires_at: Date.now() + (r.tok.expires_in - 60) * 1000, scopes: r.tok.scope || prev.scopes || SCOPES.join(' '), profile: r.profile });
    if (reset) return { ...res, reset: true };
    goApp(); return res;
  }
  auth.google = async ({ reset } = {}) => { try {
    const cfg = await readAppCfg();
    const cid = cfg && (WEB ? cfg.web && cfg.web.clientId : cfg.android && cfg.android.clientId);
    if (!cid) throw new Error(`이 ${WEB ? '기기' : '휴대폰'}에는 구글 연동 정보가 아직 없습니다. 아이디·비밀번호로 로그인한 뒤 PC 화면의 QR을 찍어 연결해 주세요.`);
    const a = await readAcc();
    if (!a.users.some(u => u.glink && u.glink.box)) throw new Error(`이 ${WEB ? '기기' : '휴대폰'}에는 구글과 연결된 계정이 아직 없습니다. 아이디·비밀번호로 로그인한 뒤 구글 연동을 하면 다음부터 구글로 로그인할 수 있습니다.`);
    const secret = WEB ? (cfg.web.clientSecret || '') : '';
    const r = await oauthMobile({ clientId: cid, clientSecret: secret, scopes: SCOPES, selectAccount: true, resume: { kind: reset ? 'reset' : 'login' } }); if (!r.ok) throw new Error(r.error);
    return await finishGoogleLogin(cfg, { ...r, clientId: cid, clientSecret: secret }, reset);
  } catch (e) { return err(e); } };
  // 웹 앱: 구글에서 돌아온 직후 이어서 처리 (없으면 null)
  const googleResume = async () => {
    if (!WEB) return null;
    const cb = localStorage.getItem('dp.oauth.cb'); let pend = null; try { pend = JSON.parse(localStorage.getItem('dp.oauth.pending')); } catch (e) { /* */ }
    if (!cb || !pend) return null;
    localStorage.removeItem('dp.oauth.cb'); localStorage.removeItem('dp.oauth.pending');
    const kind = (pend.resume && pend.resume.kind) || 'link';
    try {
      const q = new URLSearchParams(cb);
      if (q.get('error')) throw new Error('구글 로그인이 취소되었습니다.');
      if (q.get('state') !== pend.state) throw new Error('로그인 확인값이 맞지 않습니다. 다시 시도해 주세요.');
      if (Date.now() - pend.at > 15 * 60000) throw new Error('로그인 시간이 지났습니다. 다시 시도해 주세요.');
      const tr = await nfetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ code: q.get('code'), client_id: pend.clientId, ...(pend.clientSecret ? { client_secret: pend.clientSecret } : {}), redirect_uri: pend.redirect, grant_type: 'authorization_code', code_verifier: pend.verifier }) });
      const tok = await tr.json(); if (!tr.ok || !tok.access_token) throw new Error((tok && (tok.error_description || tok.error)) || '토큰을 받지 못했습니다.');
      const p = await (await nfetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tok.access_token}` } })).json();
      const profile = { sub: p.sub || '', email: p.email, name: p.name, picture: p.picture };
      if (kind === 'login' || kind === 'reset') return { kind, ...(await finishGoogleLogin(await readAppCfg(), { tok, profile, clientId: pend.clientId, clientSecret: pend.clientSecret }, kind === 'reset')) };
      const r = await finishLink({ clientId: pend.clientId, clientSecret: pend.clientSecret, scopes: pend.scopes, tok, profile });
      return { kind, ...r, calendar: !!pend.resume.calendar, pair: pend.resume.pair || null };
    } catch (e) { return { kind, ...err(e) }; }
  };
  auth.googleResume = googleResume;
  auth.googleSetPw = async ({ newPw }) => { try { await need(); if (session.via !== 'google') throw new Error('구글 로그인으로 들어온 경우에만 쓸 수 있습니다.'); const e = checkPw(newPw); if (e) throw new Error(e); const a = await readAcc(); const u = a.users.find(x => x.uid === session.uid); u.pw = await wrapKey(newPw, unb64(session.dek), u.uid); u.fails = 0; u.lockUntil = 0; await writeAcc(a); return { ok: true }; } catch (e) { return err(e); } };

  /* ── 웹 앱: 카메라로 QR 읽기 (jsQR) ── */
  const scanWeb = () => new Promise(async (resolve) => {
    if (!navigator.mediaDevices || !window.jsQR) { resolve(err('이 브라우저에서는 카메라를 쓸 수 없습니다. QR 대신 [직접 연결]에 연결 문구를 붙여 넣어 주세요.')); return; }
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); } catch (e) { resolve(err('카메라 권한이 필요합니다. 설정에서 Safari의 카메라 접근을 허용해 주세요.')); return; }
    const ov = document.createElement('div'); ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px';
    const v = document.createElement('video'); v.setAttribute('playsinline', ''); v.muted = true; v.style.cssText = 'width:100%;max-width:520px;max-height:70vh;object-fit:cover';
    const tip = document.createElement('div'); tip.textContent = 'PC 화면의 QR을 네모 안에 비춰 주세요'; tip.style.cssText = 'color:#fff;font-size:15px';
    const x = document.createElement('button'); x.textContent = '취소'; x.style.cssText = 'padding:10px 26px;border-radius:10px;border:0;font-size:15px';
    ov.append(v, tip, x); document.body.appendChild(ov);
    const cv = document.createElement('canvas'); const ctx = cv.getContext('2d', { willReadFrequently: true }); let done = false;
    const end = (r) => { if (done) return; done = true; stream.getTracks().forEach(t => t.stop()); ov.remove(); resolve(r); };
    x.onclick = () => end(err('QR 촬영을 취소했습니다.'));
    v.srcObject = stream; try { await v.play(); } catch (e) { /* */ }
    const tick = () => { if (done) return; if (v.readyState >= 2 && v.videoWidth) { const w = Math.min(800, v.videoWidth), h = Math.round(v.videoHeight * w / v.videoWidth); cv.width = w; cv.height = h; ctx.drawImage(v, 0, 0, w, h); const c = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' }); if (c && c.data) { end({ ok: true, text: c.data }); return; } } requestAnimationFrame(tick); };
    tick();
  });

  /* ── 첨부파일 (앱 저장소에 암호화) ── */
  const relNorm = (rel) => String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '').split('/').filter(x => x && x !== '..' && x !== '.').join('/');
  const attPath = (rel) => upath('att/' + relNorm(rel));
  const readAttB64 = async (rel) => { await need(); const t = await store.read(attPath(rel)); if (!t) throw new Error('첨부파일이 이 휴대폰에 없습니다. 동기화 후 다시 시도해 주세요.'); return b64(await openWith(sessKey, t, 'file')); };
  const writeAttB64 = async (rel, base64) => { await need(); await store.write(attPath(rel), await sealWith(sessKey, unb64(base64), 'file')); };
  const pickFiles = (accept, multiple) => new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; i.multiple = !!multiple; i.onchange = async () => { const out = []; for (const f of i.files) { const b = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(f); }); out.push({ name: f.name, size: f.size, base64: b, type: f.type }); } res(out); }; i.click(); });
  const mime = (name) => ({ pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', hwp: 'application/x-hwp', hwpx: 'application/haansofthwpx', txt: 'text/plain', csv: 'text/csv', zip: 'application/zip' })[String(name).split('.').pop().toLowerCase()] || 'application/octet-stream';
  // 파일을 휴대폰의 다른 앱으로 열기/공유 (임시 폴더에 풀었다가 공유 창 표시)
  const shareFile = async (fileName, base64) => {
    if (native && FS && P.Share) {
      const path = 'share/' + Date.now() + '/' + fileName.replace(/[\\/:*?"<>|]/g, '_');
      await FS.writeFile({ path, data: base64, directory: 'CACHE', recursive: true });
      const { uri } = await FS.getUri({ path, directory: 'CACHE' });
      await P.Share.share({ title: fileName, url: uri, dialogTitle: fileName });
      return { ok: true };
    }
    const a = document.createElement('a'); a.href = `data:${mime(fileName)};base64,${base64}`; a.download = fileName; a.click(); return { ok: true };
  };

  /* ── 자동 업데이트 도우미 (v3.2.0) ── */
  const UPD = { staged: null, cbs: [], progress(pct, phase) { this.cbs.forEach(f => { try { f({ pct, phase }); } catch (e) { /* */ } }); } };
  const UPD_PUB = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE7Q1l1bL/IUywwfxteY2cuvSA0pFR5FiSAIkRiTfP+5et8zXSBibTAWLTS+EBi6ml+H0Rs40KHIbj6cwrsz+CxA==';
  const cmpVer = (a, b) => { const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0 ? 1 : -1; } return 0; };
  const updCfg = async () => { try { const c = await readJSON('gconfig', null); if (c && c.update && c.update.folderId && c.update.apiKey) return c.update; } catch (e) { /* 로그인 전 */ } try { const a = await readAppCfg(); if (a && a.update && a.update.folderId && a.update.apiKey) return a.update; } catch (e) { /* */ } return null; };
  const hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  const MAGIC_U = 'DPPATCH1\n';
  const parseHead = (u8) => {
    const m = new TextDecoder('latin1').decode(u8.subarray(0, MAGIC_U.length)); if (m !== MAGIC_U) throw new Error('Daily Pad 업데이트 파일이 아닙니다.');
    const nl1 = u8.indexOf(10, MAGIC_U.length), nl2 = u8.indexOf(10, nl1 + 1); if (nl1 < 0 || nl2 < 0) throw new Error('업데이트 파일 머리가 잘렸습니다.');
    const headerText = dec.decode(u8.subarray(MAGIC_U.length, nl1));
    return { header: JSON.parse(headerText), headerText, sig: new TextDecoder('latin1').decode(u8.subarray(nl1 + 1, nl2)).trim(), bodyOffset: nl2 + 1 };
  };
  const verifyHead = async (h) => {
    const key = await crypto.subtle.importKey('spki', unb64(UPD_PUB), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(h.sig), enc.encode(h.headerText));
    if (!ok) throw new Error('업데이트 파일의 서명이 맞지 않습니다. 개발자가 만든 파일이 아니거나 바뀐 파일입니다.');
    if (h.header.format !== 'dailypad-patch' || h.header.v !== 1) throw new Error('지원하지 않는 업데이트 형식입니다.');
    return h.header;
  };
  const checkHd = async (hd) => {
    if (hd.platform !== 'mobile') throw new Error('휴대폰용 업데이트 파일이 아닙니다.');
    if (cmpVer(hd.version, VERSION) <= 0) return { same: true };
    if (WEB) return {};   // 웹 앱은 앱 부품(네이티브)이 없어 화면 묶음만 바꾸면 됨
    let build = 0; try { build = +(await reg('App').getInfo()).build || 0; } catch (e) { build = 999999; }
    if (hd.nativeMin && build && build < hd.nativeMin) return { needApk: true, reason: '이 업데이트는 새 앱 설치가 필요합니다. 새 APK를 받아 설치해 주세요.' };
    return {};
  };
  const webBase = () => new URL('.', location.href).href;
  const mimeOf = (rel) => ({ html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', woff2: 'font/woff2', ico: 'image/x-icon', txt: 'text/plain; charset=utf-8' })[String(rel).split('.').pop().toLowerCase()] || 'application/octet-stream';
  // 웹 앱: 받아 둔 묶음을 쓰도록 전환 / 기본(GitHub) 파일로 되돌리기
  const webActivate = async (version) => { const m = await caches.open('dp-meta'); if (version) await m.put('active', new Response(JSON.stringify({ version, at: Date.now() }), { headers: { 'Content-Type': 'application/json' } })); else await m.delete('active'); for (const k of await caches.keys()) if (/^dp-bundle-/.test(k) && k !== 'dp-bundle-' + version) await caches.delete(k); };
  const stageBundle = async (u8) => {
    const h = parseHead(u8); const hd = await verifyHead(h); const body = u8.subarray(h.bodyOffset);
    if (body.length !== hd.payload.size || hex(await crypto.subtle.digest('SHA-256', body)) !== hd.payload.sha256) throw new Error('업데이트 파일이 손상되었습니다. 다시 받아 주세요.');
    const chk = await checkHd(hd); if (chk.same) throw new Error(`이미 v${VERSION}을(를) 쓰고 있습니다.`); if (chk.needApk) throw Object.assign(new Error(chk.reason), { needApk: true });
    UPD.progress(0.5, 'unpack');
    let webCache = null; if (WEB) { if (!('caches' in window) || !navigator.serviceWorker) throw new Error('이 브라우저에서는 웹 앱 업데이트를 받을 수 없습니다. Safari 최신 버전에서 열어 주세요.'); await caches.delete('dp-bundle-' + hd.version); webCache = await caches.open('dp-bundle-' + hd.version); }
    const zip = window.fflate.unzipSync(body); const list = JSON.parse(dec.decode(zip['__files.json']));
    const names = Object.keys(list); let i = 0;
    for (const rel of names) {
      const data = zip[rel]; if (!data) throw new Error('업데이트 파일에 빠진 내용이 있습니다: ' + rel);
      if (hex(await crypto.subtle.digest('SHA-256', data)) !== list[rel][0]) throw new Error('업데이트 내용 검사에 실패했습니다: ' + rel);
      if (native && FS) await FS.writeFile({ path: `bundles/${hd.version}/${rel}`, data: b64(data), directory: 'DATA', recursive: true });
      else if (WEB && webCache) await webCache.put(new URL(rel, webBase()).href, new Response(data, { headers: { 'Content-Type': mimeOf(rel) } }));
      if (++i % 20 === 0) UPD.progress(0.5 + 0.48 * i / names.length, 'unpack');
    }
    UPD.staged = { version: hd.version, notes: hd.notes }; UPD.progress(1, 'done');
    return { ok: true, version: hd.version, notes: hd.notes, mobile: true };
  };

  /* ── window.api ── */
  const api = window.api = {
    mobile: true, browserMode: false,
    info: async () => ({ version: VERSION, dataDir: '(휴대폰 앱 저장소)', mobile: true }),
    auth,
    loadData: () => readJSON('db', null),
    saveData: (o) => writeJSON('db', o),
    saveDataSync: (o) => { writeJSON('db', o); return true; },
    getSecrets: () => readJSON('secrets', {}),
    setSecrets: (o) => writeJSON('secrets', o || {}),
    syncBaseGet: async () => { const o = await readJSON('syncbase', null); return o ? o.text : ''; },
    syncBaseSet: async (t) => { if (!t) { await store.del(upath('syncbase')); return true; } return writeJSON('syncbase', { text: t }); },

    pickAttach: async (ownerId) => { const fs = await pickFiles('', true); const out = []; for (const f of fs) { let name = f.name, i = 1; const dir = String(ownerId).replace(/[^\w-]/g, ''); while (await store.read(attPath(dir + '/' + name))) { const m = f.name.match(/^(.*?)(\.[^.]*)?$/); name = `${m[1]} (${i++})${m[2] || ''}`; } const rel = dir + '/' + name; await writeAttB64(rel, f.base64); out.push({ name, rel, size: f.size }); } return out; },
    addAttachPaths: async () => ({ ok: true, files: [] }),
    openAttach: async (rel) => { try { return await shareFile(relNorm(rel).split('/').pop(), await readAttB64(rel)); } catch (e) { if (window.App && App.toast) App.toast(e.message, 'err'); return err(e); } },
    readAttach: async (rel) => { try { return { ok: true, base64: await readAttB64(rel) }; } catch (e) { return err(e); } },
    writeAttach: async ({ rel, base64 }) => { try { await writeAttB64(rel, base64); return { ok: true }; } catch (e) { return err(e); } },
    deleteAttach: async (rel) => { await need(); await store.del(attPath(rel)); return true; },
    attachList: async () => { try { await need(); const base = upath('att/'); return { ok: true, files: (await store.list(upath('att'))).map(f => ({ rel: f.path.slice(base.length), size: Math.max(0, Math.round((f.size || 0) * 0.75) - 28) })) }; } catch (e) { return err(e); } },

    openExternal: async (url) => { if (/^https?:/i.test(url) && P.Browser) return P.Browser.open({ url }); window.open(url, '_blank'); return true; },
    print: NOT('인쇄'), printPdfData: NOT('인쇄·PDF 미리보기'),
    saveFile: async ({ base64, fileName }) => { try { return await shareFile(fileName, base64); } catch (e) { return err(e); } },
    pickRead: async ({ filters } = {}) => { const fs = await pickFiles(filters && filters[0] ? filters[0].extensions.map(x => '.' + x).join(',') : '', false); return fs[0] ? { ok: true, name: fs[0].name, base64: fs[0].base64 } : { ok: false }; },
    exportBackup: NOT('백업 파일 만들기(동기화를 쓰세요)'), importBackup: NOT('백업 파일 복원(동기화를 쓰세요)'),
    backupInfo: async () => ({ ok: true, portable: '(휴대폰 앱)', autoDir: '휴대폰 데이터는 [PC ↔ 모바일 동기화]로 구글 드라이브에 보관됩니다.', extra: '' }),
    backupOpenDir: NOT('백업 폴더 열기'), backupPickExtra: NOT('추가 백업 폴더'), backupClearExtra: async () => ({ ok: true }),

    fetchUrl: async (url) => { try { const r = await nfetch(url, { headers: UA, binary: true }); const buf = new Uint8Array(await r.arrayBuffer()); const ct = r.headers.get('content-type') || ''; let cs = (ct.match(/charset=([\w-]+)/i) || [])[1]; if (!cs) { const head = new TextDecoder('latin1').decode(buf.slice(0, 3000)); cs = (head.match(/charset=["']?([\w-]+)/i) || [])[1] || 'utf-8'; } let text; try { text = new TextDecoder(cs.toLowerCase() === 'ks_c_5601-1987' ? 'euc-kr' : cs).decode(buf); } catch (e) { text = dec.decode(buf); } return { ok: r.ok, status: r.status, contentType: ct, text }; } catch (e) { return { ok: false, status: 0, error: String(e.message || e) }; } },
    fetchJson: async ({ url, method, headers, body, form: fm }) => { try { const o = { method: method || 'GET', headers: { ...(headers || {}) } }; if (fm) { o.body = form(fm); o.headers['Content-Type'] = 'application/x-www-form-urlencoded'; } else if (body !== undefined) { o.body = typeof body === 'string' ? body : JSON.stringify(body); if (!o.headers['Content-Type']) o.headers['Content-Type'] = 'application/json'; } const r = await nfetch(url, o); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* */ } return { ok: r.ok, status: r.status, json, text: json ? undefined : text }; } catch (e) { return { ok: false, status: 0, error: String(e.message || e) }; } },
    schoolFetch: async ({ url, year }) => { try { const years = Array.isArray(year) ? year : [year || new Date().getFullYear()]; const page = await nfetch(url, { headers: UA }); const html = await page.text(); const siteId = (html.match(/id="siteId"[^>]*value="([^"]+)"/) || html.match(/value="([^"]+)"[^>]*id="siteId"/) || [])[1]; const fnctNo = (html.match(/id="fnctNo"[^>]*value="([^"]+)"/) || html.match(/value="([^"]+)"[^>]*id="fnctNo"/) || [])[1]; if (!siteId || !fnctNo || !/schdulmanage/.test(html)) return { ok: true, kind: 'html', html }; const origin = new URL(url).origin; const out = []; for (const y of years) { const r = await nfetch(`${origin}/schdulmanage/${siteId}/${fnctNo}/yearSchdul.do`, { method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Referer: url }, body: `kind=&year=${y}` }); out.push(await r.text()); } return { ok: true, kind: 'k2', html: out.join('\n') }; } catch (e) { return err(e); } },
    kmaWarnings: async () => { if (WEB) return { ok: false, web: true }; try { const r = await nfetch('https://www.weather.go.kr/w/wnuri-fct2021/weather/warning.do', { headers: UA }); return r.ok ? { ok: true, html: await r.text() } : err(`기상청 응답 오류 (${r.status})`); } catch (e) { return err(e); } },
    clipRead: async () => { try { return await navigator.clipboard.readText(); } catch (e) { return ''; } },
    clipWrite: async (t) => { try { await navigator.clipboard.writeText(String(t || '')); } catch (e) { /* */ } return true; },
    parseHwp: NOT('한글 문서 읽기'), exportHwpx: NOT('한글 문서 저장'), ocrRecognize: NOT('명함 글자 인식(OCR)'),

    googleStatus: async () => { try { const g = await readJSON('google', null); if (!(g && g.refresh_token)) return { loggedIn: false }; const u = (await readAcc()).users.find(x => x.uid === session.uid); return { loggedIn: true, profile: g.profile, calendar: !g.scopes || g.scopes.includes('calendar'), unlock: !!(u && u.glink) }; } catch (e) { return { loggedIn: false }; } },
    googleConfig: async () => { const c = await readJSON('gconfig', null); return c && c.android && c.android.clientId ? { ok: true, android: c.android.clientId, desktopClientId: (c.desktop || {}).clientId || '', name: c.name || '', source: 'vault' } : { ok: false, mobile: true }; },
    googleConfigImport: async (cfg) => { try { if (WEB ? !(cfg && cfg.web && cfg.web.clientId) : !(cfg && cfg.android && cfg.android.clientId)) throw new Error(WEB ? '이 설정 파일에는 웹 앱용 클라이언트 ID가 없습니다. 웹 클라이언트가 들어 있는 연동설정 파일을 받아 주세요.' : '이 설정 파일에는 안드로이드 클라이언트 ID가 없습니다. 안드로이드 ID가 들어 있는 연동설정 파일을 받아 주세요.'); const rec = { ...cfg, importedAt: new Date().toISOString() }; await writeJSON('gconfig', rec); await writeAppCfg(rec); return { ok: true }; } catch (e) { return err(e); } },
    googleConfigClear: async () => { await store.del(upath('gconfig')); await store.del(APPCFG); return { ok: true }; },
    // v3.2.0 자동 업데이트: 화면 묶음(www)을 받아 앱 저장소에 풀고, 앱이 그 묶음을 쓰도록 전환 (다시 설치 불필요)
    updateInfo: async () => { if (WEB) return { ok: true, version: VERSION, mobile: true, web: true, canApply: !!(navigator.serviceWorker && 'caches' in window), staged: UPD.staged, hasConfig: !!(await updCfg()) }; let build = 0; try { const i = await reg('App').getInfo(); build = +i.build || 0; } catch (e) { /* 웹 */ } return { ok: true, version: VERSION, native: build, mobile: true, canApply: native, staged: UPD.staged, hasConfig: !!(await updCfg()) }; },
    updateCheck: async () => { try {
      const u = await updCfg(); if (!u) return { ok: false, noConfig: true, error: '연동설정 파일에 업데이트 폴더 정보가 없습니다. 업데이트 폴더가 들어 있는 연동설정 파일을 불러와 주세요.' };
      const q = encodeURIComponent(`'${u.folderId}' in parents and trashed=false`);
      const r = await nfetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,size)&pageSize=200&key=${encodeURIComponent(u.apiKey)}`); const j = await r.json();
      if (!r.ok) throw new Error('업데이트 폴더를 읽지 못했습니다. 폴더 공유 설정을 확인해 주세요.');
      const list = (j.files || []).map(f => { const m = /^DailyPad_(\d+\.\d+\.\d+)_mobile\.dppatch$/i.exec(f.name); return m ? { ...f, version: m[1], size: +f.size || 0 } : null; }).filter(Boolean).sort((a, b) => cmpVer(b.version, a.version));
      const top = list[0]; if (!top || cmpVer(top.version, VERSION) <= 0) return { ok: true, available: false, version: VERSION };
      const hr = await nfetch(`https://www.googleapis.com/drive/v3/files/${top.id}?alt=media&key=${encodeURIComponent(u.apiKey)}`, { headers: { Range: 'bytes=0-32767' }, binary: true });
      const hd = await verifyHead(parseHead(new Uint8Array(await hr.arrayBuffer())));
      const chk = await checkHd(hd);
      return { ok: true, available: !chk.same, version: hd.version, notes: hd.notes, size: top.size, fileId: top.id, needApk: chk.needApk, reason: chk.reason, folderUrl: `https://drive.google.com/drive/folders/${u.folderId}` };
    } catch (e) { return err(e); } },
    updateDownload: async ({ fileId }) => { try {
      const u = await updCfg(); if (!u) throw new Error('업데이트 폴더 정보가 없습니다.');
      UPD.progress(0.1, 'download');
      const r = await nfetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&key=${encodeURIComponent(u.apiKey)}`, { binary: true });
      if (!r.ok) throw new Error(`업데이트 파일을 받지 못했습니다 (${r.status})`);
      return await stageBundle(new Uint8Array(await r.arrayBuffer()));
    } catch (e) { return err(e); } },
    updateOpenFile: async () => { try { const fs2 = await pickFiles('.dppatch', false); if (!fs2[0]) return { ok: false, canceled: true }; return await stageBundle(unb64(fs2[0].base64)); } catch (e) { return err(e); } },
    updateApply: async () => { try {
      if (!UPD.staged) throw new Error('적용할 업데이트가 없습니다.');
      if (WEB) { await webActivate(UPD.staged.version); setTimeout(() => location.reload(), 400); return { ok: true, web: true }; }
      if (!native || !FS) return { ok: true, dry: true };
      const { uri } = await FS.getUri({ path: `bundles/${UPD.staged.version}`, directory: 'DATA' });
      const wv = reg('WebView'); await wv.setServerBasePath({ path: uri.replace(/^file:\/\//, '') }); await wv.persistServerBasePath();
      return { ok: true };   // 앱 화면이 새 묶음으로 다시 열림
    } catch (e) { return err(e); } },
    onUpdateProgress: (cb) => { UPD.cbs.push(cb); return () => { UPD.cbs = UPD.cbs.filter(x => x !== cb); }; },
    googleResume,
    // v3.3.4 PC QR에 담긴 업데이트 폴더 정보 저장 (QR로만 연결한 기기도 자동 업데이트)
    setUpdateConfig: async (u) => { try { if (!u || !u.f || !u.k) return { ok: false }; const ac = (await readAppCfg()) || {}; await writeAppCfg({ ...ac, update: { folderId: String(u.f), apiKey: String(u.k) } }); return { ok: true }; } catch (e) { return err(e); } },
    webReset: async () => { if (!WEB) return { ok: false }; try { await webActivate(null); } catch (e) { /* */ } location.reload(); return { ok: true }; },
    scanQR: async () => { if (WEB) return scanWeb(); const sc = reg('CapacitorBarcodeScanner'); if (!sc) return err('QR 촬영은 설치된 모바일 앱에서만 됩니다.'); try { const r = await sc.scanBarcode({ hint: 0, scanInstructions: 'PC 화면의 QR 코드를 비춰 주세요', scanButton: false, scanText: ' ', cameraDirection: 1, scanOrientation: 3 }); return r && r.ScanResult ? { ok: true, text: r.ScanResult } : err('QR을 읽지 못했습니다.'); } catch (e) { return err(/cancel/i.test(String(e && e.message)) ? '촬영을 취소했습니다.' : e); } },
    googleLogin, googleLogout: googleUnlink, googleUnlockEnsure: async () => { try { return await ensureUnlock(); } catch (e) { return err(e); } },
    googleCalendar: async ({ timeMin, timeMax }) => { const g0 = await readJSON('google', null); if (g0 && g0.scopes && !g0.scopes.includes('calendar')) return { ok: false, needScope: 'calendar', error: '구글 캘린더 읽기 권한이 아직 없습니다. [캘린더 권한 허용]을 눌러 주세요.' }; try { const u = 'https://www.googleapis.com/calendar/v3/calendars/primary/events?' + form({ timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '2500' }); const j = await (await gfetch(u)).json(); return { ok: true, items: (j.items || []).map(it => ({ id: it.id, title: it.summary || '(제목 없음)', detail: it.description || '', start: (it.start.date || it.start.dateTime || '').slice(0, 10), end: it.end.date ? new Date(new Date(it.end.date).getTime() - 86400000).toISOString().slice(0, 10) : (it.end.dateTime || '').slice(0, 10) })) }; } catch (e) { return err(e); } },
    googleDriveBackup: NOT('드라이브 백업(동기화를 쓰세요)'), googleDriveRestore: NOT('드라이브 복원(동기화를 쓰세요)'),
    driveFind: async ({ name }) => { try { const q = encodeURIComponent(`name='${String(name).replace(/'/g, "\\'")}' and trashed=false`); const j = await (await gfetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime,size,appProperties)`)).json(); return { ok: true, files: j.files || [] }; } catch (e) { return err(e); } },
    driveGet: async ({ id }) => { try { return { ok: true, text: await (await gfetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`)).text() }; } catch (e) { return err(e); } },
    drivePut: async ({ id, name, text, appProperties }) => { try { const bd = 'dp' + Date.now() + Math.random().toString(16).slice(2); const meta = id ? { name, appProperties } : { name, parents: ['appDataFolder'], appProperties }; const body = `--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\nContent-Type: application/octet-stream\r\n\r\n${text}\r\n--${bd}--`; const url = (id ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(id)}` : 'https://www.googleapis.com/upload/drive/v3/files') + '?uploadType=multipart&fields=id,modifiedTime'; const j = await (await gfetch(url, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${bd}` }, body })).json(); return { ok: true, id: j.id, modifiedTime: j.modifiedTime }; } catch (e) { return err(e); } },
    driveDel: async ({ id }) => { try { await gfetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`, { method: 'DELETE' }); return { ok: true }; } catch (e) { return err(e); } },

    aiChat: async ({ provider, model, system, messages }) => { const key = (await api.getSecrets())[provider]; if (!key) return err('API 키가 없습니다. [AI 비서 › 설정]에서 키를 입력해 주세요.'); try {
      if (provider === 'openai') { const r = await nfetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify({ model, messages: [{ role: 'system', content: system }, ...messages] }) }); const j = await r.json(); return r.ok ? { ok: true, text: j.choices[0].message.content } : err((j.error && j.error.message) || `오류 (${r.status})`); }
      if (provider === 'gemini') { const r = await nfetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })) }) }); const j = await r.json(); if (!r.ok) return err((j.error && j.error.message) || `오류 (${r.status})`); const parts = (((j.candidates || [])[0] || {}).content || {}).parts || []; return { ok: true, text: parts.filter(p => p.text && !p.thought).map(p => p.text).join('\n') || '(빈 응답)' }; }
      if (provider === 'claude') { const r = await nfetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model, max_tokens: 4096, system, messages }) }); const j = await r.json(); return r.ok ? { ok: true, text: (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n') } : err((j.error && j.error.message) || `오류 (${r.status})`); }
      return err('알 수 없는 AI');
    } catch (e) { return err('연결 실패: ' + (e.message || e)); } },
    aiVision: async ({ provider, model, prompt, imageBase64, mimeType }) => { const key = (await api.getSecrets())[provider]; if (!key) return err('API 키가 없습니다.'); const mt = mimeType || 'image/png'; try {
      if (provider === 'claude') { const r = await nfetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model, max_tokens: 1024, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: mt, data: imageBase64 } }, { type: 'text', text: prompt }] }] }) }); const j = await r.json(); return r.ok ? { ok: true, text: (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n') } : err((j.error && j.error.message) || `오류 (${r.status})`); }
      if (provider === 'openai') { const r = await nfetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify({ model, max_tokens: 1024, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${mt};base64,${imageBase64}` } }] }] }) }); const j = await r.json(); return r.ok ? { ok: true, text: j.choices[0].message.content } : err((j.error && j.error.message) || `오류 (${r.status})`); }
      if (provider === 'gemini') { const r = await nfetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mt, data: imageBase64 } }, { text: prompt }] }] }) }); const j = await r.json(); if (!r.ok) return err((j.error && j.error.message) || `오류 (${r.status})`); const parts = (((j.candidates || [])[0] || {}).content || {}).parts || []; return { ok: true, text: parts.filter(p => p.text && !p.thought).map(p => p.text).join('\n') }; }
      return err('알 수 없는 AI');
    } catch (e) { return err('연결 실패: ' + (e.message || e)); } },
    aiModels: async ({ provider }) => { const key = (await api.getSecrets())[provider]; if (!key) return err('API 키가 없습니다.'); try {
      if (provider === 'openai') { const j = await (await nfetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${key}` } })).json(); if (j.error) throw new Error(j.error.message); return { ok: true, models: j.data.map(m => m.id).filter(id => /^(gpt|o\d|chatgpt)/.test(id) && !/(audio|realtime|image|tts|transcribe|search|embedding|moderation)/.test(id)).sort().reverse() }; }
      if (provider === 'gemini') { const j = await (await nfetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } })).json(); if (j.error) throw new Error(j.error.message); return { ok: true, models: (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(m.name) && !/(image|tts|audio|embedding|live)/.test(m.name)).map(m => m.name.replace('models/', '')).sort().reverse() }; }
      if (provider === 'claude') { const j = await (await nfetch('https://api.anthropic.com/v1/models?limit=100', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } })).json(); if (j.error) throw new Error(j.error.message); return { ok: true, models: (j.data || []).map(m => m.id) }; }
      return err('알 수 없는 AI');
    } catch (e) { return err(e); } },

    bgSet: async ({ dataUrl, mime: mt }) => { await writeJSON('bg', { dataUrl }); return { ok: true, mime: mt || 'image/jpeg' }; },
    bgGet: async () => { const o = await readJSON('bg', null); return o && o.dataUrl ? { ok: true, dataUrl: o.dataUrl } : { ok: false }; },
    bgClear: async () => { await store.del(upath('bg')); await store.del('loginbg'); return { ok: true }; },
    bgSetLogin: async ({ dataUrl }) => { if (dataUrl) await store.write('loginbg', dataUrl); else await store.del('loginbg'); return { ok: true }; },
    bgGetLogin: async () => { const d = await store.read('loginbg'); return d ? { ok: true, dataUrl: d } : { ok: false }; },
  };

  /* ── 앱 화면 연결: 로그인 확인, 뒤로가기 버튼, 앱 전환 시 동기화 ── */
  const isMain = /index\.html$|\/$/.test(location.pathname) && !/login\.html$/.test(location.pathname);
  if (isMain && !sessionStorage.getItem(SS)) { location.replace('login.html'); return; }
  if (/login\.html$/.test(location.pathname)) {
    document.addEventListener('DOMContentLoaded', () => {
      const pts = document.querySelector('.lg-points');
      const card = document.getElementById('card');
      if (card) new MutationObserver(() => { const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (/이 PC/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/이 PC/g, WEB ? '이 기기' : '이 휴대폰'); }).observe(card, { childList: true, subtree: true });
      const ver = document.getElementById('ver'); if (ver && WEB) { const fix = () => { if (/포터블/.test(ver.textContent)) ver.textContent = ver.textContent.replace('포터블', '아이폰·아이패드 웹 앱'); }; fix(); new MutationObserver(fix).observe(ver, { childList: true, characterData: true, subtree: true }); }
      if (pts && WEB) { pts.innerHTML = '<li><b>이 기기 안에 암호화</b><span>업무·일정·메모를 이 기기의 Safari 저장 공간에 암호화해서 보관합니다.</span></li><li><b>PC와 동기화</b><span>로그인 후 [환경설정 › PC와 연결 (QR)]로 PC 화면의 QR을 찍으면 PC 데이터를 받아옵니다. 공유 버튼 › [홈 화면에 추가]로 앱처럼 쓸 수 있어요.</span></li>'; return; }
      if (pts) pts.innerHTML = '<li><b>휴대폰 안에 암호화</b><span>업무·일정·메모를 이 휴대폰의 앱 전용 공간에 암호화해서 보관합니다.</span></li><li><b>PC와 동기화</b><span>로그인 후 [환경설정 › PC ↔ 모바일 동기화]를 켜면 PC 데이터를 받아옵니다. PC와 같은 아이디·비밀번호로 만들면 편해요.</span></li>';
    });
  }
  if (WEB && navigator.serviceWorker) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* 지원 안 함 */ });
    // GitHub의 기본 파일이 받아 둔 묶음보다 새 버전이면 기본 파일로 돌아감 (개발자가 GitHub에 직접 새 버전을 올린 경우)
    setTimeout(async () => { try { const t = await (await fetch('mobile-env.js?sw-bypass=1', { cache: 'no-store' })).text(); const base = (t.match(/DP_VERSION="([^"]+)"/) || [])[1]; if (base && cmpVer(base, VERSION) > 0) { const m = await (await caches.open('dp-meta')).match('active'); if (m) { await webActivate(null); location.reload(); } } } catch (e) { /* 오프라인 */ } }, 3000);
  }
  if (WEB) document.addEventListener('visibilitychange', () => document.dispatchEvent(new Event(document.hidden ? 'dp-pause' : 'dp-resume')));
  if (P.App) {
    P.App.addListener('backButton', () => {
      const A = window.App; if (!A) { P.App.minimizeApp && P.App.minimizeApp(); return; }
      const pop = document.querySelector('.pop'); if (pop && A.closePop) { A.closePop(); return; }
      const modals = document.querySelectorAll('.modal-back'); if (modals.length) { const x = modals[modals.length - 1].querySelector('.modal-head .icon-btn, .modal-head button'); if (x) x.click(); else modals[modals.length - 1].remove(); return; }
      const lb = document.querySelector('.lightbox-ov'); if (lb) { lb.remove(); return; }
      if (document.body.classList.contains('drawer-open')) { A.drawer(false); return; }
      const pk = document.querySelector('.peek.open'); if (pk) { const c = pk.querySelector('.peek-close, [title="닫기"]'); if (c) c.click(); else pk.classList.remove('open'); return; }
      if (A.current && A.current !== 'dashboard') { A.go('dashboard'); return; }
      P.App.minimizeApp && P.App.minimizeApp();
    });
    P.App.addListener('appStateChange', ({ isActive }) => { document.dispatchEvent(new Event(isActive ? 'dp-resume' : 'dp-pause')); });
  }
})();
