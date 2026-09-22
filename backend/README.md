# RoadGrid CRM — Backend

Node.js + Express + TypeScript + PostgreSQL API for the RoadGrid CRM frontend
(`../frontend`, or wherever you've placed the React app). It implements customers,
chargers, engineers, the full ticket/complaint workflow, warranty tracking, service
history, dashboard/report stats, and JWT authentication with role-based access.

```
roadgrid-crm/
├── frontend/   ← existing React + TypeScript app (unchanged UI)
└── backend/    ← this project
```

## 1. Install dependencies

```bash
cd backend
npm install
```

## 2. Configure PostgreSQL

Create a database and a user (adjust names/passwords as you like):

```sql
CREATE USER roadgrid_user WITH PASSWORD 'roadgrid_pass';
CREATE DATABASE roadgrid_crm OWNER roadgrid_user;
```

Copy the env template and fill in your values:

```bash
cp .env.example .env
```

`.env`:
```
PORT=4000
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173
DATABASE_URL=postgresql://roadgrid_user:roadgrid_pass@localhost:5432/roadgrid_crm
JWT_SECRET=change_this_to_a_long_random_string
JWT_EXPIRES_IN=8h
```

## 3. Create the schema

```bash
npm run migrate
```

This runs `src/db/schema.sql` against `DATABASE_URL`. It's idempotent — safe to
re-run (uses `CREATE TABLE IF NOT EXISTS` / `DO $$ ... EXCEPTION WHEN duplicate_object`
guards around enum types).

## 4. Seed demo data

```bash
npm run seed
```

This inserts sample customers, chargers, engineers, three tickets at different
workflow stages, and one login per role. **Demo logins:**

| Role          | Email                          | Password         |
|---------------|---------------------------------|-------------------|
| ADMIN         | admin@roadgrid.in              | Admin@12345       |
| SUPPORT_AGENT | support@roadgrid.in            | Support@12345     |
| MANAGER       | manager@roadgrid.in            | Manager@12345     |
| ENGINEER      | rahul.engineer@roadgrid.in     | Engineer@12345    |

Change these passwords (or delete the seeded users) before using this anywhere
beyond local development.

## 5. Run the backend

```bash
npm run dev      # ts-node + nodemon, auto-restarts on file changes
# or
npm run build && npm start   # compiled production build
```

The API listens on `http://localhost:4000` by default. `GET /health` returns
`{ "status": "ok" }` once it's up.

## 6. Connect the frontend

In the frontend project:

```bash
cp .env.example .env   # sets VITE_API_BASE_URL=http://localhost:4000/api
npm install
npm run dev
```

`src/services/*.ts` now call this API instead of the old in-memory mock
(`src/data/db.ts`, which is no longer used but left in place). No pages or
components were changed — the service layer kept the exact same function
signatures. The only additions on the frontend are:
- `src/services/apiClient.ts` — fetch wrapper, JWT storage, error handling
- `src/services/authService.ts`, `src/context/AuthContext.tsx`, `src/pages/LoginPage.tsx`
- `App.tsx` now gates the existing routes behind a logged-in session, and the
  Topbar's existing "Sign Out" menu item is wired to actually sign out.

Log in with any of the demo accounts above.

---

## API reference

All routes are prefixed with `/api` and (except `/api/auth/login`) require
`Authorization: Bearer <token>`.

### Auth
| Method | Path            | Roles        | Notes                                   |
|--------|-----------------|--------------|------------------------------------------|
| POST   | /auth/login     | public       | `{ email, password }` → `{ token, user }` |
| POST   | /auth/register  | ADMIN        | Provision a new login                    |
| GET    | /auth/me        | any          | Current user                             |

### Customers
| Method | Path              | Roles                  |
|--------|-------------------|-------------------------|
| GET    | /customers        | any (supports `?q=`)   |
| GET    | /customers/:id    | any                     |
| POST   | /customers        | ADMIN, SUPPORT_AGENT    |
| PUT    | /customers/:id    | ADMIN, SUPPORT_AGENT    |

### Chargers
| Method | Path                        | Roles                |
|--------|------------------------------|-----------------------|
| GET    | /chargers (`?customerId=`)  | any                   |
| GET    | /chargers/:id               | any                   |
| POST   | /chargers                   | ADMIN, SUPPORT_AGENT  |
| PUT    | /chargers/:id               | ADMIN, SUPPORT_AGENT  |

### Engineers
| Method | Path                  | Roles              |
|--------|------------------------|---------------------|
| GET    | /engineers             | any                 |
| GET    | /engineers/:id         | any                 |
| POST   | /engineers             | ADMIN               |
| PUT    | /engineers/:id/status  | ADMIN, ENGINEER     |

### Tickets
| Method | Path                          | Roles                                    |
|--------|--------------------------------|--------------------------------------------|
| GET    | /tickets (filters below)      | any (ENGINEER auto-scoped to own tickets) |
| GET    | /tickets/:id                  | any (ENGINEER: only if assigned to them)  |
| POST   | /tickets                      | ADMIN, SUPPORT_AGENT                      |
| PUT    | /tickets/:id                  | ADMIN, SUPPORT_AGENT, ENGINEER, MANAGER   |
| POST   | /tickets/:id/assign           | ADMIN, SUPPORT_AGENT, MANAGER             |
| POST   | /tickets/:id/comments         | ADMIN, SUPPORT_AGENT, ENGINEER, MANAGER   |
| POST   | /tickets/:id/attachments      | ADMIN, SUPPORT_AGENT, ENGINEER            |
| POST   | /tickets/:id/troubleshooting  | ADMIN, ENGINEER                           |
| POST   | /tickets/:id/service-note     | ADMIN, ENGINEER                           |
| POST   | /tickets/:id/escalate         | ADMIN, SUPPORT_AGENT, ENGINEER, MANAGER   |
| POST   | /tickets/:id/resolve          | ADMIN, ENGINEER                           |
| POST   | /tickets/:id/close            | ADMIN, SUPPORT_AGENT, MANAGER             |
| PUT    | /tickets/:id/status           | ADMIN, SUPPORT_AGENT, ENGINEER, MANAGER   |
| PUT    | /tickets/:id/priority         | ADMIN, SUPPORT_AGENT, MANAGER             |
| POST   | /tickets/:id/communications   | ADMIN, SUPPORT_AGENT, MANAGER             |

`GET /tickets` filters: `q`, `status`, `priority`, `category`, `engineerId`,
`customerId`, `chargerId`.

### Warranty, service history, dashboard, reports
| Method | Path                                | Roles |
|--------|--------------------------------------|-------|
| GET    | /warranty                            | any   |
| GET    | /service-history                     | any   |
| GET    | /dashboard                           | any   |
| GET    | /dashboard/status-distribution       | any   |
| GET    | /dashboard/category-distribution     | any   |
| GET    | /dashboard/tickets-over-time?days=14 | any   |
| GET    | /reports                             | any   |

---

## Database relationships

```
customers 1───* chargers 1───* tickets *───1 engineers
                                  │
                                  ├──* ticket_activities        (the ticket "timeline")
                                  ├──* ticket_comments
                                  ├──* ticket_communications
                                  ├──* ticket_troubleshooting_steps
                                  ├──* attachments
                                  ├──* ticket_assignments       (assignment history)
                                  └──1 service_history          (on resolve)

users ──0..1── engineers   (a login can represent an engineer)
```

See `src/db/schema.sql` for full column definitions, constraints, and indexes.

## Business logic implemented

- **Ticket numbers**: `RG-TKT-<year>-<00001>`, generated from a per-year sequence
  table (`ticket_number_sequence`), so numbering never collides under concurrent
  ticket creation.
- **SLA hours** by priority and **troubleshooting checklists** by category are
  defined once in `src/utils/domain.ts` and applied when a ticket is created.
- **Denormalized fields** (`customer.activeTickets`, `customer.warrantyStatus`,
  `engineer.openTicketsCount`/`totalTickets`) are computed live via SQL joins on
  every read rather than stored and kept in sync — simpler and always correct.
- **Warranty status** (`Active` / `Expiring Soon` ≤60 days / `Expired`) is derived
  from `warranty_end` at request time, never hardcoded.
- **Ticket workflow**: every status change, assignment, comment, escalation,
  resolution, and closure appends an entry to `ticket_activities`, which is what
  the frontend's Ticket Detail timeline renders.
- **Role-based authorization** is enforced in the route layer
  (`requireRole(...)` middleware) and, for engineers, again in the controller
  (`assertAccessible`) so an engineer can only act on tickets assigned to them —
  this cannot be bypassed by calling the API directly, unlike frontend-only checks.

## Error handling

- Zod validates every request body; failures return `400` with field-level
  details.
- Unknown IDs return `404`.
- Missing/invalid/expired JWTs return `401`; insufficient role returns `403`.
- Postgres constraint violations (unique/foreign-key/invalid-input) are mapped to
  clean `409`/`400` responses instead of leaking raw database errors.
- Everything else falls through to a generic `500` with the details logged
  server-side only.

## Next steps / things intentionally left out

- File upload storage for attachments (the API currently only records
  attachment metadata — `name`/`type` — to match what the frontend already
  sends; wiring real file storage, e.g. S3-compatible storage, is a natural
  next step).
- Rate limiting / refresh tokens (access tokens currently just expire after
  `JWT_EXPIRES_IN` and require a fresh login).
- Automated tests.
