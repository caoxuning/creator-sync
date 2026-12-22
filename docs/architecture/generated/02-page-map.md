# Current Page Map

Generated from current source, not business acceptance. No database was connected; metadata is model design, not verified deployed DDL. Migration heads are read from files, not alembic_version. No credential values or business rows are read.

Content SHA256: `fa4c56e93d5a216ef00cb26d41721ecc60d5704ac68c674af13e890c7f569e2a`

Backend authorization is authoritative. Classification is routing/purpose evidence, not role acceptance. Protected pages inherit the session layout; dev gates are source-specific. /design-lab is a public sample, not a security boundary.

Total page.tsx files: 50. Route groups are excluded; dynamic segments stay literal.

| Path Template | Class | Auth Boundary | Source |
| --- | --- | --- | --- |
| / | public | No protected route-group layout; endpoint authorization still applies | apps/web/src/app/page.tsx |
| /account | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/account/page.tsx |
| /app/[workspaceId] | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/page.tsx |
| /app/[workspaceId]/assets | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/assets/page.tsx |
| /app/[workspaceId]/audit | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/audit/page.tsx |
| /app/[workspaceId]/briefs | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/briefs/page.tsx |
| /app/[workspaceId]/briefs/[briefId] | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/briefs/[briefId]/page.tsx |
| /app/[workspaceId]/catalog | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/catalog/page.tsx |
| /app/[workspaceId]/cooperations/[id] | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/cooperations/[id]/page.tsx |
| /app/[workspaceId]/cooperations/[id]/changes | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/cooperations/[id]/changes/page.tsx |
| /app/[workspaceId]/cooperations/list | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/cooperations/list/page.tsx |
| /app/[workspaceId]/engagements | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/engagements/page.tsx |
| /app/[workspaceId]/engagements/[id] | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/engagements/[id]/page.tsx |
| /app/[workspaceId]/finance | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/finance/page.tsx |
| /app/[workspaceId]/library | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/library/page.tsx |
| /app/[workspaceId]/marketplace | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/marketplace/page.tsx |
| /app/[workspaceId]/members | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/members/page.tsx |
| /app/[workspaceId]/messages | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/messages/page.tsx |
| /app/[workspaceId]/notifications | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/notifications/page.tsx |
| /app/[workspaceId]/overview | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/overview/page.tsx |
| /app/[workspaceId]/partners | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/partners/page.tsx |
| /app/[workspaceId]/plans | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/plans/page.tsx |
| /app/[workspaceId]/profile | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/profile/page.tsx |
| /app/[workspaceId]/projects | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/projects/page.tsx |
| /app/[workspaceId]/projects/[projectId] | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/projects/[projectId]/page.tsx |
| /app/[workspaceId]/projects/[projectId]/creative | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/projects/[projectId]/creative/page.tsx |
| /app/[workspaceId]/projects/[projectId]/pages/[taskId] | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/projects/[projectId]/pages/[taskId]/page.tsx |
| /app/[workspaceId]/reports | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/reports/page.tsx |
| /app/[workspaceId]/resources | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/resources/page.tsx |
| /app/[workspaceId]/settings | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/settings/page.tsx |
| /app/[workspaceId]/work | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/app/[workspaceId]/work/page.tsx |
| /complaints | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/complaints/page.tsx |
| /design-lab | dev | Design-only sample route; dev classification is purpose, not an auth gate; publicly routable | apps/web/src/app/design-lab/page.tsx |
| /dev/c-accounts | dev | apps/web/src/app/dev/c-accounts/page.tsx -> server-only development/loopback allowlist gate; not a customer portal | apps/web/src/app/dev/c-accounts/page.tsx |
| /dev/creator-roles | dev | apps/web/src/app/dev/creator-roles/page.tsx -> server-only development/loopback allowlist gate; not a customer portal | apps/web/src/app/dev/creator-roles/page.tsx |
| /dev/project | dev | apps/web/src/app/dev/project/page.tsx -> server-only development/loopback allowlist gate; not a customer portal | apps/web/src/app/dev/project/page.tsx |
| /dev/roles | dev | apps/web/src/app/dev/roles/page.tsx -> server-only development/loopback allowlist gate; not a customer portal | apps/web/src/app/dev/roles/page.tsx |
| /discover | public | No protected route-group layout; endpoint authorization still applies | apps/web/src/app/discover/page.tsx |
| /discover/[id] | public | No protected route-group layout; endpoint authorization still applies | apps/web/src/app/discover/[id]/page.tsx |
| /discover/profiles | public | No protected route-group layout; endpoint authorization still applies | apps/web/src/app/discover/profiles/page.tsx |
| /discover/profiles/[id] | public | No protected route-group layout; endpoint authorization still applies | apps/web/src/app/discover/profiles/[id]/page.tsx |
| /invite | public | No protected route-group layout; endpoint authorization still applies | apps/web/src/app/invite/page.tsx |
| /login | public | No protected route-group layout; endpoint authorization still applies | apps/web/src/app/login/page.tsx |
| /platform | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/platform/page.tsx |
| /platform/complaints | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/platform/complaints/page.tsx |
| /platform/content | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/platform/content/page.tsx |
| /platform/operations | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/platform/operations/page.tsx |
| /platform/users | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/platform/users/page.tsx |
| /register | public | No protected route-group layout; endpoint authorization still applies | apps/web/src/app/register/page.tsx |
| /workspaces | protected | apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative | apps/web/src/app/(protected)/workspaces/page.tsx |
