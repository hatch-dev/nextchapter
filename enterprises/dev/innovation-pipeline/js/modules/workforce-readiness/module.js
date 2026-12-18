/* ─────────────────────────────────────────────────────────────
   workforce-readiness/module.js — the AI-Ready Workforce module
   ─────────────────────────────────────────────────────────────
   Ported from enterprises/dev/workforce-prototype (16 Dec 2026), which
   was a whole second copy of the app. Everything that copy duplicated
   — the store, sign-in, organizations, the admin console, the header
   and its actions, the sidebar chrome, assignments, the email queue —
   is the shell's here, and this file carries only what makes the
   program itself: its phases, the shape of its workspace, and the
   seams its pages need.

   The pages themselves are NOT here. They are in program.js, generated
   from the reference build by tools/port-ai-workforce.js. So are the
   phase spine, the milestone lines, the phase wrap-ups and the empty
   document, which that tool hands over on WF (WF.PH, WF.MILESTONES,
   WF.PHASE_WRAPUPS, WF.emptyData) rather than this file retyping them.

   The catalogue id is `workforce-readiness`, the id the placeholder
   card had: organizations' program grants (org_modules) and any
   workspace opened under the placeholder are filed under it. The
   address is /enterprises/workforce.

   Like Culture, this program saves every field AS IT IS TYPED through
   its own fldSave(), so it needs no harvest-on-navigate hook.

   Everything is inside this IIFE; anything an inline onclick in this
   module's markup needs hangs off the single global `WF`.
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (!window.Modules) return;

  var WF = window.WF = window.WF || {};
  if (!WF.PH) return;   /* program.js failed to load: register nothing rather than a broken program */

  /* ── Seams the generated pages need ─────────────────────────── */

  /* 1. Transient view state. The reference's own UI literal (Workforce-app.js,
     `var UI=`), minus the keys the shell already declares. Never overwrites a
     value the shell has restored. The rest of the program's view state is
     created where it is first used, as in the reference. */
  var UI_DEFAULTS = { expanded: {}, activeView: null, rvId: '', mapToast: null, assignOpen: null };
  function seedUiState() {
    if (!window.UI) return;
    for (var k in UI_DEFAULTS) {
      if (!UI_DEFAULTS.hasOwnProperty(k) || UI[k] !== undefined) continue;
      var v = UI_DEFAULTS[k];
      UI[k] = (v && typeof v === 'object') ? {} : v;
    }
  }

  /* 2. The document's SHAPE, filled from emptyData() on every render path.
     Workspaces filed under 'workforce-readiness' already exist for any account
     that opened the program while it was a catalogued placeholder: they carry
     the roster and the profile and none of this program's containers. Filled,
     never overwritten, nothing removed — the rule the other programs use. */
  function normalize() {
    if (!window.data) return;
    var shape = Modules.emptyData();
    for (var k in shape) {
      if (!shape.hasOwnProperty(k)) continue;
      var want = shape[k], have = data[k];
      if (Array.isArray(want)) { if (!Array.isArray(have)) data[k] = []; continue; }
      if (want && typeof want === 'object') {
        if (!have || typeof have !== 'object' || Array.isArray(have)) data[k] = JSON.parse(JSON.stringify(want));
        continue;
      }
      if (have === undefined) data[k] = want;
    }
  }

  /* 3. What the reference's render() did before every page that is this
     program's and not the shell's (Workforce-app.js, render()):
       · note which process-designer field has the keyboard, so the redraw
         can give it back in place (build (ao), AO6);
       · a reset adopted from another tab discards this tab's typed drafts
         (Sweep 3 item 1) — the reference kept the last stamp it saw;
       · blank inline drafts are swept (Sweep 4R item 19, §26.3). */
  var _lastReset = null, _lastResetOrg = null;
  function preRender() {
    try { WF.keepNote(document.activeElement); } catch (e) { }
    try {
      if (window.data && data.resetAt && data.resetAt !== _lastReset) {
        if (_lastReset !== null && _lastResetOrg === window.currentOrgId) WF.discardTypedDrafts();
        _lastReset = data.resetAt;
      }
      _lastResetOrg = window.currentOrgId;
    } catch (e) { }
    try { WF.sweepBlankInline(false); } catch (e) { }
  }

  /* 17 Dec 2026 (UAT directive, 2.6): the reference's render() cleared step 2.2's "no process to design" tick at the start of every redraw once a project is ready; this is that place here. */
  function ready() { seedUiState(); normalize(); preRender(); try { WF.wfPdNone(); } catch (e) { } }

  /* Every inline page also carries the program's short notice, as the
     reference's render() appended it (the lost-draft note). */
  function page(fn) {
    return function () {
      ready();
      var h = fn.apply(null, arguments) || '';
      try { if (UI.lostDraft && h.indexOf('id="wfLostDraft"') < 0) h += WF.wfLostDraftHtml(); } catch (e) { }
      return h;
    };
  }

  /* The phase a landing was asked for: the shell keeps currentPhase as the PH
     record; a bookmark may arrive with only currentStep set. */
  function currentPhaseId() {
    var p = window.currentPhase;
    if (typeof p === 'number') return p;
    if (p && p.id) return p.id;
    return parseInt(window.currentStep, 10) || 1;
  }
  function phaseLanding() {
    var id = currentPhaseId();
    var h = WF.renderPhaseHome(id);
    var rec = (WF.PH || []).filter(function (x) { return x.id === id; })[0];
    if (rec) window.currentPhase = rec;
    return h;
  }

  /* The reference's sidebarPageShown(), verbatim in substance. */
  var SIDEBAR_ON = ['portfolio', 'step', 'pipeline', 'overview', 'phase5', 'outcome', 'phase', 'reports'];

  /* The name the Notes panel and the AI Guide give a page: the reference's own
     notesWhere() table (Workforce-app.js), with the step / phase / output forms. */
  var PAGE_NAMES = {
    home: 'Home', learn: 'Learn', insights: 'Insights', 'mgmt-hub': 'Track Program', phase5: 'Workforce Dashboard',
    pipeline: 'Framework', overview: 'Framework', reports: 'Report Manager', portfolio: 'Project Portfolio'
  };
  function placeName(page, arg) {
    var PH = WF.PH || [];
    if (page === 'step' && arg) {
      for (var i = 0; i < PH.length; i++) for (var j = 0; j < PH[i].steps.length; j++)
        if (PH[i].steps[j].id === arg) return 'Step ' + arg + ' · ' + PH[i].steps[j].name;
      return 'Step ' + arg;
    }
    if (page === 'phase' && arg) {
      var ph = PH.filter(function (p) { return String(p.id) === String(arg); })[0];
      if (ph) return 'Phase ' + ph.id + ' · ' + ph.name;
    }
    if (page === 'outcome' && arg) {
      for (var k = 0; k < PH.length; k++) {
        var o = (PH[k].outcomes || []).filter(function (x) { return x.id === arg; })[0];
        if (o) return o.name;
      }
    }
    return PAGE_NAMES[page] || null;
  }
  function pageArg(page) {
    if (page === 'phase') return String(currentPhaseId());
    return window.currentStep || '';
  }
  /* A note is filed under `notes.step` (VARCHAR 20): a step page keeps the step
     id; any other page is '@' + its id, an output '@o:' + its id, a landing
     '@p:' + the phase. The longest, '@o:out-succession', is 17. */
  function noteKeyOf(page, arg) {
    if (page === 'step') return arg;
    if (page === 'outcome') return arg ? '@o:' + arg : '@outcome';
    if (page === 'phase') return '@p:' + arg;
    return '@' + page;
  }

  /* The reference's seed asks confirm() first; the shell's seeds and the demo
     tab run it quietly, as the reference's own sandboxQuietSeed() did. */
  function quietSeed() {
    ready();
    var _c = window.confirm;
    window.confirm = function () { return true; };
    try { return WF.seedSampleData(); } finally { window.confirm = _c; }
  }

  /* ── The Workforce Dashboard's own Back ────────────────────────
     (2 Dec 2026, Paul) Opening a page, board or review from the dashboard is a
     step Back can undo, and Back to the dashboard returns to the view it
     showed. The reference kept that view in its own history entries; here the
     history is the shell's UI.navStack (js/app.js go()), so:
       · leaving the dashboard, the view it showed is noted (beforeNavigate),
         and attached to the entry the shell pushes for it (afterPaint);
       · the top entry is remembered after every paint, so when Back pops it
         and lands on the dashboard, its view is put back (beforeNavigate).
     Views opened WITHIN the dashboard push their own entries
     (renderDashboardContent, patched by the port). */
  var _leavingP5 = null, _top = null;
  function rememberTop() {
    var st = (window.UI && UI.navStack) || [];
    if (_leavingP5) {
      var t = st[st.length - 1];
      if (t && t.p === 'phase5' && !t.p5) t.p5 = _leavingP5;
      _leavingP5 = null;
    }
    _top = st.length ? st[st.length - 1] : null;
  }
  function restoreP5(entry) {
    var s = (entry && entry.p5) || {};
    UI.p5View = s.view || null;
    if (s.view && s.tab) { UI.grpTab = UI.grpTab || {}; UI.grpTab[s.view] = s.tab; }
    UI.rvView = s.rvView || null; UI.bdCap = s.bdCap || null; UI.bdOpen = null;
    UI._p5NoPush = true;   /* the restored view is not itself a new step for Back */
  }

  /* ── Registration ─────────────────────────────────────────── */
  var pages = {
    pipeline: page(function () { return WF.renderPipeline(); }),
    overview: page(function () { return WF.renderPipeline(); }),   /* one overview (item 24) */
    phase: page(phaseLanding),
    step: page(function () { return WF.renderStep(); }),
    outcome: page(function () { return WF.renderOutcomePage(); }),
    /* The Workforce Dashboard tab IS step 5.1; the shell's go() maps 5.1 here. */
    phase5: page(function () { return WF.renderPhase5(); }),
    portfolio: page(function () { return WF.renderPortfolioPorthole(); }),
    insights: page(function () { return WF.renderInsights(); }),
    'mgmt-hub': page(function () { return WF.renderMgmtHub(); }),
    reports: page(function () { return WF.renderReports(); })
  };

  /* The phase cards of the Help guide: the reference's guide reads PH and
     PHASE_DESCS, so it follows the program (js/modules/workforce-readiness/help.js). */
  WF.helpPhases = function () {
    return (WF.PH || []).map(function (p) {
      var d = (WF.PHASE_DESCS && WF.PHASE_DESCS[p.id]) ? WF.PHASE_DESCS[p.id].n : '';
      return {
        n: '0' + p.id,
        t: p.name + ' – ' + String(p.days || '').replace(/(\d)-(\d)/, '$1–$2'),
        col: p.color,
        steps: (p.steps || []).map(function (s) { return s.name; }).join(' · '),
        out: (p.outcomes || []).map(function (o) { return o.name; }).join(' · '),
        d: d
      };
    });
  };

  Modules.define('workforce-readiness', {

    /* The reference's own wfEmptyData() (WF_SCHEMA: every key the program
       stores, declared once), plus the org-level keys every program's document
       carries. Stored per organization PER MODULE (api/sql/workspace-modules.sql). */
    emptyData: function () {
      var d = WF.emptyData();
      if (!d.startDate) d.startDate = new Date().toISOString().split('T')[0];
      if (!('roster' in d)) d.roster = null;
      if (!d.members) d.members = [];
      if (!d.enterprise) d.enterprise = {};
      if (!('orgSetup' in d)) d.orgSetup = false;
      if (!d.notes) d.notes = [];
      if (!d.assigns) d.assigns = {};
      if (!d.stepDue) d.stepDue = {};
      if (!d.completedSteps) d.completedSteps = {};
      if (!d.completedSections) d.completedSections = {};
      if (!d.reportDefs) d.reportDefs = [];
      /* As every program (29 Oct 2026, live): the AI features start ON for a new organization. The reference's
         schema starts them off (its sample tab and its rule then were "off until an administrator switches them on"),
         so its value is replaced here rather than kept. */
      d.settings = Object.assign({}, d.settings || {}, { aiGuide: true, voice: true });
      return d;
    },

    PH: WF.PH,
    MILESTONES: WF.MILESTONES,
    PHASE_WRAPUPS: WF.PHASE_WRAPUPS || WF.PHASE_COMPLETE_MSG,

    isStepDone: function (sid) { return !!WF.isStepDone(sid); },

    /* Which steps can be assigned: the reference's own mgSteps() (Evolve is
       the standing state and is left out). The shell's contract is
       [{id, name, ph:{id, name}}]; carried under both names, as Culture does. */
    assignSteps: function () {
      return (WF.mgSteps() || []).map(function (s) {
        return { id: s.id, name: s.name, icon: s.icon, ph: s.ph || s.phase, phase: s.phase || s.ph };
      });
    },

    /* What the reference's go() did on every move, and what its wrappers of
       go() added (see SHELL_STATEMENTS and CARRY_CUTS in the port script). */
    beforeNavigate: function (page, step) {
      if (!window.UI) return;
      var moving = !(page === window.currentPage && String(step || '') === String(window.currentStep || ''));
      if (moving) { try { WF.wfDraftPurge(); } catch (e) { } }      /* build (ax), AX6 */
      if (page !== window.currentPage) UI.assignOpen = null;        /* item 10, Sweep 2 */
      if (UI._back && page === 'phase5' && _top && _top.p === 'phase5') restoreP5(_top);
      else if (window.currentPage === 'phase5' && page !== 'phase5') {
        try { _leavingP5 = WF.p5State(); } catch (e) { _leavingP5 = null; }
        UI.p5View = null;                                            /* 2 Dec 2026 (Paul) */
      }
      try { WF.p5Forget(); } catch (e) { }
      UI.rgGateRef = null;                                           /* R16 */
      UI.rhLatch = null;
      try { WF.wfFgSweep(); } catch (e) { }                          /* M8: a month past its 7th is archived */
      try { WF.wfCrSyncAll(); UI.crArr = false; } catch (e) { }       /* AI-critical roles kept in step with the roles */
    },

    /* What the reference's render() did after the page was drawn, and what its
       wrappers of render() and updateAdminBar() added. */
    afterPaint: function () {
      rememberTop();
      try { WF.wfFlagAfterDraw(); } catch (e) { }                    /* build (y) */
      try { WF.wfPgWarnAfterDraw(); } catch (e) { }                  /* build (ak), E6 */
      /* H32 (build (al)): a page opened from the dashboard opens at its top;
         item 51: an editor or add form opened by a click scrolls into view once. */
      try {
        var pv = window.currentPage === 'phase5' ? (UI.p5View || null) : null;
        var toTop = UI.scrollTo === 'top' || (!!pv && pv !== WF._p5Top && !UI.scrollTo);
        WF._p5Top = pv;
        if (UI.scrollTo === 'top') UI.scrollTo = null;
        if (toTop) { try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (e1) { window.scrollTo(0, 0); } }
        if (UI.scrollTo) {
          var sid = UI.scrollTo; UI.scrollTo = null;
          setTimeout(function () { try { WF.wfScrollOpened(document.getElementById(sid)); } catch (e2) { } }, 30);
        }
      } catch (e) { }
      try { WF.wfHoldApply(); } catch (e) { }
      try { WF.wfKeepApply(false); } catch (e) { }
      try { WF.wfMgShowApply(); } catch (e) { }
      try { WF.sizeDiagFullBleed(); WF.wfKeepApply(true); setTimeout(function () { try { WF.sizeDiagFullBleed(); } catch (e3) { } }, 320); } catch (e) { }
      try { WF.wfFgTick(); } catch (e) { }
      try { WF.wfFgBannerUpdate(); } catch (e) { }
      try { WF.wfFgRvLeave(); } catch (e) { }
      /* Learn is a loaded screen: its Back is added once it has mounted (Q-9). */
      if (window.currentPage === 'learn') {
        setTimeout(function () {
          try { WF.wfScreenBack(document.getElementById('app')); } catch (e4) { }
          /* 16 Dec 2026: the Back row takes the Learn column's .wrap, so it lines up with the section label at
             every width; workforce-readiness.css puts it in the page flow above the label. */
          try { var r = document.querySelector('#app [data-screen-back]'); if (r) r.classList.add('wrap'); } catch (e5) { }
        }, 0);
      }
    },

    /* The shell rebuilds UI on a session change; this resets the program's own
       view state that lives in program.js. */
    sealSession: function () { try { WF.setInsightsTab('latest'); } catch (e) { } },

    /* The lock layer's field → record map is this program's. */
    idToRecordKey: function (id) { return WF.idToRecordKey(id); },

    /* ── The AI Guide ───────────────────────────────────────────
       The stage-1 Guide (POST /guide), as the other five programs:
       'workforce-readiness' is in coach.js GUIDE_MODULES and
       GuideController::ASSISTANTS (Pinecone assistant `workforce`, or
       PINECONE_ASSISTANT_NAME_WORKFORCE in .env). The Guide's prompt lives in
       the backend, so this program sends none. */
    coachGreeting: 'Welcome to AI-Ready Workforce. I’m Danni, your AI guide. Ask me how to complete any step, or for ideas drawn from our research and publications.',
    coachName: 'Danni',
    coachPresets: ['Where do I start?', 'What does this step ask of me?', 'What should I do next?', 'Why does this step matter?', 'How do I explain this to my team?'],
    coachContext: function () {
      var page = window.currentPage || 'home';
      return placeName(page, pageArg(page)) || ('the ' + page + ' page');
    },

    noteScope: function () {
      var page = window.currentPage || 'home', arg = pageArg(page);
      if (page === 'step' && !arg) return null;
      var label = placeName(page, arg);
      return label ? { key: noteKeyOf(page, arg), label: label } : null;
    },
    noteScopeLabel: function (key) {
      key = String(key || '');
      if (key.charAt(0) !== '@') return placeName('step', key);
      if (key.indexOf('@o:') === 0) return placeName('outcome', key.slice(3));
      if (key.indexOf('@p:') === 0) return placeName('phase', key.slice(3));
      return placeName(key.slice(1), '');
    },

    /* The Demo tab's sample (js/app.js prepareSampleData): the reference's
       sampleStart() seeds the full sample quietly. Under the shell's edit rule
       (assignee or administrator edits a step) a cast with no administrator
       leaves most steps read-only in the demo; the sample tab never leaves
       this browser, so its visitor is made one. */
    sampleSeed: function () {
      var r = quietSeed();
      try { var first = (data.roster || [])[0]; if (first) first.admin = true; } catch (e) { }
      return r;
    },

    /* The reference's More menu offered two samples, "Seed sample data 1" and
       "Seed sample data 2" (wfSeedSet). Each asks before replacing anything.
       'sample' is the first: it is the one the Demo tab seeds (js/app.js). */
    seeds: [
      { id: 'sample', label: 'Seed sample data 1', run: function () { ready(); return WF.wfSeedSet(1); } },
      { id: 'sample2', label: 'Seed sample data 2', run: function () { ready(); return WF.wfSeedSet(2); } }
    ],

    pages: pages,

    sidebarShowsOn: function (page) { return SIDEBAR_ON.indexOf(page) >= 0; },

    /* No phaseHeadTarget (18 Dec 2026, the user: "this screen is missing from dev and live"): in the build, the
       sidebar's "5. Evolve" heading opens the Phase Five · Evolve page with its video, as headings 1 to 4 open theirs
       (Workforce-app.js goPhase). Culture and Executive Readiness send their fifth heading to their dashboard; the
       copy of that rule here hid the page. The Workforce Dashboard keeps its own row (5.1) and the Dashboard tab. */

    /* Highlighting as in the build (16 Dec 2026, "colours don't match the prototype"): its sidebar Overview opens
       the overview page and is lit only there, and every step, phase and output (5.2 to 5.4 included) and the
       overview light Framework; the shell's rule lights Dashboard for any 5.x step. */
    sidebarHomePage: function () { return 'overview'; },
    tabFor: function (pg) { return (pg === 'step' || pg === 'phase' || pg === 'outcome' || pg === 'overview') ? 'pipeline' : null; },
    navPhaseOf: function (page) { return page === 'phase5' ? 5 : null; },

    /* The reference's More menu carried the Report Manager. */
    moreItems: [
      { id: 'reports', icon: '▧', label: 'Report Manager', run: function () { go('reports'); } }
    ]
  });
})();
