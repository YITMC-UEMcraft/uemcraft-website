/* 首页统计与发展历程共用的有序条目编辑器，字段名与各自的 PHP 接口一致。 */
(function () {
  'use strict';

  var Auth = window.UEMAdminAuth;
  var stats = !!document.getElementById('statForm');
  var node = stats ? 'stats' : 'timeline';
  var prefix = stats ? 'stat' : 'timeline';
  var noun = stats ? '数据' : '节点';
  var api = '../api/' + node + '.php?action=';
  var form = el('Form');
  var list = el('List');
  var status = el('Status');
  var add = document.getElementById(stats ? 'addStatBtn' : 'addTimelineBtn');
  var entries = [];
  var editing = null;
  var initial = '';
  var busy = false;
  var saving = false;

  function el(suffix) {
    return document.getElementById(prefix + suffix);
  }

  function lock(value) {
    busy = value;
    add.disabled = value;
    Array.from(form.elements).forEach(function (field) { field.disabled = value; });
    list.querySelectorAll('button').forEach(function (button) { button.disabled = value; });
  }

  function render() {
    el('Total').textContent = entries.length;
    status.hidden = true;
    var esc = Auth.escapeHtml;
    list.innerHTML = entries.map(function (item) {
      var detail = stats
        ? '<span class="entry-value">' + esc(item.value) + '</span>'
        : '<span class="entry-date">' + esc(item.date_label || '未填日期') + '</span>';
      return '<div class="admin-list-row" data-id="' + item.id + '">' +
        '<span class="entry-order">排序 ' + item.sort_order + '</span>' +
        '<div class="admin-list-main">' +
          '<div class="entry-title"><strong>' + esc(stats ? item.label : item.title) + '</strong>' + detail + '</div>' +
          (item.description ? '<div class="text-muted entry-desc">' + esc(item.description) + '</div>' : '') +
        '</div><div class="admin-list-actions">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-act="edit">编辑</button>' +
          '<button type="button" class="btn btn-ghost btn-sm admin-btn-danger" data-act="del">删除</button>' +
        '</div></div>';
    }).join('') || '<div class="wall-empty">暂无' + noun + '，点击「新增' + noun + '」开始添加。</div>';
  }

  async function load() {
    lock(true);
    status.hidden = false;
    status.textContent = '正在加载…';
    try {
      var result = await Auth.api(api + 'admin_list');
      if (!result.success) throw new Error(result.error || '加载失败');
      entries = result.data;
      render();
    } catch (err) {
      list.replaceChildren();
      el('Total').textContent = '—';
      status.innerHTML = Auth.escapeHtml(err.message || '加载失败') +
        ' <button type="button" class="btn btn-ghost btn-sm">重试</button>';
      status.querySelector('button').addEventListener('click', load);
    } finally {
      lock(false);
    }
  }

  function readFields() {
    var data = {};
    new FormData(form).forEach(function (value, name) { data[name] = value.trim(); });
    data.sort_order = Number(data.sort_order);
    return data;
  }

  function hasChanges() {
    return !busy && !form.hidden && JSON.stringify(readFields()) !== initial;
  }

  function highlight(item) {
    list.querySelectorAll('.admin-list-row').forEach(function (row) {
      row.classList.toggle('is-editing', !!item && Number(row.dataset.id) === item.id);
    });
  }

  function openForm(item) {
    if (busy) return;
    if (form.hidden || editing !== item) {
      if (hasChanges() && !window.confirm('放弃当前未保存的修改？')) return;
      editing = item;
      form.reset();
      if (item) {
        form.querySelectorAll('[name]').forEach(function (field) { field.value = item[field.name]; });
      } else if (entries.length) {
        el('Sort').value = entries[entries.length - 1].sort_order + 1;
      }
      initial = JSON.stringify(readFields());
      el('Heading').textContent = (item ? '编辑' : '新增') + noun;
      el('SaveBtn').textContent = item ? '保存修改' : '新增';
      Auth.showMessage(el('Message'), '');
      form.hidden = false;
      highlight(item);
    }
    form.querySelector('input').focus();
    form.scrollIntoView({ block: 'nearest' });
  }

  function closeForm() {
    var origin = editing && list.querySelector('[data-id="' + editing.id + '"] [data-act="edit"]');
    form.hidden = true;
    editing = null;
    highlight(null);
    if (!busy) (origin || add).focus();
  }

  async function write(action, payload) {
    if (busy) return;
    lock(true);
    saving = true;
    var deleting = action === 'delete';
    Auth.showMessage(el('Message'), deleting ? '删除中…' : '保存中…', 'info');
    try {
      var result = await Auth.api(api + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!result.success) throw new Error(result.error || '操作失败');
      var msg = deleting ? '已删除' : '已保存';
      saving = false;
      Auth.showMessage(el('Message'), msg, 'success');
      Auth.toast(msg, 'success');
      if (!deleting || (editing && editing.id === payload.id)) closeForm();
      await load();
      highlight(editing);
      var id = result.data && result.data.id;
      var target = id && list.querySelector('[data-id="' + id + '"] [data-act="edit"]');
      (target || add).focus({ preventScroll: true });
    } catch (err) {
      var error = err.message || '操作失败，请重试';
      Auth.showMessage(el('Message'), error, 'error');
      Auth.toast(error, 'error');
    } finally {
      saving = false;
      lock(false);
    }
  }

  add.addEventListener('click', function () { openForm(null); });
  el('CancelBtn').addEventListener('click', function () {
    if (hasChanges() && !window.confirm('放弃当前未保存的修改？')) return;
    closeForm();
    Auth.showMessage(el('Message'), '');
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (form.hidden || busy) return;
    var data = readFields();
    if (editing) data.id = editing.id;
    write(editing ? 'update' : 'create', data);
  });

  list.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn || busy) return;
    var id = Number(btn.closest('[data-id]').dataset.id);
    var item = entries.find(function (entry) { return entry.id === id; });
    if (!item) return;
    if (btn.dataset.act === 'edit') return openForm(item);
    if (window.confirm('确定删除「' + (stats ? item.label : item.title) + '」？此操作不可撤销。')) {
      write('delete', { id: id });
    }
  });

  Auth.guardChanges(hasChanges, function () { return saving; });
  lock(true);
  Auth.requireAuth(node).then(load).catch(function () {});
})();
