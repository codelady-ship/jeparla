-- Files of the prepared store pages that must go (#657): a row is written before a file is published and removed when its
-- photo or video is saved, and written again in the transaction that deletes the photo or video. So a file nobody points
-- at always has a row, also when the storage did not answer or the server stopped half-way; the cleanup job
-- (az.jeparla.sample.SampleCleanupJob) deletes it later.
--
-- The runtime role gets its grants on new tables from the default privileges (V16).

CREATE TABLE sample_file_deletions
(
    storage_key VARCHAR(255) PRIMARY KEY,
    -- An original is kept under the same key in the private bucket too.
    private_too BOOLEAN     NOT NULL,
    -- A file that is being published right now is left alone until then.
    not_before  TIMESTAMPTZ NOT NULL
);

CREATE INDEX sample_file_deletions_due ON sample_file_deletions (not_before);
