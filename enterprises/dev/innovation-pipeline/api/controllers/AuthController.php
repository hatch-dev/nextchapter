<?php
namespace Controllers;

use Core\Controller;
use Core\Password;
use Core\Response;
use Core\Session;
use Core\SignInGuard;
use Models\Organization;
use Models\User;

/**
 * Sign-in with a username and a password (Directive 2 Oct 2026, Parts 5 and 6; live 6 Oct 2026).
 *
 * The username is the whole identity: usernames are unique across the installation
 * (uq_user_username — and 5.11), so resolving one is a lookup, not a search; if two rows ever
 * come back (a database written before the unique index) it refuses rather than choosing.
 *
 * A correct password starts a server session (Core\Session): an HttpOnly, SameSite=Strict
 * cookie — the browser keeps no password and no id that signs anybody in. The answer names the
 * organization and the member by public id, as before, plus mustChange: a temporary password,
 * or a stored one (an old PIN) that breaks the rule (6.1.15), must be replaced before anything
 * else (6.1.6).
 *
 * Refusals (6.2): 'no-user' and 'bad-password' are worded alike (A.5.3) so the screen cannot tell
 * which usernames exist; 'no-credential' (A.5.12); 'locked' after 5 failures in 15 minutes (A.5.4).
 */
class AuthController extends Controller
{
    /** POST /session {username, password, remember} */
    public function login(): void
    {
        $in       = $this->input();
        /* Sweep 4R item 1: the username only, ignoring capitals and every space; a full name is refused like any mismatch ('no-user', A.5.3) */
        $username = mb_strtolower((string) preg_replace('/\s+/u', '', (string) ($in['username'] ?? '')), 'UTF-8');
        /* A page loaded before this change still sends `pin`: it is the same field, and an old PIN
           signs in once (with mustChange). */
        $password = (string) ($in['password'] ?? ($in['pin'] ?? ''));
        $remember = !empty($in['remember']);

        if ($username === '' || mb_strlen($username) > 60) {
            Response::error('That username and password do not match.', 401, ['reason' => 'no-user']);
        }
        $wait = SignInGuard::lockedFor($username);
        if ($wait > 0) {
            Response::error('Too many attempts. Try again in 15 minutes.', 401, ['reason' => 'locked', 'retryAfterMinutes' => $wait]);
        }

        $matches = (new User())->findAllByUsername($username);
        $org = count($matches) === 1 ? (new Organization())->findById((int) $matches[0]['organization_id']) : null;
        if ($org === null) {
            SignInGuard::log('sign-in refused', $username);
            $this->refuse($username, 'no-user');
        }
        $user = $matches[0];
        if ($user['pin_hash'] === null || $user['pin_hash'] === '') {
            SignInGuard::log('sign-in refused: no credential', $username);
            Response::error('This person has no sign-in yet. Ask your administrator to set a password.', 401, ['reason' => 'no-credential']);
        }
        if (!Password::verify($password, (string) $user['pin_hash'])) {
            SignInGuard::log('sign-in refused', $username);
            $this->refuse($username, 'bad-password');
        }

        SignInGuard::succeeded($username);
        $mustChange = (int) $user['must_change'] === 1 || Password::problem($password) !== '';
        Session::start('member', (string) $user['public_id'], $remember, $mustChange);
        SignInGuard::log('sign-in', $username);
        Response::success($this->answer($org, $user, $mustChange));
    }

    /** GET /session — whether this browser is signed in, and as whom. */
    public function current(): void
    {
        $s = Session::current();
        if ($s === null) {
            Response::success(['ok' => false]);
        }
        if ($s['kind'] === 'admin') {
            $a = (new \Models\AdminCredential())->get();
            Response::success(['ok' => true, 'admin' => true, 'mustChange' => (int) $s['must_change'] === 1, 'username' => (string) ($a['username'] ?? 'admin')]);
        }
        $users = new User();
        $user  = $users->findByPublicId((string) $s['user_public_id']);
        $org   = $user !== null ? (new Organization())->findById((int) $user['organization_id']) : null;
        if ($user === null || $org === null) {
            Session::end();
            Response::success(['ok' => false]);
        }
        Response::success($this->answer($org, $user, (int) $s['must_change'] === 1));
    }

    /** POST /sign-out */
    public function signOut(): void
    {
        $s = Session::current();
        if ($s !== null) {
            $who = $s['kind'] === 'admin' ? (string) ((new \Models\AdminCredential())->get()['username'] ?? 'admin') : (string) (((new User())->findByPublicId((string) $s['user_public_id']) ?? [])['username'] ?? '');
            SignInGuard::log('sign-out', $who);
        }
        Session::end();
        Response::success(['ok' => true]);
    }

    /** POST /password {current, next} — a member replaces their own password (Change password; Choose a new password). */
    public function changePassword(): void
    {
        $in   = $this->input();
        $user = $this->sessionUser(true);
        if ($user === null) {
            Response::error('You must be signed in.', 401, ['reason' => 'signed-out']);
        }
        $users = new User();
        $cred  = $users->credentials((string) $user['public_id']);
        $current = (string) ($in['current'] ?? '');
        $next    = (string) ($in['next'] ?? '');
        if (!Password::verify($current, (string) ($cred['pin_hash'] ?? ''))) {
            Response::error('Your current password is not correct.', 403, ['reason' => 'bad-current']);
        }
        if ($next === $current) {
            Response::error('Choose a password different from your current one.', 422, ['reason' => 'same']);
        }
        $problem = Password::problem($next);
        if ($problem !== '') {
            Response::error($problem === 'common' ? 'That password is too common. Choose another.' : 'That password does not meet the rule.', 422, ['reason' => $problem]);
        }
        $users->setPassword((string) $user['public_id'], Password::hash($next), false);
        Session::clearMustChange();
        Session::endOthers((string) $user['public_id']);   /* 6.1.3: changing a password ends the person's other sessions */
        SignInGuard::log('password changed', (string) $user['username']);
        Response::success(['ok' => true]);
    }

    /* ── "Forgot password?" (2 Dec 2026) ─────────────────────────────────────────────────────────────────
       A member gives the email address on their account and is sent a one-time link (Models\PasswordReset,
       Core\PasswordResetMail) that opens "Choose a new password" on the program they asked from.

       The answer says plainly when the address cannot be used HERE (user's ruling, 2 Dec 2026), so a person
       is not left waiting for mail that will never come:
         no-account     no account uses this address (sample people, is_seed, count as none)
         no-access      the account cannot open the program whose door this is (Access::forUser, or the
                        other role space); the program is named
         no-credential  the account has no password yet, which stays the administrator's to set
       That does tell a visitor which addresses have accounts, unlike sign-in (A.5.3). The per-address limit
       is what slows anyone trying addresses: 10 requests per internet address per 15 minutes, refusals
       included. An account is sent at most 3 links per 15 minutes; past that the reply is still "sent", and
       nothing more is. The reply goes out before the mail is sent, so the screen never waits on the mail server. */

    private const RESET_ASKED = 'password reset asked';
    private const RESET_PER_IP = 10;

    /** POST /password/forgot {email, module} */
    public function forgotPassword(): void
    {
        $in     = $this->input();
        $email  = trim((string) ($in['email'] ?? ''));
        $module = trim((string) ($in['module'] ?? ''));
        if ($email === '' || mb_strlen($email) > 150 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::error('Enter a valid email address.', 422, ['reason' => 'bad-email']);
        }
        if (SignInGuard::recentFromIp(self::RESET_ASKED) >= self::RESET_PER_IP) {
            Response::error('Too many requests. Try again in 15 minutes.', 429, ['reason' => 'locked', 'retryAfterMinutes' => SignInGuard::MINUTES]);
        }

        $matches = (new User())->findAllByEmail($email);
        $user = count($matches) === 1 ? $matches[0] : null;
        $org  = $user !== null ? (new Organization())->findById((int) $user['organization_id']) : null;
        if ($org === null) $user = null;
        /* Logged before any refusal: the per-address limit counts every attempt, not only the ones that matched. */
        SignInGuard::log(self::RESET_ASKED, $user !== null ? (string) $user['username'] : '');

        if ($user === null) {
            Response::error('No account uses this email address.', 422, ['reason' => 'no-account']);
        }
        $door = \Core\Catalogue::module($module);
        if ($door !== null && !$this->canOpen($user, $org, $module, $door)) {
            Response::error('This email address does not have access to ' . ($door['name'] ?? 'this program') . '.', 422, ['reason' => 'no-access']);
        }
        if ((string) ($user['pin_hash'] ?? '') === '') {
            Response::error('This account has no sign-in yet. Ask your administrator to set a password.', 422, ['reason' => 'no-credential']);
        }

        $this->respondThenContinue(['ok' => true]);

        try {
            $resets = new \Models\PasswordReset();
            if ($resets->recentFor((string) $user['public_id']) >= \Models\PasswordReset::PER_ACCOUNT) {
                SignInGuard::log('password reset not sent: limit', (string) $user['username']);
                return;
            }
            $moduleId = $this->resetModule($module, (string) ($org['account_type'] ?? 'enterprise'));
            $token  = $resets->issue((string) $user['public_id'], $moduleId, SignInGuard::ip());
            $url    = rtrim(\Core\Catalogue::moduleUrl((string) $moduleId), '/') . '/reset?token=' . $token;
            $status = \Core\PasswordResetMail::send($user, $org, $url);
            SignInGuard::log($status === 'sent' ? 'password reset sent' : 'password reset ' . $status, (string) $user['username']);
        } catch (\Throwable $e) {
            error_log('password reset could not be sent: ' . $e->getMessage());
        }
    }

    /** POST /password/reset/check {token} — whether a link still works, so the screen can say so before anything is typed. */
    public function checkReset(): void
    {
        $in = $this->input();
        $row = (new \Models\PasswordReset())->usable((string) ($in['token'] ?? ''));
        Response::success(['ok' => true, 'valid' => $row !== null]);
    }

    /** POST /password/reset {token, password} — choose a new password with a link from the email. */
    public function resetPassword(): void
    {
        $in     = $this->input();
        $token  = (string) ($in['token'] ?? '');
        $next   = (string) ($in['password'] ?? '');
        $resets = new \Models\PasswordReset();
        $row    = $resets->usable($token);
        if ($row === null) {
            Response::error('This link has expired or has already been used. Ask for a new one.', 410, ['reason' => 'expired']);
        }
        $problem = Password::problem($next);
        if ($problem !== '') {
            Response::error($problem === 'common' ? 'That password is too common. Choose another.' : 'That password does not meet the rule.', 422, ['reason' => $problem]);
        }
        $users = new User();
        $user  = $users->findByPublicId((string) $row['user_public_id']);
        if ($user === null || !$resets->claim($token)) {
            Response::error('This link has expired or has already been used. Ask for a new one.', 410, ['reason' => 'expired']);
        }
        $pid = (string) $user['public_id'];
        $users->setPassword($pid, Password::hash($next), false);
        $resets->spendAllFor($pid);                          /* any other link they were sent stops working */
        Session::endAllFor($pid);                            /* 6.1.3: a new password ends every session */
        SignInGuard::succeeded((string) $user['username']);  /* a lockout from the forgotten password is over */
        SignInGuard::log('password reset', (string) $user['username']);
        Response::success(['ok' => true, 'username' => (string) $user['username']]);
    }

    /** Whether this member may open the program whose door they asked from: its role space, then their access. */
    private function canOpen(array $user, array $org, string $moduleId, array $door): bool
    {
        if (($door['role_key'] ?? '') !== (string) ($org['account_type'] ?? 'enterprise')) return false;
        $mine = (new \Models\Access())->forUser((string) $user['public_id'], (int) $user['organization_id']);
        return in_array($moduleId, $mine, true);
    }

    /**
     * The program the link should open: the one asked from, when it belongs to this person's role space;
     * otherwise the first live program of that space. A Leaders door must never send an Enterprise member's
     * link to itself, or the other way round.
     */
    private function resetModule(string $asked, string $role): ?string
    {
        $m = \Core\Catalogue::module($asked);
        if ($m !== null && ($m['role_key'] ?? '') === $role) return $asked;
        $entries = \Core\Catalogue::modules(\Core\Catalogue::modulesForRole($role));
        foreach ($entries as $e) {
            if (($e['status'] ?? '') === 'live') return (string) $e['id'];
        }
        return $entries !== [] ? (string) $entries[0]['id'] : null;
    }

    /**
     * Send the reply now and keep working after it: the link is made and the mail sent AFTER "sent" reaches the
     * screen, so the person never waits on the mail server.
     */
    private function respondThenContinue(array $data): void
    {
        ignore_user_abort(true);
        $body = (string) json_encode(['success' => true, 'data' => $data], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        http_response_code(200);
        header('Content-Type: application/json; charset=utf-8');
        header('Content-Length: ' . strlen($body));
        header('Connection: close');
        echo $body;
        if (function_exists('fastcgi_finish_request')) { fastcgi_finish_request(); return; }
        while (ob_get_level() > 0) ob_end_flush();
        flush();
    }

    private function refuse(string $username, string $reason): void
    {
        if (SignInGuard::failed($username)) {
            Response::error('Too many attempts. Try again in 15 minutes.', 401, ['reason' => 'locked', 'retryAfterMinutes' => SignInGuard::MINUTES]);
        }
        Response::error('That username and password do not match.', 401, ['reason' => $reason]);
    }

    private function answer(array $org, array $user, bool $mustChange): array
    {
        return [
            'ok'         => true,
            'orgId'      => $org['public_id'],
            'userId'     => $user['public_id'],
            'mustChange' => $mustChange,
            'user' => [
                'id'       => $user['public_id'],
                'name'     => $user['name'],
                'username' => $user['username'],
                'role'     => $user['role'],
                'is_admin' => (bool) $user['is_admin'],
            ],
            'organization' => [
                'id'           => $org['public_id'],
                'name'         => $org['name'],
                'account_type' => $org['account_type'] ?? 'enterprise',
            ],
        ];
    }
}
