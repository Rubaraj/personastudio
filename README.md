# PersonaStudio

Practice the hard conversations before they happen.

A company describes a training topic. PersonaStudio's AI turns it into a persona: an upset customer, a skeptical prospect, a confused new hire. Employees practice against that persona by voice or by text. After every session, they get a scorecard with scores, quotes from the conversation as evidence, and tips.

> Built for the AWS **Amplify Your Ideas** competition (`#AWSAmplifyCompetition`), category `#commercial-potential`.
> **Status:** in development. Phase 0, foundations.

- **Live app:** https://personastudio.amplify.app (a placeholder page for now; features arrive phase by phase)
- **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Built with the Amplify skill:** [docs/agent-toolkit-proof.md](docs/agent-toolkit-proof.md)

## How it works

| Who | What they do |
|---|---|
| Admin | Signs up a company, drafts personas with AI or by hand, invites employees, assigns personas, tracks progress |
| Employee | Practices an assigned persona by voice or text, gets a scorecard after each session |
| Judge or visitor | One click on "Try as Admin" or "Try as Employee" opens a sample company, no account needed |

## Built on AWS

| Part | Service |
|---|---|
| Hosting, pages and API routes | AWS Amplify Gen 3 (free Basic plan), Next.js |
| Database and sign-in | Amplify managed Postgres with row-level security, built-in sign-in |
| AI personas, drafting and scoring | Amazon Nova on Amazon Bedrock (Nova Lite for roleplay, Nova 2 Lite for drafting and scoring; Claude as a fallback) |
| Live voice | Amazon Transcribe (listening) and Amazon Polly (speaking) |

## Run it locally

Requirements: Node.js 20+, Docker, and AWS CLI v2 with Amplify Gen 3 (`aws amplifygen3`).

```bash
npm ci
aws amplifygen3 local run   # starts the local backend (Postgres + sign-in) and the dev server
```

## License

[MIT](LICENSE)
