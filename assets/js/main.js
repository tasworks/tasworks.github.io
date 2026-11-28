/* TAS works — interactions
   ・スクロール連動（視差 / テキスト帯 / 点線ルート / 車）は transform と clip-path のみ
   ・画面外のセクションは IntersectionObserver で計算を止める
   ・prefers-reduced-motion: reduce では動きを付けない（機能は維持）
*/
(function () {
  'use strict';
  var doc = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(pointer: fine)').matches;
  var mqSP = window.matchMedia('(max-width: 767px)');
  window.__tasReady = true;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };

  /* ---------------------------------------------------------- header */
  var header = $('[data-header]');
  function onHeader() {
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 24);
  }

  /* ---------------------------------------------------------- menu */
  var menu = $('[data-menu]');
  var openBtn = $('[data-menu-open]');
  var lastFocus = null;
  function focusables(el) {
    return $$('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])', el).filter(function (n) { return n.offsetParent !== null; });
  }
  function openMenu() {
    if (!menu) return;
    lastFocus = document.activeElement;
    menu.hidden = false;
    menu.classList.add('is-open');
    openBtn.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    var f = focusables(menu.querySelector('.menu__panel'));
    var close = menu.querySelector('.menu__close');
    (close || f[0]).focus();
  }
  function closeMenu(restore) {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    menu.classList.remove('is-open');
    openBtn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    if (restore !== false) (lastFocus && lastFocus !== document.body ? lastFocus : openBtn).focus();
  }
  if (menu && openBtn) {
    openBtn.addEventListener('click', openMenu);
    $$('[data-menu-close]', menu).forEach(function (b) { b.addEventListener('click', function () { closeMenu(); }); });
    $$('[data-menu-link]', menu).forEach(function (a) { a.addEventListener('click', function () { closeMenu(false); }); });
    menu.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); closeMenu(); }
      if (ev.key === 'Tab') {
        var f = focusables(menu.querySelector('.menu__panel'));
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
      }
    });
    window.addEventListener('resize', function () { if (window.innerWidth > 1180) closeMenu(false); });
  }

  /* ---------------------------------------------------------- current section → nav & language link anchor */
  var sections = $$('main section[id]');
  var langLinks = $$('[data-lang-link]');
  var navLinks = $$('[data-nav]');
  if (sections.length && 'IntersectionObserver' in window) {
    var secIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var id = en.target.id;
        navLinks.forEach(function (a) { a.classList.toggle('is-current', a.getAttribute('data-nav') === id); });
        langLinks.forEach(function (a) {
          var base = a.getAttribute('href').split('#')[0];
          a.setAttribute('href', id === 'top' ? base : base + '#' + id);
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach(function (s) { secIO.observe(s); });
  }

  /* ---------------------------------------------------------- remember last viewed work (back to the same card) */
  var workPage = $('[data-work-page]');
  try {
    if (workPage) sessionStorage.setItem('tas:lastWork', workPage.getAttribute('data-work-page'));
    if (!workPage && location.hash === '#works') {
      var slug = sessionStorage.getItem('tas:lastWork');
      var card = slug && document.getElementById('work-' + slug);
      if (card) {
        sessionStorage.removeItem('tas:lastWork');
        window.addEventListener('load', function () {
          requestAnimationFrame(function () {
            var r = card.getBoundingClientRect();
            window.scrollTo({ top: window.scrollY + r.top - window.innerHeight * 0.18, behavior: 'auto' });
            var link = card.querySelector('a');
            if (link) link.focus({ preventScroll: true });
          });
        });
      }
    }
  } catch (e) { /* storage unavailable: ignore */ }

  /* ---------------------------------------------------------- reveals */
  var revealTargets = $$('[data-reveal], .work-card');
  if (doc.classList.contains('anim') && 'IntersectionObserver' in window) {
    var rIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); rIO.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealTargets.forEach(function (el) { rIO.observe(el); });
  } else {
    revealTargets.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* ---------------------------------------------------------- scroll-linked motion */
  var scrollers = []; // {el, active, update()}
  function progressOf(el) {
    // 0: 要素の上端が画面下端に来た時 / 1: 要素の下端が画面上端に来た時
    var r = el.getBoundingClientRect();
    var vh = window.innerHeight;
    return clamp((vh - r.top) / (vh + r.height), 0, 1);
  }
  function addScroller(scope, update) {
    var s = { el: scope, active: true, update: update };
    scrollers.push(s);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { s.active = en[0].isIntersecting; if (s.active) s.update(); }, { rootMargin: '10% 0px' }).observe(scope);
    }
  }

  if (!reduce) {
    // HERO tilt grid: columns move in opposite directions with scroll
    var hero = $('[data-hero]');
    if (hero) {
      var tiltCols = $$('[data-tilt-col]', hero);
      addScroller(hero, function () {
        var r = hero.getBoundingClientRect();
        var p = clamp(-r.top / Math.max(1, r.height), 0, 1);
        var amp = mqSP.matches ? 90 : 240;
        tiltCols.forEach(function (c, i) {
          c.style.setProperty('--ty', ((i % 2 ? 1 : -1) * p * amp).toFixed(1) + 'px');
        });
      });
    }

    // text strip
    var strip = $('[data-strip]');
    if (strip) {
      var track = $('[data-strip-track]', strip);
      addScroller(strip, function () {
        var p = progressOf(strip);
        var dist = Math.min(track.scrollWidth / 3, window.innerWidth * 0.9);
        track.style.setProperty('--strip-x', (-dist * p).toFixed(1) + 'px');
      });
    }

    // concept route (draws from bottom to top) + bird drift
    var routeScope = $('[data-route-scope]');
    if (routeScope) {
      var route = $('[data-route]', routeScope);
      var drifts = $$('[data-drift]', routeScope);
      addScroller(routeScope, function () {
        var p = progressOf(routeScope);
        var draw = clamp((p - 0.18) / 0.42, 0, 1);
        if (route) route.style.setProperty('--route-clip', ((1 - draw) * 100).toFixed(1) + '%');
        drifts.forEach(function (d) {
          d.style.setProperty('--drift', ((parseFloat(d.getAttribute('data-drift')) || 0) * (p - 0.5) * 2).toFixed(1) + 'px');
        });
      });
    }

    // contact cloud drift
    var contact = $('#contact');
    if (contact) {
      var cdrift = $$('[data-drift]', contact);
      if (cdrift.length) addScroller(contact, function () {
        var p = progressOf(contact);
        cdrift.forEach(function (d) { d.style.setProperty('--drift', ((parseFloat(d.getAttribute('data-drift')) || 0) * (p - 0.5) * 2).toFixed(1) + 'px'); });
      });
    }

    // car on the road: right → left
    var road = $('[data-road]');
    if (road) {
      var car = $('[data-car]', road);
      addScroller(road, function () {
        var p = progressOf(road);
        var w = road.clientWidth - (car ? car.clientWidth : 0);
        var t = clamp((p - 0.1) / 0.75, 0, 1);
        if (car) car.style.setProperty('--car-x', (w * (1 - t)).toFixed(1) + 'px');
      });
    }
  } else {
    var r0 = $('[data-road]');
    if (r0) { var c0 = $('[data-car]', r0); if (c0) c0.style.left = 'auto', c0.style.right = '12%'; }
  }

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      onHeader();
      for (var i = 0; i < scrollers.length; i++) if (scrollers[i].active) scrollers[i].update();
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onHeader();
  scrollers.forEach(function (s) { s.update(); });

  /* ---------------------------------------------------------- copy email (only rendered when an address is configured) */
  $$('[data-copy]').forEach(function (btn) {
    var status = btn.parentNode.querySelector('.contact__status');
    btn.addEventListener('click', function () {
      var text = btn.getAttribute('data-copy');
      var done = function (ok) { if (status) status.textContent = btn.getAttribute(ok ? 'data-copied' : 'data-failed'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
      } else { done(false); }
    });
  });

  /* ---------------------------------------------------------- lightbox */
  var dlg = $('[data-lightbox]');
  if (dlg && typeof dlg.showModal === 'function') {
    var view = $('[data-lightbox-view]', dlg);
    var limg = $('[data-lightbox-img]', dlg);
    var zoomBtn = $('[data-lightbox-zoom]', dlg);
    var orig = $('[data-lightbox-original]', dlg);
    var titleEl = $('[data-lightbox-title]', dlg);
    var hint = $('[data-lightbox-hint]', dlg);
    var opener = null;

    function setZoom(on, cx, cy) {
      dlg.classList.toggle('is-zoomed', on);
      zoomBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      zoomBtn.textContent = zoomBtn.getAttribute(on ? 'data-label-out' : 'data-label-in');
      hint.hidden = !on;
      if (on) {
        requestAnimationFrame(function () {
          var fx = cx == null ? 0.5 : cx, fy = cy == null ? 0.5 : cy;
          view.scrollLeft = (limg.naturalWidth - view.clientWidth) * fx;
          view.scrollTop = (limg.naturalHeight - view.clientHeight) * fy;
        });
      }
    }
    function open(src, title, from) {
      opener = from;
      limg.src = src;
      limg.alt = title;
      orig.href = src;
      titleEl.textContent = title;
      setZoom(false);
      dlg.showModal();
      zoomBtn.focus();
    }
    $$('[data-lightbox-open]').forEach(function (a) {
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        open(a.getAttribute('data-full'), a.getAttribute('data-title') || '', a);
      });
    });
    zoomBtn.addEventListener('click', function () { setZoom(!dlg.classList.contains('is-zoomed')); });
    limg.addEventListener('click', function (ev) {
      if (dlg.classList.contains('is-zoomed') || moved) return;
      var r = limg.getBoundingClientRect();
      setZoom(true, (ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height);
    });
    $('[data-lightbox-close]', dlg).addEventListener('click', function () { dlg.close(); });
    dlg.addEventListener('close', function () {
      setZoom(false);
      if (opener) opener.focus();
    });
    dlg.addEventListener('click', function (ev) { if (ev.target === dlg) dlg.close(); });

    // drag-to-pan (mouse); touch uses native scrolling so pinch-zoom stays available
    var dragging = false, moved = false, sx = 0, sy = 0, sl = 0, st = 0;
    view.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType !== 'mouse' || !dlg.classList.contains('is-zoomed')) { moved = false; return; }
      dragging = true; moved = false; sx = ev.clientX; sy = ev.clientY; sl = view.scrollLeft; st = view.scrollTop;
      view.classList.add('is-dragging');
      ev.preventDefault();
    });
    window.addEventListener('pointermove', function (ev) {
      if (!dragging) return;
      if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 4) moved = true;
      view.scrollLeft = sl - (ev.clientX - sx);
      view.scrollTop = st - (ev.clientY - sy);
    });
    window.addEventListener('pointerup', function () {
      if (!dragging) return;
      dragging = false; view.classList.remove('is-dragging');
      setTimeout(function () { moved = false; }, 0);
    });
    view.addEventListener('keydown', function (ev) {
      var step = 80, k = ev.key;
      if (k === 'ArrowLeft') view.scrollLeft -= step;
      else if (k === 'ArrowRight') view.scrollLeft += step;
      else if (k === 'ArrowUp') view.scrollTop -= step;
      else if (k === 'ArrowDown') view.scrollTop += step;
      else return;
      ev.preventDefault();
    });
  }
})();
