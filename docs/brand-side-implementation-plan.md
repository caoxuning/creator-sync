# Brand-side implementation plan

**Goal:** Complete the internally executable brand-side workflow and unify the approved design language, without pretending creator-side or payment services exist.
**Architecture:** Existing FastAPI modular monolith with PostgreSQL migrations and authenticated private catalog images; Next.js feature components and generated OpenAPI types.
**Spec:** docs/module-04-contract.md. User authorized direct execution; no repeated approval gates, Git commits or unrelated project edits.

## Tasks and ownership

- [x] 1. Backend worker: write and observe failing real-PG tests, implement Module04 schema/migration/routes/services and source deletion guards; export OpenAPI. Own apps/api only. Retain original311 tests.
- [x] 2. Workflow frontend worker: implement briefs, recorded proposals, projects/tasks/submissions/reviews/changes and partner pages against contract. Own components/brand-workflow, lib/brand-workflow.ts, new briefs/projects/partners routes only. Include exact labels and safe form states, real API only.
- [x] 3. Parent: implement unified shell/theme, overview, real image library/favorites, plan conversion cross-link, root/workspace switching. Write failing browser navigation/workflow tests before wiring pages. Own remaining web files, browser tests, docs.
- [x] 4. Integrate actual OpenAPI types, apply migration using project-owned scripts, restart owned servers, run original+new PG/browser/unit suites and production build. No silently skipped DB cases.
- [x] 5. Independent static and screenshot review; reproduce findings before fixes. Four real viewport captures, zero overflow at390/1024. Update single user guide, ledger and verification, provide preview plus honest remaining boundaries.

## Boundary checks

Backend and workflow frontend share API names only; binding contract is above, no overlapping files. Parent alone changes shell/generated-api/types/api errors/shared primitives. Backend may extend test_integration exact table list, not delete old assertions. Existing catalog image references are reused with FK deletion protection. New statuses never imply external contact, funds transferred or AI success. No automatic seeding into user data.
