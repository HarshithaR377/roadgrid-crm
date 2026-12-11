# ROADGRID CRM

The project has a React frontend and a Node.js/Express API backed by PostgreSQL.
Run the following commands from the project root in PowerShell.

**Live site:** https://crm.35-200-133-136.sslip.io (see [Live server](#live-server) below).

## First-time setup

1. Install and start PostgreSQL. In `psql`, create a local database and user:

   ```sql
   CREATE USER roadgrid_user WITH PASSWORD 'roadgrid_pass';
   CREATE DATABASE roadgrid_crm OWNER roadgrid_user;
   ```

2. Install the project dependencies and create local environment files:

   ```powershell
   npm install
   Copy-Item backend\.env.example backend\.env
   Copy-Item frontend\.env.example frontend\.env
   ```

3. Edit `backend\.env` and set `DATABASE_URL` to
   `postgresql://roadgrid_user:roadgrid_pass@localhost:5432/roadgrid_crm`.
   Change `JWT_SECRET` to a long random value.

4. Create the tables and demo accounts:

   ```powershell
   npm run migrate
   npm run seed
   ```

## Run the application

From the project root, start both the API and frontend:

```powershell
npm run dev
```

Open `http://localhost:5173` in your browser. The API listens on
`http://localhost:4000`.

The services can also be started separately with `npm run dev:backend` and
`npm run dev:frontend`. See [backend/README.md](./backend/README.md) for more
database and API details.

Demo logins after seeding:

| Role          | Email                       | Password        |
|---------------|-------------------------------|-------------------|
| ADMIN         | admin@roadgrid.in             | Admin@12345      |
| SUPPORT_AGENT | support@roadgrid.in           | Support@12345    |
| MANAGER       | manager@roadgrid.in           | Manager@12345    |
| ENGINEER      | rahul.engineer@roadgrid.in    | Engineer@12345   |

These demo accounts are for local development only. Remove them on the live server.

## Live server

The CRM runs on one Google Cloud VM (`roadgrid-server`, `asia-south1-a`, static IP
`35.200.133.136`). nginx serves the built frontend from `/var/www/roadgrid` and forwards
`/api/` to the backend on port 4000, which pm2 runs as `roadgrid-api`. HTTPS comes from
Let's Encrypt (certbot renews it automatically).

- Website: https://crm.35-200-133-136.sslip.io
- API: https://crm.35-200-133-136.sslip.io/api

The live address is set in these files on the server (they are not in git):

| File | Setting |
|------|---------|
| `backend/.env` | `CORS_ORIGIN=https://crm.35-200-133-136.sslip.io` |
| `backend/.env` | `APP_BASE_URL=https://crm.35-200-133-136.sslip.io` (links in emails) |
| `backend/.env` | `NODE_ENV=production`, `TRUST_PROXY=1` |
| `frontend/.env.production` | `VITE_API_BASE_URL=https://crm.35-200-133-136.sslip.io/api` |

If the address changes (for example to a real domain), update all of these, the
`server_name` in `/etc/nginx/sites-available/roadgrid`, run
`sudo certbot --nginx -d <new address>`, then redeploy.

To deploy new code, push to GitHub and run this on the server:

```bash
cd ~/roadgrid-crm && git pull && npm install && cd backend && npm run build && npm run migrate && pm2 restart roadgrid-api && cd ../frontend && npm run build && sudo cp -r dist/* /var/www/roadgrid/
```
