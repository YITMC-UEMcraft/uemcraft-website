/* 用户与权限。仅超级管理员可见，角色、权限和标签的修改由接口返回该用户的最新资料。 */
(function () {
  'use strict';

  var Auth = window.UEMAdminAuth;
  var API = '../api/admin.php?action=';
  var status = document.getElementById('usersStatus');
  var list = document.getElementById('usersList');
  var search = document.getElementById('userSearch');
  var roleFilter = document.getElementById('userRoleFilter');
  var reset = document.getElementById('userReset');
  var esc = Auth.escapeHtml;
  var nodes = [];
  var users = new Map();
  var roles = { super_admin: '超级管理员', admin: '管理员', user: '普通用户' };
  var loaded = false;

  function formatTs(ts) {
    if (!ts) return '从未登录';
    var d = new Date(ts * 1000);
    return d.getFullYear() + '-' + Auth.pad(d.getMonth() + 1) + '-' + Auth.pad(d.getDate());
  }

  function chips(data, type) {
    return '<div class="admin-user-chips">' + data.map(function (value) {
      return '<span class="admin-user-chip ' + type + '">' + esc(value) + '</span>';
    }).join('') + '</div>';
  }

  function button(action, label, danger) {
    return '<button type="button" class="btn btn-ghost btn-sm' + (danger ? ' admin-btn-danger' : '') +
      '" data-act="' + action + '">' + label + '</button>';
  }

  function userRow(user) {
    var row = document.createElement('article');
    row.className = 'admin-user-row';
    row.dataset.id = user.id;
    row.dataset.role = user.role;
    var isAdmin = user.role === 'admin';
    var isSuper = user.role === 'super_admin';
    var name = user.nickname || '用户 ' + user.id;
    var permissions = nodes.filter(function (n) { return user.perms.includes(n.key); });
    var info = '<div class="admin-user-name"><span class="admin-user-name-text">' + esc(name) + '</span>' +
      '<span class="admin-role-badge is-' + esc(user.role) + '">' + roles[user.role] + '</span></div>' +
      '<div class="admin-user-meta">#' + user.id + '<span class="admin-meta-sep" aria-hidden="true"></span>' + esc(user.email || '未提供邮箱') +
      (user.player_name ? '<span class="admin-meta-sep" aria-hidden="true"></span>角色 ' + esc(user.player_name) : '') +
      '<span class="admin-meta-sep" aria-hidden="true"></span><span>' + (user.last_login_at ? '最近登录 ' : '') + formatTs(user.last_login_at) + '</span></div>';
    if (isAdmin) {
      info += permissions.length
        ? chips(permissions.map(function (n) { return n.label; }), '')
        : '<div class="admin-user-meta">尚未分配模块权限</div>';
    }
    if (user.tags.length) info += chips(user.tags, 'is-tag');

    var actions = isSuper ? '<span class="text-muted">当前账号</span>' : '';
    if (isAdmin) actions += button('perms', '分配权限');
    actions += button('tags', '编辑标签');
    if (!isSuper) {
      actions += isAdmin ? button('demote', '设为普通用户') : button('promote', '设为管理员');
      actions += button('transfer', '转交超管', true);
    }
    row.innerHTML = '<div class="admin-user-main">' + info + '</div>' +
      '<div class="admin-user-actions">' + actions + '</div>';
    return row;
  }

  // 只切换现有行的可见性，避免检索时销毁正在编辑的标签或权限。
  function filterUsers() {
    if (!loaded) return;
    var query = search.value.trim().toLowerCase();
    var role = roleFilter.value;
    var count = 0;
    reset.disabled = !(search.value || role);
    Array.from(list.children).forEach(function (row) {
      var u = users.get(Number(row.dataset.id));
      var fields = [u.nickname, u.email, u.player_name, '#' + u.id].concat(u.tags);
      row.hidden = (!!role && role !== u.role) || (!!query && !fields.join(' ').toLowerCase().includes(query));
      if (!row.hidden) count++;
    });
    status.hidden = count > 0;
    if (!count) status.textContent = users.size ? '未找到匹配的用户，请更换搜索词或重置筛选。' : '暂无用户';
    document.getElementById('userCount').textContent = (count === users.size ? '共 ' : count + ' / ') + users.size + ' 人';
  }

  async function loadAll() {
    status.textContent = '正在加载…';
    try {
      var results = await Promise.all([Auth.api(API + 'nodes'), Auth.api(API + 'users_list')]);
      if (!results[0].success) throw new Error(results[0].error || '权限节点加载失败');
      if (!results[1].success) throw new Error(results[1].error || '用户列表加载失败');
      nodes = results[0].data;
      var rows = document.createDocumentFragment();
      results[1].data.forEach(function (user) {
        users.set(user.id, user);
        rows.appendChild(userRow(user));
      });
      list.replaceChildren(rows);
      loaded = true;
      filterUsers();
    } catch (err) {
      status.innerHTML = esc(err.message || '加载失败') + ' ' + button('retry', '重试');
      status.querySelector('button').addEventListener('click', loadAll);
    }
  }

  function openEditor(row, user, type) {
    var form = document.createElement('form');
    var isTags = type === 'tags';
    form.className = isTags ? 'admin-user-tags-editor' : 'admin-user-perms';
    form.dataset.type = type;
    form.setAttribute('aria-label', isTags ? '编辑标签' : '分配权限');
    if (isTags) {
      form.innerHTML = '<label>用户标签（以逗号或空格分隔，最多 10 个，每个最多 16 字）' +
        '<input type="text" class="form-input" placeholder="建筑，红石，美工"></label>';
      form.querySelector('input').defaultValue = user.tags.join('，');
    } else {
      form.innerHTML = nodes.map(function (node) {
        return '<label class="admin-perm-option"><input type="checkbox" value="' + esc(node.key) + '"' +
          (user.perms.includes(node.key) ? ' checked' : '') + '>' + esc(node.label) + '</label>';
      }).join('');
    }
    form.insertAdjacentHTML('beforeend', '<div class="entry-actions">' +
      '<button type="submit" class="btn btn-primary btn-sm">保存' + (isTags ? '标签' : '权限') + '</button>' +
      button('cancel', '取消') + '<span class="wall-form-message" role="status"></span></div>');
    row.querySelector('.admin-user-actions').hidden = true;
    row.appendChild(form);
    form.querySelector('input, button').focus();
  }

  function hasChanges() {
    return Array.from(list.querySelectorAll('form input')).some(function (input) {
      return input.type === 'checkbox' ? input.checked !== input.defaultChecked : input.value !== input.defaultValue;
    });
  }

  function isSaving() {
    return !!list.querySelector('[aria-busy="true"]');
  }

  async function save(row, user, action, params, message) {
    var transferring = action === 'transfer_super';
    var scope = transferring ? list : row;
    var controls = scope.querySelectorAll('button, input');
    var feedback = row.querySelector('.wall-form-message');
    controls.forEach(function (control) { control.disabled = true; });
    scope.setAttribute('aria-busy', 'true');
    Auth.showMessage(feedback, '保存中…', 'info');
    try {
      params.user_id = user.id;
      var result = await Auth.api(API + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params)
      });
      if (!result.success) throw new Error(result.error || '操作失败');
      if (transferring) {
        Auth.toast('已转交超级管理员，即将离开后台', 'success');
        window.setTimeout(function () { window.location.replace('/index.html'); }, 1100);
        return;
      }
      users.set(user.id, result.data);
      var updated = userRow(result.data);
      row.replaceWith(updated);
      filterUsers();
      Auth.toast(message, 'success');
      if (updated.hidden) {
        roleFilter.focus();
      } else if (action === 'set_role' && params.role === 'admin') {
        openEditor(updated, result.data, 'perms');
      } else {
        updated.querySelector('button').focus({ preventScroll: true });
      }
    } catch (err) {
      controls.forEach(function (control) { control.disabled = false; });
      scope.removeAttribute('aria-busy');
      var error = err.message || '操作失败，请重试';
      if (feedback) Auth.showMessage(feedback, error, 'error');
      else Auth.toast(error, 'error');
    }
  }

  list.addEventListener('submit', function (e) {
    e.preventDefault();
    var form = e.target;
    var row = form.closest('.admin-user-row');
    if (row.closest('[aria-busy="true"]')) return;
    var user = users.get(Number(row.dataset.id));
    if (form.dataset.type === 'tags') {
      var tags = Array.from(new Set(form.querySelector('input').value.split(/[,，、\s]+/).filter(Boolean)));
      if (tags.length > 10 || tags.some(function (tag) { return Array.from(tag).length > 16; })) {
        Auth.showMessage(form.querySelector('.wall-form-message'), '最多 10 个标签，每个最多 16 字', 'error');
        return;
      }
      save(row, user, 'set_tags', { tags: tags }, '标签已保存');
    } else {
      var permissions = Array.from(form.querySelectorAll('input:checked'), function (input) { return input.value; });
      save(row, user, 'set_perms', { nodes: permissions }, '权限已保存');
    }
  });

  list.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn || btn.disabled) return;
    var row = btn.closest('.admin-user-row');
    var user = users.get(Number(row.dataset.id));
    var act = btn.dataset.act;
    if (act === 'cancel') {
      var form = btn.closest('form');
      var trigger = row.querySelector('[data-act="' + form.dataset.type + '"]');
      row.querySelector('.admin-user-actions').hidden = false;
      form.remove();
      trigger.focus();
      return;
    }
    if (act === 'perms' || act === 'tags') return openEditor(row, user, act);

    var target = '「' + (user.nickname || '未命名用户') + '」(#' + user.id + (user.email ? ' / ' + user.email : '') + ')';
    if (act === 'transfer') {
      if (isSaving()) return Auth.toast('请等待其他操作完成', 'info');
      if (hasChanges()) return Auth.toast('请先保存或取消其他用户的修改', 'info');
      if (window.confirm('确认将超级管理员身份转交给' + target + '？\n转交后你将变为普通用户，失去全部后台权限，无法自行撤销。')) {
        save(row, user, 'transfer_super', {});
      }
    } else if (act === 'promote' || act === 'demote') {
      var promote = act === 'promote';
      var prompt = promote ? '设为管理员？还需勾选并保存模块权限。' : '设为普通用户？其模块权限将被清空。';
      if (window.confirm('确定将' + target + prompt)) {
        save(row, user, 'set_role', { role: promote ? 'admin' : 'user' }, promote ? '已设为管理员，请分配权限' : '已设为普通用户');
      }
    }
  });

  search.addEventListener('input', filterUsers);
  roleFilter.addEventListener('change', filterUsers);
  reset.addEventListener('click', function () {
    search.value = roleFilter.value = '';
    filterUsers();
    search.focus();
  });

  Auth.guardChanges(hasChanges, isSaving);
  Auth.requireAuth(null, true).then(loadAll).catch(function () {});
})();
