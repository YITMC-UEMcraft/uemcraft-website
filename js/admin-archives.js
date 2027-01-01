/* ZIP 文件管理。每次只发送一个 Blob 分片，保留最后一次确认的位置供重试。 */
(function () {
  'use strict';

  const Auth = window.UEMAdminAuth;
  const endpoint = '/api/archives.php?action=';
  const byId = id => document.getElementById(id);
  const zone = byId('uploadZone');
  const input = byId('fileInput');
  const start = byId('startUpload');
  const cancel = byId('cancelUpload');
  const status = byId('uploadStatus');
  const progress = byId('uploadProgress');
  const search = byId('listSearch');
  const list = byId('archiveList');
  const refresh = byId('refreshBtn');
  let files = [];
  let limit = 0;
  let task;
  let busy = false;
  let deleting = false;
  let request = 0;

  function size(bytes) {
    const power = Math.min(3, Math.floor(Math.log2(bytes || 1) / 10));
    return Number((bytes / 1024 ** power).toFixed(2)) + ' ' + ['B', 'KiB', 'MiB', 'GiB'][power];
  }

  function render() {
    const query = search.value.trim().toLowerCase();
    const filtered = files.filter(file => file.name.toLowerCase().includes(query) || file.sha1.includes(query));
    const total = filtered.reduce((sum, file) => sum + file.size, 0);
    byId('archiveCount').textContent = (query ? '匹配 ' : '共 ') + filtered.length + ' 个文件 · ' + size(total);
    list.innerHTML = filtered.map(file => {
      const date = new Date(file.created_at * 1000).toLocaleString('zh-CN', { hour12: false });
      const name = Auth.escapeHtml(file.name);
      return '<article class="admin-card list-entry" data-id="' + file.id + '">' +
        '<div class="entry-content"><a class="admin-card-name" href="' + file.url + '" download="' + name + '">' + name + '</a>' +
        '<div class="entry-info"><span>' + size(file.size) + '</span><span>' + date + '</span></div>' +
        '<div class="entry-info"><code>SHA-1 ' + file.sha1 + '</code></div></div>' +
        '<div class="admin-card-actions">' +
        '<button class="btn btn-primary btn-sm" data-copy="url">复制直链</button>' +
        '<button class="btn btn-ghost btn-sm" data-copy="sha1">复制 SHA-1</button>' +
        '<button class="btn btn-ghost btn-sm" data-copy="config">复制资源包配置</button>' +
        '<button class="btn btn-ghost btn-sm admin-btn-danger" data-delete>删除</button></div></article>';
    }).join('') || '<p class="list-message">' + (query ? '没有匹配的文件' : '暂无 ZIP 文件') + '</p>';
  }

  async function load() {
    const sequence = ++request;
    refresh.disabled = true;
    try {
      const json = await Auth.api(endpoint + 'list');
      if (sequence !== request) return;
      if (!json.success) throw new Error(json.error);
      files = json.data;
      limit = json.zipEnabled ? json.maxSize : 0;
      byId('uploadLimit').textContent = limit
        ? '单个文件最大 ' + size(limit) + '，分片上传，同名文件保留独立链接'
        : '上传需要在服务器启用 PHP zip 扩展';
      zone.disabled = !limit || !!task;
      search.disabled = false;
      render();
    } catch (e) {
      if (sequence !== request) return;
      search.disabled = true;
      if (!limit) byId('uploadLimit').textContent = '请刷新后重试';
      byId('archiveCount').textContent = '';
      list.innerHTML = '<p class="list-message">加载失败，' + Auth.escapeHtml(e.message) + '，请刷新重试。</p>';
    } finally {
      if (sequence === request) refresh.disabled = false;
    }
  }

  async function send(action, data, signal) {
    const binary = data instanceof Blob;
    const res = await Auth.api(endpoint + action, {
      method: 'POST', signal,
      headers: { 'Content-Type': binary ? 'application/octet-stream' : 'application/json' },
      body: binary ? data : JSON.stringify(data)
    });
    if (!res.success) throw new Error(res.error || '操作失败，请稍后重试');
    return res.data;
  }

  async function manage(event) {
    const button = event.target.closest('button');
    if (!button || deleting) return;
    const file = files.find(item => item.id === button.closest('[data-id]').dataset.id);
    if (!file) return;
    if (button.dataset.copy) {
      const url = new URL(file.url, location.origin).href;
      const config = 'resource-pack=' + url + '\nresource-pack-sha1=' + file.sha1;
      const value = { url, config, sha1: file.sha1 }[button.dataset.copy];
      try {
        await window.UEMUtils.copyText(value);
        Auth.toast('已' + button.textContent, 'success');
      } catch (e) {
        const copy = byId('manualCopy');
        const field = copy.querySelector('textarea');
        field.value = value;
        copy.showModal();
        field.select();
      }
      return;
    }
    if (!button.hasAttribute('data-delete') ||
        !confirm('确定永久删除「' + file.name + '」吗？服务器配置和站外使用的下载链接也会失效。')) return;
    deleting = true;
    list.setAttribute('data-saving', '');
    try {
      await send('delete', { id: file.id });
      Auth.toast('已删除 ' + file.name, 'success');
      await load();
    } catch (e) {
      Auth.toast(e.message, 'error');
    } finally {
      list.removeAttribute('data-saving');
      deleting = false;
    }
  }

  function select(items) {
    if (zone.disabled || !items.length) return;
    const file = items[0];
    if (items.length !== 1) return Auth.toast('请每次选择一个 ZIP 文件', 'error');
    if (!/^.+\.zip$/i.test(file.name) || file.size < 22) return Auth.toast('请选择非空的 .zip 文件', 'error');
    if (file.size > limit) return Auth.toast('单个文件不能超过 ' + size(limit), 'error');
    task = { file, offset: 0 };
    zone.disabled = true;
    byId('uploadQueue').hidden = false;
    byId('uploadName').textContent = file.name + ' · ' + size(file.size);
    byId('uploadError').textContent = '';
    progress.max = file.size;
    progress.value = 0;
    start.textContent = '开始上传';
    status.textContent = '上传完成前请保持页面打开';
    start.focus();
  }

  function reset() {
    task = null;
    byId('uploadQueue').hidden = true;
    zone.disabled = !limit;
  }

  async function upload() {
    if (!task || busy) return;
    const { file } = task;
    busy = start.disabled = true;
    byId('uploadError').textContent = '';
    status.textContent = '正在准备上传…';
    const controller = task.controller = new AbortController();
    try {
      if (!task.id) {
        const init = await send('start', { name: file.name, size: file.size });
        task.id = init.id;
        task.chunkSize = init.chunkSize;
      }
      while (task.offset < file.size) {
        if (controller.signal.aborted) break;
        const offset = task.offset;
        const piece = file.slice(offset, offset + task.chunkSize);
        const result = await send('chunk&id=' + task.id + '&offset=' + offset, piece, controller.signal);
        if (result.offset !== offset + piece.size) throw new Error('服务器返回的上传进度异常');
        progress.value = task.offset = result.offset;
        status.textContent = '已上传 ' + Math.floor(task.offset / file.size * 100) + '% · ' + size(task.offset) + ' / ' + size(file.size);
      }
      if (controller.signal.aborted) return;
      cancel.disabled = true;
      status.textContent = '正在校验 ZIP 并计算 SHA-1…';
      const fileInfo = await send('finish', { id: task.id });
      search.value = '';
      Auth.toast('已发布 ' + fileInfo.name, 'success');
      await load();
      reset();
    } catch (e) {
      if (!controller.signal.aborted) {
        byId('uploadError').textContent = e.message;
        status.textContent = '上传未完成，已确认 ' + size(task.offset);
        start.textContent = '重试';
      }
    } finally {
      if (controller.signal.aborted) await discard();
      busy = start.disabled = cancel.disabled = false;
    }
  }

  async function discard() {
    cancel.disabled = start.disabled = busy = true;
    status.textContent = '正在取消…';
    try {
      if (task.id) await send('cancel', { id: task.id });
    } catch (e) {
      Auth.toast('未确认取消，请刷新列表检查结果。' + e.message, 'error');
    } finally {
      reset();
      busy = start.disabled = cancel.disabled = false;
      zone.focus();
    }
  }

  Auth.requireAuth('archives').then(() => {
    Auth.guardChanges(() => !!task?.id, () => busy || deleting);
    refresh.addEventListener('click', load);
    search.addEventListener('input', render);
    list.addEventListener('click', manage);
    zone.addEventListener('click', () => input.click());
    input.addEventListener('change', () => { select(input.files); input.value = ''; });
    zone.addEventListener('dragover', event => {
      event.preventDefault();
      if (!zone.disabled) zone.classList.add('is-dragover');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('is-dragover'));
    zone.addEventListener('drop', event => {
      event.preventDefault();
      zone.classList.remove('is-dragover');
      select(event.dataTransfer.files);
    });
    start.addEventListener('click', upload);
    cancel.addEventListener('click', () => {
      cancel.disabled = true;
      if (busy) task.controller.abort();
      else discard();
    });
    load();
  }, () => { /* 外壳负责登录跳转与会话错误提示 */ });
})();
