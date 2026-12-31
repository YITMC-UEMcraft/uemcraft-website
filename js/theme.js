/* ============================================================
   theme.js — 主题切换 + 背景纹理
   所有页面加载，通过 localStorage 记忆偏好。
   ============================================================ */
document.addEventListener('DOMContentLoaded', function () {
  var THEME_KEY   = 'uemcraft-theme';
  var TEXTURE_KEY = 'uemcraft-texture';
  var TEXTURE_BASE = '/assets/img/background_textures/';

  /* ---- 主题 ---- */
  function getTheme() {
    var stored = localStorage.getItem(THEME_KEY);
    if (stored) return stored;
    return window.matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light';
  }

  function setTheme(t, remember) {
    document.documentElement.setAttribute('data-theme', t);
    document.documentElement.style.colorScheme = t === 'mc' ? 'dark' : t;
    if (remember) localStorage.setItem(THEME_KEY, t);
    document.querySelectorAll('.theme-option').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.themeTarget === t);
      btn.setAttribute('aria-pressed', btn.dataset.themeTarget === t);
    });
  }

  /* ---- 纹理 ---- */
  function applyTexture(name) {
    if (!name || name === 'none') {
      document.documentElement.removeAttribute('data-texture');
      localStorage.setItem(TEXTURE_KEY, 'none');
    } else {
      document.documentElement.setAttribute('data-texture', name);
      localStorage.setItem(TEXTURE_KEY, name);
      var styleEl = document.getElementById('texture-style');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'texture-style';
        document.head.appendChild(styleEl);
      }
      var path = TEXTURE_BASE + name + '.png';
      styleEl.textContent = 'body::after{background-image:url(' + path + ');}';
    }
    document.querySelectorAll('.texture-option').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.texture === (name || 'none'));
      btn.setAttribute('aria-pressed', btn.dataset.texture === (name || 'none'));
    });
  }

  // 初始化
  setTheme(getTheme());
  applyTexture(localStorage.getItem(TEXTURE_KEY) || 'none');

  // 主题按钮
  document.querySelectorAll('.theme-option').forEach(function (btn) {
    btn.addEventListener('click', function () { setTheme(btn.dataset.themeTarget, true); });
  });

  // 纹理按钮
  document.querySelectorAll('.texture-option').forEach(function (btn) {
    btn.addEventListener('click', function () { applyTexture(btn.dataset.texture); });
  });

  // 跟随系统主题变化
  window.matchMedia('(prefers-color-scheme:dark)').addEventListener('change', function (e) {
    if (!localStorage.getItem(THEME_KEY)) {
      setTheme(e.matches ? 'dark' : 'light');
    }
  });
});
