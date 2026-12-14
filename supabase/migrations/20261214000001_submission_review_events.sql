-- Append-only log of admin reviews, so students can see every piece of feedback
-- instead of only the latest. submission_reviews keeps the current state; this
-- table keeps the history. The resubmit trigger must NOT touch it.

CREATE TABLE IF NOT EXISTS submission_review_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    exercise_id UUID NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL CHECK (status IN ('approved', 'rejected')),
    comment TEXT,
    image_url TEXT,
    reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_submission_review_events_lookup
    ON submission_review_events(user_id, exercise_id, reviewed_at DESC);

ALTER TABLE submission_review_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own review history" ON submission_review_events;
CREATE POLICY "Users can view own review history"
ON submission_review_events FOR SELECT TO authenticated
USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Admins can manage review history" ON submission_review_events;
CREATE POLICY "Admins can manage review history"
ON submission_review_events FOR ALL TO authenticated
USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

REVOKE ALL ON TABLE submission_review_events FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE submission_review_events TO authenticated;

NOTIFY pgrst, 'reload schema';

-- Verify: after one reject and one approve, expect 2 rows, newest first.
-- SELECT status, comment, reviewed_at FROM submission_review_events
-- WHERE user_id = '<uuid>' ORDER BY reviewed_at DESC;
