(function () {
  'use strict';

  var API = '../api/parkour.php';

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

  function getUuid() {
    var params = new URLSearchParams(window.location.search);
    return params.get('uuid') || '';
  }

  function renderTrend(trend) {
    var wrap = document.getElementById('trendWrap');
    var width = wrap.clientWidth;
    var height = 220;
    var padding = 18;
    var ranks = trend.map(function (t) { return t.rank_at_time; });
    var maxRank = ranks.reduce(function (a, b) { return Math.max(a, b); }, 2);
    var left = padding + String(maxRank).length * 10;
    function rankY(rank) {
      return padding + ((rank - 1) / (maxRank - 1)) * (height - padding * 2);
    }

    var points = trend.map(function (t, i) {
      var x = left + (trend.length === 1 ? .5 : i / (trend.length - 1)) * (width - left - padding);
      return { x: x, y: rankY(t.rank_at_time), t: t };
    });

    var path = points.map(function (p, i) {
      return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ',' + p.y.toFixed(1);
    }).join(' ');

    var svg = '<svg class="parkour-trend-svg" data-no-cjk viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="排名趋势，共 ' + trend.length + ' 次成绩">';
    var steps = Math.min(maxRank - 1, 4);
    for (var i = 0; i <= steps; i++) {
      var rank = 1 + Math.round(i * (maxRank - 1) / steps);
      var y = rankY(rank);
      svg += '<text x="' + (left - 10) + '" y="' + (y + 4) + '" text-anchor="end" font-size="13" fill="currentColor">' + rank + '</text>';
      svg += '<line x1="' + left + '" y1="' + y + '" x2="' + (width - padding) + '" y2="' + y + '" stroke="currentColor" opacity=".2"/>';
    }
    svg += '<path d="' + path + '" fill="none" stroke="var(--c-primary)" stroke-width="2"/>';
    var radius = Math.max(1, Math.min(4, (width - left - padding) / (points.length * 2)));
    points.forEach(function (p) {
      svg += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + radius + '" fill="var(--c-primary)">';
      svg += '<title>' + escapeHtml(p.t.map_name) + '，第 ' + p.t.rank_at_time + ' 名，' + formatMs(p.t.time_ms) + '</title>';
      svg += '</circle>';
    });
    svg += '</svg>';
    svg += '<p class="parkour-trend-caption">纵轴为排名（越靠上越好），横轴为达成时间顺序。</p>';
    wrap.innerHTML = svg;
  }

  document.addEventListener('DOMContentLoaded', function () {
    var uuid = getUuid();
    if (!uuid) {
      document.getElementById('playerStatus').textContent = '缺少玩家参数';
      return;
    }

    fetch(API + '?action=player&uuid=' + encodeURIComponent(uuid))
      .then(function (res) { return res.json(); })
      .then(function (json) {
        if (!json.success) throw new Error(json.error || '加载失败');

        var p = json.player;
        var s = json.summary;

        document.getElementById('playerTitle').textContent = p.player_name;
        document.getElementById('playerCrumb').textContent = p.player_name;
        var status = document.getElementById('playerStatus');

        var card = document.getElementById('playerCard');
        card.style.display = '';
        document.getElementById('playerAvatar').src = p.avatar_url;
        document.getElementById('playerAvatar').alt = p.player_name;
        document.getElementById('playerName').textContent = p.player_name;

        // 该玩家在本站有公开主页时，显示「访问主页」按钮
        var profileLink = document.getElementById('playerProfileLink');
        if (profileLink) {
          if (p.user_id) {
            profileLink.href = '/profile/?id=' + encodeURIComponent(p.user_id);
            profileLink.style.display = '';
          } else {
            profileLink.style.display = 'none';
          }
        }
        var summary = document.getElementById('playerSummary');
        var stats = [
          ['参与地图', s.maps_played],
          ['最好名次', s.best_rank ? '第 ' + s.best_rank + ' 名' : '-'],
          ['冠军次数', s.top1_count + ' 次'],
          ['前三次数', s.top3_count + ' 次'],
          ['前十次数', s.top10_count + ' 次'],
          ['表现最好的地图', s.best_map ? s.best_map.display_name : '-']
        ];
        summary.innerHTML = stats.map(function (item) {
          return '<div class="parkour-stat"><span class="label">' + escapeHtml(item[0]) + '</span><span class="value">' + escapeHtml(String(item[1])) + '</span></div>';
        }).join('');

        var trend = json.trend || [];
        var maps = json.maps || [];
        if (!maps.length && !trend.length) {
          status.textContent = '暂无成绩';
          card.after(status);
          return;
        }
        status.style.display = 'none';
        document.getElementById('mapBlock').hidden = !maps.length;
        var mapBody = document.getElementById('mapBody');
        var mapHtml = '';
        maps.forEach(function (m) {
          mapHtml += '<tr>';
          mapHtml += '<td>' + escapeHtml(m.display_name) + '</td>';
          mapHtml += '<td class="parkour-time">' + formatMs(m.best_time_ms) + '</td>';
          mapHtml += '<td data-label="死亡">' + m.best_deaths + '</td>';
          mapHtml += '<td>第 ' + m.rank + ' 名</td>';
          mapHtml += '<td data-label="次数">' + m.player_record_count + '</td>';
          mapHtml += '</tr>';
        });
        mapBody.innerHTML = mapHtml;

        if (!trend.length) return;
        document.getElementById('trendBlock').hidden = false;
        document.getElementById('historyBlock').hidden = false;
        var wrap = document.getElementById('trendWrap');
        var width = wrap.clientWidth;
        renderTrend(trend);
        if (window.ResizeObserver) {
          new ResizeObserver(function () {
            if (!wrap.clientWidth || wrap.clientWidth === width) return;
            width = wrap.clientWidth;
            renderTrend(trend);
          }).observe(wrap);
        }

        var trendBody = document.getElementById('trendBody');
        var trendHtml = '';
        trend.slice().reverse().forEach(function (t) {
          trendHtml += '<tr>';
          trendHtml += '<td>' + escapeHtml(t.map_name) + '</td>';
          trendHtml += '<td class="parkour-time">' + formatMs(t.time_ms) + '</td>';
          trendHtml += '<td data-label="死亡">' + t.deaths + '</td>';
          trendHtml += '<td>第 ' + t.rank_at_time + ' 名</td>';
          trendHtml += '<td>' + formatTs(t.achieved_at) + '</td>';
          trendHtml += '</tr>';
        });
        trendBody.innerHTML = trendHtml;
      })
      .catch(function (e) {
        var status = document.getElementById('playerStatus');
        status.style.display = '';
        status.textContent = e.message || '加载失败';
      });
  });
})();
