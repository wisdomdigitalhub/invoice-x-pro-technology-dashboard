# Invoice X Pro — Automated Daily Representative Videos

This feature generates a separate 9:16 MP4 for every accepted representative, adds an original procedurally generated instrumental soundtrack, uploads the MP4 to Cloudinary, and saves the video URL and representative-specific referral details in `marketingVideos/{uid}_{YYYY-MM-DD}` in Firestore.

## One-time setup (browser only)

### 1. Add GitHub repository Actions secrets

Open the repository on GitHub, then **Settings → Secrets and variables → Actions → New repository secret**. Add these five secrets (use the exact names):

- `FIREBASE_PROJECT_ID` — `invoice-x-pro-technology-rrm`
- `GOOGLE_SERVICE_ACCOUNT_JSON` — the full service-account JSON already used by the Invoice X Pro Cloudflare Worker. Paste it only into GitHub's secret field, never into chat or a source file.
- `CLOUDINARY_CLOUD_NAME` — the cloud name shown in the Cloudinary dashboard.
- `CLOUDINARY_API_KEY` — from Cloudinary **Settings → API Keys**.
- `CLOUDINARY_API_SECRET` — from the same Cloudinary API Keys page. Store it only as a GitHub Actions secret.

The service account must have permission to read the `users` collection and write the `marketingVideos` collection in the Firebase project. The existing Cloud Datastore User role may be sufficient if it is assigned to this exact service account and project.

### 2. Add the GitHub Actions dispatch token to Cloudflare

The Cloudflare Worker needs permission to start the GitHub workflow when an administrator presses **Generate today's videos**, and once daily on its cron schedule.

Create a GitHub fine-grained personal access token restricted to this repository, with **Actions: Read and write** permission. Add it in Cloudflare under **Workers & Pages → invoice-x-pro-notifications → Settings → Variables and Secrets** as a secret named:

- `GITHUB_ACTIONS_TOKEN`

Do not put this token in GitHub files or frontend code. Keep the existing Worker secrets and variables unchanged.

### 3. Deploy the updated project

Upload/commit the included project files to the existing repository's `main` branch, preserving the existing folder structure. Cloudflare's connected deployment should deploy the updated Worker from `workers/invoice-x-pro-notifications.js` using the root `wrangler.toml`. The Wrangler configuration now schedules a daily trigger at **06:00 UTC** (07:00 in Nigeria).

### 4. Test a run

In GitHub, open **Actions → Invoice X Pro Daily Representative Videos → Run workflow**. A successful run should show generated counts in the final step. Then sign in to Invoice X Pro as a representative and open the Viral Marketing Engine. Use **Refresh video status**; the MP4 should appear when its Firestore record has `status: succeeded` and a Cloudinary `videoUrl`.

An administrator can also start the workflow from the app with **Generate today's videos**. The button reports that generation was queued; it does not claim the videos are ready until the GitHub workflow actually finishes.

## Important notes

- No Firebase Storage or Cloudflare R2 is used.
- The video upload uses Cloudinary's authenticated video-upload API; it does not depend on the unsigned browser upload preset used by the separate Media Hub.
- Never expose the Cloudinary API secret, service-account JSON, or GitHub token in frontend code, GitHub commits, screenshots, or chat messages.
- Cloudinary account plan limits and video storage/transform usage still apply. Check the Cloudinary usage page as the number and length of generated videos increase.
- GitHub Actions free usage limits depend on whether the repository is public or private and on the account plan. The workflow can fail if its included minutes or other limits are exhausted.
- The daily trigger is 06:00 UTC. It is not tied to representatives opening the app.
