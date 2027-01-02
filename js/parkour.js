(function () {
  'use strict';

  var API = '../api/parkour.php';
  var currentPage = 1;
  var currentMapId = null;
  var maps = [];
  var rankingRequest = 0;

  function showError(retry) {
    var status = document.getElementById('rankingStatus');
    status.innerHTML = '加载失败 <button type="button" class="btn btn-ghost btn-sm">重试</button>';
    status.querySelector('button').onclick = retry;
  }

  function escapeHtml(text) {
    var u = window.UEMUtils;
    return u ? u.escapeHtml(text) : (function () {
      var d = document.createElement('div');
      d.textContent = text || '';
      return d.innerHTML;
    })();
  }

  function formatMs(ms) {
    ms = Math.max(0, parseInt(ms, 10) || 0);
    var minutes = Math.floor(ms / 60000);
    var seconds = Math.floor((ms % 60000) / 1000);
    var millis = ms % 1000;
    return String(minutes).padStart(2, '0') + ':' +
      String(seconds).padStart(2, '0') + '.' +
      String(millis).padStart(3, '0');
  }

  function formatTs(ts) {
    if (!ts) return '-';
    var d = new Date(ts * 1000);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') +
      ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  /* ---- 选择地图：更新芯片高亮、信息条，并重新加载榜单 ---- */
  function selectMap(id) {
    currentMapId = id;

    var chips = document.querySelectorAll('.parkour-chip');
    for (var i = 0; i < chips.length; i++) {
      var on = parseInt(chips[i].getAttribute('data-id'), 10) === parseInt(id, 10);
      chips[i].classList.toggle('is-active', on);
      chips[i].setAttribute('aria-pressed', String(on));
    }

    var map = null;
    for (var j = 0; j < maps.length; j++) {
      if (parseInt(maps[j].id, 10) === parseInt(id, 10)) { map = maps[j]; break; }
    }
    var info = document.getElementById('mapInfo');
    if (info && map) {
      document.getElementById('mapInfoName').textContent = map.display_name;
      document.getElementById('mapClosed').hidden = !map.close_at;
      var stats = '<div><dt>通关记录</dt><dd>' + Number(map.record_count || 0) + '</dd></div>' +
        '<div><dt>玩家人数</dt><dd>' + Number(map.player_count || 0) + '</dd></div>';
      if (map.best_time_ms != null) stats += '<div><dt>最快成绩</dt><dd class="parkour-time">' + formatMs(map.best_time_ms) + '</dd></div>';
      document.getElementById('mapInfoStats').innerHTML = stats;
      info.style.display = '';
    }

    loadRanking(1);
  }

  function loadMaps() {
    document.getElementById('rankingStatus').textContent = '正在加载地图…';
    fetch(API + '?action=maps')
      .then(function (res) { return res.json(); })
      .then(function (json) {
        if (!json.success) throw new Error(json.error || '加载失败');
        maps = json.data || [];
        var wrap = document.getElementById('mapChips');
        if (!wrap) return;
        if (maps.length === 0) {
          document.getElementById('rankingStatus').textContent = '暂无已发布的排行榜';
          return;
        }
        var html = '';
        maps.forEach(function (m) {
          html += '<button type="button" class="parkour-chip" aria-pressed="false" data-id="' + m.id + '">';
          html += '<span class="parkour-chip-name">' + escapeHtml(m.display_name) + '</span>';
          if (m.close_at) html += '<span class="parkour-chip-tag">已封榜</span>';
          html += '</button>';
        });
        wrap.innerHTML = html;
        selectMap(maps[0].id);
      })
      .catch(function () { showError(loadMaps); });
  }

  function loadRanking(page) {
    // 快速切换地图时，只显示最后一次请求返回的成绩。
    var request = ++rankingRequest;
    var status = document.getElementById('rankingStatus');
    var table = document.getElementById('rankingTable');
    var pag = document.getElementById('pagination');
    status.style.display = '';
    status.textContent = '正在加载排行榜…';
    table.style.display = pag.style.display = 'none';

    fetch(API + '?action=ranking&map_id=' + encodeURIComponent(currentMapId) + '&page=' + page + '&limit=50')
      .then(function (res) { return res.json(); })
      .then(function (json) {
        if (request !== rankingRequest) return;
        if (!json.success) throw new Error(json.error || '加载失败');

        if (json.pages > 0 && page > json.pages) return loadRanking(json.pages);
        currentPage = json.page;
        var tbody = document.getElementById('rankingBody');
        if (!json.data || json.data.length === 0) {
          status.textContent = '暂无成绩';
          return;
        }
        var html = '';
        json.data.forEach(function (r) {
          // 排行榜统一进入跑酷玩家详情页；个人主页入口放在详情页的「访问主页」按钮
          var medal = r.rank === 1 ? 'gold_medal' : (r.rank === 2 ? 'silver_medal' : (r.rank === 3 ? 'bronze_medal' : ''));
          html += '<tr' + (medal ? ' class="rank-' + r.rank + '"' : '') + '>';
          html += '<td class="rank-cell">' + (medal ? '<img class="parkour-medal" src="/assets/svg/' + medal + '.svg" alt="第 ' + r.rank + ' 名">' : r.rank) + '</td>';
          html += '<td><a class="parkour-player-link" href="player.html?uuid=' + encodeURIComponent(r.player_uuid) + '">';
          html += '<img class="parkour-avatar" loading="lazy" src="' + escapeHtml(r.avatar_url).replace(/"/g, '&quot;') + '" alt="">';
          html += '<span>' + escapeHtml(r.player_name) + '</span>';
          html += '</a></td>';
          var time = formatMs(r.time_ms).split('.');
          html += '<td class="parkour-time">' + time[0] + '<span>.' + time[1] + '</span></td>';
          html += '<td data-label="死亡">' + r.deaths + '</td>';
          html += '<td>' + formatTs(r.achieved_at) + '</td>';
          html += '</tr>';
        });
        tbody.innerHTML = html;
        status.style.display = 'none';
        table.style.display = '';

        if (json.pages > 1) {
          pag.style.display = '';
          document.getElementById('pageInfo').textContent = '第 ' + json.page + ' / ' + json.pages + ' 页';
          document.getElementById('prevPage').disabled = json.page <= 1;
          document.getElementById('nextPage').disabled = json.page >= json.pages;
        }
      })
      .catch(function () {
        if (request === rankingRequest) showError(function () { loadRanking(page); });
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var chips = document.getElementById('mapChips');
    if (chips) {
      chips.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('.parkour-chip') : null;
        if (!btn) return;
        selectMap(parseInt(btn.getAttribute('data-id'), 10));
      });
    }

    var prev = document.getElementById('prevPage');
    var next = document.getElementById('nextPage');
    function changePage(page) {
      var heading = document.getElementById('mapInfo');
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start' });
      loadRanking(page);
    }
    if (prev) prev.addEventListener('click', function () { changePage(currentPage - 1); });
    if (next) next.addEventListener('click', function () { changePage(currentPage + 1); });

    loadMaps();
  });
})();
