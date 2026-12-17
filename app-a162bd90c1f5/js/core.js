/* Dayline - 공통 모듈 */
'use strict';
const App = window.App = { pages: {}, db: null, current: 'dashboard', params: {} };

/* ───────── 브라우저 테스트용 대체 API ───────── */
if (!window.api) {
  const LS = 'workdesk-db';
  window.api = {
    browserMode: true,
    info: async () => ({ version: 'dev', dataDir: '(브라우저 저장소)' }),
    loadData: async () => { try { return JSON.parse(localStorage.getItem(LS)); } catch (e) { return null; } },
    saveData: async (o) => { localStorage.setItem(LS, JSON.stringify(o)); return true; },
    saveDataSync: (o) => { localStorage.setItem(LS, JSON.stringify(o)); return true; },
    pickAttach: async () => [], openAttach: async () => {}, deleteAttach: async () => {},
    openExternal: async (u) => window.open(u, '_blank'),
    print: async ({ html }) => { const w = window.open('', '_blank'); w.document.write(html); w.document.close(); w.print(); return { ok: true }; },
    fetchUrl: async (u) => { try { const r = await fetch(u); return { ok: r.ok, status: r.status, text: await r.text(), contentType: r.headers.get('content-type') }; } catch (e) { return { ok: false, error: String(e) }; } },
    exportBackup: async () => { const b = new Blob([JSON.stringify({ format: 'workdesk-backup', db: App.db })]); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'backup.wdbak'; a.click(); return { ok: true }; },
    importBackup: async () => ({ ok: false, error: '브라우저 모드에서는 지원하지 않습니다.' }),
    googleStatus: async () => ({ loggedIn: false }), googleLogin: async () => ({ ok: false, error: '프로그램(exe)에서만 사용할 수 있습니다.' }), googleLogout: async () => true,
    fetchJson: async ({ url, method, headers, body }) => { try { const r = await fetch(url, { method: method || 'GET', headers, body: body && typeof body !== 'string' ? JSON.stringify(body) : body }); const t = await r.text(); let json = null; try { json = JSON.parse(t); } catch (e) { /* */ } return { ok: r.ok, status: r.status, json, text: t }; } catch (e) { return { ok: false, error: String(e) }; } },
    schoolFetch: async () => ({ ok: false, error: '브라우저 모드에서는 지원하지 않습니다.' }),
    saveFile: async ({ base64, fileName }) => { const a = document.createElement('a'); a.href = 'data:application/octet-stream;base64,' + base64; a.download = fileName; a.click(); return { ok: true }; },
    getSecrets: async () => { try { return JSON.parse(localStorage.getItem('workdesk-secrets')) || {}; } catch (e) { return {}; } },
    setSecrets: async (o) => { localStorage.setItem('workdesk-secrets', JSON.stringify(o)); return true; },
    aiChat: async () => ({ ok: false, error: '프로그램(exe)에서만 사용할 수 있습니다.' }), aiModels: async () => ({ ok: false, error: '프로그램(exe)에서만 사용할 수 있습니다.' }),
    googleCalendar: async () => ({ ok: false, error: '로그인 필요' }), googleDriveBackup: async () => ({ ok: false, error: '로그인 필요' }), googleDriveRestore: async () => ({ ok: false, error: '로그인 필요' }),
    readAttach: async () => ({ ok: false }), exportHwpx: async () => ({ ok: false, error: '프로그램(exe)에서만 사용할 수 있습니다.' }),
    bgSet: async ({ dataUrl }) => { App._bgMem = dataUrl; return { ok: true, mime: 'image/jpeg' }; }, bgGet: async () => (App._bgMem ? { ok: true, dataUrl: App._bgMem } : { ok: false }), bgClear: async () => { App._bgMem = null; return { ok: true }; },
    backupInfo: async () => ({ ok: true, portable: '(프로그램 폴더)', autoDir: '(프로그램 폴더)/data/users/<계정>/backups', extra: App._extraMem || '' }), backupOpenDir: async () => ({ ok: false }), backupPickExtra: async () => { App._extraMem = '/선택한/폴더'; return { ok: true, path: App._extraMem }; }, backupClearExtra: async () => { App._extraMem = ''; return { ok: true }; },
    bgSetLogin: async () => ({ ok: true }), bgGetLogin: async () => ({ ok: false }),
    pickRead: ({ filters } = {}) => new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; if (filters && filters[0]) i.accept = filters[0].extensions.map(x => '.' + x).join(','); i.onchange = () => { const f = i.files[0]; if (!f) return res({ ok: false }); const r = new FileReader(); r.onload = () => res({ ok: true, name: f.name, base64: String(r.result).split(',')[1] }); r.readAsDataURL(f); }; i.click(); }),
    auth: { current: async () => ({ id: 'tester' }), logout: async () => { location.href = 'login.html'; }, changePw: async () => ({ ok: true }), changeRecovery: async () => ({ ok: true }), remove: async () => ({ ok: true }), importLegacy: async () => ({ ok: false }) },
  };
}

/* ───────── 유틸 ───────── */
const U = App.U = {
  uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
  pad: (n) => String(n).padStart(2, '0'),
  ymd(d) { d = d instanceof Date ? d : new Date(d); return `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())}`; },
  today() { return U.ymd(new Date()); },
  parse(s) { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); },
  addDays(s, n) { const d = U.parse(s); d.setDate(d.getDate() + n); return U.ymd(d); },
  diff(a, b) { return Math.round((U.parse(b) - U.parse(a)) / 86400000); }, // b - a (일)
  dow: ['일', '월', '화', '수', '목', '금', '토'],
  fmtDate(s, opt = {}) { if (!s) return ''; const d = U.parse(s); return opt.short ? `${d.getMonth() + 1}.${d.getDate()}` : `${d.getFullYear()}.${U.pad(d.getMonth() + 1)}.${U.pad(d.getDate())}`; },
  fmtKor(s) { const d = U.parse(s); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${U.dow[d.getDay()]}요일`; },
  fmtStamp(ts) {
    if (!ts) return ''; const d = new Date(ts); let h = d.getHours(); const ap = h < 12 ? '오전' : '오후'; h = h % 12 || 12;
    return `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())} ${ap} ${U.pad(h)}:${U.pad(d.getMinutes())}`;
  },
  won(n) { n = Number(n) || 0; return Math.round(n).toLocaleString('ko-KR'); },
  num(v) { if (typeof v === 'number') return v; const n = Number(String(v || '').replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; },
  esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  clone: (o) => JSON.parse(JSON.stringify(o)),
  debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; },
  overlap(s1, e1, s2, e2) { return s1 <= e2 && s2 <= e1; },
};

/* 공휴일 (참고용) */
App.holidays = (() => {
  const h = {};
  const fixed = { '01-01': '신정', '03-01': '삼일절', '05-05': '어린이날', '06-06': '현충일', '08-15': '광복절', '10-03': '개천절', '10-09': '한글날', '12-25': '성탄절' };
  for (let y = 2024; y <= 2030; y++) for (const [md, n] of Object.entries(fixed)) h[`${y}-${md}`] = n;
  Object.assign(h, {
    '2025-01-28': '설날', '2025-01-29': '설날', '2025-01-30': '설날', '2025-03-03': '대체공휴일', '2025-05-06': '대체공휴일', '2025-10-05': '추석', '2025-10-06': '추석', '2025-10-07': '추석', '2025-10-08': '대체공휴일',
    '2026-02-16': '설날', '2026-02-17': '설날', '2026-02-18': '설날', '2026-03-02': '대체공휴일', '2026-05-24': '부처님오신날', '2026-05-25': '대체공휴일', '2026-06-03': '지방선거', '2026-08-17': '대체공휴일', '2026-09-24': '추석', '2026-09-25': '추석', '2026-09-26': '추석', '2026-10-05': '대체공휴일',
    '2027-02-06': '설날', '2027-02-07': '설날', '2027-02-08': '설날', '2027-02-09': '대체공휴일', '2027-05-13': '부처님오신날', '2027-08-16': '대체공휴일', '2027-09-14': '추석', '2027-09-15': '추석', '2027-09-16': '추석', '2027-10-04': '대체공휴일', '2027-10-11': '대체공휴일', '2027-12-27': '대체공휴일',
  });
  return h;
})();

/* 색상 10가지 */
App.COLORS = [
  { id: 'gray', name: '회색', c: '#8a8f98' }, { id: 'brown', name: '갈색', c: '#a0714f' },
  { id: 'red', name: '빨강', c: '#e5484d' }, { id: 'orange', name: '주황', c: '#f76b15' },
  { id: 'yellow', name: '노랑', c: '#d4a106' }, { id: 'green', name: '초록', c: '#30a46c' },
  { id: 'sky', name: '하늘', c: '#0ea5e9' }, { id: 'blue', name: '파랑', c: '#3b6fe0' },
  { id: 'purple', name: '보라', c: '#8e4ec6' }, { id: 'pink', name: '분홍', c: '#e93d82' },
];
App.color = (id) => (/^#/.test(id) ? id : (App.COLORS.find(c => c.id === id) || App.COLORS[0]).c);
// 색상 변환 (앱 내장 색상 피커용)
App.hexToRgb = (hx) => { const m = /^#?([0-9a-f]{6})$/i.exec(hx || ''); if (!m) return { r: 59, g: 130, b: 246 }; const n = parseInt(m[1], 16); return { r: n >> 16 & 255, g: n >> 8 & 255, b: n & 255 }; };
App.rgbToHex = ({ r, g, b }) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
App.rgbToHsv = ({ r, g, b }) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return { h: Math.round(h), s: mx ? Math.round(d / mx * 100) : 0, v: Math.round(mx * 100) }; };
App.hsvToRgb = ({ h, s, v }) => { s /= 100; v /= 100; const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c; let r = 0, g = 0, b = 0; if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; } return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 }; };
App.chipStyle = (id) => { const c = App.color(id); return `background:color-mix(in srgb, ${c} 15%, transparent);color:color-mix(in srgb, ${c} 82%, var(--text));`; };

/* ───────── 아이콘 (SVG) ───────── */
const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="17" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
  tasks: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7.5 9l1.8 1.8L12.5 7.5"/><path d="M7.5 15.5l1.8 1.8 3.2-3.3"/><path d="M15 9.5h2.5M15 16h2.5"/>',
  memo: '<path d="M15.5 3H6a2.5 2.5 0 0 0-2.5 2.5v13A2.5 2.5 0 0 0 6 21h12a2.5 2.5 0 0 0 2.5-2.5V8z"/><path d="M15 3v5.5h5.5"/><path d="M8 13h8M8 17h5"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3.5 2"/>',
  law: '<path d="M12 3v18M7 21h10"/><path d="M5 7h14"/><path d="M5 7l-3 6.5a3.5 3.5 0 0 0 6 0z"/><path d="M19 7l-3 6.5a3.5 3.5 0 0 0 6 0z"/>',
  doc: '<path d="M14 2.5H6.5A2.5 2.5 0 0 0 4 5v14a2.5 2.5 0 0 0 2.5 2.5h11A2.5 2.5 0 0 0 20 19V8.5z"/><path d="M14 2.5v6h6"/><path d="M8 13h8M8 17h8M8 9h2"/>',
  budget: '<rect x="2.5" y="6" width="19" height="14" rx="2.5"/><path d="M2.5 10.5h19"/><path d="M6 3.5h12"/><circle cx="16.5" cy="15.2" r="1.3"/>',
  manual: '<path d="M2.5 4.5h6a3.5 3.5 0 0 1 3.5 3.5v12.5a2.5 2.5 0 0 0-2.5-2.5h-7z"/><path d="M21.5 4.5h-6A3.5 3.5 0 0 0 12 8v12.5a2.5 2.5 0 0 1 2.5-2.5h7z"/>',
  annual: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M7 13h2M11 13h2M15 13h2M7 17h2M11 17h2"/>',
  vendor: '<path d="M4 9.5V20a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9.5"/><path d="M3 5.5h18l-1 4a2.5 2.5 0 0 1-4.9 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0z"/><path d="M9.5 21v-5h5v5"/>',
  calc: '<rect x="4" y="2.5" width="16" height="19" rx="2.5"/><rect x="7.5" y="5.5" width="9" height="4" rx="1"/><path d="M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01"/>',
  link: '<path d="M10 13.5a4.5 4.5 0 0 0 6.4.4l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.7 1.7"/><path d="M14 10.5a4.5 4.5 0 0 0-6.4-.4l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.7-1.7"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>', check: '<path d="M20 6L9 17l-5-5"/>',
  chevL: '<path d="M15 18l-6-6 6-6"/>', chevR: '<path d="M9 18l6-6-6-6"/>', chevD: '<path d="M6 9l6 6 6-6"/>',
  arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>', arrowDown: '<path d="M12 5v14M19 12l-7 7-7-7"/>', arrowR: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  star: '<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/>',
  pin: '<path d="M12 17v5"/><path d="M9 3h6l-1 6 3.5 3.5V15h-11v-2.5L10 9z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  trash: '<path d="M3 6h18M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6M18.5 6l-.9 13.5A2 2 0 0 1 15.6 21H8.4a2 2 0 0 1-2-1.5L5.5 6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  peek: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 3h7.5v18H3z" fill="currentColor" stroke="none" opacity=".75"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>', shrink: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  eyeOff: '<path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19M6.61 6.61A18.5 18.5 0 0 0 2 12s3 8 10 8a9.12 9.12 0 0 0 5.39-1.61M14.12 14.12A3 3 0 1 1 9.88 9.88M2 2l20 20"/>',
  print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
  pdf: '<path d="M14 2.5H6.5A2.5 2.5 0 0 0 4 5v14a2.5 2.5 0 0 0 2.5 2.5h11A2.5 2.5 0 0 0 20 19V8.5z"/><path d="M14 2.5v6h6"/><path d="M8.5 16.5v-4h1.2a1.2 1.2 0 0 1 0 2.4H8.5M13 12.5v4h.8a2 2 0 0 0 0-4zM17 16.5v-4h2M17 14.5h1.6"/>',
  clip: '<path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2L9.8 17.5a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9"/>',
  file: '<path d="M14 2.5H6.5A2.5 2.5 0 0 0 4 5v14a2.5 2.5 0 0 0 2.5 2.5h11A2.5 2.5 0 0 0 20 19V8.5z"/><path d="M14 2.5v6h6"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16"/><path d="M3 12a9 9 0 0 1 15.5-6.3L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 21h16"/>', upload: '<path d="M12 21V9M7 14l5-5 5 5"/><path d="M4 3h16"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M16 8V5.5A2.5 2.5 0 0 0 13.5 3h-8A2.5 2.5 0 0 0 3 5.5v8A2.5 2.5 0 0 0 5.5 16H8"/>',
  board: '<rect x="3" y="3" width="5.5" height="15" rx="1.5"/><rect x="9.5" y="3" width="5.5" height="10" rx="1.5"/><rect x="16" y="3" width="5.5" height="18" rx="1.5"/>',
  table: '<rect x="3" y="3.5" width="18" height="17" rx="2.5"/><path d="M3 9h18M3 14.5h18M9.5 9v11.5"/>',
  archive: '<rect x="2.5" y="3.5" width="19" height="5" rx="1.5"/><path d="M4.5 8.5v10a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-10M10 12.5h4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', flag: '<path d="M4 21V4M4 4h12l-2 4 2 4H4"/>',
  status: '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><circle cx="12" cy="12" r="3.5"/>',
  text: '<path d="M4 6h16M4 12h16M4 18h10"/>', zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>', type: '<path d="M4 7V5h16v2M9 19h6M12 5v14"/>',
  drag: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  google: '<path d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z" fill="#4285F4" stroke="none"/><path d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z" fill="#34A853" stroke="none"/><path d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2z" fill="#FBBC05" stroke="none"/><path d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 5.9 12 5.9z" fill="#EA4335" stroke="none"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>', alert: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  chart: '<path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6" rx=".5"/><rect x="12" y="8" width="3" height="10" rx=".5"/><rect x="17" y="5" width="3" height="13" rx=".5"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 9h18M9 21V9"/>', sync: '<path d="M4 4v5h5M20 20v-5h-5"/><path d="M5.6 15a7 7 0 0 0 12.3 1.8M18.4 9A7 7 0 0 0 6.1 7.2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>', folder: '<path d="M3 6.5A2.5 2.5 0 0 1 5.5 4H9l2 2.5h7.5A2.5 2.5 0 0 1 21 9v8.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
  weather: '<path d="M12 2.5v1.8M4.9 5.4l1.3 1.3M2.5 12h1.8M17.8 6.7l1.3-1.3"/><path d="M7.5 12a4.5 4.5 0 0 1 8.6-1.8"/><path d="M8.5 20.5h9a3.5 3.5 0 1 0-.6-6.95A5 5 0 0 0 7.6 16a2.3 2.3 0 0 0 .9 4.5z"/>',
  ai: '<path d="M12 3l1.6 4.6L18 9l-4.4 1.4L12 15l-1.6-4.6L6 9l4.4-1.4z"/><path d="M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/><path d="M5.5 15.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  cloud: '<path d="M7 19h10.5a4 4 0 1 0-.7-7.94A6 6 0 0 0 5.2 13.2 3 3 0 0 0 7 19z"/>',
  cloudsun: '<path d="M10 3.5v1.3M4.6 5.6l.9.9M3 11h1.3M15.4 5.6l-.9.9"/><path d="M6.8 12.6A3.8 3.8 0 0 1 13.4 8"/><path d="M8.5 20h9a3.3 3.3 0 1 0-.6-6.55A4.7 4.7 0 0 0 7.8 15.4 2.3 2.3 0 0 0 8.5 20z"/>',
  rain: '<path d="M7 15h10.5a4 4 0 1 0-.7-7.94A6 6 0 0 0 5.2 9.2 3 3 0 0 0 7 15z"/><path d="M8 18l-1 2.5M12 18l-1 2.5M16 18l-1 2.5"/>',
  snow: '<path d="M7 14h10.5a4 4 0 1 0-.7-7.94A6 6 0 0 0 5.2 8.2 3 3 0 0 0 7 14z"/><path d="M8 18h.01M12 18h.01M16 18h.01M10 21h.01M14 21h.01"/>',
  storm: '<path d="M7 14h10.5a4 4 0 1 0-.7-7.94A6 6 0 0 0 5.2 8.2 3 3 0 0 0 7 14z"/><path d="M12.5 14l-2 4h3l-2 4"/>',
  fog: '<path d="M4 9h16M3 13h18M5 17h14M8 21h8"/>', drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>', wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8"/>', thermo: '<path d="M14 14.8V4.5a2 2 0 0 0-4 0v10.3a4 4 0 1 0 4 0z"/>',
  filter: '<path d="M3 5h18l-7 8.2V19l-4 2v-7.8z"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 8.5 4.5 9.5 6-.4.6-1.3 1.9-2.6 3.1M6.6 6.6C4.6 8 3.2 10 2.5 12c1 1.5 4.5 6 9.5 6 1.6 0 3-.4 4.3-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>', eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  wrap: '<path d="M3 6h18M3 12h15a3 3 0 0 1 0 6h-4M3 18h6"/><path d="M15 16l-2 2 2 2"/>', send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>', fx: '<path d="M9 20c2 0 2.5-2 3-6l1-6c.5-3 1.5-4 3.5-4M7 10h8"/><path d="M15 14l5 6M20 14l-5 6"/>', excel: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M8 8l8 8M16 8l-8 8"/>',
  alL: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>', alC: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>', alR: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  personal: '<path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M3 12h18"/><path d="M10 12v2h4v-2"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4M20 17v3"/>',
  phone: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.3 2.4 3.6 5.2"/>',
  tag: '<path d="M3 7v5.2a2 2 0 0 0 .6 1.4l7 7a2 2 0 0 0 2.8 0l5.4-5.4a2 2 0 0 0 0-2.8l-7-7A2 2 0 0 0 12.2 4H7a4 4 0 0 0-4 4z"/><circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2z"/><path d="M8 3v18"/><path d="M11 8h5M11 12h3"/>',
  idcard: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="11" r="2"/><path d="M5.5 16a3 3 0 0 1 6 0"/><path d="M14 9h4M14 12h4M14 15h2.5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1 .8-1 1.7"/><path d="M12 17h.01"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  palette: '<circle cx="13.5" cy="6.5" r="1.2"/><circle cx="17.5" cy="10.5" r="1.2"/><circle cx="8.5" cy="7.5" r="1.2"/><circle cx="6.5" cy="12.5" r="1.2"/><path d="M12 2a10 10 0 0 0 0 20c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A5.6 5.6 0 0 0 22 9.8C22 5.5 17.5 2 12 2z"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  bold: '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7z"/><path d="M7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',
  italic: '<path d="M10 5h8M6 19h8M14 5l-4 14"/>',
  underline: '<path d="M7 4v7a5 5 0 0 0 10 0V4"/><path d="M5 20h14"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  olist: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 5h1v4M4 9h2M4 14.5a1 1 0 0 1 2 0c0 1-2 1.5-2 3h2"/>',
  alignL: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>', alignC: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>', alignR: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  hwp: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8.5 13h7M12 11v2M9.5 17a2.5 1.6 0 1 0 5 0 2.5 1.6 0 1 0-5 0"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13"/>',
  hr: '<path d="M3 12h18"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>', sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
};
App.icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;

/* ───────── DOM 헬퍼 ───────── */
App.h = function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'string') el.style.cssText = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
};
const h = App.h;
App.ic = (name, cls) => { const s = document.createElement('span'); s.style.display = 'contents'; s.innerHTML = App.icon(name, cls); return s.firstChild; };

/* ───────── 토스트 (반투명, 1초 후 사라짐) ───────── */
App.toast = (msg, kind = 'ok') => {
  const root = document.getElementById('toast-root');
  root.innerHTML = '';
  const t = h('div', { class: 'toast', html: App.icon(kind === 'ok' ? 'check' : kind === 'err' ? 'alert' : 'info') + `<span>${U.esc(msg)}</span>` });
  root.appendChild(t);
  setTimeout(() => t.classList.add('out'), kind === 'err' ? 2200 : 1000);
  setTimeout(() => t.remove(), kind === 'err' ? 2600 : 1400);
};

/* ───────── 모달 ───────── */
App.modal = ({ title, body, foot, width, onClose }) => {
  const root = document.getElementById('overlay-root');
  const back = h('div', { class: 'modal-back' });
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); onClose && onClose(); };
  const esc = (e) => { if (e.key === 'Escape' && root.lastElementChild === back) close(); };
  const m = h('div', { class: 'modal', style: width ? `width:${width}px` : '' },
    h('div', { class: 'modal-head' }, h('span', null, title || ''), h('button', { class: 'btn ghost sm icon', onclick: close, html: App.icon('x') })),
    h('div', { class: 'modal-body' }, body), foot ? h('div', { class: 'modal-foot' }, foot) : null);
  back.appendChild(m);
  back.addEventListener('mousedown', (e) => { if (e.target === back) back._down = true; });
  back.addEventListener('mouseup', (e) => { if (e.target === back && back._down) close(); back._down = false; });
  document.addEventListener('keydown', esc);
  root.appendChild(back);
  setTimeout(() => { const f = m.querySelector('input,textarea'); if (f) f.focus(); }, 30);
  return { close, el: m };
};
App.confirm = (msg, { title = '확인', ok = '확인', danger = false } = {}) => new Promise((res) => {
  let done = false;
  const m = App.modal({
    title, body: h('div', { style: 'line-height:1.7;white-space:pre-line;color:var(--text-2)' }, msg),
    foot: [h('button', { class: 'btn', onclick: () => m.close() }, '취소'), h('button', { class: 'btn primary' + (danger ? ' danger solid' : ''), onclick: () => { done = true; m.close(); } }, ok)],
    onClose: () => res(done), width: 420,
  });
});
App.prompt = (title, value = '', placeholder = '') => new Promise((res) => {
  let out = null;
  const inp = h('input', { class: 'input', value, placeholder, onkeydown: (e) => { if (e.key === 'Enter') { out = inp.value; m.close(); } } });
  const m = App.modal({ title, body: inp, width: 400, foot: [h('button', { class: 'btn', onclick: () => m.close() }, '취소'), h('button', { class: 'btn primary', onclick: () => { out = inp.value; m.close(); } }, '확인')], onClose: () => res(out) });
});

/* ───────── 팝오버 ───────── */
App.closePop = () => { document.querySelectorAll('.pop').forEach(p => p.remove()); };
App.pop = (anchor, content, { align = 'left', onClose, offset = 4 } = {}) => {
  App.closePop();
  const p = h('div', { class: 'pop' }, content);
  document.body.appendChild(p);
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : anchor;
  let x = align === 'right' ? r.right - p.offsetWidth : r.left;
  let y = r.bottom + offset;
  if (y + p.offsetHeight > innerHeight - 8) y = Math.max(8, r.top - p.offsetHeight - offset);
  x = Math.max(8, Math.min(x, innerWidth - p.offsetWidth - 8));
  p.style.left = x + 'px'; p.style.top = y + 'px';
  const off = (e) => { if (!p.contains(e.target) && !(anchor.contains && anchor.contains(e.target))) { close(); } };
  const key = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { p.remove(); document.removeEventListener('mousedown', off, true); document.removeEventListener('keydown', key); onClose && onClose(); };
  p._close = close;
  setTimeout(() => { document.addEventListener('mousedown', off, true); document.addEventListener('keydown', key); }, 0);
  return p;
};
App.menu = (anchor, items, opt) => {
  const box = h('div', null, items.map(it => it === '-' ? h('div', { class: 'pop-sep' }) : it.label && !it.onClick ? h('div', { class: 'pop-label' }, it.label) :
    h('div', { class: 'pop-item' + (it.danger ? ' danger' : ''), onclick: () => { p._close(); it.onClick(); } }, it.icon ? App.ic(it.icon, 'sm') : null, it.text)));
  const p = App.pop(anchor, box, opt);
  return p;
};

/* 툴팁 */
// 툴팁은 단 하나의 공용 요소만 사용(고아 툴팁 방지). 렌더·스크롤·클릭 시 즉시 숨김.
App._hideTip = () => { if (App._tipEl) { App._tipEl.style.display = 'none'; App._tipEl.textContent = ''; } App._tipFor = null; };
App._showTip = (el, text) => {
  if (!App._tipEl) { App._tipEl = h('div', { class: 'tip' }); App._tipEl.style.display = 'none'; document.body.appendChild(App._tipEl); }
  const t = App._tipEl; t.textContent = text; t.style.display = 'block'; App._tipFor = el;
  const r = el.getBoundingClientRect();
  t.style.left = Math.max(6, Math.min(r.left, innerWidth - t.offsetWidth - 6)) + 'px';
  t.style.top = Math.max(6, r.top - t.offsetHeight - 6) + 'px';
};
App.tip = (el, text) => {
  el.addEventListener('mouseenter', () => App._showTip(el, text));
  el.addEventListener('mouseleave', () => { if (App._tipFor === el) App._hideTip(); });
  el.addEventListener('mousedown', () => App._hideTip());
  el.addEventListener('click', () => App._hideTip());
};
if (!App._tipGlobalBound) { App._tipGlobalBound = true; window.addEventListener('scroll', () => App._hideTip(), true); document.addEventListener('wheel', () => App._hideTip(), { passive: true }); }

/* 미니 달력 날짜 선택 */
App.datePicker = (anchor, value, onPick, { allowClear = true } = {}) => {
  let cur = U.parse(value || U.today()); cur.setDate(1);
  const box = h('div', { class: 'mini-cal' });
  const draw = () => {
    box.innerHTML = '';
    const y = cur.getFullYear(), m = cur.getMonth();
    box.appendChild(h('div', { class: 'mh' },
      h('button', { class: 'btn ghost xs icon', html: App.icon('chevL', 'xs'), onclick: () => { cur.setMonth(m - 1); draw(); } }),
      h('span', null, `${y}년 ${m + 1}월`),
      h('button', { class: 'btn ghost xs icon', html: App.icon('chevR', 'xs'), onclick: () => { cur.setMonth(m + 1); draw(); } })));
    const g = h('div', { class: 'mg' }, U.dow.map(d => h('span', null, d)));
    const start = new Date(y, m, 1 - new Date(y, m, 1).getDay());
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i); const s = U.ymd(d);
      g.appendChild(h('button', { class: (d.getMonth() !== m ? 'o ' : '') + (s === U.today() ? 't ' : '') + (s === value ? 's' : ''), onclick: () => { p._close(); onPick(s); } }, d.getDate()));
    }
    box.appendChild(g);
    box.appendChild(h('div', { class: 'row', style: 'justify-content:space-between;margin-top:6px' },
      h('button', { class: 'link', onclick: () => { p._close(); onPick(U.today()); } }, '오늘'),
      allowClear ? h('button', { class: 'link', style: 'color:var(--text-3)', onclick: () => { p._close(); onPick(''); } }, '지우기') : null));
  };
  draw();
  const p = App.pop(anchor, box);
  return p;
};

/* 이미지 원본 보기 (라이트박스) */
App.lightbox = (src, name) => {
  const img = h('img', { class: 'lightbox-img', src });
  const dl = name ? h('a', { class: 'lightbox-btn', href: src, download: name, onclick: (e) => e.stopPropagation(), html: App.icon('download', 'sm') }) : null;
  const x = h('button', { class: 'lightbox-btn', title: '닫기 (Esc)', html: App.icon('x', 'sm') });
  const ov = h('div', { class: 'lightbox-ov' }, h('div', { class: 'lightbox-bar' }, dl, x), img);
  const close = () => { ov.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  ov.addEventListener('click', (e) => { if (e.target === ov || e.target === img) close(); });
  x.onclick = close;
  document.addEventListener('keydown', key);
  document.body.appendChild(ov);
  return ov;
};

/* 색상 선택 팔레트 */
App.palette = (current, onPick) => {
  const isHex = /^#/.test(current || '');
  const grid = h('div', { class: 'palette' }, App.COLORS.map(c =>
    h('div', { class: 'swatch' + (c.id === current ? ' on' : ''), title: c.name, style: `background:${c.c}`, onclick: (e) => { e.stopPropagation(); onPick(c.id); } })));
  // 앱 내장 커스텀 색상 피커 ('직접 선택'을 누르면 펼쳐짐)
  let hsv = App.rgbToHsv(App.hexToRgb(isHex ? current : App.color(current || 'blue')));
  const svThumb = h('div', { class: 'pal-sv-thumb' });
  const sv = h('div', { class: 'pal-sv' }, h('div', { class: 'pal-sv-white' }, h('div', { class: 'pal-sv-black' })), svThumb);
  const hue = h('input', { type: 'range', min: '0', max: '360', value: String(hsv.h), class: 'pal-hue' });
  const hex = h('input', { class: 'pal-hex', maxlength: '7', value: isHex ? current : '', placeholder: '#RRGGBB' });
  const preview = h('span', { class: 'pal-preview' });
  const clamp = (v) => Math.max(0, Math.min(100, v));
  // 커스텀 피커는 '적용'을 누를 때까지 닫히지 않음 — 조작 중에는 미리보기만, onPick은 적용에서만 호출
  let curHex = isHex ? current : App.color(current || 'blue');
  const refresh = () => { const hx = App.rgbToHex(App.hsvToRgb(hsv)); curHex = hx; sv.style.background = `hsl(${hsv.h},100%,50%)`; svThumb.style.left = hsv.s + '%'; svThumb.style.top = (100 - hsv.v) + '%'; svThumb.style.background = hx; preview.style.background = hx; if (document.activeElement !== hex) hex.value = hx; };
  const svAt = (e) => { const r = sv.getBoundingClientRect(); hsv.s = clamp((e.clientX - r.left) / r.width * 100); hsv.v = clamp(100 - (e.clientY - r.top) / r.height * 100); refresh(); };
  sv.addEventListener('mousedown', (e) => { e.preventDefault(); svAt(e); const mv = svAt, up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); }; document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); });
  hue.addEventListener('input', () => { hsv.h = +hue.value; refresh(); });
  hex.addEventListener('input', () => { let v = hex.value.trim(); if (v && v[0] !== '#') v = '#' + v; if (/^#[0-9a-fA-F]{6}$/.test(v)) { hsv = App.rgbToHsv(App.hexToRgb(v)); hue.value = String(hsv.h); refresh(); curHex = v.toLowerCase(); preview.style.background = v; svThumb.style.background = v; } });
  const applyBtn = h('button', { class: 'btn primary sm', onclick: () => onPick(curHex) }, '적용');
  hex.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); onPick(curHex); } });
  const custom = h('div', { class: 'pal-custom2', style: 'display:none' }, sv, hue, h('div', { class: 'pal-hexrow' }, preview, hex, applyBtn));
  const toggle = h('button', { class: 'btn sm pal-toggle', onmousedown: (e) => e.preventDefault(), onclick: () => { const show = custom.style.display === 'none'; custom.style.display = show ? '' : 'none'; toggle.classList.toggle('on', show); toggle.textContent = show ? '▲ 직접 선택 닫기' : '🎨 직접 선택'; if (show) refresh(); } }, '🎨 직접 선택');
  refresh();
  return h('div', { class: 'palette-wrap' }, grid, h('div', { class: 'pal-div' }), toggle, custom);
};

/* ───────── 데이터 저장소 ───────── */
App.defaultDB = () => ({
  schema: 5,
  settings: { theme: 'dayline', peekSide: 'right', peekOutsideClose: true, clock24: false, weatherLoc: { name: '경기도 포천시', lat: 37.89444, lon: 127.19917 }, schoolUrl: '', schoolSkipHolidays: true, googleClientId: '', googleClientSecret: '', calFilters: {}, calLunar: false, calTerms: false, calPersonalColor: 'cal', calMaxPerDay: 3, taskSearch: '', bgPhoto: null, navCollapsed: {}, lastPage: 'dashboard' },
  taskView: { order: ['star', 'category', 'name', 'status', 'period', 'due', 'priority', 'updated', 'effort', 'desc'], hidden: [], labels: {}, wrap: [] },
  ai: { provider: 'claude', models: { openai: '', gemini: '', claude: 'claude-sonnet-5-5' }, chats: [], ctx: { today: true, tasks: true, calendar: false, budget: false, memos: false, weather: false } },
  events: [],
  eventCats: [
    { id: 'work', name: '업무', color: 'orange' }, { id: 'school', name: '학사', color: 'blue' },
    { id: 'personal', name: '개인', color: 'purple' }, { id: 'google', name: '구글', color: 'green' },
  ],
  taskTabs: [{ id: 'tab-main', name: '진행업무', type: 'table' }],
  taskCats: [{ id: 'tc1', name: '작업', color: 'blue' }, { id: 'tc2', name: '공사', color: 'orange' }, { id: 'tc3', name: '행정', color: 'green' }, { id: 'tc4', name: '점검', color: 'purple' }, { id: 'tc5', name: '기타', color: 'gray' }],
  taskOptions: {
    status: [{ id: 's1', name: '시작 전', color: 'red' }, { id: 's2', name: '진행 중', color: 'yellow' }, { id: 's3', name: '완료', color: 'green', done: true }],
    priority: [{ id: 'p1', name: '긴급', color: 'red' }, { id: 'p2', name: '보통', color: 'yellow' }, { id: 'p3', name: '여유', color: 'green' }],
    effort: [{ id: 'e1', name: '크게', color: 'purple' }, { id: 'e2', name: '보통', color: 'blue' }, { id: 'e3', name: '작게', color: 'sky' }],
  },
  taskCols: { star: 64, category: 110, name: 280, status: 120, period: 200, due: 120, priority: 100, updated: 170, effort: 100, desc: 320 },
  tasks: [],
  todos: [],
  memos: [],
  laws: [],
  docRefs: null,
  links: [],
  // v1.1.2 개인일정관리 · 업무 매뉴얼
  personal: {
    items: [],
    cats: [{ id: 'pc1', name: '여행', color: 'sky' }, { id: 'pc2', name: '보험·금융', color: 'green' }, { id: 'pc3', name: '자동차', color: 'orange' }, { id: 'pc4', name: '건강', color: 'red' }, { id: 'pc5', name: '가족·기념일', color: 'pink' }, { id: 'pc6', name: '기타', color: 'gray' }],
    view: { tab: 'upcoming', cat: '' },
  },
  // v1.3.0 디지털 명함집 (수동 입력)
  cards: {
    items: [],
    cats: [{ id: 'cc1', name: '거래처·업체', color: 'blue' }, { id: 'cc2', name: '관공서·유관기관', color: 'green' }, { id: 'cc3', name: '교내·내부', color: 'purple' }, { id: 'cc4', name: '기타', color: 'gray' }],
    view: { q: '', cat: '', sort: null, mode: 'grid' },
  },
  // v2.1.2 연간 월별 업무 (매월 정기 업무를 연 단위로 관리)
  annual: {
    cats: [{ id: 'ac1', name: '정기', color: 'blue' }, { id: 'ac2', name: '보고', color: 'green' }, { id: 'ac3', name: '점검', color: 'orange' }, { id: 'ac4', name: '행사', color: 'purple' }, { id: 'ac5', name: '기타', color: 'gray' }],
    items: [],
    done: {},
    monthly: { items: [], done: {} },
    view: { mode: 'grid', sub: 'year' },
  },
  manuals: [],
  // v2.1.3 업무 관련 업체 정보 (사업자등록증·담당자·업무내용, 명함집 연동)
  vendors: {
    items: [],
    cats: [{ id: 'vc1', name: '거래처·납품', color: 'blue' }, { id: 'vc2', name: '공사·용역', color: 'orange' }, { id: 'vc3', name: '유지·보수', color: 'green' }, { id: 'vc4', name: '기타', color: 'gray' }],
    view: { q: '', cat: '', mode: 'grid' },
  },
  budget: { sets: {}, template: null, view: { year: String(new Date().getFullYear()), fund: '등록금', btype: '본예산' } },
});

App.migrate = (db) => {
  const d = App.defaultDB();
  if (!db || typeof db !== 'object') return d;
  for (const k of Object.keys(d)) if (db[k] === undefined) db[k] = d[k];
  db.settings = Object.assign(d.settings, db.settings || {});
  db.taskOptions = Object.assign(d.taskOptions, db.taskOptions || {});
  db.taskCols = Object.assign(d.taskCols, db.taskCols || {});
  db.budget = Object.assign(d.budget, db.budget || {});
  db.taskView = Object.assign(d.taskView, db.taskView || {});
  if (!db.settings.v111) { db.settings.v111 = true; db.settings.theme = 'dayline'; db.settings.peekSide = 'right'; }
  if (db.budget) {
    if (!db.budget.view.btype) db.budget.view.btype = '본예산';
    const sets = db.budget.sets || {};
    for (const k of Object.keys(sets)) { if (k.split('|').length === 2) { sets[k + '|본예산'] = sets[k]; delete sets[k]; } }
  }
  if (!Array.isArray(db.taskCats)) db.taskCats = d.taskCats;
  if (!db.taskView.order.includes('category')) { const i = db.taskView.order.indexOf('star'); db.taskView.order.splice(i < 0 ? 0 : i + 1, 0, 'category'); }
  for (const k of App.defaultDB().taskView.order) if (!db.taskView.order.includes(k)) db.taskView.order.push(k);
  db.ai = Object.assign(d.ai, db.ai || {});
  db.ai.models = Object.assign(App.defaultDB().ai.models, db.ai.models || {});
  db.ai.ctx = Object.assign(App.defaultDB().ai.ctx, db.ai.ctx || {});
  if (!db.eventCats || !db.eventCats.length) db.eventCats = d.eventCats;
  if (!db.eventCats.some(c => c.id === 'personal')) db.eventCats.push({ id: 'personal', name: '개인', color: 'purple' });
  db.personal = Object.assign(d.personal, db.personal || {});
  db.cards = Object.assign(d.cards, db.cards || {});
  if (!db.cards.view) db.cards.view = { q: '', cat: '', sort: null, mode: 'grid' };
  if (!Array.isArray(db.cards.items)) db.cards.items = [];
  if (!Array.isArray(db.cards.cats)) db.cards.cats = d.cards.cats;
  db.annual = Object.assign(d.annual, db.annual || {});
  if (!Array.isArray(db.annual.items)) db.annual.items = [];
  if (!Array.isArray(db.annual.cats)) db.annual.cats = d.annual.cats;
  if (!db.annual.view) db.annual.view = { mode: 'grid' };
  if (!db.annual.done || typeof db.annual.done !== 'object') db.annual.done = {};
  if (!db.annual.monthly || typeof db.annual.monthly !== 'object') db.annual.monthly = { items: [], done: {} };
  if (!Array.isArray(db.annual.monthly.items)) db.annual.monthly.items = [];
  if (!db.annual.monthly.done) db.annual.monthly.done = {};
  db.vendors = Object.assign(d.vendors, db.vendors || {});
  if (!Array.isArray(db.vendors.items)) db.vendors.items = [];
  if (!Array.isArray(db.vendors.cats)) db.vendors.cats = d.vendors.cats;
  if (!db.vendors.view) db.vendors.view = { q: '', cat: '', mode: 'grid' };
  // v2.1.4: 단일 work 문자열 → works 배열
  db.vendors.items.forEach(v => { if (!Array.isArray(v.works)) v.works = []; if (v.work && typeof v.work === 'string' && v.work.trim()) { v.works.unshift({ id: U.uid(), text: v.work, date: '' }); } if ('work' in v) delete v.work; });
  if (!Array.isArray(db.manuals)) db.manuals = [];
  db.schema = d.schema;
  return db;
};

App.load = async () => { App.db = App.migrate(await window.api.loadData()); };
App._saveNow = async () => { clearTimeout(App._st); App._dirty = false; try { await window.api.saveData(App.db); } catch (e) { App.toast('저장 중 오류가 발생했습니다.', 'err'); } };
App.save = () => { App._dirty = true; clearTimeout(App._st); App._st = setTimeout(App._saveNow, 350); if (App.Sync && !App._applyingSync) App.Sync.onEdited(); };
window.addEventListener('beforeunload', () => { if (App._dirty && window.api.saveDataSync) window.api.saveDataSync(App.db); });

/* ───────── 라우팅 ───────── */
/* 좌측 메뉴 (v1.1.2: 환경설정에서 순서·그룹을 바꿀 수 있음) */
App.NAV_ITEMS = {
  dashboard: { name: '대시보드', icon: 'dashboard' }, calendar: { name: '통합 캘린더', icon: 'calendar' }, tasks: { name: '업무관리', icon: 'tasks' },
  memo: { name: '메모장', icon: 'memo' }, history: { name: '업무이력', icon: 'history' },
  annual: { name: '정기업무(연간/월간)', icon: 'annual' }, laws: { name: '업무 관련 법령', icon: 'law' }, docs: { name: '공문 작성 도우미', icon: 'doc' }, budget: { name: '예산', icon: 'budget' }, manual: { name: '업무 매뉴얼', icon: 'manual' },
  briefing: { name: 'Daily Briefing', icon: 'sun' }, personal: { name: '개인일정관리', icon: 'personal' }, vendor: { name: '업무 관련 업체 정보', icon: 'vendor' }, cards: { name: '명함집', icon: 'idcard' }, calc: { name: '업무용 계산기', icon: 'calc' }, links: { name: '업무 바로가기', icon: 'link' },
  weather: { name: '날씨', icon: 'weather' }, ai: { name: 'AI 비서', icon: 'ai' },
  settings: { name: '환경설정', icon: 'settings' },
  help: { name: '도움말', icon: 'help' },
};
App.NAV_DEFAULT = ['#업무', 'dashboard', 'calendar', 'tasks', 'budget', 'memo', 'history', '#자료', 'annual', 'laws', 'docs', 'manual', '#도구', 'briefing', 'personal', 'vendor', 'cards', 'calc', 'links', 'weather', 'ai', '#설정', 'settings', 'help'];
// 저장된 순서를 검사해서 빠진 메뉴는 기본 위치 그룹 끝에 넣음
App.navOrder = () => {
  const saved = (App.db && App.db.settings.navOrder) || null;
  if (!Array.isArray(saved)) return App.NAV_DEFAULT.slice();
  const seen = new Set(); const out = [];
  for (const x of saved) { if (typeof x !== 'string') continue; if (x[0] === '#') { out.push(x); continue; } if (App.NAV_ITEMS[x] && !seen.has(x)) { seen.add(x); out.push(x); } }
  let grp = null;
  for (const x of App.NAV_DEFAULT) {
    if (x[0] === '#') { grp = x; continue; }
    if (seen.has(x)) continue;
    let gi = out.indexOf(grp);
    if (gi < 0) { out.push(grp); gi = out.length - 1; }
    let j = gi + 1; while (j < out.length && out[j][0] !== '#') j++;
    out.splice(j, 0, x); seen.add(x);
  }
  return out;
};
Object.defineProperty(App, 'NAV', { get: () => App.navOrder().map(x => x[0] === '#' ? x : { id: x, ...App.NAV_ITEMS[x] }) });
App.renderNav = () => {
  const nav = document.getElementById('nav');
  nav.innerHTML = '';
  const list = App.NAV;
  const collapsed = (App.db && App.db.settings.navCollapsed) || {};
  let curGroup = '';
  list.forEach((n, i) => {
    if (typeof n === 'string') {
      const next = list[i + 1];
      if (!next || typeof next === 'string') { curGroup = ''; return; } // 빈 그룹은 숨김
      curGroup = n.slice(1);
      const g = curGroup;
      const lbl = h('div', { class: 'nav-label nav-group' + (collapsed[g] ? ' collapsed' : ''), title: '눌러서 접기/펼치기', onclick: () => { const c = Object.assign({}, (App.db.settings.navCollapsed || {})); c[g] = !c[g]; App.db.settings.navCollapsed = c; App.save(); App.renderNav(); } },
        h('span', { class: 'nav-chev', html: App.icon('chevron', 'xs') }), h('span', null, g));
      nav.appendChild(lbl); return;
    }
    if (collapsed[curGroup]) return;
    nav.appendChild(h('div', { class: 'nav-item' + (App.current === n.id ? ' active' : ''), onclick: () => App.go(n.id) }, App.ic(n.icon), h('span', null, n.name)));
  });
};
/* ───────── 화면 크기 대응 (v3.0.0: 휴대폰·플립·폴드 펼침·태블릿) ─────────
   phone ≤ 760px : 왼쪽 메뉴를 서랍(☰)으로, 한 줄 배치
   tablet 761~1180px (폴드 펼침·태블릿) : 메뉴는 아이콘 막대, 카드 2열
   desktop : 기존 PC 화면 */
App.vwOf = (w) => (w <= 760 ? 'phone' : w <= 1180 ? 'tablet' : 'desktop');
App.vw = App.vwOf(window.innerWidth);
App.isMobile = !!(window.api && window.api.mobile);
App.vwSpan = (span) => App.vw === 'phone' ? 12 : App.vw === 'tablet' ? (span <= 4 ? 6 : 12) : span;   // 레이아웃 칸 수 보정
App.applyVw = () => {
  const b = document.body; if (!b) return;
  b.classList.remove('vw-phone', 'vw-tablet', 'vw-desktop'); b.classList.add('vw-' + App.vw);
  b.classList.toggle('is-mobile', App.isMobile);
  const br = document.querySelector('#sidebar .brand'); if (br && !br._dw) { br._dw = true; br.addEventListener('click', () => { if (App.vw === 'tablet') App.drawer(); }); }
  if (App.vw === 'desktop') b.classList.remove('drawer-open');
};
App.drawer = (open) => { document.body.classList.toggle('drawer-open', open ?? !document.body.classList.contains('drawer-open')); };
App.mobileTop = () => {
  let t = document.getElementById('mtop');
  if (!t) {
    const main = document.getElementById('main'); if (!main) return;
    t = h('div', { id: 'mtop' },
      h('button', { class: 'mt-menu', title: '메뉴', html: App.icon('menu'), onclick: () => App.drawer() }),
      h('div', { class: 'mt-title' }),
      h('button', { class: 'mt-sync', title: '지금 동기화', html: App.icon('refresh', 'sm'), onclick: () => App.Sync && (App.Sync.status === 'needkey' ? App.Sync.unlock() : App.Sync.run({ reason: 'manual' })) }));
    main.insertBefore(t, main.firstChild);
    document.body.appendChild(h('div', { id: 'drawer-back', onclick: () => App.drawer(false) }));
  }
  const n = (App.NAV || []).find(x => x && x.id === App.current);
  t.querySelector('.mt-title').textContent = n ? n.name : 'Daily Pad';
  const c = App.db && App.db.settings && App.db.settings.sync; t.querySelector('.mt-sync').style.display = c && c.enabled ? '' : 'none';
};
{
  let rT;
  window.addEventListener('resize', () => {
    clearTimeout(rT);
    rT = setTimeout(() => {
      const nv = App.vwOf(window.innerWidth);
      if (nv !== App.vw) { App.vw = nv; App.applyVw(); if (App.db) { App.renderNav && App.renderNav(); App.render(); } }   // 폴드 펼침/접힘, 화면 회전
    }, 120);
  });
  document.addEventListener('DOMContentLoaded', () => App.applyVw());
  if (document.body) App.applyVw();
}
App.go = (id, params = {}) => {
  App.closePop();
  App.drawer(false);
  const pk = document.getElementById('peek'); if (pk) pk.classList.remove('open');
  if (App.Tasks) App.Tasks.peekId = null;
  if (App.Budget && App.Budget.reset) App.Budget.reset();
  App.current = id; App.params = params;
  document.body.dataset.page = id;
  App.db.settings.lastPage = id;
  App.renderNav();
  App.render(true);
};
App.render = (reset) => {
  if (App._hideTip) App._hideTip();
  const page = document.getElementById('page');
  const main = document.getElementById('main');
  const st = main.scrollTop;
  const pg = App.pages[App.current] || App.pages.dashboard;
  page.innerHTML = '';
  pg.render(page, App.params);
  if (!reset) main.scrollTop = st; else main.scrollTop = 0;
  App.mobileTop();
};
App.applyTheme = App.applyTheme || (() => { document.documentElement.dataset.theme = App.db.settings.theme || 'blue'; });

/* 공통 페이지 헤더 */
App.pageHead = (title, sub, actions) => h('div', { class: 'page-head' },
  h('div', null, h('h1', { class: 'page-title' }, (() => { const n = App.NAV.find(x => x && x.id === App.current); return n ? h('span', { class: 'pt-ic', html: App.icon(n.icon) }) : null; })(), title), sub ? (sub instanceof Node ? sub : h('div', { class: 'page-sub' }, sub)) : null),
  actions ? h('div', { class: 'row wrap' }, actions) : null);

/* 인쇄용 HTML 래퍼 */
App.printDoc = (title, bodyHtml, extraCss = '') => `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${U.esc(title)}</title><style>
@page { size: A4; margin: 14mm; }
body { font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; color: #111; font-size: 12.5px; line-height: 1.6; margin: 0; }
h1 { font-size: 22px; margin: 0 0 10px; } h2 { font-size: 15px; margin: 22px 0 8px; padding-bottom: 4px; border-bottom: 1.5px solid #222; }
table { border-collapse: collapse; width: 100%; } td, th { border: 1px solid #555; padding: 6px 8px; vertical-align: top; text-align: left; }
th { background: #f2f2f2; width: 110px; font-weight: 600; } .chip { display:inline-block; padding: 1px 8px; border-radius: 4px; background:#eee; }
ul { margin: 4px 0; padding-left: 20px; } .muted { color: #777; } .pre { white-space: pre-wrap; }
${extraCss}</style></head><body>${bodyHtml}</body></html>`;

/* ───────── 사이드 보기: 바깥 클릭 시 닫기 ───────── */
App.closePeekQuiet = () => {
  const pk = document.getElementById('peek');
  pk.classList.remove('open');
  if (App.Tasks) App.Tasks.peekId = null;
  if (App.Budget && App.Budget.reset) App.Budget.reset();
};
document.addEventListener('mousedown', (e) => {
  const pk = document.getElementById('peek');
  if (!pk || !pk.classList.contains('open') || pk.classList.contains('full')) return;
  if (!App.db || App.db.settings.peekOutsideClose === false) return;
  if (pk.contains(e.target) || e.target.closest('.pop, .modal-back, .tip, .open-btn, #toast-root, .board-card, .cal-bar')) return;
  App.closePeekQuiet();
}, true);

/* ───────── 표 칸 크기 조절 (열 너비 · 행 높이 드래그) ─────────
   table 안의 <col> 너비와 <tr> 높이를 셀 경계에서 끌어 조절 */
// 첨부파일 공통: 외부에서 드래그하여 바로 첨부
App.attachDrop = (zone, ownerId, onAdded) => {
  if (!zone) return;
  const over = (on) => zone.classList.toggle('drag-over', on);
  zone.addEventListener('dragover', (e) => { if ([...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; over(true); } });
  zone.addEventListener('dragleave', (e) => { if (e.target === zone) over(false); });
  zone.addEventListener('drop', async (e) => {
    if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
    e.preventDefault(); e.stopPropagation(); over(false);
    const paths = [...e.dataTransfer.files].map(f => f.path).filter(Boolean);
    if (!paths.length) { App.toast('이 항목은 드래그로 넣을 수 없습니다. [파일 첨부]를 눌러 주세요.', 'info'); return; }
    if (!window.api.addAttachPaths) { App.toast('첨부는 프로그램(exe)에서 사용할 수 있습니다.', 'info'); return; }
    const r = await window.api.addAttachPaths({ ownerId, paths });
    if (r.ok && r.files.length) { onAdded(r.files); App.toast(`${r.files.length}개 파일을 첨부했습니다.`); }
    else App.toast(r.error || '첨부하지 못했습니다.', 'err');
  });
};
App.gridResize = (table, { onCol, onRow, onStart, minW = 40, minH = 22, autoFit = true, edgeCols, scale } = {}) => {
  const sc = () => (scale && scale()) || 1;   // 확대·축소 표시 중이면 화면 픽셀 → 레이아웃 픽셀 보정
  const EDGE = 14;   // v2.2.0: 경계 판정 범위 확대(기존 9px)
  table.classList.add('rs-table');
  let hotRow = null, drag = null;
  const cols = () => [...table.querySelectorAll(':scope > colgroup > col')];

  // ── 열 너비: 머리글 경계마다 '보이는 핸들' 주입 (모든 표 동일) ──
  const headRow = table.querySelector(':scope > thead > tr');
  if (onCol && headRow) {
    const ths = [...headRow.children];
    let acc = 0;
    ths.forEach((th, i) => {
      const span = th.colSpan || 1;
      const colIdx = acc + span - 1; acc += span;
      if (i >= ths.length - 1) return;                           // 마지막 열 뒤 경계 없음
      if (th.classList.contains('nogrip') || th.classList.contains('rn') || th.classList.contains('th-plus')) return;
      if (th.querySelector(':scope > .col-grip')) return;
      if (getComputedStyle(th).position === 'static') th.style.position = 'relative';
      const grip = h('div', { class: 'col-grip', title: '드래그: 열 너비 조절 · 더블클릭: 내용에 맞춤' });
      grip.addEventListener('click', (e) => e.stopPropagation());
      grip.addEventListener('mousedown', (e) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); startCol(colIdx, th); });
      grip.addEventListener('dblclick', (e) => { e.preventDefault(); e.stopPropagation(); if (autoFit) fitCol(colIdx, th); });
      th.appendChild(grip);
    });
  }

  const startCol = (colIdx, cell) => {
    const col = cols()[colIdx] || null;
    const k = sc(); const w0 = ((col ? col.getBoundingClientRect().width : cell.getBoundingClientRect().width) / k) || minW;
    const anchor = cell.getBoundingClientRect().right;          // 경계의 실제 위치 → 포인터와 오프셋 제거
    drag = { colIdx, col, cell };
    document.body.style.cursor = 'col-resize'; document.body.classList.add('col-resizing');
    const mv = (ev) => { const w = Math.max(minW, w0 + (ev.clientX - anchor) / k); if (col) col.style.width = w + 'px'; else cell.style.width = w + 'px'; drag.w = w; onCol(colIdx, w, false, col); };
    const up = () => {
      document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up);
      document.body.style.cursor = ''; document.body.classList.remove('col-resizing');
      if (drag && drag.w != null) onCol(colIdx, drag.w, true, col);
      const block = (ce) => { ce.stopPropagation(); ce.preventDefault(); };
      document.addEventListener('click', block, true); setTimeout(() => document.removeEventListener('click', block, true), 0);
      drag = null;
    };
    if (onStart) onStart(drag);
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
  };

  const fitCol = (colIdx, cell) => {
    let w = 40;
    table.querySelectorAll(':scope > thead > tr, :scope > tbody > tr, :scope > tr').forEach(tr => {
      let idx = 0;
      for (const c of tr.children) { const span = c.colSpan || 1; if (idx === colIdx && span === 1) { const inner = c.querySelector('.txt, input, .th-label, .cell') || c; const m = document.createElement('span'); m.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:' + getComputedStyle(inner).font; m.textContent = inner.value || inner.textContent; document.body.appendChild(m); w = Math.max(w, m.offsetWidth + 46); m.remove(); } idx += span; }
    });
    w = Math.min(w, 700);
    const col = cols()[colIdx]; if (col) col.style.width = w + 'px'; else cell.style.width = w + 'px';
    onCol(colIdx, w, true, col);
  };

  // ── 본문 셀 세로 경계로도 열 너비 조절 (머리글 없는 표·좁은 핸들 보완) ──
  if (onCol && (edgeCols || !headRow)) {
    let hotCol = null;
    const pickCol = (e) => {
      const cell = e.target.closest('th, td'); if (!cell || cell.closest('table') !== table) return null;
      const r = cell.getBoundingClientRect(); const dx = r.right - e.clientX;
      if (dx > EDGE / 2 + 2 || dx < -(EDGE / 2)) return null;
      const tr = cell.parentElement; let idx = 0; for (const c of tr.children) { idx += c.colSpan || 1; if (c === cell) break; }
      const colIdx = idx - 1; if (colIdx >= cols().length - 1) return null;
      return { colIdx, cell };
    };
    table.addEventListener('mousemove', (e) => { if (drag) return; hotCol = pickCol(e); if (hotCol) table.style.cursor = 'col-resize'; else if (table.style.cursor === 'col-resize') table.style.cursor = ''; });
    table.addEventListener('mouseleave', () => { if (!drag && table.style.cursor === 'col-resize') table.style.cursor = ''; });
    table.addEventListener('mousedown', (e) => { if (!hotCol || e.button !== 0) return; e.preventDefault(); e.stopPropagation(); startCol(hotCol.colIdx, hotCol.cell); }, true);
    table.addEventListener('dblclick', (e) => { const hc = pickCol(e); if (hc && autoFit) { e.preventDefault(); e.stopPropagation(); fitCol(hc.colIdx, hc.cell); } }, true);
  }

  // ── 행 높이: 아래 경계 감지(기존 방식 유지) ──
  if (onRow) {
    const pickRow = (e) => { const cell = e.target.closest('th, td'); if (!cell || cell.closest('table') !== table) return null; const r = cell.getBoundingClientRect(); if (r.bottom - e.clientY <= EDGE / 2 + 3 && r.bottom - e.clientY >= -(EDGE / 2)) return cell.parentElement; return null; };
    table.addEventListener('mousemove', (e) => { if (drag) return; hotRow = pickRow(e); if (hotRow) table.style.cursor = 'row-resize'; else if (table.style.cursor === 'row-resize') table.style.cursor = ''; });
    table.addEventListener('mouseleave', () => { if (!drag && table.style.cursor === 'row-resize') table.style.cursor = ''; });
    table.addEventListener('mousedown', (e) => {
      if (!hotRow || e.button !== 0) return; e.preventDefault(); e.stopPropagation();
      const k = sc(); const tr = hotRow, h0 = tr.getBoundingClientRect().height / k, y0 = e.clientY; drag = { row: true };
      document.body.style.cursor = 'row-resize';
      const mv = (ev) => { const hh = Math.max(minH, h0 + (ev.clientY - y0) / k); tr.style.height = hh + 'px'; drag.h = hh; onRow(tr, hh, false); };
      const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); document.body.style.cursor = ''; if (drag && drag.h) onRow(tr, drag.h, true); drag = null; };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
    }, true);
  }
};

/* 목록 드래그 정렬 (위아래) */
App.dragSort = (container, itemSel, onDrop) => {
  let from = null;
  container.querySelectorAll(itemSel).forEach((el, i) => {
    el.draggable = true;
    el.addEventListener('dragstart', (e) => { from = i; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); });
    el.addEventListener('dragend', () => { el.classList.remove('dragging'); container.querySelectorAll('.drop-above,.drop-below').forEach(x => x.classList.remove('drop-above', 'drop-below')); });
    el.addEventListener('dragover', (e) => { if (from == null) return; e.preventDefault(); const r = el.getBoundingClientRect(); const below = e.clientY > r.top + r.height / 2; el.classList.toggle('drop-below', below); el.classList.toggle('drop-above', !below); });
    el.addEventListener('dragleave', () => el.classList.remove('drop-above', 'drop-below'));
    el.addEventListener('drop', (e) => { e.preventDefault(); if (from == null) return; const r = el.getBoundingClientRect(); let to = i + (e.clientY > r.top + r.height / 2 ? 1 : 0); if (from < to) to--; const f = from; from = null; if (f !== to) onDrop(f, to); });
  });
};

/* 디지털 시계 (12/24시간) */
App.clockText = () => {
  const d = new Date(); let hh = d.getHours(); const mm = U.pad(d.getMinutes()), ss = U.pad(d.getSeconds());
  if (App.db.settings.clock24) return { main: `${U.pad(hh)}:${mm}`, sec: ss, ap: '' };
  const ap = hh < 12 ? 'AM' : 'PM'; hh = hh % 12 || 12;
  return { main: `${U.pad(hh)}:${mm}`, sec: ss, ap };
};
App.clock = () => {
  const el = h('span', { class: 'clock', title: '눌러서 12시간/24시간 전환' });
  const draw = () => { const t = App.clockText(); el.innerHTML = `${t.ap ? `<i>${t.ap}</i>` : ''}<b>${t.main}</b><small>${t.sec}</small>`; };
  draw();
  el.onclick = () => { App.db.settings.clock24 = !App.db.settings.clock24; App.save(); draw(); };
  return el;
};
setInterval(() => { document.querySelectorAll('.clock').forEach(el => { const t = App.clockText(); el.innerHTML = `${t.ap ? `<i>${t.ap}</i>` : ''}<b>${t.main}</b><small>${t.sec}</small>`; }); }, 1000);

/* 화면 맨 아래에 떠 있는 가로 스크롤바 (표가 화면보다 길 때) */
App.stickyScroll = (wrap) => {
  const bar = h('div', { class: 'sticky-scroll', title: '좌우로 끌어서 표 이동' }, h('div', { class: 'ss-inner' }));
  wrap.classList.add('has-sticky');
  let lock = false;
  const sync = () => {
    bar.firstChild.style.width = wrap.scrollWidth + 'px';
    bar.style.width = wrap.clientWidth + 'px';
    bar.classList.toggle('hidden', wrap.scrollWidth <= wrap.clientWidth + 1);
    bar.scrollLeft = wrap.scrollLeft;
  };
  wrap.addEventListener('scroll', () => { if (lock) { lock = false; return; } lock = true; bar.scrollLeft = wrap.scrollLeft; });
  bar.addEventListener('scroll', () => { if (lock) { lock = false; return; } lock = true; wrap.scrollLeft = bar.scrollLeft; });
  if (window.ResizeObserver) { const ro = new ResizeObserver(sync); ro.observe(wrap); if (wrap.firstElementChild) ro.observe(wrap.firstElementChild); }
  requestAnimationFrame(sync); setTimeout(sync, 100);
  return bar;
};
