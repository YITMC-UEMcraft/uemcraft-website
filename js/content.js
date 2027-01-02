/* ============================================================
   content.js — 内容渲染
   新闻：通过 fetch 从 /api/news.php 加载
   活动：通过 fetch 从 /api/events.php 加载
   在 DOM ready 时按容器 ID 自动渲染列表 / 详情 / 首页预览。
   ============================================================ */

var EVENT_STATUS = {
  upcoming: { cls: 'status-upcoming', label: '即将到来' },
  ongoing:  { cls: 'status-ongoing',  label: '进行中' },
  past:     { cls: 'status-past',     label: '已结束' }
};

/* ---- 工具函数（委托给 utils.js） ---- */
var escapeHtml = (window.UEMUtils && window.UEMUtils.escapeHtml) || function (str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

// ISO 日期 "2026-08-06" → "2026 年 8 月 6 日"
function formatDate(iso) {
  if (!iso) return '';
  var parts = String(iso).split('-');
  if (parts.length !== 3) return iso;
  return parts[0] + ' 年 ' + parseInt(parts[1], 10) + ' 月 ' + parseInt(parts[2], 10) + ' 日';
}

function newsUrl(slug) {
  return '/news/' + encodeURIComponent(slug);
}

/* ---- 异步数据加载（API） ---- */
async function fetchList(url) {
  var res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  var json = await res.json();
  if (!json.success || !Array.isArray(json.data)) throw new Error('Invalid list');
  return json;
}

function fetchArticleIndex(page, limit) {
  return fetchList('/api/news.php?action=list&limit=' + limit + '&page=' + page);
}

function fetchArticleBySlug(slug) {
  return fetch('/api/news.php?action=detail&slug=' + encodeURIComponent(slug))
    .then(function (res) {
      if (!res.ok) return null;
      return res.json();
    })
    .then(function (json) {
      if (!json || !json.success) return null;
      return json.data;
    })
    .catch(function () { return null; });
}

async function fetchEvents(type) {
  var result = await fetchList('/api/events.php?action=' + type);
  return result.data;
}

/* ---- 卡片渲染 ---- */
function formatViews(n) {
  n = parseInt(n, 10) || 0;
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + 'w';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(n);
}

function renderNewsCard(item, layout) {
  var a = document.createElement('a');
  a.className = 'news-card' + (item.is_pinned ? ' is-pinned' : '');
  a.href = newsUrl(item.slug);
  var pinBadge = item.is_pinned ? '<span class="pinned-badge">置顶</span>' : '';
  var views = '<span class="news-views">' + formatViews(item.view_count) + ' 阅读</span>';
  var titleTag = layout === 'list' ? 'h2' : 'div';
  a.innerHTML =
    '<div class="news-date">' + pinBadge + escapeHtml(formatDate(item.date)) + '</div>' +
    '<' + titleTag + ' class="news-title">' + escapeHtml(item.title) + '</' + titleTag + '>' +
    '<div class="news-excerpt">' + escapeHtml(item.excerpt) + '</div>' +
    views;
  if (layout === 'list') addCover(a, item.cover);
  return a;
}

function eventLink(item) {
  var href = String(item.link || '').trim();
  if (!href) return '';
  try {
    var url = new URL(href, location.href);
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch (_) { return ''; }
}

function eventMeta(item) {
  var st = EVENT_STATUS[item.status] || EVENT_STATUS.upcoming;
  var date = item.date_label || item.dateLabel || item.date_start;
  return (date ? '<span class="event-date-badge">' + escapeHtml(date) + '</span>' : '') +
    '<span class="event-status ' + st.cls + '">' + st.label + '</span>';
}

// 先插入占位，未上传封面或图片失效时保留占位。
function addCover(container, src) {
  if (!src) return;
  var image = document.createElement('img');
  image.alt = '';
  image.loading = 'lazy';
  image.addEventListener('error', function () { image.remove(); });
  image.src = src;
  container.prepend(image);
}

function renderEventCard(item) {
  var card = document.createElement('article');
  var href = eventLink(item);
  var title = escapeHtml(item.title);
  var badge = item.is_featured ? '<span class="featured-badge">精选</span>' : '';
  card.className = 'event-card' + (item.is_featured ? ' is-featured' : '') + (href ? '' : ' is-static');
  card.innerHTML =
    '<div class="event-card-img">' +
      '<div class="event-img-placeholder" aria-hidden="true">EVENT</div>' +
      '<div class="event-img-meta">' + eventMeta(item) + '</div>' +
    '</div>' +
    '<div class="event-card-body">' +
      '<div class="news-title">' + badge +
        (href ? '<a class="event-card-link" href="' + escapeHtml(href) + '">' + title + '</a>' : title) +
      '</div>' +
      '<div class="event-excerpt-wrap">' +
        '<div class="news-excerpt event-excerpt">' + escapeHtml(item.excerpt) + '</div>' +
        '<button type="button" class="event-expand-btn" aria-expanded="false" hidden><span class="event-expand-label">展开 ▾</span></button>' +
      '</div>' +
    '</div>';
  addCover(card.firstElementChild, item.cover);
  return card;
}

function initEventExpand(grid) {
  function measure(excerpt) {
    var card = excerpt.closest('.event-card');
    if (card.classList.contains('is-expanded')) return;
    card.querySelector('.event-expand-btn').hidden = excerpt.scrollHeight <= excerpt.clientHeight + 1;
  }

  function expand(card, open) {
    card.classList.toggle('is-expanded', open);
    card.querySelector('.event-expand-btn').setAttribute('aria-expanded', String(open));
    card.querySelector('.event-expand-label').textContent = open ? '收起 ▴' : '展开 ▾';
    if (!open) measure(card.querySelector('.event-excerpt'));
  }

  var excerpts = grid.querySelectorAll('.event-excerpt');
  var observer = window.ResizeObserver && new ResizeObserver(function (entries) {
    entries.forEach(function (entry) { measure(entry.target); });
  });
  excerpts.forEach(function (ex) {
    measure(ex);
    if (observer) observer.observe(ex);
  });
  if (document.fonts) document.fonts.ready.then(function () { excerpts.forEach(measure); });

  grid.addEventListener('click', function (e) {
    var btn = e.target.closest('.event-expand-btn');
    var current = grid.querySelector('.event-card.is-expanded');
    var card = btn && btn.closest('.event-card');
    if (current && (btn || !current.contains(e.target))) expand(current, false);
    if (card && card !== current) expand(card, true);
  });
}

function renderEventListItem(item, index) {
  var href = eventLink(item);
  var card = document.createElement('article');
  card.className = 'event-list-item' + (index % 2 ? ' is-even' : '');
  card.innerHTML =
    '<div class="event-list-img"><span class="event-img-placeholder" aria-hidden="true">EVENT</span></div>' +
    '<div class="event-list-body">' +
      '<h3 class="event-list-title">' + escapeHtml(item.title) + '</h3>' +
      '<div class="event-list-meta">' + eventMeta(item) + '</div>' +
      '<p class="event-list-excerpt">' + escapeHtml(item.excerpt) + '</p>' +
      (href ? '<div class="event-list-actions"><a href="' + escapeHtml(href) +
        '" class="btn btn-outline btn-sm">查看详情 →</a></div>' : '') +
    '</div>';
  addCover(card.firstElementChild, item.cover);
  return card;
}

function renderWork(item) {
  var tile = document.createElement('a');
  tile.className = 'gallery-tile';
  tile.href = '/gallery/detail.html?id=' + encodeURIComponent(item.id);
  tile.innerHTML = '<span class="tile-overlay"><span class="tile-title">' + escapeHtml(item.title) +
    '</span><span class="tile-meta">' + escapeHtml(item.description) + '</span></span>';
  addCover(tile, item.cover || item.image);
  return tile;
}

function listMessage(grid, message) {
  var el = document.createElement('p');
  el.className = 'wall-empty';
  el.setAttribute('role', 'status');
  el.textContent = message;
  grid.replaceChildren(el);
}

async function fillList(grid, load, render, emptyMessage) {
  listMessage(grid, '加载中…');
  try {
    var items = await load();
    if (!items.length) {
      listMessage(grid, emptyMessage);
      return;
    }
    grid.replaceChildren(...items.map(render));
    if (render === renderEventCard) initEventExpand(grid);
  } catch (_) {
    listMessage(grid, '加载失败，请刷新后重试。');
  }
}

function initNewsList(grid) {
  var page = 1;
  var more = document.createElement('button');
  more.type = 'button';
  more.className = 'btn btn-outline news-more';
  grid.after(more);
  async function loadPage() {
    more.disabled = true;
    more.textContent = '加载中…';
    try {
      var result = await fetchArticleIndex(page, 12);
      if (page === 1 && !result.data.length) listMessage(grid, '还没有发布资讯。');
      var cards = result.data.map(function (item) {
        return renderNewsCard(item, 'list');
      });
      grid.append(...cards);
      if (page > 1 && cards.length) cards[0].focus({ preventScroll: true });
      if (page >= (result.pages || 1) || !cards.length) more.remove();
      else more.textContent = '加载更多资讯';
      page++;
    } catch (_) {
      more.textContent = '加载失败，点击重试';
    } finally {
      more.disabled = false;
    }
  }
  more.addEventListener('click', loadPage);
  loadPage();
}

/* ---- 代码高亮（委托给 code-highlight.js） ---- */
var enhanceCodeBlocks = (window.CodeHighlight && window.CodeHighlight.enhanceCodeBlocks) || function () {};

/* ---- 表格包装：为 <table> 添加可滚动容器 ---- */
function wrapTables(container) {
  var tables = container.querySelectorAll('table');
  tables.forEach(function (table) {
    if (table.parentNode.classList && table.parentNode.classList.contains('article-table-wrapper')) return;
    var wrapper = document.createElement('div');
    wrapper.className = 'article-table-wrapper';
    table.parentNode.insertBefore(wrapper, table);
    wrapper.appendChild(table);
  });
}

/* ---- SEO 辅助函数 ---- */
function setMetaAttr(attr, value, content) {
  var el = document.querySelector('meta[' + attr + '="' + value + '"]');
  if (el) el.setAttribute('content', content || '');
}

function injectArticleSEO(item) {
  var slug = item.slug || window.__NEWS_SLUG__;
  var canonical = 'https://uemcraft.cn/news/' + encodeURIComponent(slug);
  var absUrl = window.location.href;
  var imgUrl = item.cover ? (item.cover.indexOf('http') === 0 ? item.cover : 'https://uemcraft.cn' + item.cover) : '';
  var isoDate = item.date ? item.date + 'T00:00:00+08:00' : '';

  // canonical
  var link = document.querySelector('link[rel="canonical"]');
  if (link) link.setAttribute('href', canonical);

  // Open Graph
  setMetaAttr('property', 'og:title', item.title);
  setMetaAttr('property', 'og:description', item.excerpt || '');
  setMetaAttr('property', 'og:image', imgUrl);
  setMetaAttr('property', 'og:url', absUrl);
  setMetaAttr('property', 'article:published_time', isoDate);
  setMetaAttr('property', 'article:author', item.author || '');

  // Twitter Card
  setMetaAttr('name', 'twitter:title', item.title);
  setMetaAttr('name', 'twitter:description', item.excerpt || '');
  setMetaAttr('name', 'twitter:image', imgUrl);

  // JSON-LD 结构化数据（PHP 已预渲染时跳过，避免重复）
  var existing = document.getElementById('article-jsonld');
  if (!existing) {
    var scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (var si = 0; si < scripts.length; si++) {
      try {
        var parsed = JSON.parse(scripts[si].textContent);
        if (parsed['@type'] === 'NewsArticle') { existing = scripts[si]; break; }
      } catch (e) {}
    }
  }
  if (existing) existing.remove();
  var ld = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    'headline': item.title,
    'description': item.excerpt || '',
    'datePublished': isoDate,
    'dateModified': item.updated_at ? new Date(item.updated_at * 1000).toISOString() : isoDate,
    'mainEntityOfPage': { '@type': 'WebPage', '@id': canonical },
    'publisher': {
      '@type': 'Organization',
      'name': 'UEMCraft',
      'logo': { '@type': 'ImageObject', 'url': 'https://uemcraft.cn/assets/img/logo-256.webp' }
    }
  };
  if (item.author) ld.author = { '@type': 'Person', 'name': item.author };
  if (imgUrl) ld.image = imgUrl;
  if (item.tags && item.tags.length) ld.keywords = item.tags.join(', ');
  var script = document.createElement('script');
  script.type = 'application/ld+json';
  script.id = 'article-jsonld';
  script.textContent = JSON.stringify(ld);
  document.head.appendChild(script);
}

/* ---- 文章详情渲染（异步） ---- */
function buildMetaHtml(item) {
  var html = '';
  html += '<div class="article-meta-item">' +
            '<span class="article-meta-label">发布日期</span>' +
            '<span class="article-meta-value">' + escapeHtml(formatDate(item.date)) + '</span>' +
          '</div>';
  if (item.author) {
    html += '<div class="article-meta-item">' +
              '<span class="article-meta-label">作者</span>' +
              '<span class="article-meta-value">' + escapeHtml(item.author) + '</span>' +
            '</div>';
  }
  if (item.view_count !== undefined) {
    html += '<div class="article-meta-item">' +
              '<span class="article-meta-label">阅读</span>' +
              '<span class="article-meta-value">' + formatViews(item.view_count) + '</span>' +
            '</div>';
  }
  if (item.tags && item.tags.length) {
    var badges = item.tags.map(function (tag) {
      return '<span class="badge">' + escapeHtml(tag) + '</span>';
    }).join('');
    html += '<div class="article-meta-tags">' + badges + '</div>';
  }
  return html;
}

function renderArticleError(titleEl, subEl, crumbEl, coverEl, metaEl, contentEl, msg) {
  document.title = '文章不存在 — 资讯动态 — UEMCraft';
  if (titleEl) titleEl.textContent = '文章不存在';
  if (subEl) subEl.textContent = msg || '你访问的文章可能已被移动或删除。';
  if (crumbEl) crumbEl.textContent = '文章不存在';
  if (coverEl) coverEl.hidden = true;
  if (metaEl) metaEl.style.display = 'none';
  if (contentEl) contentEl.replaceChildren();
}

function renderArticleData(item) {
  var titleEl = document.getElementById('articleTitle');
  var subEl = document.getElementById('articleSub');
  var crumbEl = document.getElementById('articleCrumb');
  var coverEl = document.getElementById('articleCover');
  var metaEl = document.getElementById('articleMeta');
  var contentEl = document.getElementById('articleContent');

  document.title = item.title + ' — 资讯动态 — UEMCraft';
  var desc = document.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute('content', item.excerpt || '');

  // 注入 SEO 元数据（OG / Twitter Card / JSON-LD）
  injectArticleSEO(item);

  if (titleEl) titleEl.textContent = item.title;
  if (subEl) subEl.textContent = item.excerpt || '';
  if (crumbEl) crumbEl.textContent = item.title;

  if (coverEl && item.cover) {
    var image = coverEl.querySelector('img');
    var preview = document.getElementById('coverPreview');
    image.alt = item.cover_caption || item.title;
    coverEl.querySelector('figcaption').textContent = item.cover_caption || '';
    image.onerror = function () { coverEl.hidden = true; };
    image.src = item.cover;
    coverEl.hidden = false;
    var zoom = coverEl.querySelector('button');
    if (!window.UEMLightbox || !preview || !preview.showModal) {
      zoom.replaceWith(image);
    } else {
      zoom.addEventListener('click', function () {
        window.UEMLightbox.enhance(preview);
        var fullImage = preview.querySelector('img');
        fullImage.src = image.currentSrc || image.src;
        fullImage.alt = image.alt;
        preview.showModal();
      });
    }
  }

  if (metaEl) {
    metaEl.innerHTML = buildMetaHtml(item);
    metaEl.style.display = '';
  }

  if (contentEl) {
    if (typeof marked !== 'undefined') {
      marked.setOptions({ gfm: true, breaks: false, headerIds: true, mangle: false, sanitize: false });
      // API 返回的字段是 content（不是 markdown）
      contentEl.innerHTML = marked.parse(item.content || item.markdown || '');
      wrapTables(contentEl);
      enhanceCodeBlocks(contentEl);
    } else {
      contentEl.innerHTML = '<p>Markdown 引擎加载失败，请刷新重试。</p>';
    }
  }
}

/* ---- 初始化：按容器 ID 自动渲染 ---- */
function initContent() {
  // 文章详情页（异步）
  if (document.getElementById('articleContent')) {
    var slug = window.__NEWS_SLUG__;
    var titleEl = document.getElementById('articleTitle');
    var subEl = document.getElementById('articleSub');
    var crumbEl = document.getElementById('articleCrumb');
    var coverEl = document.getElementById('articleCover');
    var metaEl = document.getElementById('articleMeta');
    var contentEl = document.getElementById('articleContent');

    if (!slug) {
      renderArticleError(titleEl, subEl, crumbEl, coverEl, metaEl, contentEl, '未指定文章');
      return;
    }

    fetchArticleBySlug(slug).then(function (item) {
      if (!item) {
        renderArticleError(titleEl, subEl, crumbEl, coverEl, metaEl, contentEl);
        return;
      }
      renderArticleData(item);
    }).catch(function () {
      renderArticleError(titleEl, subEl, crumbEl, coverEl, metaEl, contentEl, '加载文章时发生错误');
    });
    return;
  }

  var newsList = document.getElementById('newsList');
  if (newsList) initNewsList(newsList);

  var newsGrid = document.getElementById('newsGrid');
  if (newsGrid) {
    fillList(newsGrid, async function () {
      var result = await fetchArticleIndex(1, 3);
      return result.data.slice(0, 3);
    }, renderNewsCard, '还没有发布资讯。');
  }

  var galleryGrid = document.querySelector('.gallery-grid');
  if (galleryGrid) {
    fillList(galleryGrid, async function () {
      var works = (await fetchList('/api/works.php?action=list')).data;
      // 保留原首页随机展示 3 件作品的规则。
      for (var i = works.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = works[i]; works[i] = works[j]; works[j] = tmp;
      }
      return works.slice(0, 3);
    }, renderWork, '还没有发布作品。');
  }

  var eventsGrid = document.getElementById('eventsGrid');
  if (eventsGrid) {
    fillList(eventsGrid, async function () {
      var results = await Promise.allSettled([fetchEvents('upcoming'), fetchEvents('past')]);
      var items = (results[0].value || []).concat(results[1].value || []);
      if (!items.length && results.some(function (r) { return r.status === 'rejected'; })) {
        throw new Error('Failed to load events');
      }
      items.sort(function (a, b) {
        return (b.is_featured - a.is_featured) || (b.date_start || '').localeCompare(a.date_start || '');
      });
      return items.slice(0, 6);
    }, renderEventListItem, '暂时没有活动。');
  }

  var upcoming = document.getElementById('eventUpcoming');
  var past = document.getElementById('eventPast');
  if (upcoming) fillList(upcoming, function () { return fetchEvents('upcoming'); }, renderEventCard, '近期暂无活动。');
  if (past) fillList(past, function () { return fetchEvents('past'); }, renderEventCard, '暂无往期活动。');
}

document.addEventListener('DOMContentLoaded', initContent);
