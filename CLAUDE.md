@AGENTS.md

# Mata Hari MVP-01

- Spec: MATA_HARI_V2_MVP01_Final.docx (in the Claude project files). Build follows the step plan in README.md.
- Fictional data only. Never add real names of voters, candidates or personnel; geography names are fine.
- Principal isolation: every principal-scoped query must start from `requireWorkspace()` / `loadWorkspace()`
  in `src/lib/access.ts` and filter by the returned principal and election ids.
- Every mutation writes an audit entry via `logAudit()`; anything that becomes "official" goes through
  `approval_requests` (human-in-the-loop).
- Schema changes: edit `src/db/schema.ts`, then `npm run db:generate`. Add seed data in `src/db/seed.ts`.
- Before pushing: `npm run lint && npm run typecheck && npm test && npm run build`.
