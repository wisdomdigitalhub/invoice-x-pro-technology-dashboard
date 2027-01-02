# Invoice X Pro Partnership Centre deployment

## Files added
- `partner.html` — public partnership landing page, application, partner portal and admin centre.
- `partner.css` — responsive navy/blue styling.
- `partner.js` — Firebase Authentication and Firestore workflows.
- `index.html` — adds a fixed Partnership Centre link and updates the build cache version.
- `FIRESTORE_RULES-UPDATED-4-SECTIONS.txt` and `firestore.rules` — identical full rules files with Partnership Centre rules inserted before the final default-deny match.

## Deploy
1. Extract this ZIP.
2. Upload the contents of the `invoice-x-pro-technology-dashboard-main` folder to the root of your existing GitHub Pages repository, preserving folders.
3. In Firebase Console → Firestore Database → Rules, replace the existing rules with the complete contents of `FIRESTORE_RULES-UPDATED-4-SECTIONS.txt`, then publish.
4. Open `https://wisdomdigitalhub.github.io/invoice-x-pro-technology-dashboard/partner.html` after GitHub Pages finishes deploying.

## Important workflow notes
- Applicants must sign in using their existing Invoice X Pro account before applying.
- Only a user whose `users/{uid}` profile has `role: "admin"` sees the admin Partnership Management Centre.
- Admin approval creates a partner record in `activation_pending`. The admin must issue an agreement; the partner accepts it in the portal, which activates the account.
- Compensation is not automatically promised by application; configure and document it through an approved agreement/reward record.
- The supporting-document field currently stores a document reference/link only. Do not paste public identity-document URLs. Private Firebase Storage upload and Storage Rules are a separate secure implementation step.
- Email delivery is not implemented by this frontend package. Dashboard notifications are stored in Firestore and surface in the existing notification centre. Email sending is not wired in this package because the existing Cloudflare Worker has no verified Partnership Centre email route; do not treat email delivery as active until that backend route is added and tested.
- Firestore rules are security controls, not a replacement for testing with the Firebase Emulator or a non-production test account.

## Current functional scope
Application submission/status, admin application review (approve/reject/request information/verification), partner profile creation, partner dashboard, opportunities, referral submission, reward listing, agreement acceptance, partner messaging and admin partner suspension/reactivation are included.
