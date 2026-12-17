/* AI 비서 : ChatGPT · Gemini · Claude 연동 + 업무 데이터 연결 */
'use strict';
(() => {
  const { h, U } = App;
  const PROV = {
    claude: { name: 'Claude', color: '#d97757', web: 'https://claude.ai/new', keyUrl: 'https://console.anthropic.com/settings/keys', keyPh: 'sk-ant-…', models: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'] },
    openai: { name: 'ChatGPT', color: '#10a37f', web: 'https://chatgpt.com/', keyUrl: 'https://platform.openai.com/api-keys', keyPh: 'sk-…', models: [] },
    gemini: { name: 'Gemini', color: '#4f7cff', web: 'https://gemini.google.com/app', keyUrl: 'https://aistudio.google.com/apikey', keyPh: 'AIza…', models: [] },
  };
  const A = App.AI = { secrets: null, busy: false, chatId: null, attachTask: null, modelList: {} };
  const ai = () => App.db.ai;

  A.loadSecrets = async () => { if (!A.secrets) A.secrets = await window.api.getSecrets(); return A.secrets; };
  // 각 AI 회사에서 쓸 수 있는 모델 목록을 자동으로 받아 둠 (하루 1회)
  A.refreshModels = async (prov, force) => {
    await A.loadSecrets();
    if (!A.secrets[prov]) return false;
    const c = (ai().modelCache = ai().modelCache || {});
    if (!force && c[prov] && Date.now() - c[prov].at < 86400000 && c[prov].list.length) return false;
    const r = await window.api.aiModels({ provider: prov });
    if (!r.ok || !r.models || !r.models.length) return false;
    c[prov] = { at: Date.now(), list: r.models };
    if (!ai().models[prov] || !r.models.includes(ai().models[prov])) ai().models[prov] = A.pickDefault(prov, r.models);
    App.save(); return true;
  };
  // 요금 구분 (2026년 12월 기준 · 회사 정책에 따라 바뀔 수 있음)
  A.tier = (prov, m) => {
    if (!m) return { free: false, t: '' };
    if (prov === 'gemini') { const free = /(flash|gemma)/i.test(m) && !/(image|video|tts|audio|live)/i.test(m); return free ? { free: true, t: '무료(사용량 제한)' } : { free: false, t: '유료' }; }
    return { free: false, t: '유료' };
  };
  A.pickDefault = (prov, list) => {
    const pref = { claude: [/sonnet/, /opus/, /haiku/], openai: [/^gpt-\d+(\.\d+)?$/, /^gpt-\d/, /^o\d/], gemini: [/flash(?!.*(lite|image|tts))/, /pro/] }[prov] || [];
    for (const re of pref) { const m = list.find(x => re.test(x) && !/(preview-\d{2}-\d{2}|exp)/.test(x)); if (m) return m; }
    return list[0];
  };

  /* ───── 업무 데이터 → 질문에 함께 보낼 내용 ───── */
  A.context = () => {
    const c = ai().ctx, T = App.Tasks, t0 = U.today(), out = [];
    const tline = (t) => `- ${t.star ? '★' : ''}${t.name || '제목 없음'} | 상태:${(T.opt('status', t.statusId) || {}).name || '-'} | 우선순위:${(T.opt('priority', t.priorityId) || {}).name || '-'} | 기간:${T.periodText(t) || '-'} | 마감:${t.due ? U.fmtDate(t.due) + `(${T.dday(t.due)})` : '-'}${t.desc ? ' | 설명:' + t.desc : ''}`;
    out.push(`오늘: ${U.fmtKor(t0)}`);
    if (c.today) {
      const tt = T.todayTasks(), ev = App.Cal.eventsOn(t0).filter(e => e.kind !== 'task');
      out.push(`\n[오늘 업무 ${tt.length}건]\n` + (tt.map(tline).join('\n') || '- 없음'));
      out.push(`[오늘 일정]\n` + (ev.map(e => `- ${e.title} (${U.fmtDate(e.start)}${e.end !== e.start ? '~' + U.fmtDate(e.end) : ''})`).join('\n') || '- 없음'));
    }
    if (c.tasks) { const open = T.sortTasks(App.db.tasks.filter(t => !T.isDone(t)), [{ key: 'due', dir: 'asc' }]).slice(0, 60); out.push(`\n[진행 중 업무 전체 ${open.length}건]\n` + (open.map(tline).join('\n') || '- 없음')); }
    if (c.calendar) { const end = U.addDays(t0, 14); const ev = App.Cal.allEvents().filter(e => e.end >= t0 && e.start <= end).sort((a, b) => a.start.localeCompare(b.start)); out.push(`\n[앞으로 2주 일정]\n` + (ev.map(e => `- ${U.fmtDate(e.start)}${e.end !== e.start ? '~' + U.fmtDate(e.end) : ''} ${e.title} (${App.Cal.cat(e.cat).name})`).join('\n') || '- 없음')); }
    if (c.budget) { const set = App.Budget.set(); if (set) { const acc = App.Budget.byAccount(set); out.push(`\n[예산 ${App.db.budget.view.year}년 ${App.db.budget.view.fund}]\n` + acc.map(a => `- ${a.account}: 예산 ${U.won(a.budget)}원, 집행 ${U.won(a.exec)}원, 집행률 ${a.budget ? (a.exec / a.budget * 100).toFixed(1) : 0}%`).join('\n')); } }
    if (c.memos) { const ms = App.db.memos.slice().sort((a, b) => (b.pinned - a.pinned) || (b.updatedAt - a.updatedAt)).slice(0, 10); out.push(`\n[메모]\n` + (ms.map(m => `- ${m.title}: ${(m.body || '').slice(0, 200).replace(/\n/g, ' ')}`).join('\n') || '- 없음')); }
    if (c.weather && App.Weather.data) { const p = App.Weather.predict(); if (p) out.push(`\n[날씨 7일]\n` + p.days.map(d => `- ${U.fmtDate(d.date)} ${App.Weather.code(d.own.code).t} 최고${Math.round(d.own.tmax)}℃/최저${Math.round(d.own.tmin)}℃ 강수확률${d.own.rain}%`).join('\n')); }
    const at = A.attachTask && App.db.tasks.find(t => t.id === A.attachTask);
    if (at) {
      out.push(`\n[선택한 업무 상세]\n${tline(at)}`);
      const notes = (at.notes || []).filter(Boolean); if (notes.length) out.push('메모: ' + notes.join(' / '));
      if (at.body) out.push('작업 설명: ' + at.body);
      if ((at.progress || []).length) out.push('진행경과:\n' + at.progress.map(p => `- [${p.done ? 'x' : ' '}] ${App.Mention.toPlain(p.text)}${p.date ? ' (' + U.fmtDate(p.date) + ')' : ''}`).join('\n'));
    }
    return out.join('\n');
  };
  A.system = () => `당신은 한국 대학 행정부서 직원의 업무 비서입니다. 한국어로 간결하고 실무적으로 답하세요.
공문 초안을 요청받으면 「행정업무의 운영 및 혁신에 관한 규정」 형식을 따르세요(항목 기호 1. 가. 1) 가) (1) (가), 날짜 2026. 12. 5. 형식, 금액은 금00원(금한글원), 마지막 "끝." 표시).
아래는 사용자가 업무 프로그램 Daily Pad에 기록한 데이터입니다. 질문과 관련 있을 때만 활용하고, 없는 사실은 지어내지 마세요.

${A.context()}`;

  /* ───── 간단한 마크다운 표시 ───── */
  const md = (txt) => {
    const lines = U.esc(txt).split('\n'); let html = '', inList = false, inCode = false;
    for (let ln of lines) {
      if (/^```/.test(ln)) { html += inCode ? '</pre>' : '<pre class="code">'; inCode = !inCode; continue; }
      if (inCode) { html += ln + '\n'; continue; }
      ln = ln.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
      const li = ln.match(/^\s*[-*•]\s+(.*)/);
      if (li) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${li[1]}</li>`; continue; }
      if (inList) { html += '</ul>'; inList = false; }
      const hd = ln.match(/^(#{1,4})\s+(.*)/);
      if (hd) { html += `<div class="md-h">${hd[2]}</div>`; continue; }
      if (/^\|.*\|$/.test(ln.trim())) { if (/^\|[\s\-:|]+\|$/.test(ln.trim())) continue; html += '<div class="md-tr">' + ln.trim().slice(1, -1).split('|').map(c => `<span>${c.trim()}</span>`).join('') + '</div>'; continue; }
      html += ln ? `<p>${ln}</p>` : '<p class="sp"></p>';
    }
    if (inList) html += '</ul>'; if (inCode) html += '</pre>';
    return html;
  };

  const curChat = () => ai().chats.find(c => c.id === A.chatId);
  const newChat = () => { A.chatId = null; A.attachTask = null; App.render(); };

  A.send = async (text) => {
    text = String(text || '').trim(); if (!text || A.busy) return;
    const prov = ai().provider; const model = ai().models[prov] || PROV[prov].models[0];
    await A.loadSecrets();
    if (!A.secrets[prov]) { A.keyModal(prov); return; }
    if (!model) { App.toast('모델을 먼저 선택해 주세요. [목록]을 누르면 사용 가능한 모델을 불러옵니다.', 'info'); return; }
    let chat = curChat();
    if (!chat) { chat = { id: U.uid(), provider: prov, title: text.slice(0, 40), messages: [], createdAt: Date.now() }; ai().chats.unshift(chat); ai().chats = ai().chats.slice(0, 40); A.chatId = chat.id; }
    chat.messages.push({ role: 'user', content: text, at: Date.now() });
    A.busy = true; App.save(); App.render();
    const r = await window.api.aiChat({ provider: prov, model, system: A.system(), messages: chat.messages.slice(-20).map(m => ({ role: m.role, content: m.content })) });
    A.busy = false;
    if (r.ok) chat.messages.push({ role: 'assistant', content: r.text, at: Date.now(), provider: prov, model });
    else chat.messages.push({ role: 'error', content: r.error || '오류가 발생했습니다.', at: Date.now() });
    App.save(); if (App.current === 'ai') App.render();
  };

  A.keyModal = async (focusProv) => {
    await A.loadSecrets();
    const ins = {};
    const body = h('div', null,
      h('div', { class: 'muted small', style: 'line-height:1.7;margin-bottom:14px' }, '사용할 AI의 API 키를 넣어 주세요. 키는 이 PC의 프로그램 폴더(data\\secrets.json)에만 저장되고 백업 파일에는 포함되지 않습니다.', h('br'),
        h('b', null, 'API 사용료는 ChatGPT Plus·Claude Pro 같은 구독과 별도로 각 회사에 사용한 만큼 청구됩니다.'), h('br'),
        '무료로 쓰려면: Gemini의 Flash 계열 모델은 결제 등록 없이 하루 사용량 제한 안에서 무료입니다. ChatGPT·Claude API는 유료입니다.'),
      Object.entries(PROV).map(([k, p]) => {
        ins[k] = h('input', { class: 'input', type: 'password', value: A.secrets[k] || '', placeholder: p.keyPh });
        return h('div', { class: 'field' }, h('label', { class: 'row' }, h('span', { class: 'prov-dot', style: `background:${p.color}` }), p.name + ' API 키', h('span', { class: 'grow' }), h('a', { class: 'link', onclick: () => window.api.openExternal(p.keyUrl) }, '키 발급 페이지 ↗')), ins[k]);
      }));
    const m = App.modal({ title: 'AI 연결 설정', width: 540, body, foot: [h('button', { class: 'btn', onclick: () => m.close() }, '취소'), h('button', { class: 'btn primary', onclick: async () => {
      const s = {}; for (const k of Object.keys(PROV)) if (ins[k].value.trim()) s[k] = ins[k].value.trim();
      await window.api.setSecrets(s); A.secrets = s; m.close(); App.toast('저장이 완료되었습니다. 모델 목록을 받아오는 중…', 'info');
      await Promise.all(Object.keys(s).map(k => A.refreshModels(k, true).catch(() => false))); App.render();
    } }, '저장')] });
    if (focusProv && ins[focusProv]) setTimeout(() => ins[focusProv].focus(), 50);
  };

  const QUICK = [
    { t: '오늘 업무 브리핑', q: '오늘 해야 할 업무와 일정을 우선순위 순으로 브리핑해 주세요. 마감이 임박한 것과 놓치기 쉬운 것을 짚어 주세요.', ctx: ['today', 'tasks'] },
    { t: '이번 주 우선순위', q: '진행 중인 업무를 마감일·우선순위 기준으로 이번 주에 처리할 순서를 정리하고, 하루 단위 계획을 제안해 주세요.', ctx: ['tasks', 'calendar'] },
    { t: '주간 업무 보고서', q: '진행 중 업무와 이번 주 일정을 바탕으로 주간 업무 보고서 초안을 작성해 주세요. (금주 실적 / 차주 계획 / 건의사항)', ctx: ['tasks', 'calendar'] },
    { t: '선택 업무 공문 초안', q: '선택한 업무 내용으로 내부결재 공문 초안을 작성해 주세요. 제목, 관련, 본문 항목, 붙임까지 포함해 주세요.', needTask: true },
    { t: '진행경과 요약', q: '선택한 업무의 진행경과를 날짜순으로 정리하고 다음 할 일을 제안해 주세요.', needTask: true },
    { t: '예산 집행 분석', q: '예산 집행 현황을 분석해 집행률이 낮거나 높은 계정과목과 남은 기간 집행 계획 시 주의할 점을 알려 주세요.', ctx: ['budget'] },
    { t: '날씨 대비 업무', q: '앞으로 7일 날씨를 보고 시설 관리 측면에서 미리 준비하거나 일정을 조정해야 할 업무를 알려 주세요.', ctx: ['weather', 'tasks'] },
  ];

  App.pages.ai = {
    render(root) {
      A.loadSecrets().then(s => { const st = document.getElementById('ai-key-state'); if (st) { const p = ai().provider; st.textContent = s[p] ? '● 연결됨' : '○ API 키 없음'; st.className = 'small ' + (s[p] ? 'ok' : 'muted'); } });
      if (App.Weather && !App.Weather.data) App.Weather.load().catch(() => {});
      const prov = ai().provider, P = PROV[prov];
      root.appendChild(App.pageHead('AI 비서', '업무·일정·예산 데이터를 함께 보내 질문할 수 있어요. ChatGPT · Gemini · Claude 중 선택하세요.', [
        h('button', { class: 'btn', onclick: () => A.keyModal(prov) }, App.ic('settings', 'sm'), 'API 키 설정'),
        h('button', { class: 'btn primary', onclick: newChat }, App.ic('plus', 'sm'), '새 대화')]));
      const lay = h('div', { class: 'ai-layout' });
      // 왼쪽: 대화 목록
      lay.appendChild(h('div', { class: 'ai-side' },
        h('div', { class: 'pop-label' }, '최근 대화'),
        ai().chats.length ? ai().chats.map(c => h('div', { class: 'ai-chat-item' + (c.id === A.chatId ? ' active' : ''), onclick: () => { A.chatId = c.id; App.render(); } },
          h('span', { class: 'prov-dot', style: `background:${PROV[c.provider] ? PROV[c.provider].color : '#999'}` }), h('span', { class: 'grow', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, c.title),
          h('button', { class: 'btn ghost xs icon', html: App.icon('x', 'xs'), title: '삭제', onclick: (e) => { e.stopPropagation(); ai().chats = ai().chats.filter(x => x !== c); if (A.chatId === c.id) A.chatId = null; App.save(); App.render(); } }))) : h('div', { class: 'muted small', style: 'padding:8px' }, '대화가 없습니다.')));
      // 가운데
      const main = h('div', { class: 'ai-main card' });
      const cache = (ai().modelCache || {})[prov];
      const opts = [...new Set([...(cache ? cache.list : []), ...P.models, ai().models[prov]].filter(Boolean))];
      const modelIn = h('select', { class: 'select sm', style: 'width:240px', title: cache ? `모델 ${cache.list.length}개 (자동으로 받아온 목록)` : 'API 키를 넣으면 모델 목록을 자동으로 받아옵니다', onchange: (e) => {
        if (e.target.value === '__custom') { App.prompt('모델 이름 직접 입력', ai().models[prov] || '').then(v => { if (v && v.trim()) { ai().models[prov] = v.trim(); App.save(); } App.render(); }); return; }
        ai().models[prov] = e.target.value; App.save(); } },
        opts.length ? opts.map(m => h('option', { value: m, selected: m === (ai().models[prov] || opts[0]) }, `${A.tier(prov, m).free ? '🟢' : '💳'} ${m} · ${A.tier(prov, m).t}`)) : h('option', { value: '' }, '모델 목록 없음 (API 키 필요)'),
        h('option', { value: '__custom' }, '직접 입력…'));
      const dl = null;
      A.refreshModels(prov).then(ch => { if (ch && App.current === 'ai') App.render(); }).catch(() => {});
      main.appendChild(h('div', { class: 'ai-top' },
        h('div', { class: 'seg' }, Object.entries(PROV).map(([k, p]) => h('button', { class: prov === k ? 'on' : '', onclick: () => { ai().provider = k; App.save(); App.render(); } }, h('span', { class: 'prov-dot', style: `background:${p.color}` }), p.name))),
        h('span', { id: 'ai-key-state', class: 'small muted' }, ''),
        h('div', { class: 'grow' }), h('span', { class: 'small muted' }, '모델'), modelIn,
        (() => { const tr = A.tier(prov, ai().models[prov] || opts[0]); return tr.t ? h('span', { class: 'tier ' + (tr.free ? 'free' : 'paid'), title: prov === 'openai' ? 'OpenAI API는 무료 사용량이 없고 사용한 만큼 요금이 나옵니다.' : prov === 'claude' ? 'Claude API는 사용한 만큼 요금이 나옵니다.' : tr.free ? 'Gemini Flash 계열은 하루 사용량 제한 안에서 무료로 쓸 수 있습니다.' : 'Gemini Pro 등은 결제 등록이 필요한 유료 모델입니다.' }, tr.t) : null; })(),
        h('button', { class: 'btn sm icon', title: '모델 목록 새로 받기', html: App.icon('refresh', 'sm'), onclick: async (e) => { e.currentTarget.disabled = true; await A.loadSecrets(); if (!A.secrets[prov]) { A.keyModal(prov); return; } const ok = await A.refreshModels(prov, true); App.render(); App.toast(ok ? `모델 ${(ai().modelCache[prov] || { list: [] }).list.length}개를 받아왔습니다.` : '목록을 받지 못했습니다. API 키를 확인해 주세요.', ok ? 'ok' : 'err'); } })));
      // 연결할 데이터
      const ctx = ai().ctx;
      const chip = (k, label) => h('button', { class: 'ctx-chip' + (ctx[k] ? ' on' : ''), onclick: () => { ctx[k] = !ctx[k]; App.save(); App.render(); } }, ctx[k] ? App.ic('check', 'xs') : App.ic('plus', 'xs'), label);
      const at = A.attachTask && App.db.tasks.find(t => t.id === A.attachTask);
      const taskSel = h('button', { class: 'ctx-chip' + (at ? ' on' : ''), onclick: (e) => {
        const list = App.db.tasks.filter(t => !App.Tasks.isDone(t));
        App.menu(e.currentTarget, [{ label: '질문에 함께 보낼 업무 선택' }, at ? { text: '선택 해제', icon: 'x', onClick: () => { A.attachTask = null; App.render(); } } : null, ...list.slice(0, 30).map(t => ({ text: t.name || '제목 없음', icon: 'file', onClick: () => { A.attachTask = t.id; App.render(); } }))].filter(Boolean));
      } }, App.ic('file', 'xs'), at ? '업무: ' + (at.name || '제목 없음') : '업무 하나 선택…');
      main.appendChild(h('div', { class: 'ai-ctx' }, h('span', { class: 'small muted' }, '함께 보낼 업무 데이터'), chip('today', '오늘 업무·일정'), chip('tasks', '진행 중 업무'), chip('calendar', '2주 일정'), chip('budget', '예산 현황'), chip('memos', '메모'), chip('weather', '7일 날씨'), taskSel,
        h('button', { class: 'link small', style: 'margin-left:auto', onclick: () => App.modal({ title: 'AI에게 함께 보내는 내용', width: 720, body: h('pre', { class: 'ctx-preview' }, A.context()) }) }, '보낼 내용 보기')));
      // 대화
      const chat = curChat();
      const msgs = h('div', { class: 'ai-msgs' });
      if (!chat || !chat.messages.length) {
        msgs.appendChild(h('div', { class: 'ai-empty' }, h('div', { class: 'ai-hero', html: App.icon('ai') }), h('div', { style: 'font-size:18px;font-weight:800;margin:10px 0 4px' }, '무엇을 도와드릴까요?'), h('div', { class: 'muted small' }, '아래 추천 질문을 누르거나 직접 입력하세요.'),
          h('div', { class: 'ai-quick' }, QUICK.map(qk => h('button', { class: 'quick', onclick: () => {
            if (qk.needTask && !A.attachTask) { App.toast("먼저 위에서 '업무 하나 선택…'으로 업무를 골라 주세요.", 'info'); return; }
            (qk.ctx || []).forEach(k => { ctx[k] = true; }); App.save(); A.send(qk.q);
          } }, qk.t)))));
      } else chat.messages.forEach(m => {
        if (m.role === 'user') msgs.appendChild(h('div', { class: 'msg user' }, h('div', { class: 'bubble' }, m.content)));
        else if (m.role === 'error') msgs.appendChild(h('div', { class: 'msg err' }, h('div', { class: 'bubble' }, App.ic('alert', 'sm'), ' ', m.content)));
        else msgs.appendChild(h('div', { class: 'msg bot' }, h('div', { class: 'who' }, h('span', { class: 'prov-dot', style: `background:${(PROV[m.provider] || P).color}` }), (PROV[m.provider] || P).name, h('span', { class: 'muted' }, ' · ' + (m.model || ''))),
          h('div', { class: 'bubble md', html: md(m.content) }),
          h('div', { class: 'msg-act' },
            h('button', { class: 'btn ghost xs', onclick: () => { navigator.clipboard.writeText(m.content); App.toast('복사되었습니다.'); } }, App.ic('copy', 'xs'), '복사'),
            h('button', { class: 'btn ghost xs', onclick: () => { App.db.memos.unshift({ id: U.uid(), title: 'AI: ' + (chat.title || '').slice(0, 30), body: m.content, pinned: false, createdAt: Date.now(), updatedAt: Date.now() }); App.save(); App.toast('메모로 저장했습니다.'); } }, App.ic('memo', 'xs'), '메모로 저장'),
            at ? h('button', { class: 'btn ghost xs', onclick: () => { at.body = (at.body ? at.body + '\n\n' : '') + m.content; App.Tasks.touch(at); App.save(); App.toast(`'${at.name}' 작업 설명에 추가했습니다.`); } }, App.ic('file', 'xs'), '업무 작업설명에 추가') : null)));
      });
      if (A.busy) msgs.appendChild(h('div', { class: 'msg bot' }, h('div', { class: 'bubble typing' }, h('i'), h('i'), h('i'))));
      main.appendChild(msgs);
      // 입력
      const ta = h('textarea', { class: 'ai-input', rows: 2, placeholder: `${P.name}에게 질문하기 (Enter 보내기 · Shift+Enter 줄바꿈)` });
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); const v = ta.value; ta.value = ''; A.send(v); } });
      main.appendChild(h('div', { class: 'ai-compose' }, ta,
        h('div', { class: 'col' },
          h('button', { class: 'btn primary', disabled: A.busy, onclick: () => { const v = ta.value; ta.value = ''; A.send(v); } }, App.ic('send', 'sm'), '보내기'),
          h('button', { class: 'btn sm ghost', title: 'API 키 없이: 질문과 업무 데이터를 복사한 뒤 웹사이트를 엽니다. 붙여넣기(Ctrl+V) 하세요.', onclick: () => {
            const q = ta.value.trim(); const text = `${A.system()}\n\n---\n질문: ${q || '(여기에 질문을 입력하세요)'}`;
            navigator.clipboard.writeText(text); window.api.openExternal(P.web); App.toast('복사했습니다. 웹사이트에서 Ctrl+V로 붙여넣으세요.', 'info');
          } }, '웹에서 열기 ↗'))));
      lay.appendChild(main);
      root.appendChild(lay);
      requestAnimationFrame(() => { msgs.scrollTop = msgs.scrollHeight; if (!A.busy) ta.focus(); });
    },
  };
})();
