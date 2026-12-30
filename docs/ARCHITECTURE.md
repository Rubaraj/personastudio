# PersonaStudio architecture

PersonaStudio is a serverless app on AWS Amplify. It uses Next.js for pages and API routes, Amplify's managed Postgres with built-in sign-in, and Amazon Nova on Amazon Bedrock (Claude as a fallback). Live voice uses Amazon Nova 2.5 Sonic, a speech-to-speech model, through a small voice relay on Amazon Bedrock AgentCore Runtime. Nothing runs while nobody is using it, there is no server to maintain, and Amplify itself stays on its free Basic plan.

Draft 6 · December 12, 2026 · Text practice and scorecards are built (Phase 3), so every visitor, including an automated judge, can finish a session; voice (Phase 4) moves to Amazon Nova 2.5 Sonic through an AgentCore voice relay, so the persona's hidden instructions never pass through the browser; Transcribe + Polly becomes the backup · Built for the AWS "Amplify Your Ideas" competition, Commercial Potential category.

## System map

```mermaid
flowchart LR
  subgraph People
    B["Browser<br/>Admin · Employee · Judge demo"]
  end
  subgraph Amplify["AWS Amplify (free Basic plan, us-east-2)"]
    N["Next.js app<br/>server-rendered pages<br/>persona drafting · scoring<br/>text turns · voice tickets<br/>relay callbacks<br/>demo sign-in · scheduled-job routes"]
    BE["Amplify backend<br/>sign-in: email + password, GitHub<br/>Postgres 17 + row-level security<br/>Data API (server-side only)"]
  end
  subgraph Ohio["Other AWS services, Ohio (us-east-2)"]
    BR["Amazon Bedrock<br/>Amazon Nova Lite: text roleplay<br/>Amazon Nova 2 Lite: drafting, scoring"]
    AM["AWS App Monetization (test mode)<br/>plans · checkout · billing page<br/>invoices"]
  end
  subgraph Virginia["AWS, Virginia (us-east-1)"]
    RL["Voice relay<br/>Bedrock AgentCore Runtime<br/>pay per use, no idle cost"]
    SO["Amazon Nova 2.5 Sonic<br/>listens, thinks and speaks<br/>in one model"]
  end
  subgraph Outside["Outside AWS"]
    GH["GitHub<br/>OAuth sign-in · Actions cron"]
  end
  B -- HTTPS --> N
  B -- sign in --> BE
  N -- queries as the signed-in user --> BE
  N -- prompts --> BR
  N -- plan, people count, one-time checkout links --> AM
  B -. payment and billing pages hosted by AWS .-> AM
  N -- signed 60-second relay link --> B
  B <== microphone audio out, persona voice + captions back ==> RL
  RL <== audio + hidden instructions ==> SO
  RL -- ticket: fetch hidden instructions, save each turn --> N
  GH -- cron with secret --> N
  GH -- OAuth --> BE
```

The thick arrows show the live-voice path. Amplify can't hold a live connection, so the browser streams the microphone to a small **voice relay** on Amazon Bedrock AgentCore Runtime, using a signed link from our server that works once and expires in 60 seconds. The relay fetches the persona's hidden instructions from our server, server to server, and talks to Amazon Nova 2.5 Sonic. The browser only ever sends audio and receives the persona's voice and captions, so the hidden instructions and all credentials stay off the browser.

## Decisions

| Area | Choice | Why |
|---|---|---|
| Hosting | AWS Amplify Gen 3, free Basic plan | The rules require it. One CLI deploys the site and its backend. |
| Framework | Next.js | Server-rendered pages give judges and the AI scorer real content, and API routes live in the same app. |
| Region | us-east-2 (Ohio) for the app, database and text AI; us-east-1 (Virginia) for live voice | Nova 2.5 Sonic isn't offered in Ohio, and its live stream can't be called across regions. The voice relay sits next to Sonic in Virginia. Everything else stays in Ohio. |
| AWS plan | Paid plan inside an AWS Project (AWS-Hackathon) | No monthly fee; the credit is used first. Using Virginia means lifting the project's Ohio-only lock ("Activate advanced features", done by the owner). That is one-way and removes the project's $80/month hard spend limit, so budget alarms, an automatic budget action and in-app limits replace it (see Security). |
| Database | Amplify managed Postgres 17 | Relational data, built-in sign-in, and row-level security to keep companies separate. |
| Data access | Server-first | The browser only signs in. Server code queries as the user, and row-level security is a second layer. |
| Sign-in | Email + password, and GitHub | Built in and free, with no passwords in our tables. |
| Accounts | Admins sign up, and admins invite employees | Any company can start on its own. Employees join only by invitation. |
| Judge access | One-click "Try as Admin" and "Try as Employee" | No credentials needed. The sample company resets nightly. |
| Voice | Amazon Nova 2.5 Sonic, one speech-to-speech model that listens, thinks and speaks | About 1.4 seconds from the end of speech to the reply (reported by an AWS customer), natural voices, and it hears *how* the employee speaks, not just the words. Closest AWS match to the Deepgram voice agent the team already knows. |
| Voice connection | The browser connects to our **voice relay** on Bedrock AgentCore Runtime, never to Sonic directly | Sonic needs the hidden instructions as plain text when the conversation starts. If the browser opened the connection, any employee could read them in the browser's developer tools. The relay holds them instead. AgentCore is serverless (billed per second of use), holds WebSocket connections up to 60 minutes, and is AWS's recommended host for Sonic. |
| Relay sign-in | Our server signs a WebSocket link for one relay session: SigV4, valid 60 seconds, carrying a one-time ticket | No AWS keys or long-lived tokens in the browser. The ticket is inside the signed part of the link, so the browser can't change it, and it works once. |
| Relay ↔ our server | Server-to-server calls with a shared secret: the relay trades the ticket for the hidden instructions, then saves each finished turn | The hidden instructions only travel relay ↔ our server ↔ Sonic. The transcript used for scoring is written by the relay and the server, never by the browser. |
| Relay code | A small Python program in `relay/`, deployed with the AgentCore CLI (one relay per environment) | AWS's AgentCore SDK and Sonic examples are in Python, and direct code deployment needs no container registry. Written from scratch for this project. |
| Interrupting | Built into Sonic: when the employee talks over the persona, Sonic stops and the browser clears its audio queue | Feels like a real call, with nothing for us to tune. |
| Voice backup | Amazon Transcribe (listens) + Nova Lite (thinks) + Amazon Polly generative voices (speaks), all called through our server | Only if Sonic fails the Phase 4 test (speed, staying in character, keeping secrets). Text practice and scoring stay on Amplify either way. |
| Roleplay model | Text: Amazon Nova Lite, through the `persona_ai` Bedrock integration (fallback: Claude Haiku 4.5). Voice: Amazon Nova 2.5 Sonic | Nova Lite gives fast text replies at about a twentieth of Haiku's price, and this account may call it 200 times a minute. Nova 2 Lite sounded slightly more natural in testing, but its limit is 20 a minute, too low for a busy demo. Both voice and text get the same hidden instructions, so a persona behaves the same in each. |
| Leak guard | The server checks every persona reply before the employee sees it, and replaces any that repeat 12 words of the hidden instructions, echo them back, or step out of character | Replies stream to the page with the last 11 words held back, so the guard acts before a leak reaches the screen. While streaming it reads the reply both as received and tidied (so "*sighs*" can't split a copied run), and it knows a name after a title ("Dr. Patel"). In a voice call, a held-back reply stays held back until it is over, even across a handover. Tested Dec 29, 2026, with a stricter check than the guard's: 0 of 32 attempts by text and 0 of 25 voice replies gave the secret away (README, AI quality checks). |
| Draft and score model | Amazon Nova 2 Lite (fallback: Claude Sonnet 4.6) | Stronger reasoning for personas, rubrics and scorecards at a fraction of Sonnet's price. Passed the Phase 3 consistency test: a strong conversation scored 100% and a weak one 25%, five times each, with no score changing between runs. |
| Live check | The same Playwright setup, read-only, against preview after each deploy and nightly, and production nightly | One visitor's worth of traffic (about 10 page loads, one page at a time, at most 5 minutes). The tripwire allows only page loads and the demo sign-in. `GET /api/health` (no database, no sign-in) tells it when a new preview deployment is live. |
| Browser tests | Playwright with axe accessibility scans, on every pull request, against the throwaway local stack GitHub already starts for the security checks | Proves the "clean, responsive UI" at 320, 390 and 1280 px and in dark mode, with no AWS use: the stack has no AWS credentials, and a tripwire fails any test that calls the AI or voice routes. |
| Scorecard | 1–5 per rubric item from the AI; the overall % (average ÷ 5) computed by our code; quotes kept only if the employee really said them, within one reply; a missing score is an error (retried), never a 1 | The AI judges; our code does the arithmetic and checks the evidence, so a scorecard can't contain an invented quote. |
| Session length | The persona speaks first; the employee ends the session, or it stops at 20 persona replies. Unlimited retakes within daily limits | Predictable cost and scoring time. An unfinished session reopens instead of starting a new one. |
| AI and voice access | Our own AWS role for each Amplify environment (`full` role mode), plus one role for each voice relay | No API keys. The app's role may call Nova in Ohio, sign links to its own relay, and use App Monetization's runtime actions for billing. The relay's role may stream to Nova 2.5 Sonic in Virginia, read its one secret and write its logs, nothing else. |
| Scheduled jobs | GitHub Actions cron | Free. Resets the demo nightly and keeps the backend from pausing after 7 idle days. |
| Recordings | None for now | No audio is stored, only text transcripts. |
| Billing | AWS App Monetization, in its sandbox (test mode) for now. The customer is the company, billed per person a month, admins included. Starter $0 with 5 people included and no more; Team $9 and Business $19, each covering the first person, then the same again per extra person | AWS hosts the payment page, card details, invoices and the billing page, so our app never sees a card. Our database still enforces each plan's limits; billing only decides which plan a company is on. It's off wherever the app id setting is missing, so the local stack, the automatic checks and the shared demo run without it. |

## Data flows

### 1. Sign-in and the judge demo

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js server
  participant BE as Amplify backend
  participant GH as GitHub
  B->>BE: email + password, or GitHub
  BE->>GH: GitHub sign-in check
  GH-->>BE: verified GitHub identity
  BE-->>B: session, kept as a cookie
  B->>N: open a page (cookie sent)
  N->>BE: who is this?
  BE-->>N: user id, company, role
  B->>N: "Try as Admin" button
  N->>BE: sign in the demo user
  N-->>B: demo session cookie
```

### 2. Admin drafts a persona with AI

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js server
  participant BE as Amplify backend
  participant BR as Amazon Bedrock
  B->>N: answers or pasted description
  N->>BE: is this user an admin here?
  N->>BR: Nova 2 Lite: draft persona + rubric
  BR-->>N: persona, scenario, rubric as JSON
  N-->>B: editable draft
  B->>N: edits, then save
  N->>BE: save persona and rubric (as admin)
  B->>N: assign to employees
  N->>BE: save assignments
```

### 3. Text practice turn

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js server
  participant BE as Amplify backend
  participant BR as Amazon Bedrock
  B->>N: employee message (their own words only)
  N->>BE: as the user: is this my active session? (row-level security)
  N->>BE: daily limit, then save the message (server only)
  N->>BE: load the persona and hidden instructions (server only)
  N->>BR: Nova Lite: hidden persona + transcript
  BR-->>N: reply streams in
  N-->>B: reply streams to the page, checked by the leak guard
  N->>BE: save the reply (server only)
```

### 4. Voice practice (live)

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js server
  participant BE as Amplify backend
  participant RL as Voice relay (AgentCore)
  participant SO as Nova 2.5 Sonic
  B->>N: start voice session
  N->>BE: check assignment, voice minutes left today, voices in use
  N->>BE: create session + one-time ticket (stored hashed)
  N-->>B: signed relay link (60 seconds, ticket inside)
  B->>RL: open WebSocket with the signed link
  RL->>N: ticket + relay secret
  N->>BE: check ticket (once, unexpired), load hidden persona
  N-->>RL: hidden instructions, voice, this call's limit
  RL->>SO: open stream: settings, voice, hidden instructions
  loop until the employee ends or the call's limit
    B->>RL: microphone audio (16 kHz)
    RL->>SO: audio
    SO-->>RL: persona's voice (24 kHz) + text of both sides
    RL-->>B: voice + captions
    RL->>N: save the finished turn (relay secret)
    N->>BE: save messages (server only)
  end
  RL->>N: session ended, seconds used
  N->>BE: close session, count voice minutes
```

Our server checks the limits, then gives the browser a signed link to the voice relay that works once within 60 seconds. The relay trades the link's ticket for the hidden instructions in a server-to-server call and opens the stream to Nova 2.5 Sonic. From then on the browser sends only microphone audio and gets back only the persona's voice and captions. The relay saves each finished turn through our server, so the transcript for scoring never comes from the browser. If the employee talks over the persona, Sonic stops and the browser clears its audio. When the call reaches its limit, the relay ends the conversation politely. Each persona has its own limit, set by the admin (any number of minutes); daily voice use is limited in minutes, per employee and per company. The relay renews Nova 2.5 Sonic's stream before it runs out (about every 6 minutes) and moves a long call to a new connection, so a call runs until the persona's limit. A scripted 7-minute test call came through 5 renewals and 2 handovers with every line saved (Dec 29, 2026).

### 5. Scoring and the scorecard

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js server
  participant BE as Amplify backend
  participant BR as Amazon Bedrock
  B->>N: end session
  N->>BE: claim the session (active → scoring, once only); load transcript + rubric
  N->>BR: Nova 2 Lite: review against the rubric
  BR-->>N: scores, quotes as evidence, tips (forced tool call)
  N->>N: check scores and quotes; compute the overall %
  N->>BE: save scorecard (server only); mark the assignment completed
  N-->>B: scorecard page
```

The server scores the transcript it saved itself, never one sent by the browser. Text and voice sessions are scored the same way.

**Compliance rules.** A persona can have up to 6 rules: something the employee must say, or must never say. They are public, like the rubric: employees see them under the briefing. When a persona has rules, the same scoring call also judges each one (followed, not followed, or unsure) with a quote, so there is no extra AI call. The app then checks the answer in `checkCompliance()` (`src/lib/scoring-core.ts`): a verdict that needs evidence (a must-say said, a must-not-say broken) only stands with words the employee really said; without them, or when the model is unsure, the rule **needs review**. The session's result is computed in code (`src/lib/compliance.ts`): any rule not followed is a **Fail**, then any needing review is **Needs review**, otherwise **Pass**. It sits beside the overall %, which it never changes. The scorecard saves each rule as it was, so editing the persona later doesn't rewrite old results. Admins can correct any verdict with a reason; the correction goes in `compliance_reviews` (who, when, why) and the AI's own verdict stays on the scorecard. The database stamps the time itself, and a correction must name a rule that scorecard has.

### 6. Scheduled jobs

```mermaid
sequenceDiagram
  participant EB as Amazon EventBridge
  participant N as Next.js server
  participant BE as Amplify backend
  EB->>N: 3 AM Pacific: POST /api/jobs/demo-repair (x-jobs-secret)
  N->>BE: repair_demo() (server only)
  BE-->>N: what it fixed (usually nothing)
  N-->>EB: 200 in milliseconds
```

Amplify has no built-in scheduler, so an EventBridge rule calls the app through an API destination.

| Piece (us-east-2) | Name | Notes |
|---|---|---|
| Connection | `personastudio-jobs` | API key auth: sends the `x-jobs-secret` header. Its key is stored in Secrets Manager (about $0.40 a month), shared by both environments |
| API destinations | `personastudio-demo-repair-preview`, `personastudio-demo-repair-production`; `personastudio-billing-sync-preview` (production's is added at release) | POST to each environment's `/api/jobs/demo-repair` or `/api/jobs/billing-sync`, at most 1 call a second |
| Rules | `personastudio-demo-repair-preview` (production's is added at release) | `cron(0 11 * * ? *)`, 3 AM Pacific; two targets, the demo repair and the billing sync, each with at most 2 retries within an hour |
| IAM role | `personastudio-eventbridge-jobs` | Trusted by EventBridge in this account only; may only call those destinations |
| App secret | `JOBS_SECRET` (Amplify secret, preview and production) | The same key the connection sends |
 The key lives in the EventBridge connection (stored in Secrets Manager) and as an Amplify secret. The repair is safe to repeat, because EventBridge retries a failed call.

The demo is protected rather than reset: the three demo personas, the demo admin and employee, and the employee's demo assignments are marked `protected`. A database trigger refuses any change or delete of a protected row by a user, and only the server can mark rows protected. Users also can't rename or delete the demo company, or create, change or turn off its invite links. The nightly repair puts that content back exactly as seeded (from the private `demo_seed` table), restores the company name, keeps one active invite link, and clears voice sessions that never connected. The repair and the team rebuild each take an advisory lock, and the job answers 500 if either fails so EventBridge retries. Nothing a visitor created is changed or deleted. "Try as Admin" and "Try as Employee" (`POST /api/demo/[role]`) refuse requests from other websites (`Sec-Fetch-Site` and `Origin`, `src/lib/same-origin.ts`).

The demo also has a **sample team**: six employees with no sign-in account (they can't log in), protected like the rest. `refresh_demo_team()` (server only) rebuilds their practice from private templates (a transcript and scorecard per persona and level), dated relative to the moment it runs, so the team report always has recent data. The nightly job calls it after the repair. It deletes and rebuilds only the sample team's own sessions and protected assignments. Emily's refund persona carries two demo compliance rules, and the sample scorecards for it show all three results: Pass, Needs review and Fail.

### 7. Team report and CSV

Admins open `/app/reports`; employees are redirected to `/app`. The page and the two CSV routes (`/api/reports/people.csv`, `/api/reports/attempts.csv`, 403 for anyone but an admin) load the company's members, personas, assignments and scored sessions with their scorecards **as the signed-in admin**, so row-level security limits them to that company (newest 5,000 scored sessions). All the sums happen in `src/lib/report-core.ts`, a pure module tested in CI: the filters (period, scenarios, people, text or voice, assigned only, compliance result, and an optional pass mark that overrides each scenario's own), compliance pass rates and most-missed rules (after admin corrections), assignment statuses (from every attempt; scores follow the period), the tables, the skills grid and CSV building, which defuses cells that start with `=`, `+`, `-` or `@`.

### 8. Billing (AWS App Monetization)

```mermaid
sequenceDiagram
  participant B as Browser (admin)
  participant N as Next.js server
  participant AM as AWS App Monetization
  participant BE as Amplify backend
  B->>N: GET /app/billing/upgrade?plan=team
  N->>N: signed in, admin of a real company, plan not set by hand
  N->>AM: subscription checkout (company id, Team, return link)
  AM-->>N: one-time payment page link (about 10 minutes)
  N-->>B: 303 to AWS's payment page
  B->>AM: card details, on AWS's page (Stripe)
  AM-->>B: back to /app/billing/return?plan=team
  B->>N: GET /app/billing/return
  N->>AM: getSubscription(company id), up to 4 tries
  AM-->>N: Team, and when its billing month ends
  N->>BE: set_company_plan_from_billing(company, team) (server only)
  N->>AM: count each person once for this billing month
  N-->>B: 303 to /app/usage with "Payment received"
```

The checkout and billing links are plain GET links to our own routes, which redirect to AWS's page, so the site's `form-action 'self'` security rule stays as it is.

- **The customer is the company.** App Monetization's user id is our company id. Only the company's admins see the billing buttons and can open these routes; employees and the shared demo never can.
- **Sign-up:** right after `create_company`, the server puts the new company on Starter with no card. It runs after the response, so it never slows down or blocks sign-up; the nightly sync catches any miss.
- **Counting people:** each member is one `employee_seat` event per billing month. The event's token is made from the company, the person and the month, so a retry counts once. `billing_seat_reports` remembers who has been counted. Someone who joins counts from that month; someone who left isn't counted the next month.
- **The plan follows AWS, never the return link.** `set_company_plan_from_billing()` (server only) sets `companies.plan_id` to what `getSubscription` says, refuses the demo, and marks open upgrade requests handled. Our database keeps enforcing the limits as before.
- **Manage billing:** `/app/billing/manage` opens AWS's billing page: card, invoices, switching plan and cancelling. A cancel takes effect at the end of the billing month; the nightly sync then moves the company back to Starter.
- **Deleting a company** cancels its subscription first. If the cancel fails, nothing is deleted.
- **Set by hand:** a company given a plan with `scripts/plans.mjs` (a pilot) is `manual`, and billing leaves it alone and doesn't bill it. Companies already on a paid plan before billing existed start as manual.
- **Nightly sync:** `POST /api/jobs/billing-sync`, with the same `x-jobs-secret` as the demo repair, as a second EventBridge target. It puts any company with no subscription on Starter, syncs each plan and counts anyone missed. It answers 500 on any failure, so EventBridge retries.
- **Loading a page makes no AWS calls.** The Usage page reads `billing_accounts` only.

| Piece | Name | Notes |
|---|---|---|
| App Monetization app | PersonaStudio, us-east-2 (the only region the service runs in) | Metric `employee_seat` (a count, monthly). Plans Starter, Team and Business, matched to ours by name. They are drafts, which is what the sandbox reads |
| Test seller | Sandbox payment registration | Placeholder details, active. Going live needs a real seller registration, which isn't done |
| IAM | Inline policy `AppMonetizationRuntime` on each environment's role, added when billing is switched on there (preview: Dec 29, 2026) | `GetEntitlementDecision`, `PutEvent`, `PutAwsServiceEvent`, `ListPlans`, `CreateSubscriptionCheckoutSession`, `CreateOneTimeCheckoutSession`, `CreateBillingPortalSession`, `CancelSubscription`, `GetSubscription`. `Resource` is `*`, because the service doesn't yet check permissions per app |
| Settings | `MONETIZATION_APP_ID` (the sandbox app's ARN), `APP_ORIGIN` (the site's address, for return links) | Server-only Amplify variables, per environment. The ARN contains the AWS account number, so it never reaches the browser or the repo. Without them billing is off and the Usage page shows the "Request upgrade" form |
| Code | `src/lib/monetize.ts` (AWS's helper, copied as is), `src/lib/billing.ts`, `src/lib/billing-core.ts` (pure, tested by `scripts/billing-rules.mjs`), `src/app/app/billing/*`, `src/app/api/jobs/billing-sync` | |

## Data model

All tables live in Postgres's `public` schema. Accounts and password hashes live in the platform's separate `auth` schema, which our code can't read. Each migration that creates a table also adds its grants and row-level security rules.

| Table | Holds | Who can read | Who writes |
|---|---|---|---|
| companies | Name, plan (Starter by default), created by, created at | Members of that company | Admin, at sign-up; the plan only by the server (billing, or `scripts/plans.mjs`) |
| members | User id, company, role (admin or employee), display name | Admins: whole company. Employees: themselves. | Server, on sign-up or accepted invite |
| invites | Email, company, status, expiry | Admins of that company | Admins, through the server |
| personas | Name, role, scenario, public brief, voice, difficulty, longest voice call (minutes), pass mark (50–100%, default 70), compliance rules (up to 6: text, must say or must not say, a tip) | Admins, and employees for assigned personas only | Admins |
| persona_secrets | Hidden instructions and goals the employee must not see | Admins only. The server reads them for roleplay. | Admins |
| rubrics | Criteria with weights and descriptions, per persona | Admins, and employees for assigned rubrics | Admins |
| assignments | Persona, employee, due date, completed (the first attempt at or above the persona's pass mark) | Admins and the assigned employee | Admins |
| practice_sessions | Persona, employee, mode (text or voice), status (active, scoring, scored, score failed, or empty when the employee never spoke: kept so a call's minutes still count, left out of every list), persona replies, start, end, and a turn lock (one text reply at a time; a second message meanwhile is refused). Voice adds when the call connected, its limit and its length; the hashed one-time ticket and its expiry live in their own table | The employee and company admins (never the ticket) | Server only (no insert, update or delete grants for users) |
| messages | Session, position, speaker (persona or employee), text (up to 1,000 characters), time | The employee and company admins | Server only |
| scorecards | Overall %, score per criterion (1–5) with evidence quotes and feedback, summary, tips, compliance results (each rule as it was, its verdict, the quote), model used | The employee and company admins | Server only |
| compliance_reviews | An admin's correction of one compliance verdict: the session, which rule, the right verdict, the reason, who and when | The employee whose session it is, and company admins | Company admins only, signing as themselves |
| usage | User, day, sessions started, voice minutes used | Nobody through the API | Server only |
| pricing_plans | The pricing page's plans: name, price, features, button, order, shown or hidden | Everyone, active plans only | Server only, through `scripts/pricing.mjs` |
| upgrade_requests | An admin's request for another plan: company, plan, who asked, when, when handled | The company's admins | Admins through `request_upgrade()`; marked handled by `scripts/plans.mjs` or when billing changes the plan |
| billing_accounts | Per company: its App Monetization plan, when its billing month ends, set by hand or not (`manual`), last sync | Nobody through the API | Server only |
| billing_seat_reports | Who has been counted for which billing month: company, user, month | Nobody through the API | Server only |

## Security

- **The browser holds only a session cookie.** No database password, API key or AWS credential is sent to the browser. Amplify's publishable key is public by design and grants nothing on its own.
- **Row-level security on every table.** Even server queries run as the signed-in user, so a bug in our code still can't show one company's data to another. `db lint` flags any table left unprotected.
- **Server-only writes for anything that matters.** Only trusted server code writes scorecards, transcripts and usage counts.
- **Hidden persona instructions stay hidden.** They sit in an admin-only table. For text, the server adds them to the prompt. For voice, only the relay receives them, server to server; they never pass through the browser.
- **The voice relay gets a signed link, not keys.** Our server signs a WebSocket link to its own relay. It works once, expires in 60 seconds, and carries a one-time ticket inside its signed part. No AWS secret is in it.
- **Card details never touch our app.** The payment and billing pages are AWS's own. Our server gets one-time links to them (valid about 10 minutes) and asks AWS for the plan afterwards. The billing tables have row-level security on and no user access at all.
- **The relay and our server trust each other through a shared secret** kept in Amplify's secret store and in AWS Secrets Manager. The relay's own AWS role can only stream to Nova 2.5 Sonic, read that secret and write logs.
- **Limits cap abuse and spending:** daily session limits per user, daily voice minutes per employee and per company, a per-persona call limit (enforced by the relay), tighter limits for demo users, and a cap on voice sessions running at once. A company's daily totals are read and added to one request at a time (a lock per company in `take_ai_quota()` and `start_voice_call()`), so two requests at the same moment can't both take the last use or the last voice minutes.
- **Spending without the project's hard limit:** after the region lock is lifted, the $80/month hard stop goes away. It is replaced by AWS budget alarms at $25/$50/$75 and an AWS Budgets action that blocks the app's and relay's AI access automatically at the top threshold.

## Costs (estimates from planning)

> **Measured costs replace these estimates:** see [COSTS.md](COSTS.md). A text practice with its scorecard measured $0.0025 (estimated $0.01), and a 5-minute voice practice $0.061 (estimated $0.07 to $0.08).

Model prices are from the AWS price list for Ohio (us-east-2), per million tokens in / out: Nova Lite $0.06 / $0.24, Nova 2 Lite $0.33 / $2.75. For comparison, the Claude fallback is Haiku 4.5 $1 / $5 and Sonnet 4.6 $3 / $15. Nova 2.5 Sonic in Virginia (us-east-1), per thousand tokens: speech in $0.003, speech out $0.012, text in $0.00033, text out $0.00275. AgentCore Runtime (Arm): $0.1276 per vCPU-hour and $0.0169 per GB-hour, billed per second of actual use; waiting on the network costs no CPU.

| Item | Basis | Estimate | Paid from |
|---|---|---:|---|
| Amplify hosting + backend | Free Basic plan | $0 | Free plan; usage checked Dec 29, 2026 ([COSTS.md](COSTS.md)) |
| Text roleplay, Nova Lite | ~20 turns (~30k tokens in, ~4k out) | ~$0.003 | AWS credits |
| Scorecard, Nova 2 Lite | ~10k tokens in, ~2k out | ~$0.009 | AWS credits |
| Persona draft, Nova 2 Lite | Once per persona | ~$0.006 | AWS credits |
| Voice, Nova 2.5 Sonic | 5 minutes in (~7,500 speech tokens), ~2.5 minutes of persona speech out (~3,750 tokens), assuming ~25 speech tokens per second; to measure in the Phase 4 test | ~$0.07 | AWS credits |
| Voice relay, AgentCore | 5 minutes, mostly waiting on the network | ~$0.002 | AWS credits |
| GitHub Actions | Public repository | $0 | Free |

A text session with its scorecard comes to about **$0.01**. A voice session with its scorecard comes to about **$0.08**, most of it for Sonic's speech. Every AI and voice cost comes out of the same ~$120 AWS credit: about 1,600 voice sessions, or many thousands of text sessions. With the Claude fallback it would be about $0.11 and $0.16 per session.

## Risks and open items

| Level | Risk | Plan |
|---|---|---|
| Resolved | Paid AWS usage next to the free Amplify app | Answered on the competition's Discussion tab by AWS (Dec 11, 2026): other AWS services such as Bedrock, Transcribe and Polly are fine and optional; only the front end must be on the Amplify free tier, built with the Amplify skill. Using more services earns no extra points. Report running costs in the article. |
| High | The app must stay live through judging and the finalist revision week (to about Feb 19, 2027) | AWS's answer stressed this. The Free plan pauses an idle backend after 7 days. Strict daily caps per user and for the demo, budget alarms, a keep-alive ping every 2 days, and a weekly credit check through February. |
| High | AWS credits run out, now without the project's hard spend limit | Lifting the region lock removes the $80/month hard stop. Replace it before voice goes live: budget alarms at $25/$50/$75, an AWS Budgets action that denies AI access at $75, strict daily caps, and a weekly credit check. |
| High | The voice relay is untested | Phase 4 starts with a test: signed link, relay on AgentCore, Sonic stream, microphone audio in Chrome, Edge and Safari. Measure the delay, check the persona stays in character and keeps its secrets. If it fails, use the Transcribe + Polly backup. |
| Medium | Relay cold start | A new AgentCore session may take a few seconds to start. Open the relay when the practice page loads ("Getting ready…"), before the employee speaks. |
| Medium | At most 20 Sonic conversations at once per AWS account and region (AWS won't raise it) | The server counts voice sessions in progress and offers text when voice is busy. Plenty for judging. |
| Medium | Sonic's connection lasts about 8 minutes, and Sonic sometimes ends one early | The relay moves the call to a fresh Sonic stream every 6 minutes, at a quiet moment (at 7 regardless), with the conversation so far; a dropped stream is reopened the same way (up to 3 times a call). Longer than one relay connection (AgentCore's session maxLifetime, and its 60-minute WebSocket limit), the browser hands the call over to a new connection at a quiet moment, and the new one carries on from the transcript. Each connection (leg) reports its end with its number: the end of an older leg doesn't close a call a newer leg carries, and a new leg the browser never moved to gives its place back. A leg that can't start still reports its end, and a call whose end is never reported counts its real use (to its last saved line), not its whole limit. |
| Medium | Bedrock in Virginia said the account "is being verified" (Dec 12, 2026) | Check again after the region lock is lifted; call Nova 2 Sonic once before building. |
| Medium | Free plan pauses the backend | It pauses after 7 idle days, or when the monthly compute allowance runs out. The keep-alive covers the first case, and usage caps protect against the second. |
| Medium | Bedrock limits on a new account | Call each model once in the console and check quotas before the demo. |
| Medium | 60-second request limit | Scoring must finish in one request. Keep prompts tight, show progress, and allow a retry. |
| Low | GitHub allows one callback URL per OAuth app | Register one GitHub OAuth app for preview and one for production. |
| Low | Judges share the demo users | They may see each other's sessions until the nightly reset. |
| Low | Nova Lite sometimes refuses a jailbreak in stiff words ("I can't share confidential information") | It never showed the instructions in testing, and the guard replaces replies that clearly break character. Re-run `scripts/persona-leak-test.mjs` after any prompt change. |
| Low | Amazon Nova may not be good enough at roleplay or scoring | Tested in Phase 3: scoring passed the consistency test and roleplay passed the leak test (see the README). If Nova falls short, switch that step to Claude Haiku 4.5 / Sonnet 4.6: the model is a setting, and the roles already allow both. Claude needs Anthropic's one-time use-case form in Bedrock first. |
| Resolved | Nova 2 Sonic's speech-token rate is not published | Measured on Dec 14, 2026: a 297-second call used 3,349 speech tokens in and 3,554 out, $0.057 of Nova 2.5 Sonic ([COSTS.md](COSTS.md)). |
| Medium | The app runs on the free Basic plan (the hackathon requires it), which stops the app when a monthly allowance runs out (5 vCPU-hours including builds, 200 database BCU-hours) | On Dec 29, 2026 the December cycle had used 55% of the CPU (mostly builds) and 13% of the database. January's estimate is about a third of the CPU. Ship in fewer, larger PRs and check the console's Usage page weekly. We don't use Pro. See [COSTS.md](COSTS.md). |
