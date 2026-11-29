# AMEER OS background notifications

This optional Cloudflare Worker sends generic Web Push notifications while AMEER OS is closed. It never receives transaction amounts, debt names, task titles, or financial records. Cloudflare stores the device's Web Push subscription endpoint and encryption keys (required to deliver notifications), plus opaque reminder IDs and timestamps. Notification text is generic.

## Deployment without a personal computer

A GitHub Actions workflow is provided at `.github/workflows/deploy-push-worker.yml`. It deploys the Worker from GitHub-hosted runners, so no local Node.js, terminal, or computer login is required.

Follow the Arabic phone setup guide: https://fanoun.github.io/Ameer-os/push-worker/

The setup requires these GitHub Actions repository secrets:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT`
- `APP_TOKEN`

Generate VAPID keys and APP_TOKEN with `key-setup.html`. The browser generates them locally using Web Crypto; it does not send them anywhere. Store the values only in GitHub Actions Secrets. Never commit them or paste them into chat.

After adding the secrets, run **Actions → Deploy AMEER OS Push Worker → Run workflow**. The workflow deploys the Worker and writes its runtime secrets to Cloudflare.

## Security and limitations

- Only requests from the AMEER OS GitHub Pages origin are accepted.
- Mutating requests require the APP_TOKEN bearer secret.
- Notification content is generic; task names, debt names, amounts, and financial records remain in localStorage.
- Up to five subscriptions are retained; revoked endpoints (404/410) are removed.
- A schedule snapshot is refreshed after local data saves. Keep AMEER OS connected to the internet after changes so the Worker receives updates.
- This is a single-user endpoint. Do not reuse its token publicly.
- Cloudflare Durable Object alarms schedule due notifications.
- A push notification is a reminder to open the app; the Worker cannot read or change localStorage.
- SQLite-backed Durable Objects are supported on Cloudflare Workers Free. Current free limits include 100,000 requests/day, 13,000 GB-s/day, and 5 GB SQLite storage; operations over a free limit fail rather than automatically becoming paid usage. Avoid enabling a paid plan if you do not want billing.
- iOS/iPadOS 16.4+ and installation as a Home Screen web app are required.

To disable, use the app's unsubscribe control or revoke the Cloudflare API token and delete the Worker from Cloudflare.
