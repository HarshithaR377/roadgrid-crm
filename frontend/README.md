# RoadGrid CRM — React + TypeScript + Vite

A production-structured frontend for RoadGrid's EV charger complaint & service
CRM. Same UI, layout, colors, and workflows as the original HTML prototype —
rebuilt as a typed, componentized, API-ready React app.

## Stack

- **React 19 + TypeScript** — strict typing across the whole domain model
- **Vite** — dev server & build
- **React Router** (`HashRouter`) — client-side routing between all 9 modules
- **No UI framework** — the original hand-written CSS (`src/styles/global.css`)
  is preserved byte-for-byte; components are plain, typed React

## Getting started

```bash
npm install
npm run dev       # start the dev server
npm run build     # type-check + production build to dist/
npm run preview   # preview the production build locally
```

## Project structure

```
src/
  types/        Domain types: Customer, Charger, Ticket, Engineer,
                WarrantyRecord, ServiceHistoryRecord, shared enums
  data/         Seed/mock data + the in-memory "database" (data/db.ts)
                that stands in for a real backend today
  services/     Async, API-ready functions — see below
  context/      CrmDataContext (global data + refresh), ToastContext,
                RaiseTicketContext (owns the global Raise Ticket modal)
  components/
    common/     Icon, Badge, Avatar, Modal/ActionModal, SlideOver,
                DataTable<T>, EmptyState — generic, reusable, typed
    charts/     DonutChart, BarChart, HBarList, LineSpark (hand-rolled SVG)
    layout/     Sidebar, Topbar, AppLayout (router outlet)
    tickets/    RaiseTicketModal, TroubleshootingPanel, CommunicationPanel,
                TicketTimeline, SlaBox, WarrantyPill
  pages/        One file per route/module (Dashboard, Customers, 
                CustomerDetail, Chargers, Tickets, TicketDetail, Engineers,
                Warranty, ServiceHistory, Reports, Settings)
  utils/        Pure helpers: date formatting, SLA calculation, warranty
                calculation, status/priority badge tones
```

No page or component ever imports mock data directly — everything goes
through `src/services/*`, which is the seam for a real backend.

## Service layer (ready for a real API)

Every function in `src/services/` is `async` and already behaves like a
network call (it resolves through a simulated-latency helper in
`services/apiClient.ts`). Components already handle loading/async state
correctly, so swapping mock data for a real backend requires **no changes
to any page or component** — only to the service functions themselves.

Key functions:

```ts
getCustomers(), getCustomerById(id), searchCustomers(query)
getChargers(), getChargerById(id), getChargersByCustomer(customerId)
getEngineers(), getEngineerById(id)

getTickets(filters), getTicketById(id)
createTicket(input)
updateTicket(id, patch)
assignEngineer(ticketId, engineerId)
changeTicketStatus(id, status)
changeTicketPriority(id, priority)
addComment(ticketId, text)
uploadAttachment(ticketId)
updateTroubleshootingStep(ticketId, stepIndex, result)
saveServiceNote(ticketId, note)
escalateTicket(ticketId, payload)
resolveTicket(ticketId)
closeTicket(ticketId)
sendCommunication(ticketId, channel, message)

getWarrantyRecords()
getServiceHistory()
getDashboardStats(), getStatusDistribution(), getCategoryDistribution(),
getTicketsOverTime(), getReportsBundle()
```

### Connecting a real backend later

1. Set `VITE_API_BASE_URL` in a `.env` file to point at your REST API.
2. In each `src/services/*.ts` file, replace the body of each function with
   a `fetch(`${API_BASE_URL}/...`)` call — keep the same function signature
   and return type, so no page/component needs to change.
3. Retire `src/data/db.ts` (the in-memory mock store) once the backend is
   live — it's the only file that simulates persistence.
4. The types in `src/types/` map directly onto a normalized PostgreSQL
   schema: `customers`, `chargers`, `engineers`, `tickets`
   (with `ticket_timeline`, `ticket_comments`, `ticket_communications`,
   `ticket_troubleshooting_steps` as related tables).

## State management

`CrmDataContext` loads all customers/chargers/engineers/tickets once via the
service layer and exposes `refreshAll()`. Every mutating action (ticket
create/update/assign/escalate/resolve/etc.) calls its service function and
then `refreshAll()`, so every screen — Dashboard stats, Tickets list,
Customer profiles, Reports — always reflects the latest state.

## Main workflow

Customer → Select Charger → Raise Complaint → Create Ticket → Generate
Ticket ID → Assign Engineer → Troubleshooting → Add Notes → Resolve →
Notify Customer → Close Ticket, with the ticket status machine:

```
New → Assigned → In Progress → Waiting for Customer → Escalated → Resolved → Closed
```

Every action updates the ticket's activity timeline in real time.
