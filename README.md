# PersonaStudio

Practice the hard conversations before they happen.

A company describes a training topic. PersonaStudio's AI turns it into a persona: an upset customer, a skeptical prospect, a confused new hire. Employees practice against that persona by voice or by text. After every session, they get a scorecard with scores, quotes from the conversation as evidence, and tips.

> Built for the AWS **Amplify Your Ideas** competition (`#AWSAmplifyCompetition`), category `#commercial-potential`.

- **Live app:** https://personastudio.amplify.app
- **Try it without signing up:** open the live app and click **Try as Admin** or **Try as Employee**.
- **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Built with the Amplify skill:** [docs/agent-toolkit-proof.md](docs/agent-toolkit-proof.md)
- **Build diary:** [CHANGELOG.md](CHANGELOG.md)

## Status

| Phase | What it adds | Status |
|---|---|---|
| 0 Foundations | Live on Amplify, public repo, CI, preview and production environments | ✅ Live |
| 1 Accounts and companies | Email and GitHub sign-in, companies, invite links, one-click demo company | ✅ Live |
| 2 Personas | AI-drafted personas, scenarios and scoring rubrics; assignments | Next |
| 3 Text practice and scorecards | Roleplay by text, scorecards with quotes as evidence | Planned |
| 4 Live voice | Speak with the persona: Amazon Transcribe listens, Amazon Polly speaks | Planned |
| 5 Polish | Pricing page, measured running costs, nightly demo reset | Planned |

## How it works

| Who | What they do |
|---|---|
| Admin | Signs up a company, drafts personas with AI or by hand, invites employees with a link, assigns personas, tracks progress |
| Employee | Joins through an invite link, practices an assigned persona by voice or text, gets a scorecard after each session |
| Judge or visitor | One click on "Try as Admin" or "Try as Employee" opens a shared sample company, no account needed |

## Built on AWS

| Part | Service |
|---|---|
| Hosting, pages and API routes | AWS Amplify Gen 3 (free Basic plan), Next.js, server-rendered |
| Database | Amplify managed Postgres; schema changes are migrations applied on every deploy |
| Sign-in | Amplify built-in sign-in: email and password, and GitHub (one OAuth app per environment) |
| Company privacy | Row-level security in Postgres: each company only ever sees its own rows |
| AI personas, drafting and scoring | Amazon Nova on Amazon Bedrock (Nova Lite for roleplay, Nova 2 Lite for drafting and scoring; Claude as a fallback) |
| Live voice | Amazon Transcribe (listening) and Amazon Polly (speaking) |
| Access to AWS services | One least-privilege IAM role per environment; no API keys in the code |
| Secrets | Amplify secrets (`aws amplifygen3 var set --secret`), never in the repo |

## Security checks

- `scripts/check-tenancy.mjs` creates two throwaway companies and an employee, then tries 21 ways to read or change another company's data. **21 out of 21 are blocked.** It runs locally and against preview, and it deletes its test users afterwards.
- Sign-in sessions live in an HTTP-only cookie, which page scripts can't read, for both email and GitHub sign-in.
- On-screen notices come from a fixed list, so a crafted link can't show a fake message.

## Estimated running costs

| Session | AI and voice cost (estimate) |
|---|---|
| Text practice with scorecard | about $0.01 |
| 5-minute voice practice with scorecard | about $0.07 |

Amplify hosting and the database run on the free Basic plan. Measured costs replace these estimates in Phase 5. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#costs-estimates).

## Run it locally

Requirements: Node.js 20+, Docker, and AWS CLI v2 with Amplify Gen 3 (`aws amplifygen3`).

```bash
npm ci
aws amplifygen3 local run   # starts the local backend (Postgres + sign-in) and the dev server
```

Optional, for the demo company on your laptop: put a `DEMO_PASSWORD=...` line in `.env.local` (git-ignored), restart `local run`, then:

```bash
AMPLIFY_BACKEND_URL=http://localhost:3001 AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local \
DEMO_PASSWORD=... node scripts/seed-demo.mjs
```

GitHub sign-in is only set up on the preview and production sites; locally, use email and password.

## License

[MIT](LICENSE)
