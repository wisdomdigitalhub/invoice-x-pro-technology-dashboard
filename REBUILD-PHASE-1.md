# Invoice X Pro — Rebuild Phase 1

This phase safely separates the original page's embedded CSS and JavaScript into external files. It intentionally preserves the existing HTML structure, element IDs, Firebase configuration, feature logic, and script order. The original page is preserved at `backup/index.original.html`.

## What changed
- Embedded styles moved to `assets/css/inline-style-01.css` through `inline-style-11.css`, in original cascade order.
- Embedded scripts moved to `assets/js/`; the two large modules are `app-main.js` and `recruitment.js`.
- Existing third-party CDN scripts and existing feature files remain in place.
- No Firebase database, Firestore rules, Cloudflare Worker, Paystack credentials, or user records were changed.

## Important known configuration issue
The original app contains a Paystack test placeholder (`pk_test_replace_with_your_paystack_public_key`). Payment checkout will remain unavailable until the real Paystack **public** key is configured. Never put a Paystack secret key in browser code.

## Deployment
Upload the contents of this folder to the existing GitHub Pages repository, preserving the folder structure. Keep `index.html` at the repository root. Do not upload only the HTML file.

## Testing
This is a structural extraction, not proof that live Firebase, Firestore permissions, Cloudflare Worker, email, push notifications, or payment services work. Test sign-in, dashboard navigation, invoice/receipt generation, records centre, recruitment, notifications, and payment configuration after deployment. Keep the original backup until the new version is verified.
