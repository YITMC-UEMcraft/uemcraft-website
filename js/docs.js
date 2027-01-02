/* ============================================================
   docs.js — 指南与文档阅读页逻辑
   三栏：左侧只渲染文档列表，正文在中间，本页目录渲染到右侧 .docs-outline。
   未选择文档时正文区保留占位提示，右侧目录整栏隐藏。
   ============================================================ */
(function () {
  'use strict';

  var escapeHtml = (window.UEMUtils && window.UEMUtils.escapeHtml) || function (str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  var enhanceCodeBlocks = (window.CodeHighlight && window.CodeHighlight.enhanceCodeBlocks) || function () {};

  /* ---- 表格包装：为 <table> 添加可滚动容器 ---- */
  function wrapTables(container) {
    var tables = container.querySelectorAll('table');
    tables.forEach(function (table) {
      // 已包装则跳过
      if (table.parentNode.classList && table.parentNode.classList.contains('docs-table-wrapper')) return;
      var wrapper = document.createElement('div');
      wrapper.className = 'docs-table-wrapper';
      table.parentNode.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    });
  }

  /* ---- 图片：补 <figure> 说明 + 点击放大 ---- */
  var lightboxEl = null;

  function ensureLightbox() {
    if (lightboxEl) return lightboxEl;

    // 与作品页共用 .lightbox 结构，缩放/拖拽由 js/lightbox.js 统一提供
    lightboxEl = document.createElement('dialog');
    lightboxEl.className = 'lightbox';
    lightboxEl.setAttribute('aria-label', '图片预览');
    lightboxEl.innerHTML =
      '<button type="button" class="lightbox-close" aria-label="关闭"></button>' +
      '<div class="lightbox-body"><img class="lightbox-img" alt=""></div>';
    document.body.appendChild(lightboxEl);
    window.UEMLightbox.enhance(lightboxEl);
    return lightboxEl;
  }

  function enhanceImages(container) {
    var imgs = container.querySelectorAll('img');
    imgs.forEach(function (img) {
      // 图片加载失败时不显示破图占位，避免误以为内容缺失
      img.loading = 'lazy';
      img.addEventListener('error', function () {
        img.classList.add('is-broken');
        img.removeAttribute('role');
        img.removeAttribute('tabindex');
        img.removeAttribute('aria-haspopup');
      });

      // 有 alt 时包成 <figure>，把 alt 作为图注显示
      var alt = img.getAttribute('alt');
      if (alt && !img.closest('figure') && !img.closest('a')) {
        var figure = document.createElement('figure');
        img.parentNode.insertBefore(figure, img);
        figure.appendChild(img);
        var cap = document.createElement('figcaption');
        cap.textContent = alt;
        figure.appendChild(cap);
      }

      // 点击放大
      if (!img.closest('a') && window.UEMLightbox) {
        img.classList.add('is-zoomable');
        img.tabIndex = 0;
        img.setAttribute('role', 'button');
        img.setAttribute('aria-label', alt ? '放大图片 ' + alt : '放大图片');
        img.setAttribute('aria-haspopup', 'dialog');
        img.addEventListener('keydown', function (event) {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            img.click();
          }
        });
        img.addEventListener('click', function () {
          if (img.classList.contains('is-broken')) return;
          var lb = ensureLightbox();
          var lbImg = lb.querySelector('.lightbox-img');
          lbImg.src = img.currentSrc || img.src;
          lbImg.alt = alt || '';
          lb.showModal();
        });
      }
    });
  }

  /* ---- 代码块内的空行/超长行不再溢出 ---- */
  function tidyCodeBlocks(container) {
    container.querySelectorAll('pre').forEach(function (pre) {
      pre.setAttribute('tabindex', '0');
    });
  }

  /* ---- 数据加载 ---- */
  function fetchDocs(action) {
    return fetch('/api/docs.php?action=' + action).then(function (res) {
      if (res.status === 404) return null;
      if (!res.ok) throw new Error('加载文档失败');
      return res.json().then(function (json) {
        if (!json.success) throw new Error(json.error || '加载文档失败');
        return json.data;
      });
    });
  }

  /* ---- 按分类分组 ---- */
  function groupByCategory(docs) {
    var groups = Object.create(null);
    var order = [];
    docs.forEach(function (doc) {
      var cat = doc.category || '未分类';
      if (!groups[cat]) {
        groups[cat] = [];
        order.push(cat);
      }
      groups[cat].push(doc);
    });
    return { groups: groups, order: order };
  }

  /* ---- 侧边栏渲染 ---- */
  function renderSidebar(docs, currentSlug) {
    var nav = document.getElementById('docsSidebarNav');
    if (!nav) return;

    var grouped = groupByCategory(docs);
    var html = '';

    grouped.order.forEach(function (cat) {
      html += '<div class="docs-sidebar-group">';
      html += '<div class="docs-sidebar-group-title">' + escapeHtml(cat) + '</div>';
      grouped.groups[cat].forEach(function (doc) {
        var isActive = doc.slug === currentSlug;
        html += '<div class="docs-sidebar-item' + (isActive ? ' is-active' : '') + '">';
        html += '<a href="/docs/' + encodeURIComponent(doc.slug) + '" class="docs-sidebar-link'
          + (isActive ? ' is-active' : '') + '"' + (isActive ? ' aria-current="page"' : '')
          + '>' + escapeHtml(doc.title) + '</a>';
        html += '</div>';
      });
      html += '</div>';
    });

    nav.innerHTML = html || '<div class="docs-sidebar-empty">暂无文档</div>';
  }

  /* ---- 详情页：上一篇/下一篇导航 ---- */
  function renderFooterNav(docs, currentSlug) {
    var container = document.getElementById('docsFooterNav');
    if (!container) return;

    var idx = -1;
    for (var i = 0; i < docs.length; i++) {
      if (docs[i].slug === currentSlug) { idx = i; break; }
    }
    if (idx === -1 || docs.length < 2) return;

    var html = '<div class="docs-pager">';
    if (idx > 0) {
      var prev = docs[idx - 1];
      html += '<a href="/docs/' + encodeURIComponent(prev.slug) + '" class="docs-pager-item docs-pager-prev">';
      html += '<span class="docs-pager-label">← 上一篇</span>';
      html += '<span class="docs-pager-title">' + escapeHtml(prev.title) + '</span>';
      html += '</a>';
    }
    if (idx < docs.length - 1) {
      var next = docs[idx + 1];
      html += '<a href="/docs/' + encodeURIComponent(next.slug) + '" class="docs-pager-item docs-pager-next">';
      html += '<span class="docs-pager-label">下一篇 →</span>';
      html += '<span class="docs-pager-title">' + escapeHtml(next.title) + '</span>';
      html += '</a>';
    }
    html += '</div>';
    container.innerHTML = html;
  }

  // 仅在标准链接解析失败时，兼容 [章节](#带 空格) 的写法，不改动代码块或外部 URL。
  function parseDoc(markdown) {
    class DocTokenizer extends marked.Tokenizer {
      link(src) {
        var token = super.link(src);
        if (token) return token;
        var match = /^\[([^\]\n]+)\]\((#[^()<>\n]*[ \t][^()<>\n]+)\)/.exec(src);
        if (!match) return;
        token = super.link('[' + match[1] + '](<' + match[2] + '>)');
        if (token) token.raw = match[0];
        return token;
      }
    }
    return marked.parse(markdown, { gfm: true, breaks: false, tokenizer: new DocTokenizer() });
  }

  // marked 不再生成标题 ID。保留原有的 heading-N 链接，同时识别 Markdown 常用的标题锚点。
  function indexHeadings(contentEl) {
    var aliases = new Map();
    var loose = new Map();
    var section = 0;

    function normalize(text) {
      return text.normalize('NFKC').trim().toLowerCase();
    }

    // 不同编辑器对标点、空格和章节编号的处理不同。宽松匹配只接受唯一结果。
    function compact(text) {
      return text.replace(/[^\p{L}\p{M}\p{N}]/gu, '');
    }
    function addLoose(text, heading) {
      var key = compact(text);
      if (key && loose.get(key) !== heading) loose.set(key, loose.has(key) ? null : heading);
    }

    contentEl.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(function (heading, i) {
      var tocHeading = heading.matches('h2,h3');
      var id = tocHeading ? 'heading-' + section++ : 'docs-heading-' + i;
      if (!heading.id || document.getElementById(heading.id) !== heading) {
        while (document.getElementById(id)) id += '-';
        heading.id = id;
      }

      var title = normalize(heading.textContent);
      if (!title) return;
      var slug = title.replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
      var unique = slug;
      for (var n = 1; aliases.has(unique); n++) unique = slug + '-' + n;
      aliases.set(unique, heading);
      if (!aliases.has(title)) aliases.set(title, heading);
      addLoose(title, heading);
      addLoose(title.replace(/^\(?(?:[一二三四五六七八九十百]+|\d+(?:\.\d+)*)[、.)\s]+/u, ''), heading);
    });

    function resolve(hash) {
      if (!hash) return null;
      var id;
      try { id = decodeURIComponent(hash.slice(1)); } catch (_) { return null; }
      var exact = document.getElementById(id);
      if (exact) return contentEl.contains(exact) ? exact : null;
      var name = normalize(id);
      return aliases.get(name) || loose.get(compact(name));
    }

    // 改写真实 href，让复制链接、在新标签页打开和普通点击指向同一节。
    contentEl.querySelectorAll('a[href^="#"]').forEach(function (link) {
      var heading = resolve(link.hash);
      if (heading) link.setAttribute('href', '#' + encodeURIComponent(heading.id));
    });
    return resolve;
  }

  /* ---- 本页目录：渲染到右侧 .docs-outline（没有 h2/h3 时整栏隐藏） ---- */
  function buildTOC(contentEl) {
    var tocNav = document.getElementById('docsToc');
    var outline = document.getElementById('docsOutline');
    if (!tocNav || !outline) return;

    var resolve = indexHeadings(contentEl);
    var headings = contentEl.querySelectorAll('h2, h3');

    var html = '';
    headings.forEach(function (h) {
      var level = h.tagName === 'H3' ? ' docs-toc-link-h3' : '';
      html += '<a href="#' + encodeURIComponent(h.id) + '" class="docs-toc-link' + level + '">' + escapeHtml(h.textContent) + '</a>';
    });
    tocNav.innerHTML = html;
    outline.classList.toggle('is-empty', !headings.length);

    // 图片加载时先让原生平滑滚动完成，再校正偏移。用户接管滚动后停止校正。
    var target = null;
    var scrolling = false;
    var resized = false;
    var fallbackTimer;
    function correct() {
      if (!target) return;
      if (scrolling) resized = true;
      else target.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    function finishScroll() {
      scrolling = false;
      if (resized) correct();
      resized = false;
    }
    function stopCorrection() {
      target = null;
      scrolling = resized = false;
      clearTimeout(fallbackTimer);
    }
    function scheduleFallback() {
      clearTimeout(fallbackTimer);
      fallbackTimer = setTimeout(finishScroll, 300);
    }
    function jump(heading, animate) {
      stopCorrection();
      if (!heading) return;
      target = heading;
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        scrolling = true;
        target.scrollIntoView({ block: 'start', behavior: 'smooth' });
        if (!('onscrollend' in document)) scheduleFallback();
      } else {
        correct();
      }
    }
    document.addEventListener('scrollend', finishScroll);
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (ev) {
      window.addEventListener(ev, stopCorrection, { passive: true });
    });
    if (window.ResizeObserver) new ResizeObserver(correct).observe(contentEl);

    function onAnchor(e) {
      var link = e.target.closest('a[href^="#"]');
      if (!link || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      var heading = resolve(link.hash);
      if (!heading || link.target === '_blank' || link.hasAttribute('download')) return;
      if (tocNav.contains(link)) {
        outline.classList.remove('is-open');
        document.getElementById('docsOutlineToggle').setAttribute('aria-expanded', 'false');
      }
      e.preventDefault();
      if (location.hash !== link.hash) history.pushState(null, '', link.hash);
      jump(heading, true);
    }
    tocNav.addEventListener('click', onAnchor);
    contentEl.addEventListener('click', onAnchor);
    window.addEventListener('hashchange', function () { jump(resolve(location.hash)); });
    if (location.hash) jump(resolve(location.hash));

    // 滚动高亮当前小节
    var links = tocNav.querySelectorAll('.docs-toc-link');
    function onScroll() {
      if (scrolling && !('onscrollend' in document)) scheduleFallback();
      if (!headings.length) return;
      // 用视口位置判断当前小节（不依赖特定滚动容器）
      var current = null;
      var top = parseFloat(getComputedStyle(headings[0]).scrollMarginTop) + 2;
      headings.forEach(function (h) {
        if (h.getBoundingClientRect().top <= top) current = h;
      });
      // 文末空间不足时，最后几节的标题可能无法滚到视口顶部。
      if (target && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1 &&
          target.matches('h2,h3')) current = target;
      links.forEach(function (link, index) {
        var active = current === headings[index];
        if (link.classList.toggle('is-active', active)) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ---- 左侧文档列表移动端折叠 ---- */
  function initSidebarToggle() {
    var toggle = document.getElementById('docsSidebarToggle');
    var sidebar = document.getElementById('docsSidebar');
    if (!toggle || !sidebar) return;

    toggle.addEventListener('click', function () {
      var expanded = sidebar.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', expanded);
    });

    // 点击任意文档链接后收起
    sidebar.addEventListener('click', function (e) {
      if (e.target.closest('.docs-sidebar-link')) {
        sidebar.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ---- 右侧本页目录移动端折叠（≤1280px 才显示折叠按钮） ---- */
  function initOutlineToggle() {
    var toggle = document.getElementById('docsOutlineToggle');
    var outline = document.getElementById('docsOutline');
    if (!toggle || !outline) return;

    toggle.addEventListener('click', function () {
      var expanded = outline.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', expanded);
    });
  }

  function showMessage(title, message) {
    document.getElementById('docsCrumb').textContent = title;
    document.getElementById('docsBody').innerHTML = '<div class="docs-empty" role="status">' +
      '<h1 class="docs-empty-title">' + escapeHtml(title) + '</h1>' +
      '<p class="docs-empty-hint">' + escapeHtml(message) + '</p></div>';
  }

  function renderDoc(doc, body) {
    if (!doc) {
      document.title = '文档不存在 — 指南与文档 — UEMCraft';
      showMessage('文档不存在', '该文档不存在或尚未发布，请从文档目录重新选择。');
      return;
    }
    document.title = doc.title + ' — 指南与文档 — UEMCraft';
    document.getElementById('docsCrumb').textContent = doc.title;
    if (typeof marked === 'undefined') throw new Error('Markdown 引擎加载失败');
    body.innerHTML = parseDoc(doc.content || '');
    if (!body.querySelector('h1')) {
      var heading = document.createElement('h1');
      heading.textContent = doc.title;
      body.prepend(heading);
    }
    wrapTables(body);
    enhanceImages(body);
    tidyCodeBlocks(body);
    enhanceCodeBlocks(body);
    buildTOC(body);
  }

  function init() {
    var body = document.getElementById('docsBody');
    if (!body) return;
    var currentSlug = window.__DOCS_SLUG__ || '';
    initSidebarToggle();
    initOutlineToggle();
    if (!currentSlug) document.getElementById('docsSidebarToggle').click();

    // 列表和正文独立加载，任意一侧失败时仍可使用另一侧。
    var list = fetchDocs('list').then(function (docs) {
      if (!Array.isArray(docs)) throw new Error('文档列表异常');
      renderSidebar(docs, currentSlug);
      if (!docs.length && !currentSlug) showMessage('暂无文档', '暂时没有可阅读的指南与文档。');
      return docs;
    }).catch(function () {
      document.getElementById('docsSidebarNav').innerHTML =
        '<div class="docs-sidebar-empty">加载文档列表失败，请刷新重试。</div>';
      if (!currentSlug) showMessage('加载文档列表失败', '请检查网络连接并刷新重试。');
      return [];
    });
    if (!currentSlug) return;

    fetchDocs('detail&slug=' + encodeURIComponent(currentSlug)).then(function (doc) {
      renderDoc(doc, body);
      if (doc) list.then(function (docs) { renderFooterNav(docs, currentSlug); });
    }).catch(function () {
      showMessage('加载文档失败', '请刷新重试，或从文档目录选择其他文章。');
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
