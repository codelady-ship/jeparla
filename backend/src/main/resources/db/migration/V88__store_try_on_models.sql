-- The store's own AI models (#496): a seller picks up to two models of the library, and the first original photo
-- of a product is made into an on-model image on each of them that fits the product's audience. A model of the
-- library is never deleted (only deactivated), so the row stays; a deactivated model is skipped.
CREATE TABLE store_try_on_models
(
    store_id BIGINT   NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
    position SMALLINT NOT NULL,
    model_id BIGINT   NOT NULL REFERENCES ai_models (id) ON DELETE CASCADE,
    PRIMARY KEY (store_id, position),
    CONSTRAINT store_try_on_models_position CHECK (position BETWEEN 0 AND 1),
    CONSTRAINT store_try_on_models_once UNIQUE (store_id, model_id)
);
