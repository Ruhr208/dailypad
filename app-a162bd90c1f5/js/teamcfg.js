/* 연동설정 파일(.dpcfg) 읽기·만들기 (v3.1.1)
 * 구글 클라이언트 정보(PC·안드로이드)를 다른 사용자에게 나눠 주는 파일.
 * - 형식: 'DPCFG1:' + base64(iv 12바이트 + AES-256-GCM 암호문)
 * - 프로그램에 들어 있는 열쇠로 암호화: 메모장으로 열어도 알아볼 수 없고, 한 글자라도 바뀌면 GCM 검사에서 거부됨.
 *   (열쇠가 프로그램 안에 있으므로 '잠금장치' 수준. 이 값들은 원래 앱 식별 정보라 이것만으로 남의 데이터에 접근할 수 없음)
 * - 메모장으로 채운 텍스트 양식(키 = 값)과 예전 google-config.json도 읽음.
 * 이 파일은 'Daily Pad 연동설정 파일 만들기.html'에도 그대로 들어갑니다. 열쇠(KEY)를 바꾸면 예전 파일을 못 읽습니다.
 */
'use strict';
(function (root) {
  const KEY = 'Ktv8jyk2R/HZsUl0sHyFo8nKHoRIwox3zw46XZ0kgqo=';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const key = () => crypto.subtle.importKey('raw', unb64(KEY), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const AAD = enc.encode('dailypad-team-config-v1');
  const ID_RE = /^[0-9]+-[0-9a-z]+\.apps\.googleusercontent\.com$/i;
  const T = {
    ID_RE,
    // 값 검사 → 정리된 설정 객체
    normalize(o) {
      const d = String((o.desktop && o.desktop.clientId) || o.desktopId || '').trim();
      const ds = String((o.desktop && o.desktop.clientSecret) || o.desktopSecret || '').trim();
      const a = String((o.android && o.android.clientId) || o.androidId || '').trim();
      // v3.3.3 아이폰·아이패드 웹 앱용 (선택): 유형 '웹 애플리케이션' 클라이언트
      const w = String((o.web && o.web.clientId) || o.webId || '').trim(); const ws = String((o.web && o.web.clientSecret) || o.webSecret || '').trim();
      if (w && !ID_RE.test(w)) throw new Error('웹 앱 클라이언트 ID가 올바르지 않습니다.');
      if (w && !ws) throw new Error('웹 앱 클라이언트 보안 비밀번호가 비어 있습니다.');
      if (w && (w === d || w === a)) throw new Error('웹 앱 클라이언트 ID가 PC·안드로이드와 같습니다. 유형을 \'웹 애플리케이션\'으로 따로 만들어야 합니다.');
      if (!ID_RE.test(d)) throw new Error('PC(데스크톱) 클라이언트 ID가 올바르지 않습니다. (예: 1234-abcd.apps.googleusercontent.com)');
      if (!ds) throw new Error('PC 클라이언트 보안 비밀번호가 비어 있습니다.');
      if (a && !ID_RE.test(a)) throw new Error('안드로이드 클라이언트 ID가 올바르지 않습니다.');
      if (a && a === d) throw new Error('PC와 안드로이드 클라이언트 ID가 같습니다. 안드로이드용은 유형을 Android로 따로 만들어야 합니다.');
      // v3.2.0 자동 업데이트: 드라이브 공유 폴더(주소 또는 ID) + API 키
      const folderIn = String((o.update && o.update.folderId) || o.updateFolder || '').trim();
      const folder = T.folderId(folderIn);
      const key = String((o.update && o.update.apiKey) || o.updateKey || '').trim();
      if (folderIn && !folder) throw new Error('업데이트 폴더 주소가 올바르지 않습니다. 드라이브 폴더의 공유 링크를 붙여넣어 주세요.');
      if (folder && !/^AIza[\w-]{30,}$/.test(key)) throw new Error('업데이트용 API 키가 올바르지 않습니다. (AIza로 시작)');
      if (!folder && key) throw new Error('업데이트 폴더 주소가 비어 있습니다.');
      return { format: 'dailypad-team-config', v: 1, name: String(o.name || '').trim().slice(0, 60), createdAt: o.createdAt || new Date().toISOString(), desktop: { clientId: d, clientSecret: ds }, android: { clientId: a }, ...(w ? { web: { clientId: w, clientSecret: ws } } : {}), ...(folder ? { update: { folderId: folder, apiKey: key } } : {}) };
    },
    folderId(v) { const t = String(v || '').trim(); if (!t) return ''; const m = t.match(/folders\/([\w-]{10,})/) || t.match(/[?&]id=([\w-]{10,})/); if (m) return m[1]; return /^[\w-]{10,}$/.test(t) ? t : ''; },
    async encode(o) {
      const cfg = T.normalize(o); const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, await key(), enc.encode(JSON.stringify(cfg))));
      const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
      return 'DPCFG1:' + b64(all);
    },
    // 메모장 양식: "PC_클라이언트_ID = ..." 형식
    parseTxt(text) {
      const map = {};
      String(text).split(/\r?\n/).forEach(line => { const m = line.replace(/^\uFEFF/, '').match(/^\s*([^#=]+?)\s*[=:]\s*(.*?)\s*$/); if (m) map[m[1].replace(/\s+/g, '_')] = m[2]; });
      const pick = (...ks) => { for (const k of ks) { const hit = Object.keys(map).find(x => x.toLowerCase() === k.toLowerCase()); if (hit && map[hit]) return map[hit]; } return ''; };
      return { name: pick('연동_이름', '팀_이름', '이름', 'name'), desktopId: pick('PC_클라이언트_ID', 'PC_ID', 'desktop_client_id'), desktopSecret: pick('PC_보안_비밀번호', 'PC_클라이언트_보안_비밀번호', 'desktop_client_secret'), androidId: pick('안드로이드_클라이언트_ID', 'Android_클라이언트_ID', 'android_client_id'), webId: pick('웹_클라이언트_ID', 'web_client_id'), webSecret: pick('웹_보안_비밀번호', 'web_client_secret'), updateFolder: pick('업데이트_폴더_주소', '업데이트_폴더', 'update_folder'), updateKey: pick('업데이트_API_키', 'API_키', 'update_api_key') };
    },
    async decode(text) {
      const t = String(text || '').replace(/^\uFEFF/, '').trim();
      if (t.startsWith('DPCFG1:')) {
        let plain; try { const u = unb64(t.slice(7).replace(/\s+/g, '')); plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: AAD }, await key(), u.subarray(12)); }
        catch (e) { throw new Error('설정 파일이 손상되었거나 바뀌었습니다. 연동설정 파일을 다시 받아 주세요.'); }
        return T.normalize(JSON.parse(dec.decode(plain)));
      }
      if (t.startsWith('{')) { const j = JSON.parse(t); return T.normalize(j); }
      if (/=|:/.test(t)) return T.normalize(T.parseTxt(t));
      throw new Error('Daily Pad 연동설정 파일이 아닙니다.');
    },
    TEMPLATE: '# Daily Pad 연동설정 양식\r\n# 각 줄의 = 뒤에 Google Cloud에서 복사한 값을 붙여넣고 저장하세요.\r\n# (# 으로 시작하는 줄은 설명이라 무시됩니다)\r\n\r\n연동_이름 = \r\nPC_클라이언트_ID = \r\nPC_보안_비밀번호 = \r\n안드로이드_클라이언트_ID = \r\n\r\n# (선택) 아이폰·아이패드 웹 앱: \'웹 애플리케이션\' 유형 클라이언트\r\n웹_클라이언트_ID = \r\n웹_보안_비밀번호 = \r\n\r\n# (선택) 자동 업데이트: 드라이브 공유 폴더 링크와 API 키\r\n업데이트_폴더_주소 = \r\n업데이트_API_키 = \r\n',
  };
  root.TeamCfg = T;
  if (root.App) root.App.TeamCfg = T;
})(typeof window !== 'undefined' ? window : globalThis);
