# invoice-x-pro-technology-dashboard
Modern Firebase business portal with admin and representative dashboards, client submission, payment confirmation, and approval workflow.


## Viral Marketing Engine
See `../VIRAL-MARKETING-ENGINE-SETUP.md` for Creatomate setup, Cloudflare Cron configuration, and deployment steps.


## Invoice X Pro Moments

The global **Moments** seasonal experience is included in `index.html`, `moments.css` and `moments.js`. It uses the Africa/Lagos calendar, runs entirely in the browser, and does not write to Firebase or change invoice, payment, credit, representative, or authentication workflows. Seasonal styling is deliberately subtle and respects the device's reduced-motion preference. The service-worker cache version is incremented so deployed clients can receive the update.

The seasonal calendar includes Christmas, New Year, Valentine's Day, Easter, Eid (approximate Gregorian dates subject to local moon sighting), Workers' Day, Mother's Day, Children's Day, Democracy Day, Father's Day and Nigeria Independence Day. When no event is active, the engine renders nothing and the original platform appearance is restored. A greeting can be dismissed for that event on the current browser.

For deployment, upload the complete updated project contents. Keep `moments.js` and `moments.css` beside `index.html`; keep the updated `service-worker.js`.
