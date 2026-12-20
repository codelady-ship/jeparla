-- When the account's password was last set (#491): shown in the admin store list so an admin can see a stale
-- password, never the password itself. Existing rows start from the account's creation.
ALTER TABLE users
    ADD COLUMN password_changed_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE users SET password_changed_at = created_at;
