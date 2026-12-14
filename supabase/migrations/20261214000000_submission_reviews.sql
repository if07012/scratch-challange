-- Admin review state for a student's submitted Scratch file.
--
-- Separate table, not columns on student_progress: students may UPDATE their own
-- progress rows, so a verdict stored there could be forged. RLS makes review
-- state admin-writable and student-readable.
--
-- Keyed by (user_id, exercise_id) because there is exactly one upload slot per
-- student/exercise (UNIQUE(user_id, exercise_id) on student_progress).

CREATE TABLE IF NOT EXISTS submission_reviews (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    exercise_id UUID NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    comment TEXT,
    image_url TEXT,
    reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, exercise_id)
);

CREATE INDEX IF NOT EXISTS idx_submission_reviews_exercise
    ON submission_reviews(exercise_id);

ALTER TABLE submission_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own submission review" ON submission_reviews;
CREATE POLICY "Users can view own submission review"
ON submission_reviews FOR SELECT TO authenticated
USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Admins can manage submission reviews" ON submission_reviews;
CREATE POLICY "Admins can manage submission reviews"
ON submission_reviews FOR ALL TO authenticated
USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

REVOKE ALL ON TABLE submission_reviews FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE submission_reviews TO authenticated;

-- Resubmitting a new file (or deleting the file) clears the verdict, so the
-- admin reviews the new work. Runs as definer: the uploading student must not
-- need DELETE rights on submission_reviews.
CREATE OR REPLACE FUNCTION reset_submission_review_on_resubmit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.submitted_scratch_url IS DISTINCT FROM OLD.submitted_scratch_url THEN
        DELETE FROM submission_reviews
        WHERE user_id = NEW.user_id
          AND exercise_id = NEW.exercise_id;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS reset_submission_review_on_resubmit ON student_progress;
CREATE TRIGGER reset_submission_review_on_resubmit
BEFORE UPDATE OF submitted_scratch_url ON student_progress
FOR EACH ROW EXECUTE FUNCTION reset_submission_review_on_resubmit();

-- Extend the admin view (new columns appended, so CREATE OR REPLACE works).
CREATE OR REPLACE VIEW admin_student_submissions AS
SELECT
    sp.user_id,
    u.email,
    sp.exercise_id,
    e.title AS exercise_title,
    e.slug AS exercise_slug,
    e.category_id,
    sp.status,
    sp.submitted_scratch_url,
    sp.submitted_scratch_name,
    sp.submitted_at,
    sp.created_at,
    (SELECT count(*)
       FROM student_checklist_progress scp
       JOIN exercise_checklists ec ON ec.id = scp.checklist_id
      WHERE scp.user_id = sp.user_id
        AND ec.exercise_id = sp.exercise_id) AS checklist_done,
    (SELECT count(*) FROM exercise_checklists ec WHERE ec.exercise_id = sp.exercise_id) AS checklist_total,
    sr.status AS review_status,
    sr.comment AS review_comment,
    sr.image_url AS review_image_url,
    sr.reviewed_at
FROM student_progress sp
JOIN auth.users u ON u.id = sp.user_id
JOIN exercises e ON e.id = sp.exercise_id
LEFT JOIN submission_reviews sr
       ON sr.user_id = sp.user_id
      AND sr.exercise_id = sp.exercise_id
WHERE (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin';

REVOKE ALL ON admin_student_submissions FROM anon;
GRANT SELECT ON admin_student_submissions TO authenticated;

NOTIFY pgrst, 'reload schema';

-- Verify (as an admin JWT): review_status is NULL until an admin reviews.
-- SELECT exercise_title, email, review_status, review_comment
-- FROM admin_student_submissions ORDER BY submitted_at DESC NULLS LAST;
