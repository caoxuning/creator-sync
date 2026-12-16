# P1 Reporting Implementation Plan

Goal: implement the original P own-workspace reporting slice, with source-reconciled counts and CSV; platform governance remains P2.
Spec: `docs/superpowers/specs/2026-11-04-reporting-design.md`.
Architecture: existing module-monolith, no new business facts/migration. Four read projections, manager-only, current own-party sources, period semantics fixed before aggregation.
Tech stack: current FastAPI/SQLAlchemy/PostgreSQL and Next/React/TS, stdlib csv, existing Lucide/UI.

- [x] Read original P and actual cooperation/submission/mapping/task/finance data, auth/scope locks and actual routes. Record current-statistics vs historical-fact limits, privacy and period rules; O2 closed first.
- [x] Backend tests RED then four projections, page/CSV/DTO/routes, realPG GREEN including zero-write and source/period invariants. One worker write set apps/api plus its report, no public migration/service/Git.
- [x] UI tests RED then report date range/applied values/tabs/summary/source details/pagination/export, stale/current denial isolation and four-width GREEN. Separate new reporting files only.
- [x] Parent manager-only navigation/entry/debug/route, actual generated aliases, real JSON/CSV/source-link/role E2E. No first party seed overwrites.
- [x] Independent one source/pixel review plus finite fixes; final affected API/Node/browser/build, original fingerprints and both services. Sync single guide/role/contract/ledger/verification, no full role/wholeP claim.
- [x] Read remaining P2 platform identity/moderation/complaint/error/usage scope and prepare next implementation, preserve unfinished K/Q/R rather than silently deleting them. P2a uses its own spec/plan; P2b readings remain in the governance handoff.
