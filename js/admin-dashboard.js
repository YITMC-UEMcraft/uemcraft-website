/* ============================================================
   admin-dashboard.js — 管理后台仪表盘
   模块行从 UEMAdminNav（components-admin.js 的 ADMIN_NAV）动态渲染，
   与侧栏单一数据源、同一套权限过滤，保证仪表盘与侧栏永远一致。
   统计按权限节点按需加载（strong id 与原静态行保持不变）。
   ============================================================ */
(function () {
  'use strict';

  var Auth = window.UEMAdminAuth;
  if (!Auth) return;

  // DOM 检测：仅在仪表盘页运行
  var listEl = document.getElementById('dashboardList');
  if (!listEl) return;
  if (!document.querySelector('.admin-dashboard-list')) return;

  function esc(text) {
    return Auth.escapeHtml(text);
  }

  /* 渲染模块行：与侧栏 ADMIN_NAV 同源同过滤 */
  function renderRows(user) {
    var nav = window.UEMAdminNav || [];
    var html = '';
    nav.forEach(function (item) {
      if (item.path === 'index.html') return;                 // 仪表盘自身
      if (item.superOnly && user.role !== 'super_admin') return;
      if (item.node && !Auth.can(user, item.node)) return;    // 无权限模块不渲染

      html += '<a href="' + item.path + '" class="admin-dashboard-row">';
      html += '<span class="admin-dashboard-row-icon" aria-hidden="true">' + esc(item.icon) + '</span>';
      html += '<span class="admin-dashboard-row-main">';
      html += '<span class="admin-dashboard-row-name">' + esc(item.label) + '</span>';
      html += '<span class="admin-dashboard-row-desc">' + esc(item.desc || '') + '</span>';
      html += '</span>';
      if (item.statsHtml) {
        html += '<span class="admin-dashboard-row-stats">' + item.statsHtml + '</span>';
      }
      html += '<span class="admin-dashboard-row-arrow" aria-hidden="true">→</span>';
      html += '</a>';
    });
    listEl.innerHTML = html;
  }

  /* ---- 统计（按权限节点按需加载） ---- */
  function loadStats(user) {
    if (Auth.can(user, 'news')) {
      Auth.api('../api/news.php?action=admin_list&limit=1').then(function (json) {
        if (json.success) {
          var total = json.total || 0;
          Auth.api('../api/news.php?action=admin_list&limit=1&status=published').then(function (r) {
            Auth.setText('newsPublished', r.success ? (r.total || 0) : 0);
            Auth.setText('newsDraft', total - (r.success ? (r.total || 0) : 0));
          });
        }
      }).catch(function () {});
    }

    if (Auth.can(user, 'events')) {
      Auth.api('../api/events.php?action=admin_list&limit=1').then(function (json) {
        if (json.success) {
          var total = json.total || 0;
          Auth.api('../api/events.php?action=admin_list&limit=1&status=upcoming').then(function (r1) {
            Auth.api('../api/events.php?action=admin_list&limit=1&status=ongoing').then(function (r2) {
              var up = (r1.success ? (r1.total || 0) : 0) + (r2.success ? (r2.total || 0) : 0);
              Auth.setText('eventsUpcoming', up);
              Auth.setText('eventsPast', total - up);
            });
          });
        }
      }).catch(function () {});
    }

    if (Auth.can(user, 'works')) {
      Auth.api('../api/works.php?action=admin_list&limit=1').then(function (json) {
        if (json.success) {
          var total = json.total || 0;
          Auth.api('../api/works.php?action=admin_list&limit=1&status=published').then(function (r) {
            Auth.setText('worksPublished', r.success ? (r.total || 0) : 0);
            Auth.setText('worksDraft', total - (r.success ? (r.total || 0) : 0));
          });
        }
      }).catch(function () {});
    }

    if (Auth.can(user, 'docs')) {
      Auth.api('../api/docs.php?action=admin_list&limit=1&status=all').then(function (json) {
        if (json.success) {
          var total = json.total || 0;
          Auth.api('../api/docs.php?action=admin_list&limit=1&status=published').then(function (r) {
            Auth.setText('docsPublished', r.success ? (r.total || 0) : 0);
            Auth.setText('docsDraft', total - (r.success ? (r.total || 0) : 0));
          });
        }
      }).catch(function () {});
    }

    if (Auth.can(user, 'servers')) {
      Auth.api('../api/servers.php?action=admin_list&limit=1').then(function (json) {
        if (json.success) Auth.setText('serverCount', json.total || 0);
      }).catch(function () {});
    }

    if (Auth.can(user, 'donations')) {
      Auth.api('../api/donations.php?action=admin_list&limit=1').then(function (json) {
        if (json.success) {
          Auth.setText('donationCount', json.total || 0);
          var d = new Date();
          var month = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2);
          Auth.api('../api/donations.php?action=admin_list&limit=1&month=' + month).then(function (r) {
            Auth.setText('donationMonthCount', r.success ? (r.total || 0) : 0);
          });
        }
      }).catch(function () {});
    }

    if (Auth.can(user, 'pcl')) {
      Auth.api('../api/pcl.php?action=card_list').then(function (json) {
        if (json.success) Auth.setText('pclCardCount', (json.data || []).length);
      }).catch(function () {});
    }
  }

  Auth.requireAuth().then(function (user) {
    renderRows(user);
    loadStats(user);
  }).catch(function () {});

  // 退出按钮由 components-admin.js（外壳）统一绑定
})();
