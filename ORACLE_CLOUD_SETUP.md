# CNHS student portal on Oracle Cloud: setup runbook

This guide records the planned path for deploying the Campus student portal as a Progressive Web App (PWA) on an Oracle Cloud Infrastructure (OCI) Always Free compute instance. The app is a Node.js and PostgreSQL service; Docker is not required.

## Current project and OCI status

- Repository: `https://github.com/kulfun/CNHS-PORTAL`
- App: responsive PWA with a web app manifest, service worker, Node.js/Express API, PostgreSQL, bcrypt password hashes, and database-backed sessions.
- OCI home region: Japan East (Tokyo / NRT).
- VCN: `CNHS-VCN`, IPv4 range `10.0.0.0/16`.
- Public subnet: `CNHS-Public-Subnet`, `10.0.0.0/24`.
- Internet Gateway: `CNHS-Internet-Gateway`.
- Subnet route table: `CNHS-Public-Route-Table`, with `0.0.0.0/0` routed to the Internet Gateway. Keep this as a subnet route table; do not add that default route to a route table associated with the Internet Gateway.
- Default Security List: SSH TCP 22 restricted to the owner's current public IPv4 `/32`; HTTP TCP 80 and HTTPS TCP 443 open to `0.0.0.0/0`; default egress is retained. Ports 3000 and 5432 must stay closed to the public internet.
- VM creation: attempted as `CNHS-PORTAL`, Oracle Linux 9, `VM.Standard.A1.Flex`, 1 OCPU and 6 GB memory. Both the direct instance launch and Resource Manager Apply failed with OCI `500 InternalError: Out of host capacity` in AD-1, so the VM has not been created yet. The Terraform request reached Compute; this is a temporary capacity issue, not a Terraform or network configuration error. Retry later, use another availability domain if offered, or consider a smaller shape. Saving the form as a stack preserves configuration but does not reserve capacity or create the VM.

## 1. Prepare the project and GitHub repository

1. Keep the project in the GitHub repository above.
2. Do not commit `.env`, passwords, session secrets, SSH private keys, database backups, or uploaded student files. `.gitignore` excludes `.env` and `node_modules/`.
3. Before deploying updates, commit and push the intended changes to the repository.

## 2. Confirm the OCI account and free-tier limits

1. Use the tenancy's home region, which for this setup is Tokyo (NRT).
2. In **Governance & Administration → Limits, Quotas and Usage**, check remaining Always Free compute and storage limits before creating resources.
3. Keep the instance shape marked **Always Free-eligible**. The selected A1 configuration is 1 OCPU and 6 GB; free usage is subject to the tenancy's combined allowance and any resources already consuming it.
4. Keep the default boot volume at about 46.6 GB unless a larger volume is needed. Boot and block volumes count toward the combined storage allowance.
5. Review OCI's estimate and tenancy usage before confirming any resource. A displayed estimate alone does not tell us how much of the tenancy's free allowance remains.
6. If OCI reports out of capacity for A1, retry later or use another AD if available. Capacity is physical host availability and is separate from the Always Free quota. Do not upgrade the account just to address a temporary capacity error.

## 3. Create the public OCI network

These are the values used for this setup:

1. In **Networking → Virtual Cloud Networks**, create a VCN named `CNHS-VCN` in the root compartment.
2. Use IPv4 CIDR `10.0.0.0/16`. Leave IPv6 off. DNS hostnames may remain enabled; OCI assigns the VCN DNS domain.
3. In the VCN's **Subnets** tab, create a **Regional** public subnet named `CNHS-Public-Subnet` with CIDR `10.0.0.0/24`.
4. Create an enabled Internet Gateway named `CNHS-Internet-Gateway`.
5. Create a separate route table named `CNHS-Public-Route-Table`. Add a route rule:
   - Target type: **Internet Gateway**
   - Destination CIDR: `0.0.0.0/0`
   - Target: `CNHS-Internet-Gateway`
6. Edit `CNHS-Public-Subnet` and set its route table to `CNHS-Public-Route-Table`.
7. In the subnet's security list, allow stateful ingress:
   - TCP 22 from the administrator's current public IP as a single-address CIDR (`x.x.x.x/32`). Update this if that public address changes.
   - TCP 80 from `0.0.0.0/0`.
   - TCP 443 from `0.0.0.0/0`.
8. Keep the default egress rule unless there is a reason to restrict it. Do not expose TCP 3000 (Node app) or TCP 5432 (PostgreSQL).
9. Confirm the subnet is Public, its route table is `CNHS-Public-Route-Table`, and the route table's rule targets the Internet Gateway.

## 4. Create the compute instance

1. Open **Compute → Instances → Create instance** and name it `CNHS-PORTAL`.
2. Select Oracle Linux 9 and `VM.Standard.A1.Flex`. Start with 1 OCPU and 6 GB memory, and verify the shape is marked **Always Free-eligible**.
3. Leave confidential computing, shielded boot options, and IPv6 off unless a later requirement calls for them.
4. Under **Networking**, select existing VCN `CNHS-VCN`, then existing subnet `CNHS-Public-Subnet`.
5. Automatically assign the private IPv4 address and turn on **Automatically assign public IPv4 address**.
6. Under **SSH keys**, generate a key pair and download the private key to a safe place. OCI will not show the private key again. Never put it in GitHub or in a stack variable.
7. Keep the default boot volume for the first deployment. Do not add a separate block volume unless needed.
8. Review the full configuration and estimated cost. Confirm remaining free-tier quotas before selecting **Create**.
9. If using **Save as stack**, save it only as a reusable configuration. It does not provision the VM or reserve capacity. Never include private SSH keys or passwords.

## 5. Connect from Windows after the VM is Available

1. On the instance details page, copy its public IPv4 address.
2. Open PowerShell on Windows and connect using the downloaded private key. Replace the path and address:

   ```powershell
   ssh -i "$env:USERPROFILE\Downloads\CNHS-PORTAL.key" opc@PUBLIC_IP
   ```

3. If Windows warns that the key permissions are too open, restrict access to the Windows account that owns the key, then retry. Never share or upload the private key.
4. Confirm the OS before installing packages:

   ```sh
   cat /etc/os-release
   ```

## 6. Install the Oracle Linux software

Run these commands on the VM. The app requires Node.js 20 or newer; Oracle Linux 9 currently provides Node.js 24 as an Application Stream. PostgreSQL 16 is used here.

```sh
sudo dnf update -y
sudo dnf install -y git curl
sudo dnf module install -y nodejs:24
sudo dnf module install -y postgresql:16
node --version
npm --version
```

Initialize and start PostgreSQL if it has not already been initialized:

```sh
sudo postgresql-setup --initdb
sudo systemctl enable --now postgresql
sudo systemctl status postgresql
```

Keep PostgreSQL listening only on localhost. Do not add a public security-list rule for port 5432.

## 7. Create the database and install the app

1. Create a database account and database. Generate a unique password and keep it private:

   ```sh
   sudo -u postgres psql
   ```

   At the PostgreSQL prompt:

   ```sql
   CREATE ROLE portal_user LOGIN PASSWORD 'replace-with-a-unique-long-password';
   CREATE DATABASE student_portal OWNER portal_user;
   \q
   ```

2. Create the app folder and clone the repository:

   ```sh
   sudo mkdir -p /opt/campus
   sudo chown opc:opc /opt/campus
   git clone https://github.com/kulfun/CNHS-PORTAL.git /opt/campus
   cd /opt/campus
   npm install --omit=dev
   ```

3. Create the private environment file:

   ```sh
   sudo install -m 600 /dev/null /etc/campus.env
   sudo nano /etc/campus.env
   ```

   Add these values, using the database password from step 1 and a unique session secret:

   ```dotenv
   NODE_ENV=production
   PORT=3000
   DATABASE_URL=postgresql://portal_user:URL_ENCODED_PASSWORD@127.0.0.1:5432/student_portal
   SESSION_SECRET=replace-with-at-least-32-random-characters
   TRUST_PROXY=true
   ```

   Generate a strong session secret with `openssl rand -hex 32`. URL-encode special characters in the database password used in `DATABASE_URL`. Do not commit this file.

## 8. Run the portal as a system service

```sh
sudo useradd --system --home /opt/campus --shell /usr/sbin/nologin campus
sudo chown -R campus:campus /opt/campus
sudo cp /opt/campus/deploy/campus.service /etc/systemd/system/campus.service
sudo systemctl daemon-reload
sudo systemctl enable --now campus
sudo systemctl status campus
```

The app initializes PostgreSQL tables and sample course/assignment/announcement content on its first run. Check logs if startup fails:

```sh
sudo journalctl -u campus -n 100 --no-pager
```

## 9. Configure the domain, HTTPS, and host firewall

1. Register or use a domain name and create a DNS **A record** pointing to the VM's public IPv4 address. A domain is needed for normal browser-trusted HTTPS with Caddy.
2. Install Caddy on Oracle Linux 9 using its official RHEL-compatible package instructions:

   ```sh
   sudo dnf install -y dnf-plugins-core
   sudo dnf copr enable -y @caddy/caddy
   sudo dnf install -y caddy
   ```

3. Set the domain in `/opt/campus/deploy/Caddyfile.example`, then install the active configuration:

   ```sh
   sudo cp /opt/campus/deploy/Caddyfile.example /etc/caddy/Caddyfile
   sudo nano /etc/caddy/Caddyfile
   ```

   The site block should use the real domain and reverse-proxy to `127.0.0.1:3000`.

4. Open the host firewall for web traffic and start Caddy:

   ```sh
   sudo systemctl enable --now firewalld
   sudo firewall-cmd --permanent --add-service=http
   sudo firewall-cmd --permanent --add-service=https
   sudo firewall-cmd --reload
   sudo systemctl enable --now caddy
   sudo systemctl reload caddy
   sudo systemctl status caddy
   ```

5. Keep the OCI network rules open for TCP 80 and 443. Do not open 3000 or 5432. Caddy obtains and renews a browser-trusted certificate when DNS points to the VM and the web ports are reachable.
6. Open `https://YOUR_DOMAIN`, register a test student, sign out, and sign in again. Test the PWA install option on a supported browser/device. The service worker caches the app shell, not authenticated API responses; student data requires a connection.

## 10. Updates, backups, and ongoing operations

- App status: `sudo systemctl status campus`
- App logs: `sudo journalctl -u campus -f`
- Restart after deploying updates: `sudo systemctl restart campus`
- Pull a reviewed GitHub update, reinstall dependencies, then restart the service. Back up the database before schema or data changes.
- Back up PostgreSQL regularly, then copy backups outside the VM and test restoring one. A backup only on the boot volume is lost if that volume is lost.
- Monitor boot-volume use and keep backups within the tenancy's free storage quota or account for the cost.
- Profile-picture uploads are **not implemented yet**: current profile circles show initials. When uploads are added, resize and validate image files, store files outside the web root or in OCI Object Storage, and store only a file key/path in PostgreSQL. OCI lists up to 20 GB of Always Free Object Storage across tiers, subject to tenancy limits.

## Before real school use

This repository is a starter/demo portal, not yet a complete production school system. It currently supports student self-registration with email/password and sample course content. It does not yet include school SSO, staff/admin controls, password-reset email, importing official school records, profile-photo uploads, or a full production privacy/security review. Do not place real student records in the portal until the school identity, access rules, data protection, backup/restore, and operational ownership have been reviewed and implemented.

## Official references

- [OCI Always Free resources and limits](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
- [OCI troubleshooting out-of-capacity errors](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/troubleshooting-out-of-host-capacity.htm)
- [OCI create an instance](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/launchinginstance.htm)
- [Oracle Linux 9 Application Streams](https://docs.oracle.com/en/operating-systems/oracle-linux/product-lifecycle/ol9_application_streams.html)
- [Caddy installation](https://caddyserver.com/docs/install)
