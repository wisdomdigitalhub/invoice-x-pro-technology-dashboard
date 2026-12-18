# Invoice X Pro — Daily Video Engine Update

## Changes in this update

1. **Eligibility now includes both groups**
   - Sales reps: `users/{uid}` with `role: rep` and `status: accepted`.
   - Website Team: `teamMembers/{uid}` with `status: active`, linked `users/{uid}` with `role: teamMember` and `teamStatus: active`.
   - Pending applicants and not-yet-activated team applicants are excluded.
   - UID deduplication prevents duplicate daily videos.

2. **Personalised Team Member access**
   - The Cloudflare Worker accepts an active Team Member for their own daily campaign.
   - The Team workspace now has a **Daily promo videos** tab with preview, download, and caption-copy controls.
   - The daily renderer uses the Team Member's own activated referral code.

3. **Video design and soundtrack**
   - Reworked the 9:16 visual cards with three deterministic layout families and four coordinated colour palettes.
   - Added the Team Member/representative name, a dedicated referral-code scene, and a final referral-link call-to-action.
   - Replaced the simple chord-only sound with an original upbeat electronic/corporate instrumental bed (plucked melody, bass, kick, snare, and hats).
   - Improved MP4 encoding quality and audio mastering.

4. **PWA refresh**
   - Bumped the service-worker cache version so deployed clients can fetch the updated app shell.

## Checks performed

- Python renderer syntax check passed.
- Cloudflare Worker JavaScript syntax check passed.
- All inline JavaScript blocks in `index.html` passed syntax checks.
- A sample 9:16 MP4 rendered successfully with H.264 video and AAC stereo audio, 28 seconds long.
- The sample audio measured approximately -17.9 dB mean and -0.7 dB peak.

## Deployment

Upload the contents of this ZIP to the existing GitHub repository's `main` branch, preserving the folders. Then deploy the updated Cloudflare Worker using the repository's existing Cloudflare/GitHub deployment connection (or your established Worker deployment process). Do not change or paste any secrets into source files.

The existing Worker cron in `wrangler.toml` remains set to 06:00 UTC (07:00 Nigeria). Confirm the Worker is deployed with that cron trigger active.
