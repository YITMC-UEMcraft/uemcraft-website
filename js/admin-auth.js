/* /admin/ 共用会话和请求工具。权限最终由每个 PHP 接口校验。 */
window.UEMAdminAuth = (function () {
  'use strict';

  var sessionRequest;
  var loggingOut = false;

  // 外壳和页面模块共享同一个进行中的请求。网络失败与未登录分别处理。
  function session() {
    if (!sessionRequest) {
      var controller = new AbortController();
      var timeout = setTimeout(function () { controller.abort(); }, 12000);
      sessionRequest = fetch('/api/auth.php?action=me', {
        credentials: 'same-origin', cache: 'no-store', signal: controller.signal
      }).then(async function (res) {
        if (res.status === 401) return null;
        var json = await res.json();
        if (!res.ok || !json.success || !json.data) throw new Error('会话读取失败');
        return json.data;
      }).catch(function (err) {
        sessionRequest = null;
        throw err;
      }).finally(function () { clearTimeout(timeout); });
    }
    return sessionRequest;
  }

  function isAdminRole(user) {
    return !!user && (user.role === 'admin' || user.role === 'super_admin');
  }

  function can(user, node) {
    return isAdminRole(user) && (user.role === 'super_admin' || !node || (user.perms || []).includes(node));
  }

  var redirecting = false;
  function redirectToLogin(query) {
    if (redirecting) return;
    redirecting = true;
    // 外壳与页面可能同时发现会话过期。若用户取消离开，允许下次重试。
    setTimeout(function () { redirecting = false; }, 1000);
    var back = location.pathname + location.search + location.hash;
    var suffix = location.pathname.endsWith('/login.html') || back === '/admin/'
      ? '' : '?return=' + encodeURIComponent(back);
    location.replace('/admin/login.html' + (query || suffix));
  }

  async function requireAuth(node, superOnly) {
    var user = await session();
    if (!user || !can(user, node) || (superOnly && user.role !== 'super_admin')) {
      redirectToLogin(user ? '?denied=1' : '');
      var err = new Error(user ? '没有该模块的操作权限' : '请先登录');
      err.redirected = true;
      throw err;
    }
    return user;
  }

  // 保留业务错误的 JSON，调用方可读取 success 和 error。
  async function api(url, options) {
    var res;
    try {
      res = await fetch(url, Object.assign({ cache: 'no-store' }, options, { credentials: 'same-origin' }));
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      throw new Error('网络连接失败，请检查网络后重试');
    }
    if (res.status === 401) {
      sessionRequest = null;
      redirectToLogin();
      var expired = new Error('登录已过期，请重新登录');
      expired.redirected = true;
      throw expired;
    }
    var json;
    try { json = await res.json(); } catch (e) {
      if (e.name === 'AbortError') throw e;
      if (res.status === 413) throw new Error('上传文件过大，请缩小文件后重试');
    }
    if (res.status === 403) {
      var err = new Error((json && json.error) || '没有操作权限');
      err.forbidden = true;
      throw err;
    }
    if (!json || (!res.ok && json.success)) throw new Error('服务器响应异常（' + res.status + '），请稍后重试');
    return json;
  }

  async function logout() {
    if (loggingOut || !window.dispatchEvent(new Event('admin:beforelogout', { cancelable: true }))) return;
    loggingOut = true;
    var btn = document.getElementById('logoutBtn');
    if (btn) btn.disabled = true;
    try {
      var res = await fetch('/api/auth.php?action=logout', { method: 'POST', credentials: 'same-origin' });
      if (res.status !== 401 && (!res.ok || !(await res.json()).success)) throw new Error();
      sessionRequest = null;
      location.replace('/admin/login.html');
    } catch (e) {
      loggingOut = false;
      if (btn) btn.disabled = false;
      toast('退出失败，请检查网络后重试', 'error');
    }
  }

  // 退出前先询问，避免先销毁会话再弹出浏览器的离开提示。
  function guardChanges(hasChanges, isBusy) {
    window.addEventListener('beforeunload', function (e) {
      if (!loggingOut && (hasChanges() || (isBusy && isBusy()))) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
    window.addEventListener('admin:beforelogout', function (e) {
      if (isBusy && isBusy()) {
        e.preventDefault();
        toast('操作尚未完成，请稍后再退出');
      } else if (hasChanges() && !window.confirm('更改尚未保存，确定放弃更改并退出登录吗？')) {
        e.preventDefault();
      }
    });
  }

  function toast(text, type) {
    var region = document.getElementById('adminNotices');
    if (!region) {
      region = document.createElement('div');
      region.id = 'adminNotices';
      document.body.appendChild(region);
    }
    var el = document.createElement('div');
    el.className = 'admin-notice is-' + (type || 'info');
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.textContent = text;
    region.appendChild(el);
    setTimeout(function () { el.remove(); }, type === 'error' ? 6000 : 3000);
  }

  return {
    session: session,
    isAdminRole: isAdminRole,
    can: can,
    gate: requireAuth,
    api: api,
    requireAuth: requireAuth,
    logout: logout,
    redirectToLogin: redirectToLogin,
    toast: toast,
    guardChanges: guardChanges,
    escapeHtml: window.UEMUtils.escapeHtml,
    setText: window.UEMUtils.setText,
    showMessage: window.UEMUtils.showMessage,
    pad: window.UEMUtils.pad
  };
})();
