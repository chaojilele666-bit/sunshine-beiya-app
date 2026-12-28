-- Existing portraits stay internal until consent is recorded for that image.
ALTER TABLE ayis ADD COLUMN IF NOT EXISTS image_authorized boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS work_history text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS skill_verified boolean NOT NULL DEFAULT false;

-- Legacy reviews use housekeepers.id, a separate identifier namespace.
CREATE TABLE IF NOT EXISTS ayi_review_links (
  review_id uuid PRIMARY KEY REFERENCES reviews(id) ON DELETE CASCADE,
  ayi_id integer NOT NULL REFERENCES ayis(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ayi_review_links_ayi_idx ON ayi_review_links(ayi_id);
