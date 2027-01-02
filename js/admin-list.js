/* /admin/ 内容列表和图片管理。筛选、分页与操作均在节点鉴权后初始化。 */
(function () {
  'use strict';

  const Auth = window.UEMAdminAuth;
  const esc = Auth.escapeHtml;
  const byId = id => document.getElementById(id);
  const search = byId('listSearch');
  const url = new URL(location.href);
  const nodes = {
    news: '新闻', events: '活动', works: '作品', docs: '文档',
    donations: '捐赠记录', servers: '服务器', images: '图片'
  };
  const node = byId('imagesGrid') ? 'images' : Object.keys(nodes).find(key => byId(key + 'List'));
  if (!node || !search) return;
  const list = byId(node === 'images' ? 'imagesGrid' : node + 'List');
  const endpoint = '/api/' + node + '.php?action=';
  const total = byId('totalCount');
  let pendingLoad;

  Auth.requireAuth(node).then(() => {
    search.value = (url.searchParams.get('q') || history.state?.listQuery || '').slice(0, search.maxLength);
    if (node === 'images') initImages();
    else initList();
  }, () => { /* 外壳负责登录跳转与会话错误提示 */ });

  // 同时更新筛选和分页，浏览器从编辑页返回时能还原列表。
  function remember(filters) {
    Object.keys(filters).forEach(key => {
      if (filters[key]) url.searchParams.set(key, filters[key]);
      else url.searchParams.delete(key);
    });
    const query = search.value.trim();
    // 捐赠昵称与服务器地址不出现在地址栏。
    if (query && node !== 'donations' && node !== 'servers') url.searchParams.set('q', query);
    else url.searchParams.delete('q');
    history.replaceState(Object.assign({}, history.state, { listQuery: query }), '', url);
  }

  function select(buttons, key, value) {
    buttons.forEach(btn => {
      const active = btn.dataset[key] === value;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('is-active', active);
    });
  }

  function message(text, action, label) {
    list.innerHTML = '<div class="list-message" role="status">' + esc(text)
      + (action ? '<button class="btn btn-ghost btn-sm" data-action="' + action + '">' + label + '</button>' : '')
      + '</div>';
  }

  function checked(json) {
    if (!json.success) {
      const error = new Error([json.error, json.message].filter(Boolean).join('。') || '请求失败');
      if (Array.isArray(json.refs)) error.references = json;
      throw error;
    }
    return json;
  }

  // 仅允许最后一次加载更新当前视图。写操作单独提交，不随搜索取消。
  async function requestList(query) {
    if (pendingLoad) pendingLoad.abort();
    const controller = pendingLoad = new AbortController();
    list.setAttribute('aria-busy', 'true');
    total.textContent = '—';
    if (!list.children.length || list.querySelector('.wall-loading, .list-message')) message('正在加载…');
    try {
      const result = checked(await Auth.api(endpoint + query, { signal: controller.signal }));
      if (!Array.isArray(result.data)) throw new Error('服务器未返回列表数据');
      if (!controller.signal.aborted) return result;
    } catch (err) {
      if (!controller.signal.aborted) {
        message('加载失败，' + err.message, 'retry', '重新加载');
        if (byId('pagination')) byId('pagination').hidden = true;
      }
    } finally {
      if (!controller.signal.aborted) list.removeAttribute('aria-busy');
    }
  }

  async function post(action, data) {
    const options = { method: 'POST', body: data };
    if (!(data instanceof FormData)) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(data);
    }
    return checked(await Auth.api(endpoint + action, options));
  }

  // 首屏只绑定一次，筛选和翻页后不会重复提交同一操作。
  function initList() {
    const tabs = Array.from(document.querySelectorAll('[data-status]'));
    const views = document.querySelectorAll('.view-toggle-btn');
    const month = byId('listMonth');
    const prev = byId('prevPage');
    const next = byId('nextPage');
    const pagination = byId('pagination');
    const limit = node === 'docs' ? 50 : 20;
    let status = tabs.find(tab => tab.dataset.status === url.searchParams.get('status'))?.dataset.status || 'all';
    let page = Math.min(1000000, Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1));
    let typing;
    let writing = false;
    Auth.guardChanges(() => false, () => writing);

    function view(mode) {
      select(views, 'view', mode);
      list.classList.toggle('admin-list-grid', mode === 'grid');
    }

    let saved;
    try { saved = localStorage.getItem('uemcraft-admin-view'); } catch (e) { /* 禁用存储 */ }
    view(saved === 'grid' ? 'grid' : 'list');
    views.forEach(btn => btn.addEventListener('click', () => {
      view(btn.dataset.view);
      try { localStorage.setItem('uemcraft-admin-view', btn.dataset.view); } catch (e) { /* 仅本页生效 */ }
    }));

    async function load(scrollToTop) {
      clearTimeout(typing);
      const params = new URLSearchParams({ page, limit });
      if (['news', 'works', 'events'].includes(node)) params.set('summary', '1');
      if (status !== 'all') params.set('status', status);
      if (month && month.value) params.set('month', month.value);
      if (search.value.trim()) params.set('q', search.value.trim());
      remember({ status: params.get('status'), month: params.get('month'), page: page > 1 ? page : '' });
      select(tabs, 'status', status);
      if (month) byId('clearMonth').hidden = !month.value;
      prev.disabled = next.disabled = true;
      const json = await requestList('admin_list&' + params);
      if (!json) return;
      // 删除或移出状态筛选中的最后一条记录时，回到仍有内容的末页。
      const pages = Math.max(1, Number(json.pages) || 1);
      if (page > pages) {
        page = pages;
        return load(scrollToTop);
      }
      total.textContent = json.total;
      pagination.hidden = pages === 1;
      prev.disabled = page <= 1;
      next.disabled = page >= pages;
      byId('pageInfo').textContent = page + ' / ' + pages;
      if (json.data.length) list.innerHTML = json.data.map(renderEntry).join('');
      else if (status !== 'all' || params.has('month') || params.has('q')) {
        message('没有符合条件的' + nodes[node], 'reset', '清除筛选');
      } else message('暂无' + nodes[node] + '，可使用上方按钮新建');
      if (scrollToTop) {
        const toolbar = document.querySelector('.list-toolbar');
        toolbar.scrollIntoView({ block: 'start' });
        list.querySelector('a')?.focus({ preventScroll: true });
      }
    }

    function filter() {
      page = 1;
      load();
    }

    if (month) {
      const initial = url.searchParams.get('month');
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(initial)) month.value = initial;
      month.addEventListener('change', () => { if (month.reportValidity()) filter(); });
      byId('clearMonth').addEventListener('click', () => { month.value = ''; filter(); });
    }
    tabs.forEach(tab => tab.addEventListener('click', () => {
      status = tab.dataset.status;
      filter();
    }));
    search.addEventListener('input', event => {
      clearTimeout(typing);
      if (!event.isComposing) typing = setTimeout(filter, 300);
    });
    search.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) filter();
    });
    prev.addEventListener('click', () => { page--; load(true); });
    next.addEventListener('click', () => { page++; load(true); });

    list.addEventListener('click', async event => {
      const btn = event.target.closest('[data-action]');
      if (!btn || writing || list.hasAttribute('aria-busy')) return;
      const action = btn.dataset.action;
      if (action === 'retry') return load();
      if (action === 'reset') {
        status = 'all';
        if (month) month.value = '';
        search.value = '';
        search.focus();
        return filter();
      }
      const card = btn.closest('[data-id]');
      const name = card.querySelector('.admin-card-name').textContent;
      const data = { id: Number(card.dataset.id) };
      if (action === 'delete') {
        if (!confirm('确定删除' + nodes[node] + '「' + name + '」吗？此操作不可撤销。')) return;
      } else if (action === 'toggle') {
        data.status = btn.dataset.value;
      } else if (action === 'toggle-pinned') {
        data.is_pinned = Number(btn.dataset.value);
      } else if (action === 'toggle-featured') {
        data.is_featured = Number(btn.dataset.value);
      } else return;

      writing = true;
      list.setAttribute('data-saving', '');
      const label = btn.textContent;
      btn.textContent = '处理中…';
      btn.disabled = true;
      try {
        await post(action === 'delete' ? 'delete' : 'update', data);
        Auth.toast('已' + label + '「' + name + '」', 'success');
        await load();
        if (document.activeElement === document.body) {
          const updated = list.querySelector('[data-id="' + data.id + '"] [data-action="' + action + '"]');
          (updated || list.querySelector('a,button') || search).focus({ preventScroll: true });
        }
      } catch (err) {
        Auth.toast(label + '失败，' + err.message, 'error');
      } finally {
        writing = false;
        list.removeAttribute('data-saving');
        btn.textContent = label;
        btn.disabled = false;
      }
    });

    load();
  }

  const statusLabels = {
    published: '已发布', draft: '草稿',
    upcoming: '即将开始', ongoing: '进行中', past: '已结束'
  };

  function badge(text, type) {
    return '<span class="admin-badge ' + (type || '') + '">' + esc(text) + '</span>';
  }

  function actionButton(action, label, value) {
    return '<button class="btn btn-ghost btn-sm' + (action === 'delete' ? ' admin-btn-danger' : '')
      + '" data-action="' + action + '" data-value="' + esc(value) + '">' + label + '</button>';
  }

  function dateLabel(timestamp, withTime) {
    const d = new Date(timestamp * 1000);
    return d.getFullYear() + '-' + Auth.pad(d.getMonth() + 1) + '-' + Auth.pad(d.getDate())
      + (withTime ? ' ' + Auth.pad(d.getHours()) + ':' + Auth.pad(d.getMinutes()) : '');
  }

  // 使用同一份内容和操作区，列表与网格只切换布局。
  function renderEntry(item) {
    const id = Number(item.id);
    const name = item.title || item.name || item.donor_name;
    const edit = (node === 'works' ? 'gallery' : node) + '-edit.html?id=' + id;
    const cover = item.cover || item.image;
    const summary = item.excerpt || item.description || item.note;
    const badges = [];
    const details = [];
    const actions = [];
    const published = item.status === 'published';
    if (item.status) {
      const active = published || item.status === 'ongoing';
      badges.push(badge(statusLabels[item.status] || item.status, active ? 'is-approved' : 'is-' + esc(item.status)));
    }
    if (node === 'news') {
      if (item.is_pinned) badges.push(badge('置顶', 'is-marked'));
      if (Array.isArray(item.tags)) item.tags.forEach(tag => badges.push(badge(tag)));
      details.push(item.date, Number(item.view_count || 0) + ' 次阅读');
      actions.push(actionButton('toggle-pinned', item.is_pinned ? '取消置顶' : '置顶', item.is_pinned ? 0 : 1));
    }
    if (node === 'events') details.push(item.date_label || item.date_start);
    if (node === 'events' || node === 'servers') {
      const label = node === 'events' ? '精选' : '置顶';
      if (item.is_featured) badges.push(badge(label, 'is-marked'));
      actions.push(actionButton('toggle-featured', item.is_featured ? '取消' + label : label, item.is_featured ? 0 : 1));
    }
    if (node === 'servers') {
      badges.push(badge(item.edition === 'bedrock' ? '基岩版' : 'Java 版'));
      if (item.hide_address) badges.push(badge('地址已隐藏', 'is-restricted'));
      details.push(item.address + (item.port ? ':' + item.port : ''));
    }
    if (item.required_tags?.length) {
      badges.push(badge('内部', 'is-restricted'));
      details.push('访问标签 ' + item.required_tags.join('、'));
    }
    if (node === 'donations') {
      badges.push(badge(item.month), badge(Number(item.amount).toFixed(2) + ' 元', 'is-approved'));
      details.push('创建于 ' + dateLabel(item.created_at, true));
    }
    if (item.category) badges.push(badge(item.category));
    if (item.author) details.push(item.author);
    if (item.slug) details.push(item.slug);
    if (item.sort_order != null) details.push('排序 ' + item.sort_order);
    if (node === 'news' || node === 'works' || node === 'docs') {
      actions.push(actionButton('toggle', published ? '设为草稿' : '发布', published ? 'draft' : 'published'));
    }
    actions.push('<a href="' + edit + '" class="btn btn-ghost btn-sm">编辑</a>', actionButton('delete', '删除'));
    const publicUrl = node === 'works' ? '/gallery/detail.html?id=' + id : '/' + node + '/' + encodeURIComponent(item.slug);
    const publicLink = published ? '<a class="entry-link" href="' + publicUrl + '" target="_blank" rel="noopener">查看详情 ↗</a>' : '';

    return '<article class="admin-card list-entry" data-id="' + id + '">'
      + (cover ? '<div class="admin-card-thumb"><img src="' + esc(cover) + '" alt="" loading="lazy"></div>' : '')
      + '<div class="entry-content"><div class="admin-card-meta">'
      + '<a href="' + edit + '" class="admin-card-name">' + esc(name) + '</a>' + badges.join('') + '</div>'
      + (summary ? '<p class="entry-summary">' + esc(summary) + '</p>' : '')
      + '<div class="entry-info">' + details.filter(Boolean).map(value => '<span>' + esc(value) + '</span>').join('')
      + publicLink + '</div></div><div class="admin-card-actions">' + actions.join('') + '</div></article>';
  }

  function fileSize(bytes) {
    return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.ceil(bytes / 1024) + ' KB';
  }

  function renderImage(item) {
    const name = esc(item.name);
    return '<article class="admin-image-card" data-name="' + name + '" data-folder="' + esc(item.folder) + '">'
      + '<button class="admin-image-thumb" data-action="preview" aria-label="预览 ' + name + '">'
      + '<img src="' + esc(item.url) + '" alt="" loading="lazy"></button>'
      + '<div class="admin-image-info"><span class="admin-image-name" title="' + name + '">' + name + '</span>'
      + '<small class="text-muted">' + fileSize(item.size) + '<span class="admin-meta-sep" aria-hidden="true"></span>' + dateLabel(item.mtime) + '</small></div>'
      + '<div class="admin-image-actions">' + actionButton('copy-path', '复制路径', item.url)
      + actionButton('rename', '重命名') + actionButton('delete', '删除') + '</div></article>';
  }

  function initImages() {
    const tabs = Array.from(document.querySelectorAll('#folderTabs button'));
    const sort = byId('imageSort');
    const preview = byId('imagePreview');
    const previewImg = preview.querySelector('img');
    const references = byId('imageReferences');
    let folder = tabs.find(btn => btn.dataset.folder === url.searchParams.get('folder'))?.dataset.folder || 'news';
    let images = [];
    let editing = false;
    Auth.guardChanges(() => false, () => editing);

    // 引用可能很多。保留错误信息和编辑入口，方便在新标签页逐条处理。
    references.querySelector('button').onclick = () => references.close();
    function imageError(err, name) {
      const result = err.references;
      if (!result || !result.refs.length) return Auth.toast(err.message, 'error');
      byId('imageRefTitle').textContent = name + '，' + result.error;
      byId('imageRefRestricted').hidden = !result.restricted;
      const rows = references.querySelector('ul');
      rows.replaceChildren();
      for (const ref of result.refs) {
        const item = window.UEMAdminNav.find(entry => entry.node === ref.type);
        const row = document.createElement('li');
        if (item && (item.edit || ref.field === 'hero') && Number.isSafeInteger(Number(ref.id))) {
          const link = document.createElement('a');
          link.href = ref.field === 'hero' ? item.path + '#heroEditor'
            : ref.field === 'var_value' ? item.path + '#vars' : item.edit + '?id=' + Number(ref.id);
          link.target = '_blank';
          link.rel = 'noopener';
          link.textContent = ref.label || ref.title;
          row.appendChild(link);
        } else row.textContent = ref.label || ref.title;
        rows.appendChild(row);
      }
      references.showModal();
      rows.scrollTop = 0;
    }

    function render() {
      remember({ folder: folder === 'news' ? '' : folder });
      if (list.hasAttribute('aria-busy') || !images) return;
      const keyword = search.value.toLowerCase().trim();
      const filtered = images.filter(item => item.name.toLowerCase().includes(keyword));
      if (sort.value === 'size') filtered.sort((a, b) => b.size - a.size);
      if (sort.value === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
      total.textContent = filtered.length;
      if (filtered.length) list.innerHTML = filtered.map(renderImage).join('');
      else if (keyword) message('没有匹配的图片', 'reset', '清除搜索');
      else message('此目录暂无图片，可在上方选择文件上传');
    }

    async function load() {
      select(tabs, 'folder', folder);
      byId('extraFormats').hidden = folder === 'hero';
      byId('fileInput').accept = '.jpg,.jpeg,.png,.gif,.webp' + (folder === 'hero' ? '' : ',.svg,.ico');
      images = null;
      const json = await requestList('list&folder=' + folder);
      if (!json) return;
      images = json.data;
      render();
    }

    tabs.forEach(tab => tab.addEventListener('click', () => {
      folder = tab.dataset.folder;
      search.value = '';
      remember({ folder });
      load();
    }));
    byId('refreshBtn').addEventListener('click', load);
    search.addEventListener('input', render);
    sort.addEventListener('change', render);

    preview.querySelector('button').addEventListener('click', () => preview.close());
    preview.addEventListener('close', () => previewImg.removeAttribute('src'));
    list.addEventListener('click', async event => {
      const btn = event.target.closest('[data-action]');
      if (!btn || editing || list.hasAttribute('aria-busy')) return;
      const action = btn.dataset.action;
      if (action === 'retry') return load();
      if (action === 'reset') {
        search.value = '';
        search.focus();
        return render();
      }
      const card = btn.closest('.admin-image-card');
      const data = { name: card.dataset.name, folder: card.dataset.folder };
      if (action === 'preview') {
        byId('imagePreviewName').textContent = data.name;
        previewImg.src = card.querySelector('img').src;
        previewImg.alt = data.name;
        preview.showModal();
      } else if (action === 'copy-path') {
        try {
          await window.UEMUtils.copyText(btn.dataset.value);
          Auth.toast('图片路径已复制', 'success');
        } catch (err) {
          prompt('复制失败，请手动复制图片路径', btn.dataset.value);
        }
      } else if (action === 'delete') {
        if (!confirm('确定删除图片「' + data.name + '」吗？此操作不可撤销。')) return;
        editing = card.inert = true;
        try {
          await post('delete', data);
          Auth.toast('已删除「' + data.name + '」', 'success');
          if (folder === data.folder) load();
        } catch (err) {
          card.inert = false;
          btn.focus({ preventScroll: true });
          imageError(err, data.name);
        } finally {
          editing = false;
        }
      } else if (action === 'rename') {
        rename(card, btn, data);
      }
    });

    function rename(card, btn, data) {
      const form = document.createElement('form');
      const actions = btn.parentElement;
      const filename = data.name.split('/').pop();
      const extension = filename.slice(filename.lastIndexOf('.'));
      form.className = 'image-rename';
      form.innerHTML = '<label>新文件名<input class="admin-image-rename-input" required></label>'
        + '<button class="btn btn-primary btn-sm" type="submit">确认</button>'
        + '<button class="btn btn-ghost btn-sm" type="button">取消</button>';
      actions.hidden = true;
      card.appendChild(form);
      const input = form.querySelector('input');
      input.value = filename;
      input.focus();
      input.setSelectionRange(0, filename.length - extension.length);
      function close() {
        form.remove();
        actions.hidden = false;
        btn.focus();
      }
      form.querySelector('[type="button"]').addEventListener('click', close);
      input.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !event.isComposing) close();
      });
      input.addEventListener('input', () => input.setCustomValidity(''));
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (editing) return;
        const name = input.value.trim();
        if (name === filename) return close();
        if (!name.toLowerCase().endsWith(extension.toLowerCase()) || name.length === extension.length) {
          input.setCustomValidity('请填写文件名并保留 ' + extension + ' 扩展名');
          return input.reportValidity();
        }
        editing = form.inert = true;
        try {
          await post('rename', Object.assign(data, { newName: name }));
          Auth.toast('已重命名为「' + name + '」', 'success');
          if (folder === data.folder) load();
        } catch (err) {
          form.inert = false;
          input.focus();
          imageError(err, data.name);
        } finally {
          editing = false;
        }
      });
    }

    setupUploads(tabs, () => folder, load);
    load();
  }

  // 待上传时锁定目标目录，逐张报告错误。已成功的文件移出队列，重试不会重复上传。
  function setupUploads(tabs, getFolder, reload) {
    const zone = byId('uploadZone');
    const picker = byId('fileInput');
    const queue = byId('uploadQueue');
    const rows = byId('uploadFiles');
    const status = byId('uploadStatus');
    const progress = byId('uploadProgress');
    const start = byId('startUpload');
    const cancel = byId('cancelUpload');
    const files = new Map();
    let uploading = false;

    function updateQueue() {
      queue.hidden = !files.size;
      progress.hidden = !uploading;
      const target = tabs.find(tab => tab.dataset.folder === getFolder());
      status.textContent = target.textContent + '，待上传 ' + files.size + ' 张';
      tabs.forEach(tab => { tab.disabled = files.size > 0; });
      cancel.disabled = start.disabled = zone.disabled = rows.inert = uploading;
    }

    function addFiles(selected) {
      if (uploading) return;
      const rejected = [];
      for (const file of selected) {
        if (!picker.accept.split(',').some(ext => file.name.toLowerCase().endsWith(ext)) || !file.size || file.size > 10485760) {
          rejected.push(file.name);
          continue;
        }
        const row = document.createElement('div');
        row.className = 'upload-item';
        row.innerHTML = '<span></span><input aria-label="图片标题"><button class="btn btn-ghost btn-sm">移除</button>'
          + '<small role="alert"></small>';
        row.querySelector('span').textContent = file.name + ' / ' + fileSize(file.size);
        row.querySelector('input').value = file.name.replace(/\.[^.]+$/, '');
        row.querySelector('button').addEventListener('click', () => {
          files.delete(row);
          row.remove();
          updateQueue();
        });
        rows.appendChild(row);
        files.set(row, file);
      }
      if (rejected.length) {
        Auth.toast('以下图片为空、超过 10 MB 或格式不支持，已跳过 ' + rejected.join('、'), 'error');
      }
      updateQueue();
    }

    zone.addEventListener('click', () => picker.click());
    picker.addEventListener('change', () => { addFiles(picker.files); picker.value = ''; });
    zone.addEventListener('dragover', event => {
      event.preventDefault();
      if (!uploading) zone.classList.add('is-dragover');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('is-dragover'));
    zone.addEventListener('drop', event => {
      event.preventDefault();
      zone.classList.remove('is-dragover');
      addFiles(event.dataTransfer.files);
    });
    cancel.addEventListener('click', () => {
      files.clear();
      rows.replaceChildren();
      updateQueue();
    });
    start.addEventListener('click', async () => {
      if (uploading || !files.size) return;
      uploading = true;
      updateQueue();
      const folder = getFolder();
      const count = files.size;
      progress.max = count;
      progress.value = 0;
      let current = 0;
      for (const [row, file] of files) {
        status.textContent = '正在上传 ' + (++current) + ' / ' + count + ' / ' + file.name;
        const body = new FormData();
        body.append('file', file);
        body.append('title', row.querySelector('input').value.trim());
        try {
          await post('upload&folder=' + folder, body);
          files.delete(row);
          row.remove();
        } catch (err) {
          row.querySelector('small').textContent = err.message;
          if (err.forbidden || err.redirected) break;
        }
        progress.value = current;
      }
      uploading = false;
      updateQueue();
      const done = count - files.size;
      if (files.size) Auth.toast('已上传 ' + done + ' 张，剩余 ' + files.size + ' 张可重试', 'error');
      else Auth.toast('成功上传 ' + done + ' 张图片', 'success');
      if (done) {
        search.value = '';
        reload();
      }
    });
    Auth.guardChanges(() => files.size > 0, () => uploading);
  }
})();
