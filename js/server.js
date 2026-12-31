/* ============================================================
   server.js — 服务器状态（动态多服务器，批量 SSE 流式查询）
   API: POST /api/servers.php?action=batch_query（后端代理，隐藏真实 IP）
   数据源: /api/servers.php?action=list
   ============================================================ */

document.addEventListener('DOMContentLoaded', () => {

  const list = document.getElementById('serverList');
  if (!list) return;
  const { escapeHtml, copyText, setText } = window.UEMUtils;
  const refreshBtn = document.getElementById('serverRefreshBtn');
  const refreshTime = document.getElementById('serverRefreshTime');
  const hero = document.getElementById('heroServerInfo');
  const QUERY_TIMEOUT = 30000;

  // ---- 阶段进度映射 ----
  var PHASE_MAP = {
    dns:        { label: '正在解析 DNS…',    pct: 15 },
    srv:        { label: '正在查找 SRV…',    pct: 25 },
    connect:    { label: '正在连接…',        pct: 40 },
    handshake:  { label: '正在握手…',        pct: 55 },
    status:     { label: '正在获取状态…',    pct: 70 },
    ping:       { label: '正在测延迟…',      pct: 85 },
    done:       { label: '查询完成',         pct: 100 }
  };

  // 对应服务器列表与批量结果的同一顺序，每张卡保留自己的引用。
  // 多个端口或隐藏地址可能显示同一域名，不能用地址查找卡片。
  function createCard(server) {
    const card = document.createElement('article');
    const address = server.address + (server.port ? ':' + server.port : '');
    const note = server.note ? ' <span class="server-card-note">' + escapeHtml(server.note) + '</span>' : '';
    card.className = 'server-card is-loading';
    card.dataset.serverId = server.id;
    card.innerHTML =
      '<div class="server-card-header">' +
        '<div class="server-card-favicon server-card-favicon-empty" aria-hidden="true"></div>' +
        '<div class="server-card-title-area">' +
          '<div class="server-card-name-row">' +
            '<h3 class="server-card-name">' + escapeHtml(server.name) + note + '</h3>' +
            '<span class="server-card-badge is-loading">查询中</span>' +
          '</div>' +
          '<div class="server-card-addr">' +
            '<code class="server-card-address">' + escapeHtml(address) + '</code>' +
            '<span class="server-card-edition">' + (server.edition === 'bedrock' ? '基岩版' : 'Java 版') + '</span>' +
            (server.hide_address ? '' : '<button type="button" class="server-card-copy" aria-live="polite" title="复制地址">复制</button>') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="server-card-progress">' +
        '<div class="server-card-progress-bar"><div class="server-card-progress-fill" style="width:5%"></div></div>' +
        '<div class="server-card-progress-text">正在开始…</div>' +
      '</div>' +
      '<div class="server-card-stats">' +
        stat('--', '在线 / 最大') + stat('--', '延迟') + stat('--', '版本') +
      '</div>';

    const copy = card.querySelector('.server-card-copy');
    if (copy) {
      let timer;
      copy.addEventListener('click', async () => {
        clearTimeout(timer);
        try {
          await copyText(address);
          copy.textContent = '已复制';
          copy.classList.add('is-copied');
        } catch (_) {
          copy.textContent = '复制失败';
        }
        timer = setTimeout(() => {
          copy.textContent = '复制';
          copy.classList.remove('is-copied');
        }, 2000);
      });
    }
    return card;
  }

  function stat(value, label, cls = '', names = []) {
    const content = '<span class="stat-val ' + cls + '">' + escapeHtml(value) + '</span>' +
                    '<span class="stat-label">' + label + '</span>';
    if (!names.length) return '<div class="server-card-stat">' + content + '</div>';
    return '<details class="player-stat-wrap"><summary class="server-card-stat" title="在线玩家">' + content +
      '</summary><div class="player-tooltip"><ul class="player-list">' +
      names.map(name => '<li>' + escapeHtml(name) + '</li>').join('') +
      '</ul></div></details>';
  }

  function showHero(name, label, online = false) {
    hero.hidden = !name;
    setText('heroServerName', name);
    setText('heroStatus', label);
    hero.querySelector('.hero-server-stats').hidden = !online;
    const indicator = document.getElementById('heroIndicator');
    indicator.hidden = !online && label !== '离线';
    indicator.classList.toggle('is-offline', !online);
  }

  function completeCard(card, result, featured) {
    const online = !!(result && result.online);
    const state = online ? 'online' : (result ? 'offline' : 'error');
    const label = online ? '在线' : (result ? '离线' : '查询失败');
    card.className = 'server-card is-' + state;
    const badge = card.querySelector('.server-card-badge');
    badge.className = 'server-card-badge is-' + state;
    badge.textContent = label;
    if (online && result.favicon) {
      const icon = new Image(64, 64);
      icon.alt = '';
      icon.className = 'server-card-favicon';
      icon.onload = () => card.querySelector('.server-card-favicon').replaceWith(icon);
      icon.src = result.favicon;
    }

    const motd = card.querySelector('.server-card-progress');
    motd.className = 'server-card-motd';
    if (result && result.motd) motd.innerHTML = parseMotd(String(result.motd));
    else {
      motd.classList.add('server-card-motd-empty');
      motd.textContent = !result ? '未获取到状态，请稍后刷新。' : online ? '暂无服务器公告' : '服务器当前离线';
    }
    const players = online && result.players;
    const count = players ? (players.online ?? '--') + ' / ' + (players.max ?? '--') : '--';
    const latency = online && result.latency != null ? result.latency : null;
    const delay = latency == null ? '--' : latency + ' ms';
    const version = (online && result.version) || '--';
    const names = players && Array.isArray(players.list)
      ? players.list.map(p => typeof p === 'string' ? p : p && p.name).filter(Boolean) : [];
    card.querySelector('.server-card-stats').innerHTML =
      stat(count, '在线 / 最大', '', names) +
      stat(delay, '延迟', latency == null ? '' : 'server-latency ' + latencyClass(latency)) +
      stat(version, '版本');
    const playersPanel = card.querySelector('.player-stat-wrap');
    if (playersPanel) bindPlayerPreview(playersPanel);
    if (featured) {
      showHero(featured.name, label, online);
      setText('heroPlayers', count);
      setText('heroVersion', version);
      setText('heroLatency', delay);
    }
  }

  // 鼠标悬停时临时预览，点击后保持展开，触控和键盘使用原生 details。
  function bindPlayerPreview(panel) {
    let preview = false;
    panel.addEventListener('pointerenter', e => {
      if (e.pointerType !== 'mouse' || panel.open) return;
      preview = true;
      panel.open = true;
    });
    panel.addEventListener('pointerleave', () => {
      if (preview) panel.open = false;
      preview = false;
    });
    panel.querySelector('summary').addEventListener('click', e => {
      if (preview && panel.open) e.preventDefault();
      preview = false;
    });
  }

  async function query(servers, signal, receive) {
    const response = await fetch('/api/servers.php?action=batch_query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: servers.map(s => s.id) }),
      signal
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let event = '';
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split(/\r?\n/);
      if (!done) buffer = lines.pop();
      for (const line of lines) {
        if (line === '') event = '';
        if (line.startsWith('event:')) event = line.slice(6).trim();
        if (!event || !line.startsWith('data:')) continue;
        let data;
        try { data = JSON.parse(line.slice(5)); } catch (_) { continue; }
        if (data) receive(event, data);
      }
      if (done) return;
    }
  }

  async function refreshAll() {
    if (refreshBtn.disabled) return;
    refreshBtn.disabled = true;
    refreshBtn.classList.add('is-busy');
    refreshBtn.textContent = '刷新中…';
    refreshTime.textContent = '';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), QUERY_TIMEOUT);
    let pending;
    let featured;
    let failures = 0;
    function finish(card, data) {
      pending.delete(card);
      if (!data) failures++;
      completeCard(card, data, card.dataset.serverId === String(featured.id) && featured);
    }

    try {
      const res = await fetch('/api/servers.php?action=list', { signal: controller.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      if (!json.success || !Array.isArray(json.data)) throw new Error('Invalid list');
      const servers = json.data;
      if (!servers.length) {
        list.innerHTML = '<p class="wall-empty">暂无可展示的服务器。</p>';
        showHero('', '');
        return;
      }

      featured = servers.find(s => s.is_featured) || servers[0];
      showHero(featured.name, '查询中…');
      const cards = servers.map(createCard);
      pending = new Set(cards);
      list.replaceChildren(...cards);
      await query(servers, controller.signal, (event, data) => {
        const card = cards[data.index];
        if (!pending.has(card)) return;
        if (event === 'server_result') finish(card, data);
        if (event === 'server_error') finish(card, null);
        if (event === 'server_event') {
          const phase = PHASE_MAP[data.event || (data.data && data.data.phase)];
          if (!phase) return;
          card.querySelector('.server-card-progress-fill').style.width = phase.pct + '%';
          card.querySelector('.server-card-progress-text').textContent = phase.label;
        }
      });
    } catch (_) {
      if (!pending) {
        list.innerHTML = '<p class="wall-empty" role="status">服务器列表加载失败，请点击刷新状态重试。</p>';
        showHero('服务器状态', '加载失败');
      }
    } finally {
      clearTimeout(timeout);
      // 即使连接提前断开，也保留已到达的结果，并结束剩余卡片的加载状态。
      if (pending) {
        pending.forEach(card => finish(card, null));
        refreshTime.textContent = failures ? failures + ' 台查询失败' :
          '上次更新 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
      }
      refreshBtn.disabled = false;
      refreshBtn.classList.remove('is-busy');
      refreshBtn.textContent = '刷新状态';
    }
  }

  list.addEventListener('keydown', e => {
    const details = e.target.closest('details[open]');
    if (details && e.key === 'Escape') details.open = false;
  });
  document.addEventListener('click', e => {
    list.querySelectorAll('details[open]').forEach(el => {
      if (!el.contains(e.target)) el.open = false;
    });
  });
  refreshBtn.addEventListener('click', refreshAll);
  refreshAll();

  // ---- 延迟等级样式 ----
  function latencyClass(ms) {
    if (ms <= 100) return 'latency-good';
    if (ms <= 300) return 'latency-ok';
    return 'latency-bad';
  }

  // ---- MOTD § 颜色代码解析 ----
  const styles = { l: 'mc-bold', o: 'mc-italic', n: 'mc-underline', m: 'mc-strikethrough' };
  function parseMotd(raw) {
    let color = '';
    const formats = new Set();
    // 按格式码分段转义文本。换色或重置时清空旧样式，避免层层嵌套。
    return raw.split(/([§&][0-9a-fk-or])/gi).map((part, i) => {
      if (i % 2) {
        const code = part[1].toLowerCase();
        if (styles[code]) formats.add(styles[code]);
        else if (code !== 'k') {
          formats.clear();
          color = code === 'r' ? '' : 'mc-color-' + code;
        }
        return '';
      }
      if (!part) return '';
      const text = escapeHtml(part).replace(/\r?\n/g, '<br>');
      const classes = [color, ...formats].filter(Boolean).join(' ');
      return classes ? '<span class="' + classes + '">' + text + '</span>' : text;
    }).join('');
  }
});
