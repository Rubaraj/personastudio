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

Commits that used the skill say so in their message.
