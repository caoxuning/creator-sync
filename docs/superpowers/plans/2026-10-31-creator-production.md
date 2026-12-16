# Creator Production Implementation Plan

> Execute the user-approved project/delivery flow with test-driven development. No commits or branch changes.

**Goal:** Confirmed creator cooperation becomes real assigned production, private drafts, formal versions, brand review and closeout.
**Architecture:** Separate creator-private tasks/uploads; publish immutable copies through existing BrandTask/BrandSubmission. Reuse brand quantity acceptance and archive rules. Server controls all authority.
**Tech Stack:** Existing FastAPI/SQLAlchemy/PostgreSQL; Next.js/React/TypeScript, current design tokens and Lucide.
**Spec:** docs/superpowers/specs/2026-10-31-creator-production-design.md

## Tasks

- [x] 1. Backend contract and isolated PG red tests: production schemas/routes/services, new models and0009 migration; confirm legacy APIs deny external mirror edits, quantity/review/closeout works.
- [x] 2. Creator navigation/home and independent project pages: pure role/action/navigation tests first, responsive list/detail, draft uploads, assignment, version history and confirmation dialogs.
- [x] 3. Real migration and integration: backup local PG before applying head, generate OpenAPI/frontend types, preserve original workspace and services.
- [x] 4. Browser end-to-end: creator manager/member/viewer and brand review; save draft invisible to brand, submit, request revision, resubmit, accept required images, creator completion and brand archive.
- [x] 5. Independent code/pixel review; fix scoped findings, update canonical feature/role/verification docs and report honest remaining boundaries.

## Verification Commands

Use PowerShell7 login:false. Set TEST_DATABASE_URL from existing local config without printing it. Run new production PG tests then affected brand/cooperation regressions. Run web Node tests with real initializer harness, typecheck and isolated production build. Playwright on9001/9002 with a dedicated output directory. Measure1024/390 document overflow0 and inspect actual screenshots. All necessary sessions must finish; preserve unrelated3000/8000 services.
