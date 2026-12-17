// 구글 로그인에서 돌아오는 곳: 결과를 넘겨주고 원래 화면으로 이동
(function () {
  try { localStorage.setItem('dp.oauth.cb', location.search || '?error=none'); } catch (e) { /* */ }
  var back = 'index.html';
  try { back = (JSON.parse(localStorage.getItem('dp.oauth.pending') || '{}').back) || back; } catch (e) { /* */ }
  location.replace(back);
})();
