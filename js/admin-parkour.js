/* 跑酷榜单管理。一次上传仅可导入一张地图，同文件名、同 courseId 会覆盖已有榜单。 */
(function () {
  'use strict';

  var Auth = window.UEMAdminAuth;
  var API = '../api/parkour.php?action=';
  var list = document.getElementById('mapsList');
  var uploadForm = document.getElementById('uploadForm');
  var file = document.getElementById('dbFile');
  var uploadMessage = document.getElementById('uploadMessage');
  var importForm = document.getElementById('importCard');
  var importMessage = document.getElementById('importMessage');
  var course = document.getElementById('courseSelect');
  var displayName = document.getElementById('displayName');
  var closeDate = document.getElementById('closeDate');
  var upload = null;
  var maps = [];
  var busy = false;
  var saving = false;

  function lock(value) {
    busy = value;
    document.querySelectorAll('#main button, #main input, #main select').forEach(function (control) {
      control.disabled = value;
    });
  }

  async function post(action, body) {
    var options = { method: 'POST', body: body };
    if (!(body instanceof FormData)) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(body);
    }
    saving = true;
    try {
      var result = await Auth.api(API + action, options);
      if (!result.success) throw new Error(result.error || '操作失败，请重试');
      return result.data;
    } finally {
      saving = false;
    }
  }

  function dateString(ts) {
    // PHP 按 Asia/Shanghai 解析封榜日，跨时区管理时仍显示相同日期。
    return ts ? new Date(ts * 1000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }) : '';
  }

  function renderMap(map) {
    var esc = Auth.escapeHtml;
    var published = map.status === 'published';
    var close = map.close_at ? '封榜日期 ' + dateString(map.close_at) : '未设封榜日期';
    return '<article class="admin-list-row" data-id="' + map.id + '">' +
      '<div class="admin-list-main">' +
        '<div class="entry-title"><strong>' + esc(map.display_name) + '</strong>' +
        '<span class="admin-badge ' + (published ? 'is-approved' : '') + '">' + (published ? '已发布' : '草稿') + '</span></div>' +
        '<div class="text-muted">' + map.record_count + ' 条记录<span class="admin-meta-sep" aria-hidden="true"></span>' + close + '</div>' +
        '<div class="text-muted">来源 ' + esc(map.source_file) + '<span class="admin-meta-sep" aria-hidden="true"></span>#' + map.source_course_id + ' ' + esc(map.source_name) + '</div>' +
      '</div><div class="admin-list-actions">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-action="edit">编辑</button>' +
        '<button type="button" class="btn btn-ghost btn-sm admin-btn-danger" data-action="delete">删除</button>' +
      '</div></article>';
  }

  async function loadMaps() {
    lock(true);
    list.innerHTML = '<div class="wall-loading" role="status">正在加载…</div>';
    try {
      var result = await Auth.api(API + 'admin_maps');
      if (!result.success) throw new Error(result.error || '加载失败');
      maps = result.data;
      list.innerHTML = maps.map(renderMap).join('') || '<div class="wall-empty">暂无已导入的排行榜</div>';
    } catch (err) {
      maps = null;
      list.innerHTML = '<div class="wall-empty" role="alert">' + Auth.escapeHtml(err.message || '加载失败') +
        ' <button class="btn btn-ghost btn-sm" type="button">重试</button></div>';
      list.querySelector('button').addEventListener('click', loadMaps);
    } finally {
      lock(false);
      if (upload) updateHint();
    }
  }

  function existingMap() {
    return maps && maps.find(function (map) {
      return map.source_file === upload.original_name && map.source_course_id === Number(course.value);
    });
  }

  function updateHint() {
    var existing = existingMap();
    var hint = document.getElementById('importHint');
    if (existing) {
      hint.textContent = '导入将覆盖「' + existing.display_name + '」的 ' + existing.record_count + ' 条记录，并立即发布。';
    } else if (!maps) {
      hint.textContent = '未能读取已有排行榜，请重试。导入可能会覆盖已有记录。';
    } else {
      hint.textContent = '导入后立即发布。同文件名且地图编号相同时，已有记录会被替换。';
    }
    hint.classList.toggle('has-warning', !!existing || !maps);
  }

  function chooseCourse() {
    var existing = existingMap();
    displayName.value = existing ? existing.display_name : upload.courses[course.selectedIndex].name;
    closeDate.value = existing ? dateString(existing.close_at) : '';
    displayName.defaultValue = displayName.value;
    closeDate.defaultValue = closeDate.value;
    Auth.showMessage(importMessage, '');
    updateHint();
  }

  function clearUpload() {
    upload = null;
    importForm.hidden = true;
    importForm.reset();
    course.replaceChildren();
    Auth.showMessage(uploadMessage, '');
  }

  file.addEventListener('change', clearUpload);
  course.addEventListener('change', chooseCourse);

  uploadForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (busy) return;
    clearUpload();
    var db = file.files[0];
    if (!db || !db.size || db.size > 50 * 1024 * 1024) {
      Auth.showMessage(uploadMessage, '请选择不超过 50 MB 的非空数据库文件', 'error');
      return;
    }
    var body = new FormData(uploadForm);
    lock(true);
    Auth.showMessage(uploadMessage, '正在上传并解析…', 'info');
    try {
      var result = await post('upload_db', body);
      result.courses = result.courses.filter(function (c) { return c.courseId > 0; });
      if (!result.courses.length) throw new Error('数据库中没有可导入的地图');
      upload = result;
      upload.courses.forEach(function (c) {
        course.add(new Option('#' + c.courseId + ' ' + c.name + '（' + c.recordCount + ' 条）', c.courseId));
      });
      importForm.hidden = false;
      chooseCourse();
      Auth.showMessage(uploadMessage, '解析成功，共 ' + upload.courses.length + ' 张地图', 'success');
    } catch (err) {
      Auth.showMessage(uploadMessage, err.message || '上传失败', 'error');
    } finally {
      lock(false);
    }
  });

  importForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!upload || busy) return;
    if (list.querySelector('form')) return Auth.toast('请先保存或取消排行榜编辑', 'info');
    var existing = existingMap();
    if (existing || !maps) {
      var target = existing ? '「' + existing.display_name + '」的 ' + existing.record_count + ' 条记录' : '可能已存在的同名文件、同编号地图记录';
      if (!window.confirm('继续导入将覆盖' + target + '，并立即发布。此操作不可撤销，确认继续？')) return;
    }
    lock(true);
    Auth.showMessage(importMessage, '正在导入…', 'info');
    try {
      var data = await post('import_course', {
        upload_token: upload.upload_token,
        course_id: Number(course.value),
        display_name: displayName.value.trim(),
        close_date: closeDate.value
      });
      clearUpload();
      uploadForm.reset();
      Auth.showMessage(uploadMessage, '已发布「' + data.display_name + '」，导入 ' + data.imported + ' 条记录。', 'success');
      await loadMaps();
    } catch (err) {
      Auth.showMessage(importMessage, err.message || '导入失败', 'error');
    } finally {
      lock(false);
    }
  });

  list.addEventListener('click', async function (e) {
    var button = e.target.closest('button[data-action]');
    if (!button || busy) return;
    var row = button.closest('article');
    var map = maps.find(function (item) { return item.id === Number(row.dataset.id); });
    var action = button.dataset.action;
    if (action === 'cancel') {
      row.querySelector('form').remove();
      row.classList.remove('is-editing');
      row.querySelector('.admin-list-actions').hidden = false;
      row.querySelector('button').focus();
      return;
    }
    var editor = list.querySelector('form');
    if (editor) {
      Auth.toast('请先保存或取消正在编辑的排行榜', 'info');
      editor.querySelector('input').focus();
      return;
    }
    if (action === 'edit') {
      row.classList.add('is-editing');
      row.querySelector('.admin-list-actions').hidden = true;
      row.appendChild(document.getElementById('mapEditor').content.cloneNode(true));
      var fields = row.querySelector('form').elements;
      fields.display_name.value = map.display_name;
      fields.close_date.value = dateString(map.close_at);
      fields.status.value = map.status;
      fields.display_name.focus();
      return;
    }
    if (action === 'delete') {
      if (!window.confirm('确定删除「' + map.display_name + '」及全部 ' + map.record_count + ' 条记录？此操作不可撤销。')) return;
      lock(true);
      try {
        await post('delete', { id: map.id });
        Auth.toast('排行榜已删除', 'success');
        await loadMaps();
      } catch (err) {
        Auth.toast(err.message || '删除失败', 'error');
      } finally {
        lock(false);
      }
    }
  });

  list.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (busy) return;
    var form = e.target;
    var message = form.querySelector('.wall-form-message');
    var id = Number(form.closest('article').dataset.id);
    lock(true);
    Auth.showMessage(message, '保存中…', 'info');
    try {
      await post('admin_update', {
        id: id,
        display_name: form.elements.display_name.value.trim(),
        close_date: form.elements.close_date.value,
        status: form.elements.status.value
      });
      Auth.toast('排行榜已更新', 'success');
      await loadMaps();
      var origin = list.querySelector('[data-id="' + id + '"] button');
      if (origin) origin.focus();
    } catch (err) {
      Auth.showMessage(message, err.message || '保存失败', 'error');
    } finally {
      lock(false);
    }
  });

  Auth.guardChanges(function () {
    if (upload && (displayName.value !== displayName.defaultValue || closeDate.value !== closeDate.defaultValue)) return true;
    var editor = list.querySelector('form');
    if (!editor) return false;
    var id = Number(editor.closest('article').dataset.id);
    var map = maps.find(function (item) { return item.id === id; });
    return editor.elements.display_name.value !== map.display_name ||
      editor.elements.close_date.value !== dateString(map.close_at) || editor.elements.status.value !== map.status;
  }, function () { return saving; });
  lock(true);
  Auth.requireAuth('parkour').then(loadMaps).catch(function () {});
})();
