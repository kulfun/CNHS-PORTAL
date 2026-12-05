# Campus student portal

Campus is a responsive, installable Progressive Web App served by its own Node.js backend. It uses PostgreSQL for student accounts, course enrollments, assignments, announcements, completion status, and server-side login sessions. It is designed to run directly on an Oracle Cloud Infrastructure Linux virtual machine; a container or Docker is not required.

## What is included

- Responsive student dashboard, courses, assignments, weekly schedule, and campus announcements.
- Email-and-password sign-up and sign-in, with bcrypt password hashes, rate-limited authentication, and database-backed sessions in HTTP-only cookies.
- PostgreSQL schema initialization and starter sample courses and assignments on first run.
- Installable web app manifest, custom app icon, and a service worker that keeps the app shell available offline. Student data is fetched securely from the server when online.
- Sample systemd service and Caddy HTTPS reverse-proxy configuration under `deploy/`.

This is a working starter portal. Course and assignment content is sample data; the first student account receives the sample courses when they register. A staff administration screen, real school identity provider, password reset email, and school data import are not included yet.

## Run locally

Requirements: Node.js 20.19 or newer and PostgreSQL 13 or newer.

1. Create a PostgreSQL database and user, then configure the connection string:

   ```sh
   sudo -u postgres psql
   CREATE USER portal_user WITH PASSWORD 'choose-a-long-database-password';
   CREATE DATABASE student_portal OWNER portal_user;
   \q
   ```

2. Copy `.env.example` to `.env`. Set `DATABASE_URL` to the database user, password, host and database. Set `SESSION_SECRET` to a random value of at least 32 characters. For example, generate one with `openssl rand -hex 32`. The app loads `.env` and `.env.local` at startup; `.env.local` overrides `.env` and is ignored by Git, so it can hold credentials pulled from Neon.

3. Install dependencies and start the app:

   ```sh
   npm install
   npm start
   ```

4. Open `http://localhost:3000`. Create an account to load the dashboard.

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
