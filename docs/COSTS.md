# Running costs (measured)

Measured on Dec 14, 2026. Every number below comes from:
- **the token counts AWS returned** for real operations (the app and the voice relay log them on every AI call: `ai usage` and `voice usage` lines);
- **the prices AWS actually charged**, from Cost Explorer;
- **the free plan's usage counters.**

Prices are per 1,000 tokens.

## What one practice costs

| Operation | Model | Measured tokens (in / out) | Price (in / out) | Cost |
|---|---|---|---|---:|
| Draft a persona with AI | Nova 2 Lite | 1,573 / 426 | $0.00033 / $0.00275 | **$0.0017** |
| Text practice: opening line + 6 persona replies | Nova Lite | 6,870 / 233 | $0.00006 / $0.00024 | $0.0005 |
| Scorecard for that text practice | Nova 2 Lite | 2,376 / 451 | $0.00033 / $0.00275 | $0.0020 |
| **Text practice with scorecard** | | | | **$0.0025** |
| Voice call, 297 seconds: employee speech in | Nova 2.5 Sonic | 3,349 speech tokens | $0.003 | $0.0100 |
| Persona speech out | Nova 2.5 Sonic | 3,554 speech tokens | $0.012 | $0.0426 |
| Text in / out (instructions, transcript) | Nova 2.5 Sonic | 1,739 / 1,208 | $0.00033 / $0.00275 | $0.0039 |
| Scorecard for that call | Nova 2 Lite | 3,037 / 533 | $0.00033 / $0.00275 | $0.0025 |
| Voice relay (AgentCore Runtime), per call | | | | ≈ $0.002 (upper estimate) |
| **5-minute voice practice with scorecard** | | | | **$0.061**, about $0.012 a minute |

- **Text is almost free.** Each persona reply adds about 75 tokens of history to the next one, so a 10-reply practice is still about $0.003 with its scorecard. The scorecard is most of a text practice's cost.
- **Voice is 25 times dearer than text, and the persona's speech is 70% of it.** Short persona replies (the instructions ask for one to three sentences) are the biggest cost lever.
- **The voice relay costs almost nothing.** It is billed per second, and only for CPU it actually uses, so waiting on the network is free. All of December's deployed calls together cost $0.016 of relay time.
- **The old estimates were too high.** Before measuring, we estimated $0.01 for a text practice and $0.07 to $0.08 for a 5-minute voice practice.

## Fixed monthly costs

| Item | Cost a month | Why |
|---|---:|---|
| Amplify hosting, server code and database | $0 | Free Basic plan (see the allowances below) |
| Secrets Manager: 2 relay keys + 1 nightly-job key | $1.20 | $0.40 per stored secret |
| EventBridge: nightly demo repair, about 60 calls (with retries) | < $0.001 | $0.20 per million calls |
| Voice relay when nobody is calling | $0 | AgentCore Runtime only bills active sessions |
| CloudWatch logs, S3 (relay code) | < $0.01 | A few megabytes |
| GitHub Actions | $0 | Public repository |
| **Total** | **≈ $1.20** | |

## The bill so far (Dec 1–14, Cost Explorer)

- **$0.83 of usage, all covered by AWS credits,** so we have paid $0 so far.
- **Most of it was voice: $0.63 of Nova Sonic.** Nearly all of that came from test scripts and local testing, not visitors.

The deployed sites have had very little real use so far:

| Site | Text practices | Voice practices | Scorecards |
|---|---:|---:|---:|
| Production | 3 | 1 (15 seconds) | 4 |
| Preview | 2 | 2 (50 seconds) | 4 |

## Cost per customer

Say an employee does 4 text practices and 4 five-minute voice practices a month:

| Team size | Text | Voice | AI drafts (10 personas) | Fixed | Total a month | Per employee |
|---:|---:|---:|---:|---:|---:|---:|
| 10 | $0.10 | $2.44 | $0.02 | $1.20 | **$3.76** | $0.38 |
| 100 | $1.00 | $24.40 | $0.02 | $1.20 | **$26.62** | $0.27 |
| 1,000 | $10.00 | $244.00 | $0.02 | $1.20 + Amplify Pro $20 | **$275.22** | $0.28 |

About $0.25 to $0.40 per active employee a month, almost all of it voice. A text-only plan costs about a cent per employee.

## Prices built on these costs

| Plan | Price | Voice minutes per employee a month | Cost to serve at full use | Margin |
|---|---:|---:|---:|---:|
| Starter | Free, up to 5 people and 3 personas | 10 (a trial, since Dec 23) | about $0.13 per person (10 minutes at $0.0118, plus text) | n/a |
| Team | $9 per employee a month | 60 | about $0.75 | about 92% |
| Business | $19 per employee a month | 200 | about $2.40 | about 87% |

The plans are shown on `/pricing` and stored in the `pricing_plans` table, so they change without a deploy (`scripts/pricing.mjs`).

## The real limit on the free plan: allowances, not money

Amplify's Basic plan never bills. But when a monthly allowance is used up, **that part of the app pauses until the next month**: the database stops serving, or the site stops serving. During judging, that would take the demo down.

| Allowance (Basic, a month) | Used Dec 11–14 | Notes |
|---|---|---|
| Database: 100 BCU-hours per backend | 8.95 | About 2.2 a day while building. The database sleeps after 5 minutes without traffic, so quiet days cost little |
| Database storage: 1 GB | 20 MB | Fine |
| Server and build CPU: 5 vCPU-hours | Server code 0.09. Builds: 106 deployments, 71 minutes in total | **The build share isn't shown by the CLI.** Check it in the Amplify console's usage view |
| Memory: 400 GB-hours; 1 million requests; 100 GB transfer | Small | Fine |

Two things help:
- **The nightly demo repair keeps the database awake.** Amplify pauses a backend with no use for 7 days, and the repair counts as use every night.
- **Old PR database copies are now deleted automatically.** Idle copies used up the database allowance too.

**Option for January (your decision): the Pro plan, $20 a month.** It raises the allowances to 300 BCU-hours, 100 vCPU-hours and 1 TB of transfer. Overage charges stay off unless turned on, so the cost is capped at $20 a month. It would cover the last build weeks and the judging period without any risk of a pause.

## Check spending yourself

- **Per operation:** search the app's logs for `ai usage` and the relay's logs for `voice usage`. Each line has the token counts of one AI call or one voice call, and no conversation text.
- **Per day:** `node scripts/usage-report.mjs` reads the app's own daily AI counters and voice seconds, and multiplies them by the measured costs above.
- **The real bill:** AWS Billing → Cost Explorer, grouped by service. Each Cost Explorer API request costs $0.01; the console is free.
