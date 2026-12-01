/* Amir Alakbarli — site interactions. Vanilla JS, no dependencies. */
(function () {
  'use strict';

  var root = document.documentElement;
  var prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Theme toggle ---------- */
  var themeBtn = document.querySelector('.theme-toggle');
  var themeMetas = document.querySelectorAll('meta[name="theme-color"]');

  function currentTheme() {
    return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function syncThemeUI() {
    var theme = currentTheme();
    if (themeBtn) {
      themeBtn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    }
    var bg = getComputedStyle(root).getPropertyValue('--bg').trim();
    themeMetas.forEach(function (m) { m.setAttribute('content', bg); });
    document.dispatchEvent(new CustomEvent('themechange', { detail: { theme: theme } }));
  }

  function setTheme(theme, persist) {
    root.setAttribute('data-theme', theme);
    if (persist) {
      try { localStorage.setItem('theme', theme); } catch (e) { /* private mode */ }
    }
    syncThemeUI();
  }

  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      setTheme(currentTheme() === 'dark' ? 'light' : 'dark', true);
    });
  }

  // Follow the OS setting until the visitor makes an explicit choice.
  var systemDark = window.matchMedia('(prefers-color-scheme: dark)');
  var onSystemChange = function (e) {
    var saved = null;
    try { saved = localStorage.getItem('theme'); } catch (err) { /* ignore */ }
    if (saved !== 'light' && saved !== 'dark') setTheme(e.matches ? 'dark' : 'light', false);
  };
  if (systemDark.addEventListener) systemDark.addEventListener('change', onSystemChange);
  else if (systemDark.addListener) systemDark.addListener(onSystemChange);
  syncThemeUI();

  /* ---------- Header: scrolled state + back-to-top ---------- */
  var header = document.querySelector('.site-header');
  var toTop = document.getElementById('to-top');
  var ticking = false;

  function onScroll() {
    var y = window.scrollY || window.pageYOffset;
    if (header) header.classList.toggle('is-scrolled', y > 8);
    if (toTop) toTop.classList.toggle('is-visible', y > window.innerHeight * 0.9);
    ticking = false;
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { window.requestAnimationFrame(onScroll); ticking = true; }
  }, { passive: true });
  onScroll();

  // "Back to top" links and the logo: always scroll to the very top of the page.
  document.querySelectorAll('a[href="#top"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: prefersReducedMotion.matches ? 'auto' : 'smooth' });
      if (history.replaceState) history.replaceState(null, '', location.pathname + location.search);
    });
  });

  if (toTop) {
    toTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion.matches ? 'auto' : 'smooth' });
      var brand = document.querySelector('.brand');
      if (brand) brand.focus({ preventScroll: true });
    });
  }

  /* ---------- Mobile navigation ---------- */
  var nav = document.getElementById('site-nav');
  var menuBtn = document.querySelector('.menu-toggle');

  function setMenu(open, returnFocus) {
    if (!nav || !menuBtn) return;
    nav.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (open) {
      var first = nav.querySelector('a');
      if (first) first.focus();
    } else if (returnFocus) {
      menuBtn.focus();
    }
  }

  if (nav && menuBtn) {
    menuBtn.addEventListener('click', function () {
      setMenu(menuBtn.getAttribute('aria-expanded') !== 'true', false);
    });
    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) setMenu(false, false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) setMenu(false, true);
    });
    document.addEventListener('click', function (e) {
      if (nav.classList.contains('is-open') && !nav.contains(e.target) && !menuBtn.contains(e.target)) {
        setMenu(false, false);
      }
    });
    var desktopMq = window.matchMedia('(min-width: 881px)');
    var onDesktop = function (e) { if (e.matches) setMenu(false, false); };
    if (desktopMq.addEventListener) desktopMq.addEventListener('change', onDesktop);
    else if (desktopMq.addListener) desktopMq.addListener(onDesktop);
  }

  /* ---------- Active section in the nav ---------- */
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.site-nav a[href^="#"]'));
  var sections = navLinks
    .map(function (a) { return document.querySelector(a.getAttribute('href')); })
    .filter(Boolean);

  function markActive() {
    var probe = window.innerHeight * 0.35;
    var activeId = null;
    sections.forEach(function (s) {
      var r = s.getBoundingClientRect();
      if (r.top <= probe && r.bottom > probe) activeId = s.id;
    });
    // At the very bottom, the last section wins even if it is short.
    if ((window.innerHeight + (window.scrollY || window.pageYOffset)) >= document.documentElement.scrollHeight - 4) {
      activeId = sections.length ? sections[sections.length - 1].id : activeId;
    }
    navLinks.forEach(function (a) {
      if (a.getAttribute('href') === '#' + activeId) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  }
  var navTicking = false;
  window.addEventListener('scroll', function () {
    if (!navTicking) {
      window.requestAnimationFrame(function () { markActive(); navTicking = false; });
      navTicking = true;
    }
  }, { passive: true });
  window.addEventListener('resize', markActive);
  markActive();

  /* ---------- Reveal on scroll (content stays visible without JS) ---------- */
  var revealEls = document.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window && !prefersReducedMotion.matches && revealEls.length) {
    // Anything already on screen (or jumped to via a #hash) stays visible: only
    // content that scrolls into view later is animated, so nothing flickers on load.
    var pending = [];
    revealEls.forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) el.classList.add('is-visible');
      else pending.push(el);
    });
    root.classList.add('reveal-on');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    pending.forEach(function (el) { io.observe(el); });
    // Before printing, show everything.
    window.addEventListener('beforeprint', function () {
      revealEls.forEach(function (el) { el.classList.add('is-visible'); });
    });
  }

  /* ---------- Toast ---------- */
  var toast = document.getElementById('toast');
  var toastTimer = null;
  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('is-visible'); }, 2400);
  }

  /* ---------- Copy email ---------- */
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    var label = btn.querySelector('.copy-label');
    var original = label ? label.textContent : '';
    var iconUse = btn.querySelector('use');
    btn.addEventListener('click', function () {
      var text = btn.getAttribute('data-copy');
      var done = function (ok) {
        if (ok) {
          if (label) label.textContent = 'Copied!';
          if (iconUse) iconUse.setAttribute('href', '#i-check');
          showToast('Email address copied to clipboard');
          setTimeout(function () {
            if (label) label.textContent = original;
            if (iconUse) iconUse.setAttribute('href', '#i-copy');
          }, 2000);
        } else {
          showToast('Copy failed — the address is ' + text);
        }
      };
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
      } else {
        done(fallbackCopy(text));
      }
    });
  });

  /* ---------- Local time in Baku ---------- */
  var timeEl = document.getElementById('local-time');
  if (timeEl && window.Intl && Intl.DateTimeFormat) {
    var fmt;
    try {
      fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', minute: '2-digit', hour12: false });
    } catch (e) { fmt = null; }
    if (fmt) {
      var tick = function () { timeEl.textContent = fmt.format(new Date()) + ' local time (UTC+4)'; };
      tick();
      setInterval(tick, 30000);
    }
  }

  /* ---------- Footer year ---------- */
  var yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
})();
