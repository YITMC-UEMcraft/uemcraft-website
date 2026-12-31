/* ============================================================
   gallery-detail.js — UEMCraft 作品详情页逻辑
   通过 ?id= 从 API 加载作品数据，渲染 Markdown 描述、相册、下载链接。
   ============================================================ */
(function () {
  'use strict';

  var API_URL = '../api/works.php';

  /* ---- 工具函数（委托给 utils.js） ---- */
  var escapeHtml = (window.UEMUtils && window.UEMUtils.escapeHtml) || function (str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  /* ---- 代码高亮（委托给 code-highlight.js） ---- */
  var enhanceCodeBlocks = (window.CodeHighlight && window.CodeHighlight.enhanceCodeBlocks) || function () {};

  /* ---- 表格包装：为 <table> 添加可滚动容器 ---- */
  function wrapTables(container) {
    var tables = container.querySelectorAll('table');
    tables.forEach(function (table) {
      if (table.parentNode.classList && table.parentNode.classList.contains('detail-table-wrapper')) return;
      var wrapper = document.createElement('div');
      wrapper.className = 'detail-table-wrapper';
      table.parentNode.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    });
  }

  function renderAlbum(item) {
    var images = Array.isArray(item.gallery_images) ? item.gallery_images.filter(Boolean) : [];
    if (!images.length && (item.image || item.cover)) images = [item.image || item.cover];
    if (!images.length) return;
    var album = document.getElementById('detailAlbum');
    var gallery = document.getElementById('detailGallery');
    var track = document.getElementById('galleryTrack');
    var thumbs = document.getElementById('galleryThumbs');
    var counter = document.getElementById('galleryCounter');
    var lightbox = document.getElementById('worksLightbox');
    var preview = document.getElementById('lightboxImg');
    var current = 0;
    var many = images.length > 1;

    window.UEMLightbox.enhance(lightbox);
    document.querySelectorAll('.lightbox-nav, .detail-gallery-arrow').forEach(function (button) {
      button.hidden = !many;
      button.addEventListener('click', function () {
        select(current + (button.matches('.lightbox-prev, .detail-gallery-prev') ? -1 : 1));
      });
    });
    function onKey(e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      select(current + (e.key === 'ArrowLeft' ? -1 : 1));
      if (thumbs.contains(e.target)) thumbs.children[current].focus({ preventScroll: true });
    }
    album.addEventListener('keydown', onKey);
    lightbox.addEventListener('keydown', onKey);

    // 相册和弹窗使用同一索引，关闭弹窗后仍显示最后查看的图片。
    function select(index) {
      current = (index + images.length) % images.length;
      track.style.transform = 'translateX(-' + current * 100 + '%)';
      counter.textContent = (current + 1) + ' / ' + images.length;
      if (lightbox.open) updatePreview();
      if (!many) return;
      Array.from(thumbs.children).forEach(function (thumb, idx) {
        thumb.classList.toggle('is-active', idx === current);
        thumb.setAttribute('aria-pressed', idx === current);
      });
      var active = thumbs.children[current];
      thumbs.scrollLeft = active.offsetLeft + (active.offsetWidth - thumbs.clientWidth) / 2;
    }
    function updatePreview() {
      preview.src = images[current];
      preview.alt = track.children[current].alt;
    }
    gallery.addEventListener('click', function () {
      updatePreview();
      lightbox.showModal();
    });

    images.forEach(function (url, index) {
      var img = document.createElement('img');
      img.alt = item.title + ' (' + (index + 1) + ')';
      img.loading = index ? 'lazy' : 'eager';
      if (!index) img.addEventListener('load', function () {
        gallery.style.aspectRatio = img.naturalWidth + ' / ' + img.naturalHeight;
      });
      img.src = url;
      track.appendChild(img);
      if (many) {
        var thumb = document.createElement('button');
        thumb.type = 'button';
        thumb.className = 'detail-hero-thumb';
        thumb.innerHTML = '<img src="' + escapeHtml(url) + '" alt="图片 ' + (index + 1) + '" loading="lazy">';
        thumb.addEventListener('click', function () { select(index); });
        thumbs.appendChild(thumb);
      }
    });
    album.hidden = false;
    counter.hidden = !many;
    select(0);

    // 只处理主图上的水平单指滑动，保留页面纵向滚动手势。
    var start;
    gallery.addEventListener('touchstart', function (e) {
      start = e.touches.length === 1 ? e.touches[0] : null;
    }, { passive: true });
    gallery.addEventListener('touchend', function (e) {
      if (!start) return;
      var dx = e.changedTouches[0].clientX - start.clientX;
      var dy = e.changedTouches[0].clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
        if (e.cancelable) e.preventDefault();
        select(current + (dx < 0 ? 1 : -1));
      }
    }, { passive: false });
  }

  /* ---- 渲染 ---- */
  function renderDetail(item) {
    var titleEl = document.getElementById('detailTitle');
    var subEl = document.getElementById('detailSub');
    var crumbEl = document.getElementById('detailCrumb');
    var bodyEl = document.getElementById('detailBody');
    var downloadsEl = document.getElementById('detailDownloads');
    var downloadBtnsEl = document.getElementById('downloadButtons');

    // 标题 & 面包屑
    document.title = item.title + ' — 作品详情 — UEMCraft';
    if (titleEl) titleEl.textContent = item.title;
    if (subEl) subEl.textContent = item.category || '作品详情';
    if (crumbEl) crumbEl.textContent = item.title;

    renderAlbum(item);
    document.querySelector('.detail-sidebar').hidden = false;

    // Markdown 描述
    if (bodyEl) {
      var md = item.markdown || item.description || '';
      if (md) {
        if (typeof marked !== 'undefined') {
          marked.setOptions({ gfm: true, breaks: false, headerIds: true, mangle: false, sanitize: false });
          bodyEl.innerHTML = marked.parse(md);
          wrapTables(bodyEl);
          enhanceCodeBlocks(bodyEl);
          bodyEl.querySelectorAll('pre').forEach(function (pre) { pre.tabIndex = 0; });
        } else {
          bodyEl.innerHTML = '<p>' + escapeHtml(md) + '</p>';
        }
      } else {
        bodyEl.innerHTML = '<p style="color:var(--c-text-muted);">暂无描述。</p>';
      }
    }

    // 侧栏头部：标题 + 分类 + 作者
    var sidebarTitle = document.getElementById('sidebarTitle');
    var sidebarAuthor = document.getElementById('sidebarAuthor');
    var sidebarCategory = document.getElementById('sidebarCategory');
    if (sidebarTitle) sidebarTitle.textContent = item.title;
    if (sidebarCategory) {
      if (item.category) {
        sidebarCategory.textContent = item.category;
        sidebarCategory.style.display = '';
      } else {
        sidebarCategory.style.display = 'none';
      }
    }
    if (sidebarAuthor) sidebarAuthor.textContent = item.author ? 'by ' + item.author : '';

    // 下载链接
    var actionsEl = document.querySelector('.detail-sidebar-actions');
    if (item.download_links && item.download_links.length > 0 && downloadsEl && downloadBtnsEl) {
      downloadBtnsEl.innerHTML = '';
      item.download_links.forEach(function (link) {
        var a = document.createElement('a');
        if (!link || !link.url) return;
        a.href = link.url;
        if (a.protocol !== 'http:' && a.protocol !== 'https:') return;
        a.className = 'btn btn-primary detail-download-btn';
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = link.name || '下载';
        downloadBtnsEl.appendChild(a);
      });
    }
    if (downloadBtnsEl.childElementCount) {
      downloadsEl.style.display = '';
    } else if (actionsEl) {
      actionsEl.classList.add('no-downloads');
    }

    // 简短描述（侧栏）
    var descCard = document.getElementById('detailDescCard');
    var descText = document.getElementById('detailDescText');
    if (descCard && descText) {
      var shortDesc = item.description || '';
      if (shortDesc && item.markdown) {
        descText.textContent = shortDesc;
        descCard.style.display = '';
      }
    }
  }

  function renderError(msg, failed) {
    var title = failed ? '加载作品失败' : '作品不存在';
    document.title = title + ' — UEMCraft';
    document.getElementById('detailTitle').textContent = title;
    document.getElementById('detailSub').textContent = msg || '你访问的作品可能已被移动或删除。';
    document.getElementById('detailCrumb').textContent = title;
    document.getElementById('detailAlbum').hidden = true;
    document.querySelector('.detail-sidebar').hidden = true;
    document.querySelector('.detail-main').hidden = true;
    document.querySelector('.detail-layout').classList.add('is-error');
  }

  /* ---- 初始化 ---- */
  function init() {
    var params = new URLSearchParams(window.location.search);
    var id = params.get('id');
    if (params.get('category')) {
      document.getElementById('detailBackBtn').href = '/gallery/?category=' + encodeURIComponent(params.get('category'));
    }

    if (!id) {
      renderError('未指定作品 ID');
      return;
    }

    fetch(API_URL + '?action=detail&id=' + encodeURIComponent(id))
      .then(function (res) {
        if (!res.ok && res.status !== 404) throw new Error('加载作品失败');
        return res.json();
      })
      .then(function (json) {
        if (!json.success || !json.data) {
          renderError(json.error || '作品不存在');
          return;
        }
        renderDetail(json.data);
      })
      .catch(function () {
        renderError('请检查网络连接并刷新重试。', true);
      });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
