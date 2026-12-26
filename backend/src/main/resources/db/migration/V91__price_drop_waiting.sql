-- Price drops a buyer could not be told about because of a stock notice on the same day (#428): one notice a day about a
-- product, price and stock together. The price-drop job looks at them again on the next day and tells the buyer when
-- the price is still below the one the buyer saw; stock_notices.pending (V80) does the same for the stock.
--
-- The runtime role gets its grants on the new table from the default privileges (V16).

CREATE TABLE price_drop_waiting
(
    user_id    BIGINT        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    product_id BIGINT        NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    -- The price the buyer saw before the drop.
    seen_price NUMERIC(12, 2) NOT NULL,
    currency   CHAR(3)       NOT NULL,
    -- The day it had to wait on.
    since      TIMESTAMPTZ   NOT NULL,
    PRIMARY KEY (user_id, product_id)
);

CREATE INDEX price_drop_waiting_since_idx ON price_drop_waiting (since);
CREATE INDEX price_drop_waiting_product_idx ON price_drop_waiting (product_id);
