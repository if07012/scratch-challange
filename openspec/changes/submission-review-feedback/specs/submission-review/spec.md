# Spec Delta

## Purpose

Lets an admin review a student's uploaded Scratch project, record a written and optional image-based reason when rejecting it, and lets the owning student read that feedback and resubmit.

## ADDED Requirements

### Requirement: Submission review lifecycle

Every submission for a student/exercise pair SHALL have a review state of `pending`, `approved`, or `rejected`. A submission that has never been reviewed SHALL be treated as `pending`.

#### Scenario: New upload starts pending

- **WHEN** a student uploads a Scratch file for an exercise
- **THEN** the submission's review state is `pending` with no reviewer, comment, or image

#### Scenario: Resubmission resets a rejected review

- **GIVEN** a submission with review state `rejected` and existing feedback
- **WHEN** the student uploads a new Scratch file for the same exercise
- **THEN** the review state becomes `pending` and the previous comment and image are no longer shown as current feedback

### Requirement: Admin approves or rejects a submitted file

An admin SHALL be able to approve or reject a submission that has an uploaded file. Only an admin MAY change review state; a student MUST NOT be able to.

#### Scenario: Admin approves

- **WHEN** an admin approves a submission
- **THEN** the review state becomes `approved` and no feedback comment or image is required

#### Scenario: Admin rejects with feedback

- **WHEN** an admin rejects a submission with a comment
- **THEN** the review state becomes `rejected`, and the comment text is stored with the submission

#### Scenario: Rejection requires a reason

- **WHEN** an admin attempts to reject a submission without comment text and without an image
- **THEN** the system refuses the action and the review state is unchanged

#### Scenario: Admin opens the exercise before reviewing

- **WHEN** an admin selects an exercise title in the submissions list
- **THEN** the exercise's public page opens, showing its description, instructions, and checklist in a new tab

#### Scenario: Non-admin cannot review

- **WHEN** a student calls the review endpoint for their own or another submission
- **THEN** the request is refused and no review state changes

### Requirement: Rejection feedback contains text and an optional image

A rejection comment SHALL accept free text plus at most one optional image. The image SHALL be stored through the existing upload mechanism and be viewable by the submission's owner.

#### Scenario: Reject with text and image

- **WHEN** an admin rejects with a comment and an attached image
- **THEN** both are stored on the review and the student can see both

#### Scenario: Reject with text only

- **WHEN** an admin rejects with a comment and no image
- **THEN** the review stores the text and the student sees no image

### Requirement: Student sees admin feedback

The owning student SHALL see the current review state for their submission on the exercise page, and when rejected SHALL see the admin's comment text and image.

#### Scenario: Student views a rejected submission

- **GIVEN** the student's submission is `rejected`
- **WHEN** the student opens the exercise page
- **THEN** the student sees a rejected indication, the admin's comment, and the attached image if present

#### Scenario: Student views an approved submission

- **GIVEN** the student's submission is `approved`
- **WHEN** the student opens the exercise page
- **THEN** the student sees an approved indication and no rejection feedback

#### Scenario: Student cannot see another student's feedback

- **WHEN** a student requests another student's review
- **THEN** no review data is returned

### Requirement: Admin can complete the challenge independently of approval

An admin SHALL be able to mark a student's challenge as `completed` independently of the review state, and to undo that completion.

#### Scenario: Complete without approval

- **GIVEN** a submission is `pending` or `rejected`
- **WHEN** an admin marks the challenge completed
- **THEN** the student's progress status becomes `completed` and the review state is unchanged

#### Scenario: Undo completion

- **GIVEN** a student's progress status is `completed`
- **WHEN** an admin marks it not completed
- **THEN** the progress status returns to `in_progress` and the review state is unchanged
