<?php
namespace Models;

use Core\Model;

/**
 * One-time links to choose a new password ("Forgot password?", 2 Dec 2026).
 *
 * The link carries a random 32-byte token; only its SHA-256 is stored, so the
 * table cannot be read back into working links (the same rule as sessions).
 * A link works once and for MINUTES after it was asked for. Asking again does
 * not cancel an earlier link, so whichever arrives first works. Spending any
 * link cancels the rest.
 *
 * See api/sql/password-resets.sql.
 */
class PasswordReset extends Model
{
    public const MINUTES = 60;

    /** Links one account may be sent per window, and the window. */
    public const PER_ACCOUNT = 3;
    public const WINDOW_MINUTES = 15;

    /** Make a link for this member. Returns the token, which is never stored. */
    public function issue(string $userPublicId, ?string $moduleId, string $ip): string
    {
        $token = bin2hex(random_bytes(32));
        $this->execute(
            'INSERT INTO password_resets (token_hash, user_public_id, module_id, ip, expires_at)
             VALUES (:h, :u, :m, :ip, NOW() + INTERVAL ' . self::MINUTES . ' MINUTE)',
            [':h' => hash('sha256', $token), ':u' => $userPublicId, ':m' => $moduleId, ':ip' => substr($ip, 0, 45)]
        );
        return $token;
    }

    /** Links sent to this member inside the window. */
    public function recentFor(string $userPublicId): int
    {
        $row = $this->selectOne(
            'SELECT COUNT(*) AS n FROM password_resets
              WHERE user_public_id = :u AND created_at > (NOW() - INTERVAL ' . self::WINDOW_MINUTES . ' MINUTE)',
            [':u' => $userPublicId]
        );
        return (int) ($row['n'] ?? 0);
    }

    /** The unspent, unexpired link for this token, or null. Nothing is spent by looking. */
    public function usable(string $token): ?array
    {
        if (!self::wellFormed($token)) return null;
        return $this->selectOne(
            'SELECT token_hash, user_public_id, module_id FROM password_resets
              WHERE token_hash = :h AND used_at IS NULL AND expires_at > NOW()',
            [':h' => hash('sha256', $token)]
        );
    }

    /**
     * Spend the link. True only for the one request that spent it, so two tabs
     * submitting the same link at once cannot both set a password.
     */
    public function claim(string $token): bool
    {
        if (!self::wellFormed($token)) return false;
        $stmt = $this->db->prepare(
            'UPDATE password_resets SET used_at = NOW()
              WHERE token_hash = :h AND used_at IS NULL AND expires_at > NOW()'
        );
        $stmt->execute([':h' => hash('sha256', $token)]);
        return $stmt->rowCount() === 1;
    }

    /** Cancel every other link this member holds (one link was spent). */
    public function spendAllFor(string $userPublicId): void
    {
        $this->execute(
            'UPDATE password_resets SET used_at = NOW() WHERE user_public_id = :u AND used_at IS NULL',
            [':u' => $userPublicId]
        );
    }

    public static function wellFormed(string $token): bool
    {
        return strlen($token) === 64 && ctype_xdigit($token);
    }
}
