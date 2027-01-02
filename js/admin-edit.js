/**
 * admin-edit.js — 内容、服务器和捐赠编辑器
 * 表单字段 name 与各模块 API 对应，加载、校验、提交统一处理。
 */
(function () {
  'use strict';

  var Auth = window.UEMAdminAuth;
  var form = document.querySelector('.admin-edit-form');
  if (!Auth || !form) return;

  var page = {
    newsForm:     { node: 'news',      label: '新闻' },
    eventForm:    { node: 'events',    label: '活动' },
    workForm:     { node: 'works',     label: '作品' },
    docsForm:     { node: 'docs',      label: '文档' },
    donationForm: { node: 'donations', label: '捐赠' },
    serverForm:   { node: 'servers',   label: '服务器' }
  }[form.id];
  if (!page) return;

  var api = '../api/' + page.node + '.php?action=';
  var editId = new URLSearchParams(location.search).get('id');
  var isEdit = editId !== null;
  var fields = form.querySelectorAll('[name]');
  var saveBtn = byId('saveBtn');
  var message = byId('formMessage');
  var slug = byId('inputSlug');
  var status = byId('inputStatus');
  var original = {};
  var initialValues;
  var dirty = false;
  var saving = false;
  var listLink = form.querySelector('.form-actions a');
  var imagePicker;

  function byId(id) { return document.getElementById(id); }

  function showMessage(text, type) {
    message.className = 'wall-form-message' + (type ? ' is-' + type : '');
    if (message.textContent !== text) message.textContent = text;
  }

  function loadError(text) {
    byId('editLoadText').textContent = text;
    byId('editRetry').hidden = false;
  }

  byId('editRetry').addEventListener('click', function () { location.reload(); });

  Auth.requireAuth(page.node).then(async function (user) {
    // 仅在取得完整记录后开放编辑，防止空表单覆盖已有数据。
    if (isEdit) {
      byId('heroTitle').textContent = '编辑' + page.label;
      byId('heroSub').textContent = '修改' + page.label + '信息';
      byId('crumbAction').textContent = '编辑';
      document.title = byId('heroTitle').textContent + ' — UEMCraft';
      if (!/^[1-9]\d*$/.test(editId) || !Number.isSafeInteger(Number(editId))) {
        byId('editLoadText').textContent = '记录编号无效，请返回列表重新选择。';
        return;
      }
      var result = await Auth.api(api + 'admin_detail&id=' + editId);
      if (!result.success || !result.data || String(result.data.id) !== editId) {
        loadError(result.error || '未找到这条记录，请返回列表确认。');
        return;
      }
      original = result.data;
    }

    if (document.referrer) {
      var from = new URL(document.referrer);
      if (from.origin === location.origin && from.pathname === listLink.pathname) {
        listLink.search = from.search;
      }
    }
    initFields();
    if (slug && Auth.can(user, 'images') && window.HTMLDialogElement) {
      imagePicker = initImagePicker();
      form.querySelectorAll('#inputCover, #inputImage').forEach(function (field) {
        var container = document.createElement('div');
        container.className = 'edit-image-input';
        field.before(container);
        container.append(field, imagePicker(field));
      });
    }
    if (page.node === 'works') initGallery(user);
    if (byId('categoryList')) loadCategories();
    initMarkdown();

    initialValues = fieldValues();
    form.addEventListener('input', onChange);
    form.addEventListener('change', onChange);
    form.addEventListener('submit', save);
    window.addEventListener('keydown', function (event) {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey ||
          event.isComposing || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      if (!saving && !event.repeat && !document.querySelector('dialog[open], .drawer-open')) form.requestSubmit();
    });
    Auth.guardChanges(function () { return dirty; }, function () { return saving; });

    onChange();
    byId('editLoad').hidden = true;
    form.hidden = false;
  }).catch(function (error) {
    loadError(error.forbidden ? error.message : '表单加载失败，请重新加载。');
  });

  function initFields() {
    fields.forEach(function (field) {
      var value = original[field.name];
      if (Array.isArray(value)) value = value.join('，');
      if (field.name === 'port' && !Number(value)) value = '';
      if (value != null) field.value = value;
      var help = field.parentElement.querySelector('.form-help');
      if (help) {
        help.id = field.id + 'Help';
        field.setAttribute('aria-describedby', help.id);
      }
    });

    if (!isEdit) {
      var now = new Date();
      var today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      if (byId('inputDate')) byId('inputDate').value = today;
      if (byId('inputMonth')) byId('inputMonth').value = today.slice(0, 7);
      if (slug) {
        var manual = false;
        slug.addEventListener('input', function () { manual = !!slug.value; });
        byId('inputTitle').addEventListener('input', function (event) {
          if (manual || event.isComposing) return;
          var value = event.target.value.toLowerCase()
            .replace(/[^a-z0-9]+/g, '-').slice(0, 80).replace(/^-|-$/g, '');
          slug.value = value.length >= 2 ? value : '';
        });
      }
    }

    if (byId('inputEdition')) {
      function syncPort() {
        byId('inputPort').placeholder = byId('inputEdition').value === 'bedrock' ? '默认 19132' : '默认 25565';
      }
      byId('inputEdition').addEventListener('change', syncPort);
      syncPort();
    }
  }

  function loadCategories() {
    Auth.api(api + 'admin_categories').then(function (json) {
      if (!json.success || !Array.isArray(json.data)) return;
      json.data.forEach(function (category) {
        var option = document.createElement('option');
        option.value = category;
        byId('categoryList').appendChild(option);
      });
    }).catch(function () { /* 分类建议不可用时仍可手动输入。 */ });
  }

  // 编辑期间仅在内存中记录初始值，不持久化捐赠金额、内部文档或服务器地址。
  function fieldValues() {
    return Array.from(form.querySelectorAll('input, select, textarea'), function (field) {
      return field.value;
    });
  }

  function onChange() {
    if (saving) return;
    clearInvalid();
    var current = fieldValues();
    dirty = current.length !== initialValues.length ||
      current.some(function (value, index) { return value !== initialValues[index]; });

    var text = '保存';
    if (status && status.value === 'draft') {
      text = original.status === 'published' ? '转为草稿' : '保存草稿';
    } else if (status && (status.value === 'published' && original.status !== 'published' ||
               page.node === 'events' && !isEdit)) {
      text = '发布' + page.label;
    }
    if (saveBtn.textContent !== text) saveBtn.textContent = text;
    showMessage(dirty ? '有未保存的更改' : 'Ctrl / ⌘ + S 保存', dirty ? 'info' : '');
  }

  function clearInvalid() {
    var previous = form.querySelector('[aria-invalid="true"]');
    if (previous) {
      previous.removeAttribute('aria-invalid');
      previous.removeAttribute('aria-errormessage');
    }
    if (byId('editError')) byId('editError').remove();
  }

  function invalid(field, text) {
    var hint = document.createElement('span');
    hint.id = 'editError';
    hint.textContent = text;
    field.closest('.form-group').appendChild(hint);
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-errormessage', hint.id);
    showMessage(text, 'error');
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: 'center' });
    return false;
  }

  function tags(value) {
    var parts = value.split(page.node === 'docs' ? /[,，、\s]+/ : /[,，、]/).map(function (part) { return part.trim(); });
    return Array.from(new Set(parts.filter(Boolean)));
  }

  function validate() {
    clearInvalid();
    for (var field of fields) {
      var value = field.value.trim();
      if (field.required && !value) {
        return invalid(field, '请填写' + field.labels[0].textContent.replace('*', '').trim());
      }
      if (!field.validity.valid) {
        var hint = {
          port: '端口应为 0 至 65535 之间的整数，也可留空。',
          amount: '请输入 0 至 999999.99 元之间的金额，最多保留两位小数。',
          sort_order: '请填写 0 至 2147483647 之间的整数。'
        }[field.name];
        return invalid(field, hint || field.validationMessage);
      }
      if (field === slug && value !== original.slug && !/^[a-z0-9][a-z0-9-]*[a-z0-9]$/i.test(value)) {
        return invalid(field, '网址标识至少 2 位，只能用英文字母、数字和中间的连字符。');
      }
      if (field.name === 'donor_name' && Array.from(value).length < 2) {
        return invalid(field, '昵称至少需要 2 个字符。');
      }
      if (field.name === 'month' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
        return invalid(field, '请按 YYYY-MM 格式填写所属月份。');
      }
      if (field.name === 'date_end' && value && value < byId('inputDateStart').value) {
        return invalid(field, '结束日期不能早于开始日期。');
      }
      if (field.name === 'required_tags') {
        var list = tags(value);
        if (list.length > 10 || list.some(function (tag) { return Array.from(tag).length > 16; })) {
          return invalid(field, '所需标签最多 10 个，每个不超过 16 字。');
        }
      }
    }
    for (var row of form.querySelectorAll('#downloadLinksList .dynamic-list-item')) {
      var name = row.querySelector('.download-link-name');
      var url = row.querySelector('.download-link-url');
      if (name.value.trim() && !url.value.trim()) return invalid(url, '请补充下载地址。');
      if (url.value.trim() && !name.value.trim()) return invalid(name, '请补充下载名称。');
    }
    return true;
  }

  function formData() {
    var data = isEdit ? { id: Number(editId) } : {};
    fields.forEach(function (field) {
      var key = field.name;
      var value = field.value;
      if (field.type === 'number' || ['is_featured', 'is_pinned', 'hide_address'].includes(key)) {
        data[key] = Number(value);
      } else if (key === 'tags' || key === 'required_tags') {
        data[key] = tags(value);
      } else {
        // Markdown 的首行缩进和末尾空白可能影响渲染。
        data[key] = key === 'content' || key === 'markdown' ? value : value.trim();
      }
    });
    if (page.node === 'works') {
      data.gallery_images = Array.from(form.querySelectorAll('.gallery-image-url'), function (input) {
        return input.value.trim();
      }).filter(Boolean);
      data.download_links = [];
      form.querySelectorAll('#downloadLinksList .dynamic-list-item').forEach(function (row) {
        var name = row.querySelector('.download-link-name').value.trim();
        var url = row.querySelector('.download-link-url').value.trim();
        if (name && url) data.download_links.push({ name: name, url: url });
      });
    }
    return data;
  }

  function lockForm(locked) {
    saving = locked;
    saveBtn.disabled = locked;
    form.setAttribute('aria-busy', String(locked));
    form.querySelectorAll('fieldset').forEach(function (section) { section.disabled = locked; });
  }

  async function save(event) {
    event.preventDefault();
    if (saving || form.inert || !validate()) return;
    var data = formData();
    var buttonText = saveBtn.textContent;
    lockForm(true);
    saveBtn.textContent = '保存中…';
    showMessage('');
    var result;
    try {
      result = await Auth.api(api + (isEdit ? 'update' : 'create'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
    } catch (error) {
      result = { error: error.forbidden ? error.message : '未收到保存确认，请先检查列表再重试。' };
    }
    if (result.success) {
      dirty = saving = false;
      form.inert = true;
      form.setAttribute('aria-busy', 'false');
      saveBtn.textContent = '已保存';
      showMessage('保存成功', 'success');
      setTimeout(function () { location.replace(listLink.href); }, 550);
      return;
    }
    lockForm(false);
    saveBtn.textContent = buttonText;
    if (slug && /slug/i.test(result.error)) invalid(slug, result.error);
    else showMessage(result.error || '保存失败，请重试。', 'error');
  }

  function initGallery(user) {
    function addRow(isLink, name, url) {
      var list = byId(isLink ? 'downloadLinksList' : 'galleryImagesList');
      var addBtn = byId(isLink ? 'addDownloadLink' : 'addGalleryImage');
      var row = document.createElement('div');
      row.className = 'dynamic-list-item';
      if (isLink) {
        row.innerHTML = '<input class="form-input download-link-name" placeholder="下载名称" aria-label="下载名称">' +
          '<input class="form-input download-link-url" inputmode="url" placeholder="下载地址" aria-label="下载地址">';
        row.querySelector('.download-link-name').value = name || '';
        row.querySelector('.download-link-url').value = url || '';
      } else {
        row.innerHTML = '<input class="form-input gallery-image-url" inputmode="url" placeholder="图片地址" aria-label="相册图片地址">';
        row.querySelector('input').value = url;
        if (imagePicker) row.appendChild(imagePicker(row.querySelector('input')));
      }
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn-remove';
      remove.title = isLink ? '移除下载链接' : '移除相册图片';
      remove.setAttribute('aria-label', remove.title);
      remove.addEventListener('click', function () {
        var next = row.nextElementSibling || row.previousElementSibling;
        row.remove();
        onChange();
        (next ? next.querySelector('input') : addBtn).focus();
      });
      row.appendChild(remove);
      list.appendChild(row);
      return row.querySelector('input');
    }
    (original.gallery_images || []).forEach(function (url) { addRow(false, '', url); });
    (original.download_links || []).forEach(function (link) { addRow(true, link.name, link.url); });
    byId('addGalleryImage').addEventListener('click', function () { addRow(false, '', '').focus(); onChange(); });
    byId('addDownloadLink').addEventListener('click', function () { addRow(true, '', '').focus(); onChange(); });

    var picker = byId('archivePicker');
    if (!picker || !Auth.can(user, 'archives') || !window.HTMLDialogElement) return;
    var choose = byId('chooseArchive');
    var choices = picker.querySelector('.dynamic-list');
    var hint = picker.querySelector('p');
    var request = 0;
    choose.hidden = false;
    picker.querySelector('button').addEventListener('click', function () { picker.close(); });
    choose.addEventListener('click', async function () {
      var sequence = ++request;
      choices.replaceChildren();
      hint.textContent = '正在加载…';
      picker.showModal();
      try {
        var result = await Auth.api('/api/archives.php?action=list');
        if (sequence !== request || !picker.open) return;
        if (!result.success) throw new Error(result.error);
        hint.textContent = result.data.length ? '选择文件后可修改下载名称。' : '暂无文件，请先上传 ZIP 后重新打开。';
        result.data.forEach(function (file) {
          var button = document.createElement('button');
          button.type = 'button';
          button.className = 'btn btn-ghost btn-sm';
          button.textContent = file.name + ' · ' + new Date(file.created_at * 1000).toLocaleString('zh-CN') + ' · ' + file.sha1.slice(0, 8);
          button.title = file.url;
          button.addEventListener('click', function () {
            picker.close();
            addRow(true, file.name.replace(/\.zip$/i, ''), file.url).focus();
            onChange();
          });
          choices.appendChild(button);
        });
      } catch (e) {
        if (sequence === request) hint.textContent = e.message || '加载失败，请重新打开。';
      }
    });
  }

  // 按需载入图库，选图不会上传文件或更改原图。
  function initImagePicker() {
    var dialog = document.createElement('dialog');
    dialog.className = 'edit-picker';
    dialog.setAttribute('aria-labelledby', 'editPickerTitle');
    dialog.innerHTML =
      '<header><strong id="editPickerTitle">选择图片</strong>' +
      '<a target="_blank" rel="noopener">管理图片</a>' +
      '<button type="button" class="btn btn-sm btn-ghost">关闭</button></header>' +
      '<div class="edit-picker-filters"><select class="form-input" aria-label="图片目录">' +
      '<option value="news">新闻图片</option><option value="gallery">作品图片</option>' +
      '<option value="docs">文档图片</option></select>' +
      '<input class="form-input" type="search" placeholder="搜索文件名" aria-label="搜索文件名" autofocus></div>' +
      '<p role="status"></p><div class="edit-picker-grid"></div>';
    document.body.appendChild(dialog);
    var folder = dialog.querySelector('select');
    var filter = dialog.querySelector('input');
    var grid = dialog.querySelector('.edit-picker-grid');
    var hint = dialog.querySelector('p');
    var files;
    var target;
    var request = 0;
    folder.value = page.node === 'works' ? 'gallery' : page.node === 'docs' ? 'docs' : 'news';
    function render() {
      if (!files) return;
      var query = filter.value.toLowerCase().trim();
      var matches = files.filter(function (file) { return file.name.toLowerCase().includes(query); });
      hint.textContent = matches.length ? '共 ' + matches.length + ' 张' : query ? '没有匹配的图片' : '此目录暂无图片';
      grid.replaceChildren();
      matches.forEach(function (file) {
        var button = document.createElement('button');
        var img = document.createElement('img');
        img.alt = '';
        img.loading = 'lazy';
        img.src = file.url;
        button.type = 'button';
        button.title = file.name;
        button.dataset.url = file.url;
        var label = document.createElement('span');
        label.textContent = file.name;
        button.append(img, label);
        grid.appendChild(button);
      });
      grid.scrollTop = 0;
    }
    async function loadImages() {
      var sequence = ++request;
      files = null;
      filter.value = '';
      grid.replaceChildren();
      hint.textContent = '正在加载图片…';
      dialog.querySelector('a').href = 'images.html?folder=' + folder.value;
      try {
        var result = await Auth.api('../api/images.php?action=list&folder=' + folder.value);
        if (sequence !== request) return;
        if (!result.success) throw new Error(result.error);
        files = result.data;
        render();
      } catch (error) {
        if (sequence === request) hint.textContent = error.message || '图片加载失败，请重新打开图库。';
      }
    }
    folder.addEventListener('change', loadImages);
    filter.addEventListener('input', render);
    dialog.querySelector('button').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('close', function () { request++; grid.replaceChildren(); files = null; });
    grid.addEventListener('click', function (event) {
      var button = event.target.closest('button');
      if (!button) return;
      dialog.close();
      var url = button.dataset.url;
      if (target.tagName === 'TEXTAREA') {
        // 带空格或括号的路径用 Markdown 尖括号包裹，保留后台可识别的原始 URL。
        var path = /[\s()]/.test(url) ? '<' + url + '>' : url;
        target.setRangeText('![](' + path + ')', target.selectionEnd, target.selectionEnd, 'end');
      } else target.value = url;
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.focus();
    });
    return function (field) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-sm btn-ghost edit-choose-image';
      button.textContent = field.tagName === 'TEXTAREA' ? '插入图片' : '选图';
      button.setAttribute('aria-haspopup', 'dialog');
      button.addEventListener('click', function () {
        target = field;
        loadImages();
        dialog.showModal();
      });
      return button;
    };
  }

  function initMarkdown() {
    var editor = form.querySelector('.admin-content-textarea');
    if (!editor || !window.marked) return;

    var tools = document.createElement('div');
    tools.className = 'edit-tools';
    var count = document.createElement('span');
    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'btn btn-ghost btn-sm';
    toggle.textContent = '预览';
    toggle.setAttribute('aria-controls', 'editPreview');
    toggle.setAttribute('aria-expanded', 'false');
    tools.append(editor.labels[0], count);
    var insert = imagePicker && imagePicker(editor);
    if (insert) tools.appendChild(insert);
    tools.appendChild(toggle);
    editor.before(tools);

    var preview = document.createElement('iframe');
    preview.hidden = true;
    preview.id = 'editPreview';
    preview.title = 'Markdown 预览';
    preview.setAttribute('sandbox', '');
    preview.referrerPolicy = 'no-referrer';
    editor.after(preview);

    function updateCount() { count.textContent = editor.value.length + ' 字符'; }
    editor.addEventListener('input', updateCount);
    updateCount();

    // 隔离预览，原始 HTML 按文本显示，禁用链接跳转及脚本。
    var renderer = new window.marked.Renderer();
    renderer.html = function (token) { return Auth.escapeHtml(token.text); };
    renderer.link = function (token) { return '<a>' + this.parser.parseInline(token.tokens) + '</a>'; };
    // 沙箱没有父页面的字体上下文。作品与活动首次预览时内嵌本站字体，保留原有隔离。
    var pixelPreview = page.node === 'works' || page.node === 'events';
    var fontFace = '';
    async function loadPreviewFont() {
      if (!pixelPreview || fontFace) return;
      var response = await fetch('/assets/fonts/minecraft-ae.woff2', {
        cache: 'force-cache', signal: AbortSignal.timeout(3000)
      });
      if (!response.ok) return;
      var blob = await response.blob();
      var url = await new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(reader.result); };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      fontFace = '@font-face{font-family:"Minecraft AE";src:url("' + url + '") format("woff2");unicode-range:U+0000-00B6,U+00B8-10FFFF}';
    }
    function previewDocument() {
      var html = window.marked.parse(editor.value, { renderer: renderer });
      var style = getComputedStyle(editor);
      var font = style.getPropertyValue(pixelPreview ? '--font-body' : '--font-docs');
      return '<!doctype html><html lang="zh-CN"><head>' +
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; font-src data:; img-src https: http:; base-uri \'none\'; form-action \'none\'">' +
        '<meta name="referrer" content="no-referrer"><style>' + fontFace +
        'body{margin:16px;font:15px/1.75 ' + font + ';overflow-wrap:anywhere;color:' + style.getPropertyValue('--c-text') + ';background:' + style.getPropertyValue('--c-surface') + '}' +
        (pixelPreview ? 'pre,code,kbd,samp{font-family:inherit}' : '') +
        'a{color:' + style.getPropertyValue('--c-primary') + ';text-decoration:underline}img{max-width:100%}pre{overflow:auto;padding:12px}' +
        'pre,code{background:color-mix(in srgb,currentColor 7%,transparent)}' +
        'blockquote{margin:0;padding-left:1em;border-left:3px solid GrayText}' +
        'table{border-collapse:collapse}td,th{padding:4px 8px;border:1px solid GrayText}' +
        '</style></head><body>' + (html.trim() || '还没有可预览的内容。') + '</body></html>';
    }

    function revealPreview() {
      // 工具栏刚滚入视口时，预览可能完全落在吸底的保存栏后面。
      var actions = form.querySelector('.form-actions');
      var bottom = Math.min(window.innerHeight, actions.getBoundingClientRect().top) - 12;
      if (preview.getBoundingClientRect().bottom > bottom) {
        tools.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    }
    new MutationObserver(function () {
      if (!preview.hidden) preview.srcdoc = previewDocument();
    }).observe(document.documentElement, { attributeFilter: ['data-theme'] });
    toggle.addEventListener('click', async function () {
      var opening = preview.hidden;
      var source;
      if (opening && pixelPreview && !fontFace) {
        toggle.disabled = true;
        try { await loadPreviewFont(); } catch (e) { /* 字体不可用时仍可预览。 */ }
        toggle.disabled = false;
      }
      try {
        if (opening) source = previewDocument();
      } catch (error) {
        showMessage('预览失败，仍可继续编辑。', 'error');
        return;
      }
      editor.hidden = opening;
      preview.hidden = !opening;
      if (insert) insert.hidden = opening;
      toggle.textContent = opening ? '继续编辑' : '预览';
      toggle.setAttribute('aria-expanded', String(opening));
      if (opening) {
        // 在可见状态下加载，未改动的文档保留上次预览的滚动位置。
        if (preview.srcdoc !== source) preview.srcdoc = source;
        revealPreview();
      } else {
        editor.focus({ preventScroll: true });
      }
    });
  }
})();
