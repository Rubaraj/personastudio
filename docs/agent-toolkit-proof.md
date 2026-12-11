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
| Deploys | Preview and production environments, git branch tracking | `core-env.md`, `core-git.md`, `deployment-deploy.md` |

Commits that used the skill say so in their message.
