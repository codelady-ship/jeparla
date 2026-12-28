-- Conversations of customers and stores with the Jeparla team (#641). Not the product chat of the sellers (V104).
--
-- team_chats: one conversation per writer, kept from its first message. The writer is an account (user_id; it counts
-- as a store while the account owns one) or a guest, who holds a random key in a cookie; only its SHA-256 is here.
-- waiting: the last word is the writer's and nobody answered or closed it. writer_read: the last message seen.
-- team_messages: plain text. product_id is what the message is about; admin_id who answered, never shown.
--
-- A conversation goes with its account; a guest's goes a year after the last message (RetentionJob).

CREATE TABLE team_chats
(
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id       BIGINT UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    guest_hash    VARCHAR(64) UNIQUE,
    guest_name    VARCHAR(80),
    guest_contact VARCHAR(254),
    status        VARCHAR(8)  NOT NULL DEFAULT 'OPEN',
    waiting       BOOLEAN     NOT NULL DEFAULT FALSE,
    writer_read   BIGINT      NOT NULL DEFAULT 0,
    last_at       TIMESTAMPTZ NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT team_chats_status CHECK (status IN ('OPEN', 'CLOSED')),
    CONSTRAINT team_chats_writer CHECK (
        (user_id IS NOT NULL AND num_nonnulls(guest_hash, guest_name, guest_contact) = 0)
        OR (user_id IS NULL AND num_nonnulls(guest_hash, guest_name, guest_contact) = 3))
);

CREATE INDEX team_chats_queue_idx ON team_chats (waiting DESC, last_at DESC);

CREATE TABLE team_messages
(
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    chat_id    BIGINT        NOT NULL REFERENCES team_chats (id) ON DELETE CASCADE,
    -- Made by the browser: a message sent again after a lost answer is written once.
    client_id  UUID          NOT NULL,
    sender     VARCHAR(8)    NOT NULL,
    text       VARCHAR(2000) NOT NULL,
    product_id BIGINT REFERENCES products (id) ON DELETE SET NULL,
    admin_id   BIGINT REFERENCES users (id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ   NOT NULL,
    CONSTRAINT team_messages_sender CHECK (sender IN ('WRITER', 'TEAM')),
    CONSTRAINT team_messages_once UNIQUE (chat_id, client_id)
);

CREATE INDEX team_messages_order_idx ON team_messages (chat_id, id);
CREATE INDEX team_messages_product_idx ON team_messages (product_id) WHERE product_id IS NOT NULL;
CREATE INDEX team_messages_admin_idx ON team_messages (admin_id) WHERE admin_id IS NOT NULL;

-- The admin notice about a conversation (V105 has the ones about a store).
ALTER TABLE notifications
    ADD COLUMN team_chat_id BIGINT REFERENCES team_chats (id) ON DELETE CASCADE;

CREATE UNIQUE INDEX notifications_team_chat_unread_idx ON notifications (user_id, team_chat_id)
    WHERE read_at IS NULL AND team_chat_id IS NOT NULL;

CREATE INDEX notifications_team_chat_idx ON notifications (team_chat_id) WHERE team_chat_id IS NOT NULL;

ALTER TABLE audit_logs
    DROP CONSTRAINT audit_logs_target_type,
    ADD CONSTRAINT audit_logs_target_type CHECK (
        target_type IN ('STORE', 'PRODUCT', 'CHECK', 'USER', 'CATALOG', 'PRICE', 'REPORT', 'DOCUMENT', 'SAMPLE_STORE',
                        'TEAM_CHAT'));
