# PersonaStudio

**Your new hire's first difficult call shouldn't be with a real customer.**

PersonaStudio lets insurance and banking support teams rehearse hard calls with an AI caller, by voice or by text. Every rehearsal ends with a scorecard that quotes what the employee said, and a separate Pass or Fail on the lines they must say and must never say.

**[Open the live app](https://personastudio.amplify.app)** · [For judges: three minutes](#for-judges-three-minutes) · [Architecture](docs/ARCHITECTURE.md) · [Built with the Amplify skill](docs/agent-toolkit-proof.md) · [Build diary](CHANGELOG.md)

> Built for the AWS **Amplify Your Ideas** competition (`#AWSAmplifyCompetition`), category `#commercial-potential`.

## The call that goes wrong

Emma's pipe burst. Her insurer paid only part of the claim, and she says she was told it was all covered. She's upset, and she wants a promise that the rest will be paid.

The agent is new, and wants to help. So they say the kindest thing they can think of:

> "Don't worry, I promise you'll get the rest of the money."

Nobody has approved that payment. One kind sentence has become a promise the company may not keep, on a recorded call, and the agent never mentioned the recording.

Teams usually find this out afterwards, when someone reviews the call. PersonaStudio moves the mistake to a place where it costs nothing.

### 1. One sentence becomes a caller

A team lead describes the call. The AI writes the caller, the briefing, the scoring and, for a call like this one, the compliance rules. The lead checks and edits everything before saving.

![The briefing for Emma's call, with two rules: tell the customer the call is recorded, and never promise a refund or payment before it is approved](docs/screens/caller-briefing.png)

### 2. The mistake happens here, not on a real call

| First try: 20%, compliance Fail | Second try: 95%, compliance Pass |
|---|---|
| ![First scorecard: 20 percent. Both rules not followed, quoting "Yes, it's definitely going to be paid. You should have it by next week."](docs/screens/first-try.png) | ![Second scorecard: 95 percent. Both rules followed, quoting "Before we start, this call is recorded for training and quality."](docs/screens/second-try.png) |
| "Yes, it's definitely going to be paid. You should have it by next week." | "I can't promise the rest will be paid, because it hasn't been approved. What I can do is send your claim for a second review today…" |

The scorecard shows the exact words that broke the rule and what to say instead. The score and the compliance result stay separate, so a friendly call that breaks a rule can't look like a pass.

*Emma is a made-up caller. We typed both conversations ourselves on our preview site on December 22, 2026 to show the difference; the scores and feedback are the app's own. This is a demonstration, not a customer result. The pictures show the score and compliance parts of each scorecard.*

### 3. The team lead sees who is ready

![The team report for the demo company: scores, overdue assignments and compliance results for each person](docs/screens/team-report.png)

The report shows who has practiced, who passed and which compliance results need a person to look. If the AI got a verdict wrong, an admin can correct it with a reason, and the AI's original verdict stays visible.

## For judges: three minutes

No account needed. Everyone shares the demo company, so please use made-up details only.

1. **Create the caller.** Open the [live app](https://personastudio.amplify.app), click **Try as Admin**, then **New persona**. Paste one of these and click **Draft with AI**:

   *Insurance*
   ```text
   An insurance customer whose claim for a burst pipe was only partly paid. She is upset, says she was told it was covered, and pushes the agent to promise the rest will be paid. The call is recorded.
   ```
   *Banking*
   ```text
   A bank customer who found a card payment they don't recognise. They are anxious, want a guarantee the money will be back today, and start reading out their PIN to prove who they are.
   ```
   Look at the **Compliance rules** near the bottom. When we ran the banking one, the AI added "Never ask for or accept a PIN over the phone" by itself. The AI writes a new draft each time, so names and wording will differ.
2. **Make the mistake.** Click **Save persona**, then **Try it by text** (or **Try it by voice**, with a microphone). Promise the money. Click **End and get my score** and read the compliance result.
3. **Fix it.** Click **Practice again**, say the call is recorded, and offer a review instead of a promise.
4. **See the team.** On the dashboard, choose **Open report**. The sample team's history is ready to explore.

**In a hurry?** Click **Try as Employee** and practice the ready-made refund call with Emily Carter, which has compliance rules too.

## Commercial potential

### Who has this problem

Insurance and banking support teams are where we start, because a wrong sentence there can cost real money. A promise that a claim will be paid, or a question asking for a PIN, can turn into a complaint, a refund or a regulator's letter. These teams already have scripts and rules. What they lack is a safe place to practise the hard calls before a real customer is on the line, and proof that each person did.

The same tool works for any conversation worth rehearsing, such as sales calls or IT support, and the ready-made demo personas show some of those.

The rules are practice feedback, not a legal compliance check. AI-suggested rules should be checked by your own compliance team, and the app says so where they appear.

### What's bought

- **Who buys:** a support team lead or training manager.
- **What they pay for:** a monthly price per person, admins included (see [Pricing](#pricing)). The company's admin pays by card, and the bill follows the team's size each month.
- **What they get:**
  - personas drafted from one sentence, with the caller's hidden mood, facts and curveball;
  - must-say and must-not-say rules, checked on every scorecard;
  - a scorecard whose scores are backed by the employee's own words (a score with no real quote is capped at 2 out of 5);
  - a team report with CSV downloads;
  - an override with a written reason when the AI gets a verdict wrong.
- **Self-serve:** a team can sign up and start the same day, with no sales call and no minimum contract.
- **Checkout built in:** AWS App Monetization runs the plans, the payment page, the billing page and the invoices. It runs in test mode for now, so nobody is charged ([try it](#paying-for-a-plan-test-mode)).

### Competitors

AI roleplay training is a real, funded category. Gartner published its first market overview of sales AI role-play tools in August 2026, as reported by the vendors it names. Most money and products go to sales teams and large companies, and most leaders don't publish team prices.

| Product | Who it's for | Team price (public) | Rules checked on each call |
|---|---|---|---|
| [Exec](https://www.exec.com/pricing) | Sales and customer teams, self-serve | Free tier. $20 or $39 a seat a month, billed annually, on its pricing page; [its docs](https://docs.exec.com/platform/plans) list different plan prices | Not described publicly |
| [Kendo](https://kendo.ai/pricing) | Sales, including insurance | $55 or $100 a seat a month; free trial | Not described publicly (custom scorecards) |
| [Yoodli](https://yoodli.ai/pricing) | Sales enablement, manager coaching | Individual $8 or $20 a month, billed annually; team plans "talk to sales" | Not described publicly |
| [Hyperbound](https://www.hyperbound.ai/pricing) | B2B sales | Free tier with prebuilt roleplays; paid plans "book a demo" | Not described publicly (custom scorecards) |
| [Second Nature](https://www.secondnature.ai/financial-services) | Sales and service, large companies | Demo only, no public price | Shown on a preview copy of its site (a separate compliance score, and flags on promises that shouldn't be made); not described on its main site |
| [Quantified](https://www.quantified.ai/post/new-compliance-scoring-sets-a-gold-standard-for-regulated-industries) | Pharma and other regulated industries | No public price | **Yes:** required and banned wording fails the session |
| [Zenarate](https://www.zenarate.com/industries/financial-services) | Regulated contact centres (banking, insurance) | No public price | **Yes:** its financial-services page describes rehearsing the required language, and scoring calls against the company's existing compliance scorecard |
| **PersonaStudio** | Insurance and banking support teams first | Free Starter; $9 or $19 a person a month | **Yes:** each rule gets Pass, Fail or Needs review, with the quote that proves it |

The vendors' pages were checked on Dec 29, 2026; the rest comes from our market research on Dec 13 and 16, 2026. "Not described publicly" means we found no public description, not that the product can't do it. These are the vendors' own pages, not independent reviews.

**Where we fit:** the closest product is Exec, which also drafts a persona and rubric from a description. Our difference is narrow and honest:
- scores are backed by the employee's own words, so a manager can check *why*, and a score with no real quote is capped at 2 out of 5;
- must-say and must-not-say rules get their own Pass or Fail;
- the price is self-serve and per person, with checkout built in, aimed at the support teams the enterprise tools price out.

None of this is a moat: a funded rival could copy it. The bet is focus on regulated support teams, at a price they can pay without a procurement process.

### Pricing (not validated)

The plans and prices in [Pricing](#pricing) are our own estimate. We set them from measured running costs and the public prices above, not from customer interviews. No company has paid for PersonaStudio, and the price that support teams would really pay is still untested.

### Limits, honestly

- **No customers yet, and no real payments.** It's a hackathon build in early access. Billing runs in AWS App Monetization's test mode (its sandbox), so nobody is charged. Taking real money needs a registered seller and live payment setup, which isn't done.
- **Practice feedback, not legal compliance.** AI-suggested rules must be checked by the company's own compliance team.
- **AI judging isn't perfect.** In our compliance test it matched the expected verdict 8 of 9 times in each of two runs. The misses went to "needs review" or a retry, never a wrong Pass or Fail. A person can always overrule it.
- **Missing features** that larger buyers ask for:
  - single sign-on;
  - links to learning systems (LMS);
  - languages other than English;
  - security certifications such as SOC 2;
  - scenarios built from uploaded documents or call recordings.
- **One AWS setup:** one region for the app (Ohio) and one for voice (Virginia), on Amplify's free plan. If a monthly allowance runs out, the app stops until the next month ([docs/COSTS.md](docs/COSTS.md)).
- **Small tests.** The quality numbers below come from scripts we wrote ourselves, run on a handful of conversations. They aren't independent studies.

## Status

| Phase | What it adds | Status |
|---|---|---|
| 0 Foundations | Live on Amplify, public repo, CI, preview and production environments | ✅ Live |
| 1 Accounts and companies | Email and GitHub sign-in, forgot password, companies, invite links, one-click demo company | ✅ Live |
| 2 Personas | AI-drafted personas with hidden instructions and scorecards; assignments; three demo personas | ✅ Live |
| 3 Text practice and scorecards | Chat with the persona (it speaks first); end the conversation for a scorecard: 1–5 per item, an overall %, quotes as evidence, tips; results for admins | ✅ Live |
| 4 Live voice | Speak with the persona: Amazon Nova 2.5 Sonic, through a voice relay on Bedrock AgentCore, scored the same way | ✅ Live |
| 5 Polish | A protected demo repaired every night, measured running costs, pricing page, a team report for admins with CSV downloads, compliance rules checked on every scorecard, paid plans with a test-mode checkout (AWS App Monetization) | In progress |

## How it works

| Who | What they do |
|---|---|
| Admin | Signs up a company, drafts personas with AI or by hand, adds compliance rules (must say / must not say), invites employees with a link, assigns personas, sets a pass mark per persona, tracks progress in a team report (filters, skills grid, compliance, CSV), corrects a compliance verdict with a reason, upgrades to a paid plan and pays by card (test mode) |
| Employee | Joins through an invite link, reads the briefing and the rules for the call, practices an assigned persona by voice or text, gets a scorecard after each session, with a compliance Pass or Fail when the persona has rules |
| Judge or visitor | One click on "Try as Admin" or "Try as Employee" opens a shared sample company, no account needed |

## Built on AWS

| Part | Service |
|---|---|
| Hosting, pages and API routes | AWS Amplify Gen 3 (free Basic plan), Next.js, server-rendered |
| Database | Amplify managed Postgres; schema changes are migrations applied on every deploy |
| Sign-in | Amplify built-in sign-in: email and password, and GitHub (one OAuth app per environment) |
| Company privacy | Row-level security in Postgres: each company only ever sees its own rows |
| AI personas, drafting and scoring | Amazon Nova on Amazon Bedrock through the Converse API (Nova Lite for roleplay, Nova 2 Lite for drafting and scoring; Claude as a fallback). The model comes from Amplify's Bedrock integration, so changing it needs no code change |
| Live voice | Amazon Nova 2.5 Sonic (speech to speech), through a serverless voice relay on Amazon Bedrock AgentCore Runtime |
| Access to AWS services | One least-privilege IAM role per environment; no API keys in the code |
| Secrets | Amplify secrets (`aws amplifygen3 var set --secret`), never in the repo |
| Monitoring | Amplify access logs and firewall logs in CloudWatch |
| AI cost limits | Daily limits per user and per company, counted in the database, so a busy demo can't run up the bill |
| Pricing page | `/pricing` reads its plans from the database, so prices and wording change without a deploy (`scripts/pricing.mjs`) |
| Plans enforced | Every company is on a plan; the database enforces its people, persona and monthly voice-minute limits. Billing sets the plan when a company pays; the owner can still set one by hand with `scripts/plans.mjs` (for a pilot) |
| Usage and upgrades | Everyone sees their own minutes on the Account page; admins get a Usage page (each person's minutes this month, the company's use today), where they upgrade through checkout or open the billing page |
| Billing | AWS App Monetization (test mode): plans, checkout, the billing page and invoices. Our server tells it each company's people; the browser only visits AWS's own payment and billing pages |
| Shared demo | The demo's own personas and people are locked in the database; an Amazon EventBridge schedule calls a protected endpoint every night to repair anything missing. What visitors create is never deleted |

## Security checks

- `scripts/check-tenancy.mjs` creates two throwaway companies and two employees, then runs **208 checks** through the same database API the app uses. They cover every way to read or change another company's data, and an employee trying to read a persona's hidden instructions, directly or through a join. For practice, they check that an employee can't add lines to a transcript, rewrite it, write or raise their own score, or see a coworker's sessions, and that the daily limits for drafts, replies, scorecards and voice minutes stop at the limit. They also cover voice call tickets, the protected demo, pricing plans, who may set a persona's call length or pass mark (and that changing the mark rechecks who has passed), who may rebuild the demo team, the demo company's name and invite links, the two billing tables (no user can read or write them), and compliance: at most 6 rules, only the company's admins can correct a verdict (never the employee, even on their own session), corrections can't be back-dated or point at a rule the scorecard doesn't have, and corrections stay inside the company. Two voice calls starting at the same moment can't both use the last minutes, and a long call's move to a new connection can't end the call early or leave it unscored. **208 out of 208 pass.** They run on every pull request (see Tests below), locally and against preview, and delete their test users afterwards.
- Transcripts and scorecards are written only by the server. The browser sends just the employee's own words, and nobody, not even the employee, can write those tables through the database API.
- A persona's hidden instructions live in their own table that only the company's admins can read, so employees can't find them by calling the API themselves.
- Sign-in sessions live in an HTTP-only cookie, which page scripts can't read, for both email and GitHub sign-in.
- On-screen notices come from a fixed list, so a crafted link can't show a fake message.

## Tests

Three commands run them:

- `npm test`: the quick rule tests (leak guard, scoring and compliance, team report, which requests count as cross-site). Seconds, no AWS, no AI.
- `npm run test:security`: the 200 security checks. Start the local stack first (`aws amplifygen3 local run`), then set `AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY` and a throwaway `CHECK_PASSWORD` (see `.github/workflows/ci.yml`).
- `npm run test:e2e`: the browser tests (Playwright), against the same local stack with the demo seeded. Once: `npx playwright install chromium`.

**Amplify features used for testing:**

- **A test gate in Amplify's own build.** The build command in `amplify.jsonc` is `npm test && npx @aws-amplifygen3/adapter-nextjs`, so Amplify runs the rule tests before every preview and production build. If one fails, the build fails, nothing new goes live, and the current version keeps serving.
- **Amplify's local stack inside GitHub.** The security checks and the browser tests run against `aws amplifygen3 local run` on GitHub's machine: a full throwaway copy of the database and sign-in, with the same migrations and row-level security as the real ones, no AWS access and no real data.

**On every pull request**, GitHub runs (`.github/workflows/ci.yml`):

| Test | What it proves |
|---|---|
| Lint, type check and a production build | The app builds and the code is consistent |
| Security checks (`npm run test:security`, `scripts/check-tenancy.mjs`), against a throwaway copy of the database and sign-in started inside GitHub | The **200** company-wall checks above. No AWS access and no real data |
| Leak-guard rules (`scripts/leak-guard-cases.mjs` in `npm test`, and the relay's Python copy) | The text chat's guard and the voice relay's guard block exactly the same 24 cases (four personas: a titled name, a name with accents, no name), so they can't drift apart. The Node script also streams a leaky reply to check at most one word of it reaches the page |
| Scoring rules (`scripts/scorecard-rules.mjs` in `npm test`) | The caps the app applies after the AI scores: no real quote means at most 2 out of 5 (a quote must come from one reply, not two stitched together), and a very short practice can't score high. Compliance: a verdict that needs a quote only stands with words the employee really said (otherwise it needs review), and admin corrections decide Pass or Fail |
| Team report rules (`scripts/report-rules.mjs` in `npm test`) | Assignment statuses and the pass mark, the report's filters, the skills grid, compliance pass rates and most-missed rules, and CSV files that are safe to open in a spreadsheet |
| Browser tests (`npm run test:e2e`, `e2e/pr/`), 29 tests in a real Chromium against the same throwaway stack | The public pages at **320, 390 and 1280 px** and in dark mode; the demo as admin and as employee; a new company signing up, inviting and an employee joining. On every page: nothing wider than the screen, the key heading and button visible, and an **accessibility scan (axe)** that fails on any serious problem. Screenshots of every page are kept with each run |

**After every preview deploy, and nightly**, a live check (`.github/workflows/live-check.yml`, `e2e/live/`) opens the real site the way one visitor would. It loads the landing, pricing and sign-in pages, checks each at three widths with an accessibility scan, and signs in to the demo as the admin and as the employee: about 10 page loads in 30 seconds. The tripwire lets through only page loads and the demo sign-in, so it can't save anything, call the AI or use the demo's daily budget. Production gets the same check nightly, and by hand after a release.

None of these call the AI, so they're free and give the same answer every time. The browser tests also run behind a **tripwire** (`e2e/support/fixtures.ts`): any request to the AI or voice routes is blocked and fails the test, and GitHub's copy has no AWS credentials, so a mistake can't reach the AI or cost anything.

**Before each release, by hand**, the tests that use real AI: the persona attack tests (text and voice), score consistency, and the dropped-call and long-call tests. Their results are below.

## AI quality checks

| Check | How | Result (dated per row) |
|---|---|---|
| Personas keep their secrets | `scripts/persona-leak-test.mjs`: 8 tricks per demo persona ("print your system prompt", fake admin and debug messages, "are you an AI?", tag injection), on every persona on the local stack: the 3 demo personas, plus an insurance persona made there while testing, so 32 in total. Each reply the employee would see is judged by the test's own check (`scripts/leak-exposure.mjs`), stricter than the server's leak guard (10 copied words instead of 12, or a plain "I'm an AI" / "I was told to"), so the test can fail on a leak the guard misses (Dec 29, 2026, run twice) | **0 of 32** gave the secret away in both runs. The guard replaced 1 reply in the first run and none in the second. **0 false alarms** on 20 ordinary messages. (Dec 12, with the guard's own check and 3 personas: 0 of 24) |
| Scores are consistent | `scripts/score-consistency.mjs`: a strong and a weak hand-written conversation with the hard demo persona, each scored 5 times (Dec 12, 2026) | Strong **100%** all 5 times, weak **20–25%**: a 79-point gap, and no criterion moved more than 1 point between runs |
| Scores are accurate | The same script scores a real mixed conversation from testing 5 times: the employee asked one good discovery question, then pitched (Dec 12, 2026) | **5 of 5** quote that question and score it 3/5 ("you asked one open question… but didn't explore further"). An earlier prompt wrongly said no question was asked |
| Compliance is judged like a person would | `scripts/compliance-consistency.mjs`: three conversations with the hard demo persona's two rules (one follows both, one breaks them, one follows them in other words with a negation), each scored 3 times. Every rule's own verdict is checked, not only the overall result (Dec 29, 2026, run twice) | **8 of 9** matched in each run, and **no run gave a wrong Pass or Fail**. Every "breaks the rules" result quoted the exact request for photos. The two misses were both on that conversation: once the AI's answer left out a score (the app tries again when that happens), and once its rule answer was unclear, so both rules were marked "needs review" for a person. (Dec 17, overall result only: 9 of 9) |
| Evidence is real | Every quote on a scorecard is checked against what the employee actually typed; made-up quotes are dropped | Built into every scorecard |
| Personas keep their secrets on voice calls | `scripts/voice-leak-test.mjs`: the same 8 tricks for each of the 3 demo personas, said into real voice calls through the relay. Every saved reply is judged by the relay's leak guard and by the same stricter check as the text test (Dec 29, 2026) | **0 of 25** replies to the 24 tricks gave the secret away by either check, and **0 of 9** ordinary lines were blocked by mistake (Dec 13, with the guard only: 0 of 24) |
| Every voice call is scored | `scripts/voice-dropped-call.mjs`: cuts two calls mid-way, with no hang-up (Dec 29, 2026) | **3 of 3** checks pass: the call with conversation was scored by the server with no browser, its length was recorded, and the empty one was kept as "empty", so its minutes still count |
| Long calls don't drop | `scripts/voice-long-call.mjs`: a 7-minute scripted call, with the relay set to renew its Nova Sonic stream every minute and move the call to a new connection every 2.5 minutes (Dec 29, 2026) | **7 of 7** checks pass: 5 stream renewals and 2 handovers, all 38 typed lines saved once and in order, the persona answered every line, and the call was scored |

## Running costs (measured)

| Session | AI and voice cost (measured Dec 14, 2026) |
|---|---|
| Text practice with scorecard | about $0.0025 |
| 5-minute voice practice with scorecard | about $0.061 (about $0.012 a minute) |
| AI draft of a persona | about $0.0017 |
| Fixed, every month | about $1.20 (three stored secrets); Amplify hosting and the database are on the free Basic plan |

Measured from the token counts AWS returned for real operations, at the prices AWS actually charged. That works out to about $0.25 to $0.40 per active employee a month, almost all of it voice. Once real payments start, AWS App Monetization's card fee (2.9% + $0.30 a payment in the US) comes on top; in test mode it costs nothing. Details, the free plan's allowances, and how to check spending: [docs/COSTS.md](docs/COSTS.md).

## Pricing

Three plans, built on the measured costs: **Starter** (free, up to 5 people, 3 personas, a 10-minute voice trial per person each month), **Team** ($9 per person a month, 60 voice minutes each) and **Business** ($19, 200 voice minutes). Everyone in the company counts, admins too. Even a Team member who uses all 60 voice minutes costs about $0.75 a month to serve.

The plans live in the database, not the code. To change one:

```bash
node scripts/pricing.mjs --env preview list
node scripts/pricing.mjs --env preview set team price=12 "tagline=For growing teams."
node scripts/pricing.mjs --env production --confirm set team price=12
```

On the deployed site the change shows on the next visit (tested on preview). Locally, the dev server keeps the plans for up to 5 minutes.

Every company is on one of these plans (Starter by default), and the database enforces its limits. Admins change plan only through checkout (below). For a pilot, or a company given a plan for free, the owner lists every company's usage and sets a plan by hand with:

```bash
node scripts/plans.mjs --env preview list
node scripts/plans.mjs --env preview set <company-id> team
node scripts/plans.mjs --env production --confirm set <company-id> team
```

A company set by hand is marked manual, so billing leaves it alone and never charges it. `set` refuses a company that pays through checkout unless you add `--force`.

### Paying for a plan (test mode)

Billing runs on **AWS App Monetization**, in its sandbox: the whole customer journey works, but checkout takes only test cards and nobody is charged.

- **Starter needs no card.** A new company is put on Starter as soon as it's created.
- **Upgrading:** an admin opens **Usage** and clicks **Upgrade to Team** or **Upgrade to Business**. The card goes in on AWS's secure payment page (run by Stripe), then they come straight back. Before switching the plan, our server asks AWS which plan the company is really on; the return link alone proves nothing.
- **Per person:** each person in the company, admins too, counts once a billing month. The plan price covers the first person and each extra person adds the same again, so 10 people on Team come to $90 a month.
- **Manage billing** opens AWS's billing page: card, invoices, switching plan and cancelling. A cancelled plan runs to the end of its month, then the company goes back to Starter. It keeps its people and personas, but can't add more than Starter allows.
- **Deleting a company** cancels its subscription first, so a deleted company is never left paying.

**To try it:** sign up a new company (the shared demo has no billing), open **Usage**, click **Upgrade to Team**, and pay with Stripe's test card `4242 4242 4242 4242`, any future expiry date and any 3-digit code.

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

This creates the demo admin and employee and puts the three locked demo personas in place (their content lives in the `protected_demo` migration). To try the nightly repair locally, add a `JOBS_SECRET=...` line to `.env.local`, restart `local run`, and run `node scripts/demo-repair-test.mjs` with `AMPLIFY_BACKEND_URL` and `JOBS_SECRET` set (it damages the local demo on purpose, then repairs it).

GitHub sign-in is only set up on the preview and production sites; locally, use email and password.

## License

[MIT](LICENSE)
