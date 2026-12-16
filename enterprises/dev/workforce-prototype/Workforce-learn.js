/* ─────────────────────────────────────────────────────────────
   Workforce-learn.js — Learn screen module (governance app)
   ─────────────────────────────────────────────────────────────
   Markup lives in Workforce-learn.html (no inline JS); shared plumbing lives
   in Workforce-screen-loader.js. Same pattern as the innovation app.

   Public API (attached to window):
     renderLearn(container)
   ───────────────────────────────────────────────────────────── */

(function () {
  'use strict';

  function renderLearn(container) {
    Screens.mount('learn', container, { afterMount: function (c) { if (typeof window.wfScreenBack === 'function') window.wfScreenBack(c); } }); /* 29 Nov 2026 (Paul's ruling Q-9): Back on Learn when there is history */
  }

  window.renderLearn = renderLearn;
})();
