# Records Centre update

- Added a responsive signed-in Business Records Centre launcher.
- Added owner-scoped customer, invoice, receipt, payment and expense history.
- Generated invoices and receipts now save structured record data and customer details to the signed-in user's Firestore subcollection.
- Added customer lookup/history, manual payment and expense entries, overview summaries, CSV exports and print/save-PDF from archived record data.
- Added a Firestore rules merge snippet. It must be merged into the current live rules; it is not a full replacement rules file.
- Preserved the existing Worker, Firebase client configuration, service worker, daily-video workflow and existing project assets.
