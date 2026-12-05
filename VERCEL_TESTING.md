# Test the portal on Vercel

This guide deploys the current Express PWA to Vercel and connects it to a separate PostgreSQL test database on Neon. Use invented test accounts and sample data only. This is a personal test deployment, not a production school portal.

## What you need

- A GitHub account with access to `kulfun/CNHS-PORTAL`.
- A Vercel account. The Hobby plan is intended for personal, non-commercial projects; check Vercel's current limits before relying on it.
- A Neon account and a PostgreSQL database for testing.

Vercel detects the root `server.js` Express app automatically. No Docker image, custom build command, or `vercel.json` is needed. The app's static files are in `public/`, which Vercel serves as static assets; requests handled by Express provide the API and app-page fallback.

## 1. Create a separate test database

1. Sign in to Neon and create a PostgreSQL project, for example `cnhs-portal-test`.
2. Open the project's **Connect** panel.
3. Select the `node-postgres` / `pg` connection instructions and choose the **pooled** connection string if the console offers one.
4. Copy the full connection string. It contains a username, password, host, and database name. Keep it private; do not paste it in GitHub or chat.

The app creates its tables and starter sample content when it starts. Use this database only for disposable test accounts. Neon Free currently includes 1 GB storage per project and 100 CU-hours per project per month; compute can scale to zero when idle, so the first request after a pause may take longer.

## 2. Import the GitHub repository into Vercel

1. Sign in at [vercel.com](https://vercel.com/).
2. Choose **Add New…** → **Project**.
3. Under **Import Git Repository**, find `kulfun/CNHS-PORTAL` and select **Import**. If it is missing, choose **Adjust GitHub App Permissions** and grant Vercel access to that repository.
4. Keep the project root as `./`.
5. Let Vercel detect the Express app. Do not set a build command or output directory.
6. Before the first deployment, add the environment variables below in the project setup screen, or continue to the next section and add them in **Settings** → **Environment Variables** before redeploying.

## 3. Add the required environment variables

Add each variable for the **Production** environment (the first deployment from the repository's default branch usually uses this environment). Add them for **Preview** too if you plan to test branch deployments. Redeploy after changing variables.

| Name | Value |
| --- | --- |
| `DATABASE_URL` | The full pooled Neon connection string copied in step 1 |
| `SESSION_SECRET` | A fresh random secret, at least 32 characters |
| `TRUST_PROXY` | `true` |
| `PGSSL` | `true` |

Generate a secret in PowerShell on Windows:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copy the printed value into Vercel's `SESSION_SECRET` field. Keep `DATABASE_URL` and `SESSION_SECRET` out of source control. Vercel supplies `NODE_ENV=production` and the request port; do not add a fixed `PORT` variable.

`TRUST_PROXY=true` lets Express recognize Vercel's HTTPS proxy so the secure login cookie works. `PGSSL=true` makes the PostgreSQL client use TLS with certificate verification.

## 4. Deploy and open the test site

1. Start the deployment in Vercel.
2. Wait for the deployment to finish. If it fails, open that deployment's **Build Logs** and **Runtime Logs** and inspect the first error.
3. Open the generated `*.vercel.app` URL. HTTPS is provided automatically.
4. Check the landing page, register a made-up test user, sign out, sign in again, and confirm the dashboard loads.
5. Test the PWA install option in a supported browser. Test offline mode separately; account and dashboard data need a working connection.

## If deployment or sign-in fails

- `DATABASE_URL` error: check that the value was added to the correct Vercel environment and redeploy.
- PostgreSQL TLS/connection error: recopy the Neon pooled connection string and confirm `PGSSL=true`.
- Session/cookie issue: confirm `TRUST_PROXY=true`, then redeploy and try a fresh browser session.
- Missing CSS, JS, icon, or manifest: inspect the request in the browser and confirm the corresponding file is present under `public/` in the GitHub repository.
- Build failure: open the deployment's Build Logs; Vercel should detect Node.js and Express from the root `server.js` and `package.json`.

## Before using real school data

This project is still a starter portal. It has self-service email/password registration and sample courses; it does not yet include school-approved sign-in, staff administration, password recovery, profile-picture uploads, school-data import, or production privacy and retention controls. Do not enter real student data or invite students until those requirements have been designed and reviewed.

