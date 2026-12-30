/* 在 head 同步应用外观，等导航组件就绪后再绑定控件。 */
(function () {
  'use strict';

  var THEME_KEY = 'uemcraft-theme';
  var TEXTURE_KEY = 'uemcraft-texture';
  var root = document.documentElement;
  var themeColor = document.querySelector('meta[name="theme-color"]');
  var originalColor = themeColor && themeColor.content;

  function read(key) {
    try { return localStorage.getItem(key); } catch (_) { return null; }
  }

  function save(key, value) {
    try { localStorage.setItem(key, value); } catch (_) { /* 仅本页生效 */ }
  }

  function setTheme(t) {
    root.dataset.theme = t;
    root.style.colorScheme = t === 'light' ? 'light' : 'dark';
    if (themeColor) themeColor.content = t === 'sheep' ? '#3a101c' : originalColor;
  }

  function updateButtons() {
    document.querySelectorAll('.theme-option, .texture-option').forEach(function (btn) {
      var active = btn.dataset.themeTarget
        ? btn.dataset.themeTarget === root.dataset.theme
        : btn.dataset.texture === (root.dataset.texture || 'none');
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  /* ---- 纹理 ---- */
  function applyTexture(name) {
    if (!name || name === 'none' || !/^[a-z_]+$/.test(name)) {
      delete root.dataset.texture;
      root.style.removeProperty('--texture-image');
    } else {
      root.dataset.texture = name;
      root.style.setProperty('--texture-image', 'url(/assets/img/background_textures/' + name + '.png)');
    }
  }

  // 节日默认值不写入存储，保留访客主动选择的外观。
  var stored = read(THEME_KEY);
  setTheme(['light', 'dark', 'mc', 'sheep'].includes(stored) ? stored : 'sheep');
  applyTexture(read(TEXTURE_KEY));

  document.addEventListener('DOMContentLoaded', function () {
    updateButtons();

    var settingsToggle = document.querySelector('.settings-toggle');
    var settingsPanel  = document.querySelector('.settings-panel');
    var mobileNav = document.querySelector('.mobile-nav');
    var hamburger = document.querySelector('.hamburger');
    var backdrop  = document.querySelector('.mobile-nav-backdrop');
    var header = document.querySelector('.site-header');

    /* ---- 设置面板交互 ---- */
    if (settingsToggle && settingsPanel) {
      settingsToggle.addEventListener('click', function (e) {
        e.stopPropagation();
        // 打开设置时关闭移动导航
        if (mobileNav && hamburger) {
          mobileNav.classList.remove('is-open');
          if (backdrop) backdrop.classList.remove('is-open');
          hamburger.classList.remove('is-open');
          hamburger.setAttribute('aria-expanded', 'false');
          if (header) header.classList.remove('mobile-nav-open');
          document.documentElement.style.overflow = '';
          document.body.style.paddingRight = '';
        }
        var isOpen = settingsPanel.classList.toggle('is-open');
        settingsPanel.setAttribute('aria-hidden', !isOpen);
      });

      // 点击外部关闭
      document.addEventListener('click', function (e) {
        if (settingsPanel.classList.contains('is-open') &&
            !settingsPanel.contains(e.target) &&
            !settingsToggle.contains(e.target)) {
          settingsPanel.classList.remove('is-open');
          settingsPanel.setAttribute('aria-hidden', 'true');
        }
      });

      // ESC 关闭
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && settingsPanel.classList.contains('is-open')) {
          settingsPanel.classList.remove('is-open');
          settingsPanel.setAttribute('aria-hidden', 'true');
        }
      });
    }

    // 主题按钮
    document.querySelectorAll('.theme-option').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setTheme(btn.dataset.themeTarget);
        save(THEME_KEY, btn.dataset.themeTarget);
        updateButtons();
        document.dispatchEvent(new Event('uemcraft:themechange'));
      });
    });

    // 纹理按钮
    document.querySelectorAll('.texture-option').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyTexture(btn.dataset.texture);
        save(TEXTURE_KEY, btn.dataset.texture);
        updateButtons();
      });
    });
  });
})();
