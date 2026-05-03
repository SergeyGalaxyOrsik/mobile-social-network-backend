-- Post attachments and upload lifecycle for presigned S3 flows

ALTER TABLE media_files
  ADD COLUMN IF NOT EXISTS upload_status VARCHAR(20) NOT NULL DEFAULT 'ready',
  ADD COLUMN IF NOT EXISTS s3_upload_id TEXT;

UPDATE media_files SET upload_status = 'ready' WHERE upload_status IS NULL;

ALTER TABLE media_files DROP CONSTRAINT IF EXISTS chk_media_files_upload_status;
ALTER TABLE media_files ADD CONSTRAINT chk_media_files_upload_status CHECK (
  upload_status IN ('pending', 'ready', 'failed', 'aborted')
);

CREATE TABLE IF NOT EXISTS post_media (
  post_id UUID NOT NULL REFERENCES posts (post_id) ON DELETE CASCADE,
  media_id UUID NOT NULL REFERENCES media_files (media_id) ON DELETE CASCADE,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  PRIMARY KEY (post_id, media_id)
);

CREATE INDEX IF NOT EXISTS idx_post_media_post_id ON post_media (post_id);
