# Module 01 frontend handoff

## Scope

All authored changes are inside `apps/web`. No API, root package, lock,
runtime script, root README, commit, or branch changes were made by this agent.
Dependencies were installed by main. The generated OpenAPI declaration was
created by main and is consumed without editing it.

## Implemented

- Login, registration, protected account/workspace routes, cookie-only sessions,
  logout, account name updates, immutable email display.
- Workspace listing, creation, route-ID switching, read/edit settings, non-owner leave.
- Member listing, role changes and removal with owner/admin/self restrictions.
- Invitation creation, one-time raw-link display, copy, history, revoke,
  public preview and authenticated acceptance. Pending tokens use sessionStorage,
  links use fragments, and successful acceptance clears the saved token.
- Chinese labels and centralized backend error-code translations. Unknown codes
  fall back to Chinese HTTP-status messages; raw server messages are not rendered.
- Radix modal/confirmation primitives, initial field focus and return focus,
  semantic forms/timestamps, password visibility tooltip, responsive member rows.
- All requested data-testid attributes are present.
- API response/list models alias generated `components.schemas` directly.

## Verification performed on 2026-10-26

- PowerShell 7.6.9, Node 24.15.0, Next 16.4.3, React 19.3.1.
- `npm run typecheck --workspace apps/web`: passed after final source changes.
- `npm test --workspace apps/web`: 10/10 passing. Covers permission gates,
  invitation state/fragment/session handoff/cleanup, storage denial, localized
  backend errors, network failures, same-origin cookies/body-only tokens, and
  session expiry during account updates.
- `npm run build --workspace apps/web`: passed after generated schema aliases and
  Chinese error mapping. A subsequent one-line change also broadcasts `/auth/me`
  401 responses to the protected boundary; its regression test and typecheck pass.
  Main should include that change in its final coordinated production build.
- `node apps/web/tests/ui-check.mjs` (run from repository root with adjusted path,
  or `node tests/ui-check.mjs` from this workspace): passed using installed Edge.
  It launches a temporary production preview on a free port and stops it on exit.
- A real unavailable API request returned HTTP 500 from the proxy. Login rendered
  a retryable Chinese error and had no horizontal overflow. This is evidence of
  unavailable-service handling, not a PostgreSQL failure/integration result.
- Explicit contract-fixture browser checks passed for password visibility,
  dialog focus/Escape/return focus, role-specific actions, route-ID workspace
  switching, new-only invitation links, invite-to-login-to-accept handoff,
  acceptance cleanup, empty localStorage and expired-invitation rejection.
- Member screenshots and measured document horizontal overflow: 0 at
  1920x1080, 1440x900, 1024x768 and 390x844.
- Screenshots in `apps/web/artifacts/frontend/` are generated test artifacts with
  explicit fixture accounts, not real data or evidence of database integration.

## Remaining verification / coordination

- Main owns actual PostgreSQL-backed Playwright E2E and final runtime startup.
  This frontend agent has not claimed real database integration or session
  persistence across backend restarts.
- No preview process from the frontend checks remains running. Main may start
  its managed preview. Avoid concurrent production builds against `.next`.
- An independent visual judge was not available to this agent. Desktop/mobile
  screenshots were viewed locally; main can perform the independent review.
- Docker runtime availability remains a main/environment concern. No system
  installation, elevation or restart was performed by this agent.

## Exact authored file inventory (relative to apps/web)

```text
.gitignore
package.json
tsconfig.json
next-env.d.ts
next.config.ts
src/lib/types.ts
src/lib/domain.ts
src/lib/api.ts
src/lib/use-resource.ts
src/components/ui.tsx
src/components/session.tsx
src/components/auth-form.tsx
src/components/shell.tsx
src/components/workspaces.tsx
src/components/account.tsx
src/components/workspace-settings.tsx
src/components/members.tsx
src/components/invite.tsx
src/app/globals.css
src/app/layout.tsx
src/app/page.tsx
src/app/login/page.tsx
src/app/register/page.tsx
src/app/invite/page.tsx
src/app/error.tsx
src/app/not-found.tsx
src/app/(protected)/layout.tsx
src/app/(protected)/workspaces/page.tsx
src/app/(protected)/account/page.tsx
src/app/(protected)/app/[workspaceId]/layout.tsx
src/app/(protected)/app/[workspaceId]/page.tsx
src/app/(protected)/app/[workspaceId]/members/page.tsx
src/app/(protected)/app/[workspaceId]/settings/page.tsx
tests/domain.test.mjs
tests/api.test.mjs
tests/ui-check.mjs
VERIFICATION.md
```

`next-env.d.ts` was initially scaffolded here and subsequently updated by Next.
`src/lib/generated-api.d.ts` is main-owned generated input, not authored here.
