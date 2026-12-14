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

Commits that used the skill say so in their message.
