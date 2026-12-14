# Design

## Context

See proposal.md — Why. Current state that constrains the approach:

- `student_progress` holds `status` (`in_progress`/`completed`) and the three `submitted_*` columns. Students have `UPDATE` on their own rows (`supabase/migrations/20261102000000_initial_schema.sql`). So review columns on this table would be student-writable — unacceptable for a verdict.
- `/admin/submissions` reads the `admin_student_submissions` view, which is a security-definer view filtered by the `app_metadata.role = 'admin'` JWT claim.
- File uploads already go through `POST /api/upload` (Drive, fallback Supabase `uploads` bucket, folder = user id) and images are public-read. The feedback image can reuse it unchanged.
- `src/app/api/submissions/route.ts` currently has only `DELETE`.

## Goals / Non-Goals

**Goals:**
- One review row per student/exercise, admin-written, student-readable.
- Reset to `pending` on resubmission, enforced at the data layer, not by trusting clients.
- Minimal new surface: one table, one migration, one API action route, UI in two existing client components.

**Non-Goals:**
- Review history/audit trail (who rejected before). Only current state is stored.
- Notifications/email to the student.
- Reviewing without an uploaded file.
- Multi-image or video feedback.

## Decisions

**1. Separate `submission_reviews` table instead of columns on `student_progress`.**
Students can update their own `student_progress` rows, so a `review_status` there could be forged. A separate table with RLS (`SELECT` own row, admin-only `INSERT/UPDATE/DELETE`) keeps the verdict admin-owned. Alternative rejected: trigger-guarded columns on `student_progress` — more moving parts, same result.

**2. Keyed by `(user_id, exercise_id)`, not a submission id.**
There is exactly one upload slot per student/exercise (`UNIQUE(user_id, exercise_id)` on progress). A submission id would add a join and history we explicitly don't want. `ON DELETE CASCADE` on `exercise_id` mirrors progress; `user_id` cascades like `student_progress`.

**3. Resubmission reset via `BEFORE UPDATE` trigger on `student_progress`.**
The student's upload path updates `submitted_scratch_url`. A trigger that nulls/`pending`s the matching review row on that change enforces the reset regardless of which client performs the upload. Alternative rejected: resetting in `/api/upload` — any other write path would bypass it.

**4. Approval ≠ completion; completion stays in `student_progress.status`.**
Admin approval writes the review row; "complete" writes `student_progress.status='completed'` + `completed_at`. This matches the chosen product behavior (separate review & completion) and keeps the student's own completion semantics untouched.

**5. One `POST /api/submissions` with an `action` field.**
The route already exists for `DELETE`. Add `POST` accepting `{ action: 'approve' | 'reject' | 'complete' | 'uncomplete', user_id, exercise_id, comment?, image_url? }`, admin-guarded server-side by `user.app_metadata.role === 'admin'` plus RLS as the final boundary. Alternative rejected: separate routes per action — three files for one screen.

**6. Feedback image uploads through existing `/api/upload` before the reject call.**
Admin picks an image, the client POSTs it as `kind=image`, gets a public URL, then sends the URL with the reject payload. No new upload endpoint. File ownership on Drive/Supabase is by admin, which is fine — the URL is public-read, as thumbnails already are.

**7. View widened, not replaced.**
`admin_student_submissions` gets `review_status`, `review_comment`, `review_image_url`, `reviewed_at` via `LEFT JOIN submission_reviews`. Admin UI keeps one data source; the student page reads the table directly under RLS.

## Risks / Trade-offs

- **Public image URL** → Feedback images land in the public `uploads` bucket, so anyone with the URL can view them. Acceptable: images are encouragement/screenshots, not private data; same as existing thumbnails. If privacy is needed later, move feedback images to a signed-URL bucket.
- **Trigger resets review on any `submitted_scratch_url` change**, including admin deletion of the file (that path sets the columns to null). Resetting a review when the file is deleted is correct — there is nothing left to review.
- **Service-role key needed** if admin uploads are to be deleted later; not in scope here.
- **No history**: an admin who rejects twice overwrites the first comment. Mitigation: none by design; add a `submission_review_events` table if audit is ever required.

## Migration Plan

1. New migration `supabase/migrations/<timestamp>_submission_reviews.sql`:
   - create table + `UNIQUE(user_id, exercise_id)` + indexes;
   - enable RLS; student `SELECT` own; admin `ALL`;
   - `BEFORE UPDATE` trigger on `student_progress` resetting the matching review when `submitted_scratch_url` changes;
   - `CREATE OR REPLACE VIEW admin_student_submissions` with the review columns;
   - `NOTIFY pgrst, 'reload schema'`.
2. Apply migration, then deploy API + UI together (the UI tolerates missing review columns as `null`).
3. Rollback: drop trigger, restore the previous view definition, drop table. No data migration needed.

## Open Questions

None.
