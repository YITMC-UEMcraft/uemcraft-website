/* 后台首屏主题与前台共用偏好。浏览器禁用存储时仍可切换。 */
(function () {
  'use strict';
  var root = document.documentElement;
  var os = matchMedia('(prefers-color-scheme: dark)');
  var preference;
  try {
    preference = localStorage.getItem('uemcraft-theme');
    var texture = localStorage.getItem('uemcraft-texture');
    if (texture && texture !== 'none' && /^[a-z_]+$/.test(texture)) {
      root.dataset.texture = texture;
      root.style.setProperty('--admin-texture', 'url(/assets/img/background_textures/' + texture + '.png)');
    }
  } catch (e) {}

  function apply() {
    var theme = ['mc', 'light', 'dark'].includes(preference) ? preference : (os.matches ? 'dark' : 'light');
    root.dataset.theme = theme;
    root.style.colorScheme = theme === 'light' ? 'light' : 'dark';
    document.querySelectorAll('.theme-option').forEach(function (btn) {
      var selected = btn.dataset.themeTarget === theme;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    });
  }
  apply();
  document.addEventListener('DOMContentLoaded', apply);
  os.addEventListener('change', apply);
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('.theme-option');
    if (!btn) return;
    preference = btn.dataset.themeTarget;
    apply();
    try { localStorage.setItem('uemcraft-theme', preference); } catch (err) {}
  });
})();
