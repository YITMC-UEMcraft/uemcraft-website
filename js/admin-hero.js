/* 首页轮播顺序独立保存，原图由图片管理模块维护。 */
(function () {
  'use strict';
  const Auth = window.UEMAdminAuth;
  const el = id => document.getElementById('hero' + id);
  const message = (text, type) => Auth.showMessage(el('Message'), text, type);
  const esc = Auth.escapeHtml;
  const api = '/api/stats.php?action=';
  const gallery = '/api/images.php?action=';
  let saved = [], slides = [], defaults = [], library = [];
  let limit, canUpload, busy = false;

  const changed = () => JSON.stringify(saved) !== JSON.stringify(slides);
  Auth.guardChanges(changed, () => busy);

  async function request(url, options) {
    const result = await Auth.api(url, options);
    if (!result.success) throw new Error(result.error || '操作失败，请重试');
    return result;
  }

  function render() {
    el('Slides').innerHTML = slides.map((url, i) => {
      const name = esc(url.split('/').pop());
      return '<li data-index="' + i + '"><img src="' + esc(url) + '" alt="' + name + '" title="' + name + '">' +
        '<b>' + (i + 1) + '</b><div class="entry-actions">' +
        '<button class="btn btn-ghost btn-sm" data-move="-1"' + (!i ? ' disabled' : '') + '>前移</button>' +
        '<button class="btn btn-ghost btn-sm" data-move="1"' + (i === slides.length - 1 ? ' disabled' : '') + '>后移</button>' +
        '<button class="btn btn-ghost btn-sm admin-btn-danger" data-remove>移除</button></div></li>';
    }).join('');
    const full = slides.length >= limit;
    el('Count').textContent = '已选 ' + slides.length + ' / ' + limit + ' 张';
    el('Undo').disabled = !changed();
    el('Save').disabled = !changed() || !slides.length;
    el('Upload').disabled = full;
    el('Hint').textContent = !slides.length ? '请至少选择一张图片' : changed() ? '尚未保存' : '';
    const choices = [...new Set([...defaults, ...saved, ...library])].filter(url => !slides.includes(url));
    el('Choices').innerHTML = full ? '已达上限，请先移除一张图片。' : choices.map(url =>
      '<button type="button" data-url="' + esc(url) + '"><img loading="lazy" src="' + esc(url) + '" alt="">+ ' +
      esc(url.split('/').pop()) + '</button>'
    ).join('') || '没有更多可添加的图片。';
  }

  async function run(action) {
    if (busy) return;
    busy = el('Controls').disabled = true;
    message('');
    try {
      await action();
    } catch (err) {
      message(err.message, 'error');
    } finally {
      busy = el('Controls').disabled = false;
      render();
    }
  }

  el('Slides').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const i = Number(button.closest('li').dataset.index);
    const item = slides.splice(i, 1)[0];
    const move = Number(button.dataset.move || 0);
    if (move) slides.splice(i + move, 0, item);
    message('');
    render();
    const row = el('Slides').children[move ? i + move : Math.min(i, slides.length - 1)];
    const target = move ? '[data-move="' + move + '"]:enabled' : '[data-remove]';
    const next = row?.querySelector(target) || row?.querySelector('button:enabled');
    (next || el('Pick')).focus();
  });

  el('Pick').onclick = () => {
    const open = el('Library').hidden;
    el('Library').hidden = !open;
    el('Pick').setAttribute('aria-expanded', String(open));
    el('Pick').textContent = open ? '收起图库' : '从图库添加';
    if (open && canUpload) run(async () => {
      const result = await request(gallery + 'list&folder=hero');
      library = result.data.map(item => item.url);
    });
  };
  el('Choices').onclick = event => {
    const button = event.target.closest('button[data-url]');
    if (!button || slides.length >= limit) return;
    slides.push(button.dataset.url);
    message('');
    render();
  };
  el('Upload').onclick = () => el('Files').click();
  el('Files').onchange = () => {
    const files = Array.from(el('Files').files);
    el('Files').value = '';
    if (files.length + slides.length > limit) return message('还可以添加 ' + (limit - slides.length) + ' 张图片', 'error');
    run(async () => {
      const failed = [];
      for (const file of files) {
        if (!file.size || file.size > 10 * 1024 * 1024 || !/\.(jpe?g|png|webp|gif)$/i.test(file.name)) {
          failed.push(file.name + '（文件为空、超过 10 MB 或格式不支持）');
          continue;
        }
        message('正在上传 ' + file.name + '…', 'info');
        const body = new FormData();
        body.append('file', file);
        try {
          const result = await request(gallery + 'upload&folder=hero', { method: 'POST', body });
          library.unshift(result.data.url);
          slides.push(result.data.url);
        } catch (err) {
          if (err.redirected || err.forbidden) throw err;
          failed.push(file.name + '（' + err.message + '）');
        }
      }
      message(failed.length ? '上传失败 ' + failed.join('、') : '已加入图库，保存轮播后将在首页显示。', failed.length ? 'error' : 'info');
    });
  };
  el('Undo').onclick = () => { slides = saved.slice(); message(''); render(); };
  el('Reset').onclick = () => { slides = defaults.slice(); message(''); render(); };
  el('Save').onclick = () => run(async () => {
    const result = await request(api + 'save_hero', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ images: slides })
    });
    saved = result.data;
    message('轮播已保存', 'success');
  });

  async function load() {
    try {
      const user = await Auth.requireAuth('stats');
      const result = await request(api + 'hero');
      canUpload = Auth.can(user, 'images');
      el('Manage').hidden = el('Upload').hidden = !canUpload;
      if (!canUpload) el('UploadHint').textContent = '可选择默认图和当前轮播图。上传或浏览更多图片需要图片管理权限。';
      saved = result.data;
      defaults = result.defaults;
      slides = saved.slice();
      limit = result.limit;
      render();
      el('Controls').disabled = false;
      message('');
    } catch (err) {
      message(err.message, 'error');
      const retry = document.createElement('button');
      retry.className = 'btn btn-ghost btn-sm';
      retry.textContent = '重试';
      retry.onclick = load;
      el('Message').appendChild(retry);
    }
  }
  load();
})();
