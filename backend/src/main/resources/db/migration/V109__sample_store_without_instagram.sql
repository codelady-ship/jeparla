-- A store loaded from its own catalog (#646) may not name an Instagram page: it stays unknown, like any other value.
ALTER TABLE sample_stores ALTER COLUMN instagram DROP NOT NULL;
