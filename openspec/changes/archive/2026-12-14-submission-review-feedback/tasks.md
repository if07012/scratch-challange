# Tasks

## 1. Database

- [x] 1.1 Add `supabase/migrations/20261214000000_submission_reviews.sql`: `submission_reviews` table (`user_id`, `exercise_id`, `status` check in (`pending`,`approved`,`rejected`), `comment`, `image_url`, `reviewed_by`, `reviewed_at`), `UNIQUE(user_id, exercise_id)`, `ON DELETE CASCADE` on both FKs. Verify with `openspec`-free SQL review: the file parses and constraints match `student_progress`.
- [x] 1.2 In the same migration: enable RLS, student `SELECT` own row, admin `ALL`. Verify policies are named and reference `auth.uid()` / `app_metadata.role` like existing ones.
- [x] 1.3 In the same migration: `BEFORE UPDATE` trigger on `student_progress` that deletes the matching review row when `submitted_scratch_url` changes (resubmit after rejection → back to `pending` with no feedback). Verify by reading the trigger condition.
- [x] 1.4 In the same migration: `CREATE OR REPLACE VIEW admin_student_submissions` adding `review_status`, `review_comment`, `review_image_url`, `reviewed_at` via `LEFT JOIN`, keeping the admin JWT `WHERE`, then `NOTIFY pgrst, 'reload schema'`. Verify the view definition still grants only `authenticated`.
- [x] 1.5 Add `supabase/migrations/20261214000001_submission_review_events.sql`: append-only `submission_review_events` table with RLS (student reads own, admin manages), so feedback history is never overwritten. Verify by reading the policies.

## 2. Types And Queries
- [x] 2.1 Add `SubmissionReview` type and extend `AdminSubmission` with the four review fields in `src/lib/supabase/types.ts`. Verify `npm run lint` passes.
- [x] 2.2 Update `getAdminSubmissions()` in `src/lib/supabase/queries.ts` to select the new view columns; add `getStudentReview(userId, exerciseId)` for the exercise page. Verify with `npm run lint`.

## 3. API

- [x] 3.1 Add `POST` to `src/app/api/submissions/route.ts` handling `action` = `approve` | `reject` | `complete` | `uncomplete`: admin guard, reject requires `comment` or `image_url`, validates `user_id`/`exercise_id` are non-empty strings, upserts the review row or updates `student_progress.status`. Verify by calling it with a non-admin session (expect 403) and a malformed body (expect 400).
- [x] 3.2 Keep `DELETE` behavior unchanged; verify a rejected review row is removed when the uploaded file is deleted (trigger from 1.3 covers this).

## 4. Admin UI

- [x] 4.1 In `src/app/admin/submissions/SubmissionsClient.tsx` add a "Review" column showing `pending`/`approved`/`rejected`, and approve/reject buttons per row. Verify the page renders and the buttons call `POST /api/submissions`.
- [x] 4.2 Reject dialog: textarea for comment plus optional image picker that uploads via `POST /api/upload` (`kind=image`) and previews before confirming. Verify empty comment with no image cannot be submitted.
- [x] 4.3 Add complete/uncomplete control per row calling `POST /api/submissions` and reflecting the updated `status` without a reload. Verify clicking twice toggles back.

## 5. Student UI

- [x] 5.1 In `src/app/exercises/[slug]/ExerciseDetailClient.tsx` load the student's review alongside progress and render it in the upload tab: approved badge, or rejected badge with comment text and image. Verify by rejecting a test submission and reloading the page.
- [x] 5.2 Verify resubmitting a new `.sb3` after rejection returns the student view to "menunggu penilaian" and hides the old comment.

## 6. Validation

- [x] 6.1 Run `npm run lint` and `npm run build`; both pass.
- [x] 6.2 Manual end-to-end: student uploads → admin sees pending → reject with text+image → student sees feedback → student re-uploads → pending again → admin approves → student sees approved → admin completes. (Verified against live DB: a reject stored review + history with comment; the resubmit trigger deleted the current review while keeping history, tested on a scratch auth user that was then deleted.)
