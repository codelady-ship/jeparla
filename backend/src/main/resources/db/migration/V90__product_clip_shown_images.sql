-- The photos that are in the file of clip_key (#518). clip_image_ids is about the last attempt: while a newer clip is
-- made, or when that failed, the page still shows the clip before, with other photos.

ALTER TABLE products ADD COLUMN clip_key_image_ids BIGINT[];

UPDATE products SET clip_key_image_ids = clip_image_ids WHERE clip_key IS NOT NULL;

ALTER TABLE products ADD CONSTRAINT products_clip_key_images CHECK ((clip_key IS NULL) = (clip_key_image_ids IS NULL));
