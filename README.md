# Mata Hari MVP-01 (prototype)

A working prototype of **Mata Hari V2, MVP-01**: a secure, database-driven environment for campaign
personnel administration (The Machinery), election watchers (The Watchers), polling (The Poll) and
purpose-limited voter-registration verification (The Verifier).

> **Prototype with fictional data only.** No real voter, personnel or survey records are used. COMELEC and
> SurveyMonkey integrations are simulated until lawful access is confirmed.

## Build plan

| Step | Scope | Status |
| --- | --- | --- |
| 1 | Foundation: principal and election selection, roles, principal isolation, approvals queue, audit trail | ✅ Done |
| 2 | The Machinery, plus The Verifier as a simulated shared service | ✅ Done |
| 3 | The Watchers: precinct reference versions, watcher registry, qualification review, assignments with conflict detection, signed appointment documents and HITL confirmation | ✅ Done |
| 4 | The Poll: research projects and waves, SurveyMonkey CSV/Excel import (identity columns dropped in the browser), quality control with HITL exclusions and wave validation, raking weights, toplines with margins of error, suppressed cross-tabs, wave comparison, enumerator monitoring, separate eligibility checks and seven exports | ✅ Done |

## Stack

- Next.js 16 (App Router, server actions), React 19, TypeScript, Tailwind CSS 4
- PostgreSQL via Drizzle ORM: Supabase in deployed environments, in-memory PGlite in demo mode and tests
- Hosting: Vercel

## Run locally

```bash
npm install
npm run dev        # demo mode: in-memory database, seeded with fictional data
npm test           # permission and principal-isolation tests
npm run lint
npm run typecheck
```

Open http://localhost:3000 and pick a demo account. Each account has a different role (system
administrator, principal, machinery administrator, DPO, ...) and sees different principals and modules.

## Database

- Schema: `src/db/schema.ts`. Migrations: `drizzle/` (generate with `npm run db:generate`).
- `npm run build` applies migrations and seeds fictional data first **if** a database URL is configured,
  so a Vercel deploy needs no manual database step.
- Without a database URL the app runs in demo mode on an in-memory Postgres (PGlite). Changes reset
  when the server restarts.

## Deploy (Vercel + Supabase)

1. Import this repo in Vercel (framework preset: Next.js).
2. In the Vercel project, add the Supabase integration (Storage → Supabase) and connect it to this project.
   It sets `POSTGRES_URL` and `POSTGRES_URL_NON_POOLING`, which the app picks up automatically.
3. Add `SESSION_SECRET` (any long random string) and optionally `DEMO_ACCESS_CODE`.
4. Redeploy. The build migrates and seeds the database.
5. Keep the functions next to the database. `vercel.json` pins Vercel Functions to `sin1` (Singapore),
   the region of the Supabase project. Every page makes several database round trips, so a function
   running in the default US region adds roughly 0.2 s per round trip. If the Supabase project moves,
   change `regions` in `vercel.json` to the closest Vercel region.

## Security model (prototype)

- Every principal-scoped page goes through `requireWorkspace()` in `src/lib/access.ts`, which refuses
  principals the user is not granted (returns 404 so existence isn't revealed) and checks the role
  permission matrix in `src/lib/roles.ts`.
- Approval decisions, sign-ins and workspace entries are written to `audit_logs`.
- Demo sign-in replaces real authentication for review purposes. Production will use Supabase Auth.
