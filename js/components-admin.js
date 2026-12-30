/* ============================================================
   components-admin.js — 共享组件：管理后台控制台外壳
   放在 <body> 后第一个 script，同步注入：
     - 左侧竖向导航（.admin-sidenav）
     - 顶部工具条（.admin-topbar）
   并给 <body> 加 .admin-app 类，由 admin.css 负责布局。

   导航项在此定义（单一数据源），当前页高亮由 location.pathname 推断。
   注意：本组件不引入前台 .site-header，后台为独立控制台外壳。
   ============================================================ */
(function () {
  'use strict';

  /* ---- 导航项定义（单一数据源） ---- */
  // match: 与 admin/ 下 *.html 的文件名（不含扩展名）匹配
  // node: 对应的权限节点（与 api/common.php 的 ADMIN_PERMISSION_NODES 一致）；null = 只要求管理员身份
  // superOnly: 仅超级管理员可见
  var ADMIN_NAV = [
    { label: '仪表盘',     path: 'index.html',   match: ['index', ''],              icon: '盘', node: null, desc: '内容管理总览与快捷入口' },
    { label: '首页数据',   path: 'stats.html',   match: ['stats'],                 icon: '数', node: 'stats', desc: '管理首页 Hero 统计条' },
    { label: '发展历程',   path: 'timeline.html', match: ['timeline'],             icon: '历', node: 'timeline', desc: '管理关于页发展历程时间轴' },
    { label: '新闻管理',   path: 'news.html',    match: ['news', 'news-edit'],      icon: '新', node: 'news', desc: '创建、编辑、发布新闻文章', statsHtml: '<span class="admin-stat">已发布 <strong id="newsPublished">-</strong> 篇</span><span class="admin-meta-sep" aria-hidden="true"></span><span class="admin-stat">草稿 <strong id="newsDraft">-</strong> 篇</span>' },
    { label: '活动管理',   path: 'events.html',  match: ['events', 'events-edit'],  icon: '活', node: 'events', desc: '发布活动、维护状态与精选', statsHtml: '<span class="admin-stat">近期 <strong id="eventsUpcoming">-</strong> 个</span><span class="admin-meta-sep" aria-hidden="true"></span><span class="admin-stat">往期 <strong id="eventsPast">-</strong> 个</span>' },
    { label: '作品管理',   path: 'gallery.html', match: ['gallery', 'gallery-edit'], icon: '作', node: 'works', desc: '社员作品、相册与下载链接', statsHtml: '<span class="admin-stat">已发布 <strong id="worksPublished">-</strong> 件</span><span class="admin-meta-sep" aria-hidden="true"></span><span class="admin-stat">草稿 <strong id="worksDraft">-</strong> 件</span>' },
    { label: '文档管理',   path: 'docs.html',    match: ['docs', 'docs-edit'],      icon: '文', node: 'docs', desc: '指南与文档、分类与排序', statsHtml: '<span class="admin-stat">已发布 <strong id="docsPublished">-</strong> 篇</span><span class="admin-meta-sep" aria-hidden="true"></span><span class="admin-stat">草稿 <strong id="docsDraft">-</strong> 篇</span>' },
    { label: '服务器管理', path: 'servers.html', match: ['servers', 'servers-edit'], icon: '服', node: 'servers', desc: '服务器地址、版本与状态', statsHtml: '<span class="admin-stat">已配置 <strong id="serverCount">-</strong> 台</span>' },
    { label: 'PCL 主页',   path: 'pcl-cards.html', match: ['pcl-cards', 'pcl-cards-edit'], icon: 'P', node: 'pcl', desc: '设计 PCL2 启动器主页卡片与变量', statsHtml: '<span class="admin-stat">已配置 <strong id="pclCardCount">-</strong> 张卡片</span>' },
    { label: '图片管理',   path: 'images.html',  match: ['images'],                 icon: '图', node: 'images', desc: '浏览、上传、重命名图片资源', statsHtml: '浏览 / 上传 / 删除' },
    { label: '捐赠管理',   path: 'donations.html', match: ['donations', 'donations-edit'], icon: '捐', node: 'donations', desc: '记录与管理成员捐赠', statsHtml: '<span class="admin-stat">共 <strong id="donationCount">-</strong> 条</span><span class="admin-meta-sep" aria-hidden="true"></span><span class="admin-stat">本月 <strong id="donationMonthCount">-</strong> 条</span>' },
    { label: '跑酷排行',   path: 'parkour.html',  match: ['parkour'],               icon: '跑', node: 'parkour', desc: '导入 parkour.db 并管理排行榜', statsHtml: '地图 / 记录 / 封榜' },
    { label: '留言墙管理', path: 'wall.html',    match: ['wall'],                   icon: '墙', node: 'wall', desc: '留言审核、编辑与删除', statsHtml: '审核 / 编辑 / 删除' },
    { label: '用户与权限', path: 'users.html',   match: ['users'],                  icon: '权', node: null, superOnly: true, desc: '设置管理员、分配权限与超管转交' },
  ];

  /* ---- 当前页文件名（不含扩展名），如 /admin/news-edit.html → news-edit ---- */
  function currentKey() {
    var p = location.pathname;
    var base = p.slice(p.lastIndexOf('/') + 1);
    return base.replace(/\.html?$/i, '').toLowerCase();
  }

  function isActive(item) {
    var key = currentKey();
    for (var i = 0; i < item.match.length; i++) {
      if (item.match[i] === key) return true;
    }
    return false;
  }

  /* ---- 按会话权限隐藏无权限的导航项（“隐藏并拦截”：接口层另有 401/403 兜底） ---- */
  function hydrateNav() {
    var Auth = window.UEMAdminAuth;
    if (!Auth) return;
    Auth.session().then(function (user) {
      var links = document.querySelectorAll('.admin-sidenav-link');
      for (var i = 0; i < links.length; i++) {
        var link = links[i];
        var node = link.getAttribute('data-node');
        var superOnly = link.getAttribute('data-super-only') === '1';
        var allowed = Auth.isAdminRole(user)
          && (!superOnly || user.role === 'super_admin')
          && Auth.can(user, node);
        if (!allowed) link.style.display = 'none';
      }
    });
  }

  /* ---- 渲染 ---- */
  function render() {
    var key = currentKey();
    document.body.classList.add('admin-app');

    var navLinks = '';
    for (var i = 0; i < ADMIN_NAV.length; i++) {
      var item = ADMIN_NAV[i];
      var active = isActive(item);
      navLinks += '<a href="' + item.path + '" class="admin-sidenav-link' + (active ? ' is-active' : '') + '"'
        + (item.node ? ' data-node="' + item.node + '"' : '')
        + (item.superOnly ? ' data-super-only="1"' : '')
        + (active ? ' aria-current="page"' : '') + '>';
      navLinks += '<span class="admin-sidenav-icon" aria-hidden="true">' + item.icon + '</span>';
      navLinks += '<span class="admin-sidenav-label">' + item.label + '</span>';
      navLinks += '</a>';
    }

    var html = '';

    /* ---- 左侧竖向导航 ---- */
    html += '<aside class="admin-sidenav" id="adminSidenav" aria-label="后台导航">';
    html += '<a href="index.html" class="admin-sidenav-brand">';
    html += '<img src="/assets/img/logo-256.webp" alt="" width="24" height="24">';
    html += '<span>UEMCraft<br>管理后台</span>';
    html += '</a>';
    html += '<nav class="admin-sidenav-nav">' + navLinks + '</nav>';
    html += '<div class="admin-sidenav-foot">';
    html += '<button type="button" class="admin-sidenav-logout" id="logoutBtn">退出登录</button>';
    html += '</div>';
    html += '</aside>';

    /* ---- 顶部工具条 ---- */
    html += '<header class="admin-topbar">';
    html += '<button type="button" class="admin-sidenav-toggle" id="adminSidenavToggle"'
      + ' aria-label="展开导航" aria-expanded="false" aria-controls="adminSidenav">'
      + '<span></span><span></span><span></span></button>';
    html += '<a href="/index.html" class="admin-topbar-back">← 返回网站</a>';
    html += '<span class="admin-topbar-title" id="adminTopbarTitle"></span>';
    html += '<div class="admin-topbar-right">';
    html += '<div class="theme-options admin-topbar-theme">';
    html += '<button class="theme-option" data-theme-target="light" title="亮色模式" aria-label="亮色模式"><img src="/assets/svg/sun.svg" alt="" width="18" height="18"></button>';
    html += '<button class="theme-option" data-theme-target="dark" title="深色模式" aria-label="深色模式"><img src="/assets/svg/moon.svg" alt="" width="18" height="18"></button>';
    html += '<button class="theme-option" data-theme-target="mc" title="MC 主题" aria-label="MC 主题"><img src="/assets/svg/mc_theme.svg" alt="" width="18" height="18"></button>';
    html += '<button class="theme-option" data-theme-target="sheep" title="丁未羊年" aria-label="丁未羊年"><img src="/assets/img/sheep/ram.png" alt="" width="18" height="18"></button>';
    html += '</div>';
    html += '</div></header>';

    /* ---- 权限门控：校验通过前隐藏全部内容，仅显示验证指示 ----
       同步加类（在浏览器绘制前执行），无论网络多慢都不会闪现管理界面；
       DOMContentLoaded 后由 admin-auth.js 的 gate() 完成校验并解除。 */
    document.body.classList.add('admin-gated');
    html += '<div class="admin-gate-loading" aria-live="polite">'
      + '<img src="/assets/img/logo-256.webp" alt="" width="40" height="40">'
      + '<span>正在验证权限…</span></div>';

    document.write(html);

    /* ---- 顶栏标题 = 当前导航项名称 ---- */
    for (var j = 0; j < ADMIN_NAV.length; j++) {
      if (ADMIN_NAV[j].match.indexOf(key) !== -1) {
        window.__adminPageLabel = ADMIN_NAV[j].label;
        break;
      }
    }

    /* ---- 外壳自身的控件绑定 ---- */
    document.addEventListener('DOMContentLoaded', function () {
      var title = document.getElementById('adminTopbarTitle');
      if (title && window.__adminPageLabel) title.textContent = window.__adminPageLabel;

      /* ---- 门控校验：通过后解除隐藏并按权限过滤侧栏 ---- */
      var Auth = window.UEMAdminAuth;
      if (Auth) {
        Auth.gate().then(function (user) {
          document.body.classList.remove('admin-gated');
          document.body.classList.add('admin-verified');
          var gateEl = document.querySelector('.admin-gate-loading');
          if (gateEl) gateEl.remove();
          hydrateNav(user);
          window.__adminUser = user;
        }).catch(function () {
          // gate 内部已跳转登录页，这里仅兜底移除加载指示
          var gateEl = document.querySelector('.admin-gate-loading');
          if (gateEl) gateEl.remove();
        });
      } else {
        document.body.classList.remove('admin-gated');
      }

      hydrateNav();

      /* 退出登录：按钮由本组件注入，故绑定也放在这里，
         各页模块（admin-list.js / admin-edit.js / admin-dashboard.js）不再重复实现。 */
      var logout = document.getElementById('logoutBtn');
      if (logout) {
        logout.addEventListener('click', function () {
          var Auth = window.UEMAdminAuth;
          if (Auth) { Auth.logout(); return; }
          // 兜底：admin-auth.js 未加载时也要能退出，不能变成死按钮
          location.href = 'login.html';
        });
      }

      var toggle = document.getElementById('adminSidenavToggle');
      var sidenav = document.getElementById('adminSidenav');
      if (!toggle || !sidenav) return;

      // 抽屉遮罩
      var backdrop = document.createElement('div');
      backdrop.className = 'admin-sidenav-backdrop';
      document.body.appendChild(backdrop);

      function setOpen(open) {
        sidenav.classList.toggle('is-open', open);
        backdrop.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      }

      toggle.addEventListener('click', function () {
        setOpen(!sidenav.classList.contains('is-open'));
      });
      backdrop.addEventListener('click', function () { setOpen(false); });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') setOpen(false);
      });
      sidenav.addEventListener('click', function (e) {
        if (e.target.closest('a')) setOpen(false);
      });
    });
  }

  /* 单一数据源对外暴露：仪表盘行等派生视图共用，避免两处维护 */
  window.UEMAdminNav = ADMIN_NAV;

  render();
})();
