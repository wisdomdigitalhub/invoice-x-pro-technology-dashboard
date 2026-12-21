# Invoice X Pro — Business Records Centre

This update adds an owner-scoped Records & History centre to the existing website.

## Included
- Responsive Records & History launcher for signed-in users.
- Customer register with search and CSV export.
- Automatic customer + invoice record saving after invoice generation.
- Automatic customer + receipt record saving after receipt generation.
- Business expense register.
- Overview of saved records, outstanding invoice totals and recorded payment/expense totals.
- Search and CSV export for records.
- Records are stored under `users/{uid}/businessRecords/{recordId}` so accounts are separated.
- Archived invoice and receipt records can be opened and printed / saved as PDF again from their saved structured data.

## Required Firestore rules change
Open `FIRESTORE-RULES-RECORDS-CENTRE.txt`. Merge its match block into the existing live Firestore rules, inside the documents match and before the final default-deny catch-all. Do not replace the complete rules file. Publish the merged rules before testing the new centre.

## GitHub Pages deployment
1. Back up the current repository / current `index.html`.
2. Upload the updated `index.html`, `records-center.js`, and `records-center.css` to the repository root.
3. Commit the changes.
4. Merge and publish the Firestore rules block as described above.
5. Sign in with a normal client account, generate a test invoice and receipt, then open **Records & History**.
6. Confirm the customer, invoice and receipt appear. Sign in with a second test account and verify that it cannot see the first account's records.

## Important behaviour and limitations
- The generated invoice/receipt document data is saved. The actual PDF file is still generated locally by the existing browser renderer and is not uploaded as a permanent PDF attachment in this phase.
- Invoice and receipt records are append-only. This protects issued history from silent modification. A future adjustment workflow can record voids, refunds and corrections.
- A receipt records the amount entered in the receipt generator; it does not independently verify a bank transfer. Confirm funds before issuing a receipt.
- The dashboard totals are summaries of saved records, not bank balances or audited accounts.
- Existing Firebase configuration, authentication, Cloudflare Worker, service worker, campaign-video files, and other existing features are retained. No secrets or service-account keys were added.
