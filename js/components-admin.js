/* /admin/ 外壳。侧栏、快捷跳转和仪表盘共用这一份模块定义。 */
(function () {
  'use strict';
  var nav = [
    { label: '仪表盘',     page: 'index', icon: 'dashboard' },
    { label: '新闻管理',   page: 'news', node: 'news', group: '内容管理', create: '新建新闻' },
    { label: '活动管理',   page: 'events', node: 'events', group: '内容管理', create: '新建活动' },
    { label: '作品管理',   page: 'gallery', node: 'works', group: '内容管理', create: '新建作品' },
    { label: '文档管理',   page: 'docs', node: 'docs', group: '内容管理', create: '新建文档' },
    { label: '图片管理',   page: 'images', node: 'images', group: '内容管理' },
    { label: 'ZIP 文件',   page: 'archives', node: 'archives', group: '内容管理' },
    { label: '留言墙管理', page: 'wall', node: 'wall', group: '社区运营' },
    { label: '捐赠管理',   page: 'donations', node: 'donations', group: '社区运营', create: '记录捐赠' },
    { label: '跑酷排行',   page: 'parkour', node: 'parkour', group: '社区运营' },
    { label: '首页数据',   page: 'stats', node: 'stats', group: '站点设置' },
    { label: '发展历程',   page: 'timeline', node: 'timeline', group: '站点设置' },
    { label: '服务器管理', page: 'servers', node: 'servers', group: '站点设置', create: '添加服务器' },
    { label: 'PCL 主页',   page: 'pcl-cards', node: 'pcl', group: '站点设置', create: '设计卡片' },
    { label: '用户与权限', page: 'users', icon: 'users', superOnly: true, group: '站点设置' }
  ];
  nav.forEach(function (item) {
    item.path = item.page + '.html';
    item.icon = item.icon || item.node;
    if (item.create) item.edit = item.page + '-edit.html';
  });
  var page = location.pathname.split('/').pop().replace(/\.html?$/i, '') || 'index';
  var current = nav.find(function (item) { return item.page === page || item.edit === page + '.html'; });
  // 延用原后台的方块字标。颜色按模块绑定，分组或权限变化时不会错位。
  var blocks = {
    dashboard: '盘', stats: '数', timeline: '历', news: '新', events: '活', works: '作', docs: '文',
    servers: '服', pcl: 'P', images: '图', archives: '包', donations: '捐', parkour: '跑', wall: '墙', users: '权'
  };
  var paths = {
    logout: 'M10 3H5q-2 0-2 2v14q0 2 2 2h5m6-14 5 5-5 5m5-5H9',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
    menu: 'M3 5h18M3 12h18M3 19h18', close: 'M5 5l14 14M5 19 19 5',
    next: 'm9 6 6 6-6 6', plus: 'M12 4v16M4 12h16',
    upload: 'M12 16V3M7 8l5-5 5 5M4 15v5h16v-5',
    refresh: 'M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6m-5 5a8 8 0 0 0 14 4l3-3m0 6v-6h-6',
    panel: 'M3 4h18v16H3zM9 4v16'
  };
  function icon(name) {
    if (blocks[name]) return '<span class="admin-sidenav-icon block-' + name + '" aria-hidden="true">' + blocks[name] + '</span>';
    return '<svg class="admin-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + paths[name] + '"/></svg>';
  }
  function accessible(user) {
    return nav.filter(function (item) {
      return (!item.superOnly || user.role === 'super_admin') && window.UEMAdminAuth.can(user, item.node);
    });
  }
  window.UEMAdminNav = nav;
  window.UEMAdminUI = { icon: icon, accessible: accessible };

  var body = document.body;
  body.classList.add('admin-app', 'admin-gated');
  body.insertAdjacentHTML('afterbegin', `
    <div class="admin-gate-loading" role="status">
      <img src="/assets/img/logo-256.webp" alt="" width="44" height="44">
      <span>正在验证权限…</span>
    </div>
    <aside class="admin-sidenav" id="adminSidenav" aria-label="后台导航">
      <div class="admin-brand-row">
        <a href="index.html" class="admin-sidenav-brand" aria-label="UEMCraft 仪表盘">
          <img src="/assets/img/logo-256.webp" alt="" width="24" height="24"><span>UEMCraft<br>管理后台</span>
        </a>
        <button class="admin-icon-btn mobile-only" id="adminClose" aria-label="收起导航">${icon('close')}</button>
      </div>
      <nav class="admin-sidenav-nav" aria-label="管理模块"></nav>
      <div class="admin-sidenav-foot">
        <a href="/account/" class="admin-profile" title="我的档案">
          <span id="adminAvatar"></span>
          <span><b id="adminName"></b><small id="adminRole"></small></span>
        </a>
        <button class="admin-icon-btn" id="logoutBtn" title="退出登录" aria-label="退出登录">${icon('logout')}<span>退出登录</span></button>
      </div>
    </aside>
    <div class="admin-sidenav-backdrop"></div>
    <header class="admin-topbar">
      <button class="admin-icon-btn" id="adminSidenavToggle" aria-controls="adminSidenav"></button>
      <a href="/" class="admin-topbar-back" aria-label="返回网站">←<span>返回网站</span></a>
      <div id="adminTopbarTitle"></div>
      <button class="admin-finder" aria-label="快速跳转" aria-haspopup="dialog">${icon('search')}<span>快速跳转</span><kbd>Ctrl K</kbd></button>
      <div class="theme-options" role="group" aria-label="主题">
        ${[['light','亮色模式','sun'],['dark','深色模式','moon'],['mc','MC 主题','mc_theme']].map(function (t) {
          return '<button class="theme-option" data-theme-target="' + t[0] + '" title="' + t[1] + '" aria-label="' + t[1] + '"><img src="/assets/svg/' + t[2] + '.svg" alt=""></button>';
        }).join('')}
      </div>
    </header>
    <dialog class="admin-jump" aria-label="快速跳转">
      <div class="admin-jump-head">${icon('search')}<input type="search" aria-label="搜索模块或操作" placeholder="搜索模块或操作" autofocus>
        <button class="admin-icon-btn" aria-label="关闭">${icon('close')}</button>
      </div>
      <div class="admin-jump-results"></div>
    </dialog>
  `);

  function setupFinder(items) {
    var dialog = document.querySelector('.admin-jump');
    var input = dialog.querySelector('input');
    var results = dialog.querySelector('.admin-jump-results');
    var trigger = document.querySelector('.admin-finder');
    if (/Mac|iPhone|iPad/.test(navigator.platform)) trigger.querySelector('kbd').textContent = '⌘ K';
    var options = items.concat(items.filter(function (item) { return item.create; }).map(function (item) {
      return { label: item.create, path: item.edit, icon: 'plus' };
    }));
    function filter() {
      var q = input.value.toLowerCase().trim();
      results.innerHTML = options.filter(function (item) {
        return (item.label + ' ' + item.path).toLowerCase().includes(q);
      }).map(function (item) {
        return '<a href="' + item.path + '">' + icon(item.icon) + item.label + icon('next') + '</a>';
      }).join('') || '<p role="status">没有匹配的模块或操作</p>';
      results.scrollTop = 0;
    }
    function open() {
      document.querySelectorAll('#dashboardActions details[open]').forEach(function (menu) { menu.open = false; });
      input.value = '';
      filter();
      dialog.showModal();
      input.focus();
    }
    trigger.addEventListener('click', open);
    dialog.querySelector('button').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog || e.target.closest('a')) dialog.close();
    });
    input.addEventListener('input', filter);
    dialog.addEventListener('keydown', function (e) {
      if (e.isComposing) return;
      var links = Array.from(results.querySelectorAll('a'));
      if (e.key === 'Enter' && e.target === input && links.length) links[0].click();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        var i = links.indexOf(document.activeElement);
        var next = e.key === 'ArrowDown' ? i + 1 : (i < 0 ? links.length - 1 : i - 1);
        (links[next] || input).focus();
      }
    });
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]') && !body.classList.contains('drawer-open')) {
        e.preventDefault();
        open();
      }
    });
  }

  function setupSidebar() {
    var mobile = matchMedia('(max-width: 992px)');
    var side = document.getElementById('adminSidenav');
    var toggle = document.getElementById('adminSidenavToggle');
    var closeBtn = document.getElementById('adminClose');
    var collapsed = false;
    try { collapsed = localStorage.getItem('uemcraft-admin-compact') === '1'; } catch (e) {}
    function layout(drawer) {
      var narrow = mobile.matches;
      var open = narrow ? drawer : !collapsed;
      body.classList.toggle('drawer-open', drawer);
      body.classList.toggle('admin-compact', !narrow && collapsed);
      side.inert = narrow && !drawer;
      side.setAttribute('role', drawer ? 'dialog' : 'complementary');
      if (drawer) side.setAttribute('aria-modal', 'true');
      else side.removeAttribute('aria-modal');
      document.querySelectorAll('#main, .admin-topbar, .skip-link').forEach(function (el) { el.inert = drawer; });
      toggle.innerHTML = icon(narrow ? 'menu' : 'panel');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.title = open ? '收起导航' : '展开导航';
      toggle.setAttribute('aria-label', toggle.title);
      if (drawer) closeBtn.focus();
      var active = side.querySelector('.is-active');
      if (active && !side.inert) active.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
    function close() { layout(false); toggle.focus(); }
    toggle.addEventListener('click', function () {
      if (!mobile.matches) {
        collapsed = !collapsed;
        try { localStorage.setItem('uemcraft-admin-compact', collapsed ? '1' : '0'); } catch (e) {}
      }
      layout(mobile.matches);
    });
    document.querySelector('.admin-sidenav-backdrop').addEventListener('click', close);
    closeBtn.addEventListener('click', close);
    side.addEventListener('keydown', function (e) {
      if (!body.classList.contains('drawer-open')) return;
      if (e.key === 'Escape') close();
      if (e.key !== 'Tab') return;
      var first = side.querySelector('a');
      var last = document.getElementById('logoutBtn');
      if (e.shiftKey && e.target === first) { e.preventDefault(); last.focus(); }
      if (!e.shiftKey && e.target === last) { e.preventDefault(); first.focus(); }
    });
    mobile.addEventListener('change', function () { layout(false); });
    layout(false);
  }

  function renderShell(user, Auth) {
    var items = accessible(user);
    var group;
    document.querySelector('.admin-sidenav-nav').innerHTML = items.map(function (item) {
      var heading = item.group && item.group !== group ? '<div class="admin-nav-heading">' + item.group + '</div>' : '';
      group = item.group;
      var active = item === current;
      return heading + '<a class="admin-sidenav-link' + (active ? ' is-active' : '') + '" href="' + item.path + '"'
        + (active ? ' aria-current="page"' : '') + ' title="' + item.label + '" aria-label="' + item.label + '">'
        + icon(item.icon) + '<span class="admin-sidenav-label">' + item.label + '</span></a>';
    }).join('');
    var title = document.getElementById('adminTopbarTitle');
    var crumb = document.querySelector('.admin-page-header .breadcrumb');
    if (crumb) {
      if (crumb.firstElementChild && crumb.firstElementChild.getAttribute('href') === '/index.html') {
        crumb.firstElementChild.remove();
        crumb.firstElementChild.remove();
      }
      title.appendChild(crumb);
    } else title.textContent = current.label;
    var name = user.nickname || user.player_name || '管理员';
    Auth.setText('adminName', name);
    Auth.setText('adminRole', user.role === 'super_admin' ? '超级管理员' : '管理员');
    var avatar = document.getElementById('adminAvatar');
    avatar.textContent = Array.from(name)[0];
    if (user.avatar) {
      var img = new Image();
      img.alt = '';
      img.onload = function () { avatar.replaceChildren(img); };
      img.src = user.avatar;
    }
    document.getElementById('logoutBtn').addEventListener('click', Auth.logout);
    var skip = document.querySelector('.skip-link');
    if (skip) body.prepend(skip);
    setupFinder(items);
    document.querySelector('.admin-gate-loading').remove();
    body.classList.remove('admin-gated');
    body.classList.add('admin-verified');
    setupSidebar();
  }

  document.addEventListener('DOMContentLoaded', async function () {
    var Auth = window.UEMAdminAuth;
    try {
      var user = await Auth.gate(current.node, current.superOnly);
      renderShell(user, Auth);
    } catch (err) {
      if (err.redirected) return;
      var loader = document.querySelector('.admin-gate-loading');
      if (!loader) throw err;
      loader.querySelector('span').textContent = '暂时无法验证管理权限，请检查网络后重试。';
      loader.insertAdjacentHTML('beforeend', '<button class="btn btn-primary">重新验证</button><a href="/">返回网站</a>');
      loader.querySelector('button').onclick = function () { location.reload(); };
    }
  });
})();
