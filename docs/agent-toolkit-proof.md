# Proof: built with the AWS Agent Toolkit Amplify skill

The competition requires the AWS Amplify skill from the AWS Agent Toolkit to be installed and used to build the app. This file records how.

## Installation

- **Coding agent:** Claude Code
- **Skill:** `aws-amplify`, installed through the AWS Agent Toolkit
- **Location:** `~/.claude/skills/aws-amplify/` (`SKILL.md` plus `references/`)
- **Version file:** `~/.claude/skills/aws-amplify/.aws-skill-metadata` contains `{"version": "v3"}`
- **Installed:** December 9, 2026

The Amplify CLI suggests this install command for coding agents:

```bash
aws agent-toolkit add-skill --skill-name aws-amplify
```

## How the skill was used

| Step | What the skill guided | Skill reference |
|---|---|---|
| Planning | Choosing Amplify Gen 3 over Gen 2. Its limits shaped the architecture: no WebSockets, a 60-second request limit, no cron jobs | `SKILL.md`, `troubleshooting-runtime.md` |
| Backend design | Managed Postgres, row-level security, grants, Data API keys and roles | `backend-overview.md`, `backend-auth-grants-rls.md`, `backend-auth-data-api.md`, `backend-auth-keys.md` |
| Sign-in | Email + password and GitHub, server sessions with `createServerAuth` | `backend-auth-config.md`, `backend-sdk-auth.md` |
| AI and voice access | Bedrock integration, and a least-privilege role created first for Transcribe and Polly | `integration-aws.md`, `integration-custom.md` |
| Scaffold | `aws amplifygen3 local init --app personastudio --type fullstack` | `backend-start.md`, `getting-started.md` |
| Roles before the app | Least-privilege IAM role per environment (trust on `amplifygen3.amazonaws.com` with source account and ARN, plus the baseline log, cache and backend statements), then `create --role-permissions-mode full` and `env edit --role-arn` | `integration-custom.md` ("Service known up front: role first") |
| Backend on create | `"backend": {}` in `amplify.jsonc` makes `create` provision the managed backend; check it with `app get` (`Backend.Status`) | `backend-deploy.md` |
| Git and fork PRs | `app edit --git . --git-branch main`: production tracks `main`, preview every other branch. An app with a backend never builds fork PRs | `core-git.md`, `pull-request-deployments.md` |
| Deploys | Preview and production environments; production only after a checked preview and an explicit yes | `core-env.md`, `deployment-deploy.md` |
| Database tables (Phase 1) | `companies`, `members` and `invites` as one migration that also grants each table, turns on row-level security and adds one policy per operation, written as `(select auth.uid())`; helper functions in a `private` schema; checked locally and in each environment with `db lint` | `backend-migrations-create.md`, `backend-auth-grants-rls.md`, `backend-auth-policies.md`, `backend-postgres-best-practices.md` |
| Server-side sign-in | Email sign-up and sign-in called from server code with a trusted `Origin`; the session kept in an HTTP-only cookie; the user read with `createServerAuth`; queries made as that user, so row-level security applies | `backend-sdk-server.md`, `backend-sdk-auth.md`, `backend-auth-signin.md` |
| Demo users and checks | The demo company seeded with the admin SDK (`createServerAdmin`), and a tenancy test that creates and then deletes its own users, run locally and on preview, never on production | `backend-sdk-admin.md`, `backend-auth-users.md` |
| Secrets | The demo password and the GitHub client secrets stored with `var set --secret` per environment; the GitHub secret with `--scope BACKEND`, so only the backend gets it | `core-var.md`, `backend-auth-config.md` |
| GitHub sign-in | One GitHub OAuth app per environment; client IDs in `env.<env>.backend.auth.socialProviders.github` in `amplify.jsonc`, the secret as `${env:GITHUB_CLIENT_SECRET}`; redirect URI `<backend>/auth/callback/github`; a token-mode browser client finishes the redirect, then the server moves the session into the HTTP-only cookie | `backend-auth-config.md`, `backend-auth-signin.md`, `backend-sdk-auth.md`, `backend-endpoint.md` |
| AI model access | Least-privilege role statements for exactly the Amazon Nova and Claude models the app may call, checked with the IAM policy simulator | `integration-custom.md`, `integration-aws.md` |
| Logs | Access logs and firewall logs (blocked requests only) turned on for preview and production with `logs-config edit`, checked with `logs get --log-type access` | `logs-config.md`, `logs.md` |
| Typed database code | `local gen-types --output-file src/lib/db.types.ts` (`npm run db:types`), used by `createClient<Database>`, regenerated after every migration | `backend-migrations-seed-types.md` |
| Forgot password | `/auth/request-password-reset` with a `redirectTo` on the app's own (trusted) origin and `/auth/reset-password`; tested with the local stack's Mailpit inbox | `backend-auth-signup-email.md`, `backend-auth-signin.md`, `backend-local-dev-server.md` |
| PR preview deploys | Phase work merged through a pull request; Amplify builds a preview of the PR and posts its link and status as a GitHub check | `pull-request-deployments.md` |
| Database tables (Phase 2) | `personas`, admin-only `persona_secrets`, `assignments` and `ai_usage`, with grants, RLS and per-operation policies; a `security invoker` save function so policies still apply; covering indexes added in a second migration after `db lint` flagged them | `backend-migrations-create.md`, `backend-auth-grants-rls.md`, `backend-auth-policies.md`, `backend-postgres-best-practices.md` |
| Bedrock integration | `integration connect bedrock --name coach_ai --arn <Nova 2 Lite inference profile> --prefix COACH` on both environments; the app reads `COACH_BEDROCK_MODEL_ID` and `COACH_BEDROCK_REGION` | `integration-aws.md`, `integration-overview.md` |
| Demo content | Three hand-written demo personas, first as a re-runnable seed file (`local backend seed`, `backend seed --env preview`), then moved into a migration with a server-only repair function, so the nightly repair and the seed share one source | `backend-migrations-seed-types.md`, `backend-database-cloud.md` |
| Database tables (Phase 3) | `practice_sessions`, `messages` and `scorecards`: read-only for users (a select grant and one policy each, for the employee and their company's admins), no insert, update or delete grants, so only the server writes them; the `use_ai_quota` function replaced to add reply and scoring limits; `db lint` clean on the first try | `backend-migrations-create.md`, `backend-auth-grants-rls.md`, `backend-auth-policies.md`, `backend-postgres-best-practices.md` |
| Server-only writes | A `service_role` client (`createClient(url, { awsCredentialsProvider })`, no key) used only after the user's own client has proved access through row-level security; deployed code signs as the environment's role, which has `amplifygen3:Connect` | `backend-sdk-admin.md` ("Keys and credentials on createClient"), `backend-auth-keys.md` |
| Second Bedrock integration | `integration connect bedrock --name persona_ai --arn <Nova Lite inference profile> --prefix PERSONA` on both environments for the roleplay model; the app reads `PERSONA_BEDROCK_MODEL_ID` and `PERSONA_BEDROCK_REGION` | `integration-aws.md`, `integration-overview.md` |
| Streaming replies | A Route Handler that returns a `ReadableStream` (newline-delimited JSON) from Bedrock's `ConverseStream` | `core-routes.md` |
| Voice: why a relay (Phase 4) | Amplify hosting has no WebSockets and a 60-second request limit, so live voice runs in a separate relay; the app's server stays request-and-response and only signs a one-time link | `SKILL.md`, `troubleshooting.md` (limits) |
| Voice: relay secrets and settings | The shared relay secret stored with `var set RELAY_SECRET --secret` per environment, never in code or in a `NEXT_PUBLIC_` variable; the relay's address as a plain variable (`var set RELAY_RUNTIME_ARN`); the laptop uses `RELAY_LOCAL_URL` instead | `core-var.md`, `SKILL.md` ("Security considerations") |
| Voice: calling the relay from the app | The preview environment's role gets one extra statement: open calls to *its own* relay only, so deployed server code (scoped mode) can sign the link | `integration-custom.md` ("role first"), `SKILL.md` ("Least privilege") |
| Database tables (Phase 4) | Voice columns on `practice_sessions`, a persona `voice` with a check of the real voices, and a server-only `voice_tickets` table (no grants for users). `db lint` flags it as `no_api_grant`; kept on purpose, since only the server may read tickets | `backend-migrations-create.md`, `backend-auth-grants-rls.md`, `backend-migrations-applied.md` |
| Server-side scoring (Phase 4) | A `use_ai_quota_for` function granted to `service_role` only, so the relay's end-of-call report can charge the employee's own limit, and a tenancy check that users and visitors can't call it | `backend-auth-grants-rls.md`, `backend-sdk-admin.md` |
| Security checks on GitHub | The tenancy checks run on every pull request against a throwaway local stack started in GitHub Actions; no AWS access, no real data | `backend-local-setup.md`, `deployment-ci-cd.md` |
| Protected demo (Phase 5) | Protected rows enforced by the database (a trigger refuses changes by users), and a `security definer` repair function granted only to `service_role`, called by a protected job route with its key stored as an Amplify secret | `backend-migrations-create.md`, `backend-auth-policies.md`, `core-var.md` |
| Pricing plans (Phase 5) | A `pricing_plans` table that visitors may read (active plans only) and nobody but the server may change; the page reads it per visit, and `scripts/pricing.mjs` runs `cache purge --tag pricing --env <env>` after a change | `backend-migrations-create.md`, `backend-auth-policies.md`, `isr-cache.md` |
| Call length (Phase 5) | A persona's longest call (`call_minutes`) and a server-only daily voice budget function. Because a migration already applied can't be edited (`checksum_mismatch`), the fixes went into two small follow-up migrations: keep the previous `save_persona` for the app version running during a deploy, and column grants for admins. Types regenerated with `local gen-types`; `db lint` clean apart from the known `voice_tickets` note | `backend-migrations-create.md`, `backend-migrations-applied.md`, `backend-migrations-seed-types.md`, `backend-auth-grants-rls.md` |
| Voice handover (Phase 5) | A migration for continuation tickets and a call's connection count (server-only columns: users may only read the table, so no new grants), types regenerated, `db lint` clean apart from the known `voice_tickets` note; the security checks (93) run against the local stack restarted from this branch's folder, with the migration applied there first | `backend-migrations-create.md`, `backend-migrations-applied.md`, `backend-migrations-seed-types.md`, `backend-auth-grants-rls.md`, `backend-local-run.md` |
| Long voice calls (Phase 5) | The relay (outside Amplify) renews Nova Sonic streams; on the Amplify side the claim route takes the relay's `maxCallSeconds`, so app and relay deploy in either order (an old relay keeps the 7-minute limit). The scripted long-call test runs only against the local stack (`local run`), never a deployed environment | `backend-local-run.md`, `core-env.md` (skew between versions during a deploy) |
| Security headers (Phase 5) | Content-Security-Policy, X-Frame-Options, Referrer-Policy and Permissions-Policy set from the framework (Next.js `headers()`), because `amplify.jsonc` has no headers setting; the CSP's `connect-src` is built from `AMPLIFY_BACKEND_URL`, as the skill's security notes require, plus the voice relay. Checked on the PR's own preview deployment before merging | `SKILL.md` (Security Considerations), `core-routes.md` |
| CDN caching for public pages (Phase 5) | The home page no longer reads the URL on the server, and the pricing page is built ahead of time with its `"use cache"` plans (tag `pricing`, rebuilt every 5 minutes), so Amplify's CDN can serve both. A price change clears the tag with `aws amplifygen3 cache purge --tag pricing -e <env>` (`scripts/pricing.mjs`) | `isr-cache.md`, `core-routes.md` |
| Diagnosing a live issue (Phase 5) | A phone echo bug was traced from evidence first, as the skill's debugging rule asks: the voice relay's CloudWatch logs, then the call's transcript read with a read-only `aws amplifygen3 db query --env preview --branch-arn <dev branch>` (needed because the preview environment has several branches) | `SKILL.md` (Critical Rule 7), `backend-database-cloud.md` |
| Production release (Phase 5) | After the owner merged the release PR: `deployment list --env production` until the new deployment was active, `migration list --env production` to confirm the four new migrations applied, then a read-only smoke test (pages, 404 status, headers, signed-out API calls refused) | `deployment-deploy.md`, `backend-migrations-applied.md` |
| Team report (Phase 5) | No new grants or policies: the report and its CSV routes read as the signed-in admin, so the existing row-level security limits them to the admin's company. The tenancy checks run against the local stack (94/94) | `backend-auth-grants-rls.md`, `backend-auth-policies.md`, `backend-local-run.md` |
| Demo team (Phase 5) | A migration with private template tables and a server-only refresh function (like `repair_demo`, granted to `service_role` only) (checked by the tenancy script). Applied locally first; the fix that keeps visitors' assignments went in as a new migration rather than an edit, because an applied migration must never change. Types regenerated | `backend-migrations-create.md`, `backend-migrations-applied.md`, `backend-migrations-seed-types.md` |
| Release flow | Every change goes through a pull request into `dev` (preview builds it), then a release pull request from `dev` to `main`. Production only deploys after a checked preview and the owner's merge | `core-git.md`, `pull-request-deployments.md`, `deployment-deploy.md` |

## AWS work outside the Amplify skill

The skill covers the Amplify app, its backend and its integrations. These parts of the build use other AWS services directly, so they are listed here for completeness, not as skill use:

- **Voice relay:** Amazon Bedrock AgentCore Runtime hosts the Python relay (us-east-1), with its own IAM role.
- **Voice model:** Amazon Nova 2.5 Sonic, called by the relay through Bedrock's bidirectional stream.
- **Relay secret:** a copy of the relay secret in AWS Secrets Manager, for the relay to read.
- **Nightly demo repair:** an Amazon EventBridge rule and API destination that call the app's job route.
- **Spending guard:** AWS Budgets alarms and a budget action that blocks AI access at the top threshold.

Commits that used the skill say so in their message. (Not every early commit did; the table above, with its file and pull request references in `CHANGELOG.md`, is the full record.)
