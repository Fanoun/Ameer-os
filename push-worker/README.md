# AMEER OS background notifications

This optional Cloudflare Worker sends generic Web Push notifications while AMEER OS is closed.

It never receives transaction amounts, debt names, task titles, or financial records. Cloudflare stores the device's Web Push subscription endpoint and encryption keys (required to deliver notifications), plus opaque reminder IDs and timestamps. Notification text is generic.

## Recommended deployment: Cloudflare GitHub integration

Use the Arabic phone setup guide: https://fanoun.github.io/Ameer-os/push-worker/

- Connect Cloudflare Workers & Pages to the GitHub repository Fanoun/Ameer-os.
- Grant the Cloudflare GitHub App access to Only select repositories, and select this repository only.
- Set the production branch to main.
- Set Worker name to ameer-os-push.
- Set root directory to push-worker.
- Leave Build command empty.
- Set Deploy command to `npx wrangler deploy --config wrangler.toml`.
- Cloudflare automatically creates and stores the build API token within Cloudflare. Do not copy an API token or account ID into GitHub.
- Add runtime secrets in Worker Settings → Variables and Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, and APP_TOKEN. These must be runtime Secrets, not build variables.

Cloudflare automatically builds and deploys the Worker when the connected branch receives changes.

## Optional manual GitHub Actions deployment

The workflow at .github/workflows/deploy-push-worker.yml remains as a separate manual fallback. It requires Cloudflare API credentials and runtime keys stored as GitHub Actions Secrets. Do not use this fallback if you are following the Cloudflare GitHub integration guide.

## AMEER OS endpoint allowlist

The app pins its CSP and settings validator to the exact origin `https://ameer-os.nnpcvqrmsk.workers.dev`. A different `workers.dev` hostname, scheme, port, or path is rejected by the app. If the Worker origin changes, update the CSP directive in the root `index.html`, the `PUSH_WORKER_ORIGIN` / `validPushWorkerBase()` check, the browser and settings tests, and the phone setup guide together; then redeploy Pages. Do not paste a new Worker URL into settings as a workaround.

## Security and limitations

- Only requests from the AMEER OS GitHub Pages origin are accepted.
- Mutating requests require the APP_TOKEN bearer secret.
- Task names, debt names, amounts, and financial records remain in localStorage.
- Cloudflare stores the push endpoint and encryption keys for the device, plus opaque reminder IDs/timestamps.
- Up to five subscriptions are retained; revoked endpoints (404/410) are removed.
- A schedule snapshot is refreshed after local data saves. Keep AMEER OS connected to the internet after changes so the Worker receives updates.
- This is a single-user endpoint. Do not reuse its token publicly.
- Cloudflare Durable Object alarms schedule due notifications.
- A push notification is a reminder to open the app; the Worker cannot read or change localStorage.
- SQLite-backed Durable Objects are available on Cloudflare Workers Free. Free limits include 100,000 requests/day, 13,000 GB-s/day, and 5 GB SQLite storage; operations over a free limit fail rather than automatically becoming paid usage.
- iOS/iPadOS 16.4+ and installation as a Home Screen web app are required.

To disable, use the app's unsubscribe control, remove the Cloudflare GitHub App repository access, and delete the Worker if you no longer need it.
