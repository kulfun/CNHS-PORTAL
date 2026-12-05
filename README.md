# Campus student portal

Campus is a responsive, installable Flutter web Progressive Web App. Its Node.js Express backend uses PostgreSQL for student accounts, course enrollments, assignments, announcements, completion status, and server-side login sessions. The interface is built from `flutter_app/` into `public/`; Express serves those files and handles the `/api/` routes.

## What is included

- Responsive student dashboard, courses, assignments, weekly schedule, and campus announcements.
- Email-and-password sign-up and sign-in, with bcrypt password hashes, rate-limited authentication, and database-backed sessions in HTTP-only cookies.
- PostgreSQL schema initialization and starter sample courses and assignments on first run.
- Flutter web app with an installable PWA manifest and service worker. Student data is fetched securely from the server when online.
- Sample systemd service and Caddy HTTPS reverse-proxy configuration under `deploy/`.

This is a working starter portal. Course and assignment content is sample data; the first student account receives the sample courses when they register. A staff administration screen, real school identity provider, password reset email, and school data import are not included yet.

## Run locally

Requirements: Flutter SDK, Node.js 20.19 or newer, and PostgreSQL 13 or newer (or Neon).

1. Create a PostgreSQL database and user, then configure the connection string:

   ```sh
   sudo -u postgres psql
   CREATE USER portal_user WITH PASSWORD 'choose-a-long-database-password';
   CREATE DATABASE student_portal OWNER portal_user;
   \q
   ```

2. Copy `.env.example` to `.env`. Set `DATABASE_URL` to the database user, password, host and database. Set `SESSION_SECRET` to a random value of at least 32 characters. For example, generate one with `openssl rand -hex 32`. The app loads `.env` and `.env.local` at startup; `.env.local` overrides `.env` and is ignored by Git, so it can hold credentials pulled from Neon.

3. Build the Flutter web interface, install Node dependencies, and start the app:

   ```sh
   npm run build:flutter
   npm install
   npm start
   ```

4. Open `http://localhost:3000`. Create an account to load the dashboard.

After changing Flutter code, run `npm run build:flutter` and commit both `flutter_app/` and the generated `public/` files. Vercel deploys those files from GitHub; its Node.js build does not need the Flutter SDK.

## Deploy to Oracle Cloud

The step-by-step OCI runbook covers the Oracle Linux 9 VM, Free Tier checks, VCN and public subnet, security rules, deployment, HTTPS, and operations:

- [Oracle Cloud setup runbook](ORACLE_CLOUD_SETUP.md)

## Test on Vercel

For a temporary hosted test deployment with a separate PostgreSQL test database:

- [Vercel testing guide](VERCEL_TESTING.md)

## Operations

- Check app status: `sudo systemctl status campus`
- View app logs: `sudo journalctl -u campus -f`
- Restart after updates: `sudo systemctl restart campus`
- Back up PostgreSQL regularly with `pg_dump`; keep backups outside the VM.
- The service worker caches the app shell but never caches `/api/` responses, so account details and portal data remain server-side.
