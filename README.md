# RoadGrid CRM

```
roadgrid-crm/
├── frontend/   React + TypeScript (unchanged UI — same pages/components/routes)
└── backend/    Node.js + Express + TypeScript + PostgreSQL API (new)
```

Start with `backend/README.md` — it covers installing PostgreSQL, running the
migration, seeding demo data (including one login per role), and starting the
API. Then `frontend/.env.example` → `.env` and `npm run dev` for the UI.

Demo logins after seeding:

| Role          | Email                       | Password        |
|---------------|-------------------------------|-------------------|
| ADMIN         | admin@roadgrid.in             | Admin@12345      |
| SUPPORT_AGENT | support@roadgrid.in           | Support@12345    |
| MANAGER       | manager@roadgrid.in           | Manager@12345    |
| ENGINEER      | rahul.engineer@roadgrid.in    | Engineer@12345   |
