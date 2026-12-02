<?php
namespace Core;

use Models\MailOutbox;
use Models\PasswordReset;

/**
 * The message a member gets after asking "Forgot password?" (2 Dec 2026).
 *
 * It carries one link that opens "Choose a new password" on the program the
 * request came from. The link works once and for PasswordReset::MINUTES.
 *
 * THE LINK IS IN THE SENT MESSAGE ONLY. The outbox copy has it withheld, the
 * same way MemberInvite withholds a temporary password: a working link is a
 * credential, and mail_outbox is a readable table. That means the stored copy
 * is useless to resend, so a failed send is marked NOT retryable, and with no
 * mail server the row is cancelled rather than left queued for MailRetry.
 * Nothing is lost by that: the person just asks again.
 */
final class PasswordResetMail
{
    private const WITHHELD = '(The link was sent in the email only and is not kept on the server.)';

    /** @return string status: sent | no-transport | send-failed | queue-failed */
    public static function send(array $user, array $org, string $url): string
    {
        $email = trim((string) ($user['email'] ?? ''));
        $name  = trim((string) ($user['name'] ?? ''));
        $subject = 'Choose a new password for ' . Catalogue::suiteName();

        $outbox = new MailOutbox();
        try {
            $mailId = $outbox->queue([
                'kind'            => 'password-reset',
                'to_email'        => $email,
                'to_name'         => $name,
                'subject'         => $subject,
                'body_html'       => self::html($user, ''),
                'body_text'       => self::text($user, ''),
                'organization_id' => $org['id'] ?? null,
                'user_public_id'  => $user['public_id'] ?? null,
            ]);
        } catch (\Throwable $e) {
            error_log('password reset mail could not be queued: ' . $e->getMessage());
            return 'queue-failed';
        }

        if (!Mailer::configured()) {
            $outbox->markCancelled($mailId, 'Not sent: no mail server is configured.');
            return 'no-transport';
        }
        $result = (new Mailer())->send($email, $name, $subject, self::html($user, $url), self::text($user, $url));
        if (!empty($result['ok'])) {
            $outbox->markSent($mailId);
            return 'sent';
        }
        $outbox->markFailed($mailId, (string) ($result['error'] ?? 'unknown'), false);
        return 'send-failed';
    }

    /** $url '' = the stored copy, with the link withheld. */
    private static function html(array $user, string $url): string
    {
        $e = static fn($v) => htmlspecialchars((string) $v, ENT_QUOTES, 'UTF-8');
        $first = trim(explode(' ', trim((string) ($user['name'] ?? '')))[0] ?? '');
        $minutes = PasswordReset::MINUTES;

        $link = $url !== ''
            ? MailLayout::button($url, 'Choose a new password', 18) .
              '<p style="font-size:13px;line-height:1.6;color:' . MailLayout::FAINT . ';margin:0 0 6px">If the button does not work, open this address:</p>' .
              '<p style="font-size:13px;line-height:1.6;margin:0 0 22px;word-break:break-all">' .
                '<a href="' . $e($url) . '" style="color:' . MailLayout::GOLD . ';text-decoration:none">' . $e($url) . '</a></p>'
            : '<p style="font-size:13px;line-height:1.6;color:' . MailLayout::FAINT . ';margin:0 0 22px">' . $e(self::WITHHELD) . '</p>';

        return MailLayout::page(
            '<div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:' . MailLayout::GOLD . '">' . $e(Catalogue::suiteName()) . '</div>' .
            '<h1 style="font-size:24px;line-height:1.3;margin:10px 0 6px;color:#1c1a17">Choose a new password</h1>' .
            '<p style="font-size:15px;line-height:1.6;color:#413d36;margin:0 0 20px">' .
              ($first !== '' ? 'Hello ' . $e($first) . ', someone' : 'Someone') .
              ' asked to reset the password for your account.' .
            '</p>' .
            MailLayout::box(MailLayout::field('Your username', '<code style="font-size:15px;color:#1c1a17">' . $e($user['username'] ?? '') . '</code>'), MailLayout::PANEL, MailLayout::BORDER, 20) .
            $link .
            '<p style="font-size:13px;line-height:1.6;color:#413d36;margin:0 0 22px">' .
              'The link works once, for ' . $minutes . ' minutes. Your new password works for every program on your account, and choosing it signs you out on every other device.' .
            '</p>' .
            MailLayout::rule(16, MailLayout::BORDER) .
            '<p style="font-size:12.5px;line-height:1.6;color:' . MailLayout::FAINT . ';margin:0">' .
              'If you did not ask for this, you can ignore this message. Your password stays the same until someone uses the link.' .
            '</p>', 560, '32px');
    }

    private static function text(array $user, string $url): string
    {
        $first = trim(explode(' ', trim((string) ($user['name'] ?? '')))[0] ?? '');
        $suite = Catalogue::suiteName();
        $lines = [
            $suite,
            str_repeat('=', strlen($suite)),
            '',
            ($first !== '' ? 'Hello ' . $first . ', someone' : 'Someone') . ' asked to reset the password for your account.',
            '',
            'Your username: ' . (string) ($user['username'] ?? ''),
            '',
            $url !== '' ? 'Choose a new password here:' : self::WITHHELD,
        ];
        if ($url !== '') $lines[] = $url;
        array_push($lines,
            '',
            'The link works once, for ' . PasswordReset::MINUTES . ' minutes. Your new password works for every program on your account, and choosing it signs you out on every other device.',
            '',
            'If you did not ask for this, you can ignore this message. Your password stays the same until someone uses the link.'
        );
        return implode("\n", $lines);
    }
}
