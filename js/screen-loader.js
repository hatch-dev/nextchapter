/* ─────────────────────────────────────────────────────────────
   screen-loader.js — shared infrastructure for per-screen modules
   ─────────────────────────────────────────────────────────────
   Each migrated screen lives in two files:

     <name>.html   pure markup (no inline JS — no onclick attributes)
     <name>.js     logic: calls Screens.mount('<name>', …)

   This module provides the plumbing all screen modules share:

     Screens.mount(name, container, opts)
       1. Fetches <name>.html (cached after first load)
       2. Verifies the user hasn't navigated away mid-fetch
       3. Injects the markup inside the app's zoom wrapper
       4. Wires declarative event hooks (see below)
       5. Plays the staggered .reveal animation
       6. Calls opts.afterMount(container) for screen-specific logic

   Declarative event hooks (replacing inline onclick handlers):
     data-nav="<pageId>"   → calls go(pageId)
     data-url="<href>"     → opens external URL in new tab

   Load order (index.html):
     screen-loader.js → home.js, learn.js, … → app.js

   Runs both ways:
     http(s)://  templates fetched live from the .html files
     file://     templates read from templates-local.js (browsers
                 block fetch from disk). That bundle is generated
                 from the .html files — after editing a screen's
                 .html, run `node build-templates.js` to refresh it.
   ───────────────────────────────────────────────────────────── */

(function () {
  'use strict';

  var cache = {};   // name → markup string

  /* ─── Template fetching ─────────────────────────────────── */
  // Resolution order:
  //   1. In-memory cache (after first load)
  //   2. On file:// — templates-local.js bundle (fetch is blocked
  //      by browsers when the app is opened directly from disk)
  //   3. Over http(s), when the bundle has this exact screen — use it at
  //      once and fetch <name>.html quietly behind it (30 Nov 2026). On the
  //      live site the fetch could wait seconds behind Home's intro video,
  //      so Learn / Insights / Home opened late. The .html stays the source of
  //      truth: if it differs from the bundle, the fetched copy replaces it
  //      for the next visit (and `node build-templates.js` refreshes the bundle).
  //   4. Otherwise fetch <name>.html, falling back to the bundle if it fails
  /* Screens shared by every program (Home, Learn, Insights) still carry
     program-specific content, so a module may ship its own markup for one:
     templates/modules/<module>/<name>.html, bundled under "<module>:<name>".
     A module that doesn't gets the shared template, unchanged. Both the path
     and the bundle key come from the registry, which is the only thing that
     knows which module is running. */
  function key(name) {
    return (window.Modules && Modules.templateKey) ? Modules.templateKey(name) : name;
  }
  function path(name) {
    return (window.Modules && Modules.templatePath) ? Modules.templatePath(name) : 'templates/' + name + '.html';
  }
  function local(name) {
    var t = window.__LOCAL_TEMPLATES || {};
    return t[key(name)] || t[name] || null;
  }
  function load(name) {
    var ck = key(name);
    if (cache[ck]) return Promise.resolve(cache[ck]);
    if (location.protocol === 'file:') {
      var t = local(name);
      return t ? Promise.resolve(cache[ck] = t)
               : Promise.reject(new Error(name + ' missing from templates-local.js — run `node build-templates.js`'));
    }
    var bundled = (window.__LOCAL_TEMPLATES || {})[ck];   /* exact key only: never another program's screen */
    if (bundled) {
      cache[ck] = bundled;
      fetch(path(name), { cache: 'no-cache' }).then(function (res) {
        return res.ok ? res.text() : null;
      }).then(function (html) {
        if (html && html.replace(/\r\n/g, '\n') !== bundled.replace(/\r\n/g, '\n')) cache[ck] = html;
      }).catch(function () { });
      return Promise.resolve(bundled);
    }
    var url = path(name);
    return fetch(url, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error(url + ' → HTTP ' + res.status);
      return res.text();
    }).then(function (html) {
      cache[ck] = html;
      return html;
    }).catch(function (err) {
      var t = local(name);                 // graceful fallback
      if (t) return (cache[ck] = t);
      throw err;
    });
  }

  /* ─── Event wiring ──────────────────────────────────────── */
  function wire(container) {
    // Internal navigation: data-nav="<pageId>" → go(pageId)
    container.querySelectorAll('[data-nav]').forEach(function (el) {
      el.addEventListener('click', function () {
        go(el.dataset.nav);
      });
    });
    // External links: data-url="<href>" → open in new tab
    container.querySelectorAll('[data-url]').forEach(function (el) {
      el.addEventListener('click', function () {
        window.open(el.dataset.url, '_blank', 'noopener');
      });
    });
  }

  /* ─── Reveal animation ──────────────────────────────────── */
  // Mirrors the staggered fade-in in app.js's dispatcher, but scoped
  // to the screen so it runs predictably after async template loads.
  function reveal(container) {
    container.querySelectorAll('.reveal').forEach(function (el, i) {
      setTimeout(function () { el.classList.add('visible'); }, i * 60);
    });
  }

  /* ─── Error card ────────────────────────────────────────── */
  function errorCard(name, err) {
    var fileProto = (location.protocol === 'file:');
    return '<div class="zoom-wrap"><div class="wrap" style="padding:120px 24px">' +
      '<h2 style="margin:0 0 8px">Couldn\u2019t load this screen</h2>' +
      '<p class="t-stone">' + (fileProto
        ? 'Running from disk, but ' + name + ' is missing from <code>templates-local.js</code>. Regenerate it with <code>node build-templates.js</code> (or serve the folder over HTTP).'
        : 'Failed to fetch ' + name + '.html \u2014 check that the file is deployed next to index.html.') +
      '</p><pre class="t-stone-13" style="opacity:.6">' + String(err && err.message || err) + '</pre>' +
      '</div></div>';
  }

  /* ─── Mount pipeline ────────────────────────────────────── */
  function mount(name, container, opts) {
    opts = opts || {};
    var pageId = opts.pageId || name;
    /* The first visit fetches the template: show the page loader until it is in
       (app.js, pageLoaderShow). A cached template resolves at once and never
       shows it, since the loader only fades in after 150ms. */
    var pl = !cache[key(name)] && typeof window.pageLoaderShow === 'function';
    var plDone = function () { if (pl) { pl = false; window.pageLoaderHide('screen'); } };
    if (pl) window.pageLoaderShow('screen');
    load(name).then(function (html) {
      plDone();
      // User may have navigated away — or signed out — while loading.
      if (window.currentPage !== pageId) return;
      if (typeof window.getCurrentUser === 'function' && !window.getCurrentUser()) return;
      var z = (window.UI && window.UI.zoom) || 1;
      /* Already on screen: leave it (29 Oct 2026). render() runs on every click in the top bar and the
         menus — More, the theme, a menu opening — and remounting threw Home and Learn away each time:
         the page blanked, the reveal replayed and the video loaded again, which read as the page
         reloading. Their markup is static, so the one on screen is already right; only the zoom can
         have changed. A screen with an afterMount (Insights) draws live data and is still rebuilt. */
      var live = container.__screen;
      if (!opts.afterMount && live && live.key === key(name) && live.el.parentNode === container) {
        live.el.style.zoom = (z && z !== 1) ? z : '';
        return;
      }
      var zs = (z && z !== 1) ? (' style="zoom:' + z + '"') : '';
      container.innerHTML = '<div class="zoom-wrap" id="zoomWrap"' + zs + '>' + html + '</div>';
      container.__screen = { key: key(name), el: container.firstElementChild };
      wire(container);
      reveal(container);
      if (typeof opts.afterMount === 'function') opts.afterMount(container);
    }).catch(function (err) {
      plDone();
      if (window.currentPage !== pageId) return;
      container.innerHTML = errorCard(name, err);
      if (window.console && console.error) console.error('[Screens]', name, err);
    });
  }

  window.Screens = { load: load, mount: mount, wire: wire, reveal: reveal };
})();
