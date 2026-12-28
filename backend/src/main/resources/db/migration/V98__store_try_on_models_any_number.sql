-- A store may pick any number of library models (#582), up to the whole active library, not only two (V88).
-- How many images one photo gets stays limited in AutoTryOn, not here.
ALTER TABLE store_try_on_models DROP CONSTRAINT store_try_on_models_position;
ALTER TABLE store_try_on_models ADD CONSTRAINT store_try_on_models_position CHECK (position >= 0);
