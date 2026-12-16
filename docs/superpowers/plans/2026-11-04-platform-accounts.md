# P2a Platform Accounts Implementation Plan

Goal: independent explicit platform grants, user suspension/reactivation and immutable operation history without private customer access.
Spec: `docs/superpowers/specs/2026-11-04-platform-accounts-design.md`.
Architecture: existing auth and database, explicit grant/status/action models and0024; no platform workspace/default user/HTTP privilege grants. Existing workspace roles untouched.

- [x] Read originalP/role matrix/auth/session/marketplace baselines; closeP1first; decide separateidentity and security boundaries. Ask first public admin target asynchronously, no grant until confirmed.
- [x] Backend RED→GREEN3models/0024/API/CLI/capability/auth checks; realPG concurrency/rollback/session/oldsource regressions; frozen DTO and migration hash.
- [x] UI scoped platform userlist/detail/history/explicit status confirmation/unknown+version guards, identity/read-generation/current-denial safety, HTTP/Node/fourwidth tests.
- [x] Parent login helper/auth capability/independent route and real generated schema; isolate real API test schema+actual browser flows, no original account elevation.
- [x] Backup/original hashes then0024publicmigration after independentPGgreen. No irreversible data changes or unrelated service restarts.
- [ ] Activation only: explicit public first grant after author confirms the account. No target confirmed as of isolated acceptance; this is not authorized by passing tests.
- [x] One independent source/pixelreview+finitefixes, final auth/workspace/source/Node/browser/build checks and canonicaldocs. Record publicgrant activation separately, don't claim wholeP/platformrolecomplete.
- [x] Read P2b remaining publicmoderation/complaints/exceptions/usage and plan next without inventing model jobs or statistics. Readings and remaining design decisions are recorded in `2026-11-04-platform-governance-handoff.md`; not an implementation claim.
