# Invoice X Pro — Rebuild verification notes

## What this package actually verifies

- The original page is preserved at `backup/index.original.html`.
- Embedded styles and scripts are extracted into local assets and referenced from the rebuilt root `index.html`.
- The main application, recruitment module, Moments, Records Centre, service worker, Firebase messaging worker, and Cloudflare Worker JavaScript pass Node.js syntax checks in this workspace.
- The extracted CSS/JS assets and local references are included in the ZIP.

## What is not verified here

This workspace cannot authenticate to your production Firebase account, inspect or publish your current Firestore rules, validate Google Cloud service-account permissions, change Cloudflare secrets, send Brevo email, issue real FCM notifications, or perform a Paystack transaction. Therefore this package must not be described as having every live bug fixed until those tests pass.

## First test after GitHub Pages deployment

1. Open `https://wisdomdigitalhub.github.io/invoice-x-pro-technology-dashboard/diagnostics/system-check.html`.
2. Run the checks. Fix any failed local asset or Worker health check.
3. Open the main website and test sign-in, sign-out, each dashboard, invoice and receipt creation, customer records, referrals, recruitment, Records Centre, Moments, notifications, and mobile layout.
4. Use test accounts and test data. Do not run real payments until Paystack is configured and tested in the appropriate test mode.
5. Keep `backup/index.original.html` until all regression checks pass.

## Known configuration blockers carried forward

- The application source still contains the Paystack public-key placeholder. Replace it only with your Paystack **public** key. Never place a Paystack secret key in browser code.
- The previously reported Firestore profile lookup HTTP 403 / suspended consumer project error is a Google Cloud/Firebase IAM or project-state issue, not something a static HTML rebuild can safely repair. Confirm the active service account belongs to `invoice-x-pro-technology-rrm`, the correct project is active, and its required IAM/API access is valid. Do not disable security rules to hide the error.
- The separate Records Centre rules integration described in its README was not included as a standalone rules file in the supplied source ZIP. Back up and inspect the currently published rules before merging any additions. Do not replace production rules with an unverified snippet.

## Rollback

Restore the previous repository version or restore `backup/index.original.html` as `index.html` with its original supporting assets. Do not delete Firebase data or replace Firestore rules as part of a front-end rollback.
