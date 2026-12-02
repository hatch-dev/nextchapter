<?php
namespace Core;

use Models\MailOutbox;

/**
 * The message a member gets when an administrator presses "Reset password"
 * (2 Dec 2026). It carries the new temporary password and the sign-in address
 * of every program they can open.
 *
 * Same rules as Core\MemberInvite: the password is in the SENT message only.
 * The outbox copy has it withheld (a readable password may never be stored,
 * Directive 2 Oct 2026, 6.1.1), so the stored copy is useless to resend: a
 * failed send is marked NOT retryable, and with no mail server the row is
 * cancelled rather than left queued for MailRetry. The administrator is told
 * either way and still has the password on screen to pass on by hand.
 */
final class TemporaryPasswordMail
{
    private const WITHHELD = 'Sent in the email only; not kept on the server.';

    /** @return string status: sent | no-address | no-transport | send-failed | queue-failed */
    public static function send(array $user, array $org, array $modules, string $temporary, string $resetBy = ''): string
    {
        $email = trim((string) ($user['email'] ?? ''));
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) return 'no-address';
        $name    = trim((string) ($user['name'] ?? ''));
        $subject = 'Your new temporary password for ' . Catalogue::suiteName();

        $outbox = new MailOutbox();
        try {
            $mailId = $outbox->queue([
                'kind'            => 'temporary-password',
                'to_email'        => $email,
                'to_name'         => $name,
                'subject'         => $subject,
                'body_html'       => self::html($user, $org, $modules, '', $resetBy),
                'body_text'       => self::text($user, $org, $modules, '', $resetBy),
                'organization_id' => $org['id'] ?? null,
                'user_public_id'  => $user['public_id'] ?? null,
            ]);
        } catch (\Throwable $e) {
            error_log('temporary password mail could not be queued: ' . $e->getMessage());
            return 'queue-failed';
        }

        if (!Mailer::configured()) {
            $outbox->markCancelled($mailId, 'Not sent: no mail server is configured.');
            return 'no-transport';
        }
        $result = (new Mailer())->send($email, $name, $subject,
            self::html($user, $org, $modules, $temporary, $resetBy),
            self::text($user, $org, $modules, $temporary, $resetBy));
        if (!empty($result['ok'])) {
            $outbox->markSent($mailId);
            return 'sent';
        }
        $outbox->markFailed($mailId, (string) ($result['error'] ?? 'unknown'), false);
        return 'send-failed';
    }

    private static function loginUrl(string $id): string
    {
        return rtrim(Catalogue::moduleUrl($id), '/') . '/login';
    }

    /** [name, url] for each program they can open; the suite's sign-in when none. */
    private static function doors(array $modules): array
    {
        $out = [];
        foreach (Catalogue::modules($modules) as $m) {
            $out[] = [(string) $m['name'], self::loginUrl((string) $m['id'])];
        }
        if ($out === []) $out[] = [Catalogue::suiteName(), Catalogue::loginUrl($modules)];
        return $out;
    }

    private static function intro(array $user, array $org, string $resetBy): array
    {
        $first = trim(explode(' ', trim((string) ($user['name'] ?? '')))[0] ?? '');
        $who   = $resetBy !== '' ? $resetBy : 'Your administrator';
        return [$first, $who, (string) ($org['name'] ?? '')];
    }

    /** $temporary '' = the stored copy, with the password withheld. */
    private static function html(array $user, array $org, array $modules, string $temporary, string $resetBy): string
    {
        $e = static fn($v) => htmlspecialchars((string) $v, ENT_QUOTES, 'UTF-8');
        [$first, $who, $orgName] = self::intro($user, $org, $resetBy);

        $doors = '';
        foreach (self::doors($modules) as [$name, $url]) {
            $doors .= '<div style="margin:0 0 10px">' .
                '<div style="font-size:14px;font-weight:600;color:#1c1a17">' . $e($name) . '</div>' .
                '<a href="' . $e($url) . '" style="color:' . MailLayout::GOLD . ';font-size:13px;text-decoration:none;word-break:break-all">' . $e($url) . '</a>' .
              '</div>';
        }

        $pw = $temporary !== ''
            ? '<code style="font-size:15px;color:#1c1a17">' . $e($temporary) . '</code>'
            : '<span style="color:' . MailLayout::FAINT . '">' . $e(self::WITHHELD) . '</span>';

        return MailLayout::page(
            '<div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:' . MailLayout::GOLD . '">' . $e(Catalogue::suiteName()) . '</div>' .
            '<h1 style="font-size:24px;line-height:1.3;margin:10px 0 6px;color:#1c1a17">Your password has been reset</h1>' .
            '<p style="font-size:15px;line-height:1.6;color:#413d36;margin:0 0 20px">' .
              ($first !== '' ? 'Hello ' . $e($first) . ', ' : '') . $e($who) . ' has reset your password' .
              ($orgName !== '' ? ' for <strong>' . $e($orgName) . '</strong>' : '') . '. Your old password no longer works.' .
            '</p>' .
            MailLayout::box(
              MailLayout::field('Username', '<code style="font-size:15px;color:#1c1a17">' . $e($user['username'] ?? '') . '</code>') .
              MailLayout::field('Temporary password', $pw), MailLayout::PANEL, MailLayout::BORDER, 16) .
            '<p style="font-size:13px;line-height:1.6;color:#413d36;margin:0 0 22px">' .
              'This password works only once: you choose your own the first time you sign in with it. ' .
              'The same username and password open every program on your account.' .
            '</p>' .
            '<h2 style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:' . MailLayout::FAINT . ';' .
                'border-bottom:1px solid ' . MailLayout::BORDER . ';padding-bottom:8px;margin:0 0 14px">Sign in</h2>' .
            $doors .
            MailLayout::rule(16, MailLayout::BORDER) .
            '<p style="font-size:12.5px;line-height:1.6;color:' . MailLayout::FAINT . ';margin:0">' .
              'Email is not a private channel, so sign in soon and keep this message to yourself. ' .
              'If you did not expect this, contact your administrator.' .
            '</p>', 560, '32px');
    }

    private static function text(array $user, array $org, array $modules, string $temporary, string $resetBy): string
    {
        [$first, $who, $orgName] = self::intro($user, $org, $resetBy);
        $suite = Catalogue::suiteName();
        $lines = [
            $suite,
            str_repeat('=', strlen($suite)),
            '',
            ($first !== '' ? 'Hello ' . $first . ', ' : '') . $who . ' has reset your password'
              . ($orgName !== '' ? ' for ' . $orgName : '') . '. Your old password no longer works.',
            '',
            '  Username:            ' . (string) ($user['username'] ?? ''),
            '  Temporary password:  ' . ($temporary !== '' ? $temporary : self::WITHHELD),
            '',
            'This password works only once: you choose your own the first time you sign in',
            'with it. The same username and password open every program on your account.',
            '',
            'SIGN IN',
        ];
        foreach (self::doors($modules) as [$name, $url]) {
            $lines[] = '  * ' . $name;
            $lines[] = '    ' . $url;
        }
        array_push($lines, '',
            'Email is not a private channel, so sign in soon and keep this message to yourself.',
            'If you did not expect this, contact your administrator.');
        return implode("\n", $lines);
    }
}
