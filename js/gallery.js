/**
 * gallery.js — UEMCraft 作品展示前端
 * ---------------------------------
 * 从 API 加载作品列表，渲染卡片网格，提供 Lightbox 预览和下载。
 * 支持分类筛选按钮（从后端数据动态生成）。
 * 依赖：utils.js、lightbox.js
 */
(function () {
  'use strict';

  var API_URL = '/api/works.php';
  var escapeHtml = window.UEMUtils.escapeHtml;
  var gridEl = document.getElementById('worksGrid');
  var filterEl = document.getElementById('galleryFilter');
  var allWorks = [];
  var previewWorks = [];
  var currentCategory = '';

  if (!gridEl) return;

  // ---- 加载作品 ----
  function loadWorks() {
    gridEl.innerHTML = '<div class="wall-loading">正在加载作品…</div>';

    fetch(API_URL + '?action=list')
      .then(function (res) { return res.json(); })
      .then(function (json) {
        if (!json.success || !Array.isArray(json.data)) throw new Error('作品列表异常');
        if (!json.data.length) {
          gridEl.innerHTML = '<div class="wall-empty">暂无作品，敬请期待</div>';
          return;
        }
        allWorks = json.data;
        buildFilters(allWorks);
        filterWorks();
      })
      .catch(function () {
        gridEl.innerHTML = '<div class="wall-empty" role="alert">作品加载失败 <button class="btn btn-outline btn-sm">重新加载</button></div>';
        gridEl.querySelector('button').addEventListener('click', loadWorks);
      });
  }

  // ---- 构建分类筛选按钮 ----
  function buildFilters(works) {
    if (!filterEl) return;

    var catMap = Object.create(null);
    works.forEach(function (w) {
      if (w.category) catMap[w.category] = (catMap[w.category] || 0) + 1;
    });
    var categories = Object.keys(catMap).sort();

    if (categories.length === 0) {
      filterEl.style.display = 'none';
      return;
    }

    var category = new URLSearchParams(location.search).get('category');
    if (category && catMap[category]) currentCategory = category;
    var html = '<button class="gallery-filter-btn" data-category="">全部<span class="gallery-filter-count">' + works.length + '</span></button>';
    categories.forEach(function (cat) {
      html += '<button class="gallery-filter-btn" data-category="' + escapeHtml(cat) + '">'
        + '<span class="gallery-filter-label">' + escapeHtml(cat) + '</span><span class="gallery-filter-count">' + catMap[cat] + '</span></button>';
    });
    filterEl.innerHTML = html;

    filterEl.addEventListener('click', function (e) {
      var btn = e.target.closest('.gallery-filter-btn');
      if (!btn) return;
      var cat = btn.getAttribute('data-category');
      if (cat === currentCategory) return;
      currentCategory = cat;

      var url = new URL(location.href);
      if (cat) url.searchParams.set('category', cat);
      else url.searchParams.delete('category');
      history.replaceState(history.state, '', url);
      filterWorks();
    });
  }

  function filterWorks() {
    filterEl.querySelectorAll('.gallery-filter-btn').forEach(function (button) {
      var active = button.dataset.category === currentCategory;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active);
    });
    var works = currentCategory
      ? allWorks.filter(function (w) { return w.category === currentCategory; }) : allWorks;
    document.getElementById('worksStatus').textContent = (currentCategory || '全部') + '，共 ' + works.length + ' 件作品';
    renderGrid(works);
  }

  // ---- 渲染卡片网格 ----
  function renderGrid(works) {
    previewWorks = [];
    if (works.length === 0) {
      gridEl.innerHTML = '<div class="wall-empty">该分类下暂无作品</div>';
      return;
    }
    var html = '';
    for (var i = 0; i < works.length; i++) {
      html += renderWorkCard(works[i]);
    }
    gridEl.innerHTML = html;
  }
  function renderWorkCard(item) {
    var cover = item.cover || item.image || '';
    var title = escapeHtml(item.title);
    var desc = escapeHtml(item.description || '');
    var author = escapeHtml(item.author || '');
    var category = escapeHtml(item.category || '');
    var detailUrl = 'detail.html?id=' + encodeURIComponent(item.id);
    if (currentCategory) detailUrl += '&amp;category=' + encodeURIComponent(currentCategory);
    var preview = '';
    if (cover && window.UEMLightbox) {
      var index = previewWorks.push(item) - 1;
      preview = '<button class="works-preview" data-index="' + index + '" aria-haspopup="dialog" aria-label="预览 ' + title + '">预览</button>';
    }

    // 底部信息行：作者 + 分类徽章（右侧）
    var footerParts = [];
    if (author) footerParts.push('<span class="works-card-author">' + author + '</span>');
    if (category) footerParts.push('<span class="works-card-badge">' + category + '</span>');
    var footerHtml = footerParts.length
      ? '<div class="works-card-footer">' + footerParts.join('') + '</div>'
      : '';

    // 简短描述（2行省略）
    var descHtml = desc
      ? '<p class="works-card-desc">' + desc + '</p>'
      : '';

    return '<div class="works-tile"><a href="' + detailUrl + '" class="works-card" data-id="' + escapeHtml(item.id) + '">'
      + (cover
        ? '<img class="works-card-bg" src="' + escapeHtml(cover) + '" alt="" loading="lazy">'
        : '<div class="works-card-placeholder" aria-hidden="true"></div>')
      + '<div class="works-card-overlay"></div>'
      + '<div class="works-card-info">'
      + '<h3 class="works-card-title">' + title + '</h3>'
      + descHtml
      + footerHtml
      + '</div>'
      + '</a>' + preview + '</div>';
  }


  // ---- Lightbox ----
  var lightbox = document.getElementById('worksLightbox');
  var lbImg = lightbox ? lightbox.querySelector('.lightbox-img') : null;
  var lbCaption = lightbox ? lightbox.querySelector('.lightbox-caption') : null;
  var lbTitle = lightbox ? lightbox.querySelector('.lightbox-title') : null;
  var lbDesc = lightbox ? lightbox.querySelector('.lightbox-desc') : null;
  var lbDownload = lightbox ? lightbox.querySelector('.lightbox-download') : null;
  var prevBtn = lightbox ? lightbox.querySelector('.lightbox-prev') : null;
  var nextBtn = lightbox ? lightbox.querySelector('.lightbox-next') : null;
  var currentIdx = -1;

  gridEl.addEventListener('click', function (e) {
    var button = e.target.closest('.works-preview');
    if (!button || !lightbox) return;
    currentIdx = Number(button.dataset.index);
    prevBtn.hidden = nextBtn.hidden = previewWorks.length < 2;
    lightbox.showModal();
    updateLightboxContent();
  });

  gridEl.addEventListener('error', function (e) {
    if (e.target.matches('.works-card-bg')) e.target.hidden = true;
  }, true);

  function updateLightboxContent() {
    var item = previewWorks[currentIdx];
    if (!item) return;

    var imgSrc = item.image || item.cover || '';
    if (lbImg) {
      lbImg.src = imgSrc;
      lbImg.alt = item.title;
    }
    if (lbTitle) lbTitle.textContent = item.title;
    if (lbDesc) lbDesc.textContent = item.description || '';
    if (lbCaption) lbCaption.scrollTop = 0;
    if (lbDownload) {
      lbDownload.style.display = imgSrc ? '' : 'none';
    }
  }

  function navigate(direction) {
    if (currentIdx < 0 || previewWorks.length === 0) return;
    currentIdx = (currentIdx + direction + previewWorks.length) % previewWorks.length;
    updateLightboxContent();
  }

  // 下载图片
  function downloadImage() {
    var item = previewWorks[currentIdx];
    if (!item) return;
    var imgSrc = item.image || item.cover || '';
    if (!imgSrc) return;

    fetch(imgSrc)
      .then(function (res) {
        if (!res.ok) throw new Error('下载失败');
        return res.blob();
      })
      .then(function (blob) {
        var ext = 'jpg';
        var mimeType = blob.type || '';
        if (mimeType.indexOf('png') !== -1) ext = 'png';
        else if (mimeType.indexOf('webp') !== -1) ext = 'webp';
        else if (mimeType.indexOf('gif') !== -1) ext = 'gif';

        var filename = (item.title || 'work') + '.' + ext;
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      })
      .catch(function () {
        // fallback: 在新标签页打开
        window.open(imgSrc, '_blank');
      });
  }

  // 事件绑定
  if (lightbox && window.UEMLightbox) window.UEMLightbox.enhance(lightbox);
  if (prevBtn) prevBtn.addEventListener('click', function () { navigate(-1); });
  if (nextBtn) nextBtn.addEventListener('click', function () { navigate(1); });
  if (lbDownload) lbDownload.addEventListener('click', downloadImage);

  lightbox.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') navigate(-1);
    else if (e.key === 'ArrowRight') navigate(1);
  });

  // ---- 初始化 ----
  loadWorks();
})();
