/* 留言墙管理。单条操作就地更新，保留同页其他尚未保存的编辑。 */
(function () {
  'use strict';

  var Auth = window.UEMAdminAuth;
  var API = '../api/wall.php?action=';
  var list = document.getElementById('adminList');
  var totalCount = document.getElementById('adminTotalCount');
  var pagination = document.getElementById('adminPagination');
  var prev = document.getElementById('adminPrevPage');
  var next = document.getElementById('adminNextPage');
  var pageInfo = document.getElementById('adminPageInfo');
  var refresh = document.getElementById('adminRefreshBtn');
  var tabs = document.querySelectorAll('.admin-tab');
  var currentStatus = 'all';
  var page = 1;
  var pages = 1;
  var limit = 20;
  var total = 0;
  var request;
  var items = new Map();
  var pending = 0;
  var needsRefill = false;
  var esc = Auth.escapeHtml;

  function formatDate(ts) {
    var d = new Date(ts * 1000);
    return d.getFullYear() + '-' + Auth.pad(d.getMonth() + 1) + '-' + Auth.pad(d.getDate()) +
      ' ' + Auth.pad(d.getHours()) + ':' + Auth.pad(d.getMinutes());
  }

  function renderPagination() {
    totalCount.textContent = total;
    pages = Math.max(1, Math.ceil(total / limit));
    prev.disabled = page <= 1 || pending > 0;
    next.disabled = page >= pages || pending > 0;
    pageInfo.textContent = page + ' / ' + pages;
    pagination.style.display = pages > 1 ? 'flex' : 'none';
  }

  function rememberPage() {
    var url = new URL(location.href);
    if (currentStatus === 'all') url.searchParams.delete('status');
    else url.searchParams.set('status', currentStatus);
    if (page === 1) url.searchParams.delete('page');
    else url.searchParams.set('page', page);
    history.replaceState(history.state, '', url);
  }

  function hasChanges() {
    return Array.from(list.querySelectorAll('form')).some(function (form) {
      var item = items.get(Number(form.closest('article').dataset.id));
      return form.elements.nickname.value !== item.name || form.elements.content.value !== item.content;
    });
  }

  async function load(requestedPage, status) {
    if (pending || (hasChanges() && !window.confirm('放弃当前未保存的留言修改？'))) return;
    currentStatus = status || currentStatus;
    tabs.forEach(function (tab) {
      var active = tab.dataset.status === currentStatus;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', String(active));
    });

    if (request) request.abort();
    request = new AbortController();
    var signal = request.signal;
    list.innerHTML = '<div class="wall-loading" role="status">正在加载留言…</div>';
    pagination.style.display = 'none';
    totalCount.textContent = '—';
    needsRefill = false;
    try {
      var res = await Auth.api(API + 'admin_list&page=' + requestedPage + '&limit=' + limit + '&status=' + currentStatus, { signal: signal });
      if (signal.aborted) return;
      if (!res.success) throw new Error(res.error || '加载失败');
      if (requestedPage > Math.max(1, res.pages)) return load(Math.max(1, res.pages));
      total = res.total;
      page = res.page;
      items.clear();
      var cards = document.createDocumentFragment();
      res.data.forEach(function (item) {
        items.set(item.id, item);
        cards.appendChild(renderCard(item));
      });
      list.replaceChildren(cards);
      if (!items.size) list.innerHTML = '<div class="wall-empty">当前筛选条件下没有留言。</div>';
      renderPagination();
      rememberPage();
    } catch (err) {
      if (signal.aborted) return;
      list.innerHTML = '<div class="wall-empty" role="alert">' + esc(err.message || '加载失败') +
        ' <button class="btn btn-ghost btn-sm" type="button">重试</button></div>';
      list.querySelector('button').addEventListener('click', function () { load(requestedPage); });
    }
  }

  function renderCard(item) {
    var hidden = item.status === 'hidden';
    var card = document.createElement('article');
    card.className = 'admin-card' + (hidden ? ' is-hidden' : '');
    card.dataset.id = item.id;
    // 人工审核只修改公开状态，不能用当前状态推断上一次 AI 复审的结论。
    var reason = (item.review_reason || '').trim();
    card.innerHTML = '<div class="admin-card-header">' +
      '<div class="admin-card-meta">' +
        '<span class="admin-card-name">' + esc(item.name) + '</span>' +
        '<span class="admin-badge ' + (hidden ? 'is-hidden' : 'is-approved') + '">' + (hidden ? '已屏蔽' : '已通过') + '</span>' +
        '<time class="wall-card-time">' + formatDate(item.created_at) + '</time>' +
      '</div>' +
      '<div class="admin-card-actions">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="audit">' + (hidden ? '恢复' : '屏蔽') + '</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="edit">编辑</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="recheck">AI 复审</button>' +
        '<button type="button" class="btn btn-ghost btn-sm admin-btn-danger" data-act="delete">删除</button>' +
      '</div></div>' +
      '<div class="admin-card-body">' + esc(item.content).replace(/\n/g, '<br>') + '</div>' +
      '<p class="admin-card-reason' + (hidden ? ' is-rejected' : '') + (reason ? '' : ' is-empty') + '">' +
        '<span class="admin-card-reason-label">上次 AI 审核</span>' +
        (reason ? esc(reason) : '暂无记录，可通过「AI 复审」补充。') + '</p>' +
      '<div class="wall-form-message" role="status"></div>';
    return card;
  }

  function edit(card, item) {
    card.querySelector('.admin-card-actions').hidden = true;
    var body = card.querySelector('.admin-card-body');
    body.innerHTML = '<form class="wall-editor">' +
      '<label class="admin-edit-label">昵称<input name="nickname" class="form-input" required maxlength="20"></label>' +
      '<label class="admin-edit-label">内容<textarea name="content" class="form-textarea" rows="4" required maxlength="500"></textarea></label>' +
      '<div class="entry-actions">' +
        '<button type="submit" class="btn btn-primary btn-sm">保存</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="cancel">取消</button>' +
      '</div></form>';
    var fields = body.querySelector('form').elements;
    fields.nickname.value = item.name;
    fields.content.value = item.content;
    fields.content.focus();
  }

  function refill() {
    if (!pending && needsRefill && !list.querySelector('form')) load(Math.min(page, pages));
  }

  async function write(card, item, action, params) {
    if (card.hasAttribute('aria-busy')) return;
    pending++;
    card.setAttribute('aria-busy', 'true');
    var controls = card.querySelectorAll('button, input, textarea');
    controls.forEach(function (control) { control.disabled = true; });
    var message = card.querySelector('.wall-form-message');
    Auth.showMessage(message, action === 'recheck' ? 'AI 复审中…' : '提交中…', 'info');
    tabs.forEach(function (tab) { tab.disabled = true; });
    refresh.disabled = true;
    renderPagination();
    try {
      params.id = item.id;
      var res = await Auth.api(API + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params)
      });
      if (!res.success) throw new Error(res.error || '操作失败');
      Object.assign(item, res.data);
      if (action === 'delete' || (currentStatus !== 'all' && item.status !== currentStatus)) {
        items.delete(item.id);
        card.remove();
        total--;
        needsRefill = true;
      } else {
        var updated = renderCard(item);
        card.replaceWith(updated);
        if (document.activeElement === document.body) {
          updated.querySelector('[data-act="' + action + '"]').focus({ preventScroll: true });
        }
      }
      var state = item.status === 'approved' ? '已通过' : '已屏蔽';
      if (action === 'recheck' && !res.data.ai_available) {
        Auth.toast('AI 暂不可用，留言已屏蔽，请人工复核', 'error');
      } else {
        Auth.toast({ edit: '留言已保存', audit: '留言' + state, delete: '留言已删除', recheck: '复审完成，留言' + state }[action], 'success');
      }
    } catch (err) {
      Auth.showMessage(message, err.message || '操作失败，请重试', 'error');
      card.removeAttribute('aria-busy');
      controls.forEach(function (control) { control.disabled = false; });
    } finally {
      pending--;
      tabs.forEach(function (tab) { tab.disabled = pending > 0; });
      refresh.disabled = pending > 0;
      renderPagination();
      refill();
    }
  }

  list.addEventListener('click', function (e) {
    var button = e.target.closest('button[data-act]');
    if (!button || button.disabled) return;
    var card = button.closest('article');
    var item = items.get(Number(card.dataset.id));
    var action = button.dataset.act;
    if (action === 'edit') {
      Auth.showMessage(card.querySelector('.wall-form-message'), '');
      return edit(card, item);
    }
    if (action === 'cancel') {
      var original = renderCard(item);
      card.replaceWith(original);
      original.querySelector('[data-act="edit"]').focus({ preventScroll: true });
      return refill();
    }
    if (action === 'delete' && !window.confirm('确定删除「' + item.name + '」的这条留言？此操作不可撤销。')) return;
    if (action === 'recheck' && !window.confirm('重新审核「' + item.name + '」的留言？\n新的审核结果将更新公开状态与审核理由。如 AI 不可用，留言将被屏蔽。')) return;
    write(card, item, action, action === 'audit' ? { status: item.status === 'hidden' ? 'approved' : 'hidden' } : {});
  });

  list.addEventListener('submit', function (e) {
    e.preventDefault();
    var card = e.target.closest('article');
    var item = items.get(Number(card.dataset.id));
    var name = e.target.elements.nickname.value.trim();
    var content = e.target.elements.content.value.trim();
    if ((name !== item.name && Array.from(name).length < 2) || !content) {
      Auth.showMessage(card.querySelector('.wall-form-message'), '昵称需为 2 至 20 个字符，内容不能为空', 'error');
      return;
    }
    write(card, item, 'edit', { name: name, content: content });
  });

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      if (tab.dataset.status !== currentStatus) load(1, tab.dataset.status);
    });
  });
  refresh.addEventListener('click', function () { load(page); });
  prev.addEventListener('click', function () { if (page > 1) load(page - 1); });
  next.addEventListener('click', function () { if (page < pages) load(page + 1); });
  Auth.guardChanges(hasChanges, function () { return pending > 0; });
  Auth.requireAuth('wall').then(function () {
    var params = new URLSearchParams(location.search);
    var status = params.get('status');
    var requested = Number(params.get('page'));
    load(Number.isSafeInteger(requested) && requested > 0 ? requested : 1,
      status === 'approved' || status === 'hidden' ? status : 'all');
  }).catch(function () {});
})();
