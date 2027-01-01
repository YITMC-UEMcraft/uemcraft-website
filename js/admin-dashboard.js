/* 模块入口与侧栏同源。一次刷新只请求摘要，无需下载正文和完整配置。 */
(function () {
  'use strict';
  const Auth = window.UEMAdminAuth;
  const { icon, accessible } = window.UEMAdminUI;
  const byId = id => document.getElementById(id);
  const esc = Auth.escapeHtml;
  const labels = { news: '新闻', events: '活动', works: '作品', docs: '文档' };
  const units = { wall: '条留言', donations: '条记录', servers: '台服务器', pcl: '张卡片', parkour: '张地图',
    stats: '项数据', timeline: '个节点', users: '位用户', images: '', archives: '个文件' };
  const statuses = { published: '已发布', draft: '草稿', upcoming: '即将开始', ongoing: '进行中', past: '已结束' };
  const filter = byId('recentType');
  const refresh = byId('refreshDashboard');
  const info = byId('dashboardTime');
  let content, other, data;

  function header(user, items) {
    const date = new Date();
    byId('dashboardDate').textContent = date.toLocaleDateString('zh-CN', {
      year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
    });
    byId('welcome').textContent = '欢迎回来，' + (user.nickname || user.player_name || '管理员');
    const actions = byId('dashboardActions');
    const create = items.filter(item => item.create);
    if (create.length) {
      actions.innerHTML = '<details><summary class="btn btn-primary">' + icon('plus') + '新建内容' + icon('next') + '</summary><div>'
        + create.map(item => '<a href="' + item.edit + '">' + icon(item.icon) + item.create + '</a>').join('')
        + '</div></details>';
      const menu = actions.querySelector('details');
      document.addEventListener('click', e => {
        if (!menu.contains(e.target) || e.target.closest('a')) menu.open = false;
      });
      menu.addEventListener('keydown', e => {
        if (e.key === 'Escape') { menu.open = false; menu.querySelector('summary').focus(); }
      });
      menu.addEventListener('focusout', e => {
        if (e.relatedTarget && !menu.contains(e.relatedTarget)) menu.open = false;
      });
    }
    if (Auth.can(user, 'images')) {
      actions.insertAdjacentHTML('beforeend', '<a class="btn btn-ghost" href="images.html">' + icon('upload') + '上传图片</a>');
    }
  }

  function metric(item) {
    const key = item.node;
    const row = data?.stats[key];
    const isEvent = key === 'events';
    const primary = isEvent ? 'ongoing' : 'published';
    const secondary = isEvent ? 'upcoming' : 'draft';
    const total = row ? row.total : '—';
    const count = status => row ? (row[status] || 0) : '—';
    const link = status => '<a href="' + item.path + '?status=' + status + '">' + statuses[status] + ' <b>' + count(status) + '</b></a>';
    return '<article class="metric">'
      + '<a class="metric-main" href="' + item.path + '">' + icon(item.icon)
      + labels[key] + '总数' + icon('next') + '<strong>' + total + '</strong></a>'
      + '<div class="metric-split">' + link(primary) + link(secondary) + '</div></article>';
  }

  function renderRecent() {
    const entries = content.filter(item => !filter.value || filter.value === item.node)
      .flatMap(item => (data.recent[item.node] || []).map(row => ({ ...row, item })))
      .sort((a, b) => b.updated_at - a.updated_at || b.id - a.id).slice(0, 6);
    byId('recentList').innerHTML = entries.map(row => {
      const { item } = row;
      const time = new Date(row.updated_at * 1000);
      const label = time.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
      return '<a class="recent-row" href="' + item.edit + '?id=' + Number(row.id) + '">'
        + '<span class="recent-type">' + labels[item.node] + '</span><b title="' + esc(row.title) + '">' + esc(row.title) + '</b>'
        + '<span class="recent-status state-' + esc(row.status) + '">' + esc(statuses[row.status] || row.status) + '</span>'
        + '<time title="' + time.toLocaleString('zh-CN') + '" datetime="' + time.toISOString() + '">' + label + '</time></a>';
    }).join('') || '<p class="wall-empty">' + (data.failed.some(key => labels[key] && (!filter.value || key === filter.value))
      ? '部分记录无法加载，请刷新重试。' : '暂无更新记录') + '</p>';
  }

  function render() {
    byId('dashboardList').innerHTML = content.map(metric).join('');
    byId('moduleList').innerHTML = other.map(item => {
      const key = item.node || 'users';
      const row = data?.stats[key];
      let count = row ? row.total + ' ' + units[key] : '—';
      if (row && key === 'donations') count += '（本月 ' + row.monthly + '）';
      if (key === 'images') count = '浏览与上传';
      return '<a href="' + item.path + '">' + icon(item.icon) + item.label + '<span class="module-count">' + count + '</span>' + icon('next') + '</a>';
    }).join('');
    if (data) renderRecent();
    else byId('recentList').innerHTML = '<p class="wall-loading">正在加载…</p>';
  }

  async function load() {
    if (refresh.disabled) return;
    const error = byId('dashboardError');
    error.hidden = true;
    refresh.disabled = true;
    byId('dashboardList').setAttribute('aria-busy', 'true');
    info.textContent = '正在更新…';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const json = await Auth.api('/api/dashboard.php', { signal: controller.signal });
      if (!json.success) throw new Error(json.error);
      data = json.data;
      render();
      filter.disabled = false;
      info.textContent = '更新于 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
      if (data.failed.length) {
        const names = content.concat(other).filter(item => data.failed.includes(item.node || 'users')).map(item => item.label);
        error.textContent = names.join('、') + '的数据暂不可用，请刷新重试。';
        error.hidden = false;
      }
    } catch (e) {
      info.textContent = '';
      error.textContent = '概览更新失败，' + (data ? '仍显示上次结果。' : '仍可打开各管理模块。') + '请稍后刷新重试。';
      error.hidden = false;
      if (!data) byId('recentList').innerHTML = '<p class="wall-empty">暂时无法加载记录</p>';
    } finally {
      clearTimeout(timeout);
      refresh.disabled = false;
      byId('dashboardList').setAttribute('aria-busy', 'false');
    }
  }

  Auth.requireAuth().then(user => {
    const items = accessible(user).filter(item => item.page !== 'index');
    content = items.filter(item => labels[item.node]);
    other = items.filter(item => !labels[item.node]);
    header(user, items);
    if (!items.length) {
      byId('overviewHeading').textContent = '尚未分配管理模块';
      refresh.hidden = true;
      byId('dashboardList').setAttribute('aria-busy', 'false');
      byId('dashboardList').textContent = '请联系超级管理员分配权限。';
      return;
    }
    byId('recentPanel').hidden = !content.length;
    byId('modulePanel').hidden = !other.length;
    if (!content.length) {
      byId('overviewHeading').textContent = '管理模块';
      byId('modulePanel').querySelector('.dashboard-heading').hidden = true;
    }
    filter.hidden = content.length < 2;
    filter.disabled = true;
    content.forEach(item => filter.add(new Option(labels[item.node], item.node)));
    filter.addEventListener('change', renderRecent);
    refresh.insertAdjacentHTML('afterbegin', icon('refresh'));
    refresh.addEventListener('click', load);
    render();
    load();
  }, () => { /* 外壳负责登录跳转与重试 */ });
})();
