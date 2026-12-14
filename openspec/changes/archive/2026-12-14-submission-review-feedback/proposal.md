# Proposal

## Why

Students can upload a `.sb3` today, but nobody tells them whether the work is good. Admins see the upload in `/admin/submissions` and can only download or delete it. Kids need a verdict and a reason to iterate; admins need one place to review and to close out the challenge.

## What Changes

- Admin can **approve** or **reject** a submitted file from `/admin/submissions`.
- Rejecting captures a comment: free text plus one optional image.
- Admin can mark the challenge **completed** for that student/exercise, independent of approval.
- The student sees the review status, the comment, and the image on the exercise page (upload tab).
- A new upload after a rejection returns the submission to `pending`, so the admin can review again.
- Review state lives in a new `submission_reviews` table so students cannot write it (RLS), instead of adding writable columns to `student_progress`.

## Capabilities

### New Capabilities

- `submission-review`: how a submitted Scratch file moves through review (pending/approved/rejected), what feedback an admin attaches on rejection, how students read that feedback, how resubmission resets the state, and how admin completion relates to approval.

### Modified Capabilities

None — `openspec/specs/` is empty; this change creates the first capability.

## Impact

- New migration: `submission_reviews` table, RLS policies (student reads own row, admin writes), trigger resetting review to `pending` when a new file is uploaded, and `admin_student_submissions` view extended with review columns.
- `src/lib/supabase/types.ts`: new `SubmissionReview` type and review fields on `AdminSubmission`.
- `src/lib/supabase/queries.ts`: include review data in `getAdminSubmissions`; add a per-student review read.
- `src/app/api/submissions/route.ts`: new `POST` for `approve` / `reject` / `complete`, admin-only and validated.
- `src/app/admin/submissions/SubmissionsClient.tsx`: review column, approve/reject actions, reject dialog with text + image upload, complete toggle.
- `src/app/exercises/[slug]/ExerciseDetailClient.tsx`: read and render the student's review (status, comment, image) in the upload tab.
- Reuses the existing `/api/upload` image path and `uploads` bucket for the feedback image. No new dependency.
