# AMEER OS background notifications

This optional Cloudflare Worker sends generic Web Push notifications while AMEER OS is closed. It never receives transaction amounts, debt names, task titles, or financial records. It stores only the push endpoint/keys and notification timestamps/opaque IDs.

## Requirements

- A Cloudflare account (the free tier is sufficient for a single-user setup).
- Node.js 20+ on a computer.
- AMEER OS installed using Safari → Share → Add to Home Screen. iOS/iPadOS 16.4+ is required for Home Screen Web Push.
- Notifications must be enabled for AMEER OS in iPhone Settings.

## One-time deployment

From this folder:

```sh
npm install
npx web-push generate-vapid-keys
```

Keep the generated private key secret. Add the values to the Worker:

```sh
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put VAPID_SUBJECT
npx wrangler secret put APP_TOKEN
```

Use the generated public key as `VAPID_PUBLIC_KEY`, private key as `VAPID_PRIVATE_KEY`, `mailto:you@example.com` as `VAPID_SUBJECT`, and create a long random `APP_TOKEN` (at least 32 random characters). Do not commit secrets or paste them into GitHub.

Deploy:

```sh
npx wrangler deploy
```

Copy the Worker URL (for example `https://ameer-os-push.<your-subdomain>.workers.dev`) and the APP_TOKEN. Enter both in AMEER OS → Settings → Notifications. The app retrieves the public VAPID key from the Worker automatically.

## Security and limitations

- Only requests from the AMEER OS GitHub Pages origin are accepted.
- Mutating requests require the APP_TOKEN bearer secret.
- Notification content is deliberately generic to avoid sending personal financial/task details to Cloudflare or the lock screen.
- Up to five subscriptions are retained; revoked endpoints (404/410) are removed.
- A schedule snapshot is refreshed after local data saves. Keep AMEER OS connected to the internet after changes so the Worker receives updates.
- This is a single-install, single-user endpoint. Do not reuse its token publicly.
- Cloudflare Cron is not needed: Durable Object alarms schedule the next due notification.
- A push notification is a reminder to open the app; the Worker cannot read or change localStorage.

To disable, use the app's unsubscribe control or remove the Worker secrets and redeploy.
