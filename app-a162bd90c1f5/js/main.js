/* 시작 */
'use strict';
(async () => {
  try { App.account = await window.api.auth.current(); } catch (e) { App.account = {}; }
  await App.load();
  if (!App.db) return;
  App.applyTheme();
  try { await App.refreshGoogle(); } catch (e) { /* ignore */ }
  const info = await window.api.info();
  document.title = `Daily Pad v${info.version}`; App.version = info.version;
  const foot = document.getElementById('sideFoot');
  foot.innerHTML = '';
  foot.appendChild(App.h('div', { class: 'side-user' },
    App.h('div', { class: 'side-ava' }, String((App.account && App.account.id) || '?').slice(0, 1).toUpperCase()),
    App.h('div', { class: 'grow', style: 'min-width:0' }, App.h('div', { class: 'side-uid' }, (App.account && App.account.id) || ''), App.h('div', { class: 'side-ver' }, `v${info.version} · 암호화 보관`)),
    App.h('button', { class: 'side-out', title: '로그아웃', html: App.icon('logout', 'sm'), onclick: () => App.logout() })));
  foot.insertBefore(App.Sync.badge(), foot.firstChild);
  foot.insertBefore(App.Update.badge(), foot.firstChild);
  App.go('dashboard'); // 시작 화면은 항상 대시보드
  App.Sync.start();
  // v3.3.0: 구글이 연결된 계정이면 로그인용 보조 키를 확인 (3.2.x에서 올라왔거나 드라이브 기록을 지운 경우 다시 만듦)
  setTimeout(async () => { try { if (App.google && App.google.loggedIn && window.api.googleUnlockEnsure) { const had = App.google.unlock; const r = await window.api.googleUnlockEnsure(); if (r && r.ok && (!had || r.created)) { await App.refreshGoogle(); if (!had) App.toast('이제 로그인 창에서 [Google로 로그인]도 쓸 수 있습니다.'); } } } catch (e) { /* 다음 실행 때 다시 */ } }, 6000);
  App.Update.start();
  // v3.3.3 아이폰·아이패드 웹 앱: 구글 로그인 페이지에서 돌아온 경우 이어서 처리
  if (window.api.googleResume) { try { const gr = await window.api.googleResume(); if (gr) {
    if (!gr.ok) App.toast(gr.error || '구글 로그인에 실패했습니다.', 'err');
    else { await App.refreshGoogle(); App.render();
      if (gr.pair) await App.Sync.pairFromText(gr.pair);
      else if (gr.calendar) App.toast('구글 캘린더 권한을 허용했습니다.');
      else { App.toast(gr.unlock ? '구글 계정을 연결했습니다. 이제 로그인 창에서 [Google로 로그인]도 쓸 수 있습니다.' : '구글 계정으로 로그인했습니다.'); if (!App.Sync.cfg().enabled) { await App.Sync.setup(); App.render(); } } }
  } } catch (e) { /* ignore */ } }
  // 날짜가 바뀌면 (@오늘 → @어제 등) 화면 갱신
  let day = App.U.today();
  setInterval(() => { if (App.U.today() !== day) { day = App.U.today(); App.render(); } }, 60000);
})();
