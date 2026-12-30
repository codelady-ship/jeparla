-- Opening hours of a prepared store page, as the store announces them itself; null when it does not say them.
-- Same form as stores.opening_hours ("Mo-Sa 10:00-18:00"), or only the time when the store names no days.
ALTER TABLE sample_stores
    ADD COLUMN opening_hours VARCHAR(200);
