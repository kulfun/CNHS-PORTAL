# Campus Flutter web app

This is the Flutter web/PWA interface for the portal. It uses the existing Express API and its Neon-backed login session; the Flutter client never connects to Postgres directly.

## Build and deploy

Install the Flutter SDK, then from the repository root run:

```powershell
npm run build:flutter
```

This builds Flutter into its normal build folder and copies the release output into `public/`. Then run `npm run build`, commit the Flutter source and generated `public/` output, and push to GitHub. Vercel will deploy the updated portal while Express continues serving the API.

The web app uses same-origin `/api/...` requests and the existing HTTP-only session cookie. That preserves the current server-side authentication and database setup.
