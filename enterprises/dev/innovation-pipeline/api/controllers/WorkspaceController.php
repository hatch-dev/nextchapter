<?php
namespace Controllers;

use Core\AnswerProjector;
use Core\Controller;
use Core\DocPrivacy;
use Core\Response;
use Models\Assignment;
use Models\Organization;
use Models\StepAnswer;
use Models\User;
use Models\Workspace;
use Models\WorkspaceLock;
use Models\WorkspaceRevision;

/**
 * The organization's workspace — the 90-day program's working state.
 *
 *   GET  /workspace?org=<public_id>        → { rev, doc, schema_version }
 *   GET  /workspace/rev?org=<public_id>    → { rev }   (cheap change poll)
 *   POST /workspace {org, actor_id, base_rev, doc, schema_version, replace?}
 *                                          → { rev }   or HTTP 409 on a stale write
 *
 * The document is the source of truth for every phase's answers, ideas,
 * portfolio, capital and progress. It replaces what used to live in each
 * browser's localStorage, which is why the same team saw different data in
 * different browsers.
 *
 * Concurrency. `base_rev` is the rev the client's edit was based on. If another
 * member saved in the meantime the stored rev has moved and this save is
 * refused with 409 plus the current {rev, doc}, so the client can merge its
 * pending changes onto the fresh document and retry (see Store.handleStaleWrite
 * in js/app.js). Without this the last browser to hit save would silently wipe
 * everyone else's work.
 *
 * Access. Any member of the organization may read and write the workspace —
 * the program is shared team work, not privileged data. But "any member of the
 * organization" is the whole point: every endpoint here is addressed by the
 * organization's public id, which is a value the client sends, so without an
 * actor check holding an org id would be the same as being in that org. Reads
 * were unchecked and the write check was commented out; both are enforced now,
 * on all four endpoints, through Core\Controller::requireOrgMember.
 *
 * The actor is also handed to moduleFrom(), which is what applies the member's
 * own per-program grant on top of the organization's. Two members of the same
 * organization can therefore be entitled to different programs, and each is
 * refused the other's workspace — see api/sql/access.sql.
 *
 * Privacy WITHIN the organization. "Shared team work" is true of the program and
 * false of two things carried in the same document: Executive Readiness's
 * individual "Leadership Development" track (steps 1.4 / 2.4 / 3.5 / 4.4, one
 * leader's own reflections) and roster PINs. Both went to every member of the
 * team, whether or not any screen displayed them. Every response below that
 * carries a document now goes through Core\DocPrivacy first, and every write is
 * put back through it before it is stored — because a client handed a redacted
 * document would otherwise post it back and delete what it could not see. What
 * counts as private is declared in api/config/privacy.php.
 */
class WorkspaceController extends Controller
{
    /**
     * ── Why this class never decodes the document with assoc = true ──────
     *
     * json_decode($json, true) turns every empty JSON object {} into an empty
     * PHP array [], and json_encode() writes that back out as []. The app keeps
     * most of its state in objects keyed by id — rhythm{}, governance{},
     * projects{}, assessments{} — which are {} until first written. Round-trip
     * one through assoc mode and the app receives [] instead of {}. It then
     * does data.rhythm.time = '9:00', JavaScript happily sets a non-index
     * property on an array, and JSON.stringify DROPS it. The answer disappears
     * on the very next save, silently.
     *
     * Decoding to stdClass (assoc = false) keeps {} as {} and [] as [], so the
     * document survives the trip unchanged. Assoc mode is fine for read-only
     * work — the projector uses it — but never for anything we store or return.
     */

    public function show(): void
    {
        $org    = $this->requireOrg(isset($_GET['org']) ? (string) $_GET['org'] : '');
        $actor  = $this->requireOrgMember($_GET, (int) $org['id']);
        $module = $this->moduleFrom($_GET, $org, $actor);
        $row    = (new Workspace())->findByOrg((int) $org['id'], $module);

        // No workspace yet: a brand-new organization that has not saved once.
        // Report rev 0 with an empty document — the client seeds its own shape
        // (emptyData() in js/app.js), so the server never has to know it.
        if ($row === null) {
            Response::success(['rev' => 0, 'schema_version' => 1, 'module' => $module, 'doc' => null]);
        }

        Response::success([
            'rev'            => (int) $row['rev'],
            'schema_version' => (int) $row['schema_version'],
            'module'         => $module,
            // objects, not assoc — see above; and this member's view of it, not
            // the whole team's private work (privacy(), below).
            'doc'            => $this->privacy($module, $actor)->forRead(json_decode((string) $row['doc'])),
            'updated_at'     => $row['updated_at'],
            'updated_by'     => $row['updated_by'],
        ]);
    }

    /**
     * This member's privacy filter for this module.
     *
     * One line, in one place, so no endpoint below can serve or store a document
     * without having gone through it. See Core\DocPrivacy.
     */
    private function privacy(string $module, ?array $actor): DocPrivacy
    {
        /* Sweep 4R item 3: the app administrator, or an administrator of the organization, may change its details */
        $mayEditAdmin = $this->isAppAdmin() || (int) ($actor['is_admin'] ?? 0) === 1;
        $orgId = (int) ($actor['organization_id'] ?? 0);
        return new DocPrivacy($module, (string) (($actor['public_id'] ?? '')), $mayEditAdmin,
            static fn(): array => $orgId > 0 ? (new User())->byOrganization($orgId) : [],   /* P-06: read only when somebody else's roster row is being written */
            static fn(): array => $orgId > 0 ? (new Assignment())->stepsOf($orgId, $module, (string) ($actor['public_id'] ?? '')) : []);   /* P-17: read only when a completion is */
    }

    /** Just the rev — lets clients poll for "did anything change?" cheaply. */
    public function rev(): void
    {
        $org   = $this->requireOrg(isset($_GET['org']) ? (string) $_GET['org'] : '');
        $actor = $this->requireOrgMember($_GET, (int) $org['id']);
        $rev  = (new Workspace())->revForOrg((int) $org['id'], $this->moduleFrom($_GET, $org, $actor));
        $team = null;
        try { $team = (new \Models\User())->teamMark((int) $org['id']); } catch (\Throwable $e) { error_log('team mark: ' . $e->getMessage()); }   /* never the reason a change is not seen */
        Response::success(['rev' => $rev, 'team' => $team]);
    }

    public function save(): void
    {
        $input  = $this->input();
        $org    = $this->requireOrg((string) ($input['org'] ?? ''));
        $actor  = $this->requireOrgMember($input, (int) $org['id']);
        $module = $this->moduleFrom($input, $org, $actor);

        // Take the document from the raw body, object-shaped (see the note above).
        $doc = $this->documentFromBody();
        if ($doc === null) {
            Response::validationError(['doc' => ['A workspace document object is required.']]);
        }

        // base_rev absent means "I have no basis to compare" (first save after a
        // fresh load). Passing null skips the staleness check deliberately.
        $baseRev = array_key_exists('base_rev', $input) && $input['base_rev'] !== null
            ? (int) $input['base_rev']
            : null;

        /* ── A null base_rev may create, but it may not replace ──────────────
         * Skipping the staleness check is right for a write that has nothing to
         * be stale against: the first save for an organization's module, and
         * the sample-data seed, which means "throw this away and take mine".
         * Over a workspace that already holds work it is not a save, it is a
         * deletion of everyone else's — and that is exactly how it was used.
         *
         * A browser that could not READ the workspace (any workspace request
         * without an actor is refused above, and on a device that has never
         * opened the organization there was nobody to make it as) came up on an
         * empty document, and its first ordinary write posted that empty
         * document here with no base_rev. The whole program — the assessment
         * battery, the register, every answer — was replaced by someone who had
         * done nothing but log in. It was never one program's bug: none of this
         * is a module's code.
         *
         * So the intent has to be stated. `replace: true` is the seed saying it
         * means it (Store.commitSeed). Without it, a null base_rev over an
         * existing row is refused as stale, which sends the client down the
         * path it should have taken in the first place: read what is there,
         * merge, retry. Nothing local is lost — a 409 hands the document back
         * and Store.adoptDoc keeps every unsent edit.
         */
        $replace = !empty($input['replace']);

        $schemaVersion = isset($input['schema_version']) ? (int) $input['schema_version'] : 1;

        $workspace = new Workspace();
        $privacy   = $this->privacy($module, $actor);

        /* What this member sent is not necessarily what gets stored. The document
           they were served had everyone else's private sections removed and every
           roster PIN stripped, so posting it back whole would delete exactly the
           data the redaction was protecting. forWrite() re-grafts all of it from
           what is stored and keeps only this member's own entries from the body.
           It is also the authorization check: identity is resolved from the
           STORED document, so nothing in the request can claim another leader's
           section. See Core\DocPrivacy.

           Safe against a concurrent write for the same reason the whole-document
           path already is: base_rev. If somebody committed between this read and
           the UPDATE, save() refuses and the client merges and retries. */
        $stored = $workspace->findByOrg((int) $org['id'], $module);

        /* P-06 (24 Nov 2026): throwing away what everybody has done — Import state, the sample-data seed — is for an
           administrator. The buttons are hidden from anyone else; this is what makes it true. */
        if ($replace && $stored !== null && !$this->isAppAdmin() && (int) ($actor['is_admin'] ?? 0) !== 1) {
            Response::error('Only the organization administrator can replace this program’s work.', 403, ['reason' => 'forbidden']);
        }

        // The refusal the block above describes. Reported exactly like any other
        // stale write, because that is what it is — the client has no basis for
        // this write — and the client already knows how to answer one.
        if ($baseRev === null && !$replace && $stored !== null) {
            Response::send([
                'success' => false,
                'message' => 'This workspace already exists and your save named no revision to build on. Read it, merge and retry.',
                'stale'   => true,
                'data'    => [
                    'rev' => (int) $stored['rev'],
                    'doc' => $privacy->forRead(json_decode((string) $stored['doc'])),
                    // Who wrote what is being handed back. The client merges onto
                    // it and may have to tell this member that a value they saved
                    // was replaced — by a name, not by a guess at who happens to
                    // hold a lock just now (onRemoteOverwrite, js/app.js).
                    'updated_by' => $stored['updated_by'],
                ],
            ], 409);
        }

        $written = $privacy->forWrite(
            json_decode($doc),
            $stored !== null ? json_decode((string) $stored['doc']) : null
        );
        $doc    = $this->reencode($stored === null ? self::withAiDefaults($written, $module) : $written) ?? $doc;

        $newRev = $workspace->save((int) $org['id'], $doc, $baseRev, $actor['public_id'], $schemaVersion, $module);

        // Refused as stale: hand back the current state so the client can merge
        // its dirty records onto it rather than throwing the user's edit away.
        if ($newRev === null) {
            $current = $workspace->findByOrg((int) $org['id'], $module);
            Response::send([
                'success' => false,
                'message' => 'This workspace changed while you were editing. Merge and retry.',
                'stale'   => true,
                'data'    => [
                    'rev' => $current !== null ? (int) $current['rev'] : 0,
                    // Redacted like every other document this member receives —
                    // the client merges onto it, so an unfiltered copy here would
                    // hand back precisely what show() withholds.
                    'doc' => $current !== null
                        ? $privacy->forRead(json_decode((string) $current['doc']))
                        : null,
                    'updated_by' => $current !== null ? $current['updated_by'] : null,
                ],
            ], 409);
        }

        $this->projectAnswers($org, $module, json_decode($doc));

        Response::success(['rev' => $newRev, 'module' => $module]);
    }

    /**
     * Refresh the readable Q&A trail from a document we have just accepted.
     *
     * Best-effort: step_answers is a derived convenience, so a failure must
     * never fail the user's save — the document is already committed and the
     * next save re-projects anyway. A module with no question map yet
     * (config/questions-<module>.php) simply isn't projected; its document is
     * still stored and served in full.
     *
     * Shared by save() and patch() so the trail cannot go stale on one path and
     * not the other. The projector only reads, so the assoc cast here is safe.
     */
    private function projectAnswers(array $org, string $module, $doc): void
    {
        try {
            $map = $this->questionMapFor($module);
            if ($map === null || !is_object($doc)) {
                return;
            }
            (new StepAnswer())->replaceForOrg(
                (int) $org['id'],
                (new AnswerProjector($map))->project(json_decode(json_encode($doc), true) ?: []),
                $module
            );
        } catch (\Throwable $e) {
            error_log('step_answers projection failed for org ' . $org['id'] . ' module ' . $module . ': ' . $e->getMessage());
        }
    }

    /**
     * ── POST /workspace/patch ────────────────────────────────────────────
     * {org, module, actor_id, sections:{key:value,…}, removed:[key,…],
     *  schema_version} → { rev }
     *
     * Write only the parts the client changed. Everything it did not name is
     * left as it stands, whoever wrote it — so two members working on different
     * sections of the same program cannot undo each other, and neither has to
     * be told to merge. Same authorization and same module resolution as save();
     * the difference is only in what gets written.
     *
     * A patch is not refused as stale. Applying to whatever is stored NOW is the
     * whole point (see Workspace::patch), and the client's own three-way merge
     * still reconciles the case this cannot help with — two people editing the
     * SAME section — which is also the case section locks exist to prevent.
     */
    public function patch(): void
    {
        $input  = $this->input();
        $org    = $this->requireOrg((string) ($input['org'] ?? ''));
        $actor  = $this->requireOrgMember($input, (int) $org['id']);
        $module = $this->moduleFrom($input, $org, $actor);

        // Object-shaped, for the reason in the class note: assoc decoding turns
        // an empty object into an empty array and the app loses the section.
        $body = json_decode((string) file_get_contents('php://input'));
        $sections = (is_object($body) && isset($body->sections) && is_object($body->sections))
            ? $body->sections : null;
        if ($sections === null) {
            Response::validationError(['sections' => ['A sections object is required.']]);
        }

        $removed = [];
        if (is_object($body) && isset($body->removed) && is_array($body->removed)) {
            foreach ($body->removed as $key) {
                if (is_string($key)) {
                    $removed[] = $key;
                }
            }
        }

        /* List sections sent as the rows that changed (js/app.js recordDelta),
           section => { upsert: [rows with an id], remove: [ids] }. */
        $records = [];
        if (is_object($body) && isset($body->records) && is_object($body->records)) {
            foreach ($body->records as $key => $delta) {
                if (!is_string($key) || $key === '' || !is_object($delta) || isset($sections->$key)) {
                    continue;
                }
                /* An object section as the fields that changed (js/app.js fieldDelta, 18 Nov 2026):
                   { fields: { set: {field: value}, unset: [field] } }. */
                if (isset($delta->fields) && is_object($delta->fields)) {
                    $unset = [];
                    foreach ((isset($delta->fields->unset) && is_array($delta->fields->unset)) ? $delta->fields->unset : [] as $f) {
                        if (is_string($f) && $f !== '') {
                            $unset[] = $f;
                        }
                    }
                    $records[$key] = ['fields' => [
                        'set'   => (isset($delta->fields->set) && is_object($delta->fields->set)) ? $delta->fields->set : new \stdClass(),
                        'unset' => $unset,
                    ]];
                    continue;
                }
                /* Any other object section as the values that changed, however deep (js/app.js pathDelta, P-32):
                   { paths: [{ at: [key, …], v: value } | { at: [key, …], gone: 1 }] }. */
                if (isset($delta->paths) && is_array($delta->paths)) {
                    $records[$key] = ['paths' => self::pathsFrom($delta->paths)];
                    continue;
                }
                /* A list of ids as the ids added and removed (js/app.js memberDelta, P-08): { members: { add: [id], remove: [id] } }. */
                if (isset($delta->members) && is_object($delta->members)) {
                    $ids = static function ($v): array {
                        $v = is_array($v) ? $v : [];
                        foreach ($v as $x) { if (!is_int($x) && !is_string($x) && !is_float($x)) { Response::validationError(['records' => ['A list change could not be read.']]); } }
                        return array_values($v);
                    };
                    $records[$key] = ['members' => ['add' => $ids($delta->members->add ?? []), 'remove' => $ids($delta->members->remove ?? [])]];
                    continue;
                }
                /* A list whose rows have no id, by place (js/app.js rowDelta, P-37): { rows: { set: [{ i, paths }], add: [row] } }. */
                if (isset($delta->rows) && is_object($delta->rows)) {
                    $set = [];
                    foreach ((isset($delta->rows->set) && is_array($delta->rows->set)) ? $delta->rows->set : [] as $s) {
                        if (!is_object($s) || !isset($s->i) || !is_int($s->i) || $s->i < 0 || !isset($s->paths) || !is_array($s->paths)) {
                            Response::validationError(['records' => ['A changed row could not be read.']]);
                        }
                        $set[] = ['i' => $s->i, 'paths' => self::pathsFrom($s->paths)];
                    }
                    $add = (isset($delta->rows->add) && is_array($delta->rows->add)) ? $delta->rows->add : [];
                    if (array_filter($add, static fn($r): bool => !is_object($r)) !== []) {
                        Response::validationError(['records' => ['An added row could not be read.']]);
                    }
                    $records[$key] = ['rows' => ['set' => $set, 'add' => $add]];
                    continue;
                }
                $upsert = [];
                foreach ((isset($delta->upsert) && is_array($delta->upsert)) ? $delta->upsert : [] as $row) {
                    if (is_object($row) && isset($row->id) && is_scalar($row->id)) {
                        $upsert[] = $row;
                    }
                }
                $remove = [];
                foreach ((isset($delta->remove) && is_array($delta->remove)) ? $delta->remove : [] as $id) {
                    if (is_scalar($id)) {
                        $remove[] = (string) $id;
                    }
                }
                /* Rows that were already there, as the fields that changed: { id, set: {field: value}, unset: [field] }. */
                $patch = [];
                foreach ((isset($delta->patch) && is_array($delta->patch)) ? $delta->patch : [] as $p) {
                    if (!is_object($p) || !isset($p->id) || !is_scalar($p->id)) {
                        continue;
                    }
                    $unset = [];
                    foreach ((isset($p->unset) && is_array($p->unset)) ? $p->unset : [] as $f) {
                        if (is_string($f) && $f !== 'id') {
                            $unset[] = $f;
                        }
                    }
                    /* CU-01: values inside an object field, as paths laid over the row as stored (js/app.js recordDelta). */
                    $rowPaths = (isset($p->paths) && is_array($p->paths)) ? self::pathsFrom($p->paths) : [];
                    $rowPaths = array_values(array_filter($rowPaths, static fn(array $q): bool => ($q['at'][0] ?? '') !== 'id'));
                    $patch[] = ['id' => (string) $p->id, 'set' => (isset($p->set) && is_object($p->set)) ? $p->set : new \stdClass(), 'unset' => $unset, 'paths' => $rowPaths];
                }
                $records[$key] = ['upsert' => $upsert, 'patch' => $patch, 'remove' => $remove];
            }
        }

        $schemaVersion = isset($input['schema_version']) ? (int) $input['schema_version'] : 1;
        $privacy       = $this->privacy($module, $actor);
        $removed       = $privacy->removable($removed);   /* Sweep 4R item 3: nor deleted by anyone else */

        /* Passed IN rather than applied here, so the filter runs against the
           document the patch is actually landing on. patch() re-reads on
           contention, and a section rebuilt from a copy read earlier in this
           request would put that earlier copy back over whoever committed in
           between — the exact loss the patch endpoint exists to prevent. */
        $why = [];   /* sections the server would not take, with the reason the writer is told (E-04) */
        $result = (new Workspace())->patch(
            (int) $org['id'],
            $sections,
            $removed,
            $actor['public_id'],
            $schemaVersion,
            $module,
            static function (object $sections, ?object $stored) use ($privacy, $module, $records, &$why): object {
                /* Row deltas become whole lists here, against the document as stored at
                   this instant, so the privacy filter and everything after see what they
                   always saw. */
                $sections = self::withRecords($sections, $records, $stored);
                $out = $privacy->forPatch($sections, $stored);
                /* E-04 (3 Dec 2026): Executive Readiness's org chart never stores a reporting loop. Each page checks its
                   own copy, so two people who each set one of two roles to report to the other at the same moment both
                   passed and the loop was saved. Here, against the chart as stored at this instant, the second change
                   is refused: the stored chart stands and the writer is told why. */
                $why = [];
                if ($module === 'exec-readiness' && isset($out->orgChart) && is_array($out->orgChart) && self::chartHasLoop($out->orgChart)) {
                    if ($stored !== null && isset($stored->orgChart)) { $out->orgChart = json_decode((string) json_encode($stored->orgChart)); }
                    else { unset($out->orgChart); }
                    $why['orgChart'] = 'Not saved: that would create a reporting loop. A colleague changed a reporting line at the same moment; the chart is shown as it now stands.';
                }
                /* P-07 (4 Dec 2026): a Pipeline review decision stamped for a review that has since been closed (its page
                   had not yet heard of the close) is not laid over the new review: that item stays as stored, and the writer
                   is told. The close itself clears what is left of the old review without a word. */
                if ($module === 'pipeline' && isset($out->review) && is_object($out->review) && isset($out->review->items) && is_object($out->review->items)) {
                    $cycles = $out->reviewCycles ?? ($stored->reviewCycles ?? []);
                    $cur = isset($out->review->cycleNo) ? (int) $out->review->cycleNo : (is_array($cycles) ? count($cycles) : 0);
                    $storedNo = ($stored !== null && isset($stored->review->cycleNo)) ? (int) $stored->review->cycleNo : null;
                    $closing = isset($out->review->cycleNo) && $storedNo !== $cur;
                    $was = ($stored !== null && isset($stored->review->items) && is_object($stored->review->items)) ? $stored->review->items : new \stdClass();
                    $stale = static function ($it) use ($cur): bool { return is_object($it) && isset($it->cyc) && is_string($it->cyc) && (int) explode('@', $it->cyc)[0] !== $cur; };
                    foreach (get_object_vars($out->review->items) as $k => $it) {
                        if (!$stale($it)) { continue; }
                        if (isset($was->$k) && !$stale($was->$k) && !$closing) { $out->review->items->$k = json_decode((string) json_encode($was->$k)); } else { unset($out->review->items->$k); }
                        if (!$closing) { $why['review'] = 'Not saved: this review was closed by a colleague while you were deciding. The closed review is under Review History and a new review has started.'; }
                    }
                }
                return $stored === null ? self::withAiDefaults($out, $module) : $out;
            }
        );

        if ($result === null) {
            // Could not be applied even after retrying — hand back the current
            // state and let the client fall back to its whole-document path.
            $current = (new Workspace())->findByOrg((int) $org['id'], $module);
            Response::send([
                'success' => false,
                'message' => 'This workspace is being written to to heavily. Retry.',
                'stale'   => true,
                'data'    => [
                    'rev' => $current !== null ? (int) $current['rev'] : 0,
                    'doc' => $current !== null
                        ? $privacy->forRead(json_decode((string) $current['doc']))
                        : null,
                    'updated_by' => $current !== null ? $current['updated_by'] : null,
                ],
            ], 409);
        }

        $this->projectAnswers($org, $module, $result['doc']);
        $refused = $privacy->refused();
        $why = isset($why) && is_array($why) ? $why : [];
        if ($why !== []) { $refused = array_values(array_unique(array_merge($refused, array_keys($why)))); }
        Response::success(['rev' => $result['rev'], 'module' => $module] + ($refused !== [] ? ['refused' => $refused] : []) + ($why !== [] ? ['why' => $why] : []));
    }

    /** A role that reaches itself by following "reports to" (E-04). 'board' and '' end a chain. */
    private static function chartHasLoop(array $roles): bool
    {
        $parent = [];
        foreach ($roles as $r) {
            if (is_object($r) && isset($r->id) && is_scalar($r->id)) {
                $parent[(string) $r->id] = (isset($r->parentId) && is_scalar($r->parentId)) ? (string) $r->parentId : '';
            }
        }
        foreach (array_keys($parent) as $start) {
            $cur = $parent[$start]; $steps = 0;
            while ($cur !== '' && $cur !== 'board' && isset($parent[$cur]) && $steps++ <= count($parent)) {
                if ($cur === $start) { return true; }
                $cur = $parent[$cur];
            }
        }
        return false;
    }

    /**
     * ── Section locks ────────────────────────────────────────────────────
     *   GET  /workspace/locks?org=&module=&actor=   → { locks:[…], ttl }
     *   POST /workspace/locks/claim   {org, module, actor_id, sections:[…]}
     *   POST /workspace/locks/release {org, module, actor_id, sections:[…]|all}
     *
     * Who is editing which section, right now. The client has always had the
     * lock behaviour (Collab in js/app.js); what it lacked was somewhere shared
     * to keep the locks, so two people on two machines never saw each other's.
     * See api/sql/workspace-locks.sql.
     */
    public function locks(): void
    {
        $org    = $this->requireOrg(isset($_GET['org']) ? (string) $_GET['org'] : '');
        $actor  = $this->requireOrgMember($_GET, (int) $org['id']);
        $module = $this->moduleFrom($_GET, $org, $actor);
        $tab    = self::tabFrom($_GET);

        Response::success([
            'module' => $module,
            'ttl'    => WorkspaceLock::TTL_SECONDS,
            'locks'  => array_map(static function (array $row) use ($actor, $tab): array {
                return [
                    'section' => $row['section'],
                    'user'    => $row['user_public_id'],
                    'tab'     => (string) ($row['tab_id'] ?? ''),
                    'name'    => $row['user_name'],
                    'mine'    => $row['user_public_id'] === $actor['public_id'] && (string) ($row['tab_id'] ?? '') === $tab,   /* Sweep 4R item 4: this tab's */
                ];
            }, (new WorkspaceLock())->live((int) $org['id'], $module)),
        ]);
    }

    /** Claim (or heartbeat) sections for the caller. Reports the real holder of
     *  each, which is somebody else when the claim was refused. */
    public function claimLocks(): void
    {
        $input  = $this->input();
        $org    = $this->requireOrg((string) ($input['org'] ?? ''));
        $actor  = $this->requireOrgMember($input, (int) $org['id']);
        $module = $this->moduleFrom($input, $org, $actor);

        $model  = new WorkspaceLock();
        $name   = (string) ($actor['name'] ?? '');
        $result = [];
        foreach ($this->sectionList($input) as $section) {
            $holder = $model->claim((int) $org['id'], $module, $section, $actor['public_id'], $name, self::tabFrom($input));
            $result[] = [
                'section' => $section,
                'user'    => $holder['user_public_id'],
                'tab'     => $holder['tab_id'],
                'name'    => $holder['user_name'],
                'mine'    => $holder['mine'],
            ];
        }

        Response::success(['module' => $module, 'ttl' => WorkspaceLock::TTL_SECONDS, 'locks' => $result]);
    }

    /** Release named sections, or every section this member holds (`all`). */
    public function releaseLocks(): void
    {
        $input  = $this->input();
        $org    = $this->requireOrg((string) ($input['org'] ?? ''));
        $actor  = $this->requireOrgMember($input, (int) $org['id']);
        $module = $this->moduleFrom($input, $org, $actor);
        $model  = new WorkspaceLock();

        if (!empty($input['all'])) {
            $model->releaseAll((int) $org['id'], $module, $actor['public_id'], self::tabFrom($input));
        } else {
            foreach ($this->sectionList($input) as $section) {
                $model->release((int) $org['id'], $module, $section, $actor['public_id'], self::tabFrom($input));
            }
        }

        Response::success(['module' => $module]);
    }

    /** Sweep 4R item 4: the session (browser tab) a lock request comes from. A tab id is the client's own random
        token, so only its shape is checked; '' (an older client) is one tab per person, as before. */
    private static function tabFrom(array $src): string
    {
        $t = (string) ($src['tab'] ?? '');
        return preg_match('/^[A-Za-z0-9_-]{1,40}$/', $t) === 1 ? $t : '';
    }

    /** `sections` from a request body: strings only, deduplicated, bounded. */
    private function sectionList(array $input): array
    {
        $raw = $input['sections'] ?? [];
        if (is_string($raw)) {
            $raw = [$raw];
        }
        if (!is_array($raw)) {
            return [];
        }
        $out = [];
        foreach ($raw as $section) {
            if (!is_string($section)) {
                continue;
            }
            $section = trim($section);
            if ($section === '' || strlen($section) > 160 || isset($out[$section])) {
                continue;
            }
            $out[$section] = true;
            if (count($out) >= 100) {   // a person is not editing a hundred things
                break;
            }
        }
        return array_keys($out);
    }

    /**
     * The readable Q&A trail for reporting/export.
     *   GET /workspace/answers?org=<public_id>[&phase=1]
     */
    public function answers(): void
    {
        $org    = $this->requireOrg(isset($_GET['org']) ? (string) $_GET['org'] : '');
        $actor  = $this->requireOrgMember($_GET, (int) $org['id']);
        $module = $this->moduleFrom($_GET, $org, $actor);
        $model  = new StepAnswer();

        $phase = isset($_GET['phase']) ? (int) $_GET['phase'] : 0;
        $rows  = $phase >= 1 && $phase <= 5
            ? $model->forPhase((int) $org['id'], $phase, $module)
            : $model->forOrg((int) $org['id'], $module);

        Response::success(['module' => $module, 'answers' => $rows]);
    }

    /**
     * ── GET /workspace/history ───────────────────────────────────────────
     * {org, module, since?, actor?, limit?} → { entries: [ {rev, base_rev,
     *   actor, changed:{section:{before,after}}, at}, … ] }, newest first.
     *
     * Who changed what in this workspace, and when. `since` is a rev — which is
     * how a client that has just been handed a newer document asks what it has
     * just been handed and who did it, instead of guessing from a ledger it
     * keeps in memory (see api/sql/workspace-history.sql for what that guessing
     * cost). `actor` narrows it to one member's changes, which is the other
     * question worth asking: what did this person last do here.
     *
     * PRIVACY. Every row goes through the same Core\DocPrivacy filter as the
     * document itself, and it has to: the sections stored in a revision are the
     * document's own sections, so an unfiltered history would hand a member
     * exactly what show() withholds — another leader's private track, a roster
     * PIN — with a timestamp on it. The filter needs the whole document's shape
     * to know who the caller IS (it resolves their leader id through the
     * roster), so each side of a revision is grafted onto the CURRENT document
     * before filtering and taken back out afterwards.
     */
    public function history(): void
    {
        $org    = $this->requireOrg(isset($_GET['org']) ? (string) $_GET['org'] : '');
        $actor  = $this->requireOrgMember($_GET, (int) $org['id']);
        $module = $this->moduleFrom($_GET, $org, $actor);

        $since = (isset($_GET['since']) && $_GET['since'] !== '') ? (int) $_GET['since'] : null;
        $who   = isset($_GET['actor_id']) ? (string) $_GET['actor_id'] : '';
        $limit = isset($_GET['limit']) ? (int) $_GET['limit'] : 50;

        $rows    = (new WorkspaceRevision())->forOrg((int) $org['id'], $module, $since, $who, $limit);
        $stored  = (new Workspace())->findByOrg((int) $org['id'], $module);
        $current = $stored !== null ? json_decode((string) $stored['doc']) : null;
        $privacy = $this->privacy($module, $actor);

        $entries = [];
        foreach ($rows as $row) {
            $changed = json_decode((string) $row['changed']);
            if (!is_object($changed)) {
                continue;
            }
            $entries[] = [
                'rev'      => (int) $row['rev'],
                'base_rev' => (int) $row['base_rev'],
                'actor'    => $row['actor_public_id'],
                'changed'  => $this->filterChanged($privacy, $changed, $current),
                'at'       => $row['updated_at'],
                'started'  => $row['created_at'],
            ];
        }

        Response::success(['module' => $module, 'rev' => $stored !== null ? (int) $stored['rev'] : 0, 'entries' => $entries]);
    }

    /**
     * One revision's {section: {before, after}}, filtered per member.
     *
     * DocPrivacy reads whole documents — it has to, because working out which
     * entries are the caller's own means finding them in the roster first. A
     * revision holds only the sections that moved, so each side is grafted onto
     * the current document, filtered there, and the sections lifted back out:
     * the filter sees the shape it expects and the answer is still only about
     * this revision. A section the filter removed entirely comes back as null,
     * which is the honest report — something changed here that is not yours to
     * read — rather than a hole the reader cannot see.
     */
    private function filterChanged(DocPrivacy $privacy, object $changed, ?object $current): object
    {
        $out = new \stdClass();
        foreach ($changed as $key => $pair) {
            $side = new \stdClass();
            foreach (['before', 'after'] as $which) {
                $value = is_object($pair) && property_exists($pair, $which) ? $pair->$which : null;
                if ($value === null) {
                    $side->$which = null;
                    continue;
                }
                $host = $current !== null ? json_decode(json_encode($current)) : new \stdClass();
                if (!is_object($host)) {
                    $host = new \stdClass();
                }
                $host->$key = $value;
                $seen = $privacy->forRead($host);
                $side->$which = (is_object($seen) && property_exists($seen, $key)) ? $seen->$key : null;
            }
            $out->$key = $side;
        }
        return $out;
    }

    /**
     * The question map used to project this module's readable Q&A trail, or
     * null when the module has none yet. The Pipeline's lives in
     * config/questions.php; every other module in config/questions-<id>.php.
     */
    private function questionMapFor(string $module): ?array
    {
        $map = config($module === $this->defaultModule() ? 'questions' : 'questions-' . $module);
        return is_array($map) && $map !== [] ? $map : null;
    }

    /**
     * The request body's `doc`, re-encoded as JSON text with its object/array
     * shapes intact — ready to store verbatim.
     *
     * Decoded WITHOUT assoc so {} stays {} (see the class note). We hand the
     * model text rather than a structure so nothing downstream can re-shape the
     * document by accident: what the browser sent is exactly what is stored.
     *
     * @return string|null JSON text, or null when the body carries no document.
     */
    private function documentFromBody(): ?string
    {
        $raw = file_get_contents('php://input');
        if ($raw === false || $raw === '') {
            return null;
        }

        $body = json_decode($raw);
        if (!is_object($body) || !isset($body->doc) || !is_object($body->doc)) {
            return null;
        }

        $json = json_encode($body->doc, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        return $json === false ? null : $json;
    }

    /**
     * A document object back to the JSON TEXT the model stores.
     *
     * Same flags as documentFromBody() so a document that goes through the
     * privacy filter is byte-identical to one that did not need to, and null on
     * an encode failure so the caller can keep what it already had rather than
     * store nothing.
     */
    private function reencode(object $doc): ?string
    {
        $json = json_encode($doc, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        return $json === false ? null : $json;
    }

    /** The programs whose workspace carries the AI Guide and Voice switches (js/features/coach.js, aiSwitchesApply). */
    private const AI_SWITCH_MODULES = ['pipeline', 'exec-readiness', 'ai-governance', 'ai-architecture', 'ai-culture', 'workforce-readiness'];   /* AI-Ready Culture: 10 Nov 2026 */

    /**
     * A program's FIRST document starts with the AI Guide and Voice on (29 Oct 2026), whatever the first write sent.
     * The browser's first save is often a patch of only the sections that differ from its empty document — and since
     * the empty document has both on, `settings` was left out, and a document without it reads as both off.
     */
    /**
     * Lay row deltas over the lists as stored (live test 13 Nov 2026, F-01).
     *
     * A list is one section, so a patch that sent the whole list also sent the
     * sender's stale copy of every row they had not touched, and the second of
     * two people editing different rows erased the first one's save. A delta
     * names only the rows the sender changed: those replace their stored rows
     * in place, removed ids go, rows new to the list are added at the end, and
     * every row nobody here touched stays exactly as stored. The same rules as
     * the client's mergeRows / applyRecordDelta (js/app.js); keep them alike.
     *
     * @param array<string, array{upsert: array<int, object>, patch?: array<int, array{id: string, set: object, unset: array<int, string>}>, remove: array<int, string>}> $records
     */
    private static function withRecords(object $sections, array $records, ?object $stored): object
    {
        if ($records === []) {
            return $sections;
        }
        $out = clone $sections;
        foreach ($records as $key => $delta) {
            /* An object section's fields land one by one on the section as stored now, so two people editing
               different fields of it both keep theirs (18 Nov 2026). */
            if (isset($delta['fields'])) {
                $obj = ($stored !== null && isset($stored->$key) && is_object($stored->$key)) ? clone $stored->$key : new \stdClass();
                foreach ($delta['fields']['set'] as $field => $value) {
                    $obj->$field = $value;
                }
                foreach ($delta['fields']['unset'] as $field) {
                    unset($obj->$field);
                }
                $out->$key = $obj;
                continue;
            }
            /* An object section's values, each laid on it as stored now (P-32). */
            if (isset($delta['paths'])) {
                $out->$key = self::withPaths(($stored !== null && isset($stored->$key) && is_object($stored->$key)) ? $stored->$key : new \stdClass(), $delta['paths']);
                continue;
            }
            /* A list of ids: those removed go, those added join the end unless already there (P-08). */
            if (isset($delta['members'])) {
                $list = ($stored !== null && isset($stored->$key) && is_array($stored->$key)) ? $stored->$key : [];
                $list = array_values(array_filter($list, static fn($x): bool => !in_array($x, $delta['members']['remove'], true)));
                foreach ($delta['members']['add'] as $x) { if (!in_array($x, $list, true)) { $list[] = $x; } }
                $out->$key = $list;
                continue;
            }
            /* A list without ids: the rows named change where they stand, and the rest are added at the end (P-37). */
            if (isset($delta['rows'])) {
                $rows = ($stored !== null && isset($stored->$key) && is_array($stored->$key)) ? $stored->$key : [];
                foreach ($delta['rows']['set'] as $s) {
                    if (isset($rows[$s['i']]) && is_object($rows[$s['i']])) {
                        $rows[$s['i']] = self::withPaths($rows[$s['i']], $s['paths']);
                    }
                }
                $out->$key = array_merge($rows, $delta['rows']['add']);
                continue;
            }
            $list   = ($stored !== null && isset($stored->$key) && is_array($stored->$key)) ? $stored->$key : [];
            $remove = array_fill_keys($delta['remove'], true);
            $upsert = [];
            foreach ($delta['upsert'] as $row) {
                $upsert[(string) $row->id] = $row;
            }
            /* Field patches (F-12, 13 Nov 2026): a row that was already there changes field by field, so two
               people editing different fields of one record both land. A patch for a row no longer stored
               (someone removed it) is dropped — never a half row. */
            $patch = [];
            foreach ($delta['patch'] ?? [] as $p) {
                $patch[$p['id']] = $p;
            }
            $merged = [];
            foreach ($list as $row) {
                $id = (is_object($row) && isset($row->id) && is_scalar($row->id)) ? (string) $row->id : null;
                if ($id !== null && isset($remove[$id])) {
                    continue;
                }
                if ($id !== null && array_key_exists($id, $upsert)) {
                    $merged[] = $upsert[$id];
                    unset($upsert[$id]);
                    continue;
                }
                if ($id !== null && array_key_exists($id, $patch)) {
                    $next = clone $row;
                    foreach ($patch[$id]['set'] as $field => $value) {
                        if ($field !== 'id') {
                            $next->$field = $value;
                        }
                    }
                    foreach ($patch[$id]['unset'] as $field) {
                        unset($next->$field);
                    }
                    if (!empty($patch[$id]['paths'])) {
                        $next = self::withPaths($next, $patch[$id]['paths']);   /* CU-01 */
                    }
                    $merged[] = $next;
                    continue;
                }
                $merged[] = $row;
            }
            foreach ($upsert as $row) {
                $merged[] = $row;
            }
            $out->$key = $merged;
        }
        return $out;
    }

    /** The changed values a request names, checked. Taking only the good ones would store half of what they wrote and say it was saved. */
    private static function pathsFrom(array $sent): array
    {
        $paths = [];
        foreach ($sent as $p) {
            $at  = is_object($p) && isset($p->at) && is_array($p->at) ? $p->at : [];
            $bad = array_filter($at, static fn($k): bool => !is_string($k) || $k === '' || $k[0] === "\0");
            if ($at === [] || count($at) > 12 || $bad !== [] || (empty($p->gone) && !property_exists($p, 'v'))) {
                Response::validationError(['records' => ['A changed value could not be read.']]);
            }
            $paths[] = ['at' => array_values($at), 'gone' => !empty($p->gone), 'v' => $p->v ?? null];
        }
        return $paths;
    }

    /** Values laid over an object as stored, however deep. The copy is deep: what is inside is written. */
    private static function withPaths(object $stored, array $paths): object
    {
        $obj = json_decode((string) json_encode($stored));
        foreach ($paths as $p) {
            self::layPath($obj, $p['at'], $p);
        }
        return $obj;
    }

    /** One value laid at a path. A segment "\x01<id>" steps into the row of a list with that id (js/app.js pathDelta,
     *  P-09): set replaces the row or adds it at the end, gone removes it, and a path into a row someone has removed
     *  is dropped. Everything else as before: a missing object on the way is made, unless the path removes. */
    private static function layPath(&$node, array $at, array $p): void
    {
        $k = array_shift($at);
        $isRow = is_string($k) && $k !== '' && $k[0] === "\x01";
        if ($at === []) {
            if ($isRow) {
                if (!is_array($node)) { return; }
                $j = self::rowIndex($node, substr($k, 1));
                if ($p['gone']) { if ($j >= 0) { array_splice($node, $j, 1); } }
                elseif ($j >= 0) { $node[$j] = $p['v']; }
                else { $node[] = $p['v']; }
                return;
            }
            if (!is_object($node)) { return; }
            if ($p['gone']) { unset($node->{$k}); } else { $node->{$k} = $p['v']; }
            return;
        }
        if ($isRow) {
            if (!is_array($node)) { return; }
            $j = self::rowIndex($node, substr($k, 1));
            if ($j < 0) { return; }
            self::layPath($node[$j], $at, $p);
            return;
        }
        if (!is_object($node)) { return; }
        $rowNext = is_string($at[0]) && $at[0] !== '' && $at[0][0] === "\x01";
        if (!isset($node->{$k}) || ($rowNext ? !is_array($node->{$k}) : !is_object($node->{$k}))) {
            if ($p['gone']) { return; }
            if ($rowNext) {
                /* AR-04: a row set into a list that is not there yet starts the list; anything deeper into a missing row is dropped */
                if (count($at) !== 1 || isset($node->{$k})) { return; }
                $node->{$k} = [];
            } else {
                $node->{$k} = new \stdClass();
            }
        }
        self::layPath($node->{$k}, $at, $p);
    }

    private static function rowIndex(array $list, string $id): int
    {
        foreach (array_values($list) as $j => $r) {
            if (is_object($r) && isset($r->id) && (is_string($r->id) || is_int($r->id) || is_float($r->id)) && (string) $r->id === $id) { return $j; }
        }
        return -1;
    }

    private static function withAiDefaults(object $doc, string $module): object
    {
        if (in_array($module, self::AI_SWITCH_MODULES, true) && !(isset($doc->settings) && is_object($doc->settings))) {
            $doc->settings = (object) ['aiGuide' => true, 'voice' => true];
        }
        return $doc;
    }

    /** Resolve the org by public id or 404. */
    private function requireOrg(string $orgPublicId): array
    {
        $org = (new Organization())->findByPublicId(trim($orgPublicId));
        if ($org === null) {
            Response::error('Organization not found.', 404, ['reason' => 'no-org']);
        }
        return $org;
    }
}
