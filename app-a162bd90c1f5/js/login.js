/* Dayline - 로그인 · 새 계정 · 비밀번호 찾기 (v1.1.3) */
'use strict';
(() => {
  // 브라우저 미리보기용 대체 (실제 프로그램에서는 쓰이지 않음)
  const A = (window.api && window.api.auth) || {
    status: async () => ({ count: +(localStorage.getItem('dl-acc') || 0), lastId: localStorage.getItem('dl-last') || '', legacy: !!localStorage.getItem('workdesk-db'), version: 'dev' }),
    remembered: async () => ({ rememberId: !!localStorage.getItem('dl-last'), id: localStorage.getItem('dl-last') || '', rememberPw: false, pw: '', canRememberPw: true }),
    signup: async (o) => { localStorage.setItem('dl-acc', '1'); localStorage.setItem('dl-last', o.id); location.href = 'index.html'; return { ok: true }; },
    login: async (o) => { if (!o.pw) return { ok: false, error: '아이디 또는 비밀번호가 맞지 않습니다.' }; localStorage.setItem('dl-last', o.id); location.href = 'index.html'; return { ok: true }; },
    recoveryInfo: async () => ({ ok: true, type: 'question', question: '처음 다닌 학교 이름은?' }),
    recoveryCheck: async (o) => (o.answer ? { ok: true, type: 'question' } : { ok: false, error: '질문의 답이 맞지 않습니다.' }),
    reset: async () => ({ ok: true }),
    enter: async () => { location.href = 'index.html'; return { ok: true }; },
  };
  const LBG = (window.api && window.api.bgGetLogin) || (async () => ({ ok: false }));
  const card = document.getElementById('card');
  const el = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  };
  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M20 6L9 17l-5-5"/></svg>';
  const GLOGO = '<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>';
  const QUESTIONS = ['처음 다닌 초등학교 이름은?', '어릴 적 살던 동네 이름은?', '가장 기억에 남는 선생님 성함은?', '처음 키운 반려동물 이름은?', '가장 좋아하는 음식은?', '어머니의 고향은?', '(직접 입력)'];

  let st = { count: 0, lastId: '' };
  let gi = { config: false, linked: 0 };   // v3.3.0 구글 로그인: 연동설정 있음 · 연결된 계정 수
  let rem = { rememberId: false, id: '', rememberPw: false, pw: '', canRememberPw: true };

  const pwBox = (attrs) => {
    const i = el('input', { class: 'inp', type: 'password', autocomplete: 'off', ...attrs });
    const caps = el('div', { class: 'caps' }, 'Caps Lock이 켜져 있습니다.');
    i.addEventListener('keyup', (e) => { caps.style.display = e.getModifierState && e.getModifierState('CapsLock') ? 'block' : 'none'; });
    const w = el('div', null, el('div', { class: 'pw' }, i, el('button', { type: 'button', tabindex: '-1', title: '비밀번호 보기', html: EYE, onclick: () => { i.type = i.type === 'password' ? 'text' : 'password'; } })), caps);
    w.input = i; return w;
  };
  const field = (label, ctl, hint) => el('div', { class: 'f' }, el('label', null, label), ctl, hint ? el('div', { class: 'hint' }, hint) : null);
  const errBox = () => el('div', { class: 'err' });
  const showErr = (box, msg, ok) => { box.textContent = msg || ''; box.className = 'err' + (msg ? ' on' : '') + (ok ? ' ok' : ''); };
  const busy = async (btn, label, fn) => {
    const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spin"></span>${label}`;
    try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = old; }
  };
  const strength = (pw) => {
    let s = 0; if (pw.length >= 8) s++; if (pw.length >= 12) s++;
    s += [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter(r => r.test(pw)).length - 1;
    return Math.max(0, Math.min(4, s));
  };
  const check = (label) => { const i = el('input', { type: 'checkbox' }); const w = el('label', { class: 'cbx' }, i, el('span', null, label)); w.input = i; return w; };
  const show = (node) => { card.innerHTML = ''; node.classList.add('fade'); card.append(node); const f = node.querySelector('input:not([type=checkbox])'); if (f) setTimeout(() => f.focus(), 30); };

  /* ───── 로그인 ───── */
  function viewLogin(msg) {
    const id = el('input', { class: 'inp', value: rem.id || st.lastId, autocomplete: 'off', spellcheck: 'false' });
    const pw = pwBox({});
    if (rem.rememberPw && rem.pw) pw.input.value = rem.pw;
    const cId = check('아이디 기억하기'); cId.input.checked = !!rem.rememberId;
    const cPw = check('비밀번호 기억하기'); cPw.input.checked = !!rem.rememberPw;
    cPw.input.addEventListener('change', () => { if (cPw.input.checked) cId.input.checked = true; });
    cId.input.addEventListener('change', () => { if (!cId.input.checked) cPw.input.checked = false; });
    const err = errBox();
    const btn = el('button', { class: 'btn', type: 'submit' }, '로그인');
    const form = el('form', { onsubmit: async (e) => {
      e.preventDefault(); showErr(err, '');
      if (!id.value.trim() || !pw.input.value) { showErr(err, '아이디와 비밀번호를 입력해 주세요.'); return; }
      const r = await busy(btn, '데이터 잠금을 푸는 중…', () => A.login({ id: id.value, pw: pw.input.value, rememberId: cId.input.checked, rememberPw: cPw.input.checked }));
      if (!r.ok) { showErr(err, r.error); pw.input.select(); }
    } },
    el('h2', null, '로그인'), el('div', { class: 'lg-sub' }, '아이디로 로그인하면 그 계정의 업무 데이터만 불러옵니다.'),
    err, field('아이디', id), field('비밀번호', pw),
    el('div', { class: 'remember' }, cId, rem.canRememberPw ? cPw : null),
    cPw.input.checked || rem.canRememberPw ? el('div', { class: 'remember-note' }, '※ 비밀번호 기억하기는 이 PC에서 바로 로그인되게 합니다. 함께 쓰는 PC에서는 끄세요.') : null,
    btn,
    googleBlock(err),
    el('div', { class: 'links' }, el('a', { onclick: () => viewSignup() }, '새 계정 만들기'), el('span', null, '·'), el('a', { onclick: () => viewFind(id.value) }, '비밀번호 찾기')));
    show(form);
    if (msg) showErr(err, msg, true);
    if ((rem.id || st.lastId) && !(rem.rememberPw && rem.pw)) setTimeout(() => pw.input.focus(), 40);
  }

  /* ───── v3.3.0 구글로 로그인 (구글 연동을 마친 계정만) ───── */
  function googleBlock(errBoxEl) {
    if (!A.google || !gi.config) return null;   // 구글 연동설정이 없는 PC에서는 보이지 않음
    const none = !gi.linked;
    const b = el('button', { class: 'gbtn', type: 'button', disabled: none, html: GLOGO + '<span>Google로 로그인</span>' });
    b.addEventListener('click', async () => {
      showErr(errBoxEl, '');
      const r = await busy(b, '브라우저에서 구글 계정을 고르세요…', () => A.google({}));
      if (!r.ok) showErr(errBoxEl, r.error);
    });
    const mob = !!window.DP_VERSION;   // 휴대폰 앱
    const where = mob ? '환경설정 › PC와 연결 (QR)' : '환경설정 › 구글 연동';
    return el('div', null, el('div', { class: 'or' }, '또는'), b,
      el('div', { class: 'ghint' }, none
        ? [`이 ${mob ? '휴대폰' : 'PC'}에는 아직 구글과 연결된 계정이 없습니다. `, el('br'), '아이디·비밀번호로 로그인한 뒤 ', el('b', null, where), '에서 연결하면 다음부터 쓸 수 있습니다.']
        : [el('b', null, '구글 연동을 마친 계정만 쓸 수 있습니다.'), el('br'), '처음 쓰시나요? 아이디로 계정을 먼저 만든 뒤 ', el('b', null, where), '에서 연결하세요.']));
  }
  // 비밀번호 찾기: 구글로 본인 확인 → 새 비밀번호
  async function googleReset(btn, errBoxEl) {
    showErr(errBoxEl, '');
    const r = await busy(btn, '브라우저에서 구글 계정을 고르세요…', () => A.google({ reset: true }));
    if (!r.ok) { showErr(errBoxEl, r.error); return; }
    newPwView(r.id, async (pw) => A.googleSetPw({ newPw: pw }), '구글로 본인 확인을 마쳤습니다. 새 비밀번호를 정해 주세요. PIN·질문의 답은 그대로 유지됩니다.');
  }
  function newPwView(idText, save, sub) {
    card.innerHTML = '';
    const npw = pwBox({}), npw2 = pwBox({});
    const matchMsg = el('div', { class: 'match' });
    const upd = () => { const a = npw.input.value, b = npw2.input.value; if (!b) { matchMsg.className = 'match'; matchMsg.textContent = ''; } else if (a === b) { matchMsg.className = 'match ok'; matchMsg.innerHTML = CHECK + '<span>비밀번호가 일치합니다.</span>'; } else { matchMsg.className = 'match no'; matchMsg.textContent = '비밀번호가 일치하지 않습니다.'; } };
    npw.input.addEventListener('input', upd); npw2.input.addEventListener('input', upd);
    const e2 = errBox();
    const btn = el('button', { class: 'btn', type: 'submit' }, '비밀번호 바꾸기');
    show(el('form', { onsubmit: async (ev) => {
      ev.preventDefault(); showErr(e2, '');
      if (npw.input.value !== npw2.input.value) { showErr(e2, '새 비밀번호 확인이 일치하지 않습니다.'); return; }
      const rr = await busy(btn, '변경하는 중…', () => save(npw.input.value));
      if (!rr.ok) { showErr(e2, rr.error); return; }
      doneView();
    } },
    el('h2', null, '새 비밀번호 설정'),
    el('div', { class: 'lg-sub' }, el('b', null, idText), ' 계정 · ', sub),
    e2, field('새 비밀번호', npw, '8자 이상, 영문·숫자·특수문자 중 2가지 이상'), field('새 비밀번호 확인', el('div', null, npw2, matchMsg)), btn,
    el('div', { class: 'links' }, el('a', { onclick: () => A.enter() }, '바꾸지 않고 시작하기'))));
  }
  function doneView() {
    card.innerHTML = '';
    const go = () => A.enter();
    card.append(el('div', { class: 'done fade' },
      el('div', { class: 'done-ic', html: CHECK }),
      el('h2', null, '비밀번호가 변경되었습니다'),
      el('div', { class: 'lg-sub' }, '새 비밀번호로 로그인되었습니다. 잠시 후 메인 화면으로 이동합니다.'),
      el('button', { class: 'btn', onclick: go }, '메인 화면으로 이동')));
    setTimeout(go, 1800);
  }

  /* ───── 새 계정 ───── */
  function viewSignup() {
    const first = !st.count;
    const id = el('input', { class: 'inp', autocomplete: 'off', spellcheck: 'false', placeholder: '예: hong.gildong' });
    const pw = pwBox({}), pw2 = pwBox({});
    const bar = el('i'); const meter = el('div', { class: 'meter' }, bar);
    const lbl = el('div', { class: 'hint' }, '8자 이상, 영문·숫자·특수문자 중 2가지 이상');
    pw.input.addEventListener('input', () => {
      const s = strength(pw.input.value);
      bar.style.width = (pw.input.value ? (s + 1) * 20 : 0) + '%';
      bar.style.background = ['#e5534b', '#ef8d3a', '#e2b93b', '#5bb26a', '#2e9d58'][s];
      lbl.textContent = pw.input.value ? ['매우 약함', '약함', '보통', '강함', '매우 강함'][s] + ' · 8자 이상, 영문·숫자·특수문자 중 2가지 이상' : '8자 이상, 영문·숫자·특수문자 중 2가지 이상';
      matchUpd();
    });
    // 비밀번호 일치 표시
    const matchMsg = el('div', { class: 'match' });
    const matchUpd = () => {
      const a = pw.input.value, b = pw2.input.value;
      if (!b) { matchMsg.className = 'match'; matchMsg.textContent = ''; return; }
      if (a === b) { matchMsg.className = 'match ok'; matchMsg.innerHTML = CHECK + '<span>비밀번호가 일치합니다.</span>'; }
      else { matchMsg.className = 'match no'; matchMsg.textContent = '비밀번호가 일치하지 않습니다.'; }
    };
    pw2.input.addEventListener('input', matchUpd);
    let rtype = 'question';
    const qSel = el('select', { class: 'inp' }, QUESTIONS.map(q => el('option', null, q)));
    const qOwn = el('input', { class: 'inp', placeholder: '질문을 직접 적어 주세요', style: 'display:none;margin-top:8px' });
    qSel.addEventListener('change', () => { qOwn.style.display = qSel.value === '(직접 입력)' ? '' : 'none'; });
    const ans = el('input', { class: 'inp', autocomplete: 'off', placeholder: '답 (띄어쓰기·대소문자는 구분하지 않음)' });
    const pin = pwBox({ inputmode: 'numeric', maxlength: '8', placeholder: '숫자 6~8자리' }), pin2 = pwBox({ inputmode: 'numeric', maxlength: '8', placeholder: '한 번 더' });
    const qPart = el('div', null, field('질문', el('div', null, qSel, qOwn)), field('답', ans));
    const pinPart = el('div', { style: 'display:none' }, el('div', { class: 'row2' }, field('PIN 번호', pin), field('PIN 확인', pin2)));
    const seg = el('div', { class: 'seg' });
    const setType = (t) => { rtype = t; [...seg.children].forEach(b => b.classList.toggle('on', b.dataset.t === t)); qPart.style.display = t === 'question' ? '' : 'none'; pinPart.style.display = t === 'pin' ? '' : 'none'; };
    [['question', '질문과 답'], ['pin', 'PIN 번호']].forEach(([t, l]) => seg.append(el('button', { type: 'button', 'data-t': t, onclick: () => setType(t) }, l)));
    setType('question');
    const legacy = el('input', { type: 'checkbox', checked: true });
    const err = errBox();
    const btn = el('button', { class: 'btn', type: 'submit' }, '계정 만들고 시작하기');
    const form = el('form', { onsubmit: async (e) => {
      e.preventDefault(); showErr(err, '');
      if (pw.input.value !== pw2.input.value) { showErr(err, '비밀번호 확인이 일치하지 않습니다.'); pw2.input.select(); return; }
      const recovery = rtype === 'pin'
        ? { type: 'pin', answer: pin.input.value.trim() }
        : { type: 'question', question: qSel.value === '(직접 입력)' ? qOwn.value.trim() : qSel.value, answer: ans.value };
      if (rtype === 'pin' && pin.input.value !== pin2.input.value) { showErr(err, 'PIN 번호 확인이 일치하지 않습니다.'); return; }
      const r = await busy(btn, '계정을 만들고 암호화하는 중…', () => A.signup({ id: id.value, pw: pw.input.value, recovery, importLegacy: st.legacy && legacy.checked, rememberId: true, rememberPw: false }));
      if (!r.ok) { showErr(err, r.error); card.scrollIntoView(); }
    } },
    el('h2', null, first ? 'Daily Pad 시작하기' : '새 계정 만들기'),
    el('div', { class: 'lg-sub' }, first ? '처음 사용하시네요. 이 PC에서 쓸 계정을 만들어 주세요. 계정마다 데이터가 따로 암호화되어 저장됩니다.' : '계정마다 업무 데이터가 따로 보관됩니다.'),
    err,
    field('아이디', id, '영문 소문자·숫자·( . _ - )로 3~20자'),
    field('비밀번호', el('div', null, pw, meter, lbl)),
    field('비밀번호 확인', el('div', null, pw2, matchMsg)),
    el('div', { class: 'box' }, el('div', { class: 'box-t' }, '비밀번호 찾기 방법'), seg, qPart, pinPart),
    st.legacy ? el('label', { class: 'chk' }, legacy, el('span', null, el('b', null, '이전 버전의 데이터 가져오기'), el('br'), el('span', { style: 'color:#6b7088;font-size:12.5px' }, '이 폴더에 있던 v1.1.1 이전 데이터(업무·일정·메모·첨부파일·AI 키)를 이 계정으로 옮겨 암호화하고, 암호화되지 않은 원본은 지웁니다.'))) : null,
    el('div', { class: 'warn' }, '⚠ 비밀번호와 찾기 정보를 모두 잊어버리면 데이터를 되살릴 수 없습니다. 개발자도 열 수 없도록 만들어져 있으니 꼭 기억해 두세요.'),
    btn,
    st.count ? el('div', { class: 'links' }, el('a', { onclick: () => viewLogin() }, '로그인으로 돌아가기')) : null);
    show(form);
  }

  /* ───── 비밀번호 찾기 (1단계: 아이디+질문/PIN 확인 → 2단계: 새 비밀번호) ───── */
  function viewFind(preId) {
    const id = el('input', { class: 'inp', value: preId || rem.id || st.lastId || '', autocomplete: 'off' });
    const err = errBox();
    let info = null, verified = false;
    const ansWrap = el('div');
    const stepBox = el('div');
    const nextBtn = el('button', { class: 'btn', type: 'submit' }, '다음');
    // 1단계: 아이디 넣고 '다음' → 질문/PIN 입력칸 표시
    async function loadQuestion() {
      showErr(err, '');
      const r = await A.recoveryInfo({ id: id.value });
      if (!r.ok) { showErr(err, r.error); return; }
      info = r; id.readOnly = true;
      ansWrap.innerHTML = '';
      const ans = info.type === 'pin' ? pwBox({ inputmode: 'numeric', maxlength: '8' }) : el('input', { class: 'inp', autocomplete: 'off' });
      ansWrap._ans = ans;
      ansWrap.append(info.type === 'pin' ? field('PIN 번호', ans) : field(info.question, ans, '띄어쓰기·대소문자는 구분하지 않습니다.'));
      nextBtn.textContent = '확인';
      (ans.input || ans).focus();
      stage = 'answer';
    }
    // 1단계 확인: 질문/PIN 맞으면 2단계로
    async function verify() {
      showErr(err, '');
      const ans = ansWrap._ans; const val = (ans.input || ans).value;
      if (!val) { showErr(err, info.type === 'pin' ? 'PIN 번호를 입력해 주세요.' : '질문의 답을 입력해 주세요.'); return; }
      const r = await busy(nextBtn, '확인하는 중…', () => A.recoveryCheck({ id: id.value, answer: val }));
      if (!r.ok) { showErr(err, r.error); (ans.input || ans).select(); return; }
      verified = true; answer = val;
      showStep2();
    }
    let stage = 'id', answer = '';
    // 2단계: 새 비밀번호 (아이디·질문 칸과 분리된 화면)
    function showStep2() {
      card.innerHTML = '';
      const npw = pwBox({}), npw2 = pwBox({});
      const matchMsg = el('div', { class: 'match' });
      const upd = () => { const a = npw.input.value, b = npw2.input.value; if (!b) { matchMsg.className = 'match'; matchMsg.textContent = ''; } else if (a === b) { matchMsg.className = 'match ok'; matchMsg.innerHTML = CHECK + '<span>비밀번호가 일치합니다.</span>'; } else { matchMsg.className = 'match no'; matchMsg.textContent = '비밀번호가 일치하지 않습니다.'; } };
      npw.input.addEventListener('input', upd); npw2.input.addEventListener('input', upd);
      const e2 = errBox();
      const btn = el('button', { class: 'btn', type: 'submit' }, '비밀번호 바꾸기');
      const f2 = el('form', { onsubmit: async (ev) => {
        ev.preventDefault(); showErr(e2, '');
        if (npw.input.value !== npw2.input.value) { showErr(e2, '새 비밀번호 확인이 일치하지 않습니다.'); return; }
        const rr = await busy(btn, '변경하는 중…', () => A.reset({ id: id.value, answer, newPw: npw.input.value }));
        if (!rr.ok) { showErr(e2, rr.error); return; }
        showDone();
      } },
      el('h2', null, '새 비밀번호 설정'),
      el('div', { class: 'lg-sub' }, el('b', null, id.value), ' 계정의 새 비밀번호를 정해 주세요.'),
      e2, field('새 비밀번호', npw, '8자 이상, 영문·숫자·특수문자 중 2가지 이상'), field('새 비밀번호 확인', el('div', null, npw2, matchMsg)), btn,
      el('div', { class: 'links' }, el('a', { onclick: () => viewFind(id.value) }, '처음부터 다시')));
      show(f2);
    }
    // 변경 성공 안내 → 메인으로
    function showDone() {
      card.innerHTML = '';
      const go = () => A.enter();
      const node = el('div', { class: 'done fade' },
        el('div', { class: 'done-ic', html: CHECK }),
        el('h2', null, '비밀번호가 변경되었습니다'),
        el('div', { class: 'lg-sub' }, '새 비밀번호로 로그인되었습니다. 잠시 후 메인 화면으로 이동합니다.'),
        el('button', { class: 'btn', onclick: go }, '메인 화면으로 이동'));
      card.append(node);
      setTimeout(go, 1800);
    }
    const form = el('form', { onsubmit: (e) => { e.preventDefault(); if (stage === 'id') loadQuestion(); else verify(); } },
      el('h2', null, '비밀번호 찾기'), el('div', { class: 'lg-sub' }, '아이디를 넣고, 계정을 만들 때 정한 질문의 답 또는 PIN 번호를 확인한 뒤 새 비밀번호를 정합니다.'),
      err, field('아이디', id), ansWrap, nextBtn, stepBox,
      A.google && gi.config && gi.linked ? el('div', { class: 'gfind' }, 'PIN이나 질문의 답이 기억나지 않나요? 구글 연동을 마친 계정이면 구글로 본인 확인을 하고 새 비밀번호를 정할 수 있습니다.',
        (() => { const gb = el('button', { class: 'gbtn', type: 'button', style: 'margin-top:10px', html: GLOGO + '<span>Google로 본인 확인</span>' }); gb.addEventListener('click', () => googleReset(gb, err)); return gb; })()) : null,
      el('div', { class: 'links' }, el('a', { onclick: () => viewLogin() }, '로그인으로 돌아가기')));
    show(form);
  }

  (async () => {
    st = await A.status();
    try { rem = await A.remembered(); } catch (e) { /* ignore */ }
    try { if (A.googleInfo) gi = (await A.googleInfo()) || gi; } catch (e) { /* ignore */ }
    document.getElementById('ver').textContent = `Daily Pad v${st.version || ''} · 포터블`;
    document.title = `Daily Pad v${st.version || ''}`;
    try { const b = await LBG(); if (b && b.ok) { document.body.style.setProperty('--login-bg', `url("${b.dataUrl}")`); document.body.classList.add('has-bg'); } } catch (e) { /* ignore */ }
    if (!st.count) viewSignup(); else viewLogin();
    // v3.3.3 웹 앱: 구글 로그인 페이지에서 돌아온 경우
    if (A.googleResume) { try { const r = await A.googleResume(); if (r) {
      if (!r.ok) { const e = card.querySelector('.err'); if (e) showErr(e, r.error); }
      else if (r.reset) newPwView(r.id, async (pw) => A.googleSetPw({ newPw: pw }), '구글로 본인 확인을 마쳤습니다. 새 비밀번호를 정해 주세요. PIN·질문의 답은 그대로 유지됩니다.');
    } } catch (e) { /* ignore */ } }
  })();
})();
