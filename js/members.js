/* ============================================================
   members.js — 关于我们页「全体成员」墙
   数据：/api/user.php?action=members（仅公开主页用户，按加入时间排序）
   支持：昵称/角色名/标签搜索 + 标签筛选；每格整卡链接 → /profile/?id=N
   ============================================================ */
(function () {
  'use strict';

  var API = '/api/user.php?action=members';
  var wall = document.getElementById('membersWall');
  if (!wall) return;

  var pageSize = 12;
  var page = 1;
  var state = { all: [], query: '', tag: '' };
  var search = document.getElementById('membersSearch');
  var tagFilter = document.getElementById('membersTagFilter');
  var empty = document.getElementById('membersStatus');
  var pager = document.getElementById('membersPager');
  var prev = document.getElementById('membersPrev');
  var next = document.getElementById('membersNext');

  function escapeHtml(text) {
    var u = window.UEMUtils;
    return u ? u.escapeHtml(text) : (function () {
      var d = document.createElement('div');
      d.textContent = text || '';
      return d.innerHTML;
    })();
  }

  function escapeAttr(text) {
    return escapeHtml(text).replace(/"/g, '&quot;');
  }

  function tagsOf(member) {
    return Array.isArray(member.tags) ? member.tags : [];
  }

  function filtered() {
    var q = state.query.trim().toLowerCase();
    return state.all.filter(function (m) {
      var tags = tagsOf(m);
      if (state.tag && tags.indexOf(state.tag) === -1) return false;
      if (!q) return true;
      var hay = [m.nickname || '', m.player_name || ''].concat(tags).join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  function renderTagFilter() {
    var tags = new Set();
    state.all.forEach(function (m) {
      tagsOf(m).forEach(function (t) { tags.add(t); });
    });
    if (!tags.size) return;
    var html = '<button type="button" class="member-tagfilter-btn" data-tag="">全部</button>';
    tags.forEach(function (t) {
      html += '<button type="button" class="member-tagfilter-btn" data-tag="' + escapeAttr(t) + '">' + escapeHtml(t) + '</button>';
    });
    tagFilter.innerHTML = html;
  }

  function filter(tag) {
    state.query = search.value;
    state.tag = tag;
    page = 1;
    tagFilter.querySelectorAll('button').forEach(function (btn) {
      var active = btn.dataset.tag === tag;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    renderWall();
  }

  function renderWall() {
    var list = filtered();
    var count = document.getElementById('membersCount');
    if (count) {
      count.textContent = state.all.length
        ? (list.length === state.all.length ? state.all.length + ' 人' : list.length + ' / ' + state.all.length + ' 人')
        : '';
    }

    var pages = Math.ceil(list.length / pageSize);
    pager.hidden = pages < 2;
    prev.disabled = page <= 1;
    next.disabled = page >= pages;
    document.getElementById('membersPage').textContent = pages > 1 ? page + ' / ' + pages : '';
    empty.hidden = !!list.length;
    if (!list.length) {
      wall.replaceChildren();
      empty.innerHTML = state.all.length
        ? '没有匹配的成员 <button class="btn btn-ghost btn-sm" data-action="reset">清除筛选</button>'
        : '还没有公开主页的注册成员';
      return;
    }

    var html = '';
    list.slice((page - 1) * pageSize, page * pageSize).forEach(function (m) {
      html += '<a class="member-row" href="/profile/?id=' + encodeURIComponent(m.id) + '">';
      html += '<span class="member-row-head">';
      html += '<img class="member-row-avatar" src="' + escapeAttr(m.avatar || '/assets/img/avatars/unknown.png') + '" alt="" loading="lazy">';
      html += '<span class="member-row-id">';
      html += '<span class="member-row-name" title="' + escapeAttr(m.nickname || '') + '">' + escapeHtml(m.nickname || '未命名用户') + '</span>';
      if (m.player_name) {
        html += '<span class="member-row-player" title="' + escapeAttr(m.player_name) + '">' + escapeHtml(m.player_name) + '</span>';
      }
      html += '</span>';
      html += '<span class="member-row-arrow" aria-hidden="true">→</span>';
      html += '</span>';
      if (m.bio) {
        html += '<span class="member-row-bio" title="' + escapeAttr(m.bio) + '">' + escapeHtml(m.bio) + '</span>';
      } else {
        html += '<span class="member-row-bio is-empty">这个人很懒，还没有写简介。</span>';
      }
      var tags = tagsOf(m);
      if (tags.length) {
        html += '<span class="member-row-tags">';
        tags.forEach(function (t) {
          html += '<span class="member-tag">' + escapeHtml(t) + '</span>';
        });
        html += '</span>';
      }
      html += '</a>';
    });
    wall.innerHTML = html;
  }

  function turnPage(delta) {
    page += delta;
    renderWall();
    wall.scrollIntoView({ block: 'start' });
    wall.querySelector('a').focus({ preventScroll: true });
  }

  prev.addEventListener('click', function () { turnPage(-1); });
  next.addEventListener('click', function () { turnPage(1); });
  search.addEventListener('input', function () { filter(state.tag); });
  tagFilter.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-tag]');
    if (btn) filter(state.tag === btn.dataset.tag ? '' : btn.dataset.tag);
  });
  empty.addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.action === 'reset') {
      search.value = '';
      filter('');
      search.focus();
    } else load();
  });

  async function load() {
    empty.textContent = '正在加载成员…';
    try {
      var res = await fetch(API);
      var json = await res.json();
      if (!res.ok || !json.success || !Array.isArray(json.data)) throw new Error();
      state.all = json.data;
      document.getElementById('membersToolbar').hidden = !state.all.length;
      renderTagFilter();
      filter('');
    } catch (err) {
      empty.innerHTML = '成员列表加载失败 <button class="btn btn-ghost btn-sm" data-action="retry">重新加载</button>';
    }
  }
  load();
})();
