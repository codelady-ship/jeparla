-- What the store said about Jeparla sharing videos of its pieces on its own pages (#611). The seller is told in
-- the chat after the products went to review and may say no at any time. NULL: never told, so nothing may be shared.
-- TOLD: read the notice and did not object. DECLINED: does not want it. Sharing itself is done by hand.
ALTER TABLE stores
    ADD COLUMN video_sharing    VARCHAR(16),
    ADD COLUMN video_sharing_at TIMESTAMPTZ,
    ADD CONSTRAINT stores_video_sharing CHECK (video_sharing IN ('TOLD', 'DECLINED')),
    ADD CONSTRAINT stores_video_sharing_time CHECK ((video_sharing IS NULL) = (video_sharing_at IS NULL));
