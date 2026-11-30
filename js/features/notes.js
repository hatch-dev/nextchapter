/* ─────────────────────────────────────────────────────────────
   notes.js — Private per-user notes (MySQL-backed)
   ─────────────────────────────────────────────────────────────
   Extracted from app.js. This is a plain global script (loaded
   before app.js): its functions and the `notesData` state stay on
   the global scope exactly as before, because the notes panel wires
   its buttons with inline onclick (addNote / deleteNote / toggleNotes).

   Each signed-in user sees only their own notes. If the user isn't
   linked to a server account, it falls back to device-local notes so
   nothing breaks.

   Relies on app.js globals: data, Store, API_BASE, actorId, uid, esc,
   $, currentStep, notesOpen, anchorBelowNav, postJSON, showToast.
   ───────────────────────────────────────────────────────────── */
var notesData = [];   // current user's notes, newest first
function notesActor() { return actorId(); }
/* What a note is filed against. `notes.step` is a plain VARCHAR, so it holds
   whatever the program calls the thing the reader is looking at: a step id in
   the phase/step programs, the id of the decision being worked through in the
   Leaders ones. A program that routes to pages of its own says which; every
   other program gets the step id, exactly as before. */
function notesScope() {
  var own = window.Modules && Modules.hook('noteScope');
  var s = own ? own() : null;
  if (s && s.key) return { key: String(s.key), label: s.label || String(s.key) };
  return { key: currentStep || '', label: currentStep ? 'Step ' + currentStep : '' };
}
/* The one on a note that was already saved — its own key, not the open page's.
   A program supplies the wording; unknown keys read as a step, which is what
   every note written before this existed is. */
function notesScopeLabel(key) {
  if (!key) return '';
  var own = window.Modules && Modules.hook('noteScopeLabel');
  var t = own ? own(key) : null;
  return t || ('Step ' + key);
}
function notesDate(v) { try { var d = (typeof v === 'number') ? new Date(v) : new Date(('' + v).replace(' ', 'T')); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); } catch (e) { return ''; } }

/* Which program these notes belong to.

   Notes are private per user AND per program: a note taken against decision 3
   of The Decision Lab has no meaning in the AI Innovation Pipeline, and used to
   appear there anyway, filed against a step of the same number. Same answer the
   workspace uses, from the same place, so the two can never drift. */
function notesModule() {
  try { return Store.moduleId(currentOrgId); } catch (e) { return (window.Modules && Modules.activeId()) || 'pipeline'; }
}

function notesLoad(cb) {
  var actor = notesActor();
  if (!actor) { // no server account → device-local notes
    notesData = (data.notes || []).slice().reverse().map(function (n) { return { id: n.id, body: n.text, step: n.step, created_at: n.createdAt }; });
    updateNotesCount(); if (cb) cb(); return;
  }
  /* An answer to a question asked before this device's own last change, or by somebody else, or in another program,
     is out of date: it would take back what was just written (P-14). */
  var began = _notesChanges, module = notesModule();
  fetch(API_BASE + '/notes?actor_id=' + encodeURIComponent(actor) + '&module=' + encodeURIComponent(module))
    .then(function (r) { return r.json(); })
    .then(function (res) {
      if (began !== _notesChanges || actor !== notesActor() || module !== notesModule()) { if (cb) cb(); return; }
      if (res && res.success && res.data) notesData = res.data.notes || [];
      updateNotesCount(); if (cb) cb();
    })
    .catch(function () { if (cb) cb(); });
}

/* ── The same person's notes, written on another device (P-14, 24 Nov 2026) ──
   An open panel only ever showed what it read when it was opened. While it is open and on screen the list is read
   again every few seconds; only the list is redrawn, and only when it changed, so nothing being typed is touched. */
var _notesChanges = 0, _notesTimer = null;
function notesWatch() {
  if (_notesTimer) { clearInterval(_notesTimer); _notesTimer = null; }
  if (!notesOpen) return;
  _notesTimer = setInterval(function () {
    if (!notesOpen) { notesWatch(); return; }
    if ((typeof SAMPLE_MODE !== 'undefined' && SAMPLE_MODE) || !notesActor() || document.hidden) return;
    var was = JSON.stringify(notesData);
    notesLoad(function () { if (notesOpen && JSON.stringify(notesData) !== was) renderNotesList(); });
  }, 5000);
}

function toggleNotes() {
  /* On a phone Notes is a bottom sheet (30 Nov 2026, styles.css "Notes as a bottom sheet") over a dimmed backdrop:
     its own layer right after the panel, shown while the panel is .open, made before it opens so it fades in. A tap
     on it closes Notes (outside click) without reaching the page underneath. */
  var _np = $('notesPanel');
  if (_np && !(_np.nextElementSibling && _np.nextElementSibling.id === 'notesScrim')) { var _sc = document.createElement('div'); _sc.id = 'notesScrim'; _sc.className = 'coach-scrim notes-scrim'; _sc.setAttribute('aria-hidden', 'true'); _np.parentNode.insertBefore(_sc, _np.nextSibling); void getComputedStyle(_sc).opacity; }
  notesOpen = !notesOpen;
  var fab = $('notesFab'); if (fab) fab.className = 'notes-fab' + (notesOpen ? ' open' : '');
  var navBtn = document.getElementById('notesNavBtn'); if (navBtn) navBtn.classList.toggle('nav-action-on', notesOpen);
  var np = $('notesPanel'); np.className = 'notes-panel' + (notesOpen ? ' open' : '');
  if (notesOpen) np.style.top = anchorBelowNav();
  if (notesOpen) { renderNotesPanel(); notesLoad(function () { renderNotesList(); }); }
  notesWatch();
}

function updateNotesCount() { var el = $('notesCount'); if (el) { var n = notesData.length; el.textContent = n; el.style.display = n ? '' : 'none' } }

function notesListHtml() {
  var h = '';
  if (!notesData.length) h += '<div class="notes-empty">Capture insights as you work through the pipeline.</div>';
  else for (var i = 0; i < notesData.length; i++) { var n = notesData[i]; h += '<div class="note-card"><div class="note-text">' + esc(n.body) + '</div><div class="note-meta"><span class="note-date">' + (n.step ? esc(notesScopeLabel(n.step)) + ' · ' : '') + esc(notesDate(n.created_at)) + '</span><button class="note-del" onclick="deleteNote(\'' + n.id + '\')" title="Delete this note" aria-label="Delete this note">×</button></div></div>'; }
  return h;
}
function notesSubHtml() { var n = notesData.length; return (n ? n + (n === 1 ? ' note' : ' notes') + ' \u00b7 ' : '') + 'Private to you'; }
/* The list alone (and the count above it): what is being typed below it, and the caret, are left as they are. */
function renderNotesList() {
  var panel = $('notesPanel'), list = panel && panel.querySelector('.notes-list');
  if (!list) { renderNotesPanel(); return; }
  list.innerHTML = notesListHtml();
  var sub = panel.querySelector('.pnl-sub'); if (sub) sub.innerHTML = notesSubHtml();
}

function renderNotesPanel() {
  var panel = $('notesPanel'); if (!panel) return;
  var h = '<div class="pnl-head notes-header"><div class="pnl-id"><div class="pnl-title">Notes</div><div class="pnl-sub">' + notesSubHtml() + '</div></div><button class="pnl-x notes-close" onclick="toggleNotes()" title="Close" aria-label="Close Notes">×</button></div>';
  h += '<div class="notes-list">' + notesListHtml() + '</div>';
  h += '<div class="pnl-compose notes-input-row"><textarea id="notesInput" rows="1" placeholder="Write a note..." onkeydown="if(event.key===\'Enter\'&&!event.shiftKey){event.preventDefault();addNote()}"></textarea><button class="pnl-send notes-send" onclick="addNote()" title="Save note" aria-label="Save note">' + PANEL_SEND_ICON + '</button></div>';
  panel.innerHTML = h;
}

function addNote() {
  var inp = document.getElementById('notesInput'); if (!inp || !inp.value.trim()) return;
  var text = inp.value.trim(); var actor = notesActor();
  if (!actor) { // device-local fallback
    if (!data.notes) data.notes = [];
    var _sc = notesScope();
    var ln = { id: uid(), text: text, step: _sc.key, createdAt: Date.now() };
    data.notes.push(ln); Store.commit('notes');
    notesData.unshift({ id: ln.id, body: text, step: _sc.key, created_at: ln.createdAt });
    inp.value = ''; renderNotesPanel(); updateNotesCount(); return;
  }
  inp.value = '';
  postJSON(API_BASE + '/notes', { actor_id: actor, body: text, step: notesScope().key, module: notesModule() },
    function (res) { var saved = res && res.data && res.data.note; _notesChanges++; if (saved) { notesData = notesData.filter(function (n) { return String(n.id) !== String(saved.id); }); notesData.unshift(saved); renderNotesList(); updateNotesCount(); } },
    function (err) { var box = document.getElementById('notesInput'); if (box && !box.value) box.value = text; showToast((err && err.message) || 'Could not save the note.', 'error'); });   /* put back, unless another has been started */
}

function deleteNote(id) {
  var actor = notesActor();
  if (!actor) {
    data.notes = (data.notes || []).filter(function (n) { return String(n.id) !== String(id); }); Store.commit('notes');
    notesData = notesData.filter(function (n) { return String(n.id) !== String(id); });
    renderNotesPanel(); updateNotesCount(); return;
  }
  postJSON(API_BASE + '/notes/delete', { actor_id: actor, id: id },
    function () { _notesChanges++; notesData = notesData.filter(function (n) { return String(n.id) !== String(id); }); renderNotesList(); updateNotesCount(); },
    function (err) { showToast((err && err.message) || 'Could not delete the note.', 'error'); });
}
