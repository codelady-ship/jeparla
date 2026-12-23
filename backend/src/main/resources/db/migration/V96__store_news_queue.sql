-- Store news waits in a queue (#534): "new product in a store you like" is not sent between 22:00 and 09:00 in Baku.
--
-- A row is written in the transaction that publishes the product for the first time and deleted in the one that sends
-- its notices, so a restart at night loses nothing and sends nothing twice. Products published in the day are handled
-- right after the commit; the rest by the store-news job.
--
-- The runtime role gets its grants on new tables from the default privileges (V16).

CREATE TABLE store_news_queue
(
    product_id   BIGINT      NOT NULL PRIMARY KEY REFERENCES products (id) ON DELETE CASCADE,
    store_id     BIGINT      NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
    published_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX store_news_queue_published_idx ON store_news_queue (published_at, product_id);
CREATE INDEX store_news_queue_store_idx ON store_news_queue (store_id);
