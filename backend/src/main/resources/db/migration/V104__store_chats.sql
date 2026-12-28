-- The seller's product chat is kept with the store from its first message (#632), not only in one browser.
--
-- 1. chat_messages: append-only, one row per message. client_id is made by the browser, so a message that is sent
--    again after a lost answer is written once. content holds what was said: the seller's text and photo keys, or the
--    key and parameters of a bot line (never a translated text). written_at is the browser's time, never later than
--    ours; sent_count is how many products a "sent to review" line is about.
-- 2. chat_states: where the chat stopped, so it goes on on another device. version grows with every save; device is
--    the page that saved last. stop is the summary "this is where we stopped", unfinished the products it lists.
--
-- A chat belongs to one store and goes with it. The runtime role gets its grants from the default privileges (V16).

CREATE TABLE chat_messages
(
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    store_id   BIGINT      NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
    client_id  UUID        NOT NULL,
    sender     VARCHAR(8)  NOT NULL,
    content    JSONB       NOT NULL,
    sent_count INTEGER     NOT NULL DEFAULT 0,
    written_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chat_messages_sender CHECK (sender IN ('SELLER', 'BOT')),
    CONSTRAINT chat_messages_content CHECK (jsonb_typeof(content) = 'object'),
    CONSTRAINT chat_messages_sent_count CHECK (sent_count BETWEEN 0 AND 1000),
    CONSTRAINT chat_messages_once UNIQUE (store_id, client_id)
);

CREATE INDEX chat_messages_order_idx ON chat_messages (store_id, written_at, id);
CREATE INDEX chat_messages_received_idx ON chat_messages (store_id, created_at);

CREATE TABLE chat_states
(
    store_id   BIGINT PRIMARY KEY REFERENCES stores (id) ON DELETE CASCADE,
    version    BIGINT      NOT NULL DEFAULT 0,
    device     UUID,
    state      JSONB,
    stop       JSONB,
    unfinished INTEGER     NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chat_states_version CHECK (version >= 0),
    CONSTRAINT chat_states_unfinished CHECK (unfinished >= 0)
);
