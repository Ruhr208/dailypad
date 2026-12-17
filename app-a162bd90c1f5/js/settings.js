/* 환경설정 (v1.1.2: 계정·보안, 테마 정리, 메뉴 구성, 구글 연동 통합) */
'use strict';
(() => {
  const { h, U } = App;
  let themeBox = null; // 'rec' | 'custom' | null

  const section = (title, desc, ...content) => h('div', { class: 'card', style: 'margin-bottom:18px' },
    h('div', { class: 'card-title' }, title), desc ? h('div', { class: 'muted small', style: 'margin:4px 0 14px;line-height:1.6' }, desc) : h('div', { style: 'height:12px' }), ...content);
  const optRow = (title, desc, ctl) => h('div', { class: 'opt-row' }, h('div', { class: 'grow' }, h('div', { style: 'font-weight:650' }, title), desc ? h('div', { class: 'muted small', style: 'margin-top:2px' }, desc) : null), ctl);
  const toggle = (on, fn) => h('button', { class: 'switch' + (on ? ' on' : ''), onclick: fn }, h('i'));
  const field = (label, ctl, hint) => h('div', { class: 'field' }, h('label', null, label), ctl, hint ? h('div', { class: 'muted small', style: 'margin-top:4px' }, hint) : null);
  const pwInput = (ph) => h('input', { class: 'input', type: 'password', autocomplete: 'off', placeholder: ph || '' });

  /* 비밀번호 묻기 (백업·계정 작업용) */
  App.askPassword = (title, desc, okText = '확인') => new Promise((res) => {
    const i = pwInput('로그인 비밀번호'); let val = null;
    const m = App.modal({
      title, width: 420,
      body: h('div', null, desc ? h('div', { class: 'muted', style: 'line-height:1.7;margin-bottom:12px;white-space:pre-line' }, desc) : null, i),
      foot: [h('button', { class: 'btn', onclick: () => m.close() }, '취소'), h('button', { class: 'btn primary', onclick: () => { val = i.value; m.close(); } }, okText)],
      onClose: () => res(val ? val : null),
    });
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { val = i.value; m.close(); } });
  });
  // 백업 복원: 암호화된 백업이면 비밀번호를 물어 다시 시도
  App.restoreFlow = async (fn) => {
    let r = await fn({});
    while (r && r.needPw) {
      const pw = await App.askPassword('백업 비밀번호', (r.error ? r.error + '\n' : '') + '이 백업 파일은 암호화되어 있습니다.\n백업을 만들 때 로그인했던 계정의 비밀번호를 입력해 주세요.', '복원');
      if (!pw) return null;
      r = await fn({ pw, again: true });
    }
    return r;
  };
  const applyRestored = (r) => {
    if (!r) return;
    if (r.ok) {
      App.db = App.migrate(r.db); App.applyTheme(); App.save(); App.renderNav(); App.render();
      if (r.keysRestored) { App.refreshGoogle().then(() => { App.render(); App.Sync && App.Sync.start(); }); App.toast('복원이 완료되었습니다. API 키·구글 연동·동기화 정보도 함께 복원했습니다.'); }
      else App.toast('복원이 완료되었습니다.');
    } else if (r.error) App.toast(r.error, 'err');
  };

  /* 복구 수단 입력 묶음 */
  const recoveryForm = () => {
    let type = 'question';
    const QS = ['처음 다닌 초등학교 이름은?', '어릴 적 살던 동네 이름은?', '가장 기억에 남는 선생님 성함은?', '처음 키운 반려동물 이름은?', '가장 좋아하는 음식은?', '어머니의 고향은?', '(직접 입력)'];
    const sel = h('select', { class: 'input' }, QS.map(q => h('option', null, q)));
    const own = h('input', { class: 'input', placeholder: '질문을 직접 적어 주세요', style: 'display:none;margin-top:6px' });
    sel.onchange = () => { own.style.display = sel.value === '(직접 입력)' ? '' : 'none'; };
    const ans = h('input', { class: 'input', autocomplete: 'off', placeholder: '답 (띄어쓰기·대소문자 구분 안 함)' });
    const pin = pwInput('숫자 6~8자리'), pin2 = pwInput('한 번 더');
    const qp = h('div', null, field('질문', h('div', null, sel, own)), field('답', ans));
    const pp = h('div', { style: 'display:none' }, h('div', { class: 'grid', style: 'grid-template-columns:1fr 1fr' }, field('PIN 번호', pin), field('PIN 확인', pin2)));
    const seg = h('div', { class: 'seg', style: 'margin-bottom:12px' });
    const set = (t) => { type = t; [...seg.children].forEach(b => b.classList.toggle('on', b.dataset.t === t)); qp.style.display = t === 'question' ? '' : 'none'; pp.style.display = t === 'pin' ? '' : 'none'; };
    [['question', '질문과 답'], ['pin', 'PIN 번호']].forEach(([t, l]) => seg.appendChild(h('button', { 'data-t': t, onclick: () => set(t) }, l)));
    set('question');
    const el = h('div', null, seg, qp, pp);
    el.value = () => {
      if (type === 'pin') { if (pin.value !== pin2.value) throw new Error('PIN 번호 확인이 일치하지 않습니다.'); return { type: 'pin', answer: pin.value.trim() }; }
      return { type: 'question', question: sel.value === '(직접 입력)' ? own.value.trim() : sel.value, answer: ans.value };
    };
    return el;
  };
  const busyBtn = async (btn, fn) => { btn.disabled = true; const t = btn.textContent; btn.textContent = '처리 중…'; try { await fn(); } finally { btn.disabled = false; btn.textContent = t; } };

  function changePw() {
    const a = pwInput(), b = pwInput('8자 이상, 영문·숫자·특수문자 중 2가지 이상'), c = pwInput();
    const btn = h('button', { class: 'btn primary', onclick: () => busyBtn(btn, async () => {
      if (b.value !== c.value) { App.toast('새 비밀번호 확인이 일치하지 않습니다.', 'err'); return; }
      const r = await window.api.auth.changePw({ oldPw: a.value, newPw: b.value });
      if (r.ok) { m.close(); App.toast('비밀번호가 변경되었습니다.'); } else App.toast(r.error, 'err');
    }) }, '변경');
    const m = App.modal({ title: '비밀번호 변경', width: 440, body: h('div', null, field('현재 비밀번호', a), field('새 비밀번호', b), field('새 비밀번호 확인', c)), foot: [h('button', { class: 'btn', onclick: () => m.close() }, '취소'), btn] });
  }
  function changeRecovery() {
    const pw = pwInput(); const rf = recoveryForm();
    const btn = h('button', { class: 'btn primary', onclick: () => busyBtn(btn, async () => {
      let rec; try { rec = rf.value(); } catch (e) { App.toast(e.message, 'err'); return; }
      const r = await window.api.auth.changeRecovery({ pw: pw.value, recovery: rec });
      if (r.ok) { m.close(); App.toast('비밀번호 찾기 방법이 변경되었습니다.'); } else App.toast(r.error, 'err');
    }) }, '변경');
    const m = App.modal({ title: '비밀번호 찾기 방법 변경', width: 480, body: h('div', null, field('현재 비밀번호', pw), rf), foot: [h('button', { class: 'btn', onclick: () => m.close() }, '취소'), btn] });
  }
  App.logout = async () => {
    if (!(await App.confirm('로그아웃할까요?\n입력한 내용은 저장되고 로그인 화면으로 돌아갑니다.', { ok: '로그아웃' }))) return;
    await App._saveNow(); App._dirty = false; await window.api.auth.logout();
  };
  async function deleteAccount() {
    if (!(await App.confirm(`'${App.account.id}' 계정과 이 계정의 모든 데이터(업무·일정·메모·예산·첨부파일)를 지울까요?\n지운 뒤에는 되돌릴 수 없습니다. 먼저 백업하세요.`, { danger: true, ok: '계정 삭제' }))) return;
    const pw = await App.askPassword('계정 삭제', '본인 확인을 위해 비밀번호를 입력해 주세요.', '삭제');
    if (!pw) return;
    App._dirty = false; clearTimeout(App._st);
    const r = await window.api.auth.remove({ pw });
    if (!r.ok) App.toast(r.error, 'err');
  }

  /* 좌측 메뉴 구성 편집 */
  function navEditor() {
    let order = App.navOrder();
    const list = h('div', { class: 'nav-ed' });
    let dragIdx = null;
    const move = (from, to) => { const [x] = order.splice(from, 1); order.splice(to, 0, x); draw(); };
    const blockEnd = (i) => { let j = i + 1; while (j < order.length && order[j][0] !== '#') j++; return j; };
    const draw = () => {
      list.innerHTML = '';
      order.forEach((x, i) => {
        const isG = x[0] === '#';
        const row = h('div', { class: 'ne-row' + (isG ? ' grp' : ''), draggable: 'true' });
        row.addEventListener('dragstart', (e) => { dragIdx = i; row.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); });
        row.addEventListener('dragend', () => { dragIdx = null; list.querySelectorAll('.drop-above,.drop-below').forEach(r => r.classList.remove('drop-above', 'drop-below')); row.classList.remove('dragging'); });
        row.addEventListener('dragover', (e) => { if (dragIdx == null) return; e.preventDefault(); const r = row.getBoundingClientRect(); const below = e.clientY > r.top + r.height / 2; row.classList.toggle('drop-below', below); row.classList.toggle('drop-above', !below); });
        row.addEventListener('dragleave', () => row.classList.remove('drop-above', 'drop-below'));
        row.addEventListener('drop', (e) => {
          e.preventDefault(); if (dragIdx == null) return;
          const r = row.getBoundingClientRect(); let to = i + (e.clientY > r.top + r.height / 2 ? 1 : 0);
          const from = dragIdx; dragIdx = null;
          if (order[from][0] === '#') { // 그룹은 소속 메뉴와 함께 이동
            const end = blockEnd(from); const blk = order.slice(from, end);
            if (to > from && to <= end) return draw();
            order.splice(from, blk.length); if (to > from) to -= blk.length;
            order.splice(to, 0, ...blk); draw(); return;
          }
          if (from < to) to--; if (from !== to) move(from, to); else draw();
        });
        if (isG) {
          const name = h('input', { class: 'input sm ne-gname', value: x.slice(1), onchange: (e) => { order[i] = '#' + (e.target.value.trim() || '그룹'); } });
          const empty = blockEnd(i) === i + 1;
          row.append(h('span', { class: 'ne-drag', html: App.icon('drag', 'sm') }), h('span', { class: 'ne-gtag' }, '그룹'), name,
            h('div', { class: 'grow' }),
            empty ? h('button', { class: 'btn ghost sm icon', title: '빈 그룹 삭제', html: App.icon('trash', 'sm'), onclick: () => { order.splice(i, 1); draw(); } }) : h('span', { class: 'muted small' }, `${blockEnd(i) - i - 1}개`));
        } else {
          const it = App.NAV_ITEMS[x];
          row.append(h('span', { class: 'ne-drag', html: App.icon('drag', 'sm') }), h('span', { class: 'ne-ic', html: App.icon(it.icon, 'sm') }), h('span', { class: 'ne-name' }, it.name), h('div', { class: 'grow' }),
            h('button', { class: 'btn ghost sm icon', title: '위로', html: App.icon('arrowUp', 'sm'), disabled: i === 0, onclick: () => move(i, i - 1) }),
            h('button', { class: 'btn ghost sm icon', title: '아래로', style: 'transform:rotate(180deg)', html: App.icon('arrowUp', 'sm'), disabled: i === order.length - 1, onclick: () => move(i, i + 1) }));
        }
        list.appendChild(row);
      });
    };
    draw();
    const m = App.modal({
      title: '좌측 메뉴 구성', width: 520,
      body: h('div', null,
        h('div', { class: 'muted small', style: 'line-height:1.7;margin-bottom:12px' }, '메뉴를 끌어다 놓아 순서와 그룹을 바꿀 수 있습니다. 그룹(업무·자료·도구…)을 끌면 그 안의 메뉴가 함께 움직이고, 그룹 이름은 눌러서 바꿀 수 있어요.'),
        list,
        h('button', { class: 'btn sm', style: 'margin-top:10px', onclick: () => { order.push('#새 그룹'); draw(); list.lastChild.scrollIntoView({ block: 'nearest' }); } }, App.ic('plus', 'sm'), '그룹 추가')),
      foot: [
        h('button', { class: 'btn', style: 'margin-right:auto', onclick: async () => { if (await App.confirm('메뉴 순서를 처음 상태로 되돌릴까요?', { ok: '초기화' })) { order = App.NAV_DEFAULT.slice(); draw(); } } }, '기본값으로'),
        h('button', { class: 'btn', onclick: () => m.close() }, '취소'),
        h('button', { class: 'btn primary', onclick: () => { App.db.settings.navOrder = order.slice(); App.save(); App.renderNav(); m.close(); App.render(); App.toast('메뉴 구성이 저장되었습니다.'); } }, '저장')],
    });
  }

  /* 구글 연동 */
  App.google = { loggedIn: false };
  App.refreshGoogle = async () => { try { App.google = await window.api.googleStatus(); } catch (e) { App.google = { loggedIn: false }; } try { App.gcfg = window.api.googleConfig ? await window.api.googleConfig() : {}; } catch (e) { App.gcfg = {}; } };
  /* 동기화 (v3.0.0) */
  function syncSection(s) {
    const SY = App.Sync; const c = SY.cfg(); const g = App.google;
    const sec = section('PC ↔ 모바일 동기화', '구글 드라이브의 앱 전용 숨김 공간에 암호화된 동기화 파일을 두고, PC·모바일 어디서 입력해도 서로 반영되게 합니다. 드라이브 파일의 수정 시각(버전)을 먼저 확인해서 바뀐 경우에만 내려받고, 양쪽에서 고친 내용은 항목별로 합칩니다.');
    if (!g.loggedIn) { sec.appendChild(h('div', { class: 'sync-note' }, App.ic('info', 'sm'), h('span', null, App.isMobile ? '위의 [PC와 연결 (QR 촬영)]을 누르면 로그인과 동기화가 한 번에 됩니다.' : '위에서 [Google로 로그인]을 누르면 동기화가 바로 켜집니다.'))); return sec; }
    const info = h('div', { class: 'sync-info' }, '불러오는 중…');
    SY.state().then(st => {
      info.innerHTML = '';
      const row = (k, v) => h('div', { class: 'sync-kv' }, h('span', null, k), h('b', null, v));
      info.append(
        row('상태', c.enabled ? (SY.status === 'error' ? '오류 — ' + SY.message : SY.status === 'needkey' ? '동기화 비밀번호 필요' : SY.message || '켜짐') : '꺼짐'),
        row('마지막 동기화', st.lastSyncAt ? new Date(st.lastSyncAt).toLocaleString('ko-KR') + ` (${SY.rel(st.lastSyncAt)})` : '없음'),
        row('드라이브 파일 수정 시각', st.remoteModified ? new Date(st.remoteModified).toLocaleString('ko-KR') : '-'),
        row('동기화 버전', st.rev ? 'r' + st.rev : '-'));
      if ((st.conflicts || []).length) info.appendChild(h('details', { class: 'sync-conf' }, h('summary', null, `양쪽에서 같은 항목을 고친 기록 ${st.conflicts.length}건 (나중에 고친 쪽으로 맞춤)`),
        h('ul', null, st.conflicts.map(x => h('li', null, new Date(x.at).toLocaleString('ko-KR') + ' · ' + x.paths.slice(0, 5).join(', ') + (x.paths.length > 5 ? ` 외 ${x.paths.length - 5}곳` : ''))))));
    });
    sec.appendChild(h('div', { class: 'opt-row' }, h('div', { class: 'grow' }, h('div', { style: 'font-weight:650' }, '동기화 사용'), h('div', { class: 'muted small', style: 'margin-top:2px' }, '처음 켤 때 Daily Pad 비밀번호를 한 번 입력합니다(동기화 파일 암호화용). 모바일 앱에서도 같은 비밀번호로 엽니다.')),
      toggle(!!c.enabled, async () => { if (c.enabled) { await SY.disable(false); App.render(); } else { await SY.setup(); App.render(); } })));
    if (!c.enabled) {
      if (App.isMobile) sec.appendChild(h('div', { class: 'row wrap', style: 'gap:8px;margin-top:8px' }, h('button', { class: 'btn primary', onclick: () => SY.scanAndPair() }, App.ic('qr', 'sm'), 'PC와 연결 (QR 촬영)'), h('span', { class: 'muted small' }, '또는 위 스위치를 켜고 PC에서 쓰는 비밀번호 입력')));
      return sec;
    }
    sec.appendChild(info);
    const sel = h('select', { class: 'input sm', style: 'width:auto', onchange: (e) => { c.interval = +e.target.value; App.save(); SY.start(); } },
      [[0, '자동 안 함 (버튼으로만)'], [5, '5분마다'], [10, '10분마다'], [30, '30분마다'], [60, '1시간마다']].map(([v, t]) => h('option', { value: String(v), selected: +c.interval === v ? 'selected' : null }, t)));
    sec.appendChild(h('div', { class: 'opt-row' }, h('div', { class: 'grow' }, h('div', { style: 'font-weight:650' }, '자동 확인 주기'), h('div', { class: 'muted small', style: 'margin-top:2px' }, '드라이브 파일의 버전만 확인하므로 데이터 사용량이 거의 없습니다. 프로그램을 켤 때·창으로 돌아올 때도 확인합니다.')), sel));
    sec.appendChild(h('div', { class: 'opt-row' }, h('div', { class: 'grow' }, h('div', { style: 'font-weight:650' }, '고치면 1분 뒤 자동으로 올리기'), h('div', { class: 'muted small', style: 'margin-top:2px' }, '입력 후 1분 동안 더 고치지 않으면 드라이브에 올립니다. 창을 내리거나 다른 앱으로 갈 때도 바로 올립니다.')),
      toggle(c.pushOnEdit !== false, () => { c.pushOnEdit = c.pushOnEdit === false; App.save(); App.render(); })));
    sec.appendChild(h('div', { class: 'opt-row' }, h('div', { class: 'grow' }, h('div', { style: 'font-weight:650' }, '화면 설정도 동기화'), h('div', { class: 'muted small', style: 'margin-top:2px' }, '테마·직접 만든 색·내장 배경 사진, 좌측 메뉴 구성, 캘린더 표시 옵션, 날씨 지역, 학사일정 주소, AI 모델 선택을 PC·휴대폰 모두 같게 맞춥니다. (대시보드 레이아웃·표 열 너비·내 사진 배경은 기기마다 따로)')),
      toggle(c.shareUi !== false, () => { c.shareUi = c.shareUi === false; App.save(); App.render(); if (c.shareUi) SY.run({ reason: 'manual' }); })));
    sec.appendChild(h('div', { class: 'opt-row' }, h('div', { class: 'grow' }, h('div', { style: 'font-weight:650' }, 'AI·기상청 키도 동기화'), h('div', { class: 'muted small', style: 'margin-top:2px' }, 'ChatGPT·Gemini·Claude API 키와 기상청 인증키를 다른 기기에도 넘겨, 휴대폰에서 다시 입력하지 않아도 됩니다. 키는 동기화 파일 안에서 암호화됩니다. 키를 넘기고 싶은 기기마다 켜 주세요.')),
      toggle(!!c.syncKeys, () => { c.syncKeys = !c.syncKeys; App.save(); App.render(); if (c.syncKeys) SY.run({ reason: 'manual' }); })));
    sec.appendChild(h('div', { class: 'opt-row' }, h('div', { class: 'grow' }, h('div', { style: 'font-weight:650' }, '구글 캘린더 자동 가져오기'), h('div', { class: 'muted small', style: 'margin-top:2px' }, '동기화할 때(최대 1시간에 한 번) 지난달~6개월 뒤 구글 캘린더 일정을 통합 캘린더 \'구글\' 분류로 맞춥니다.')),
      toggle(!!c.gcal, async () => { if (!c.gcal && !(await App.ensureCalendar())) return; c.gcal = !c.gcal; App.save(); App.render(); if (c.gcal) SY.run({ reason: 'manual' }); })));
    sec.appendChild(h('div', { class: 'row wrap', style: 'gap:8px;margin-top:12px' },
      h('button', { class: 'btn primary', onclick: async (e) => { e.currentTarget.disabled = true; await (SY.status === 'needkey' ? SY.unlock() : SY.run({ reason: 'manual' })); App.render(); } }, App.ic('refresh', 'sm'), '지금 동기화'),
      App.isMobile ? null : h('button', { class: 'btn', onclick: () => SY.showPairQR() }, App.ic('phone', 'sm'), '휴대폰 연결 (QR)'),
      h('button', { class: 'btn', onclick: async () => { if (await SY.unlock()) App.render(); } }, App.ic('lock', 'sm'), '동기화 비밀번호 다시 입력'),
      h('button', { class: 'btn', onclick: async () => { if (await App.confirm('이 기기의 동기화를 끄고 연결 정보를 지울까요?\n(이 기기와 드라이브의 데이터는 그대로 남습니다)', { ok: '연결 해제' })) { await SY.disable(true); App.render(); } } }, App.ic('x', 'sm'), '이 기기 연결 해제')));
    return sec;
  }

  // 구글 로그인 공통: 성공하면 동기화를 바로 켬 (v3.1.0)
  App.ANDROID_SHA1 = window.DP_SHA1 || 'E1:B2:92:94:29:6E:A9:65:02:49:57:1C:9F:10:0D:AE:70:37:6B:38';
  App.googleSignIn = async (opts = {}, btn) => {
    if (btn) { btn.disabled = true; btn.dataset.t = btn.textContent; }
    if (btn && btn.lastChild) btn.lastChild.textContent = '브라우저에서 로그인해 주세요…';
    const r = await window.api.googleLogin(opts);
    if (btn) { btn.disabled = false; if (btn.lastChild) btn.lastChild.textContent = btn.dataset.t; }
    if (!r || !r.ok) { App.toast((r && r.error) || '로그인에 실패했습니다.', 'err'); return false; }
    await App.refreshGoogle(); App.render();
    if (opts.calendar) { App.toast('구글 캘린더 권한을 허용했습니다.'); return true; }
    App.toast(r.unlock ? '구글 계정을 연결했습니다. 이제 로그인 창에서 [Google로 로그인]도 쓸 수 있습니다.' : '구글 계정으로 로그인했습니다.');
    if (!App.Sync.cfg().enabled) { await App.Sync.setup(); App.render(); }
    return true;
  };
  App.ensureCalendar = async () => {
    if (App.google && App.google.calendar) return true;
    if (!(await App.confirm('구글 캘린더 일정을 읽으려면 권한을 한 번 더 허용해야 합니다.\n\n브라우저에서 "확인되지 않은 앱" 안내가 나오면 [고급] → [Daily Pad(으)로 이동]을 눌러 주세요. (내부용 앱이라 구글 심사를 받지 않아 나오는 안내입니다)', { ok: '권한 허용하기' }))) return false;
    return App.googleSignIn({ calendar: true });
  };
  const copyBtn = (t) => h('button', { class: 'btn sm', onclick: () => { window.api.clipWrite(t); App.toast('복사했습니다.'); } }, App.ic('copy', 'sm'), '복사');
  const ext = (url, text) => h('a', { class: 'link', onclick: () => window.api.openExternal(url) }, text);

  // 모바일 앱: QR로 PC와 연결 (클라이언트 ID·암호 열쇠를 QR로 받음)
  function mobileGoogleSection(s) {
    const cid = h('input', { class: 'input', value: s.googleClientId || '', placeholder: '000000000000-xxxxxxxx.apps.googleusercontent.com' });
    const manual = h('button', { class: 'btn', onclick: (e) => { s.googleClientId = cid.value.trim(); App.save(); if (!s.googleClientId) { App.toast('안드로이드 클라이언트 ID를 입력해 주세요.', 'info'); return; } App.googleSignIn({ clientId: s.googleClientId }, e.currentTarget); } }, App.ic('google'), h('span', null, 'Google 계정으로 로그인'));
    return section('PC와 연결', 'PC의 Daily Pad와 같은 내용을 이 휴대폰에서 보고 입력할 수 있습니다.',
      h('div', { class: 'pair-hero' },
        h('div', { class: 'pair-ic', html: App.icon('qr') }),
        h('ol', { class: 'pair-steps' },
          h('li', null, 'PC에서 ', h('b', null, '환경설정 › PC ↔ 모바일 동기화 › [휴대폰 연결 (QR)]'), '을 누릅니다.'),
          h('li', null, '아래 버튼을 눌러 PC 화면의 QR을 찍습니다.'),
          h('li', null, 'PC와 같은 구글 계정을 고르면 끝입니다.')),
        h('button', { class: 'btn primary lg', onclick: () => App.Sync.scanAndPair() }, App.ic('qr'), h('span', null, 'PC와 연결 (QR 촬영)'))),
      h('details', { class: 'gg-guide' }, h('summary', null, 'QR 없이 직접 연결 (고급)'),
        h('div', { class: 'row wrap', style: 'gap:8px;margin:6px 0 10px' }, h('button', { class: 'btn sm', onclick: () => App.importTeamCfg() }, App.ic('upload', 'sm'), '연동설정 파일 불러오기'), h('span', { class: 'muted small' }, '받은 연동설정.dpcfg')),
        field('안드로이드 클라이언트 ID', cid, '안드로이드용 클라이언트 ID'), manual,
        h('div', { class: 'muted small', style: 'margin-top:8px' }, '로그인 후 아래 [PC ↔ 모바일 동기화]를 켜고 PC에서 쓰는 Daily Pad 비밀번호를 입력합니다.')));
  }

  // 연동설정 파일(.dpcfg) 불러오기 — 연동설정 파일 (v3.1.1)
  App.importTeamCfgText = async (text) => {
    let cfg; try { cfg = await App.TeamCfg.decode(text); } catch (e) { App.toast(e.message, 'err'); return false; }
    const r = await window.api.googleConfigImport(cfg);
    if (!r || !r.ok) { App.toast((r && r.error) || '불러오지 못했습니다.', 'err'); return false; }
    if (App.isMobile && cfg.android.clientId) { App.db.settings.googleClientId = cfg.android.clientId; App.save(); }
    await App.refreshGoogle(); if (App.Update) await App.Update.refreshInfo(); App.render();
    App.toast(`연동설정 파일${cfg.name ? ` '${cfg.name}'` : ''}을 불러왔습니다. 이제 [Google로 로그인]을 누르세요.`);
    return true;
  };
  App.importTeamCfg = async () => {
    const r = await window.api.pickRead({ filters: [{ name: 'Daily Pad 연동 설정', extensions: ['dpcfg', 'txt', 'json'] }] });
    if (!r || !r.ok) return false;
    const bytes = Uint8Array.from(atob(r.base64), c => c.charCodeAt(0));
    return App.importTeamCfgText(new TextDecoder().decode(bytes));
  };
  // 창에 .dpcfg 파일을 끌어다 놓아도 불러옴
  window.addEventListener('drop', (e) => {
    const f = e.dataTransfer && [...(e.dataTransfer.files || [])].find(x => /\.dpcfg$/i.test(x.name));
    if (!f) return;
    e.preventDefault(); e.stopPropagation();
    f.text().then(t => App.importTeamCfgText(t));
  }, true);
  window.addEventListener('dragover', (e) => { if (e.dataTransfer && [...(e.dataTransfer.items || [])].some(i => i.kind === 'file')) e.preventDefault(); });
  const teamRow = () => {
    const gc = App.gcfg || {};
    return h('div', { class: 'team-row' }, App.ic('users', 'sm'),
      h('span', { class: 'grow' }, gc.ok ? h('span', null, '연동 설정: ', h('b', null, gc.name || '불러옴'), gc.source === 'file' ? h('span', { class: 'muted' }, ' (프로그램 폴더의 google-config.json)') : null) : h('span', { class: 'muted' }, '연동설정 파일 없음')),
      h('button', { class: 'btn sm', onclick: () => App.importTeamCfg() }, App.ic('upload', 'sm'), gc.ok ? '다시 불러오기' : '설정 파일 불러오기'),
      gc.ok && gc.source !== 'file' ? h('button', { class: 'btn sm', onclick: async () => { if (!(await App.confirm('불러온 연동 설정을 이 계정에서 지울까요?\n(구글 연동은 그대로 유지됩니다)', { ok: '지우기' }))) return; await window.api.googleConfigClear(); await App.refreshGoogle(); App.render(); } }, '지우기') : null);
  };

  // v3.3.0 로그인 창의 [Google로 로그인] 상태
  const unlockRow = (g) => h('div', { class: 'team-row' }, App.ic('lock', 'sm'),
    h('span', { class: 'grow' }, '로그인 창에서 구글로 로그인: ', g.unlock ? h('b', { style: 'color:var(--ok)' }, '사용 가능') : h('span', { class: 'muted' }, '준비 안 됨')),
    g.unlock ? null : h('button', { class: 'btn sm', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; const r = await window.api.googleUnlockEnsure(); b.disabled = false; if (r && r.ok) { await App.refreshGoogle(); App.render(); App.toast('이제 로그인 창에서 [Google로 로그인]을 쓸 수 있습니다.'); } else App.toast((r && r.error) || '인터넷 연결을 확인한 뒤 다시 눌러 주세요.', 'err'); } }, '지금 켜기'));
  // 구글 드라이브에 남은 기록 지우기 안내 (프로그램은 드라이브를 관리하지 않음)
  const driveGuide = () => h('details', { class: 'gg-guide', style: 'margin-top:10px' }, h('summary', null, '구글 드라이브에 남은 기록 지우기'),
    h('div', { class: 'muted small', style: 'line-height:1.7;margin-top:6px' },
      'Daily Pad는 동기화 파일·드라이브 백업·로그인용 보조 키를 내 구글 드라이브의 숨김 공간에 둡니다. 내 드라이브 목록에는 보이지 않습니다.', h('br'),
      '모두 지우려면 구글 드라이브 ', h('b', null, '설정 › 앱 관리 › Daily Pad › [옵션] › [숨겨진 앱 데이터 삭제]'), '를 누르세요.', h('br'),
      '지워도 이 기기의 데이터는 남고, 동기화와 로그인 창의 구글 로그인만 꺼집니다.'),
    h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn sm', onclick: () => window.api.openExternal('https://drive.google.com/drive/settings') }, App.ic('link', 'sm'), '구글 드라이브 설정 열기')));

  function googleSection(s) {
    const g = App.google;
    const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } finally { btn.disabled = false; } };
    if (g.loggedIn) {
      const p = g.profile || {};
      const calFrom = h('input', { class: 'input sm', type: 'date', value: U.ymd(new Date(new Date().getFullYear(), new Date().getMonth(), 1)), style: 'width:150px' });
      const calTo = h('input', { class: 'input sm', type: 'date', value: U.ymd(new Date(new Date().getFullYear(), new Date().getMonth() + 3, 0)), style: 'width:150px' });
      return section('구글 연동', App.isMobile ? '구글 캘린더 가져오기와 PC ↔ 모바일 동기화를 쓸 수 있습니다. 연동 정보는 이 휴대폰의 암호화된 보관소에만 저장됩니다.' : '구글 드라이브 백업과 구글 캘린더 가져오기를 쓸 수 있습니다. 연동 정보는 이 계정의 암호화된 보관소에만 저장됩니다.',
        h('div', { class: 'row', style: 'gap:14px;margin-bottom:16px' },
          p.picture ? h('img', { src: p.picture, style: 'width:46px;height:46px;border-radius:50%' }) : h('div', { class: 'tile-ic', style: 'background:var(--accent);width:46px;height:46px;border-radius:50%', html: App.icon('user') }),
          h('div', { class: 'grow' }, h('div', { style: 'font-size:16px;font-weight:800' }, p.name || '구글 사용자'), h('div', { class: 'muted small' }, p.email || ''), h('div', { class: 'small', style: 'color:var(--ok);margin-top:2px' }, '● 연동됨')),
          h('button', { class: 'btn', onclick: async () => { if (await App.confirm('구글 연동을 해제할까요?\n\n· 프로그램에 저장된 데이터는 그대로 유지됩니다.\n· 로그인 창의 [Google로 로그인]도 꺼집니다. (아이디·비밀번호 로그인은 그대로)\n· 드라이브에 남은 동기화·백업 기록까지 지우려면 아래 [구글 드라이브에 남은 기록 지우기] 안내를 따라 주세요.', { ok: '연동 해제' })) { await window.api.googleLogout(); await App.refreshGoogle(); App.render(); App.toast('연동이 해제되었습니다.'); } } }, App.ic('logout', 'sm'), '연동 해제')),
        h('div', { class: 'grid', style: 'grid-template-columns:1fr 1fr' },
          App.isMobile ? h('div', { class: 'calc-result' }, h('b', null, '드라이브 백업·복원'), h('div', { class: 'muted small', style: 'margin:6px 0 12px;line-height:1.6' }, '휴대폰에서는 백업 파일 대신 아래 [PC ↔ 모바일 동기화]로 PC와 같은 내용을 주고받습니다. 동기화를 켜고 [드라이브 내용으로 시작]을 고르면 PC 데이터가 들어옵니다.'),
            h('button', { class: 'btn primary sm', onclick: () => { const el = [...document.querySelectorAll('#page .sync-info, #page .sync-note, #page h2, #page h3')].find(e => /동기화/.test(e.textContent)); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, App.ic('refresh', 'sm'), '동기화 설정으로 이동')) :
          h('div', { class: 'calc-result' }, h('b', null, '구글 드라이브 백업'), h('div', { class: 'muted small', style: 'margin:6px 0 12px;line-height:1.6' }, '모든 데이터를 비밀번호로 암호화해 내 드라이브의 앱 전용 공간에 저장합니다.'),
            h('div', { class: 'row' },
              h('button', { class: 'btn primary sm', onclick: (e) => busy(e.currentTarget, async () => { const pw = await App.askPassword('드라이브에 백업', '백업은 지금 계정의 비밀번호로 암호화됩니다.'); if (!pw) return; await App._saveNow(); const r = await window.api.googleDriveBackup({ pw, includeKeys: s.backupKeys !== false }); r.ok ? App.toast('드라이브 백업이 완료되었습니다.') : App.toast(r.error, 'err'); }) }, App.ic('upload', 'sm'), '드라이브에 백업'),
              h('button', { class: 'btn sm', onclick: (e) => busy(e.currentTarget, async () => { if (!(await App.confirm('드라이브의 백업으로 현재 내용을 바꿀까요?\n(현재 내용은 자동 보관됩니다)', { ok: '복원' }))) return; applyRestored(await App.restoreFlow((o) => window.api.googleDriveRestore(o))); }) }, App.ic('download', 'sm'), '드라이브에서 복원'))),
          h('div', { class: 'calc-result' }, h('b', null, '구글 캘린더 가져오기'), h('div', { class: 'muted small', style: 'margin:6px 0 12px;line-height:1.6' }, '기본 캘린더의 일정을 통합 캘린더에 \'구글\' 분류로 넣습니다.'),
            !g.calendar ? h('button', { class: 'btn primary sm', onclick: () => App.ensureCalendar() }, App.ic('calendar', 'sm'), '캘린더 권한 허용') :
            h('div', { class: 'row wrap' }, calFrom, h('span', null, '~'), calTo,
              h('button', { class: 'btn primary sm', onclick: (e) => busy(e.currentTarget, async () => {
                const r = await window.api.googleCalendar({ timeMin: new Date(calFrom.value + 'T00:00:00').toISOString(), timeMax: new Date(calTo.value + 'T23:59:59').toISOString() });
                if (!r.ok) { if (r.needScope) { App.ensureCalendar(); return; } App.toast(r.error, 'err'); return; }
                App.db.events = App.db.events.filter(ev => !(ev.source === 'google' && ev.start >= calFrom.value && ev.start <= calTo.value));
                r.items.forEach(it => App.db.events.push({ id: 'g_' + it.id, gid: it.id, title: it.title, start: it.start, end: it.end && it.end >= it.start ? it.end : it.start, detail: it.detail, cat: 'google', source: 'google' }));
                App.save(); App.toast(`${r.items.length}건의 일정을 가져왔습니다.`);
              }) }, '가져오기')))),
        teamRow(), unlockRow(g), driveGuide());
    }
    if (App.isMobile) return mobileGoogleSection(s);
    const gc = App.gcfg || {};
    if (gc.ok) {
      const btn = h('button', { class: 'btn primary lg', onclick: (e) => App.googleSignIn({}, e.currentTarget) }, App.ic('google'), h('span', null, 'Google로 로그인'));
      return section('구글 연동', '구글 계정으로 로그인하면 PC ↔ 모바일 동기화가 바로 켜집니다. 데이터는 내 구글 드라이브의 앱 전용 숨김 공간에 암호화되어 저장됩니다.',
        h('div', { class: 'gl-hero' }, btn, h('div', { class: 'muted small' }, '브라우저가 열리면 구글 계정을 고르고 [계속]을 누르면 됩니다.')),
        teamRow());
    }
    const cid = h('input', { class: 'input', value: s.googleClientId || '', placeholder: '000000000000-xxxxxxxx.apps.googleusercontent.com' });
    const csec = h('input', { class: 'input', value: s.googleClientSecret || '', placeholder: 'GOCSPX-…', type: 'password' });
    const loginBtn = h('button', { class: 'btn', onclick: (e) => {
      s.googleClientId = cid.value.trim(); s.googleClientSecret = csec.value.trim(); App.save();
      if (!s.googleClientId) { App.toast('먼저 클라이언트 ID를 입력해 주세요.', 'info'); cid.focus(); return; }
      App.googleSignIn({ clientId: s.googleClientId, clientSecret: s.googleClientSecret }, e.currentTarget);
    } }, App.ic('google'), h('span', null, 'Google로 로그인'));
    return section('구글 연동', '연동설정 파일(연동설정.dpcfg)을 불러오면 [Google로 로그인] 버튼 하나로 PC ↔ 모바일 동기화까지 켜집니다. 연동하지 않아도 다른 기능은 모두 쓸 수 있습니다.',
      h('div', { class: 'gl-hero' },
        h('button', { class: 'btn primary lg', onclick: () => App.importTeamCfg() }, App.ic('upload'), h('span', null, '연동설정 파일 불러오기')),
        h('div', { class: 'muted small' }, '파일을 이 창에 끌어다 놓아도 됩니다.')),
      h('details', { class: 'gg-guide' }, h('summary', null, '설정 파일 없이 직접 입력 (고급)'),
        h('div', { class: 'grid', style: 'grid-template-columns:1fr 1fr;margin-top:8px' }, field('클라이언트 ID', cid), field('클라이언트 보안 비밀번호', csec)),
        h('div', { class: 'row', style: 'margin-top:4px' }, loginBtn)));
  }


  /* ───── 배경 사진 설정 (v2.2.1: 감성 사진 갤러리 + 내 사진, 그라데이션은 색상 테마로 이동) ───── */
  function bgSection(s) {
    const B = App.Bg; B.migrate();
    const cfg = s.bgPhoto;
    const sec = section('배경 사진', '밤하늘·비 오는 창가 같은 감성 사진을 배경으로 쓸 수 있습니다. 글자가 많은 화면도 읽기 좋도록 사진 위에 막을 덮고, 카드·표는 또렷하게 유지합니다. (그라데이션 배경은 [색상 테마 → 직접 만들기]에서 만들 수 있어요.)');
    const ensure = () => { if (!s.bgPhoto) s.bgPhoto = { enabled: true, kind: 'image', image: 'milkyway', dark: true, scope: { login: false, side: true, banner: true, full: false }, blur: 6, dim: 45, autoText: true, glass: false }; return s.bgPhoto; };
    const on = cfg && cfg.enabled;
    sec.appendChild(h('div', { class: 'opt-row' }, h('div', { class: 'grow' }, h('div', { style: 'font-weight:650' }, '배경 사진 사용'), h('div', { class: 'muted small', style: 'margin-top:2px' }, '끄면 테마 색(또는 직접 만든 그라데이션)만 사용합니다.')),
      toggle(!!on, () => { if (on) { B.clear(); } else { ensure(); App.save(); B.apply(); } App.render(); })));
    if (!on) return sec;
    const c = ensure();
    const redraw = () => { App.save(); B.apply(); App.render(); };
    const syncLogin = async () => {
      if (!c.scope.login) return window.api.bgSetLogin({ dataUrl: '' });
      if (c.kind === 'image') { try { await window.api.bgSetLogin({ dataUrl: await B.assetDataUrl(c.image) }); } catch (e) { } }
      else if (B._url) await window.api.bgSetLogin({ dataUrl: B._url });
    };
    // 미리보기 (선택한 사진 + 실제 화면 느낌)
    const curImg = () => c.kind === 'image' ? B.imgUrl(c.image) : (B._url || '');
    const prev = h('div', { class: 'bg-prev big' + (c.dark ? ' dark' : '') },
      h('div', { class: 'bg-prev-img' }),
      h('div', { class: 'bg-prev-side' }, h('div', { class: 'bpx-logo' }), h('i'), h('i'), h('i', { class: 'on' }), h('i'), h('i')),
      h('div', { class: 'bg-prev-main' }, h('div', { class: 'bg-prev-title' }, '대시보드'), h('div', { class: 'bg-prev-card' }, '카드·표는 이렇게 또렷하게 보입니다'), h('div', { class: 'bg-prev-card sm' }, '오늘 할 일 3건')),
      h('button', { class: 'btn sm bg-prev-zoom', title: '원본 크기로 보기', onclick: () => { const u = curImg(); if (u) App.lightbox(u, c.kind === 'image' ? (B.image(c.image) || {}).name : '내 사진'); } }, App.ic('search', 'sm'), '크게 보기'));
    const setPrev = () => { const u = curImg(); const im = prev.querySelector('.bg-prev-img'); im.style.backgroundImage = u ? `url("${u}")` : 'none'; im.style.filter = `blur(${Math.min(c.blur ?? 6, 20) / 3}px)`; prev.style.setProperty('--pd', (c.dim ?? 45) / 100); };
    if (c.kind === 'photo') B.loadPhoto().then(setPrev); else setPrev();
    // 갤러리
    const tiles = h('div', { class: 'bg-gallery' });
    B.IMAGES.forEach(im => tiles.appendChild(h('div', { class: 'bg-shot' + (c.kind === 'image' && c.image === im.id ? ' on' : ''), title: im.name + ' — 누르면 적용',
      onclick: async () => { c.kind = 'image'; c.image = im.id; c.dark = im.dark; c.color = null; await syncLogin(); redraw(); } },
      h('img', { src: B.thumbUrl(im.id), alt: im.name, loading: 'lazy', draggable: 'false' }),
      h('span', { class: 'bg-shot-name' }, im.name),
      h('button', { class: 'bg-shot-zoom', title: '크게 보기', html: App.icon('search', 'xs'), onclick: (e) => { e.stopPropagation(); App.lightbox(B.imgUrl(im.id), im.name); } }))));
    const fileIn = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: async (e) => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try { const sh = await B.shrink(f, 2560, 0.86); const an = await B.analyze(sh.dataUrl); c.dark = an.dark; c.color = an.color; c.mime = 'image/jpeg'; await B.savePhoto(sh.dataUrl, c.mime, c.scope.login); c.kind = 'photo'; redraw(); App.toast('배경 사진이 적용되었습니다.'); }
      catch (err) { App.toast('사진을 불러오지 못했습니다.', 'err'); }
    } });
    tiles.appendChild(h('div', { class: 'bg-shot upload' + (c.kind === 'photo' ? ' on' : ''), onclick: () => fileIn.click() }, App.ic('image'), h('span', null, c.kind === 'photo' ? '내 사진 바꾸기' : '내 사진 넣기')));
    sec.appendChild(h('div', { class: 'bg-pick' },
      h('div', { class: 'grow', style: 'min-width:0' }, h('div', { class: 'muted small', style: 'margin-bottom:8px' }, '사진을 누르면 바로 적용되고, 오른쪽에서 실제 화면처럼 미리 볼 수 있습니다. 🔍로 원본을 크게 볼 수 있어요.'), tiles, fileIn),
      h('div', { class: 'bg-pick-prev' }, h('div', { class: 'muted small', style: 'margin-bottom:8px' }, '미리보기 · ' + (c.kind === 'image' ? (B.image(c.image) || {}).name : '내 사진')), prev)));
    // 적용 범위
    const SC = [['login', '로그인 화면'], ['side', '왼쪽 메뉴'], ['banner', '대시보드 상단'], ['full', '전체 배경']];
    const scope = h('div', { class: 'bg-scope' }, SC.map(([k, label]) => h('label', { class: (c.scope[k] ? 'on' : '') },
      h('input', { type: 'checkbox', checked: !!c.scope[k], onchange: async (e) => { c.scope[k] = e.target.checked; if (k === 'login') await syncLogin(); redraw(); } }), label)));
    sec.appendChild(h('div', { class: 'bg-opts' },
      h('div', null, h('div', { style: 'font-weight:650;margin-bottom:8px' }, '적용 범위'), scope,
        c.scope.login && c.kind === 'photo' ? h('div', { class: 'muted small', style: 'margin-top:6px' }, '※ 로그인 화면 배경은 로그인 전에 보여야 해서 이 PC에 암호화 없이 저장됩니다.') : null),
      h('div', { class: 'bg-slider' }, h('label', null, '흐리게'), h('input', { type: 'range', min: '0', max: '20', value: String(c.blur ?? 6), oninput: (e) => { c.blur = +e.target.value; e.target.nextSibling.textContent = c.blur + 'px'; document.documentElement.style.setProperty('--bg-blur', c.blur + 'px'); setPrev(); App.save(); }, onchange: () => B.apply() }), h('span', { class: 'val' }, (c.blur ?? 6) + 'px')),
      h('div', { class: 'bg-slider' }, h('label', null, '막 투명도'), h('input', { type: 'range', min: '0', max: '85', value: String(c.dim ?? 45), oninput: (e) => { c.dim = +e.target.value; e.target.nextSibling.textContent = c.dim + '%'; document.documentElement.style.setProperty('--bg-dim', c.dim / 100); setPrev(); App.save(); }, onchange: () => B.apply() }), h('span', { class: 'val' }, (c.dim ?? 45) + '%')),
      h('div', { class: 'opt-row', style: 'padding:0' }, h('div', { class: 'grow' }, h('div', { style: 'font-weight:650' }, '글자색 자동'), h('div', { class: 'muted small' }, '사진이 어두우면 밝은 글씨로 바꿉니다.')), toggle(c.autoText !== false, () => { c.autoText = c.autoText === false; redraw(); })),
      h('div', { class: 'opt-row', style: 'padding:0' }, h('div', { class: 'grow' }, h('div', { style: 'font-weight:650' }, '반투명 카드(글래스)'), h('div', { class: 'muted small' }, '전체 배경일 때 카드를 살짝 비치게 합니다.')), toggle(!!c.glass, () => { c.glass = !c.glass; redraw(); })),
      c.kind === 'photo' && c.color ? h('button', { class: 'btn', onclick: () => { s.customTheme = s.customTheme || {}; s.customTheme.acc = c.color; s.customTheme.side = c.dark ? c.color : (s.customTheme.side || '#13284a'); s.theme = 'custom'; App.applyTheme(); App.save(); App.render(); App.toast('사진 색을 테마에 반영했습니다.'); } }, App.ic('sparkle', 'sm'), '사진에서 색 뽑아 테마에 적용') : null));
    return sec;
  }

  /* ───── 그라데이션 편집기 (색상 테마 → 직접 만들기, v2.2.1) ───── */
  function gradEditor(s) {
    const B = App.Bg; const ct = s.customTheme;
    const g = ct.grad = ct.grad || Object.assign(B.gradDefault(), { on: false });
    g.scope = g.scope || { side: true, banner: true, full: false };
    const photoOn = s.bgPhoto && s.bgPhoto.enabled;
    const live = U.debounce(() => { App.save(); B.apply(); }, 120);
    const bar = h('div', { class: 'gr-bar' }); const prevBox = h('div', { class: 'gr-prev' });
    const paint = () => { const css = B.gradCss(g); bar.style.background = `linear-gradient(90deg, ${[...g.stops].sort((a, b) => a.p - b.p).map(x => `${x.c} ${x.p}%`).join(', ')})`; prevBox.style.background = css; prevBox.classList.toggle('dark', B.gradDark(g)); };
    const toCustom = () => { if (s.theme !== 'custom') { const t = App.THEMES.find(x => x.id === s.theme); const src = t && (t.gen || t.prev); if (src) Object.assign(ct, { side: src.side, bg: src.bg, acc: src.acc, card: src.card }); s.theme = 'custom'; } };   // 지금 쓰던 테마 색을 그대로 이어받음
    const commit = (rerender) => { toCustom(); if (rerender) { App.save(); App.applyTheme(); App.render(); } else live(); paint(); };
    const box = h('div', { class: 'gr-box' + (g.on ? '' : ' off') });
    box.appendChild(h('div', { class: 'opt-row', style: 'padding:0 0 10px' }, h('div', { class: 'grow' }, h('div', { style: 'font-weight:700' }, '배경 그라데이션'), h('div', { class: 'muted small' }, photoOn ? '※ 지금은 [배경 사진]이 켜져 있어 사진이 우선 보입니다. 사진을 끄면 이 그라데이션이 적용돼요.' : '색과 위치를 직접 조정해 원하는 그라데이션을 만들 수 있습니다.')),
      toggle(!!g.on, () => { g.on = !g.on; commit(true); })));
    if (!g.on) return box;
    // 템플릿
    box.appendChild(h('div', { class: 'muted small', style: 'margin:2px 0 6px' }, '시작 템플릿 (누르면 불러온 뒤 자유롭게 고칠 수 있어요)'));
    box.appendChild(h('div', { class: 'gr-tpls' }, B.GRAD_PRESETS.map(pr => { const tmp = B.fromPreset({}, pr); return h('button', { class: 'gr-tpl', style: `background:${B.gradCss(tmp)}`, title: pr.name, onclick: () => { B.fromPreset(g, pr); commit(true); } }, pr.name); })));
    // 편집
    const typeSeg = h('div', { class: 'seg' }, h('button', { class: g.type !== 'radial' ? 'on' : '', onclick: () => { g.type = 'linear'; commit(true); } }, '선형'), h('button', { class: g.type === 'radial' ? 'on' : '', onclick: () => { g.type = 'radial'; commit(true); } }, '원형'));
    const slider = (label, key, min, max, unit) => h('div', { class: 'bg-slider' }, h('label', null, label),
      h('input', { type: 'range', min: String(min), max: String(max), value: String(g[key] ?? 0), oninput: (e) => { g[key] = +e.target.value; e.target.nextSibling.textContent = g[key] + unit; commit(false); } }), h('span', { class: 'val' }, (g[key] ?? 0) + unit));
    const stopsEl = h('div', { class: 'gr-stops' });
    g.stops.forEach((st, i) => stopsEl.appendChild(h('div', { class: 'gr-stop' },
      h('input', { type: 'color', value: st.c, oninput: (e) => { st.c = e.target.value; commit(false); }, onchange: () => commit(true) }),
      h('span', { class: 'gr-hex' }, st.c),
      h('input', { type: 'range', min: '0', max: '100', value: String(st.p), oninput: (e) => { st.p = +e.target.value; e.target.nextSibling.textContent = st.p + '%'; commit(false); } }), h('span', { class: 'val' }, st.p + '%'),
      h('button', { class: 'icon-btn', title: '이 색 빼기', disabled: g.stops.length <= 2 ? 'disabled' : null, html: App.icon('x', 'sm'), onclick: () => { g.stops.splice(i, 1); commit(true); } }))));
    const addStop = h('button', { class: 'btn sm', disabled: g.stops.length >= 5 ? 'disabled' : null, onclick: () => { const srt = [...g.stops].sort((a, b) => a.p - b.p); let best = 0, at = 50, col = srt[0].c; for (let k = 1; k < srt.length; k++) { const gap = srt[k].p - srt[k - 1].p; if (gap > best) { best = gap; at = Math.round((srt[k].p + srt[k - 1].p) / 2); col = srt[k - 1].c; } } g.stops.push({ c: col, p: at }); commit(true); } }, App.ic('plus', 'sm'), '색 추가');
    const scope = h('div', { class: 'bg-scope' }, [['side', '왼쪽 메뉴'], ['banner', '대시보드 상단'], ['full', '전체 배경']].map(([k, label]) => h('label', { class: g.scope[k] ? 'on' : '' },
      h('input', { type: 'checkbox', checked: !!g.scope[k], onchange: (e) => { g.scope[k] = e.target.checked; commit(true); } }), label)));
    box.appendChild(h('div', { class: 'gr-edit' },
      h('div', { class: 'grow', style: 'min-width:0' },
        h('div', { class: 'row', style: 'gap:10px;margin-bottom:10px' }, h('b', { class: 'small' }, '모양'), typeSeg),
        g.type === 'radial' ? h('div', null, slider('중심 가로', 'cx', 0, 100, '%'), slider('중심 세로', 'cy', 0, 100, '%')) : slider('방향(각도)', 'angle', 0, 360, '°'),
        h('div', { class: 'row', style: 'justify-content:space-between;margin:10px 0 6px' }, h('b', { class: 'small' }, '색 지점 (2~5개)'), addStop),
        bar, stopsEl,
        h('div', { style: 'font-weight:650;margin:12px 0 8px' }, '적용 범위'), scope,
        slider('막 투명도', 'dim', 0, 70, '%')),
      h('div', { class: 'gr-side' }, h('div', { class: 'muted small', style: 'margin-bottom:6px' }, '미리보기'), prevBox)));
    paint();
    return box;
  }

  // 자동 백업 경로 안내 + 추가 백업 폴더
  function backupPaths() {
    const box = h('div', { class: 'calc-result', style: 'margin-top:14px;line-height:1.8' }, h('div', { class: 'muted small' }, '백업 경로를 불러오는 중…'));
    const draw = (info) => {
      box.innerHTML = '';
      const row = (label, val, which, btnLabel) => h('div', { class: 'bk-row' },
        h('div', { class: 'grow', style: 'min-width:0' }, h('div', { style: 'font-weight:650' }, label), h('div', { class: 'muted small bk-path' }, val || '(설정 안 됨)')),
        which ? h('button', { class: 'btn sm', onclick: () => window.api.backupOpenDir({ which }) }, App.ic('folder', 'sm'), '폴더 열기') : null);
      box.appendChild(row('자동 백업 폴더 (이 계정)', info.autoDir, 'auto'));
      box.appendChild(h('div', { class: 'muted small', style: 'margin:4px 0 10px' }, '※ 계정 폴더 안에 ', h('b', null, '계정_아이디.txt'), ' 파일이 있어 어느 계정의 폴더인지 확인할 수 있습니다.'));
      const extra = h('div', { class: 'bk-row' },
        h('div', { class: 'grow', style: 'min-width:0' }, h('div', { style: 'font-weight:650' }, '추가 백업 폴더 (선택)'), h('div', { class: 'muted small bk-path' }, info.extra || '(설정 안 됨 — USB·사내 드라이브 등 다른 위치에 사본을 더 저장)')),
        info.extra ? h('button', { class: 'btn sm', onclick: () => window.api.backupOpenDir({ which: 'extra' }) }, App.ic('folder', 'sm'), '열기') : null,
        h('button', { class: 'btn sm', onclick: async () => { const r = await window.api.backupPickExtra(); if (r.ok) { App.toast('추가 백업 폴더를 설정했습니다.'); refresh(); } } }, App.ic('plus', 'sm'), info.extra ? '변경' : '폴더 지정'),
        info.extra ? h('button', { class: 'btn ghost sm icon', title: '해제', html: App.icon('x', 'sm'), onclick: async () => { await window.api.backupClearExtra(); refresh(); } }) : null);
      box.appendChild(extra);
      box.appendChild(h('div', { class: 'muted small', style: 'margin-top:6px' }, '추가 백업 폴더를 지정하면, 종료·로그인 시 자동 백업이 그 폴더에도 (암호화된 채로) 복사됩니다. 평소 PC가 고장 났을 때를 대비하세요.'));
    };
    const refresh = () => window.api.backupInfo().then(r => { if (r.ok) draw(r); }).catch(() => {});
    refresh();
    return box;
  }

  App.pages.settings = {
    render(root) {
      const s = App.db.settings;
      root.appendChild(App.pageHead('환경설정', '계정·화면·메뉴·백업을 관리합니다.', [h('button', { class: 'btn', onclick: App.showPatchNotes }, App.ic('file', 'sm'), '패치노트'), h('span', { class: 'ver-badge' }, 'Daily Pad v' + (App.version || ''))]));

      /* 계정 및 보안 */
      const acc = App.account || {};
      const accSec = section('계정 및 보안', null,
        h('div', { class: 'acc-row' },
          h('div', { class: 'acc-ava' }, (acc.id || '?').slice(0, 1).toUpperCase()),
          h('div', { class: 'grow' }, h('div', { style: 'font-size:17px;font-weight:800' }, acc.id || '-'), h('div', { class: 'muted small', style: 'margin-top:3px;display:flex;align-items:center;gap:5px' }, App.ic('shield', 'sm'), '이 계정의 모든 데이터는 비밀번호로 암호화되어 저장됩니다.')),
          h('button', { class: 'btn', onclick: App.logout }, App.ic('logout', 'sm'), '로그아웃')),
        h('div', { class: 'row wrap', style: 'margin-top:14px' },
          h('button', { class: 'btn', onclick: changePw }, App.ic('lock', 'sm'), '비밀번호 변경'),
          h('button', { class: 'btn', onclick: changeRecovery }, App.ic('refresh', 'sm'), '비밀번호 찾기 방법 변경'),
          h('div', { class: 'grow' }),
          h('button', { class: 'btn danger', onclick: deleteAccount }, App.ic('trash', 'sm'), '계정 삭제')));
      if (acc.legacy) accSec.appendChild(h('div', { class: 'calc-result', style: 'margin-top:14px;display:flex;gap:12px;align-items:center' },
        h('div', { class: 'grow small', style: 'line-height:1.6' }, h('b', null, '이전 버전(v1.1.1 이하) 데이터가 남아 있습니다.'), h('br'), '지금 계정으로 옮기면 암호화되어 보관되고, 암호화되지 않은 원본 파일은 지워집니다.'),
        h('button', { class: 'btn primary sm', onclick: async () => {
          if (!(await App.confirm('이전 데이터를 이 계정으로 가져올까요?\n지금 계정의 내용은 이전 데이터로 바뀝니다. (현재 내용은 자동 보관)', { ok: '가져오기' }))) return;
          const r = await window.api.auth.importLegacy();
          if (r.ok) { App.account.legacy = false; App.db = App.migrate(r.db); App.applyTheme(); App.save(); App.renderNav(); App.render(); App.toast('이전 데이터를 가져왔습니다.'); } else App.toast(r.error || '가져오지 못했습니다.', 'err');
        } }, '가져오기')));
      root.appendChild(accSec);
      if (App.isMobile) { root.appendChild(googleSection(s)); root.appendChild(syncSection(s)); if (App.Update) root.appendChild(App.Update.section(section, toggle)); }   // 휴대폰: PC 연결을 맨 위로

      /* 색상 테마 */
      const cur = App.THEMES.find(t => t.id === s.theme) || App.THEMES[0];
      const curC = cur.custom ? (s.customTheme || {}) : (cur.prev || cur.gen);
      const setBox = (b) => { themeBox = themeBox === b ? null : b; App.render(); };
      const themeSec = section('색상 테마', null,
        h('div', { class: 'theme-cur' },
          h('div', { class: 'theme-cur-prev' }, App.themePreview(curC)),
          h('div', { class: 'grow' }, h('div', { class: 'muted small' }, '현재 테마'), h('div', { style: 'font-size:17px;font-weight:800;margin-top:2px' }, cur.name)),
          h('button', { class: 'btn' + (themeBox === 'rec' ? ' primary' : ''), onclick: () => setBox('rec') }, App.ic('sparkle', 'sm'), '추천 테마'),
          h('button', { class: 'btn' + (themeBox === 'custom' ? ' primary' : ''), onclick: () => setBox('custom') }, App.ic('palette', 'sm'), '직접 만들기')));
      if (themeBox === 'rec') {
        themeSec.appendChild(h('div', { class: 'theme-box' }, h('div', { class: 'theme-opts' }, App.THEMES.filter(t => !t.custom).map(t =>
          h('div', { class: 'theme-opt' + (s.theme === t.id ? ' on' : ''), onclick: () => { s.theme = t.id; App.applyTheme(); App.save(); App.render(); App.toast('테마가 변경되었습니다.'); } },
            App.themePreview(t.prev || t.gen), h('div', null, t.name))))));
      } else if (themeBox === 'custom') {
        const ct = s.customTheme = s.customTheme || { side: '#13284a', bg: '#f3f5f9', acc: '#2f5bea', card: '#ffffff' };
        const rows = Object.keys(App.CUSTOM_PAL).map(k => h('div', { class: 'ct-row' }, h('div', { class: 'ct-lbl' }, App.CUSTOM_LABEL[k]),
          h('div', { class: 'ct-sw' }, App.CUSTOM_PAL[k].map(col => h('button', { class: 'ct-dot' + (ct[k] === col ? ' on' : ''), style: `background:${col}`, title: col, onclick: () => { ct[k] = col; s.theme = 'custom'; App.applyTheme(); App.save(); App.render(); } })),
            h('input', { type: 'color', class: 'ct-native', title: '직접 색 지정', value: /^#/.test(ct[k] || '') ? ct[k] : (App.CUSTOM_PAL[k][0] || '#888888'), onchange: (e) => { ct[k] = e.target.value; s.theme = 'custom'; App.applyTheme(); App.save(); App.render(); } }))));
        themeSec.appendChild(h('div', { class: 'theme-box' }, h('div', { class: 'ct-box', style: 'margin:0' },
          h('div', { class: 'grow' }, h('div', { class: 'muted small', style: 'margin-bottom:8px' }, '색을 누르면 바로 적용됩니다.'), ...rows),
          h('div', null, h('div', { class: 'small muted', style: 'margin-bottom:6px' }, '미리보기'), h('div', { class: 'ct-prev' }, App.themePreview(ct, true)),
            s.theme !== 'custom' ? h('button', { class: 'btn primary sm', style: 'margin-top:10px;width:100%', onclick: () => { s.theme = 'custom'; App.applyTheme(); App.save(); App.render(); } }, '이 색으로 적용') : h('div', { class: 'small', style: 'margin-top:10px;color:var(--ok)' }, '● 적용 중')))))
        themeSec.lastChild.appendChild(gradEditor(s));
      }
      root.appendChild(themeSec);

      /* 배경 사진 */
      root.appendChild(bgSection(s));

      /* 좌측 메뉴 구성 */
      const groups = []; for (const x of App.navOrder()) { if (x[0] === '#') groups.push({ name: x.slice(1), items: [] }); else (groups[groups.length - 1] || (groups.push({ name: '', items: [] }), groups[0])).items.push(App.NAV_ITEMS[x].name); }
      root.appendChild(section('좌측 메뉴 구성', '메뉴의 순서와 그룹을 바꿀 수 있습니다. (예: 대시보드를 자료 그룹으로 옮기기)',
        h('div', { class: 'nav-sum' }, groups.filter(g => g.items.length).map(g => h('div', { class: 'nav-sum-g' }, h('b', null, g.name || '(그룹 없음)'), h('span', null, g.items.join(' · '))))),
        h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn primary', onclick: navEditor }, App.ic('menu', 'sm'), '메뉴 순서 편집'))));

      root.appendChild(section('화면 · 동작', null,
        optRow('사이드 보기 위치', '업무·예산의 [열기]를 눌렀을 때 세부정보 창이 나오는 위치', h('div', { class: 'seg' }, [['left', '왼쪽'], ['right', '오른쪽']].map(([v, l]) => h('button', { class: s.peekSide === v ? 'on' : '', onclick: () => { s.peekSide = v; App.save(); App.render(); } }, l)))),
        optRow('바깥 클릭 시 사이드 보기 닫기', '사이드 보기가 열려 있을 때 바깥(표 등)을 누르면 자동으로 닫힙니다. 전체페이지로 연 경우는 제외', toggle(s.peekOutsideClose !== false, () => { s.peekOutsideClose = s.peekOutsideClose === false; App.save(); App.render(); })),
        optRow('시계 표시 방식', '대시보드 상단 디지털 시계 (시계를 눌러도 바뀝니다)', h('div', { class: 'seg' }, [[false, '12시간 (오전/오후)'], [true, '24시간']].map(([v, l]) => h('button', { class: !!s.clock24 === v ? 'on' : '', onclick: () => { s.clock24 = v; App.save(); App.render(); } }, l)))),
        optRow('날씨 위치', `현재: ${(s.weatherLoc || {}).name || '-'}`, h('button', { class: 'btn sm', onclick: () => App.Weather.pickLocation() }, App.ic('globe', 'sm'), '위치 변경'))));

      const url = h('input', { class: 'input', value: s.schoolUrl || '' });
      root.appendChild(section('학사일정 주소', '통합 캘린더의 [학사일정 동기화]를 누르면 이 주소에서 일정을 읽어 옵니다. 학교 홈페이지의 학사일정 페이지 주소(또는 .ics 주소)를 넣어 주세요.',
        h('div', { class: 'row' }, url, h('button', { class: 'btn primary', onclick: () => { let v = url.value.trim(); if (v && !/^https?:\/\//.test(v)) v = 'https://' + v; s.schoolUrl = v; App.save(); App.toast('저장이 완료되었습니다.'); } }, '저장'),
          h('button', { class: 'btn', onclick: () => App.Cal.syncSchool() }, '지금 동기화'))));

      if (!App.isMobile) { root.appendChild(googleSection(s)); root.appendChild(syncSection(s)); if (App.Update) root.appendChild(App.Update.section(section, toggle)); }

      const info = h('div', { class: 'muted small', style: 'margin-top:12px;line-height:1.8' });
      window.api.info().then(i => { info.innerHTML = `데이터 저장 위치: <b>${U.esc(i.dataDir)}</b> (계정별 암호화)<br>프로그램 버전: v${U.esc(i.version)} · 로그인할 때와 프로그램을 끌 때마다 자동 백업이 만들어집니다 (최근 14일 보관).`; });
      if (App.isMobile) root.appendChild(section('백업 및 복원', '휴대폰의 데이터는 이 휴대폰 앱 안에 암호화되어 있고, 위의 [PC ↔ 모바일 동기화]를 켜 두면 구글 드라이브에도 암호화된 사본이 함께 보관됩니다. 백업 파일 만들기·복원은 PC 프로그램에서 해 주세요.'));
      else root.appendChild(section('백업 및 복원', '입력한 모든 내용(업무, 일정, 메모, 예산, 첨부파일 등)을 백업 파일 하나로 저장합니다. 백업 파일은 비밀번호로 암호화되어, 비밀번호를 아는 사람만 복원할 수 있습니다.',
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn primary', onclick: async () => {
            const pw = await App.askPassword('백업 파일 만들기', '백업 파일은 지금 계정의 비밀번호로 암호화됩니다.\n복원할 때 이 비밀번호가 필요합니다.');
            if (!pw) return;
            await App._saveNow(); const r = await window.api.exportBackup({ pw, includeKeys: s.backupKeys !== false });
            if (r.ok) App.toast('백업이 완료되었습니다.'); else if (r.error) App.toast(r.error, 'err');
          } }, App.ic('download', 'sm'), '백업 파일 만들기'),
          h('button', { class: 'btn', onclick: async () => {
            if (!(await App.confirm('백업 파일로 복원하면 현재 내용이 백업 파일의 내용으로 바뀝니다.\n(현재 내용은 자동 보관됩니다)\n계속할까요?', { ok: '복원 파일 선택' }))) return;
            applyRestored(await App.restoreFlow((o) => window.api.importBackup(o)));
          } }, App.ic('upload', 'sm'), '백업 파일에서 복원')),
        h('label', { class: 'bk-keys' }, h('input', { type: 'checkbox', checked: s.backupKeys !== false ? 'checked' : null, onchange: (e) => { s.backupKeys = e.target.checked; App.save(); } }),
          h('span', null, h('b', null, 'API 키·연동 정보도 함께 백업'), h('span', { class: 'muted small' }, ' — AI·기상청 키, 구글 로그인, 연동 설정, 동기화 열쇠. 다른 PC에서 복원하면 다시 입력할 필요가 없습니다. (백업 파일과 비밀번호를 함께 아는 사람은 이 키도 쓸 수 있으니 보관에 주의)'))),
        backupPaths(),
        h('div', { class: 'calc-result', style: 'margin-top:14px;line-height:1.9' },
          h('b', null, '새 버전으로 업데이트하는 방법'), h('ol', { class: 'steps' },
            h('li', null, '기존 프로그램 폴더의 ', h('b', null, 'data 폴더'), '를 새 버전 폴더에 통째로 복사합니다. (가장 간단)'),
            h('li', null, '또는 지금 프로그램에서 [백업 파일 만들기] → 새 버전에서 로그인 후 [백업 파일에서 복원].'))),
        info));

      root.appendChild(section('데이터 초기화', '이 계정의 모든 데이터를 지우고 처음 상태로 되돌립니다. 되돌릴 수 없으니 먼저 백업하세요.',
        h('button', { class: 'btn danger', onclick: async () => {
          if (!(await App.confirm('정말 이 계정의 모든 데이터를 삭제할까요?\n이 작업은 되돌릴 수 없습니다.', { danger: true, ok: '모두 삭제' }))) return;
          const theme = s.theme, nav = s.navOrder; App.db = App.defaultDB(); App.db.settings.theme = theme; App.db.settings.navOrder = nav; App.save(); App.go('dashboard'); App.toast('초기화되었습니다.');
        } }, App.ic('trash', 'sm'), '모든 데이터 삭제')));
    },
  };
})();
