/* ============================================================
   nav.js — 导航栏交互
   汉堡菜单 / 移动端导航 / 滚动吸顶 / 回到顶部
   ============================================================ */
document.addEventListener('DOMContentLoaded', function () {
  var header    = document.querySelector('.site-header');
  var hamburger = document.querySelector('.hamburger');
  var mobileNav = document.querySelector('.mobile-nav');
  var backdrop  = document.querySelector('.mobile-nav-backdrop');
  var backTop   = document.querySelector('.back-to-top');
  var settingsToggle = document.querySelector('.settings-toggle');
  var settingsPanel  = document.querySelector('.settings-panel');

  // 导航和外观使用同一套开关，关闭时只释放导航自己加上的滚动锁。
  var active = null;
  var mobileBreakpoint = window.matchMedia('(max-width: 992px)');
  var previousOverflow;
  var previousPadding;

  function closePanel(restoreFocus) {
    if (!active) return;
    var toggle = active.toggle;
    active.panel.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    if (active.panel === mobileNav) {
      hamburger.classList.remove('is-open');
      backdrop.classList.remove('is-open');
      header.classList.remove('mobile-nav-open');
      document.documentElement.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPadding;
    } else {
      settingsPanel.setAttribute('aria-hidden', 'true');
    }
    active = null;
    if (restoreFocus) toggle.focus({ preventScroll: true });
  }

  function bindPanel(toggle, panel) {
    if (!toggle || !panel) return;
    toggle.addEventListener('click', function () {
      var closing = active && toggle === active.toggle;
      closePanel(false);
      if (closing) return;
      active = { toggle: toggle, panel: panel };
      toggle.setAttribute('aria-expanded', 'true');
      panel.classList.add('is-open');
      panel.scrollTop = 0;
      if (panel === mobileNav) {
        hamburger.classList.add('is-open');
        header.classList.add('mobile-nav-open');
        backdrop.classList.add('is-open');
        previousOverflow = document.documentElement.style.overflow;
        previousPadding = document.body.style.paddingRight;
        var width = window.innerWidth - document.documentElement.clientWidth;
        if (width) document.body.style.paddingRight = width + 'px';
        document.documentElement.style.overflow = 'hidden';
      } else {
        settingsPanel.setAttribute('aria-hidden', 'false');
      }
      requestAnimationFrame(function () {
        if (active && active.panel === panel) panel.querySelector('a, button').focus({ preventScroll: true });
      });
    });
  }
  bindPanel(hamburger, mobileNav);
  bindPanel(settingsToggle, settingsPanel);
  if (mobileNav) mobileNav.addEventListener('click', function (e) {
    if (e.target.closest('a')) closePanel(false);
  });
  mobileBreakpoint.addEventListener('change', function () { closePanel(false); });

  function outsidePanel(e) {
    if (!active || active.panel.contains(e.target) || active.toggle.contains(e.target)) return;
    closePanel(e.target === backdrop);
  }
  document.addEventListener('click', outsidePanel);
  document.addEventListener('focusin', outsidePanel);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && active) closePanel(true);
  });

  // 桌面分组支持鼠标、触摸及键盘。保留“关于我们”自身的页面链接。
  var closeDropdown = null;
  document.querySelectorAll('.nav-dropdown').forEach(function (group) {
    var trigger = group.querySelector('.nav-drop-trigger');
    var menu = group.querySelector('.nav-drop-menu');
    var hoverOnly = false;

    function close() {
      group.classList.remove('is-open');
      trigger.setAttribute('aria-expanded', 'false');
      menu.inert = true;
      hoverOnly = false;
      if (closeDropdown === close) closeDropdown = null;
    }
    function open() {
      if (closeDropdown && closeDropdown !== close) closeDropdown();
      closeDropdown = close;
      group.classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true');
      menu.inert = false;
    }
    group.addEventListener('pointerenter', function (e) {
      if (e.pointerType === 'mouse' && closeDropdown !== close) {
        hoverOnly = true;
        open();
      }
    });
    group.addEventListener('pointerleave', function (e) {
      if (e.pointerType === 'mouse' && !menu.contains(document.activeElement)) close();
    });
    group.addEventListener('focusout', function (e) {
      if (!group.contains(e.relatedTarget)) close();
    });
    trigger.addEventListener('click', function () {
      // 指针移入已展开时，第一次点击仍保持展开，第二次点击收起。
      if (closeDropdown !== close || hoverOnly) open();
      else close();
      hoverOnly = false;
    });
    group.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && closeDropdown === close) {
        close();
        trigger.focus();
      } else if (e.key === 'ArrowDown' && !menu.contains(e.target)) {
        e.preventDefault();
        hoverOnly = false;
        open();
        requestAnimationFrame(function () {
          if (closeDropdown === close) menu.querySelector('a').focus();
        });
      }
    });
  });
  document.addEventListener('click', function (e) {
    if (closeDropdown && !e.target.closest('.nav-dropdown')) closeDropdown();
  });
  mobileBreakpoint.addEventListener('change', function () {
    if (closeDropdown) closeDropdown();
  });

  /* ---- 滚动：吸顶阴影 + 回到顶部 ---- */
  function onScroll() {
    var y = window.scrollY;
    if (header) header.classList.toggle('is-scrolled', y > 10);
    if (backTop) {
      // 临近页底时隐藏，避免覆盖页脚版权/备案文字
      var nearBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 120;
      backTop.classList.toggle('is-visible', y > 600 && !nearBottom);
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---- 回到顶部点击 ---- */
  if (backTop) {
    backTop.addEventListener('click', function () {
      window.scrollTo({ top: 0 });
    });
  }

  // 页内定位交给浏览器，保留地址栏锚点、焦点与返回行为。平滑滚动由 base.css 控制。
  var skip = document.querySelector('.skip-link');
  if (skip && header) header.before(skip);

  /* ---- 页脚年份 ---- */
  var yearSpan = document.getElementById('year');
  if (yearSpan) yearSpan.textContent = new Date().getFullYear();
});
