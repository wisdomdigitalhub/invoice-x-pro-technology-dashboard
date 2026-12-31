# Stamp & Digital Seal integration fix

## Diagnosed causes
- The module searched for `.doc-actions` inside `.subpanel`, but the real invoice and receipt markup places the action row beside the `.doc-preview-wrap`. The manual stamp controls were therefore not inserted.
- Automatic stamping depended on a MutationObserver watching the PDF button. It was outside the generation flow and could race a download.
- The document preview needed an explicit positioning context for the stamp overlay.

## Changes
- Corrected the action-row lookup so both manual stamp controls are inserted into the real invoice and receipt action rows.
- Added `window.IXPStampCenter` with default-stamp application and refresh methods.
- Invoice and receipt generation now await default stamp application before downloads are enabled.
- Anchored the overlay inside the document preview for document exports.

## Preserved
Existing invoice/receipt generation, credits, archive, download/share logic, Firestore collections, Golden Seal subscription and payment-review workflow. No Firebase rules, Cloudflare Worker, payment, or email infrastructure changes.

## Usage
Choose **Default invoice** and/or **Default receipt** under Stamp Centre → My stamps for automatic application. If no default is selected, use the **Stamp this invoice** or **Stamp this receipt** button after generating the document.
