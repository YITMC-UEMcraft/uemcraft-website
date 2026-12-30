/* ============================================================
   hero-gallery.js — 首页背景画廊（左右滑动 + 无缝循环 + 视差滚动）
   slide 的 img 若 src 为空会被忽略；至少两张有效图才会启用。
   首尾各克隆一张，实现「最后一张向右滑能无缝回到第一张」。
   ============================================================ */

document.addEventListener('DOMContentLoaded', function () {
  var gallery = document.getElementById('heroGallery');
  if (!gallery) return;

  var track = gallery.querySelector('.hero-gallery-track');
  var dotsWrap = document.getElementById('heroGalleryDots');

  // 只保留填了 src 的 slide
  var allSlides = Array.prototype.slice.call(track.querySelectorAll('.hero-slide'));
  var slides = allSlides.filter(function (s) {
    var img = s.querySelector('img');
    return img && img.getAttribute('src') && img.getAttribute('src').trim() !== '';
  });
  allSlides.forEach(function (s) {
    var img = s.querySelector('img');
    if (!img || !img.getAttribute('src') || img.getAttribute('src').trim() === '') {
      s.parentNode.removeChild(s);
    }
  });

  if (slides.length < 2) {
    if (dotsWrap) dotsWrap.style.display = 'none';
    return;
  }

  var count = slides.length;
  var festival = document.createElement('div');
  festival.className = 'hero-slide sheep-scene';
  var festive;
  var current = 1;           // 当前 DOM 索引
  var AUTO_MS = 5000;
  var timer = null;

  // 初次载入随机选一张，本次会话内刷新保持不变
  var INDEX_KEY = 'uemcraft-hero-index';
  var initialIdx = Math.floor(Math.random() * count);
  try {
    var saved = parseInt(sessionStorage.getItem(INDEX_KEY), 10);
    if (saved >= 0 && saved < count) initialIdx = saved;
    else sessionStorage.setItem(INDEX_KEY, String(initialIdx));
  } catch (_) { /* 隐私模式下仍可浏览画廊 */ }
  // 保持校园图集的会话索引独立，切换外观时只重建幻灯片和指示点。
  function syncGallery() {
    var enabled = document.documentElement.dataset.theme === 'sheep';
    if (festive === enabled) return;
    festive = enabled;
    var items = festive ? [festival].concat(slides) : slides;
    count = items.length;
    current = festive ? 1 : initialIdx + 1;
    track.replaceChildren(items[count - 1].cloneNode(true), ...items, items[0].cloneNode(true));
    dotsWrap.replaceChildren();
    items.forEach(function (item, realIdx) {
      var dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'hero-gallery-dot';
      dot.setAttribute('aria-label', item === festival ? '三羊开泰' : '校园风景 ' + (slides.indexOf(item) + 1));
      dot.addEventListener('click', function () { goTo(realIdx + 1); restart(); });
      dotsWrap.appendChild(dot);
    });
    setTransform(current, false);
    updateDots();
    start();
  }

  // DOM 索引 -> 真实索引
  function realIndex(domIdx) {
    return (domIdx - 1 + count) % count;
  }

  function updateDots() {
    var r = realIndex(current);
    var dots = dotsWrap.children;
    for (var j = 0; j < dots.length; j++) {
      dots[j].classList.toggle('is-active', j === r);
      dots[j].setAttribute('aria-pressed', String(j === r));
    }
  }

  function setTransform(domIdx, animate) {
    if (!animate) track.style.transition = 'none';
    track.style.transform = 'translateX(-' + (domIdx * 100) + '%)';
    if (!animate) {
      void track.offsetWidth; // 强制回流，让无过渡定位立即生效
      track.style.transition = '';
    }
  }

  function goTo(domIdx) {
    current = domIdx;
    setTransform(current, true);
    updateDots();
  }

  // 落在克隆位上时，无缝瞬移回对应真实 slide
  function normalize() {
    if (current === 0) { current = count; setTransform(current, false); updateDots(); }
    else if (current === count + 1) { current = 1; setTransform(current, false); updateDots(); }
  }

  function next() { normalize(); goTo(current + 1); }
  function prev() { normalize(); goTo(current - 1); }

  track.addEventListener('transitionend', function (e) {
    if (e.target !== track || e.propertyName !== 'transform') return;
    normalize();
  });

  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  function start() {
    stop();
    if (!festive && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      timer = setInterval(next, AUTO_MS);
    }
  }
  function restart() { start(); }

  // 触摸滑动
  var startX = 0, deltaX = 0, tracking = false;
  gallery.addEventListener('touchstart', function (e) {
    startX = e.touches[0].clientX; deltaX = 0; tracking = true; stop();
  }, { passive: true });
  gallery.addEventListener('touchcancel', function () { tracking = false; restart(); });
  gallery.addEventListener('touchmove', function (e) {
    if (!tracking) return;
    deltaX = e.touches[0].clientX - startX;
  }, { passive: true });
  gallery.addEventListener('touchend', function () {
    if (!tracking) return;
    tracking = false;
    if (Math.abs(deltaX) > 40) {
      if (deltaX < 0) next(); else prev();
    }
    deltaX = 0;
    restart();
  });

  // 键盘左右
  document.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') { prev(); restart(); }
    else if (e.key === 'ArrowRight') { next(); restart(); }
  });

  // 悬停暂停自动播放
  gallery.addEventListener('mouseenter', stop);
  gallery.addEventListener('mouseleave', start);

  syncGallery();
  document.addEventListener('uemcraft:themechange', syncGallery);

  // ---- 视差滚动效果 ----
  var parallax = document.getElementById('heroParallax');
  var heroSection = document.querySelector('.hero-index');
  if (parallax && heroSection) {
    var ticking = false;
    var PARALLAX_SPEED = 0.4; // 视差速度：0.4 表示背景以 40% 的速度滚动

    function updateParallax() {
      var scrolled = window.pageYOffset;
      var heroHeight = heroSection.offsetHeight;

      // 只在 hero 区域可见时应用视差
      if (scrolled < heroHeight) {
        var parallaxOffset = scrolled * PARALLAX_SPEED;
        parallax.style.transform = 'translate3d(0,' + parallaxOffset + 'px,0)';
      }

      ticking = false;
    }

    function onScroll() {
      if (!festive && !ticking) {
        requestAnimationFrame(updateParallax);
        ticking = true;
      }
    }

    window.addEventListener('scroll', onScroll, { passive: true });

    // 初始化位置
    updateParallax();
  }

});
