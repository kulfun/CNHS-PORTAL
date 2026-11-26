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

Requirements: Node.js 20 or newer and PostgreSQL 13 or newer.

1. Create a PostgreSQL database and user, then configure the connection string:

   ```sh
   sudo -u postgres psql
   CREATE USER portal_user WITH PASSWORD 'choose-a-long-database-password';
   CREATE DATABASE student_portal OWNER portal_user;
   \q
   ```

2. Copy `.env.example` to `.env`. Set `DATABASE_URL` to the database user, password, host and database. Set `SESSION_SECRET` to a random value of at least 32 characters. For example, generate one with `openssl rand -hex 32`.

3. Install dependencies and start the app:

   ```sh
   npm install
   npm start
   ```

4. Open `http://localhost:3000`. Create an account to load the dashboard.

## Deploy directly to an Oracle Cloud VM

These steps assume an Ubuntu 24.04 OCI compute instance with a public IP and a domain name pointed at it. The application itself does not depend on a particular Oracle machine shape. Keep your existing VM if it already runs a supported Linux distribution; adapt the package installation commands to that OS.

### 1. Install Node.js and PostgreSQL

Connect to your VM over SSH. Install Node.js 20 or newer, PostgreSQL, and Caddy using their current official installation instructions. On Ubuntu, PostgreSQL can be installed with `sudo apt update && sudo apt install postgresql postgresql-contrib`. Confirm the installed Node.js version with `node --version`.

### 2. Create the private app database

On the VM:

```sh
sudo -u postgres psql
```

In the PostgreSQL prompt:

```sql
CREATE USER portal_user WITH PASSWORD 'a-unique-long-database-password';
CREATE DATABASE student_portal OWNER portal_user;
\q
```

Keep PostgreSQL bound to localhost. Do not open port 5432 in the OCI network security list, subnet security list, or the VM firewall.

### 3. Install the app and configure secrets

Copy this project to `/opt/campus`, then run:

```sh
cd /opt/campus
npm install --omit=dev
sudo install -m 600 /dev/null /etc/campus.env
sudo nano /etc/campus.env
```

Add the following values to `/etc/campus.env`. Replace the sample password with the actual PostgreSQL password and generate a unique session secret with `openssl rand -hex 32`.

```dotenv
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://portal_user:URL_ENCODED_PASSWORD@127.0.0.1:5432/student_portal
SESSION_SECRET=replace-with-output-from-openssl-rand-hex-32
TRUST_PROXY=true
```

If your database password includes punctuation, URL-encode it inside `DATABASE_URL`. The app creates its tables and starter content on first start.

### 4. Run the app in the background

Create a restricted service account, make sure it can read the app files, and install the systemd example:

```sh
sudo useradd --system --home /opt/campus --shell /usr/sbin/nologin campus
sudo chown -R campus:campus /opt/campus
sudo cp /opt/campus/deploy/campus.service /etc/systemd/system/campus.service
sudo systemctl daemon-reload
sudo systemctl enable --now campus
sudo systemctl status campus
```

### 5. Set up HTTPS and Oracle network rules

Set the `YOUR_DOMAIN` entry in `/opt/campus/deploy/Caddyfile.example` to the domain that points to your VM. Install it as Caddy's active configuration and reload Caddy:

```sh
sudo cp /opt/campus/deploy/Caddyfile.example /etc/caddy/Caddyfile
sudo nano /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

Caddy obtains and renews the HTTPS certificate for the domain automatically.

In the OCI network security list or network security group, allow inbound TCP 80 and 443 for web traffic. Restrict inbound SSH (TCP 22) to your own IP where possible. On the VM firewall, allow 80 and 443 as well. Do not expose the app's port 3000 or PostgreSQL's port 5432 to the public internet. With HTTPS in place, `secure` session cookies and the install prompt work as intended.

Open `https://YOUR_DOMAIN`, create an account, and use the browser's install option to add Campus to a supported device.

## Operations

- Check app status: `sudo systemctl status campus`
- View app logs: `sudo journalctl -u campus -f`
- Restart after updates: `sudo systemctl restart campus`
- Back up PostgreSQL regularly with `pg_dump`; keep backups outside the VM.
- The service worker caches the app shell but never caches `/api/` responses, so account details and portal data remain server-side.
