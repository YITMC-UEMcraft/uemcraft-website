/* 只允许登录后回到本站的后台页面。 */
(function () {
  'use strict';
  var Auth = window.UEMAdminAuth;
  var params = new URLSearchParams(location.search);
  var target = params.get('return') || '/admin/';
  if (!/^\/admin\/(?!login\.html)(?:[a-z-]+\.html)?(?:[?#][^\r\n\\]*)?$/.test(target) || encodeURI(target).length > 500) {
    target = '/admin/';
  }
  var message = document.getElementById('loginMessage');
  var login = document.getElementById('loginBtn');
  var logout = document.getElementById('logoutBtn');
  var retry = document.getElementById('loginRetry');
  login.href = '/api/auth.php?action=login&return=' + encodeURIComponent(target);
  logout.addEventListener('click', Auth.logout);

  async function check() {
    retry.hidden = true;
    login.hidden = true;
    Auth.showMessage(message, '正在检查登录状态…', 'info');
    try {
      var user = await Auth.session();
      if (!user) {
        message.textContent = '';
        login.hidden = false;
        return;
      }
      if (Auth.isAdminRole(user)) {
        if (!params.has('denied')) { location.replace(target); return; }
        login.textContent = '返回仪表盘';
        login.href = '/admin/';
        login.hidden = false;
      }
      logout.hidden = false;
      document.getElementById('loginHint').hidden = true;
      Auth.showMessage(message, '当前账号（' + (user.nickname || '未命名用户') + '）没有访问此页面的权限。请联系超级管理员分配权限。', 'error');
    } catch (e) {
      Auth.showMessage(message, '暂时无法检查登录状态，请检查网络后重试。', 'error');
      retry.hidden = false;
    }
  }
  retry.addEventListener('click', check);
  check();
})();
