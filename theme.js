(function () {
  'use strict';
  var key = 'tripsyc_theme_v1';
  var saved = '';
  try { saved = localStorage.getItem(key) || ''; } catch (error) {}
  var theme = saved === 'dark' || saved === 'light' ? saved :
    (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

  function apply(value) {
    theme = value;
    document.documentElement.setAttribute('data-theme', theme);
    var button = document.getElementById('theme-toggle');
    if (button) {
      var dark = theme === 'dark';
      button.setAttribute('aria-pressed', String(dark));
      button.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      button.innerHTML = '<span aria-hidden="true">' + (dark ? '☀' : '☾') + '</span><span>' + (dark ? 'Light' : 'Dark') + '</span>';
    }
  }

  function setupStickyNav() {
    var topbar = document.querySelector('.topbar');
    if (!topbar) return;
    function update() {
      topbar.classList.toggle('is-scrolled', window.scrollY > 20);
    }
    window.addEventListener('scroll', update, { passive: true });
    update();
  }

  function init() {
    apply(theme);
    setupStickyNav();
    var nav = document.querySelector('.topbar .nav');
    if (!nav || document.getElementById('theme-toggle')) return;
    var button = document.createElement('button');
    button.type = 'button';
    button.id = 'theme-toggle';
    button.className = 'theme-toggle';
    button.addEventListener('click', function () {
      var next = theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(key, next); } catch (error) {}
      apply(next);
    });
    nav.appendChild(button);
    apply(theme);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
