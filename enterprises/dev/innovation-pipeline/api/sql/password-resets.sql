-- ─────────────────────────────────────────────────────────────
-- password-resets.sql — "Forgot password?" on every program's sign-in (2 Dec 2026)
-- ─────────────────────────────────────────────────────────────
-- A member who has forgotten their password gives the email address on their
-- account and is sent a one-time link to choose a new one.
--
--  password_resets  one row per link sent. The link carries a random token; this
--                   table keeps only its SHA-256, so a copy of the database opens
--                   nothing (the same rule as sessions, 6.1.3).
--                   expires_at  60 minutes after it was asked for
--                   used_at     set when the link is spent; a link works once
--                   module_id   the program whose sign-in it was asked from, so the
--                               link lands back on that door
--                   ip          who asked, for the per-address limit
--
-- Requests from an address that matches no account leave no row here; they are
-- counted in auth_events ('password reset asked'), which is also what the
-- per-address limit reads.
--
-- Safe to run more than once. Run it on BOTH databases: live
-- (nextchapter_enterprise_db) and dev (nextchapter_enterprise_db_dev).
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash     CHAR(64)     NOT NULL,
  user_public_id VARCHAR(32)  NOT NULL,
  module_id      VARCHAR(64)  NULL,
  ip             VARCHAR(45)  NOT NULL DEFAULT '',
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at     DATETIME     NOT NULL,
  used_at        DATETIME     NULL,
  PRIMARY KEY (token_hash),
  KEY ix_resets_user (user_public_id, created_at),
  CONSTRAINT fk_resets_user FOREIGN KEY (user_public_id) REFERENCES users (public_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
