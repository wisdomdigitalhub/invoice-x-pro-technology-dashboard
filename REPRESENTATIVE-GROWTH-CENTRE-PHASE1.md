# Invoice X Pro Representative Growth Centre — Phase 1

## Included
- A representative-only Growth Centre panel loaded from `rep-growth-centre.js`.
- Isolated styling in `rep-growth-centre.css`.
- Seven educational lessons and local lesson-completion checkboxes.
- Copy-ready sales conversation templates.
- A prospect planner stored locally in the current browser.
- A shortcut to the existing referral link and existing marketing/video section.
- A read-only display of referral and earnings figures already shown by the dashboard.

## Important limitations
This is a frontend-only release. It does not:
- change representative account status or enforce mandatory activation;
- write training records to Firestore or sync progress between devices;
- create or assign company leads;
- generate or approve commissions, bonuses or payouts;
- change referral attribution, payment verification or competition rankings;
- send email or push notifications.

Training and prospect notes are stored in local browser storage on the current device only. They are not official business records. Do not store sensitive customer information in the local prospect planner.

## Protected files
The original Cloudflare Worker, service worker, Firebase messaging service worker, main application JavaScript and recruitment JavaScript are unchanged.

The only existing file modified is `index.html`, with two additions:
1. a stylesheet reference for `rep-growth-centre.css`;
2. a module script reference for `rep-growth-centre.js`.

No email templates, email handlers, Brevo endpoints, sender settings, or email workflows were intentionally edited. The email preview HTML string was also verified as unchanged.

## Deployment
Upload the contents of this ZIP to the existing GitHub repository, preserving the folder structure. Replace the existing repository files with the files in this archive. Do not deploy or edit the `workers/` folder; it is included unchanged for completeness.

After GitHub Pages updates:
1. Sign in using an accepted representative account.
2. Open the representative dashboard.
3. Scroll to the new Representative Growth Centre.
4. Open Academy, Sales Toolkit, Prospect Planner and My Referral Link.
5. Confirm the existing Mail Centre and email workflows still operate as before.

## Next phase
Server-synced training, secure company lead assignment, bonuses, commission changes and automatic notifications require existing backend permissions or backend support. They are intentionally not activated in this frontend-only release.
