# Invoice X Pro — Applicant Registration & Recruitment Email Update

## Included
- Complete Invoice X Pro website source from the latest Partnership Centre ZIP.
- Applicant registration using Firebase Authentication email/password.
- Applicant profile creation with the restricted `teamApplicant` role.
- Duplicate application protection and existing-account sign-in/resume handling.
- Applicant application status panel.
- Applicant-visible copy of the latest admin email (subject, stage, message and sent time).
- Admin Recruitment Centre and Application Email Centre.
- Admin email sent through the existing Cloudflare Worker route `/admin/application-email`.
- Brevo API key remains server-side in Cloudflare; no secret is placed in the website.
- Full Firestore rules and the current Worker source are included.

## Files changed in this update
1. `index.html`: adds a clear “My applications & status” section to the applicant panel; saves the email subject, body, stage and timestamp on the website application after the Worker reports Brevo accepted the request.
2. `firestore.rules` and `FIRESTORE_RULES-UPDATED-4-SECTIONS.txt`: preserved from the latest source ZIP. Existing rules allow applicants to create/read their own applications and prevent self-promotion to admin or active team-member roles.
3. `workers/invoice-x-pro-notifications.js`: preserved from the latest source ZIP. It already has an admin-only applicant email route and uses the server-side `BREVO_API_KEY`.

## Website deployment
1. Open https://github.com/wisdomdigitalhub/invoice-x-pro-technology-dashboard
2. Upload the contents of `invoice-x-pro-technology-dashboard-main` to the repository root, replacing matching files.
3. Keep the existing folder structure (`assets/`, `workers/`, `.github/`, etc.).
4. Commit the upload and wait for GitHub Pages to publish.

## Firestore rules
The ZIP includes the complete existing rules in `firestore.rules` and `FIRESTORE_RULES-UPDATED-4-SECTIONS.txt`. Review the full rules in Firebase Console before publishing; do not paste only a fragment:
https://console.firebase.google.com/project/invoice-x-pro-technology-rrm/firestore/rules

## Cloudflare Worker
The existing Worker source is included at `workers/invoice-x-pro-notifications.js`. The Worker already exposes the admin-only `/admin/application-email` route. If the live Worker is already running this same source, no Worker redeployment is needed for this website-only update. If redeploying, retain existing environment variables/secrets: `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY`, `ALLOWED_ORIGIN`, `GOOGLE_SERVICE_ACCOUNT_JSON` (secret), and `BREVO_API_KEY` (secret). Never paste `BREVO_API_KEY` into `index.html` or public GitHub files.

## Test sequence
1. Use a fresh test email address to submit a website application.
2. Confirm Firebase Authentication creates the account.
3. Confirm Firestore creates `/users/{uid}` with `role: teamApplicant`.
4. Confirm `/teamApplications/{applicationId}` is created with `status: pending`.
5. Sign out and sign back in using the applicant email/password; confirm the status panel appears.
6. As admin, open Recruitment Centre → Application Email Centre and send a test email to an address you control.
7. Confirm the application record shows email status and the applicant dashboard shows the subject/body.
8. Confirm an applicant cannot activate themselves as a Team Member; activation still requires Admin approval and agreement completion.

## Validation
JavaScript syntax checks passed for both inline module scripts in `index.html` and for the Worker source. This is a source-package update; Firebase, Cloudflare and Brevo live services have not been modified or live-tested from this package build.
