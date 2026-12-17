/* 날씨 : 현재 날씨 · 7일 예보 · 자체 예측 */
'use strict';
(() => {
  const { h, U } = App;
  const W = App.Weather = { data: null, ens: null, at: 0, loading: null, error: null };
  const MODELS = [
    { id: 'ecmwf_ifs025', name: '유럽(ECMWF)' }, { id: 'gfs_seamless', name: '미국(GFS)' },
    { id: 'icon_seamless', name: '독일(ICON)' }, { id: 'jma_seamless', name: '일본(JMA)' },
    { id: 'kma_seamless', name: '한국(KMA)', kma: true },   // GDPS+LDPS — Open-Meteo 배포 중단(2026-03-31) 상태면 비어 있고, 이때는 기상청 공식 예보(공공데이터)로 대체
  ];
  W.MODELS = MODELS;

  W.code = (c) => {
    if (c == null) return { t: '-', i: 'cloud' };
    if (c === 0) return { t: '맑음', i: 'sun' };
    if (c <= 2) return { t: c === 1 ? '대체로 맑음' : '구름 조금', i: 'cloudsun' };
    if (c === 3) return { t: '흐림', i: 'cloud' };
    if (c === 45 || c === 48) return { t: '안개', i: 'fog' };
    if (c >= 51 && c <= 57) return { t: '이슬비', i: 'rain' };
    if (c >= 61 && c <= 67) return { t: c === 65 ? '강한 비' : '비', i: 'rain' };
    if (c >= 71 && c <= 77) return { t: '눈', i: 'snow' };
    if (c >= 80 && c <= 82) return { t: '소나기', i: 'rain' };
    if (c === 85 || c === 86) return { t: '눈 소나기', i: 'snow' };
    if (c >= 95) return { t: '뇌우', i: 'storm' };
    return { t: '흐림', i: 'cloud' };
  };
  const loc = () => App.db.settings.weatherLoc || { name: '경기도 포천시', lat: 37.89444, lon: 127.19917 };

  W.load = async (force) => {
    if (!force && W.data && Date.now() - W.at < 20 * 60 * 1000) return W.data;
    if (W.loading) return W.loading;
    W.loading = (async () => {
      const l = loc();
      const base = `https://api.open-meteo.com/v1/forecast?latitude=${l.lat}&longitude=${l.lon}&timezone=Asia%2FSeoul`;
      const r = await window.api.fetchJson({ url: base + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation,snowfall,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset,uv_index_max&hourly=temperature_2m,precipitation_probability,weather_code&past_days=7&forecast_days=14' });
      if (!r.ok || !r.json || !r.json.daily) { W.error = '날씨 정보를 불러오지 못했습니다'; throw new Error(W.error); }
      W.data = r.json; W.at = Date.now(); W.error = null;
      const e = await window.api.fetchJson({ url: base + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&past_days=7&forecast_days=14&models=' + MODELS.map(m => m.id).join(',') });
      W.ens = e.ok && e.json && e.json.daily ? e.json.daily : null;
      W.loadKma().catch(() => {}).finally(() => { try { W.recordForecast(); W.fillObs().catch(() => {}); } catch (err) { /* ignore */ } });
      return W.data;
    })();
    try { return await W.loading; } finally { W.loading = null; }
  };


  /* ───────── 기상청 공공데이터 (선택: 공공데이터포털 인증키가 있을 때) ─────────
     · 단기예보(1~3일): 기온·강수량·강수확률   · 중기 육상예보(4~10일): 강수확률
     · ASOS 일자료: 검증용 실제 관측값 (가장 가까운 관측소) */
  const ymdC = (d) => U.ymd(d).replace(/-/g, '');
  const STN = [[90, '속초', 38.251, 128.565], [95, '철원', 38.148, 127.304], [98, '동두천', 37.902, 127.061], [99, '파주', 37.886, 126.767], [100, '대관령', 37.677, 128.718], [101, '춘천', 37.903, 127.736], [102, '백령도', 37.966, 124.631], [105, '강릉', 37.752, 128.891], [108, '서울', 37.571, 126.966], [112, '인천', 37.478, 126.624], [114, '원주', 37.338, 127.947], [119, '수원', 37.272, 126.985], [127, '충주', 36.971, 127.953], [129, '서산', 36.777, 126.494], [131, '청주', 36.639, 127.441], [133, '대전', 36.372, 127.372], [135, '추풍령', 36.220, 127.995], [136, '안동', 36.573, 128.707], [138, '포항', 36.032, 129.380], [140, '군산', 36.005, 126.761], [143, '대구', 35.878, 128.653], [146, '전주', 35.841, 127.117], [152, '울산', 35.560, 129.320], [155, '창원', 35.170, 128.573], [156, '광주', 35.173, 126.892], [159, '부산', 35.105, 129.032], [162, '통영', 34.846, 128.436], [165, '목포', 34.817, 126.381], [168, '여수', 34.739, 127.741], [177, '홍성', 36.658, 126.688], [184, '제주', 33.514, 126.530], [189, '서귀포', 33.246, 126.565], [192, '진주', 35.164, 128.040], [202, '양평', 37.489, 127.495], [203, '이천', 37.264, 127.484], [232, '천안', 36.762, 127.293]];
  W.nearestStation = (lat, lon) => { let best = null, bd = 1e9; STN.forEach(([id, name, a, b]) => { const dd = (a - lat) ** 2 + ((b - lon) * Math.cos(lat * Math.PI / 180)) ** 2; if (dd < bd) { bd = dd; best = { id, name }; } }); return best; };
  W.station = () => { const s = App.db.settings.kmaStation; if (s && s.id) return s; const l = loc(); return W.nearestStation(l.lat, l.lon); };
  // 위경도 → 기상청 동네예보 격자 (Lambert Conformal Conic, 기상청 공개 변환식)
  W.toGrid = (lat, lon) => {
    const RE = 6371.00877, GRID = 5.0, SLAT1 = 30.0, SLAT2 = 60.0, OLON = 126.0, OLAT = 38.0, XO = 43, YO = 136, DEG = Math.PI / 180;
    const re = RE / GRID, s1 = SLAT1 * DEG, s2 = SLAT2 * DEG, olon = OLON * DEG, olat = OLAT * DEG;
    let sn = Math.tan(Math.PI * 0.25 + s2 * 0.5) / Math.tan(Math.PI * 0.25 + s1 * 0.5); sn = Math.log(Math.cos(s1) / Math.cos(s2)) / Math.log(sn);
    let sf = Math.tan(Math.PI * 0.25 + s1 * 0.5); sf = Math.pow(sf, sn) * Math.cos(s1) / sn;
    let ro = Math.tan(Math.PI * 0.25 + olat * 0.5); ro = re * sf / Math.pow(ro, sn);
    let ra = Math.tan(Math.PI * 0.25 + lat * DEG * 0.5); ra = re * sf / Math.pow(ra, sn);
    let th = lon * DEG - olon; if (th > Math.PI) th -= 2 * Math.PI; if (th < -Math.PI) th += 2 * Math.PI; th *= sn;
    return { nx: Math.floor(ra * Math.sin(th) + XO + 0.5), ny: Math.floor(ro - ra * Math.cos(th) + YO + 0.5) };
  };
  // 중기 육상예보 구역
  W.midRegion = (name) => {
    const n = name || '';
    if (/서울|인천|경기/.test(n)) return '11B00000';
    if (/강원/.test(n)) return /강릉|동해|삼척|속초|양양|고성|태백/.test(n) ? '11D20000' : '11D10000';
    if (/충청북도|충북/.test(n)) return '11C10000';
    if (/대전|세종|충청남도|충남/.test(n)) return '11C20000';
    if (/전라북도|전북/.test(n)) return '11F10000';
    if (/광주|전라남도|전남/.test(n)) return '11F20000';
    if (/대구|경상북도|경북/.test(n)) return '11H10000';
    if (/부산|울산|경상남도|경남/.test(n)) return '11H20000';
    if (/제주/.test(n)) return '11G00000';
    return '11B00000';
  };
  W.kmaKey = async () => { try { const s = await window.api.getSecrets(); return (s && s.kma) || ''; } catch (e) { return ''; } };
  const encKey = (k) => /%[0-9A-Fa-f]{2}/.test(k) ? k : encodeURIComponent(k);
  const KMA_ERR = { SERVICE_KEY_IS_NOT_REGISTERED_ERROR: '등록되지 않은 인증키입니다 (발급 직후라면 1~2시간 뒤 다시 시도)', SERVICE_ACCESS_DENIED_ERROR: '이 서비스의 활용신청이 되어 있지 않습니다', LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR: '하루 호출 한도를 넘었습니다', NO_DATA: '자료가 없습니다' };
  W.kmaGet = async (path, params, key) => {
    const url = `https://apis.data.go.kr/1360000/${path}?serviceKey=${encKey(key)}&` + new URLSearchParams({ pageNo: '1', numOfRows: '1000', dataType: 'JSON', ...params }).toString();
    const r = await window.api.fetchJson({ url });
    if (!r.json) { const t = r.text || ''; const m = t.match(/<returnAuthMsg>([^<]+)/) || t.match(/<errMsg>([^<]+)/) || t.match(/<resultMsg>([^<]+)/); const code = m ? m[1].trim() : (r.error || `응답 오류 (${r.status})`); throw new Error(KMA_ERR[code] || code); }
    const hd = r.json.response && r.json.response.header;
    if (hd && hd.resultCode !== '00') { if (hd.resultCode === '03') return []; throw new Error(KMA_ERR[hd.resultMsg] || hd.resultMsg || '기상청 응답 오류'); }
    const it = r.json.response && r.json.response.body && r.json.response.body.items; const arr = it && it.item; return Array.isArray(arr) ? arr : arr ? [arr] : [];
  };
  // 단기예보 발표 시각 (02·05·08·11·14·17·20·23시, 발표 후 약 10분 뒤부터 조회 가능)
  W.vilBase = (now = new Date()) => { const t = new Date(now.getTime() - 15 * 60000); const hrs = [23, 20, 17, 14, 11, 8, 5, 2]; const d = new Date(t); let hh = hrs.find(x => x <= t.getHours()); if (hh == null) { d.setDate(d.getDate() - 1); hh = 23; } return { base_date: ymdC(d), base_time: String(hh).padStart(2, '0') + '00' }; };
  W.midBase = (now = new Date()) => { const t = new Date(now.getTime() - 20 * 60000); const d = new Date(t); let hh = t.getHours() >= 18 ? 18 : t.getHours() >= 6 ? 6 : null; if (hh == null) { d.setDate(d.getDate() - 1); hh = 18; } return ymdC(d) + String(hh).padStart(2, '0') + '00'; };
  const pcpMM = (v) => { const s = String(v || ''); if (!s || /없음/.test(s)) return 0; if (/미만/.test(s)) return 0.5; const r = s.match(/([\d.]+)\s*~\s*([\d.]+)/); if (r) return (+r[1] + +r[2]) / 2; const n = parseFloat(s); return isNaN(n) ? 0 : n; };
  // 단기예보 항목 → 날짜별 요약
  W.parseVil = (items) => {
    const by = {};
    items.forEach(x => { const ds = `${x.fcstDate.slice(0, 4)}-${x.fcstDate.slice(4, 6)}-${x.fcstDate.slice(6, 8)}`; const o = by[ds] = by[ds] || { tmp: [], pop: 0, pcp: 0, pty: 0, sky: [] }; const v = x.fcstValue;
      if (x.category === 'TMP') o.tmp.push(+v); else if (x.category === 'TMX') o.tmx = +v; else if (x.category === 'TMN') o.tmn = +v; else if (x.category === 'POP') o.pop = Math.max(o.pop, +v || 0); else if (x.category === 'PCP') o.pcp += pcpMM(v); else if (x.category === 'PTY' && +v > 0) o.pty = o.pty || +v; else if (x.category === 'SKY') o.sky.push(+v); });
    const out = {};
    Object.entries(by).forEach(([ds, o]) => { const sky = o.sky.length ? Math.round(o.sky.reduce((a, b) => a + b, 0) / o.sky.length) : 1;
      const code = o.pty ? (o.pty === 3 || o.pty === 7 ? 71 : o.pty === 2 || o.pty === 6 ? 66 : 61) : sky >= 4 ? 3 : sky >= 3 ? 2 : 0;
      out[ds] = { tmax: o.tmx != null ? o.tmx : (o.tmp.length ? Math.max(...o.tmp) : null), tmin: o.tmn != null ? o.tmn : (o.tmp.length >= 18 ? Math.min(...o.tmp) : null), pr: Math.round(o.pcp * 10) / 10, pop: o.pop, wet: o.pcp >= 1 || o.pop >= 60, code, src: '단기' }; });
    return out;
  };
  // 중기 육상예보 → 날짜별 강수확률 (오전·오후 중 큰 값)
  W.parseMid = (item, tmFc) => {
    const out = {}; if (!item) return out;
    const base = U.parse(`${tmFc.slice(0, 4)}-${tmFc.slice(4, 6)}-${tmFc.slice(6, 8)}`);
    Object.keys(item).forEach(k => { const m = k.match(/^rnSt(\d+)(Am|Pm)?$/); if (!m) return; const n = +m[1]; const ds = U.addDays(U.ymd(base), n); const o = out[ds] = out[ds] || { pop: 0, wf: '' }; o.pop = Math.max(o.pop, +item[k] || 0); const wf = item['wf' + n + (m[2] || '')]; if (wf) o.wf = wf; });
    Object.values(out).forEach(o => { o.wet = o.pop >= 60; o.src = '중기'; o.code = /눈/.test(o.wf) ? 71 : /비|소나기/.test(o.wf) ? 61 : /흐림/.test(o.wf) ? 3 : /구름많/.test(o.wf) ? 2 : 0; });
    return out;
  };
  W.kma = { days: null, at: 0, error: null, key: false };
  W.loadKma = async (force) => {
    const key = await W.kmaKey(); W.kma.key = !!key;
    if (!key) { W.kma = { days: null, at: 0, error: null, key: false }; return null; }
    if (!force && W.kma.days && Date.now() - W.kma.at < 60 * 60 * 1000) return W.kma.days;
    const l = loc(); const g = W.toGrid(l.lat, l.lon); const days = {};
    try {
      const vb = W.vilBase(); const items = await W.kmaGet('VilageFcstInfoService_2.0/getVilageFcst', { ...vb, nx: String(g.nx), ny: String(g.ny) }, key);
      Object.assign(days, W.parseVil(items));
      try { const tmFc = W.midBase(); const mid = await W.kmaGet('MidFcstInfoService/getMidLandFcst', { regId: W.midRegion(l.name), tmFc }, key); const md = W.parseMid(mid[0], tmFc); Object.entries(md).forEach(([ds, o]) => { if (!days[ds]) days[ds] = { tmax: null, tmin: null, pr: null, ...o }; }); } catch (e) { /* 중기는 선택 */ }
      W.kma = { days, at: Date.now(), error: null, key: true, grid: g };
    } catch (e) { W.kma = { days: null, at: Date.now(), error: e.message || String(e), key: true, grid: g }; }
    if (App.current === 'weather' && W._kmaRender !== W.kma.at) { W._kmaRender = W.kma.at; App.render(); }
    return W.kma.days;
  };
  // 기상청 공식 예보를 '모델' 형태(날짜 인덱스 배열)로
  const kmaAsModel = (time) => {
    const K = W.kma.days; if (!K) return null;
    const pick = (f) => time.map(ds => (K[ds] && K[ds][f] != null) ? K[ds][f] : null);
    const m = { id: 'kma_official', name: '기상청(공식 예보)', kma: true, official: true, tx: pick('tmax'), tn: pick('tmin'), pr: pick('pr'), wc: pick('code'), pop: pick('pop'), wetArr: time.map(ds => K[ds] ? !!K[ds].wet : null), srcArr: pick('src') };
    return m.wetArr.some(v => v != null) ? m : null;
  };

  /* ───────── 예보 검증 기록: 매일 각 모델의 7일 예보를 저장하고, 실제 관측과 비교 ───────── */
  const locKey = () => { const l = loc(); return l.lat.toFixed(2) + ',' + l.lon.toFixed(2); };
  W.log = () => { const all = App.db.weatherLog = App.db.weatherLog || {}; const k = locKey(); const L = all[k] = all[k] || { fc: {}, obs: {} }; L.fc = L.fc || {}; L.obs = L.obs || {}; return L; };
  W.recordForecast = () => {
    const d = W.data && W.data.daily; if (!d) return;
    const p = W.predict(); if (!p) return;
    const L = W.log(), today = U.today();
    const rec = L.fc[today] = L.fc[today] || {};
    const put = (id, getter) => { if (rec[id]) return; const o = {}; p.days.slice(0, 7).forEach((x, k) => { const v = getter(x, p.pi + k); if (v) o[x.date] = v; }); if (Object.keys(o).length) rec[id] = o; };
    p.models.forEach(m => put(m.id, (x, i) => (m.tx[i] == null && m.wetOf(i) == null) ? null : [m.tx[i] == null ? null : +m.tx[i].toFixed(1), m.tn && m.tn[i] != null ? +m.tn[i].toFixed(1) : null, m.pr && m.pr[i] != null ? +(+m.pr[i]).toFixed(1) : null, m.wetOf(i) == null ? null : (m.wetOf(i) ? 1 : 0)]));
    put('own', (x) => [+x.own.tmax.toFixed(1), +x.own.tmin.toFixed(1), +x.own.prcp.toFixed(1), x.own.rain >= 50 ? 1 : 0]);
    // 오래된 기록 정리 (120일)
    const cut = U.addDays(today, -120); Object.keys(L.fc).forEach(k => { if (k < cut) delete L.fc[k]; }); Object.keys(L.obs).forEach(k => { if (k < cut) delete L.obs[k]; });
    App.save();
  };
  // 관측값 채우기: 기상청 ASOS(키 있을 때, 진짜 관측) → 없으면 Open-Meteo 지난 7일 값(관측 근사)
  W.fillObs = async () => {
    const L = W.log(), today = U.today(), d = W.data && W.data.daily;
    if (d) d.time.forEach((ds, i) => { if (ds < today && d.temperature_2m_max[i] != null && !(L.obs[ds] && L.obs[ds].src === 'asos')) L.obs[ds] = { tmax: d.temperature_2m_max[i], tmin: d.temperature_2m_min[i], pr: d.precipitation_sum[i] || 0, src: 'om' }; });
    const key = await W.kmaKey();
    if (key) {
      const need = Object.keys(L.fc).flatMap(k => Object.values(L.fc[k]).flatMap(o => Object.keys(o))).filter(ds => ds < today && !(L.obs[ds] && L.obs[ds].src === 'asos'));
      if (need.length) {
        const st = W.station(); const start = need.sort()[0] < U.addDays(today, -60) ? U.addDays(today, -60) : need.sort()[0];
        try {
          const items = await W.kmaGet('AsosDalyInfoService/getWthrDataList', { dataCd: 'ASOS', dateCd: 'DAY', startDt: start.replace(/-/g, ''), endDt: U.addDays(today, -1).replace(/-/g, ''), stnIds: String(st.id), numOfRows: '100' }, key);
          items.forEach(x => { if (x.maxTa === '' || x.maxTa == null) return; L.obs[x.tm] = { tmax: +x.maxTa, tmin: +x.minTa, pr: +(x.sumRn || 0), src: 'asos', stn: st.name }; });
          W.obsError = null;
        } catch (e) { W.obsError = e.message || String(e); }
      }
    }
    App.save();
  };
  // 모델별 · 예보일(리드)별 오차
  W.verifyStats = () => {
    const L = W.log(); const S = {}; const days = new Set();
    Object.entries(L.fc).forEach(([issue, models]) => Object.entries(models).forEach(([mid, tg]) => Object.entries(tg).forEach(([ds, v]) => {
      const ob = L.obs[ds]; if (!ob) return; const lead = U.diff(issue, ds); if (lead < 0 || lead > 6) return;
      const a = S[mid] = S[mid] || {}; const c = a[lead] = a[lead] || { n: 0, ex: 0, en: 0, nt: 0, hit: 0, nr: 0 };
      if (v[0] != null) { c.ex += Math.abs(v[0] - ob.tmax); c.nt++; if (v[1] != null) c.en += Math.abs(v[1] - ob.tmin); }
      if (v[3] != null) { c.nr++; if (!!v[3] === (ob.pr >= 1)) c.hit++; }
      c.n++; days.add(issue);
    })));
    const src = Object.values(L.obs).some(o => o.src === 'asos') ? 'asos' : Object.keys(L.obs).length ? 'om' : null;
    return { S, days: days.size, src };
  };
  // 자동 가중치: 검증된 예보가 14일 이상 쌓이면, 기간(1~2일/3~7일/8일~)별로 오차가 작은 모델에 비중을 더 줌
  W.AUTO_MIN_DAYS = 14;
  W.autoWeights = () => {
    const { S, days } = W.verifyStats(); if (days < W.AUTO_MIN_DAYS) return null;
    const bucket = (lead) => lead <= 1 ? 0 : 1;
    const mae = {}; Object.entries(S).forEach(([mid, leads]) => { if (mid === 'own') return; [0, 1].forEach(b => { let e = 0, n = 0; Object.entries(leads).forEach(([ld, c]) => { if (bucket(+ld) === b && c.nt) { e += (c.ex + c.en) / 2; n += c.nt; } }); if (n >= 5) (mae[mid] = mae[mid] || {})[b] = e / n; }); });
    const out = {}; [0, 1].forEach(b => { const vals = Object.values(mae).map(x => x[b]).filter(v => v != null); if (vals.length < 2) return; const avg = vals.reduce((a, c) => a + c, 0) / vals.length; Object.entries(mae).forEach(([mid, x]) => { if (x[b] != null) (out[mid] = out[mid] || {})[b] = Math.max(0.5, Math.min(2, avg / Math.max(0.3, x[b]))); }); });
    return { w: out, days };
  };
  // 기간별 기본 가중치: 1~2일 KMA 고해상도 ↑, 3~7일 ECMWF ↑, 그 이후는 동일(평균)
  W.periodWeight = (m, lead) => lead <= 1 ? (m.kma ? 2 : 1) : lead <= 6 ? (m.id === 'ecmwf_ifs025' ? 1.5 : 1) : 1;

  /* ───── 자체 예측 ─────
     1) 지난 7일 실제값과 각 기상모델 값을 비교해 모델별 오차·편향(bias)을 계산
     2) 오차가 작은 모델에 더 큰 가중치, 편향은 보정
     3) 모델 간 일치도로 신뢰도 판단, 업무 영향 분석 */
  W.predict = () => {
    const d = W.data && W.data.daily, ens = W.ens;
    if (!d) return null;
    const N = d.time.length, past = d.time.findIndex(t => t === U.today());
    const pi = past < 0 ? 7 : past;
    const models = [];
    if (ens) for (const m of MODELS) {
      const tx = ens[`temperature_2m_max_${m.id}`], tn = ens[`temperature_2m_min_${m.id}`], pr = ens[`precipitation_sum_${m.id}`], wc = ens[`weather_code_${m.id}`];
      if (!tx || tx.slice(pi).every(v => v == null)) continue;
      let err = 0, bias = 0, n = 0;
      for (let i = 0; i < pi; i++) { if (tx[i] == null || d.temperature_2m_max[i] == null) continue; const dx = tx[i] - d.temperature_2m_max[i], dn = (tn[i] ?? 0) - (d.temperature_2m_min[i] ?? 0); err += (Math.abs(dx) + Math.abs(dn)) / 2 + Math.abs((pr[i] || 0) - (d.precipitation_sum[i] || 0)) * 0.15; bias += (dx + dn) / 2; n++; }
      const mae = n ? err / n : 1.5; bias = n ? bias / n : 0;
      models.push({ ...m, tx, tn, pr, wc, mae, bias, wetOf: (i) => pr && pr[i] != null ? pr[i] >= 1 : null });
    }
    // KMA 자리: Open-Meteo KMA가 비어 있으면 기상청 공식 예보(공공데이터)로
    if (!models.some(m => m.kma)) { const km = kmaAsModel(d.time); if (km) models.push({ ...km, mae: null, bias: 0, wetOf: (i) => km.wetArr[i] }); }
    const auto = W.autoWeights();
    const wOf = (m, lead) => W.periodWeight(m, lead) * ((auto && auto.w[m.id] && auto.w[m.id][lead <= 1 ? 0 : 1]) || 1);
    const days = [];
    for (let i = pi; i < N; i++) {
      const lead = i - pi;
      const base = { date: d.time[i], tmax: d.temperature_2m_max[i], tmin: d.temperature_2m_min[i], prcp: d.precipitation_sum[i] || 0, snow: (d.snowfall_sum && d.snowfall_sum[i]) || 0, prob: d.precipitation_probability_max[i], code: d.weather_code[i], wind: d.wind_speed_10m_max[i] };
      const memT = models.filter(m => m.tx[i] != null);
      const memR = models.filter(m => m.wetOf(i) != null);
      if (!memT.length && !memR.length) { days.push({ ...base, own: { tmax: base.tmax, tmin: base.tmin, prcp: base.prcp, rain: base.prob ?? 0, conf: '정보 부족', code: base.code, agree: 0, n: 0, wetN: 0 } }); continue; }
      const sw = memT.reduce((s_, m) => s_ + wOf(m, lead), 0) || 1;
      const tmax = memT.length ? memT.reduce((s_, m) => s_ + wOf(m, lead) * (m.tx[i] - m.bias), 0) / sw : base.tmax;
      const tmin = memT.length ? memT.reduce((s_, m) => s_ + wOf(m, lead) * ((m.tn && m.tn[i] != null ? m.tn[i] : m.tx[i]) - m.bias), 0) / sw : base.tmin;
      // 강수: 평균 대신 '몇 개 모델이 비를 예보했는지' (1mm 이상, 공식 예보는 강수확률 60% 이상도 포함)
      const wetM = memR.filter(m => m.wetOf(i));
      const wetN = wetM.length, n = memR.length;
      const rain = n ? Math.round(wetN / n * 100) : (base.prob ?? 0);
      const amts = wetM.map(m => m.pr && m.pr[i] != null ? +m.pr[i] : null).filter(v => v != null).sort((a, b) => a - b);
      const prcp = amts.length ? amts[Math.floor(amts.length / 2)] : 0;   // 비 온다고 본 모델들의 중앙값
      const mean = memT.length ? memT.reduce((s_, m) => s_ + m.tx[i], 0) / memT.length : 0;
      const sd = memT.length ? Math.sqrt(memT.reduce((s_, m) => s_ + (m.tx[i] - mean) ** 2, 0) / memT.length) : 0;
      const agreeN = Math.max(wetN, n - wetN);
      const score = sd + lead * 0.25 + (n && agreeN / n < 0.75 ? 1 : 0);
      const conf = score < 1.6 ? '높음' : score < 3 ? '보통' : '낮음';
      const code = rain >= 60 ? (tmax <= 1 ? 71 : prcp >= 10 ? 65 : 61) : rain >= 35 ? 3 : (memT.filter(m => (m.wc && m.wc[i] != null ? m.wc[i] : 3) <= 2).length > memT.length / 2 ? 1 : 3);
      days.push({ ...base, own: { tmax, tmin, prcp, rain, conf, code, agree: agreeN, n, wetN, sd, lead } });
    }
    const hist = [];
    for (let i = 0; i < pi; i++) hist.push({ date: d.time[i], tmax: d.temperature_2m_max[i], tmin: d.temperature_2m_min[i], prcp: d.precipitation_sum[i] || 0 });
    return { days, hist, models, pi, auto, wOf };
  };

  /* ───── 기상특보 (기상청 날씨누리) ───── */
  W.warn = { items: [], at: 0, announced: '', prelim: [], error: null };
  W.loadWarnings = async (force) => {
    if (!force && W.warn.at && Date.now() - W.warn.at < 60 * 60 * 1000) return W.warn;
    if (W._wl) return W._wl;
    W._wl = (async () => {
      const r = window.api.kmaWarnings ? await window.api.kmaWarnings() : { ok: false, error: '프로그램(exe)에서만 사용할 수 있습니다.' };
      if (!r.ok) {
        // v3.3.3 웹 앱: 기상청에 직접 접속할 수 없어, 다른 기기(PC·안드로이드)가 확인해 동기화로 보내 준 특보를 보여 줌
        const sh = App.db.kmaShare;
        if (r.web && sh && sh.at) { W.warn = { items: sh.items || [], at: sh.at, announced: sh.announced || '', prelim: sh.prelim || [], error: null, shared: true }; return W.warn; }
        W.warn = { ...W.warn, error: r.web ? '이 기기에서는 기상청에 직접 접속할 수 없습니다. PC에서 확인한 특보가 동기화로 들어오며, 오른쪽 [기상청 ↗]으로 바로 볼 수도 있습니다.' : (r.error || '기상특보를 불러오지 못했습니다.'), at: Date.now() }; return W.warn;
      }
      const doc = new DOMParser().parseFromString(r.html, 'text/html');
      const items = [...doc.querySelectorAll('#current-warnings tbody tr')].map(tr => [...tr.children].map(td => td.textContent.replace(/\s+/g, ' ').trim()))
        .filter(c => c.length >= 6 && c[0] && !/없음/.test(c[0])).map(c => ({ kind: c[0], level: c[1], area: c[2], issued: c[3], effective: c[4], release: c[5] }));
      const txt = (doc.body ? doc.body.textContent : '').replace(/[ \t]+/g, ' ');
      const ann = (txt.match(/발표시각\s*:\s*([^\n]+)/) || [])[1] || '';
      const pre = []; const pm = txt.match(/예비특보[\s\S]*?특보 내용([\s\S]*?)(<참고사항>|참고사항)/);
      if (pm) pm[1].split('\n').map(s => s.trim()).filter(s => /^o\s/.test(s) && !/없음/.test(s)).forEach(s => pre.push(s.replace(/^o\s*/, '')));
      W.warn = { items, at: Date.now(), announced: ann.trim(), prelim: pre, error: null };
      // 웹 앱(아이폰·아이패드)에 나눠 주기: 내용이 바뀌었거나 3시간이 지났을 때만 동기화 데이터에 기록
      try { const sig = JSON.stringify([items, ann.trim(), pre]); const prev = App.db.kmaShare; if (!prev || prev.sig !== sig || Date.now() - prev.at > 3 * 3600000) { App.db.kmaShare = { at: W.warn.at, announced: W.warn.announced, items, prelim: pre, sig }; App.save(); } } catch (e) { /* */ }
      return W.warn;
    })();
    try { return await W._wl; } finally { W._wl = null; }
  };
  // 사용자가 지정한 위치에 해당하는 특보만
  W.matchArea = (area) => {
    const l = loc().name || ''; const parts = l.split(/\s+/);
    const prov = parts.find(x => /(도|특별시|광역시|특별자치시|특별자치도)$/.test(x)) || parts[0] || '';
    const city = (parts.find(x => /(시|군|구)$/.test(x) && x !== prov) || parts[parts.length - 1] || '').replace(/(특별시|광역시|시|군|구)$/, '');
    const provShort = prov.replace(/(특별자치도|특별자치시|특별시|광역시|도)$/, '').replace('경기', '경기').slice(0, 2);
    const groups = []; let depth = 0, cur = '';
    for (const ch of area) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { groups.push(cur); cur = ''; } else cur += ch; }
    if (cur) groups.push(cur);
    return groups.some(g => {
      const m = g.match(/^([^()]+)(?:\(([^)]*)\))?$/); if (!m) return false;
      const head = m[1].trim(), list = (m[2] || '').split(/[,.]/).map(s => s.trim()).filter(Boolean);
      if (/바다|해상|먼바다|앞바다/.test(head)) return false;
      if (city && (head.startsWith(city) || list.some(x => x.startsWith(city)))) return true;
      if (!list.length && provShort && head.startsWith(provShort) && !/(북부|남부|동부|서부|중부|산지|해안|내륙|평지)$/.test(head)) return true;
      return false;
    });
  };
  W.localWarnings = () => App.db.settings.weatherAllWarnings ? W.warn.items : W.warn.items.filter(w => W.matchArea(w.area));
  const fmtT = (s) => { const m = String(s).match(/\d{4}-(\d{2})-(\d{2}) (\d{2}:\d{2})/); return m ? `${m[1]}.${m[2]} ${m[3]}` : s; };
  W.fmtT = fmtT;

  // 대시보드 전광판 (오른쪽 → 왼쪽으로 흐름)
  W.ticker = () => {
    const el = h('span', { class: 'ticker', title: '기상특보 · 눌러서 날씨 메뉴로 이동', onclick: () => App.go('weather') }, h('span', { class: 'tk-badge' }, '특보'), h('span', { class: 'tk-win' }, h('span', { class: 'tk-text muted' }, '확인 중…')));
    const draw = () => {
      const list = W.localWarnings(); const win = el.querySelector('.tk-win');
      win.innerHTML = '';
      el.classList.toggle('on', list.length > 0);
      if (W.warn.error) { win.appendChild(h('span', { class: 'tk-text muted' }, '기상특보 정보 없음')); return; }
      if (!list.length) { win.appendChild(h('span', { class: 'tk-text muted' }, `${(loc().name || '').split(' ').pop()} 발효 중인 특보 없음`)); return; }
      const msg = list.map(w => `⚠ ${w.kind}${w.level} · ${w.area} · 발효 ${fmtT(w.effective)} · 해제예고 ${w.release}`).join('     ');
      const span = h('span', { class: 'tk-text run' }, msg + '          ' + msg);
      span.style.animationDuration = Math.max(12, msg.length * 0.28) + 's';
      win.appendChild(span);
    };
    W.loadWarnings().then(draw).catch(draw);
    el._draw = draw;
    return el;
  };
  // 1시간마다 자동 갱신
  setInterval(async () => {
    await W.loadWarnings(true).catch(() => {});
    W.data = null; await W.load().catch(() => {});
    document.querySelectorAll('.ticker').forEach(t => t._draw && t._draw());
    if (App.current === 'weather') App.render();
  }, 60 * 60 * 1000);

  /* ───── 1년 전 같은 기간 ───── */
  W.lastYear = null;
  W.loadLastYear = async () => {
    const d = W.data && W.data.daily; if (!d) return null;
    const key = loc().lat + ',' + loc().lon + ',' + d.time[0];
    if (W.lastYear && W.lastYear.key === key) return W.lastYear;
    const shift = (s) => { const x = U.parse(s); x.setFullYear(x.getFullYear() - 1); return U.ymd(x); };
    const r = await window.api.fetchJson({ url: `https://archive-api.open-meteo.com/v1/archive?latitude=${loc().lat}&longitude=${loc().lon}&start_date=${shift(d.time[0])}&end_date=${shift(d.time[d.time.length - 1])}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code&timezone=Asia%2FSeoul` });
    if (!r.ok || !r.json || !r.json.daily) return null;
    W.lastYear = { key, daily: r.json.daily };
    return W.lastYear;
  };

  /* ───── 업무 참고 알림 규칙 ───── */
  const CATS = { cold: '동파·한파', heat: '폭염', rain: '비·침수', wind: '바람·태풍', snow: '눈·결빙', dry: '건조·화재', task: '업무 일정', user: '내 규칙', info: '추세' };
  W.CATS = CATS;
  const hasWarn = (kinds) => W.localWarnings().find(w => kinds.some(k => w.kind.includes(k)));
  const RULES = [
    { id: 'freeze', cat: 'cold', label: '영하권: 수도·배관 동파', run: (p, lbl) => { const c = p.days.filter(d => d.own.tmin <= 0); if (!c.length) return; const m = c.reduce((a, b) => b.own.tmin < a.own.tmin ? b : a); return { lv: m.own.tmin <= -10 ? 'hot' : 'warn', icon: 'thermo', text: `${c.length === 1 ? lbl(c[0].date) : `7일 중 ${c.length}일`} 영하권 (가장 추운 날 ${lbl(m.date)} ${m.own.tmin.toFixed(0)}℃) — 계량기·노출 배관 보온, 열선 작동 확인` }; } },
    { id: 'coldwave', cat: 'cold', label: '한파: 난방설비·옥외작업 안전', run: (p, lbl) => { const w = hasWarn(['한파']); const d = p.days.find(x => x.own.tmin <= -12); if (!w && !d) return; return { lv: 'hot', icon: 'thermo', text: `${w ? `한파${w.level} 발효` : `${lbl(d.date)} 한파 수준(${d.own.tmin.toFixed(0)}℃)`} — 보일러·난방설비 점검, 옥외 작업 최소화, 저체온·낙상 사고 주의` }; } },
    { id: 'ice', cat: 'snow', label: '결빙: 계단·경사로 미끄럼', run: (p, lbl) => { const d = p.days.find((x, i) => x.own.tmin <= 0 && (x.own.rain >= 40 || (p.days[i - 1] && p.days[i - 1].own.rain >= 50))); if (!d) return; return { lv: 'warn', icon: 'snow', text: `${lbl(d.date)} 비·눈 뒤 결빙 가능 — 출입구·계단·경사로 제설제 비치, 미끄럼 주의 안내` }; } },
    { id: 'snow', cat: 'snow', label: '대설: 제설 준비', run: (p, lbl) => { const w = hasWarn(['대설']); const d = p.days.find(x => x.own.rain >= 50 && x.own.tmax <= 1); if (!w && !d) return; return { lv: 'warn', icon: 'snow', text: `${w ? `대설${w.level} 발효` : `${lbl(d.date)} 눈 가능성 ${d.own.rain}%`} — 제설 장비·인력 준비, 가설물·차양 지붕 적설 하중 확인` }; } },
    { id: 'heat', cat: 'heat', label: '폭염: 야외활동 자제', run: (p, lbl) => { const w = hasWarn(['폭염']); const d = p.days.find(x => x.own.tmax >= 33); if (!w && !d) return; return { lv: 'hot', icon: 'thermo', text: `${w ? `폭염${w.level} 발효` : `${lbl(d.date)} 최고 ${d.own.tmax.toFixed(0)}℃`} — 14~17시 야외작업 자제, 근로자 휴식·물 제공, 냉방설비·전력 피크 점검` }; } },
    { id: 'heavyrain', cat: 'rain', label: '많은 비: 배수·침수 대비', run: (p, lbl) => { const w = hasWarn(['호우']); const d = p.days.find(x => x.own.prcp >= 30); if (!w && !d) return; return { lv: 'hot', icon: 'rain', text: `${w ? `호우${w.level} 발효` : `${lbl(d.date)} 비 ${d.own.prcp.toFixed(0)}mm 예상`} — 배수로·우수관·집수정 청소, 지하층·저지대 침수 대비(모래주머니·양수기)` }; } },
    { id: 'flood', cat: 'rain', label: '하천 범람·급류', run: (p, lbl) => { const w = hasWarn(['호우']); const d = p.days.find(x => x.own.prcp >= 80); if (!(w && w.level.includes('경보')) && !d) return; return { lv: 'hot', icon: 'rain', text: `${d ? lbl(d.date) + ' 매우 많은 비' : '호우경보'} — 하천변 산책로·지하차도 출입 통제, 범람·급류·산사태 위험 구역 점검` }; } },
    { id: 'leak', cat: 'rain', label: '장마: 옥상·외벽 누수', run: (p) => { const n = p.days.filter(x => x.own.rain >= 60).length; if (n < 3) return; return { lv: 'warn', icon: 'rain', text: `7일 중 ${n}일 비 — 장마성 강수, 옥상 방수층·외벽 균열·창호 누수 취약부 점검` }; } },
    { id: 'typhoon', cat: 'wind', label: '태풍: 시설물 고정·비상근무', run: () => { const w = hasWarn(['태풍']); if (!w) return; return { lv: 'hot', icon: 'wind', text: `태풍${w.level} 발효 — 창문·간판·옥외 시설물 결박, 비상근무 체계, 정전·침수 대비` }; } },
    { id: 'wind', cat: 'wind', label: '강풍: 옥외 시설물 고정', run: (p, lbl) => { const w = hasWarn(['강풍']); const d = p.days.find(x => (x.wind || 0) >= 50); if (!w && !d) return; return { lv: 'warn', icon: 'wind', text: `${w ? `강풍${w.level} 발효` : `${lbl(d.date)} 최대 ${d.wind.toFixed(0)}km/h`} — 현수막·가설물·간판 고정, 고소 작업 중지 검토` }; } },
    { id: 'dry', cat: 'dry', label: '건조: 화재 예방', run: () => { const w = hasWarn(['건조']); if (!w) return; return { lv: 'warn', icon: 'alert', text: `건조${w.level} 발효 — 소화기·소화전 점검, 용접 등 화기 작업 관리, 산불 주의` }; } },
    { id: 'outdoor', cat: 'task', label: '비 오는 날 실외 업무', run: () => null },
    { id: 'trend', cat: 'info', label: '지난주·작년 대비 추세', run: () => null },
  ];
  W.RULES = RULES;
  const rs = () => { const s = App.db.settings; s.wxRules = s.wxRules || { off: [], custom: [], filter: 'all' }; return s.wxRules; };
  const CUSTOM = { tmin_le: ['최저기온이', '℃ 이하일 때', (d, v) => d.own.tmin <= v], tmax_ge: ['최고기온이', '℃ 이상일 때', (d, v) => d.own.tmax >= v], rain_ge: ['강수확률이', '% 이상일 때', (d, v) => d.own.rain >= v], prcp_ge: ['강수량이', 'mm 이상일 때', (d, v) => d.own.prcp >= v], wind_ge: ['최대풍속이', 'km/h 이상일 때', (d, v) => (d.wind || 0) >= v], warn: ['기상특보에', '(이)가 포함될 때', null] };
  W.CUSTOM = CUSTOM;

  W.insights = (p) => {
    const out = [];
    if (!p) return out;
    const lbl = (s) => { const n = U.diff(U.today(), s); return n === 0 ? '오늘' : n === 1 ? '내일' : n === 2 ? '모레' : `${U.parse(s).getMonth() + 1}/${U.parse(s).getDate()}(${U.dow[U.parse(s).getDay()]})`; };
    const R = rs();
    for (const r of RULES) { if (R.off.includes(r.id)) continue; const x = r.run(p, lbl); if (x) out.push({ ...x, cat: r.cat }); }
    if (!R.off.includes('outdoor')) {
      const OUT = /(청소|공사|설치|도색|도장|방수|외부|옥상|옥외|조경|제설|행사|철거|보수|포장|배관|물탱크|점검)/;
      for (const d of p.days) {
        if (d.own.rain < 60) continue;
        App.db.tasks.filter(t => !App.Tasks.isDone(t) && OUT.test(t.name || '') && (((t.periodStart || t.due) && (t.periodStart || t.due) <= d.date && d.date <= (t.periodEnd || t.due || t.periodStart)) || t.due === d.date))
          .forEach(t => out.push({ lv: 'task', cat: 'task', icon: 'tasks', text: `${lbl(d.date)} 비 ${d.own.rain}% — '${t.name}' 일정 확인`, taskId: t.id }));
      }
    }
    for (const c of R.custom) {
      if (c.type === 'warn') { const w = W.localWarnings().find(x => (x.kind + x.level).includes(c.value)); if (w) out.push({ lv: 'warn', cat: 'user', icon: 'sparkle', text: `${w.kind}${w.level} — ${c.text}` }); continue; }
      const f = CUSTOM[c.type] && CUSTOM[c.type][2]; if (!f) continue;
      const d = p.days.find(x => f(x, Number(c.value))); if (d) out.push({ lv: 'warn', cat: 'user', icon: 'sparkle', text: `${lbl(d.date)} — ${c.text}` });
    }
    if (!R.off.includes('trend')) {
      const avgPast = p.hist.length ? p.hist.reduce((s, x) => s + x.tmax, 0) / p.hist.length : null;
      const avgNext = p.days.reduce((s, x) => s + x.own.tmax, 0) / p.days.length;
      if (avgPast != null) { const df = avgNext - avgPast; if (Math.abs(df) >= 1) out.push({ lv: 'info', cat: 'info', icon: 'chart', text: `앞으로 7일은 지난 7일보다 평균 ${Math.abs(df).toFixed(1)}℃ ${df > 0 ? '따뜻' : '춥'}겠습니다.` }); }
    }
    return out;
  };

  W.rulesModal = () => {
    const R = rs();
    const body = h('div');
    const draw = () => {
      body.innerHTML = '';
      body.appendChild(h('div', { class: 'pop-label' }, '기본 알림 (끄면 표시되지 않습니다)'));
      body.appendChild(h('div', { class: 'rule-grid' }, RULES.map(r => h('label', { class: 'rule-item' }, h('input', { type: 'checkbox', checked: !R.off.includes(r.id), onchange: (e) => { R.off = e.target.checked ? R.off.filter(x => x !== r.id) : [...R.off, r.id]; App.save(); } }), h('span', { class: 'tag', style: App.chipStyle('gray') }, CATS[r.cat]), r.label))));
      body.appendChild(h('div', { class: 'pop-label', style: 'margin-top:14px' }, '내 알림 규칙'));
      R.custom.forEach((c, i) => body.appendChild(h('div', { class: 'li' }, App.ic('sparkle', 'sm'), h('span', { class: 'grow' }, `${CUSTOM[c.type][0]} ${c.value}${CUSTOM[c.type][1]} → ${c.text}`), h('button', { class: 'btn ghost xs icon', html: App.icon('trash', 'xs'), onclick: () => { R.custom.splice(i, 1); App.save(); draw(); } }))));
      const type = h('select', { class: 'select sm', style: 'width:150px' }, Object.entries(CUSTOM).map(([k, v]) => h('option', { value: k }, v[0] + ' …' + v[1].replace(/^[^\s]*\s?/, ''))));
      const val = h('input', { class: 'input sm', style: 'width:90px', placeholder: '값' });
      const txt = h('input', { class: 'input sm', placeholder: '알림 문구 (예: 수영장 동파 방지 순찰)' });
      const unit = h('span', { class: 'small muted', style: 'white-space:nowrap' }, CUSTOM.tmin_le[1]);
      type.onchange = () => { unit.textContent = CUSTOM[type.value][1]; val.placeholder = type.value === 'warn' ? '예: 호우경보' : '값'; };
      body.appendChild(h('div', { class: 'row wrap', style: 'margin-top:6px' }, type, val, unit, txt, h('button', { class: 'btn sm primary', onclick: () => { if (!val.value.trim() || !txt.value.trim()) { App.toast('값과 알림 문구를 입력해 주세요.', 'info'); return; } R.custom.push({ id: U.uid(), type: type.value, value: val.value.trim(), text: txt.value.trim() }); App.save(); draw(); } }, '추가')));
    };
    draw();
    App.modal({ title: '업무 참고 알림 설정', width: 640, body, onClose: () => App.render() });
  };

  /* ───── 대시보드용 작은 표시 ───── */
  W.chip = () => {
    const el = h('span', { class: 'wx-chip', title: '날씨 메뉴로 이동', onclick: () => App.go('weather') }, h('span', { class: 'muted' }, '날씨 불러오는 중…'));
    W.load().then(d => {
      const c = d.current; const ci = W.code(c.weather_code);
      const t = d.daily.time.indexOf(U.today());
      el.innerHTML = '';
      el.append(App.ic(ci.i, 'sm'), h('b', null, `${Math.round(c.temperature_2m)}℃`), h('span', null, ci.t),
        t >= 0 ? h('span', { class: 'muted' }, `최고 ${Math.round(d.daily.temperature_2m_max[t])}° · 최저 ${Math.round(d.daily.temperature_2m_min[t])}°`) : null,
        h('span', { class: 'muted' }, loc().name.split(' ').pop()));
    }).catch(() => { el.innerHTML = ''; el.append(App.ic('cloud', 'sm'), h('span', { class: 'muted' }, '날씨 정보 없음 (인터넷 확인)')); });
    return el;
  };

  /* ───── 위치 변경 ───── */
  W.pickLocation = () => {
    const inp = h('input', { class: 'input', placeholder: '시·군·구 이름 (예: 포천, 의정부, 서울 종로구)' });
    const list = h('div', { style: 'margin-top:10px;max-height:300px;overflow:auto' });
    const search = async () => {
      const q = inp.value.trim(); if (!q) return;
      list.innerHTML = '<div class="muted small">검색 중…</div>';
      const r = await window.api.fetchJson({ url: 'https://geocoding-api.open-meteo.com/v1/search?count=10&language=ko&name=' + encodeURIComponent(q) });
      let res = (r.json && r.json.results) || [];
      if (!res.length && !/시$|군$|구$/.test(q)) { const r2 = await window.api.fetchJson({ url: 'https://geocoding-api.open-meteo.com/v1/search?count=10&language=ko&name=' + encodeURIComponent(q + '시') }); res = (r2.json && r2.json.results) || []; }
      list.innerHTML = '';
      if (!res.length) { list.innerHTML = '<div class="muted small">결과가 없습니다. 다른 이름으로 검색해 보세요.</div>'; return; }
      res.sort((a, b) => (b.country_code === 'KR') - (a.country_code === 'KR')).forEach(x => list.appendChild(h('div', { class: 'li', onclick: () => {
        App.db.settings.weatherLoc = { name: [x.admin1, x.name].filter(Boolean).join(' '), lat: x.latitude, lon: x.longitude }; App.save(); W.data = null; m.close(); App.render(); App.toast('위치가 변경되었습니다.');
      } }, App.ic('globe', 'sm'), h('div', null, h('div', { class: 'li-title' }, x.name), h('div', { class: 'li-sub' }, [x.admin1, x.admin2, x.country].filter(Boolean).join(' · '))))));
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) search(); });
    const m = App.modal({ title: '날씨 위치 변경', width: 460, body: h('div', null, h('div', { class: 'row' }, inp, h('button', { class: 'btn primary', onclick: search }, '검색')), list) });
  };

  /* ───── 차트: 지난 7일 + 앞으로 7일 ───── */
  const tempChart = (p, ly) => {
    const pts = [...p.hist.map(x => ({ ...x, past: true })), ...p.days.map(x => ({ date: x.date, tmax: x.own.tmax, tmin: x.own.tmin, prcp: x.own.prcp, base: x }))];
    const W_ = 1000, H = 260, pl = 40, pr = 20, pt = 26, pb = 46;
    const lyv = ly ? pts.map((x, i) => ly.temperature_2m_max[i]) : null;
    const vals = [...pts.flatMap(x => [x.tmax, x.tmin]), ...(lyv || [])].filter(v => v != null);
    const lo = Math.floor(Math.min(...vals) - 2), hi = Math.ceil(Math.max(...vals) + 2);
    const pmax = Math.max(10, ...pts.map(x => x.prcp || 0));
    const xw = (W_ - pl - pr) / pts.length;
    const X = (i) => pl + xw * i + xw / 2, Y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo));
    let s = `<svg class="chart wx-chart" viewBox="0 0 ${W_} ${H}" style="height:${H}px">`;
    const pastW = xw * p.hist.length;
    s += `<rect x="${pl}" y="${pt - 14}" width="${pastW}" height="${H - pt - pb + 14}" class="wx-past"/>`;
    s += `<text x="${pl + pastW / 2}" y="${pt - 2}" text-anchor="middle">지난 7일 (실측)</text><text x="${pl + pastW + (W_ - pl - pr - pastW) / 2}" y="${pt - 2}" text-anchor="middle">앞으로 7일 (자체 예측)</text>`;
    for (let v = Math.ceil(lo / 5) * 5; v <= hi; v += 5) s += `<line x1="${pl}" x2="${W_ - pr}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end">${v}°</text>`;
    pts.forEach((x, i) => { const bh = (H - pt - pb) * 0.45 * (x.prcp || 0) / pmax; if (x.prcp >= 0.1) s += `<rect class="wx-rain" x="${X(i) - xw * 0.18}" y="${H - pb - bh}" width="${xw * 0.36}" height="${bh}" rx="3"><title>${x.prcp.toFixed(1)}mm</title></rect>`; });
    const line = (k, cls) => { s += `<polyline class="${cls}" points="${pts.map((x, i) => `${X(i)},${Y(x[k])}`).join(' ')}"/>`; pts.forEach((x, i) => { s += `<circle class="${cls}" cx="${X(i)}" cy="${Y(x[k])}" r="3.5"/><text class="val" x="${X(i)}" y="${Y(x[k]) + (k === 'tmax' ? -9 : 17)}" text-anchor="middle">${Math.round(x[k])}°</text>`; }); };
    if (lyv) s += `<polyline class="wx-ly" points="${lyv.map((v, i) => v == null ? '' : `${X(i)},${Y(v)}`).filter(Boolean).join(' ')}"/>`;
    line('tmax', 'wx-max'); line('tmin', 'wx-min');
    pts.forEach((x, i) => { const dd = U.parse(x.date); s += `<text x="${X(i)}" y="${H - 24}" text-anchor="middle" ${x.date === U.today() ? 'style="font-weight:800;fill:var(--accent)"' : ''}>${dd.getMonth() + 1}/${dd.getDate()}</text><text x="${X(i)}" y="${H - 9}" text-anchor="middle">${x.date === U.today() ? '오늘' : U.dow[dd.getDay()]}</text>`; });
    return h('div', { html: s + '</svg>' });
  };

  const warnCard = () => {
    const card = h('div', { class: 'card warn-card', style: 'margin-bottom:18px' });
    const draw = () => {
      card.innerHTML = '';
      const list = W.localWarnings(); const all = !!App.db.settings.weatherAllWarnings;
      card.appendChild(h('div', { class: 'card-head' },
        h('div', { class: 'card-title' }, App.ic('alert', 'sm'), '기상특보', list.length ? h('span', { class: 'warn-count' }, list.length + '건') : null),
        h('div', { class: 'row small muted' },
          W.warn.announced ? h('span', null, '발표 ' + W.warn.announced) : null,
          W.warn.at ? h('span', null, W.warn.shared ? `· 다른 기기에서 확인 ${new Date(W.warn.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : `· 확인 ${new Date(W.warn.at).toTimeString().slice(0, 5)} (1시간마다 자동 갱신)`) : null,
          h('div', { class: 'seg', style: 'margin-left:8px' }, h('button', { class: all ? '' : 'on', onclick: () => { App.db.settings.weatherAllWarnings = false; App.save(); draw(); } }, (loc().name || '').split(' ').pop()), h('button', { class: all ? 'on' : '', onclick: () => { App.db.settings.weatherAllWarnings = true; App.save(); draw(); } }, '전국')),
          h('button', { class: 'btn ghost xs', onclick: async () => { await W.loadWarnings(true); draw(); document.querySelectorAll('.ticker').forEach(t => t._draw && t._draw()); } }, App.ic('refresh', 'xs'), '지금 확인'),
          h('button', { class: 'btn ghost xs', onclick: () => window.api.openExternal('https://www.weather.go.kr/w/special-report/overall.do') }, '기상청 ↗'))));
      if (W.warn.error) { card.appendChild(h('div', { class: 'empty', style: 'padding:14px' }, '기상특보를 불러오지 못했습니다: ' + W.warn.error)); return; }
      if (!W.warn.at) { card.appendChild(h('div', { class: 'empty', style: 'padding:14px' }, '확인 중…')); return; }
      if (!list.length) card.appendChild(h('div', { class: 'warn-none' }, App.ic('check', 'sm'), all ? '현재 발효 중인 기상특보가 없습니다.' : `${loc().name}에 발효 중인 기상특보가 없습니다.`));
      else card.appendChild(h('table', { class: 'warn-tbl' }, h('thead', null, h('tr', null, ['특보', '수준', '해당지역', '발표시각', '발효시각', '해제예고'].map(x => h('th', null, x)))),
        h('tbody', null, list.map(w => h('tr', null, h('td', null, h('b', null, w.kind)), h('td', null, h('span', { class: 'lv ' + (w.level.includes('경보') ? 'lv-alarm' : 'lv-watch') }, w.level)), h('td', { class: 'area' }, w.area), h('td', null, fmtT(w.issued)), h('td', null, fmtT(w.effective) + ' 이후'), h('td', null, w.release))))));
      if (W.warn.prelim.length) card.appendChild(h('div', { class: 'small', style: 'margin-top:10px;color:var(--text-2)' }, h('b', null, '예비특보 '), W.warn.prelim.join(' / ')));
    };
    draw();
    W.loadWarnings().then(draw).catch(draw);
    return card;
  };

  const lastYearCard = (p) => {
    const card = h('div', { class: 'card' }, h('div', { class: 'card-title', style: 'margin-bottom:10px' }, App.ic('history', 'sm'), '작년 이맘때와 비교'), h('div', { class: 'muted small' }, '불러오는 중…'));
    W.loadLastYear().then(ly => {
      card.lastChild.remove();
      if (!ly) { card.appendChild(h('div', { class: 'muted small' }, '작년 자료를 불러오지 못했습니다.')); return; }
      const d = W.data.daily, L = ly.daily, ti = d.time.indexOf(U.today());
      const pi = ti < 0 ? 7 : ti;
      const avg = (a, i0, i1) => { const v = a.slice(i0, i1).filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
      const sum = (a, i0, i1) => a.slice(i0, i1).reduce((s, x) => s + (x || 0), 0);
      const nowMax = avg(p.days.map(x => x.own.tmax), 0, 7), nowMin = avg(p.days.map(x => x.own.tmin), 0, 7);
      const lyMax = avg(L.temperature_2m_max, pi, pi + 7), lyMin = avg(L.temperature_2m_min, pi, pi + 7);
      const nowP = p.days.reduce((s, x) => s + x.own.prcp, 0), lyP = sum(L.precipitation_sum, pi, pi + 7);
      const diff = (a, b, unit, warm, cold) => { if (a == null || b == null) return '-'; const df = a - b; return Math.abs(df) < 0.5 ? '비슷' : `${Math.abs(df).toFixed(1)}${unit} ${df > 0 ? warm : cold}`; };
      const row = (k, a, b, dtxt) => h('div', { class: 'ly-row' }, h('span', { class: 'muted' }, k), h('b', null, a), h('span', { class: 'muted' }, '작년 ' + b), h('span', { class: 'ly-diff' }, dtxt));
      const lyToday = L.time[pi] || '';
      card.appendChild(row('오늘 최고/최저', ti >= 0 ? `${Math.round(d.temperature_2m_max[ti])}° / ${Math.round(d.temperature_2m_min[ti])}°` : '-', `${Math.round(L.temperature_2m_max[pi] ?? 0)}° / ${Math.round(L.temperature_2m_min[pi] ?? 0)}°`, diff(ti >= 0 ? d.temperature_2m_max[ti] : null, L.temperature_2m_max[pi], '℃', '높음', '낮음')));
      card.appendChild(row('7일 평균 최고', nowMax != null ? nowMax.toFixed(1) + '°' : '-', lyMax != null ? lyMax.toFixed(1) + '°' : '-', diff(nowMax, lyMax, '℃', '따뜻', '추움')));
      card.appendChild(row('7일 평균 최저', nowMin != null ? nowMin.toFixed(1) + '°' : '-', lyMin != null ? lyMin.toFixed(1) + '°' : '-', diff(nowMin, lyMin, '℃', '높음', '낮음')));
      card.appendChild(row('7일 강수량', nowP.toFixed(1) + 'mm', lyP.toFixed(1) + 'mm', Math.abs(nowP - lyP) < 1 ? '비슷' : `${Math.abs(nowP - lyP).toFixed(1)}mm ${nowP > lyP ? '많음' : '적음'}`));
      const dm = nowMax != null && lyMax != null ? nowMax - lyMax : 0;
      card.appendChild(h('div', { class: 'ly-sum' }, `작년 같은 기간(${U.fmtDate(lyToday)}~)보다 ${Math.abs(dm) < 0.5 ? '기온이 비슷하고' : `평균 ${Math.abs(dm).toFixed(1)}℃ ${dm > 0 ? '따뜻하고' : '춥고'}`}, 비는 ${Math.abs(nowP - lyP) < 1 ? '비슷하게' : nowP > lyP ? '더 많이' : '더 적게'} 올 것으로 보입니다.`));
      const ch = document.querySelector('.wx-chart-box'); if (ch) { ch.innerHTML = ''; ch.appendChild(tempChart(p, L)); }
    });
    return card;
  };

  const insightCard = (p) => {
    const R = rs();
    const card = h('div', { class: 'card' });
    const draw = () => {
      card.innerHTML = '';
      const ins = W.insights(p);
      const f = R.filter || 'all';
      card.appendChild(h('div', { class: 'card-head', style: 'margin-bottom:8px' }, h('div', { class: 'card-title' }, App.ic('sparkle', 'sm'), '업무 참고 알림'), h('button', { class: 'btn ghost xs', onclick: W.rulesModal }, App.ic('settings', 'xs'), '알림 설정')));
      const cats = [...new Set(ins.map(x => x.cat))];
      card.appendChild(h('div', { class: 'row wrap', style: 'gap:4px;margin-bottom:10px' }, ['all', ...cats].map(c => h('button', { class: 'ctx-chip' + (f === c ? ' on' : ''), onclick: () => { R.filter = c; App.save(); draw(); } }, c === 'all' ? `전체 ${ins.length}` : `${CATS[c]} ${ins.filter(x => x.cat === c).length}`))));
      const shown = ins.filter(x => f === 'all' || x.cat === f);
      if (!shown.length) card.appendChild(h('div', { class: 'empty' }, '특별히 주의할 날씨가 없습니다.'));
      shown.forEach(x => card.appendChild(h('div', { class: 'wx-ins lv-' + x.lv, onclick: x.taskId ? () => App.Tasks.openPeek(x.taskId) : null, style: x.taskId ? 'cursor:pointer' : '' }, App.ic(x.icon, 'sm'), h('span', null, x.text))));
      if (p.models.length) { const share = (m, lead) => Math.round(p.wOf(m, lead) / p.models.reduce((s_, x) => s_ + p.wOf(x, lead), 0) * 100) + '%';
        card.appendChild(h('div', { style: 'margin-top:14px;padding-top:12px;border-top:1px dashed var(--border-2)' }, h('div', { class: 'small', style: 'font-weight:700;margin-bottom:6px' }, '모델별 반영 비중', h('span', { class: 'muted', style: 'font-weight:400' }, p.auto ? ` (검증 ${p.auto.days}일 자동 가중 적용)` : ' (기간별 기본)')),
          h('div', { class: 'row small muted', style: 'padding:2px 0' }, h('span', { class: 'grow' }, '모델'), h('span', { style: 'width:64px;text-align:right' }, '최근 오차'), h('span', { style: 'width:54px;text-align:right' }, '1~2일'), h('span', { style: 'width:54px;text-align:right' }, '3~7일')),
          p.models.map(m => h('div', { class: 'row small', style: 'padding:3px 0' }, h('span', { class: 'grow' }, m.name), h('span', { class: 'muted', style: 'width:64px;text-align:right' }, m.mae != null ? `±${m.mae.toFixed(1)}℃` : '-'), h('b', { style: 'width:54px;text-align:right' }, share(m, 0)), h('b', { style: 'width:54px;text-align:right' }, share(m, 3)))))); }
    };
    draw();
    W.loadWarnings().then(draw).catch(() => {});
    return card;
  };

  // 예보 검증 카드
  const verifyCard = () => {
    const card = h('div', { class: 'card' });
    const draw = () => {
      card.innerHTML = '';
      const { S, days, src } = W.verifyStats(); const auto = W.autoWeights();
      card.appendChild(h('div', { class: 'card-head', style: 'margin-bottom:8px' }, h('div', { class: 'card-title' }, App.ic('chart', 'sm'), '예보 검증 기록'),
        h('span', { class: 'muted small' }, `검증 ${days}일 · ${src === 'asos' ? `실제 관측: 기상청 ASOS ${W.station().name}` : src === 'om' ? '실제값: 관측 근사(Open-Meteo)' : '관측 대기 중'}`)));
      const names = Object.fromEntries([...MODELS.map(m => [m.id, m.name]), ['kma_official', '기상청(공식 예보)'], ['own', '자체 예측']]);
      const ids = Object.keys(S);
      if (!ids.length) { card.appendChild(h('div', { class: 'empty', style: 'padding:14px;line-height:1.7' }, '매일 날씨를 열 때 각 모델의 7일 예보가 저장됩니다.', h('br'), '하루가 지나면 실제 관측과 비교해 모델별·예보일별 오차가 여기에 쌓여요.')); }
      else {
        const leads = [0, 1, 2, 3, 4, 5, 6];
        card.appendChild(h('div', { style: 'overflow:auto' }, h('table', { class: 'wx-verify' },
          h('thead', null, h('tr', null, h('th', { style: 'text-align:left' }, '모델 (평균 기온 오차)'), leads.map(ld => h('th', null, ld === 0 ? '당일' : `${ld}일 뒤`)), h('th', null, '비 적중'))),
          h('tbody', null, ids.sort((a, b) => (a === 'own') - (b === 'own')).map(id => { const L = S[id]; let hit = 0, nr = 0; Object.values(L).forEach(c => { hit += c.hit; nr += c.nr; });
            return h('tr', { class: id === 'own' ? 'wx-own-row' : '' }, h('td', { style: 'text-align:left;white-space:nowrap' }, h('b', null, names[id] || id)),
              leads.map(ld => { const c = L[ld]; if (!c || !c.nt) return h('td', { class: 'muted' }, '-'); const e = (c.ex + c.en) / (2 * c.nt); return h('td', { title: `${c.nt}건` }, h('span', { class: 'wx-err ' + (e < 1.5 ? 'g' : e < 3 ? 'm' : 'b') }, `±${e.toFixed(1)}°`)); }),
              h('td', null, nr ? `${Math.round(hit / nr * 100)}%` : '-')); })))));
      }
      card.appendChild(h('div', { class: 'muted small', style: 'margin-top:8px;line-height:1.6' },
        auto ? `자동 가중치 적용 중 — 검증 ${auto.days}일 기준, 1~2일·3~7일 구간별로 오차가 작은 모델에 비중을 더 줍니다.` : `자동 가중치는 검증 ${W.AUTO_MIN_DAYS}일 이상 쌓이면 켜집니다 (현재 ${days}일). 그 전에는 기간별 기본 가중치를 씁니다.`,
        W.obsError ? h('div', { style: 'color:var(--danger)' }, '관측값 불러오기 오류: ' + W.obsError) : null));
    };
    draw();
    W.fillObs().then(draw).catch(() => {});
    return card;
  };

  // 기상청 공공데이터 인증키 설정
  W.kmaSetup = async () => {
    const secrets = await window.api.getSecrets().catch(() => ({})) || {};
    const keyInp = h('input', { class: 'input', type: 'password', value: secrets.kma || '', placeholder: '공공데이터포털 일반 인증키 (Decoding 또는 Encoding)' });
    const st = W.station(); const l = loc(); const g = W.toGrid(l.lat, l.lon);
    const stnInp = h('input', { class: 'input', type: 'number', value: (App.db.settings.kmaStation && App.db.settings.kmaStation.id) || '', placeholder: `비우면 자동: ${st.id} ${st.name}`, style: 'width:200px' });
    const result = h('div', { class: 'small', style: 'margin-top:8px;min-height:18px' });
    const test = async () => {
      result.textContent = '확인 중…'; result.style.color = '';
      const k = keyInp.value.trim(); if (!k) { result.textContent = '인증키를 입력해 주세요.'; return; }
      try { const items = await W.kmaGet('VilageFcstInfoService_2.0/getVilageFcst', { ...W.vilBase(), nx: String(g.nx), ny: String(g.ny), numOfRows: '20' }, k); result.textContent = `✓ 단기예보 연결 성공 (${items.length}개 항목 · 격자 ${g.nx},${g.ny})`; result.style.color = 'var(--ok, #16a34a)'; }
      catch (e) { result.textContent = '✗ ' + (e.message || e); result.style.color = 'var(--danger)'; }
    };
    const m = App.modal({ title: '기상청 예보·관측 연결 (선택)', width: 560,
      body: h('div', null,
        h('div', { class: 'muted small', style: 'line-height:1.75;margin-bottom:12px' },
          '공공데이터포털(data.go.kr)에서 아래 3가지를 \'활용신청\'한 뒤, 마이페이지의 ', h('b', null, '일반 인증키'), '를 넣어 주세요. (무료 · 발급 직후 1~2시간 뒤부터 동작)', h('br'),
          '· 기상청_단기예보 조회서비스 → 1~3일 기온·강수', h('br'), '· 기상청_중기예보 조회서비스 → 4~10일 강수확률', h('br'), '· 기상청_지상(종관, ASOS) 일자료 조회서비스 → 예보 검증용 실제 관측값', h('br'),
          '키는 이 PC의 보관소에만 저장되며 백업 파일에는 포함되지 않습니다. 키가 없어도 다른 기능은 그대로 쓸 수 있어요.'),
        h('div', { class: 'field' }, h('label', null, '인증키'), keyInp),
        h('div', { class: 'row', style: 'gap:8px;align-items:center;margin-top:6px' }, h('span', { class: 'small' }, '관측소 번호'), stnInp, h('span', { class: 'muted small' }, `예보 격자 ${g.nx}, ${g.ny} · 중기 구역 ${W.midRegion(l.name)}`)),
        h('div', { class: 'row', style: 'gap:8px;margin-top:10px' }, h('button', { class: 'btn sm', onclick: test }, '연결 확인'), h('button', { class: 'btn ghost sm', onclick: () => window.api.openExternal('https://www.data.go.kr/') }, '공공데이터포털 열기 ↗')),
        result),
      foot: [
        secrets.kma ? h('button', { class: 'btn danger', style: 'margin-right:auto', onclick: async () => { const s2 = { ...(await window.api.getSecrets() || {}) }; delete s2.kma; await window.api.setSecrets(s2); if (App.AI) App.AI.secrets = s2; W.kma = { days: null, at: 0, error: null, key: false }; m.close(); App.render(); App.toast('기상청 연결을 해제했습니다.'); } }, '연결 해제') : null,
        h('button', { class: 'btn', onclick: () => m.close() }, '취소'),
        h('button', { class: 'btn primary', onclick: async () => { const s2 = { ...(await window.api.getSecrets() || {}), kma: keyInp.value.trim() }; if (!s2.kma) delete s2.kma; await window.api.setSecrets(s2); if (App.AI) App.AI.secrets = s2; const sid = +stnInp.value; App.db.settings.kmaStation = sid ? { id: sid, name: (STN.find(x => x[0] === sid) || [0, '관측소 ' + sid])[1] } : null; App.save(); m.close(); W.kma.at = 0; await W.loadKma(true); W.fillObs().catch(() => {}); App.render(); App.toast(W.kma.error ? '저장했지만 연결에 실패했습니다: ' + W.kma.error : '기상청 연결을 저장했습니다.', W.kma.error ? 'err' : 'ok'); } }, '저장')].filter(Boolean) });
  };

  // 모델별 7일 예보 보기 (세로: 모델, 가로: 날짜)
  W.modelsPopup = (p) => {
    const dates = p.days.map(x => x.date);
    const head = h('tr', null, h('th', { style: 'text-align:left' }, '기상모델'), dates.map(ds => { const d = U.parse(ds); return h('th', null, ds === U.today() ? '오늘' : U.dow[d.getDay()], h('div', { class: 'muted small' }, `${d.getMonth() + 1}/${d.getDate()}`)); }));
    const rows = p.models.map(m => h('tr', null,
      h('td', { style: 'text-align:left;white-space:nowrap' }, h('b', null, m.name), h('div', { class: 'muted small' }, m.official ? '공공데이터포털 단기·중기예보' : (m.kma ? '1~2일 비중 ×2' : m.id === 'ecmwf_ifs025' ? '3~7일 비중 ×1.5' : '기본 비중'))),
      p.days.map((x, k) => { const ai = p.pi + k; const tx = m.tx[ai], tn = m.tn ? m.tn[ai] : null, wc = m.wc ? m.wc[ai] : null; const oc = wc != null ? W.code(wc) : null; const wet = m.wetOf(ai);
        return h('td', null, oc ? h('div', { class: 'wx-dic sm', html: App.icon(oc.i) }) : null,
          h('div', { class: 'small' }, tx != null ? h('b', { style: 'color:var(--danger)' }, Math.round(tx) + '°') : '-', tn != null ? h('span', { class: 'muted' }, ' / ' + Math.round(tn) + '°') : null),
          wet != null ? h('div', { class: 'small', style: wet ? 'color:var(--accent);font-weight:700' : 'color:var(--text-3)' }, wet ? '비' + (m.pr && m.pr[ai] ? ` ${(+m.pr[ai]).toFixed(1)}` : m.pop && m.pop[ai] != null ? ` ${m.pop[ai]}%` : '') : '-') : null); })));
    // 자체 예측(가중 평균) 행
    const own = h('tr', { class: 'wx-own-row' }, h('td', { style: 'text-align:left' }, h('b', null, '자체 예측'), h('div', { class: 'muted small' }, '가중 평균')),
      p.days.map(x => { const oc = W.code(x.own.code); return h('td', null, h('div', { class: 'wx-dic sm', html: App.icon(oc.i) }), h('div', { class: 'small' }, h('b', { style: 'color:var(--danger)' }, Math.round(x.own.tmax) + '°'), h('span', { class: 'muted' }, ' / ' + Math.round(x.own.tmin) + '°')), h('div', { class: 'small', style: 'color:var(--accent);font-weight:700' }, `비 ${x.own.wetN}/${x.own.n}`)); }));
    const m = App.modal({ title: '기상모델별 7일 예보', width: 820,
      body: h('div', { style: 'overflow:auto' }, h('table', { class: 'wx-model-tbl' }, h('thead', null, head), h('tbody', null, rows, own)),
        h('div', { class: 'muted small', style: 'margin-top:10px;line-height:1.6' }, '각 모델의 최고/최저기온·날씨·비 예보입니다. \'자체 예측\' 기온은 기간별 가중 평균(1~2일 KMA ↑, 3~7일 ECMWF ↑, 이후 동일) — 검증 기록이 2주 이상 쌓이면 오차가 작은 모델에 자동으로 비중을 더 줍니다. 강수는 평균 대신 비를 예보한 모델 수로 표시합니다.')),
      foot: [h('button', { class: 'btn primary', onclick: () => m.close() }, '닫기')] });
  };

  // 장기 예보 (8~14일) 접기
  W.longCard = (days) => {
    const open = App.db.settings.wxLongOpen !== false;
    const rainy = days.filter(x => x.own.rain >= 50).length;
    const tmaxAvg = days.reduce((s, x) => s + x.own.tmax, 0) / days.length;
    const tmaxArr = days.map(x => x.own.tmax);
    const trend = tmaxArr[tmaxArr.length - 1] - tmaxArr[0];
    const summary = `평균 최고 ${tmaxAvg.toFixed(0)}° · ${trend >= 2 ? '점차 오름세' : trend <= -2 ? '점차 내림세' : '큰 변화 없음'}${rainy ? ` · 비·눈 예상 ${rainy}일` : ''}`;
    const body = h('div', { class: 'wx-days wx-long', style: open ? '' : 'display:none' }, days.map(x => {
      const o = x.own, oc = W.code(o.code), dd = U.parse(x.date);
      return h('div', { class: 'wx-day' },
        h('div', { class: 'wx-dname' }, U.dow[dd.getDay()] + '요일', h('span', { class: 'muted small' }, ` ${dd.getMonth() + 1}/${dd.getDate()}`)),
        h('div', { class: 'wx-dic', html: App.icon(oc.i) }), h('div', { class: 'small', style: 'font-weight:650' }, oc.t),
        h('div', { class: 'wx-range' }, h('b', { style: 'color:var(--danger)' }, Math.round(o.tmax) + '°'), h('span', { class: 'muted' }, ' / '), h('b', { style: 'color:var(--sat)' }, Math.round(o.tmin) + '°')),
        h('div', { class: 'wx-meta' }, App.ic('drop', 'xs'), o.n ? `${o.wetN}/${o.n} 모델` : `${o.rain}%`), x.snow >= 0.1 ? h('div', { class: 'wx-snow' }, App.ic('snow', 'xs'), `적설 ${x.snow.toFixed(1)}cm`) : null,
        h('div', { class: 'wx-conf c-lo' }, '참고용'));
    }));
    const head = h('div', { class: 'card-head', style: 'cursor:pointer' }, h('div', { class: 'card-title' }, App.ic('chevron', 'sm'), '장기 예보 (최대 14일 · 자체 분석)'), h('span', { class: 'muted small' }, summary));
    head.querySelector('svg') && head.querySelector('svg').style.setProperty('transform', open ? 'rotate(90deg)' : 'rotate(0)');
    head.onclick = () => { App.db.settings.wxLongOpen = !open; App.save(); App.render(); };
    return h('div', { class: 'card', style: 'margin-top:16px' }, head, body);
  };

  App.pages.weather = {
    render(root) {
      const l = loc();
      root.appendChild(App.pageHead('날씨', `${l.name} · 기상특보 · 7일 예보와 자체 예측`, [
        h('button', { class: 'btn' + (W.kma.key ? (W.kma.error ? ' warn' : ' on') : ''), title: W.kma.key ? (W.kma.error ? '기상청 연결 오류: ' + W.kma.error : '기상청 공식 예보·관측 연결됨') : '기상청 공공데이터 연결 (선택)', onclick: W.kmaSetup }, App.ic('link', 'sm'), W.kma.key ? (W.kma.error ? '기상청 연결 오류' : '기상청 연결됨') : '기상청 연결'),
        h('button', { class: 'btn', onclick: W.pickLocation }, App.ic('globe', 'sm'), '위치 변경'),
        h('button', { class: 'btn', onclick: async () => { W.data = null; W.lastYear = null; await W.loadWarnings(true).catch(() => {}); App.render(); } }, App.ic('refresh', 'sm'), '새로고침'),
        App.Layout.button('weather')]));
      const box = h('div', null, warnCard(), h('div', { class: 'card' }, h('div', { class: 'empty' }, '날씨를 불러오는 중…')));
      const WID = (els) => [
        { id: 'warn', title: '기상특보', icon: 'alert', w: 12, render: () => warnCard() },
        { id: 'now', title: '현재 날씨', icon: 'weather', w: 4, render: () => els.now },
        { id: 'hourly', title: '시간별 날씨', icon: 'clock', w: 8, render: () => els.hourly },
        { id: 'week', title: '7일 예보 · 자체 예측', icon: 'calendar', w: 12, render: () => els.week },
        { id: 'chart', title: '기온 · 강수량 흐름', icon: 'chart', w: 8, render: () => els.chart },
        { id: 'alerts', title: '업무 참고 알림', icon: 'sparkle', w: 4, render: () => els.alerts },
        { id: 'lastyear', title: '작년 이맘때와 비교', icon: 'history', w: 8, render: () => els.lastyear },
        { id: 'verify', title: '예보 검증 기록', icon: 'chart', w: 12, render: () => verifyCard() },
      ];
      root.appendChild(box);
      W.load().then(() => {
        if (App.current !== 'weather') return;
        box.innerHTML = '';
        const d = W.data, c = d.current, ci = W.code(c.weather_code), p = W.predict();
        let longDays = []; if (p) { longDays = p.days.slice(7); p.days = p.days.slice(0, 7); }
        const ti = d.daily.time.indexOf(U.today());
        const hrs = d.hourly.time.map((t, i) => ({ t, temp: d.hourly.temperature_2m[i], pp: d.hourly.precipitation_probability[i], code: d.hourly.weather_code[i] })).filter(x => x.t.slice(0, 13) >= `${U.today()}T${U.pad(new Date().getHours())}`).slice(0, 24);
        const G1 = (h('div', null,
          h('div', { class: 'card wx-now' }, h('div', { class: 'row' }, h('div', { class: 'wx-big-ic', html: App.icon(ci.i) }), h('div', null, h('div', { class: 'wx-temp' }, Math.round(c.temperature_2m) + '°'), h('div', { style: 'font-weight:700' }, ci.t))),
            h('div', { class: 'wx-kv' },
              h('div', null, h('span', null, '체감'), h('b', null, Math.round(c.apparent_temperature) + '℃')), h('div', null, h('span', null, '습도'), h('b', null, c.relative_humidity_2m + '%')),
              h('div', null, h('span', null, '바람'), h('b', null, (c.wind_speed_10m / 3.6).toFixed(1) + 'm/s')), h('div', null, h('span', null, '최고/최저'), h('b', null, ti >= 0 ? `${Math.round(d.daily.temperature_2m_max[ti])}° / ${Math.round(d.daily.temperature_2m_min[ti])}°` : '-')),
              h('div', null, h('span', null, '강수확률'), h('b', null, ti >= 0 ? (d.daily.precipitation_probability_max[ti] ?? '-') + '%' : '-')), h('div', null, h('span', null, '자외선'), h('b', null, ti >= 0 ? String(Math.round(d.daily.uv_index_max[ti] ?? 0)) : '-')),
              (c.snowfall > 0 || (ti >= 0 && d.daily.snowfall_sum && d.daily.snowfall_sum[ti] > 0)) ? h('div', { class: 'wx-snow-now' }, h('span', null, App.ic('snow', 'xs'), '적설'), h('b', null, `${c.snowfall > 0 ? '지금 ' + c.snowfall.toFixed(1) + 'cm · ' : ''}오늘 ${ti >= 0 && d.daily.snowfall_sum ? (d.daily.snowfall_sum[ti] || 0).toFixed(1) : '0'}cm`)) : null)),
          h('div', { class: 'card' }, h('div', { class: 'card-title', style: 'margin-bottom:12px' }, '시간별 날씨'),
            h('div', { class: 'wx-hours' }, hrs.map(x => h('div', { class: 'wx-hour' }, h('span', { class: 'muted small' }, x.t.slice(11, 13) + '시'), App.ic(W.code(x.code).i), h('b', null, Math.round(x.temp) + '°'), h('span', { class: 'small', style: 'color:var(--accent)' }, x.pp ? x.pp + '%' : '')))))));
        const els = { now: G1.children[0], hourly: G1.children[1] };
        const finish = () => { box.appendChild(App.Layout.grid('weather', WID(els))); if (longDays.length) box.appendChild(W.longCard(longDays)); box.appendChild(h('div', { class: 'muted small', style: 'margin-top:12px;line-height:1.7' }, '자체 예측: 여러 기상모델(ECMWF·GFS·ICON·JMA·KMA)의 예보를 모아 기간별로 비중을 달리해(1~2일 KMA, 3~7일 ECMWF 우대) 평균하고, 지난 7일 편향을 보정한 값입니다. 강수는 평균하지 않고 \'비를 예보한 모델 수\'로 보여 줍니다. 참고: Open-Meteo의 KMA(GDPS·LDPS) 모델은 2026년 3월 말 기상청 모델 전환으로 배포가 중단되어, [기상청 연결] 시 기상청 공식 단기·중기예보를 KMA 자리에 사용합니다. 기상특보: 기상청 날씨누리 / 날씨 자료: Open-Meteo' + (W.kma.days ? ' · 기상청 공공데이터' : ''))); };
        if (!p) { finish(); return; }
        els.week = (h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, '7일 예보 · 자체 예측'),
            h('div', { class: 'row', style: 'gap:8px;align-items:center' }, h('span', { class: 'muted small' }, p.models.length ? `기상모델 ${p.models.length}개 · 기간별 가중${p.auto ? ' + 자동 가중' : ''} · 강수는 '비 예보 모델 수'` : '기본 예보'),
              p.models.length ? h('button', { class: 'btn ghost sm', onclick: () => W.modelsPopup(p) }, App.ic('layers', 'sm'), '모델별 보기') : null)),
          h('div', { class: 'wx-days' }, p.days.map(x => {
            const o = x.own, oc = W.code(o.code), dd = U.parse(x.date);
            return h('div', { class: 'wx-day' + (x.date === U.today() ? ' today' : '') },
              h('div', { class: 'wx-dname' }, x.date === U.today() ? '오늘' : U.dow[dd.getDay()] + '요일', h('span', { class: 'muted small' }, ` ${dd.getMonth() + 1}/${dd.getDate()}`)),
              h('div', { class: 'wx-dic', html: App.icon(oc.i) }), h('div', { class: 'small', style: 'font-weight:650' }, oc.t),
              h('div', { class: 'wx-range' }, h('b', { style: 'color:var(--danger)' }, Math.round(o.tmax) + '°'), h('span', { class: 'muted' }, ' / '), h('b', { style: 'color:var(--sat)' }, Math.round(o.tmin) + '°')),
              h('div', { class: 'wx-meta', title: o.n ? `${o.n}개 모델 중 ${o.wetN}개가 비(1mm 이상)를 예보 · 비 온다고 본 모델의 예상량 중앙값 ${o.prcp.toFixed(1)}mm` : '' }, App.ic('drop', 'xs'), o.n ? h('span', null, '비 ', h('b', null, `${o.wetN}/${o.n}`), h('span', { class: 'muted' }, ` · ${o.rain}%`)) : `${o.rain}%`), h('div', { class: 'wx-rainbar' }, Array.from({ length: o.n || 0 }, (_, k) => h('i', { class: k < o.wetN ? 'on' : '' }))), o.wetN && o.prcp >= 0.1 ? h('div', { class: 'muted', style: 'font-size:11px' }, `예상 ${o.prcp.toFixed(1)}mm`) : null, x.snow >= 0.1 ? h('div', { class: 'wx-snow' }, App.ic('snow', 'xs'), `적설 ${x.snow.toFixed(1)}cm`) : null,
              h('div', { class: 'wx-conf c-' + (o.conf === '높음' ? 'hi' : o.conf === '보통' ? 'md' : 'lo') }, '신뢰도 ' + o.conf),
              h('div', { class: 'muted', style: 'font-size:11px;margin-top:4px' }, `기본예보 ${Math.round(x.tmax)}°/${Math.round(x.tmin)}° · ${x.prob ?? '-'}%`));
          }))));
        const G3 = (h('div', null,
          h('div', null,
            h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, '기온 · 강수량 흐름'), h('span', { class: 'row small muted' }, h('i', { class: 'lg lg-max' }), '최고', h('i', { class: 'lg lg-min' }), '최저', h('i', { class: 'lg lg-ly' }), '작년 최고', h('i', { class: 'lg lg-rain' }), '강수량')), h('div', { class: 'wx-chart-box' }, tempChart(p))),
            lastYearCard(p)),
          insightCard(p)));
        els.chart = G3.children[0].children[0]; els.lastyear = G3.children[0].children[1]; els.alerts = G3.children[1];
        finish();
      }).catch((e) => { console.error('[weather]', e); box.innerHTML = ''; box.appendChild(warnCard()); box.appendChild(h('div', { class: 'card' }, h('div', { class: 'empty' }, App.ic('cloud'), '날씨 정보를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'))); });
    },
  };
})();
