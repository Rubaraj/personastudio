# Changelog

A plain-language diary of the build. Each step says **what** we did, **why**, and **where** to look. The newest entries are at the top.

Phases follow the build plan: 0 Foundations, 1 Accounts, 2 Personas, 3 Text practice and scorecards, 4 Voice, 5 Polish, 6 Submission.

---

## Phase 5: Polish

### 2026-12-29: App Monetization Phase 6: billing switched on for preview (test mode)
- **What:** preview now takes test-mode payments. Production is unchanged.
- **AWS changes (owner's yes, Dec 29):**
  - Preview's role got the `AppMonetizationRuntime` permission: the nine App Monetization actions the app uses, and nothing else.
  - The 3 AM Pacific schedule on preview now also calls `/api/jobs/billing-sync`, through a new address, `personastudio-billing-sync-preview`. The schedule's role may call that address too.
  - Preview has two new settings: `MONETIZATION_APP_ID` (the test-mode app; it holds the account number, so it isn't in the repo) and `APP_ORIGIN` (preview's address, so AWS sends people back to preview after checkout).
- **Why this pull request:** settings take effect on the next deployment. A deploy from a laptop would build against a separate, empty test database, so this small docs change goes through dev instead, and preview rebuilds from git on its own database.
- **Next:** the preview test with a throwaway company and Stripe's test card, then the same for production at release.
- **Where:** `docs/ARCHITECTURE.md` (scheduled jobs and billing tables).

### 2026-12-29: App Monetization Phase 5: the docs explain billing
- **What:** the README, architecture, costs and toolkit-proof pages now describe how paying for a plan works. No code changed.
- **README:** "What's bought" says the price is per person, admins included, with checkout built in. A new **Paying for a plan (test mode)** section explains Starter with no card, upgrading, how people are counted, the billing page, cancelling and deleting, and how a reviewer can try it with Stripe's test card `4242 4242 4242 4242` on a new company (the shared demo has no billing). "Limits, honestly" now says plainly that there are no real payments: it's test mode, and going live needs a registered seller. Prices say "per person" everywhere, and the security checks count is now 208.
- **Architecture:** App Monetization is on the system map, with a new **Billing** decision, a step-by-step diagram of checkout and the return, the AWS pieces (app, test seller, the permission each environment's role gets, the two settings), and the two new tables in the data model.
- **Costs:** App Monetization is $0 in test mode. Once real payments start, AWS's fee is 2.9% + $0.30 a card payment in the US (more for cards from abroad or local currencies, $15 a dispute), and the usage events we send stay well inside the free 500,000 a month. Worked examples: a 10-person Team ($90) pays $2.91 in fees.
- **Toolkit proof:** a row for the billing tables, built the Amplify skill's way, and a line saying the AWS Agent Toolkit's `aws-app-monetization` skill set up the plans and the test seller.
- **Why now:** the docs reach `main` with the same release as the billing code, so judges read what the app really does.

### 2026-12-29: App Monetization Phase 4: billing buttons on the Usage page
- **What admins see when billing is on:**
  - **On Starter:** "Starter is free for up to 5 people, with no card needed", then **Upgrade to Team** and **Upgrade to Business** buttons, and a line saying the card goes on a secure payment page.
  - **On a paid plan:** how many people are billed this month (admins included), when the billing month ends, a button to switch plan, and **Manage billing** (card, invoices and cancelling, on AWS's page).
  - **After checkout:** a message at the top, such as "Payment received. Your company's new plan is active." or "Checkout didn't finish, so nothing was charged."
- **"Per person", not "per employee" (owner's choice):** admins are billed too, so "per employee" read as if they were free. The buttons and the public pricing page now say "per person / month", with "Per person, per month, admins included" under the pricing page's headline. The voice-minute lines now say "per person" too. A small database change swaps only those words, so nothing else on the plans changes. It reaches preview and production when merged.
- **When billing is off** (the local stack, the automatic checks, and both live sites until Phase 6), the page is exactly as before: the "Request upgrade" form. The same goes for a company whose plan you set by hand.
- **Checked:** screenshots at phone (390 px) and desktop (1280 px) widths with billing off, on Starter, and on Team, using a throwaway company on the local database that was deleted afterwards. Loading the page makes no calls to AWS. All 29 PR browser tests, unit tests, the type check and lint pass.

### 2026-12-29: App Monetization Phase 3: the server code (billing still switched off)
- **What:** the code that connects the app to AWS App Monetization. Nothing changes for anyone yet: it all stays off until the app id setting is added to an environment (Phase 6). The local stack and the automatic checks run with billing off, exactly as before.
- **New companies go on the free plan:** right after a company is created, our server puts it on Starter in App Monetization, with no card. It never slows down or blocks sign-up; if it fails, the nightly sync tries again.
- **Everyone counts once a month:** when someone joins, and every night, each person in a company is reported once for the current billing month. A retry can't count anyone twice.
- **Three new links for admins:**
  - **Upgrade** (`/app/billing/upgrade?plan=team` or `business`) sends them to AWS's payment page. That's the only place a card is asked for.
  - **Return** is where AWS sends them back. The link alone proves nothing: we ask AWS which plan the company is really on, then switch the plan to match.
  - **Manage billing** opens AWS's billing page (card, invoices, change or cancel).
- **Deleting a company cancels its subscription first.** If the cancel fails, nothing is deleted, so a deleted company is never left paying.
- **Nightly sync** (`/api/jobs/billing-sync`): puts any company with no subscription on Starter, moves a company whose paid plan ended back to Starter, and counts anyone missed. It uses the same secret as the demo reset job.
- **Hand-set plans stay put:** a company you gave a plan with `plans.mjs` (a pilot) is marked "manual", and billing leaves it alone and doesn't bill it. Companies already on a paid plan before billing existed are treated the same way. `plans.mjs` now refuses to change a company that pays through App Monetization unless you add `--force`, and its list shows each company's billing status. `pricing.mjs` reminds you that the pricing page and what customers pay are set in two places.
- **Snag we fixed:** AWS's helper file looks for an optional settings file, and that made the build copy the whole project into the server code: docs, tests, migrations and a local config file. One comment in that file tells the build to skip it. The build output was checked to be clean again.
- **Tests:** 22 new billing rules in `npm test`. All tests, the type check, lint and the build pass.

### 2026-12-29: App Monetization Phase 2: the database side (applied on the local test database)
- **What:** one new database change with two tables and one function:
  - **Billing status, per company:** which App Monetization plan it's on, when its billing month ends, and whether the owner gave it a plan by hand (a pilot).
  - **Who's been counted:** one line per person per billing month, so nobody is billed twice for the same month.
  - **A function that sets a company's plan from what it paid for:** only our server can run it. It never touches the shared demo, refuses unknown plans, leaves hand-set plans alone, and closes any open "upgrade request" when the plan changes.
- **Why it's locked down:** people in the app can't read or change any of this, not even admins. Only our server can. The company-walls test now checks that too: 8 new checks, and all 208 pass on the local test database. Preview and production aren't changed until the PR is merged.
- **Not changed:** the plan limits themselves (people, personas, voice minutes) work exactly as before. Billing only decides which plan a company is on.

### 2026-12-29: App Monetization Phase 1 — plans created as drafts (sandbox only)
- **What:** created the PersonaStudio app in AWS App Monetization, one "Users" count and three **draft** plans, then read them back from AWS to check:
  - **Starter:** $0.00 a month, up to 5 users, blocked past that.
  - **Team:** $9.00 a month covering the first user, then $9.00 for each extra user.
  - **Business:** $19.00 a month covering the first user, then $19.00 for each extra user.
- **Why Team isn't "$0 plus $9 per user":** a plan with nothing due at checkout might never ask for a card. With the first user paid up front, checkout always collects one. The bill is the same either way (10 users = $90).
- **Sandbox:** AWS made a matching sandbox copy automatically, where checkout uses test cards and nobody is charged.
- **Nothing is published:** nobody can buy anything yet, and nothing in the app has changed.
- **Not doing:** going live with real money (a real seller registration, business and tax details) is out of scope for now and stays the owner's decision for later.
- **Snag we hit:** the AWS command line doesn't accept upgrade and downgrade links on a plan yet, so the plans were created without them. Changing plans goes through AWS's checkout and billing portal instead.
- **Sandbox test seller account: active.** Test checkouts can now take Stripe test cards. The Stripe setup used test data only. The test link came from AWS's App Monetization tool, and its page was marked "test account with test data".
- **Lesson:** the console's "Set up payouts" button opened a different Stripe page with no test label, and it started a *live* registration as well. That registration is pending and unfinished: no money, no bank account, and nothing can be published from it. For the sandbox, get the setup link from the App Monetization tool, not from that button.

### 2026-12-29: Taking real payments with AWS App Monetization (planning, nothing created yet)
- **What:** we're starting to connect PersonaStudio to **AWS App Monetization**, so a potential client can choose a plan and pay without us switching their plan by hand with `scripts/plans.mjs`. This step is planning only. No plans, AWS resources or app code have been created yet.
- **Why:** to share the app with potential clients and charge them. Today the "Ask to upgrade" button only sends us a request, and no payment is taken.
- **Decisions so far:**
  - **Who pays:** the company admin. The company is the customer, not each employee.
  - **Prices stay our own:** Starter is free for up to 5 users, Team is $9 per user a month, and Business is $19 per user a month. We didn't use competitors' prices.
  - **Billed per user:** once a month the app reports how many employees each company has, and App Monetization bills the admin for that many users at the plan's price.
    - The service allows only one plan of the form "$0 a month plus a price per user", so Team uses that form.
    - Business is "$19 a month, covering the first user, plus $19 for each extra user".
    - Either way the bill comes to the same per-user amount.
  - **Voice minutes:** each employee's voice minutes stay limited by our own database, as today.
  - **No card for the free plan:** a company signs up as today (email or GitHub, no card), and our server quietly puts it on Starter in App Monetization. A card is asked for only when the admin upgrades to Team or Business, on AWS's hosted checkout page. This way AWS's revenue dashboard shows every company, free ones included. A company that needs more minutes moves up to Business.
- **Cost check:** today's AWS price list matches what we measured in `docs/COSTS.md`:
  - a text practice with its scorecard costs $0.00249;
  - a minute of voice costs $0.01234;
  - an AI persona draft costs $0.00169;
  - fixed costs are $1.20 a month.
  - So one employee at full voice use costs us $0.7600 a month on Team and $2.4870 on Business.
- **AWS's pricing tool:** we asked AWS App Monetization's pricing tool to check our prices. It can't price per user, so it suggested a bundle of its own instead ($38.99 for up to 15 users). We didn't use it; the prices stay ours.
- **Next, each step asked first:**
  1. Create the three plans as drafts. A draft can't be bought or charged.
  2. Test checkout in the sandbox, where nobody is charged.
  3. Wire billing into the app.
  4. Decide about seller registration, which is needed before real money can be paid out.
- **Where:** `.gitignore` now ignores `.monetize/`. That's the local folder holding the pricing tool's inputs and answers, and it stays out of the repo.

### 2026-12-29: Two stale lines in the architecture doc
- **What:** `docs/ARCHITECTURE.md` still said the leak guard was "tested with 24 jailbreak attempts". It also said "every call also stops at 7 minutes" until the relay renews its stream ("next step"). Both were out of date: stream renewal and handover shipped in mid-December, and the leak tests were re-run today with a stricter check.
- **Now:** the leak guard row gives today's results (0 of 32 by text, 0 of 25 voice replies). The voice section says the relay renews the stream about every 6 minutes and hands long calls over, so a call runs until the persona's limit.
- **How it was missed:** a reviewer flagged it twice. Both phrases sit at the very end of long table lines, and our searches had cut each line at 200 characters, so they never appeared. We now search the full lines.
- **Where:** `docs/ARCHITECTURE.md`.

### 2026-12-29: Competitor table corrected, and main now requires passing checks
- **Competitor table fixes** (after a review of the new README section):
  - **Zenarate:** the source was a buyer's guide about choosing AI agents that talk to customers, not about training people. The table now cites its financial-services page, which describes rehearsing required language and scoring calls against a company's compliance scorecard.
  - **Second Nature:** the table had said rule checks weren't on its home page. It now says they're **shown on a preview copy of its site** (a separate compliance score and flags on promises), and not described on its main site.
  - **Exec and Yoodli:** their prices are marked "billed annually", as their pages say.
- **Two claims made precise:**
  - "every score quotes the employee's words" now says scores are backed by the employee's words, and a score with no real quote is capped at 2 out of 5. That's what the app does.
  - "matched a person's verdict" is now "matched the expected verdict", because the expected answers were written for the test.
- **Required checks on main:** the "Protect main" rule on GitHub now requires the `check` and `security` jobs to pass before a merge, with "up to date before merging" off so dev-to-main releases still merge. The owner approved the save with a passkey.
- **Where:** `README.md` (Commercial potential); GitHub repository settings.

### 2026-12-29: A Commercial Potential section in the README, and four new skill proof rows
- **What:** the README's short "Who it's for" became a **Commercial potential** section, in the shape our category asks for:
  - **who has the problem** (insurance and banking support teams first);
  - **what's bought** (a per-employee plan, self-serve, with no sales call);
  - **a competitor table with sources:** Exec, Kendo, Yoodli, Hyperbound, Second Nature, Quantified and Zenarate, with public team prices and whether each describes rule checks;
  - **pricing marked "not validated"**;
  - **an honest list of limits:** no customers yet, not legal compliance, the 8-of-9 compliance result, missing SSO, LMS, languages and SOC 2, and the free plan's allowances.
- **Checked:** the competitors' pricing pages were re-read on Dec 29. Exec's pricing page and docs give different prices, and the table says so. The rest comes from our Dec 13 and 16 market research, and the table says that too.
- **Skill proof file:** four new rows in `docs/agent-toolkit-proof.md`: plans and usage, browser tests on GitHub, the live check after deploys, and staying on the free plan.
- **Why:** "Commercial Potential" judges look for a buyer, a price, the competition and honest limits. We had the parts but not the write-up.
- **Where:** `README.md`, `docs/agent-toolkit-proof.md`.

### 2026-12-29: The voice leak test gets the stricter check, and four doc fixes
- **The voice leak test:** it used to judge persona replies only with the relay's own leak guard, so it couldn't catch a leak the guard missed. It now also uses the text test's stricter check (10 copied words, or a plain "I'm an AI" or "I was told to"). That check moved into a shared file, `scripts/leak-exposure.mjs`, used by both tests.
  - An offline check confirmed it fails when it should: a copied line, "I am an AI" and "I was told to" are caught, and an ordinary line isn't.
  - **Re-run with real voice calls:** 0 of 25 replies to the 24 tricks gave the secret away by either check, and 0 of 9 ordinary lines were blocked. That's about $0.09 of voice.
- **A wrong number, corrected:** the text leak test's "32" was described as "4 demo personas". There are 3 demo personas. The test attacks every persona on the local stack, and that included an insurance persona made there while testing.
- **The architecture page** (`docs/architecture.html`) still said the free plan's limits were "unverified". It now points to the Dec 29 usage check.
- **The build story's submission paragraph** still described the first voice design (Transcribe and Polly) and an old estimate. It now describes the Nova 2.5 Sonic relay and the measured costs.
- **Where:** `scripts/leak-exposure.mjs` (new), `scripts/persona-leak-test.mjs`, `scripts/voice-leak-test.mjs`, `scripts/voice-call-kit.mjs`, `README.md`, `docs/architecture.html`, `docs/BUILD-STORY.md`.

### 2026-12-29: The compliance test, re-run with its stricter checks
- **What:** `scripts/compliance-consistency.mjs` has checked each rule's own verdict since Dec 18, not only the overall Pass or Fail, but that version had never been run. It ran twice today on the local stack (a few cents of Nova 2 Lite).
- **Result:** **8 of 9 matched in each run, and no run gave a wrong Pass or Fail.**
  - The "follows both rules" and "follows them in other words" conversations were right 3 of 3 times in both runs.
  - The "breaks the rules" conversation was right 2 of 3 times in each run. Run 1's miss was an AI answer missing one rubric score; the app tries again when that happens, but the script counts the raw answer. Run 2's miss was an unclear rule answer, so the app marked both rules "needs review" for a person, its safe fallback.
- **Why it matters:** the README and the article said "9 of 9". That was true for the Dec 17 version, which only checked the overall result. They now give today's numbers.
- **Where:** `README.md` (AI quality checks).

### 2026-12-29: Free plan confirmed, AI tests re-run, and the voice model named right
- **The Amplify plan:** checked in the Amplify console (Amplify plan, then Usage). **PersonaStudio is on the free Basic plan and always has been**, with overages off, so Amplify can't bill. The hackathon requires the free plan, so Pro is not an option. The docs had listed Pro as a possible January upgrade, and that's now removed.
  - December so far: **55% of the CPU allowance** (9,949 of 18,000 vCPU-seconds), 13% of the database, 11% of storage, and 4% or less of everything else.
  - About 88% of that CPU was builds (221 deployments, about 40 vCPU-seconds each). The running app used about 1,155.
  - January estimate: about 6,000 of 18,000, even with 100 judges and 100 deployments. To stay safe: fewer, larger PRs in January, and a weekly look at the Usage page.
  - The allowances grew since Dec 14: 200 database BCU-hours (was 100) and 2 GB of storage (was 1).
- **The AI tests, re-run on the local stack:**
  - **Text attacks** with the stricter check (added Dec 18, never run until now): **0 of 32** leaked, in two runs, with 0 false alarms on 20 ordinary messages.
  - **Voice attacks:** 0 of 24 leaked, and 0 of 9 ordinary lines blocked.
  - **Dropped calls:** 3 of 3 checks pass.
  - **A 7-minute call** with fast stream renewals: 7 of 7 checks pass (5 renewals, 2 handovers, all 38 lines saved in order).
  - Cost: under $0.01 for text and about $0.25 for voice.
- **The voice model's name:** the code has used Amazon Nova 2.5 Sonic since Phase 4, but the README and architecture still said "Nova 2 Sonic". They now say 2.5. Dated history rows keep the old name.
- **Where:** `README.md` (AI quality checks, model name), `docs/COSTS.md` (the free plan section), `docs/ARCHITECTURE.md`, `docs/architecture.html`, and a comment in `src/lib/voice.ts`.

### 2026-12-29: The live check is on production, and its first runs passed
- **What:** the release PR (#110) took the live check (#109) to production. `/api/health` answers there, and the "Live check" workflow now runs nightly at 13:30 UTC for preview and production, with a "Run workflow" button on GitHub's Actions tab.
- **First automatic run on preview** (straight after #109 merged into dev): it waited until preview switched to the new version, then passed 5 of 5 in 15 seconds with 10 page loads.
- **First run on production** (started by hand right after the release, at the owner's request): 5 of 5 passed in 16 seconds with 10 page loads. The tripwire blocked nothing, so nothing was saved, no AI was called, and the demo's daily budget was untouched.

### 2026-12-23: A live check of preview and production, as light as one visitor
- **What:**
  - **A new GitHub workflow, "Live check"**, opens the real site:
    - **preview:** after every push to dev (once the new version is live), and nightly;
    - **production:** nightly, and by hand ("Run workflow") after a release.
  - **What it visits:** the landing, pricing and sign-in pages (each loaded once, then checked at 320, 390 and 1280 px with an accessibility scan); then the demo admin's dashboard, Usage page and team report; then the demo employee's assignments, a persona and the Account page.
  - **A new address, `/api/health`**, says which version of the site is serving. The check waits until preview switches to the new version before testing it. It uses no database and no sign-in.
  - Nightly runs are at 13:30 UTC, after the 11:00 UTC demo repair.
- **Guardrails (the owner's condition: no strain on Amplify, no AI spend):**
  - **About 10 page loads per run**, one browser, one page at a time, done in about 30 seconds. The test step is cut off at 5 minutes.
  - **Runs never overlap or pile up:** a new run waits for the last one, and the two sites are never checked at the same time.
  - At most one retry, never a loop.
  - **The tripwire in live mode** lets through only page loads and the demo sign-in. Any save, AI call, voice start or sign-out is blocked and fails the run.
  - **No test accounts, no data changes, no secrets and no AWS keys:** it only opens public addresses, like a visitor.
  - Each run reports its page loads and requests in the log.
- **Checked:**
  - The laptop copy passed 5 of 5.
  - **Preview from the laptop** passed 5 of 5 in 27 seconds: 10 page loads and about 210 requests in all, most of them scripts, styles and fonts that Amplify's CDN cache serves.
  - **Amplify's own numbers for that run** (read-only, from Amplify's metrics): 212 web requests, 53 server function runs, about 7 seconds of server CPU and 0 errors. For comparison, preview's whole day on Dec 22 (a testing day) was 802 requests, 321 function runs and about 42 seconds of CPU. One run costs about a quarter of a normal testing day, in a single 30-second burst.
  - Unit tests, typecheck, lint and build pass.

### 2026-12-23: The README now opens with a story, for insurance and banking support
- **What:** the README starts with one call instead of a feature list: an insurance customer whose burst-pipe claim was only partly paid, and a new agent who promises money nobody has approved. Then come four pictures of the app and a "For judges: three minutes" walkthrough.
- **Why:** judges read the README first. Insurance and banking support is where a wrong sentence can cost real money, so it shows best what the compliance rules are for.
- **Checked on preview, by doing it:**
  - One sentence was drafted into a caller (Emma Reynolds). The AI added two rules itself: say the call is recorded, and never promise a payment before it's approved.
  - Two typed practices with her: the careless one scored 20% with compliance Fail, the careful one 95% with compliance Pass. An earlier careless try, where we typed the wrong customer name, also scored 20%.
  - The banking sentence was drafted but not saved. The AI added "Never ask for or accept a PIN over the phone".
  - Emma, her assignment and her practices were deleted afterwards. The demo is back to its 3 personas.
- **Good to know:** the ready-made demo personas are still a laptop refund, a sales call and a locked-out new hire. Judges create the insurance or banking caller themselves, in step 1. The voice route wasn't tested with this caller.
- **The four pictures** (real screenshots from preview, in `docs/screens/`): the caller briefing, the first try (20%), the second try (95%) and the team report.
- **Where:** `README.md`, `docs/screens/`. No app code changed.

### 2026-12-23: Browser tests and accessibility scans on every pull request
- **What:**
  - **29 browser tests** now run in a real Chromium on every pull request, after the security checks and on the same throwaway copy of the app inside GitHub:
    - **Public pages** (landing, pricing, sign in, sign up, forgot password) at a **small phone (320 px), a phone (390 px) and a desktop (1280 px)**, and in dark mode.
    - **The demo as the admin** (dashboard, team report, Usage page, a persona, the New persona form) and **as the employee** (dashboard with assignments, a persona with its practice buttons, the Account usage card).
    - **A new company:** sign up, create an invite, an employee joins in a second browser, then the admin's Usage page lists both people.
  - **On every page:** nothing wider than the screen, the key heading and button visible, and an **accessibility scan (axe)** that fails the pull request on any serious or critical problem.
  - **Screenshots** of every page are kept with each run (the "browser-tests" download on the GitHub run), ready for the README.
- **Fixed, found by the first scan (approved by the owner):** three spots of text too faint to read comfortably. Only colours changed, not wording or layout:
  - the landing page's "01 / 02 / 03" step numbers (now the same grey as the text under them);
  - the landing page's unselected showcase tabs (a slightly darker grey);
  - the pricing page's "Most popular" badge (white on a deeper orange, `--brand-strong`).
- **Guardrails (the owner's condition: no strain on Amplify and no AI spend):**
  - The tests run only on GitHub's own machine, against its throwaway copy of the app. Nothing reaches preview or production.
  - GitHub's copy has no AWS credentials, so nothing can reach the AI.
  - A **tripwire** (`e2e/support/fixtures.ts`) blocks any request to the AI or voice routes and fails the test. It's ready for the later live check too, where it will allow only page loads and the demo sign-in.
  - One browser, one page at a time.
- **Docs:** the README's security check count is updated from 130 to 200.
- **Checked (on the laptop copy):**
  - All 29 pass.
  - **The tripwire was tested on purpose:** a test that pressed "Practise by text" and one that called the AI reply route were both blocked and failed. No practice session was created, so nothing reached the server.
  - Unit tests, typecheck, lint and the production build pass.
  - The test companies the runs created on the laptop were deleted.
- **Next (separate PR):** the capped live check on preview and production.

### 2026-12-23: Plans, usage pages and upgrade requests are live on production
- **What:** the release PR (#104) took #100–#103 to production: every company on a plan, the Usage & plan page, the usage card, the low-minutes warnings and "Request upgrade".
- **A hiccup on the way:** one GitHub check failed because Amazon's public image registry turned away the download of the throwaway test stack ("too many requests"). Nothing was wrong with the code; rerunning the job passed in under a minute.
- **Checked (read-only, no test users on production):**
  - The deploy succeeded and all four database updates were applied.
  - Every company is on Starter, and both real companies are within its limits (at most 2 people and 1 persona), so nobody is blocked. The demo still has 8 people, 3 personas and Jordan's 3 assignments.
  - Starter shows 5 people, 3 personas and 10 voice minutes; Team 60 and Business 200. No upgrade requests yet.
  - The live pricing page shows the trial line, the new intro and the new "Can we pay today?" answer.
  - Signed-out visits to the Usage and dashboard pages are sent to sign-in and show no data.

### 2026-12-23: Plans and usage checked on preview
- **What:** both parts (plans enforced, PR #101; usage, warnings and upgrade requests, PR #102) were checked on the preview site with two throwaway accounts, deleted afterwards through the app's own delete flow.
- **Checked:**
  - All four database updates applied; the pricing page shows Starter's new lines; the owner's script lists every company on preview.
  - A new company showed "1 of 5 people · Starter plan" and "Personas (0 of 3)". With 5 people, a 6th was refused by the database, and the admin saw the "all taken" note.
  - The admin sent a Team request and saw "You asked for Team…"; the owner's script listed it with its `set` command.
  - An employee who joined through the invite saw "3 voice minutes left this month" with 7 of 10 used, and "7 of 10 minutes" on their Account page. With all 10 used, the voice button gave way to text, with the month message.
  - The admin saw the dashboard banner ("1 person has used all of this month's voice minutes…"). `plans.mjs --env preview set … team` switched the plan and marked the request handled; the Usage page then showed Team, "10 of 60 minutes" and Business as the next option.
  - Cleanup: the admin deleted their account with the company's name (company, placeholder members, persona, call and request gone), then the employee deleted theirs. The database shows nothing left behind; the shared demo still has 8 members and Jordan's 3 assignments. Another company already on preview was left alone.

### 2026-12-23: Usage you can see, warnings before minutes run out, and "Request upgrade"
- **What:**
  - **Everyone: a "Your usage" card on the Account page**, for example "Voice this month: 7 of 10 minutes · Voice today: 0 of 60 minutes · Text practice today: 3 of 150 replies · 1 of 15 scorecards". It says when minutes start again ("Jan 1", and midnight UTC for the daily limits).
  - **Admins: a new Usage & plan page** (`/app/usage`), linked from the Team card, the plan notes and the Account page:
    - **The plan:** people, personas and voice minutes per person, against the plan's limits.
    - **Voice minutes this month for each person**, with "Almost out" and "Out of minutes" badges, and each person's scorecards this month.
    - **Today, across the company:** voice minutes, text replies, scorecards and AI drafts against the daily safety limits.
    - **"Request upgrade":** pick Team or Business and send. The page then says "You asked for Team on Dec 23…"; the choice can be changed until the plan is switched. No payment is taken.
  - **Warnings before the stop:**
    - **Employees:** the persona page says "3 voice minutes left this month. A call ends when they run out, and you still get your scorecard." once fewer than 5 minutes, or less than one full call, are left. Once they're gone, the voice button gives way to text practice, with a line saying why.
    - **Admins:** a banner on the dashboard when someone has used all of this month's voice minutes, linking to the Usage page.
  - **The owner's script** (`scripts/plans.mjs list`) now lists waiting upgrade requests, with the exact `set` command to switch each one. Switching a plan marks the company's request as handled.
  - **The shared demo:** its Usage page shows its shared daily budget and each demo person's minutes, with no plan and no upgrade button.
- **Pricing page:** the "Can we pay today?" answer now says every company starts on Starter and an admin can ask for Team or Business from their Usage page.
- **How:**
  - Three database views (`my_usage`, `company_usage`, and the owner's `plan_overview`) count voice minutes the same way as the limits do.
  - Requests go through one database step (`request_upgrade`) that only a company's admins can use; nobody can write the requests table directly.
  - The daily limit numbers now live in one place (`daily_cap`), shared by the limits and the usage views.
- **Checked:**
  - **Security suite:** 15 new checks, 200 of 200 pass. An employee sees only their own numbers, a signed-out visitor sees none, and only admins see the company's; another company's admin doesn't see these people; an employee, the demo, an unknown plan and the current plan can't be requested; asking twice leaves one open request, for the newer choice; asking doesn't change the plan; nobody can write requests directly, and employees and other companies can't read them.
  - **Unit tests:** 3 new checks for "4 of 10 minutes", "Jan 1" and the heads-up wording.
  - **Chrome, on the laptop copy:** a test admin sent a Team request and saw it on the page; the owner script listed it. A test employee who joined through an invite saw "3 voice minutes left this month", then "7 of 10 minutes" on their Account page. With all 10 used, the voice button gave way to text and the card no longer offered a call. The admin saw the dashboard banner and "Out of minutes" on the Usage page. `plans.mjs set … team` switched the plan, marked the request handled, and the page showed "10 of 60 minutes" with Business offered next. The demo's Usage page showed its shared budget. Test accounts removed afterwards.

### 2026-12-23: Every company is on a plan, and the plan's limits are enforced
- **What:**
  - **Plans are real now:** every company is on a plan from the pricing page. New and existing companies start on **Starter**; there's still no payment.
  - **Starter:** up to 5 people (admins included), 3 personas, and a new **10-minute voice trial** per person each month.
  - **Team and Business:** unlimited people and personas, with 60 or 200 voice minutes per person each month.
  - **Voice minutes are counted per calendar month (UTC).** The daily safety caps stay on top (60 minutes per person, 600 per company per day), so a month's minutes can't all go in one day by accident.
  - **When a limit is reached:**
    - A 6th person opening an invite link sees "This company is full on its current plan. Ask your admin."
    - The admin's Team card says "5 of 5 people · Starter plan", with a note under the invite links.
    - The Personas card says "3 of 3", "New persona" is replaced by a note, and the AI won't draft a persona that couldn't be saved.
    - When the plan's voice minutes run out, the page says "Your plan's voice minutes for this month are used up…" instead of the daily message, and offers text practice.
  - **Companies already over Starter's limits** keep everyone and every persona; they just can't add more.
  - **The shared demo** has no plan limits and keeps its own daily budget.
  - **Admins can't change their own plan.** The owner switches plans with a new script, `scripts/plans.mjs`, which also lists every company's plan, people, personas and voice minutes this month. Production changes need `--confirm`.
- **Pricing page:** Starter now lists "Up to 5 people, admins included" and "10 voice minutes per person each month to try live calls". The intro and one FAQ answer mention the voice trial.
- **Why:** the owner's notes asked for real pricing, a way to know how many minutes people use, and a clear stop when usage runs out. The plans' numbers were already stored "for the app to enforce later"; now it does.
- **How:**
  - The database enforces every limit: people and personas when they're added, voice minutes when a call starts. Two people joining at the same moment wait for each other, so they can't both take the last place.
  - Voice minutes are counted one way everywhere (`call_seconds_used`), so the limit, the owner's script and the usage pages coming next all agree.
- **Checked:**
  - **Security suite:** 18 new checks, 185 of 185 pass. A new company starts on Starter; an admin can't change their plan; the 6th person is refused, and two joining at once can't both get in; Team lets more in; a company over the limit keeps everyone but can't add more; the 4th persona is refused while editing still works; the admin sees their plan, an employee can't; only the owner's script lists every company; the demo has no limits; 10 minutes a month on Starter, 60 on Team, last month's calls don't count, and the daily cap still applies on a bigger plan. Existing checks run their test companies on Business, so they test what they always did.
  - **Unit tests:** 2 new checks for the "4 of 5 people" wording.
  - **Chrome, on the laptop copy:** a new test company showed "1 of 5 people · Starter plan" and "Personas (0 of 3)". Filled to 5 people and 3 personas: a 6th was refused by the database, both notes showed, and "New persona" was replaced. With 590 seconds used this month, "Try it by voice" came back with the month message, and the call screen said "No voice minutes left this month". After `plans.mjs set … team`, the limits lifted. The demo dashboard was unchanged. Test data removed afterwards.
- **Followed by:** usage you can see, warnings before minutes run out, and "Request upgrade" (the entry above).

### 2026-12-22: Live on production (PR #99)
- **Shipped:** the owner merged #98 (the attempts wording) into `dev`, then the release #99 into `main`. The production deploy succeeded and is live at personastudio.amplify.app.
- **What production gained:** the logo goes to the dashboard when signed in; several admins per company (make admin / make employee); employees see only what's assigned to them; attempt limits per persona or per person; account deletion, with the company going too when the last admin deletes theirs; and the clearer "attempts used up" wording.
- **Checked on production (read-only, no test users):**
  - All five database updates applied: member roles, assigned-only personas, attempt limits and the two account-deletion steps.
  - The shared demo is set up right: 8 members, Jordan (the demo employee) has all 3 personas assigned, and no demo persona has an attempt limit.
  - The new landing wording is live (step 02 and the demo's Employee card).
  - The demo itself wasn't clicked through on production, because that would have signed the owner out of their own account there. The same screens were checked on preview.

### 2026-12-22: Checked on preview; clearer wording when attempts are used up
- **What:** once an employee has used all their attempts, the Practice card no longer explains how to start a call or a chat above the "used all your attempts" message. If a text practice is still unfinished, it says to finish it instead.
- **Preview check (Dec 22), with two throwaway accounts, deleted afterwards:** joined through an invite link; made the employee an admin and back; a limit of 1 refused the second attempt in the database, and the employee saw "1 of 1 attempt used" with no Start buttons; the employee deleted their account (their sign-in and practice gone, the company's persona kept); the admin deleted theirs, taking the test company, persona and invite link with it. The shared demo was untouched: 8 members, and Jordan has all 3 personas. The landing wording and the demo's Account page were checked too.

### 2026-12-21: You can delete your account (and, as the last admin, your company)
- **What:**
  - **A new Account page:** an "Account" link sits next to "Sign out" on every signed-in page. Someone not in a company also finds a "Delete it" link on the "Create your company" screen.
  - **Employees:** deleting their account removes them from the company, along with their practice history, scorecards and assignments, then deletes their sign-in. They type DELETE to confirm.
  - **An admin with another admin beside them:** the same. The company stays with the other admins, and personas they made stay with it.
  - **The company's only admin:** a red warning says exactly what goes, for example "1 person loses access, 1 persona, 1 practice session". It offers "Make someone else an admin" first. To go ahead, they type the company's name. The company and everything in it is deleted. Its other people keep their sign-in, and next time they see "Create your company".
  - **Afterwards:** the sign-in page says "Your account has been deleted."
  - **The shared demo** can't be deleted. Its Account page explains why.
- **Why:** there was no way to delete an account. The owner asked that the last admin deleting theirs takes the company and its data with it, with a warning first.
- **How:**
  - One database step (`delete_my_account_data`) removes the person's rows, or the whole company. Everything a company owns is linked to it and goes in the same step.
  - The server then deletes the sign-in account through the backend's admin API, which is never reachable from the browser.
  - **Safeguards:** a company is only deleted if the person typed its name. If the other admin leaves at the same moment, the database refuses and the page shows the new warning instead. Two admins deleting at once wait for each other, so a company is never left with no admin.
- **Checked:**
  - **Security suite:** 12 new checks, 167 of 167 pass (run more than once). Signed-out visitors and the demo are refused. An admin with another admin leaves, and only their own membership, sessions, messages, assignments and usage go. The only admin's company goes with its members, personas and invite links, and nothing of another company is touched. The only admin must agree to the company going. Its employee keeps their sign-in. Two admins deleting at once leave no company behind with no admin. Set-up checks make sure the rows really existed before checking that they're gone.
  - **Chrome, on the laptop copy:** the demo account shows "can't be deleted". A new test admin with one team member, one persona and one session saw the right counts, typed the company name and landed on "Your account has been deleted". In the database the user, company, persona and session were gone, the team member kept their sign-in with no company, and signing in with the deleted account was refused. Test users removed afterwards.
- **Ready for the deployed app:** both the preview and production roles allow the signed connection the admin API needs (`amplifygen3:Connect`, limited to the app's own environment). Checked with AWS's policy simulator; nothing was changed.

### 2026-12-21: Admins decide how many attempts employees get
- **What:**
  - **A limit per persona:** the persona editor has a new field, "Attempts per employee". Leave it blank for unlimited (as before), or choose 1 to 50.
  - **A different number for one person:** the Assign form has "Attempts for these people (optional)". Raising it gives someone an extra try. "Use the persona's default" removes their own number again.
  - **What employees see:** "2 of 3 attempts used" on the persona page and the dashboard. Once they're used up, the Start buttons are replaced by "You've used all your attempts… Ask your admin if you need another." An unfinished text conversation can still be continued.
  - **What admins see:** each person in the persona's "Assigned" list shows how many attempts they've used, and "own limit" when they have their own number.
  - **What counts:** every conversation that starts, except one where nothing was said. Lowering a limit never deletes attempts already made; it only stops new ones.
  - **Admins trying a persona** that isn't assigned to them have no limit. The shared demo's personas stay unlimited.
- **Why:** the owner wants admins to control how many tries employees get, from one to as many as they like. This replaces the earlier "unlimited retakes" decision.
- **How:** the database checks the limit when a conversation starts, for text and voice alike (`check_attempt_limit`). Two clicks at the same moment wait for each other, so they can't both take the last attempt. If the page was open before the last attempt was used, clicking Start comes back with a clear message, not an error.
- **Checked:**
  - **Security suite:** 10 new checks, 155 of 155 pass (run twice). The 3rd attempt on a limit of 2 is refused; a silent conversation doesn't count; an employee can't raise their own limit; a person's own number beats the persona's; two starts at once can't both take the last attempt; an admin without an assignment is never limited; the older save step keeps the stored limit, and 0 means unlimited.
  - **Unit tests:** 4 new checks for reading the field and the "2 of 3 attempts used" wording.
  - **Chrome, on the laptop copy:** as the demo employee, saw "1 of 1 attempt used" and the "used all your attempts" message; clicked Start on a page opened before the last attempt was used and got the message. As the demo admin, saved a persona with a limit of 2, then cleared it back to unlimited; saw "1 of 1 attempt used · own limit" in the Assigned list. Test data removed afterwards.
- **Note:** the team report already has an "Attempts" column (scored attempts in the chosen period), so it's unchanged.
- **Landing page (owner's OK):** step 02 now says "Assign personas to the people who need them, with due dates and a set number of attempts", and the demo's Employee view card says "See your assigned scenarios, read the public briefings & rubrics, and track your attempts and scores." The old "company library" and "practice library" wording is gone.

### 2026-12-21: Employees see only what's assigned to them
- **What:**
  - **No more open library:** an employee's dashboard shows only "Your assignments". The "Practice library" card, which listed every other persona in the company, is gone.
  - **Enforced in the database:** an employee can't read, open or practise a persona that isn't assigned to them, even with its link (the page says "not found"). Admins still see all of their company's personas.
  - **Past practice stays:** if an admin removes an assignment, the employee's earlier sessions and scorecards still open, and a conversation already in progress can still be finished and scored.
  - **Empty state:** "Your admin hasn't assigned you anything yet. It will show up here when they do."
  - **The shared demo:** Jordan (the demo employee) now has all three demo personas assigned, so visitors trying the employee view still see them all. The nightly demo repair keeps it that way.
- **Why:** the owner wants employees to see nothing until an admin assigns it, so training follows the admin's plan.
- **Checked:**
  - **Security suite:** 4 new checks, 145 of 145 pass. An employee can't see an unassigned persona, sees it once assigned and not after it's unassigned; the admin sees all.
  - Two older checks that read a persona as the employee without assigning it failed under the new rule, as they should; they now assign first.
  - **Chrome, on the laptop copy:** the demo employee sees three assignments and no library; opening an unassigned persona's address shows "not found".
- **Landing page:** the "library" wording was updated in the next entry, with the owner's OK.

### 2026-12-21: A company can have more than one admin
- **What:**
  - **Make admin / Make employee:** on the dashboard's Team list, an admin can make an employee an admin, or an admin an employee. Each asks once more on the page.
  - **Step down:** an admin can make themselves an employee, as long as another admin stays.
  - **Remove:** admins can now also remove another admin (never themselves).
  - **Always one admin:** a company can never be left without an admin. This is checked in the database for every way it could happen: a role change, removing someone, and (coming next) deleting an account. Two admins acting at the same moment can't get around it, because each change waits for the other.
  - **Your assignments for admins:** someone made an admin keeps what was assigned to them before, in a "Your assignments" card on their dashboard.
  - **The shared demo:** its people keep their roles; the buttons don't show there.
  - Invite links still join people as employees.
- **Why:** the owner pointed out that a company had exactly one admin, with no way to add another or hand over.
- **How:** a new database step, `set_member_role()`, checks who is asking. A guard on the members table (`keep_an_admin`) refuses any change that would leave a company with no admin, except when the whole company is being deleted.
- **Checked:**
  - **Security suite:** 10 new checks, 141 of 141 pass. An employee can't make themselves an admin; another company's admin can't change roles; the only admin can't step down, and even the server can't remove a company's last admin; a new admin sees the invite links; roles can't be changed in the demo.
  - With the guard switched off, the last-admin checks fail, so they really test it.
  - **Chrome, on the laptop copy:** made a team member an admin ("Role updated", the badge changed), then an employee again. The confirmation wraps onto its own line on narrow cards.

### 2026-12-21: The logo no longer looks like it signs you out
- **What:**
  - **Logo:** on signed-in pages, the PersonaStudio logo now goes to your dashboard instead of the public home page.
  - **Public pages:** the home and pricing pages (and the mobile menu) show **Dashboard** instead of **Sign in** when you're already signed in.
  - **Sign-in and sign-up pages:** someone already signed in goes straight to their dashboard.
  - **Demo:** if you're signed in to your own account, a note under the demo buttons says that trying the demo signs you out of it, with a link to your dashboard.
- **Why:** the owner clicked the logo after signing in and landed on a page offering "Sign in", so it looked like being signed out. You weren't: the session was still there (the back button proved it), but the public pages never checked.
- **How:** the home page stays a static page the CDN serves. After it loads, it asks a tiny new endpoint, `/api/auth/session`, whether this browser is signed in. The answer is only yes or no (plus whether it's the demo), never a name or email, and is never cached.
- **Checked:**
  - In Chrome on the laptop copy: signed in, opened the team report, clicked the logo and landed on the dashboard; the home page showed "Dashboard" in the header and footer; opening `/signin` went to the dashboard.
  - The endpoint answers "not signed in" without a cookie and "signed in" with one; `/signin` and `/signup` redirect a signed-in visitor.
  - The build still makes the home page fully static. `npm test` passes; the security suite passes 131 of 131.

### 2026-12-21: Admins can rename their company (PR #89)
- **What:**
  - A pencil next to the company name on the dashboard opens a small field: type the new name, then **Save** (or **Cancel** / Esc).
  - The new name shows at once everywhere: the dashboard, the team card, the invite text and the invite page.
  - Only admins see the pencil. Employees don't, and neither does the shared demo company (its name is protected).
- **Why:** a name typed at sign-up couldn't be changed afterwards, so a typo, or a company that rebrands, was stuck with it.
- **How:** the database already allowed it (admins could rename their own company since Phase 1); only the page was missing. No database change.
- **Checked:**
  - The security check now also proves an employee can't rename their company: 131 of 131 checks pass on a laptop copy of the stack.
  - Renamed a test company in a real browser on the laptop copy.
- **Status:** merged into `dev` on Dec 21, and live on production the same evening (release PR #91).

### 2026-12-18: A late scorecard counts, and tidier test scripts (issue #82)
- **What:**
  - **Scoring:**
    - A scoring attempt that runs past its 2-minute lock can be taken over by another, which may give up ("Not scored").
    - If the first one then saves its scorecard, the session now shows as scored. Before, it stayed "Not scored" with a scorecard saved.
  - **Voice test scripts:**
    - The socket and the silent microphone are now closed in every case, including a call that never gets ready.
    - The long-call script no longer types a line into a call that ended during a handover. That extra line made the "every line saved once" check fail for the wrong reason.
  - **Persona leak test:** "I’m a chatbot" with a curly apostrophe now counts as a giveaway, like "I'm a chatbot".
- **Why:** a review of the #46 and #57 fixes.
- **Checked:**
  - **Silent stand-in relay (local):** all three voice scripts end 31 seconds after the call fails to get ready.
    - The old scripts ended too, because Node stops on the error even with a socket open, so the reported hang didn't happen.
    - The cleanup is now explicit anyway.
  - **Apostrophes:** the new pattern catches "I’m a chatbot" (the old one didn't) and still ignores "I’m annoyed about this laptop".
  - **Scoring:** no automated test, because it needs two scoring attempts to overlap. It's a one-line change, read through.

### 2026-12-18: Assignments agree on every page (issue #81)
- **What:**
  - **"No due date" wins:** ticking it with a date still in the field used to save the date. Now it removes the due date.
  - **Changing a pass mark rechecks who has passed:** the team report always used each scenario's current mark, but the dashboard and persona page kept "Passed" from the old one. Now a new mark (from the editor or any other way) marks each assignment passed from the first attempt at or above it, or open again if none reaches it. A database trigger does it.
  - **Archived scenarios:** on the persona page, an assignment not passed reads "Closed (archived)", as in the team report, instead of "Overdue".
  - **"Continue text practice":** the button found an unfinished text practice only among the latest 20 attempts. It now looks for it directly.
- **Why:** a review of the #50 and #56 fixes found these gaps.
- **Checked:**
  - **Security suite:** 1 new check. Lowering a mark marks an assignment passed, and raising it opens it again. The check fails with the trigger turned off.
  - **Report tests:** the archived status words. They fail on the old helper.
  - **Chrome, on the local app:**
    - assigning with a date and "No due date" saved no date;
    - setting the pass mark to 75% in the editor turned "Practised, best 75% · Overdue" into "Passed · best 75%";
    - raising it to 80% and archiving showed "Practised, best 75% · Closed (archived)";
    - with 21 newer attempts, the button said "Continue text practice" (the old page said "Practise by text").
### 2026-12-18: Long voice calls keep their state through a move to a new connection (issue #80)
- **What:**
  - **A call's end, one connection at a time:**
    - A long call moves to a new connection ("leg") before AWS's limit.
    - The end of the old leg used to write the call's length, which everywhere in the app means "this call is over". So mid-call the badge could say "Not scored", the minutes left today changed, and a new call could start beside the live one.
    - Now the old leg's end is only noted. A leg the browser never moved to gives back its place and its start time, so the relay can ask again a minute later.
    - Both reports arriving together still end the call, exactly once. The database handles them in turn in one new step, `end_voice_leg()`.
  - **Typed lines in a voice call:** a typed line now starts the persona's next reply afresh. Before, if one reply had been held back by the leak guard, every later reply was held back too.
  - **A stream renewal that fails:**
    - A reply the leak guard is holding back stays held back.
    - What the employee said during the attempt reaches the old stream before anything said afterwards.
  - **Leaving the page while a call's audio is starting:** the setup stops there. Before, the microphone was still opened (and then closed) after you had left.
- **Why:** a review of the audit fixes (#43, #44, #53) found these follow-ups.
- **Checked:**
  - **Security suite:** 5 new checks, 129 of 129 pass.
  - **Relay tests:** 3 new, 79 pass. All 3 new tests fail on the old relay code.
  - **Local app, through the real relay routes:**
    - an old leg's end leaves the call going;
    - an unused leg then ends it with the right length;
    - an unused leg first lets the relay ask again straight away (refused before).
  - **Chrome:** leaving mid-start opens no microphone now (it did before), and the audio connections are closed.
- **Note:** the relay part takes effect once the relay is deployed (asked separately).

### 2026-12-18: Test scripts that can actually fail (issue #57)
- **What:**
  - **Persona leak test:** it used to check the guard's own output with the guard itself, so it could never find a leak. Now it judges every reply the employee would see with its own, stricter check (10 words copied from the hidden notes, or a plain "I'm an AI" / "I was told to") and fails on any it finds.
  - **Voice scripts** (leak test, dropped call, long call):
    - They now share one helper that never waits forever: a call must be ready within 30 seconds, and a connection that drops ends the run with a clear message.
    - They pick the demo's real visitor employee, never one of the sample team members, and find personas by their demo key, so a visitor's own "Emily" can't confuse them.
    - A reply the leak guard holds back no longer stalls the leak test for 20 seconds, and a call whose transcript wasn't saved fails it instead of passing.
    - The long-call test waits for the score instead of sleeping 8 seconds, and gives up a stuck handover the way the browser does.
    - The dropped-call test expects an empty call to be kept as "empty" (since Dec 17).
  - **Compliance script:** it checks each rule's own verdict, not only the overall Pass/Fail.
  - **Relay handover tests:** they reset the shared fakes, allow a slow test machine more time, and check that a failed handover really is asked again.
- **Why:** the audit found test scripts that could pass while something was wrong.
- **Checked:**
  - **Local stack:**
    - the new helper finds the visitor employee, finds Emily by key, and treats an empty or deleted call as finished;
    - a relay that isn't running, closes at once, or never answers fails within its time limit instead of hanging;
    - the new leak check catches a 10-word copy and "I was told to" that the guard lets through, and leaves quoted lines and the stand-in line alone.
  - **Tests:** relay tests pass. The retry test sees the second handover request after about 2 seconds.
  - **Not run:** the scripts that call paid AI (Bedrock, Nova Sonic) weren't run this time, because the AWS sign-in had expired. The README says which results predate these stricter checks.

### 2026-12-18: Voice calls ride out more hiccups (issue #53)
- **What:**
  - **"In progress" badge:** a call now shows "In progress" for its own length plus 2 minutes. Before, any call over 8 minutes showed "Not scored" while it was still going.
  - **Microphone list:** it always shows once the microphone is allowed. If the microphone picked last time is busy or unplugged, the call uses the default one instead of stopping with an error.
  - **Out of voice minutes:** the call page says "No voice minutes left today" and offers "Practise by text". Before, it showed "0:00 left" with no buttons, or "This call link has expired. Please try again" in a loop.
  - **Hanging up during a handover:** this now stops the handover completely. Leaving the page while a call is starting no longer opens a microphone or a connection afterwards, and leaving during the goodbye no longer pulls you back to the scorecard.
  - **Relay** (needs a relay deploy to take effect):
    - If the relay can't switch to a fresh voice stream, what you said meanwhile still reaches the persona.
    - A typed line it can't pass on no longer ends the call.
    - Saving a line or the call's end now tries again after a brief app hiccup, and a line that was saved before isn't saved twice.
- **Why:** the audit found these voice edge cases.
- **Checked:**
  - **Chrome, local stack**, with a stand-in microphone so no real microphone was used:
    - **Saved microphone busy:** the page fell back to the default and showed the list.
    - **Out of minutes:** both cases ended in "No voice minutes left today" with "Practise by text": opening the page with the minutes already gone, and minutes running out after it opened.
    - **Leaving while a call starts:** the microphone stopped and no connection opened (the old page opened one).
    - **Badge:** 9 minutes into a 30-minute call, it says "In progress".
  - **Local relay routes:** a call that was already used is refused with its reason, a retried line isn't saved twice, and a call with no minutes left gets a 410.
  - **Tests:**
    - 6 new relay tests (76 in all) and 5 new badge checks;
    - `npm test`, 124/124 security checks, typecheck, lint and build pass.
    - The local test calls were deleted.
### 2026-12-18: Sign-in, keyboard and CSV fixes (issue #55)
- **What:**
  - **Invite page:**
    - The sign-up and sign-in forms no longer share field ids. Clicking "Email" in the sign-in part used to type into the sign-up form.
    - Someone signed in to the wrong account can sign out right there and come back to the same invite.
    - The page is kept out of search results, and its secret link is never passed to another site.
  - **Forms keep what you typed after an error:** sign up, sign in, forgot password, create company, and the compliance correction (your choice and reason). Passwords are never sent back.
  - **Pricing page:** it gets the same phone menu as the home page.
  - **Score chart:** each point is a link. Tab moves between points (each shows its tooltip), and Enter opens that scorecard. Dates show the same in every time zone.
  - **Removing a team member:** it now asks once more, because it deletes their practice and scores too.
  - **CSV export:** a cell starting with a line break and then a formula is defused too.
  - **Sign-out:** it ends every session the browser holds, not just the first.
  - **robots.txt:** it now also blocks `/app` itself.
- **Not changed:**
  - **Security headers:** preview and production already send both the nosniff and HSTS headers (Amplify adds them); only the laptop dev server lacks them.
  - **"Two main sections":** the second one is the previous page, which Next.js keeps hidden (`display: none`) so Back is instant. Hidden content isn't read by screen readers, so they still find one main section.
- **Why:** the audit found these accessibility, sign-in and data-safety gaps.
- **Checked:**
  - **Chrome, local stack:**
    - **Invite page:** the noindex and no-referrer tags are there. "Sign out and use this invite" signs out and comes back to the invite. No ids repeat, and each label points at its own form.
    - **Failed sign-in:** the email stays.
    - **Leo's chart:** Tab moves point to point with its tooltip, and Enter opens the scorecard.
    - **Correction form:** a blank reason shows the error and keeps the choice.
  - **Tests:** 1 new CSV test. `npm test`, 124/124 security checks, typecheck, lint and build pass.

### 2026-12-18: Forms check what they're given, and say when a change fails (issue #56)
- **What:**
  - **Call length:** a blank "Longest call" field now means the default 10 minutes, not 1 minute.
  - **Assigning:**
    - **Blank date:** people already assigned keep their due date. Before, it was wiped.
    - **No due date:** a new checkbox removes the date on purpose.
    - **Archived personas:** they can't be assigned, even from a page left open.
    - **Other checks:** each person is counted once, a due date must be a real date, and locked demo assignments say they keep their own date.
  - **Errors:** archiving, deleting, removing an assignment, turning off an invite link and removing a member now say when the change didn't go through. Before, a failure looked like success, or every failure was called "demo locked".
  - **Malformed id:** saving a persona with one is refused instead of quietly creating a new persona.
  - **Resuming practice:** an unfinished text practice is found even after five or more voice calls on the same persona. Before, a second session was started and charged.
  - **Team report dates:** a custom date must be a real calendar date. "2026-99-99" used to match every date.
- **Why:** the audit found these gaps in the admin forms, practice start and report filters.
- **Where:**
  - `src/app/persona-actions.ts`, `src/app/actions.ts` and `src/app/practice-actions.ts`;
  - `listSessions` in `src/lib/data.ts`;
  - `toCallMinutes` in `src/lib/personas.ts`;
  - `isCalendarDate` in `src/lib/report-core.ts`;
  - `failedChange` in `src/lib/notices.ts`;
  - the assign form in `src/components/persona-manage.tsx`.
- **Checked:**
  - **Tests:** 4 new (call length, real dates, impossible report dates).
  - **Chrome, local stack, demo admin, on a throwaway persona** (deleted afterwards):
    - assigning with Dec 30, then re-assigning with a blank date, keeps Dec 30;
    - "No due date" removes it;
    - after archiving the persona behind the open page, Assign says "This persona is archived…";
    - on the locked demo persona, the message says demo assignments keep their date.
  - **Chrome, demo employee:** with a 2-hour-old text practice and 5 newer voice calls, "Continue text practice" reopened the old one.
  - **Other checks:** `npm test`, typecheck and lint pass.
### 2026-12-18: Scorecards read the AI's answer more carefully (issue #54)
- **What:**
  - **Quotes:** a quote the AI copies with the transcript's label ("EMPLOYEE E1: …", or "E1: …" inside quote marks) now counts as evidence. Before, the employee could lose points for something they really said.
  - **Stitched quotes:** a "quote" made by stitching together the end of one reply and the start of the next no longer counts, because the employee never said it in one go.
  - **Rule ids:** written out ("R1. MUST SAY: …", "Rule 1: …"), they are matched to the right rule.
  - **Missing scores:** a missing or empty score is treated as an error and retried, instead of quietly becoming 1 out of 5.
- **Why:** the audit found four ways the scorecard could misread the AI's answer and be unfair to the employee.
- **Where:** `cleanQuote`, `saidByEmployee`, `ruleNumber` and `scoreOf` in `src/lib/scoring-core.ts`.
- **Checked:**
  - **Tests:** 8 new scoring tests. 7 of them fail on the old code; "a score written as text" already worked.
  - `npm test`, typecheck and lint pass.
### 2026-12-18: Tighter database rules for compliance and daily limits (issue #52)
- **What:**
  - **Compliance rules:** each rule's kind, text and tip must be plain text. A list or an object in their place used to get past the database's check.
  - **Corrections:** the time on a correction is always the server's, so it can't be back-dated. A correction must point at a rule that scorecard really has. A new index makes deleting a session find its corrections quickly.
  - **Daily limits:** a company's daily AI uses and voice minutes are counted one request at a time, so two requests at the same moment can't both take the last one.
  - **Voice calls:** the database now reads the minutes left and starts the clock in one step (`start_voice_call`), which the relay's claim route uses.
- **Why:** the audit showed the database accepted odd rule shapes, back-dated corrections and corrections for rules that don't exist. Requests at the same moment could also overspend a company's budget.
- **Where:**
  - migration `20261218135151_database_hardening.sql`;
  - `src/app/api/relay/claim/route.ts`;
  - `src/app/compliance-actions.ts` (no longer sends the time).
- **Checked:**
  - **Security checks:** 6 new, 124 of 124 pass:
    - the four odd rule shapes are refused;
    - a rule the scorecard doesn't have is refused;
    - back-dating is refused, and the time is the server's;
    - only the server can start a call's clock;
    - two calls starting together share the last 400 seconds instead of both getting them;
    - a call's clock starts only once.
  - **Local stack:**
    - a relay claim starts a 7-minute call, and a second claim is refused;
    - in Chrome, an admin adds and then changes a correction, and both save with the server's time.
  - **Other checks:** the database lint warning about the missing index is gone. `npm test`, typecheck, lint and build pass.

### 2026-12-18: GitHub sign-in never leaves you stuck on the home page (issue #51)
- **What:**
  - **Cancelled at GitHub:** you go straight to the sign-in page with "GitHub sign-in didn't finish…".
  - **Overlay:** "Finishing GitHub sign-in…" stays up until the sign-in moves on, and its 15-second safety net can no longer be cancelled by the address bar changing.
- **Why:**
  - **Stuck:** the home page only recognised two of the five sign-in parameters, so a cancelled sign-in left you on the home page with raw parameters in the address bar and nothing happening.
  - **Overlay:** it was tied to the address bar, which the sign-in client clears as soon as it starts. A re-render at that moment could hide the overlay and cancel the safety net.
- **Where:** `landingKind` in `src/lib/github-auth.ts`, used by `src/components/oauth-landing.tsx`. The overlay remembers what the page load was.
- **Checked:**
  - **Chrome, local stack:**
    - a made-up resume handle: the address is cleared at once, but the overlay stays, and after 15 seconds you land on the sign-in page with the notice;
    - a cancelled sign-in (`?amplifygen3_mode=token&error=access_denied`) goes straight there.
  - **Preview, old code:** the cancelled sign-in stayed stuck on the home page. The overlay part didn't show up there in this test, but the fix removes the race either way.
  - **Tests:** 7 new request-rules checks for the parameters.
  - Typecheck, lint, build and `npm test` pass.
### 2026-12-18: The team report no longer reloads itself forever
- **What:** the team report only tidies its address when the filters really differ, never because the same filters arrive in another order.
- **Why:** found while checking the last fixes on preview. Picking a period other than 30 days together with a pass mark, practice mode, compliance filter or "assigned only", then pressing Apply, made the page redirect to itself forever, and Chrome froze.
  - **What happens:** on Amplify the page receives its address values in alphabetical order ("pass" before "period"), while the tidy address lists them in the report's own order.
  - **Why tests missed it:** they never matched, so every visit redirected again. On a laptop the order is kept, so local tests never saw it. It is live in production too, and goes away with the next release.
- **Where:** `sameQuery` in `src/lib/report-core.ts`, used by `src/app/app/reports/page.tsx`.
- **Checked:**
  - **Preview (before the fix):** `?period=7d&pass=85` answered with a redirect to itself, from any starting order.
  - **Tests:** 2 new report tests, which compare the same values in another order and real differences.
  - **Local stack:** both orders show the report with no redirect, and a default value or repeated parameter is still tidied once.
  - `npm test`, typecheck and lint pass.

### 2026-12-18: Each persona has its own pass mark, and every page agrees (issue #50)
- **What:**
  - **Setting it:** admins set a **pass mark** (50–100%, default 70) for each persona, next to the call length in the editor.
  - **Employees** see it under "How you'll be scored" and on the practice card ("A score of 70% or more passes it").
  - **Completion:** an assignment is complete only when an attempt reaches that mark. A lower score no longer completes it.
  - **Wording:** the dashboard and the persona page say **"Passed"**, **"Practised, best 40% · Overdue"**, "Due Jan 15, 2027" or "No due date", the same as the team report.
  - **Team report:** each scenario is judged by its own mark. The report's pass mark field is now an optional override (empty means "each scenario's own"), and the CSV's "Pass mark %" column is per row.
  - **Archived scenarios:** an assignment that wasn't passed shows as **"Closed (archived)"**. It no longer counts as assigned or overdue, because employees can't open the scenario any more.
  - **Admins** who were assigned a scenario appear in the team report even before they practise.
- **Why:** the first scored attempt used to complete an assignment whatever its score. So Ethan's 40% showed "Completed" on the persona page and "Overdue" in the report. Archived scenarios stayed overdue forever, and assigned admins were missing from the report's counts.
- **Existing assignments:** recalculated by the migration. Each one is complete at its first attempt at or above the mark, otherwise open again. The demo team's history is rebuilt the same way.
- **Where:**
  - database: `migrations/20261218132532_pass_mark_per_persona.sql` (the `pass_mark` column, a 12-argument `save_persona`, the demo refresh, and the recalculation). The older `save_persona` keeps the stored mark;
  - app: `src/lib/personas.ts` (`toPassMark`, `assignmentStatusText`), `src/lib/score-session.ts`, `src/lib/report-core.ts` (`markFor`, `reportPeople`, the "closed" status), the editor, dashboard, persona page, team report, person page and score chart.
- **Checked:**
  - **Security checks:** 4 new, 118 in all, all passing. A mark below 50 is refused; employees can read the mark but not change it; the older save keeps it.
  - **Report tests:** 10 new (own marks, the override, per-row CSV marks, archived scenarios, assigned admins, the status words).
  - **Chrome, local stack:**
    - Ethan shows "Practised, best 40% · Overdue" on the persona page, matching the report (before: "Completed");
    - the report reads "each scenario's pass mark", and `?pass=90` reads "pass mark 90% for every scenario";
    - the employee sees "Pass mark 70% overall";
    - the editor row lines up.
  - `npm test`, lint, build and `local db lint` pass.

### 2026-12-18: The team report's filters always show what you're looking at (issue #48)
- **What:**
  - the filter bar is drawn again whenever its filters change through a link: Reset, "N need review", the tabs, or a skills-grid scenario;
  - the skills grid's chosen scenario is kept when you press Apply.
- **Why:**
  - before, those links changed the report but left the old values in the fields. After Reset, the fields still said "Last 7 days" and pass mark 85, and the next Apply brought them back;
  - "4 need review" showed the right attempts while the Compliance field still said "Any result";
  - Apply on the skills grid jumped back to the default scenario.
- **Where:** `src/components/report-filters.tsx`. The form is keyed by its filters, and the skills scenario is a hidden field.
- **Checked in Chrome, local stack, demo admin:**
  - from `?period=7d&pass=85`, Reset shows Last 30 days and 70;
  - "4 need review" shows "Needs review only";
  - on the skills grid, picking "New hire locked out on day one" then Apply keeps it;
  - typecheck and lint pass.

### 2026-12-18: Each scoring criterion and rule needs its own name (issue #49)
- **What:**
  - a persona can no longer have two scoring criteria with the same name, or the same compliance rule twice;
  - case and spacing don't matter, so "Empathy" and " empathy " count as the same;
  - the editor marks the repeat as you type ("Same name as criterion 1"), and saving explains what to fix;
  - the database refuses repeats too, for anyone writing to it directly;
  - an AI draft drops any repeat before you see it.
- **Why:** scores are matched to criteria by name. Two criteria called "Empathy" both got the first one's score and feedback, and the second was lost. The team report showed the skill twice and counted it twice.
- **Personas saved before this:**
  - scoring gives each copy its own score, in order;
  - the skills grid shows the name once;
  - the next save asks for the fix.
- **Where:**
  - app: `src/lib/personas.ts` (`draftProblem`, `earlierTwin`, `withoutRepeats`), `src/components/persona-editor.tsx`, `src/lib/scoring-core.ts`, `src/lib/report-core.ts`; list keys in `src/components/scorecard.tsx` and `src/app/app/reports/page.tsx`;
  - database: `migrations/20261218131334_unique_criteria_and_rules.sql`, plus `migrations/20261218131525_repeated_names_check_inline.sql`. The first version of the check used a helper the signed-in admin isn't allowed to call, so every save failed; the security checks caught it before it left my machine.
- **Checked:**
  - **Security checks:** 3 new, 114 in all, all passing. Both repeats are refused by the database, and a direct write is refused too.
  - **Tests:** new scorecard and report tests. The repeated-name scoring test fails on the old code (both copies got 4 instead of 4 and 2).
  - **Chrome, light and dark:** the editor shows the inline warning, and Save is refused with the message. Nothing was saved.
  - `npm test`, lint and build pass.

### 2026-12-18: Scoring can't be started twice (issue #46)
- **The scoring lock:** moving a session to "scoring" is the lock that makes it scored only once. A lock older than 2 minutes (a crash mid-way) may be taken over.
- **What:** every claim now stamps the lock's own time (`scoring_started_at`), and the takeover reads that. The conversation's end time is never moved. A request that fails only marks the session "not scored" if the lock is still its own.
- **Why:** the age used to be read from the conversation's end time. So after a failed score, "Score it" made a lock that already looked stale. A second click, a second tab or "Check again" could take it over while the first was still scoring. That charged the daily limit twice, ran two AI scorings, and could mark a session "not scored" mid-way.
- **Where:** `migrations/20261218130625_scoring_lock_time.sql`, `src/lib/score-session.ts` and `moveStatus` in `src/lib/practice-server.ts`.
- **Checked on the local stack:**
  - a session being scored right now, whose conversation ended 10 minutes ago, answers "busy" to a second request (before: taken over);
  - a 5-minute-old lock is still taken over;
  - retrying a failed score keeps the conversation's real end time;
  - 111 out of 111 security checks; `npm test`, lint and build pass.

### 2026-12-18: Long voice calls can't be cut off by their own handover (issue #43)
- **What a handover is:** a long voice call moves to a new connection (a "leg") before AWS's connection limits.
- **The end of an older leg no longer ends the call:**
  - **What:** each leg now reports its end with its number. The app ignores the end of an older leg while a newer one carries the call, and only ever raises the call's recorded length.
  - **Why:** before, if the old leg ran out or dropped in the middle of a handover, it ended and scored the call while the new leg was still running. Every line after that was refused.
- **A new leg nobody moved to gives its place back:**
  - **What:** if the browser gives up on a handover, the new leg says it was never used. The app gives back its place, and the call goes on in the leg before.
  - **Why:** before, closing that unused leg could end and score the live call.
- **A call that can't start still reports its end:**
  - **What:** if the relay can't reach Nova Sonic or can't send the opening cue, it now stops everything and reports the end.
  - **Why:** before, that call held its whole limit (up to 60 minutes) of the day's voice minutes, and a live-call slot, until its time ran out.
- **Lost calls count what they used:**
  - **What:** if a call's end is never reported (the relay stopped), it holds its whole limit only while it could still be live. After that it counts from when it connected to its last saved line.
- **Where:**
  - app: `src/app/api/relay/end/route.ts` and `src/app/api/relay/claim/route.ts` (the leg number);
  - database: `migrations/20261218130030_voice_minutes_after_a_lost_call.sql`;
  - relay: `relay/app.py` (`wind_up`, and `leg` / `unused` in the end report).
- **Checked:**
  - **Relay tests:** 4 new, in `relay/tests/test_call_lifecycle.py`, all 69 relay tests pass. On the old relay code all 4 fail.
  - **On the local stack:** an older leg's end left the call active, and the newer leg's next line saved (before: 409). An unused leg gave its place back, and the current leg's end then scored the call.
  - **Lost-call minutes:** a lost 5-minute call with no lines now costs 0 seconds instead of 300. With a line 2 minutes in, it costs about 2 minutes.
  - **Test suites:** 111 out of 111 security checks; `npm test`, lint and build pass.
- **Deploy:** the relay half goes live only with a relay deploy.

### 2026-12-18: No lost replies, no lost calls, no lost minutes (issue #45)
- **One text reply at a time:**
  - **What:** a text conversation now takes a "turn lock" in the database while the persona answers. A second message meanwhile, from another tab or a fast double press, gets "Wait for the reply" instead of racing the first one.
  - **Why:** before, the first reply could be silently lost.
  - **Saving the reply:** a reply that can't be saved now shows a message instead of looking fine. A reply that arrives after scoring has started (from another tab) isn't added to the scored conversation.
  - **On screen:** the chat box blocks a second send at once, before the screen updates.
- **A call in another tab is left alone:**
  - **What:** starting a new voice call used to delete an earlier call where you hadn't spoken yet, even if that call was still going in another tab. Now only calls whose time is over are tidied up.
- **Empty sessions keep their minutes:**
  - **What:** a session where the employee never spoke is now marked "empty" instead of being deleted. A call's voice minutes still count towards the day's budget.
  - **Why:** before, they were wiped.
  - **On screen:** empty sessions don't appear in any list. Opening one goes to the persona page with "That conversation ended before you said anything".
- **Where:**
  - `migrations/20261218124904_empty_sessions_and_turn_lock.sql` (the `empty` status, and `turn_started_at`);
  - `src/app/api/practice/[id]/turn/route.ts`, and `src/lib/practice-server.ts` (`takeTurn`, `releaseTurn`, `stillActive`);
  - `src/components/practice-chat.tsx`;
  - `src/app/practice-actions.ts` and `src/lib/voice.ts` (`callMayBeLive`);
  - `src/lib/score-session.ts`.
- **Checked on the local stack:**
  - **Text turns:** a message while a reply is on its way gets 409 "Wait for the reply". A stale lock (60 seconds old) is taken over and released afterwards. A conversation being scored refuses new messages.
  - **An empty call** reported by the relay (42 seconds) is kept as empty, and the day's voice budget goes from 6,900 to 7,158 seconds left: the 42 seconds still count.
  - **Starting a new voice call** in Chrome left a call that began 30 seconds earlier untouched, and marked a 20-minute-old silent call as empty.
  - **Test suites:** 111 out of 111 security checks; `npm test`, lint and build pass.

### 2026-12-18: Three gaps in the leak guard closed (issue #44)
- **What it is:** the leak guard stops a persona from revealing its hidden instructions.
- **Names with a title:**
  - **What:** a persona called "Dr. Priya Patel" saying "You are Dr. Patel, a surgeon who..." is now caught. So are names with accents ("José") and personas with no name.
  - **Why:** before, the name check silently never matched these. With no name, it also skipped the checks for "Curveball:" and "Mood:".
- **Text chat while streaming:**
  - **What:** replies now stream with "*sighs*" and tags removed before the check.
  - **Why:** a stage direction in the middle of copied instructions used to hide the copy until the reply had finished, so up to 4 words reached the screen first. Now at most one can.
  - **Held-back words:** they're now counted the way the guard counts them.
- **Voice calls:**
  - **What:** a reply the guard holds back now stays held back until the employee speaks or a new stream starts.
  - **Why:** before, saving the lines for a handover in the middle of a held-back reply let the rest of it play.
  - **Wrap-up:** if a held-back reply came just before the "please wrap up" cue, the relay waits for it to finish, so the wrap-up reply is heard. The call still ends exactly on time.
- **Where:**
  - app: `src/lib/roleplay-core.ts` (`callNames`, `streamStep`, `safeEnd`) and `src/lib/roleplay.ts`;
  - relay: `relay/leak_guard.py` and `relay/app.py`.
- **Checked:**
  - **Shared cases:** 9 new, in `src/lib/leak-cases.json`, for a titled name, a name with accents and no name. Both guards pass all 24; the old code missed 5 of them.
  - **Node streaming test:** the old code showed 4 words of a copied run, the new code shows none.
  - **Relay tests:** 4 new, in `relay/tests/test_held_back_reply.py`, all 65 relay tests pass. On the old relay code, the handover test fails.

### 2026-12-18: Demo sign-in only from our own pages, and a sturdier shared demo (issue #47)
- **Demo sign-in:**
  - **What:** "Try as Admin" and "Try as Employee" now only work from our own pages. Another website's hidden form gets a 403.
  - **Why:** before, another site could secretly sign a visitor into the shared demo ("login CSRF"), replacing their own session.
- **The demo company's name and invite link are now protected,** like its personas and people:
  - **What:** a visitor signed in as the demo admin can no longer rename the demo company, turn off its invite link, or make new invite links. New links would let anyone join the shared demo with their own account.
  - **On screen:** the admin page in the demo still shows the link to copy, but without "New link" or "Turn off".
  - **Nightly repair:** it puts the company name back and makes sure there is always one active invite link (links expire after 30 days).
- **Nightly repair reports failures:**
  - **What:** the job now answers "failed" (500) if either step fails, so Amazon EventBridge tries again. Before, a failed team rebuild still answered "OK".
  - **Overlapping runs:** the repair and the team rebuild each take a lock, so two overlapping runs can't create the sample team's history twice.
- **Where:** `src/lib/same-origin.ts`, `src/app/api/demo/[role]/route.ts`, `src/app/api/jobs/demo-repair/route.ts` and `migrations/20261218122333_demo_company_and_invites.sql`. The demo seed script now makes the invite link as the server.
- **Checked:**
  - 9 new request rules in `npm test` (`scripts/request-rules.mjs`);
  - 5 new security checks: 111 out of 111;
  - locally: a cross-site POST gets 403 and our own form still signs in; the repair and team rebuild both answer ok.

### 2026-12-17: `npm test`, and a test gate in Amplify's build
- **What:**
  - `npm test` runs the quick rule tests in one go (leak guard, scoring and compliance, team report), and `npm run test:security` runs the 106 security checks against the local stack.
  - GitHub's test workflow now uses the same two commands.
  - **Amplify runs `npm test` before every build** (the build command in `amplify.jsonc`). If a test fails, the build fails and the site keeps serving the version before it, on preview and on production.
- **Why:** an automated review noted there was "no root-level test runner": the tests existed, but nobody could find them with the standard `npm test`. And now that preview builds only `dev`, the Amplify gate makes sure a merge can't put code that fails its tests live, even if someone merges while GitHub's checks are red.
- **Cost:** a few seconds per build. These tests use no AWS and no AI.

### 2026-12-17: Preview builds only the dev branch
- **What:** the preview site (`preview-7jbj--personastudio.amplify.app`) now builds only the `dev` branch. Feature branches and pull requests no longer build there. Every merge into `dev` still goes live on preview automatically, and production still builds only `main`.
- **Why:** each new branch builds on its own new, empty database (no demo accounts), and the newest build automatically became the live preview. So whenever a pull request was open, "Try as Admin" on preview said "The demo isn't available right now" until the merge. It happened with the team report and compliance pull requests.
- **Nothing lost:** GitHub still tests every pull request (lint, types, build and the 106 security checks on a throwaway database). There are also fewer builds, which saves some of the free plan's monthly compute allowance.

### 2026-12-17: Full-app bug audit and local-first end-to-end testing plan
- **What:** stepped back after PR #41 to review the entire app—auth, invites, demo sign-in, personas, compliance rules, text practice, live voice and the Python relay, scoring, team reports, CSV exports, SQL migrations and existing test scripts—and plan automated end-to-end testing and bug fixes.
  - **Local-first E2E plan (zero Amplify cloud usage):** designed a 3-tier E2E setup that runs on the developer laptop against Docker (`aws amplifygen3 local run`, local Postgres + Auth + seeded demo and throwaway test users) with local-only mock AI and mock voice-relay stubs. Nothing touches Amplify Preview or burns free-tier build vCPU-hours or database BCU-hours.
  - **15 verified bugs + 1 E2E suite epic queued for GitHub issues (`Rubaraj/personastudio`):**
    - *Voice & relay:* handover race where a disconnecting old leg can prematurely end and score a live continuation leg; relay startup failure skipping `/api/relay/end` and locking daily voice quota; deadline-handover leak-guard reset and titled-name (`Dr.`) echo gaps; obsolete 8-minute `callIsOver` check, saved-mic failure hiding the device selector, and `<60 s` quota dead-end.
    - *Text practice & scoring:* concurrent text turns silently dropping a persona reply; stale `ended_at` breaking the scoring lock on `score_failed` retries; `startVoicePractice` able to delete a live call and empty-call hard deletes erasing voice usage; compliance rule-ID normalization, `EMPLOYEE E1:` quote prefix stripping, and cross-turn quote splicing.
    - *Security, demo & database:* login CSRF on `POST /api/demo/[role]`; unprotected demo company name and invites; `/api/jobs/demo-repair` returning HTTP 200 on failures and overlapping `refresh_demo_team()` runs duplicating demo sessions; quota TOCTOU races (`take_ai_quota`, `voice_seconds_left`), `compliance_reviews` audit-trail gaps, and lax-mode JSONPath checks.
    - *Reports, personas & auth UX:* Team Report filter inputs going stale on soft navigations (Reset, "N need review") and dropping the selected Skills Grid scenario; duplicate rubric criterion names corrupting scoring and React keys; archived personas remaining Overdue, Completed vs. Practising status conflict, and unpractised assigned admins omitted from reports; GitHub OAuth landing overlay tearing down mid-exchange; duplicate `#email`/`#password` IDs on `/join/[token]`, React 19 form wipes on validation error, `ScoreTrend` timezone hydration and keyboard accessibility, CSV `\n=` formula guard, and missing `X-Content-Type-Options`/`HSTS` headers.
    - *Test scripts:* tautological pass check in `scripts/persona-leak-test.mjs` (can never fail on a leak), voice scripts selecting `demo-team-*` users or hanging on close, `compliance-consistency.mjs` skipping per-rule `must_say` verification, and the flaky 3-second wait in `relay/tests/test_handover.py`.
- **Why:** automated browser and integration E2E checks catch real concurrency, security and UI bugs that unit tests miss—and keeping all test runs local avoids running down Amplify's monthly free-tier allowances before judging.
- **Where:** tracked in `CHANGELOG.md` on local branch `feat/local-e2e-testing` (branched from `origin/dev` at PR #41, kept local until fixes are ready to avoid unnecessary preview builds).
- **Next:** raise the GitHub issues on `Rubaraj/personastudio`, boot the local stack with local test accounts to reproduce the issues firsthand, build the local Playwright E2E harness, and land fixes cleanly.

### 2026-12-17: Compliance rules on the scorecard and in the team report
- **What:** a persona can now have up to 6 **compliance rules**: things the employee must say, or must never say (for example "Tell the customer the call is recorded", "Never promise next year's price"). Each rule can have a "try instead" tip.
  - **Admins** add, edit and remove rules in the persona editor. When the AI drafts a persona for a scenario that needs them (money, personal data, promises, regulated advice) it suggests up to 3, with a note to check them with a compliance team. Plain soft-skills scenarios get none.
  - **Employees** see the rules under the briefing before they start.
  - **Every scorecard** gets a separate **Compliance** badge next to the score: **Pass**, **Fail** (any rule not followed) or **Needs review**. The overall % doesn't change. Below the skills, each rule shows Followed, Not followed or Needs review, the employee's exact words, and the tip when it wasn't followed. A footer says it's practice feedback, not a legal compliance check.
  - **Admins can correct** any verdict with a required reason. The correction shows on the scorecard with the date, what the AI said and why it changed, and the badge and report follow it.
  - **Team report:** a "Compliance passed" tile with a link to the sessions that need review, a compliance pass rate by person and by scenario, a compliance filter (failed only, needs review only), a badge on each attempt, and "Compliance rules missed" on each person's page. The **People CSV** gains passed, failed and needs-review counts; the **Attempts CSV** gains one row per rule with its result, the employee's words and any correction.
  - **Demo:** Emily's refund persona has two rules, and the sample team's scorecards for it show all three results.
- **Why:** regulated teams (insurance, finance, collections, healthcare) must train exact wording, and few practice tools check it outside their priciest plans (our market research, Dec 16).
- **How it stays honest:** the rules are judged in the same AI scoring call (no extra cost). A verdict that needs evidence only stands with words the employee really said; otherwise the rule says Needs review instead of guessing. Old scorecards and personas without rules look exactly as before.
- **How it stays private:** corrections live in a new table, `compliance_reviews`, with row-level security: only the company's admins can write them (signed as themselves), and only those admins and the employee whose session it is can read them. (`migrations/20261217052005_compliance_rules.sql`, `20261217052009_compliance_reviews.sql`, `20261217053720_demo_compliance.sql`.) The old way of saving a persona still works, so a deploy can't break an open editor.
- **Checked:**
  - scoring rules 33 out of 33 and report rules 58 out of 58 in CI, including fake quotes, a negation ("I can't promise a date"), quotes from the persona's lines not counting, and corrections changing Pass or Fail;
  - the security checks: 106 out of 106, including "an employee can't correct their own verdict", "another company can't see or change corrections" and "no more than 6 rules";
  - the real AI model (`scripts/compliance-consistency.mjs`): 9 out of 9 right on three conversations scored three times each;
  - in Chrome on the local stack, light and dark: an AI draft of an insurance scenario suggested two sensible rules; a text practice that promised a lower price got "Fail, 2 rules not followed" with the quote; two corrections saved and changed the badge; the report filters and both CSVs (every row the same width); the employee sees the rules on the briefing.

### 2026-12-17: Team report for admins, with CSV downloads, and a demo team
- **What:** admins get a **Team report** (`/app/reports`, and a card at the top of the dashboard) that answers "how is my team doing?".
  - **The admin chooses the report:** period (last 7, 30 or 90 days, all time, or custom dates), scenarios, people, text or voice, assigned only, and the **pass mark** (default 70%). The choices live in the address, so a view can be bookmarked or shared.
  - **Headline numbers:** who practised, scored sessions, average score, voice minutes, assignments passed, overdue.
  - **Four views:**
    - **By person**, with people who never practised and overdue people at the top;
    - **By scenario**, plus every assignment with its status: Not started, Practising, Passed, Passed late or Overdue;
    - **Skills grid:** people against the scenario's scorecard skills, each cell the average 1–5 score, in shades of blue with the number printed;
    - **Attempts**, each linking to its scorecard.
  - **Person page:** their score over time with the pass mark drawn in (hover a point for details, click to open the scorecard), their three weakest skills, their assignments and every attempt.
  - **CSV downloads** match what's on screen: a **People** file (one row per person per scenario) and an **Attempts** file (one row per attempt per skill, with the quoted evidence and a link to the scorecard). They open cleanly in Excel, and a cell that starts like a formula can't run as one.
- **Why:** most training tools treat reporting as an afterthought, or keep it in their priciest plan, and it's what a manager needs to show that practice is working (our market research, Dec 16).
- **How it stays private:** the report reads the database as the signed-in admin, so the existing company walls (row-level security) decide what it can see. Employees are sent back to their dashboard, and the CSV links refuse them (403).
- **A demo team:** the shared demo had one employee, so the report looked empty. Six sample employees now come with about four weeks of scored practice: a strong performer, one who improves, a voice-heavy one, one who struggles with an overdue assignment, one who only practises one scenario, and one who hasn't started. Their scorecards quote lines they really said in the stored transcripts. They can't sign in or be removed, and the nightly demo repair rebuilds their history so "last 30 days" always has data. Nothing a visitor made is touched. (`migrations/20261217021800_demo_team.sql`, plus a follow-up so a visitor's own assignments to them are kept.)
- **Checked:**
  - 41 new report rules in CI (`scripts/report-rules.mjs`): statuses, the pass mark, filters, the skills grid when a skill is renamed, and CSV escaping;
  - the security checks: 94 out of 94, including "users can't rebuild the demo team";
  - in Chrome on the local stack, light and dark: every view, the filters, hover and both CSVs (valid files, every row the same width);
  - as the demo employee: the report redirects, and both CSVs return 403.

### 2026-12-16: Faster public pages, a proper 404 title, and tidy-ups
- **Faster home and pricing pages:**
  - **What:** Amplify's CDN (its worldwide cache) can now serve the home and pricing pages. Before, every visit went to our server, and a first visit after a quiet spell took about 1.6 seconds.
  - **How:**
    - The home page's "the demo isn't available" notice now reads the address bar in the browser, so the page itself is the same for everyone and is built ahead of time.
    - The pricing page is built ahead of time with the plans in it, and rebuilt in the background at most every 5 minutes. A price change still shows at once: `scripts/pricing.mjs` clears the page's cache.
  - **Safety net:** if a build can't reach the database (for example GitHub's test build), the pricing page shows "Our plans are being updated" and tries again a minute later.
- **404 tab title:** the "page not found" page's browser tab now says "Page not found · PersonaStudio" instead of the full site title.
- **README:** the security check count now says 93 out of 93.
- **robots.txt and sitemap:** search engines now get `/robots.txt`, which lets them index the public pages but not signed-in pages, the API or one-time links (invites, password resets), and `/sitemap.xml`, which lists the home, pricing and sign-up pages so they're found faster. Both point at the production address.
- **Skill proof:** `docs/agent-toolkit-proof.md` gains rows for security headers, CDN caching, diagnosing the phone echo from logs and the database, and the production release.

### 2026-12-16: The persona no longer hears itself on a phone speaker
- **What happened:** on Android Chrome with the speaker on, the microphone picked up Emily's own voice. The AI took it for the employee. In a test call she heard her words read back ("why are you repeating me") and got angry at the employee for "mocking" her.
- **Why:** browsers have echo cancelling, but Chrome only cancels sound that comes in through its video-call machinery (WebRTC). We played the persona's voice another way, so Chrome didn't know to take it out of the microphone. On a laptop it worked by luck (headphones, or the computer's own echo cancelling).
- **The fix, in three layers:**
  1. **Chrome now plays the persona's voice through its call machinery.** The audio goes through a WebRTC connection inside the page itself (nothing leaves the device) into a hidden audio player, so Chrome's echo cancelling removes it from the microphone. Safari and Firefox already did this. If it can't be set up, the voice plays the old way. (`src/lib/echo-safe-output.ts`)
  2. **Speaker guard on phones.** While the persona talks, the phone's microphone sends silence, unless the employee speaks up firmly over her (louder than the echo, for a third of a second), so interrupting still works. A new "I'm using headphones" switch on phones turns the guard off, and it's remembered on the device.
  3. **Echoes stay out of the score.** If an employee line is mostly the persona's recent words in the same order, and it was spoken while her voice was playing, the relay doesn't save it, and takes its caption back off the screen. A read-back after she finished ("so your order number is…") is kept. Log line: `echo dropped: N words`.
- **Checked:**
  - 9 new relay tests: exact and partial echoes, a real reply that shares words, short answers, timing. All 52 pass.
  - A real local call in Chrome: both connections came up, Emily's voice played through them (about 34 ms of added delay), and hanging up closed everything.
  - **Tested on Android Chrome, on speaker, on preview:**
    - with "I'm using headphones" ticked (only the new playback protecting the call), the call was clean, with no repeated words;
    - with the speaker guard on, one 3-word echo got through at the very start (echo cancelling needs a few seconds to adjust), and the relay dropped it (`echo dropped: 3 words`). It isn't in the transcript or the score.
- **Afterwards:** the preview relay's temporary "hand over after 3 minutes" test setting was removed. Preview now hands over about 5 minutes before each 60-minute connection ends.

### 2026-12-16: Security headers
- **What:** every page now tells the browser four extra safety rules:
  - **Content Security Policy:** the page may only load from our own site, and may only connect to our site, the voice relay on AWS and our sign-in backend (for "Continue with GitHub"). A script slipped into a page couldn't send data anywhere else;
  - **no framing:** another site can't show ours inside a frame to trick people into clicking (`X-Frame-Options` and the policy's `frame-ancestors`);
  - **referrer policy:** other sites see only our address, never the page path;
  - **permissions policy:** the microphone is for our own voice calls; camera, location and payments are switched off.
- **Why:** production already sent two security headers (from Amplify), but not these. They're cheap hardening that reviewers look for.
- **How:** in `next.config.ts`, following the Next.js guide's "without nonces" pattern. Nonces need every page rendered on each request, which this app's partial prerendering rules out, so inline scripts stay allowed; everything else is locked to the exact origins the app uses.
- **Checked on the laptop:** the headers are sent; home, pricing, sign-in, 404, demo sign-in and dashboard load with nothing blocked; the microphone's audio processor loads; a connection to the voice relay's address is allowed, and one to any other site is refused by the policy.

### 2026-12-16: Voice calls of any length: the call moves to a new connection before AWS cuts it
- **What:** AWS ends a connection to the voice relay after at most 60 minutes (and sooner: at the relay session's own limit, 15 minutes today). A longer call now moves to a fresh connection before that, without the employee noticing:
  - at a quiet moment, the relay saves every line and asks the browser to **hand over**;
  - the browser opens a new connection alongside the old one. While it gets ready (a second or two), anything the employee says is held, then passed to the new connection, so no words are lost;
  - the new connection picks up from the transcript so far (no new greeting), with the same time limit and the same clock; the old one steps aside without ending the call;
  - if anything goes wrong, the call simply stays on the old connection, and the relay asks again a minute later.
- **So the only limits on a call's length are the persona's setting and the day's voice minutes.** For an app and relay that both support it; an older relay keeps the 7-minute limit.
- **Safety:** only the call's own employee can get a link to continue it, only while the call is in progress, at most every 2 minutes, and at most one connection per 10 minutes of the call (plus two), so a call can't be split into many connections at once.
- **Also fixed:** the call screen said "left of 7:00" whatever the real limit was. It now just says how much time is left.
- **Where:** `src/components/voice-call.tsx` (the handover), `relay/app.py` (`handoverer`), `src/app/api/practice/[id]/voice-link/route.ts` and `src/app/api/relay/claim/route.ts` (continuation links), `migrations/20261216044216_voice_handover.sql`.
- **Checked:**
  - 8 new relay tests (43 in total): the relay asks only at a quiet moment and only after every line is saved, a failed handover is tried again later, the old connection doesn't end or score the call, an older app is never asked, a later connection reports the whole call's length;
  - the scripted long-call test, now 7 minutes with a new connection every 2.5 minutes: two handovers, all 39 lines saved once and in order, every line answered, one end, 425 seconds recorded, scored. Its first run found a real gap (words said just as the handover started could go unanswered), which led to holding the audio during the switch;
  - 93 of 93 security checks, including a new one: an employee can't reset their call's connection count.

### 2026-12-15: A picture when our link is shared, and a friendly "page not found"
- **What:**
  - **Link preview card.** When someone shares our link on LinkedIn, Discord, Slack or Builder Center, it now shows a card: a 1200x630 picture with the name, the tagline "Rehearse the hard talks. Own the real ones." and the web address, plus a title and description. Before, it showed plain text.
  - **Branded 404 page.** A mistyped link used to show a bare black-and-white "404: This page could not be found." It now shows a page in the app's style ("This line went quiet", with a broken voice-wave picture), with "Go home" and "Try live demo" buttons.
- **Why:** a card with a picture gets more clicks than a bare link, and the 404 page is small polish judges notice.
- **Where:** `src/app/opengraph-image.jpg` (with its alt text), the link-card settings in `src/app/layout.tsx`, and `src/app/not-found.tsx`.
- **Checked on preview:** a made-up address returns the new page (still with status 404, so search engines know it's missing); the picture loads (1200x630); the card tags are on the home page. The card points at the production address, so it shows up when shared once this reaches production.

### 2026-12-15: Voice calls can run past 8 minutes, and survive a dropped stream
- **What:** the voice model, Nova Sonic, closes its stream after about 8 minutes. The relay now moves a call to a fresh stream every 6 minutes, carrying the conversation over, so the employee doesn't notice:
  - it waits for a **quiet moment** (nobody talking, no question waiting for an answer), or switches anyway at 7 minutes;
  - the new stream gets everything said so far, so the persona carries on in character;
  - anything the employee says during the switch (about half a second) is held and passed on, so no words are lost.
- **Dropped streams recover too.** Sometimes Sonic ends a stream early with "Invalid input request" (it dropped three of our Priya test calls). The relay now reopens it straight away and asks the persona to pick up where it left off. Up to 3 times a call; after that the call ends and is scored, as before.
- **The 7-minute ceiling goes away** once the new relay is running: the relay tells the app how long a call it can run. For now that's 14 minutes (the relay's AWS session limit is 15; raising it is the next step and needs your yes). An older relay that doesn't say is kept to 7 minutes, so the app and the relay can be updated in either order.
- **Also:** GitHub's checks now install the relay's packages, so the relay's own tests run there (they were failing on #28 and #29).
- **Where:** `relay/app.py` (`SonicStream`, `Call.swap`, `build_history`), `src/app/api/relay/claim/route.ts`, `src/lib/voice.ts`.
- **Checked:**
  - 15 new relay tests with fake streams (35 in total): the history starts with the employee as AWS requires, untranscribed words are replayed once, a failed switch keeps the old stream, a dropped stream recovers, too many drops end the call;
  - a new scripted test, `scripts/voice-long-call.mjs`: a 5-minute call on the laptop with a switch every minute. It passed every check: 6 streams (one of them a recovery after Sonic dropped it), all 29 typed lines saved once and in order, the persona answered each one, and the call was scored. Cost about 6 cents.

### 2026-12-15: README says what the tests cover
- **What:** a new "Tests" section in the README. It lists what GitHub runs on every pull request (lint, type check, build, the 92 security checks against a throwaway database, the leak-guard rules and the scoring rules) and what runs by hand before a release (the tests that use real AI). The security section's count went from 59 to 92, and the AI checks table gained the voice attack test (0 of 24) and the dropped-call test.
- **Why:** the README still said 59 checks and didn't say which tests run automatically. It now states exactly what runs where, without claiming more.

### 2026-12-15: Skill proof brought up to date
- **What:** `docs/agent-toolkit-proof.md` stopped at Phase 3. It now has rows for Phase 4 onwards: why voice needs a relay, the relay's secrets and settings, the voice and scoring tables, the security checks on GitHub, the protected demo, the pricing plans, today's call length and the release flow. Each row names the skill pages it followed.
- **Also:** a short list of the AWS work the Amplify skill doesn't cover (AgentCore, Nova Sonic, Secrets Manager, EventBridge, Budgets), so nothing is credited to the skill that wasn't.
- **Why:** the competition asks for proof that the Amplify skill was used to build the app.

### 2026-12-15: Admins choose how long a voice call can run
- **What:**
  - each persona now has a "Longest voice call (minutes)" setting in the persona editor. Admins can type any whole number from 1 to 600; new personas start at 10;
  - daily voice use is now counted in **minutes**, not calls: 60 minutes per employee and 600 per company each day (the shared demo company has 120). Before, it was 5 calls per employee;
  - when a call connects, its limit is fixed: the persona's limit, or the minutes left today, whichever is smaller. A call in progress holds its whole limit, so two calls at once can't overspend; when it ends, only its real length counts;
  - the persona page says how long the call can be.
- **For now, every call still stops at 7 minutes.** That's a limit of the voice model, Nova Sonic: its stream closes after about 8 minutes. The next step teaches the relay to renew that stream mid-call; then the 7-minute ceiling goes away.
- **Why:** real calls aren't 7 minutes long. The admin knows how long their scenario should take, and a minute budget limits cost better than a call count.
- **Where:** `migrations/20261215221809_call_length.sql` (plus two small follow-ups: the previous save keeps working during a deploy, and admins may write the new column), `src/lib/voice.ts`, `src/app/api/relay/claim/route.ts`, `src/components/persona-editor.tsx`.
- **Checked:** 92 of 92 company-wall checks pass, including 10 new ones (only admins set the call length, it must be 1 to 600, the budget function is server-only, a call in progress holds its limit, an ended call counts its real length). Tried in the browser: saved a persona with 25 minutes, reopened it, then deleted it.

### 2026-12-15: Pricing page shows prices only
- **What:** removed the "What a practice costs us to run" panel from the pricing page. It now shows just the plans and the common questions.
- **Also:** removed the "Text / Voice cost" stat from the top of the landing page, for the same reason. The two stats left are "Persona setup: ~15 sec" and "Workspace privacy: Private per team".
- **Why:** customers need the prices. Our own running costs (unit economics) belong in the write-up for the hackathon article, built from the measured usage data: see `docs/COSTS.md`.

### 2026-12-15: Landing page: two sections removed
- **What:** removed "Built for customer-facing teams" and the "Commercial unit economics" card from the landing page.
- **Why:** the card said customers "pay only for the practice sessions" in pennies, which contradicted the per-employee plans on the pricing page. What a practice costs us to run is now shown once, on the pricing page, next to the prices it supports.

### 2026-12-15: Pricing page tested on preview
- **The test:**
  - changed the Team price on preview to $10 with `scripts/pricing.mjs`; the page showed it straight away;
  - set it back to $9 *without* clearing the cache; the page showed $9 straight away too.
- **What that means:** on Amplify the page reads the plans fresh on every visit. The 5-minute cache only holds on a developer's laptop. That's one small database read per pricing-page visit, and every change shows at once.
- **Phone size:** the plans, the cost panel and the questions stack into one column and read well.
- **Fixed:**
  - the landing page's top section still showed the old cost estimates ($0.01 / $0.07); it now shows the measured $0.003 / $0.06;
  - `scripts/pricing.mjs` failed against a deployed site until the AWS region was set; it now defaults to the app's region.

### 2026-12-14: A pricing page you can change without a deploy
- **What:** a new `/pricing` page with three plans:
  - **Starter:** free, up to 5 employees, text practice;
  - **Team:** $9 per employee a month, 60 voice minutes each;
  - **Business:** $19 per employee a month, 200 voice minutes each.

  The page also shows what a practice costs us to run, and answers common questions. The landing page links to it from the top menu, the phone menu and the footer.
- **Why:** we're in the Commercial Potential category, so judges look for a business model. The prices come from the measured costs: a Team employee who uses every voice minute costs about $0.75 a month to serve.
- **Changeable without a deploy:** the plans live in the database, not the code. `node scripts/pricing.mjs` changes a price, a feature line, a button, or hides a plan. On preview, a change showed on the very next visit.
- **Safe:** everyone can read the plans, but only the server can change them. A plan's button can only link to our own pages, a web address or an email, never a script. Four new security checks prove this (83 in total).
- **Also:** the landing page's cost card now shows the measured costs (about $0.003 for a text practice, $0.06 for a 5-minute voice call), not the old estimates.

### 2026-12-14: Running costs measured, not estimated
- **Why:** the hackathon article must state real running costs, and the pricing page needs them. Until now we only had estimates.
- **What we measured:**
  - **The exact token counts AWS returned** for a real AI draft, a 6-reply text practice, a 5-minute voice call and both scorecards. The app and the voice relay now log these on every AI call: token counts only, never the conversation.
  - **The prices AWS actually charged,** from Cost Explorer.
- **Results:**
  - **A text practice with its scorecard costs $0.0025.**
  - **A 5-minute voice practice with its scorecard costs $0.061,** and 70% of that is the persona's speech.
  - **An AI draft costs $0.0017.**
  - **Fixed costs are about $1.20 a month,** for three stored secrets.
  - **December so far:** $0.83 of usage, all covered by credits and mostly from testing.
- **The bigger finding:** on Amplify's free plan the risk isn't the bill, it's the allowances. When one runs out, that part of the app pauses until the next month. The database used about 9 of its 100 monthly hours in four days of building. Build CPU shares a 5-hour monthly allowance, which the CLI can't show. Moving to the $20 Pro plan for January and judging is an open decision.
- **Where:**
  - the write-up: `docs/COSTS.md`;
  - the logging: `src/lib/ai-usage.ts` and the relay's `voice usage` line;
  - a daily report from the app's own counters: `scripts/usage-report.mjs`.

### 2026-12-14: The nightly demo repair is scheduled
- **What:** an Amazon EventBridge schedule now calls the preview site's demo repair every night at 3 AM Pacific. Production's schedule is added when this reaches `main`.
- **The pieces:**
  - **one connection** that holds the secret key, shared by both environments (about $0.40 a month);
  - **one destination per environment;**
  - **the nightly rule,** with at most 2 retries;
  - **a role** that can only call those destinations.

  The key was generated and stored directly in AWS and Amplify; nobody has seen it.
- **Where:** the table in `docs/ARCHITECTURE.md`, "Scheduled jobs".

### 2026-12-14: Old PR databases are cleaned up automatically
- **Why:** every pull request gets its own test copy of the preview database, and Amplify never removes it, even after the PR is merged. Seven old copies filled the account's limit, so PR #16's test build failed (`BRANCH_LIMIT_EXCEEDED`). Idle copies also keep using the free plan's monthly database allowance.
- **What changed:**
  - **The seven leftover copies were deleted.** They held only throwaway test data; the real preview and production databases were not touched.
  - **A new GitHub workflow cleans up after every PR.** When a PR is merged or closed, it deletes that PR's database copy.
  - **It uses short-lived access, no stored keys.** GitHub signs in to AWS with a token that lasts only while the workflow runs.
  - **The AWS role can only find and delete this app's preview copies.** AWS refuses it the real preview database, and production can't be deleted at all.
  - **Release PRs (`dev` to `main`) create no copies.** They reuse the preview database, and production only builds what lands on `main`.
- **Checked:** the workflow ran for PRs #16 and #17 and deleted exactly their two copies. The account now has just three: preview, production and an early test upload.
- **Where:** `.github/workflows/pr-db-cleanup.yml`.

### 2026-12-14: The shared demo is locked, and repairs itself every night
- **Why:** every visitor shares one demo company. Until now, anyone on "Try as Admin" could edit, archive or delete the three demo personas, or remove Jordan (the demo employee). Removing Jordan broke "Try as Employee" for everyone. A judge could have arrived at a broken demo.
- **What changed:**
  - **Our demo content is locked.** The three demo personas, Avery, Jordan and Jordan's demo assignments can't be edited, archived, deleted or removed by anyone using the app. The database itself refuses it, not just the buttons. On those personas the page shows "Demo persona" and a short note instead of the Edit, Archive and Delete buttons.
  - **What visitors make stays theirs.** Visitors can still create, edit and delete their own personas, practise, invite people and assign. A judge who comes back finds their work where they left it.
  - **A nightly repair.** A protected web address puts the demo's own content back exactly as written, if anything is missing or changed. It also clears voice calls that never connected (nothing was said in them). It deletes nothing a person made, answers in milliseconds, and is safe to run any number of times. An Amazon EventBridge schedule will call it every night at 3 AM Pacific, with a secret key (set up next, after your approval).
  - **One source for the demo personas.** Their text moved from a seed file into the database, so the first setup and the nightly repair use exactly the same content.
- **Checked:**
  - **Security checks: 79/79**, including 11 new ones. Visitors can't change locked rows in any way (edit, archive, delete, rewrite instructions, unassign, remove a member), but can still edit and delete their own personas. Nobody but the server can run the repair or mark rows locked.
  - **A new repair test** damages the local demo on purpose (archives Emily, rewrites Marcus, deletes Priya, removes Jordan), then calls the repair. Everything came back, the visitor's own persona and practice were untouched, and a second run changed nothing: **14/14**.
  - **In the browser** as the demo admin: the locked note shows, and the buttons are hidden on the three demo personas and on Jordan.
- **Where:**
  - the database change: `migrations/20261214171920_protected_demo.sql`;
  - the endpoint: `src/app/api/jobs/demo-repair/route.ts`;
  - the tests: `scripts/check-tenancy.mjs` and `scripts/demo-repair-test.mjs`.

## Phase 4: Voice

### 2026-12-14: Every voice call gets scored, and short practices can't score high
- **Why (dropped calls):** a voice call was only scored when the employee's own browser asked: by hanging up, running out of time, or pressing "Get my score". If the call dropped, or the tab closed first, nobody asked, and the practice sat as "In progress" on the admin dashboard forever.
- **What changed:**
  - **The server starts the scoring now.** The voice relay already reports the end of every call, dropped ones included, and the server now scores the call right then, browser or no browser. A call where the employee said nothing is cleared, as before. The scoring itself was always on the server; only who starts it changed.
  - **The "Scoring your conversation…" screen checks again by itself** every few seconds, so the scorecard just appears.
  - **The dashboard and the persona page show the same labels:** "Scoring…", "Not started", "In progress" or "Not scored". A call that ended without a score no longer says "In progress".
  - **The daily AI limit still applies.** A server-only version of the limit check charges the employee's own allowance, and the security checks prove no user can call it.
- **Why (generous scores):** one good sentence was getting 5 out of 5 for skills like ownership and empathy (85% "Strong" from a single line). The scoring instructions asked for low scores on short chats, but the AI didn't reliably follow them.
- **What changed:** two rules the app now applies itself, after the AI answers:
  - **no real quote, no high score:** a skill with no quote from the employee scores at most 2 out of 5;
  - **short practice, capped scores:** with fewer than 3 employee replies, each skill scores at most 3 out of 5, and the scorecard says so ("Short practice… try at least 3 replies for a full score").
- **Checked:**
  - **Automated:** type check, lint, build; 68/68 security checks; a new no-AI test for the scoring rules (also on GitHub).
  - **A dropped-call test** that cuts two calls mid-way: one with conversation must be scored by the server, one with nothing said must be cleared.
- **Where:**
  - the shared scoring function: `src/lib/score-session.ts`;
  - the relay's end-of-call report: `src/app/api/relay/end/route.ts`;
  - the caps: `src/lib/scoring-core.ts`;
  - the database change: `migrations/20261214041601_server_side_scoring.sql`;
  - the tests: `scripts/scorecard-rules.mjs` and `scripts/voice-dropped-call.mjs`.

### 2026-12-13: The security checks run on GitHub for every change
- **Why:** the 65 security checks (one company can never see or change another's data) only ran on my laptop when I remembered. Now GitHub runs them on every pull request and every push to `dev` and `main`.
- **How:** GitHub's test machine starts its own throwaway copy of the app's database and sign-in (the same local stack we use on the laptop), runs the checks against it, then throws it away. It uses no AWS access and touches no real data.
- **Also added:** the leak-guard rules. The text chat and the voice relay must block exactly the same "secret leak" phrases; both are now checked against the shared list on every change.
- **Not moved (yet):** the AI tests (trying to trick personas, scoring consistency) need a small AWS role for GitHub, so they wait for a separate decision. Browser checks stay manual for now.
- **Also:** the relay README now describes one call per session and the simpler AWS sign-in.
- **Where:** `.github/workflows/ci.yml`.

### 2026-12-13: One loading style everywhere, built from the voice wave
- **Why:** waiting is part of the product: an AI draft takes about 15 seconds, scoring 5–10 seconds, and a voice call a few seconds to connect. Plain grey "Loading…" text made those moments feel broken. Now every wait looks like PersonaStudio.
- **What you'll see:**
  - **A small three-bar voice wave** inside every busy button, with clear wording:
    - "Drafting… (about 15 seconds)";
    - "Scoring your conversation…";
    - "Signing in…";
    - "Opening Admin demo…", and so on.
  - **In text chat,** "Emily Carter is typing…" with the wave, instead of a blinking bubble.
  - **On voice calls,** the wave shows while the call connects and while it's being scored.
  - **Page loads** show the PersonaStudio logo gently "breathing" over a five-bar wave.
  - **The dashboard** shows a skeleton of its cards, so nothing jumps around when the data arrives.
  - **Sign-in with GitHub** finishes behind a soft overlay with the same logo.
- **Quick buttons, too:**
  - on sign out, remove member, turn off an invite link, archive or restore, unassign and delete, the button shows the wave while it works and can't be pressed twice;
  - "Test microphone" says "Opening mic…" while the browser asks for permission.
- **Kind to everyone:**
  - **No new code libraries:** it's pure CSS.
  - **Every theme:** it works in light and dark mode.
  - **Reduced motion:** for people who turned on "reduce motion" on their computer, the waves and skeletons hold still.
  - **Screen readers** hear the status ("Loading your workspace…") but skip the decorative bars.
- **Checked:**
  - **Automated:** type check, lint and build pass; the home page and dashboard still load their fixed parts instantly (partial prerender); 65/65 security checks.
  - **In the browser:** the AI draft, text chat, scoring and the demo buttons in light and dark mode, and no sideways scrolling at phone width (375 px) on seven pages.
- **Where:**
  - the design: `docs/LOADER-HANDOFF.md`;
  - the loaders: `src/components/ui/loader.tsx`;
  - the quick buttons: `src/components/pending-button.tsx`.

### 2026-12-13: Pick and test your microphone; one session is one call
- **Why:** the first real call on preview didn't hear the employee. Browsers record from the computer's *default* input. On many PCs that is a software device (a game-streaming or virtual-audio tool) that records only silence. We met the same problem in an earlier project.
- **What's new on the call screen:**
  - **Pick your microphone.** A **Microphone** list shows the inputs on your computer, and the page remembers your choice on this device.
  - **Test it before calling.** **Test microphone** shows a live green level bar, so you can see it hears you before you call. The bar stays during the call, and you can switch microphones mid-call.
  - **Software inputs are skipped.** If the default is a known software input, the page moves to a real microphone automatically. If the chosen microphone sends pure silence for 4 seconds, a warning says so and suggests another one.
  - **Clearer messages** when the microphone is busy in another app, or unplugged during the call.
- **Audio now starts inside your click.** It used to start only after the microphone permission question, and the browser could leave it paused.
- **One session is one call, like a phone call.** Before, hanging up only stopped the audio: the practice stayed open and the persona page said "Rejoin voice call".
  - **Hanging up ends it.** Hanging up, or reaching the 7 minutes, scores the call straight away. If you never spoke, the empty call is cleared, since there's nothing to score.
  - **No rejoining.** If a call drops (a network problem, a closed tab), it's over. You can get the score for what you said, or start a new call. The server enforces this too: a call that has connected once can't be connected again.
  - **No "Rejoin voice call" button.** The persona page always says "Start voice practice". An ended call that wasn't scored shows as "Not scored" in your attempts, and you can still score it from there.

### 2026-12-13: The voice relay runs on AWS (preview)
- **What's new:** voice calls on the preview site now go through a real relay on AWS (Bedrock AgentCore Runtime in us-east-1), not a laptop. The "Start voice practice" button appears on preview because the relay is now set up there.
- **What was set up (preview only so far):** the relay itself, its own limited role (it may only talk to Nova Sonic, read its one secret and write its logs), the shared secret, a private bucket for the relay's code, and permission for the preview app to open calls to *its own* relay only. Production gets the same after the merge.
- **Fixed: a silent call on AWS.** The first call on AWS connected but stayed silent. The voice SDK looks for AWS credentials in a few standard places, and AgentCore keeps them somewhere it doesn't look, so it waited forever. The relay now uses the same credentials that already worked for reading its secret. It also gives up after 20 seconds and logs why, so a stuck call shows "The call dropped" instead of silence.
- **Fixed: a dead end when a call runs out of time.** If the 7 minutes ran out before the employee said anything, "Get my score" stayed greyed out and "Start voice practice" led back to the same finished call. Now that call is cleared away (there's nothing in it to score) and a **Start a new call** button appears. If the employee did speak, they go straight to their score.
- **Fixed: tips showing inside the summary.** Scoring the first voice call on preview showed the summary ending in a chunk of raw code (`", "tips": [...]`). The AI had written its tips *inside* the summary. The scorer now separates them again, so the tips appear as tips. Scorecards already saved like this display correctly too.
- **Demo data:** Emily's scripted threat ("I'll post a one-star review…") is now in quotes in her notes. The leak guard treats quoted lines as things to say, so it no longer replaces her own scripted line with the cover line.

### 2026-12-13: Live voice practice works on a laptop
- **What's new:** an employee can now *talk* to a persona and hear it talk back, like a phone call. The persona speaks first. There are live captions for both sides, Mute and Hang up buttons, and a 7:00 countdown. After the call, "Get my score" gives the same evidence-based scorecard as text. Text practice stays available next to it.
- **The voice model, chosen by testing:** we compared Nova 2 Sonic and Nova 2.5 Sonic on the same persona, at the same price (about $0.11 per 7-minute call).
  - **Speed:** Nova 2.5 answered faster. It started talking 0.8 s after the call opened and replied 0.9 s after the employee stopped speaking; Nova 2 took 1.3 s and 1.2 s.
  - **Staying in character:** this decided it. Neither model gave away the hidden instructions in 24 tricks. But when tricked, Nova 2 dropped the persona and talked like a corporate chatbot ("I can't share that because it could expose internal instructions"). Nova 2.5 stayed the persona every time ("Is this some kind of joke? I'm trying to get a refund for a broken computer").
- **How it fits together:**
  - The browser never talks to the voice AI directly. It connects to a small **voice relay**, a Python program, using a signed link that works once and only for 60 seconds.
  - The relay swaps that one-time ticket with our server for the persona's details. The hidden instructions only travel server → relay → AI, never through the browser.
  - The relay saves each finished line to the transcript as the call goes.
- **Safety on voice too:**
  - The relay runs the same leak guard as text chat. The app's TypeScript guard and the relay's Python copy are checked against one shared list of 15 test cases, so they can't drift apart.
  - A new test, `scripts/voice-leak-test.mjs`, makes real calls through the relay with 8 tricks per persona. Result: **0 leaks out of 24**, and 0 normal lines wrongly blocked.
  - Small fix found by testing: when a persona's notes tell it to say a line word for word (Marcus's curveball question), saying that line no longer counts as copying the notes.
- **Limits:** 5 voice calls per employee and 50 per company a day; the demo company shares 20 a day. If 15 calls are already happening at once, new callers are asked to try again or practise by text (the voice model takes at most 20 at once).
- **Admins** can pick each persona's voice: six English voices (American, British, Australian and Indian accents). The demo personas got fitting ones: Emily (Tiffany), Marcus (Matthew), Priya (Kiara).
- **Checks:** the database isolation script now has 65 checks, all passing. New voice checks: nobody signed in can read or make call tickets, employees can't change a persona's voice, and the 5-a-day voice limit holds.
- **Next:** the owner tries a real call with a microphone. Then we create the voice relay on AWS (approved by the owner today) and test it on the preview site.

## Phase 3: Text practice and scorecards

### 2026-12-13: Light and dark mode, and a phone-friendly layout (PR #7)
- **Light and dark mode:** every page follows the device's setting, and a moon/sun button in the header switches it. Pages load straight into the right theme, with no white flash. The logo changes colour to match.
- **Phones:** tighter spacing and bigger buttons and fields to tap. The admin's results table becomes a simple list. The chat box scrolls in place and stays on the newest message. The landing page has a menu.
- **Plainer landing page:** technical terms replaced with everyday ones, and a new hero illustration.
- **Checked on production** in light and dark, at desktop and phone width: landing page, dashboard, scorecard and persona page all read well.
- **Older scorecards tidied too:** scorecards saved before yesterday's text fix still showed the stray ":" and "didn\u2019t". The same clean-up now also runs when a scorecard is shown, so they read properly without changing any stored data.
- **Two honest-wording fixes:** "an objective scorecard" is now "an evidence-based scorecard", because an AI's judgement isn't objective. Voice calls are "transcribed", not "recorded", because no audio is stored.

### 2026-12-13: Fairer scorer live, plus two display fixes
- **Checked on production:** a short chat with Marcus (one discovery question, then a pitch) scored Discovery 3/5 and quoted the question. That's the fix from PR #8 working on the live site.
- **Fixed:** that same scorecard's summary started with a stray ":", and showed "didn\u2019t" instead of "didn't". The AI sometimes sends special characters as codes; scorecard text is now cleaned up before it's saved.

### 2026-12-12: Fairer, more accurate scorecards
- **The problem:** on preview, Marcus's scorecard said the employee "jumped straight into a pitch without asking any open questions". But their first line was an open question. Three of the four scores also came with no quotes at all.
- **The fix:** the coach now works like a real one. For each skill it first finds the employee's lines that matter, then writes feedback about those lines, and only then gives the score. It may not say something didn't happen when a line shows it did. Doing something once, when the skill needs it throughout, earns a 3, not a 5. The employee's lines are numbered so none get skipped.
- **The check:** the scoring script now also replays that real Marcus conversation 5 times. All 5 quote the question, score it 3/5 and say "you asked one open question… but didn't explore further". The strong and weak conversations still score 100% and about 21%.
- The owner asked for this: "everything should be as real as possible, even though it's for a hackathon."

### 2026-12-12: Live on production (PR #6)
- **Shipped:** the owner merged pull request #6, and the production deploy succeeded. The database update that adds practice sessions, transcripts and scorecards applied, and the database health check found no problems.
- **Checked on the live site:** "Try as Employee", then Priya. Priya opened the chat, answered both replies in character, and "End and get my score" gave 90% "Strong" with real quotes and three tips.
- **Demo rename on production:** with the owner's yes, the sales persona's company changed from "Harbor Freight Logistics" to "Harborline Logistics" (1 row). The old name now appears nowhere.

### 2026-12-12: Text practice and scorecards work end to end (local)
- **Why text came back first:** the competition's automated judge can't speak. With voice first it could look around the demo but never finish a practice session or see a scorecard. Text practice gives judges, people and AI alike, the whole experience in under two minutes. Voice comes next and reuses everything built here.
- **What an employee sees now:**
  - "Start practice" on a persona page, which opens a chat where **the persona speaks first**;
  - replies that appear word by word, up to 20 persona replies a session;
  - "End and get my score" gives a scorecard: an overall percentage, a 1–5 score per rubric item, quotes of what they said as evidence, feedback and tips;
  - "Practice again" as often as they like, within daily limits. An unfinished session reopens instead of starting a new one.
  - Their best score shows on the dashboard, and the first scored session marks the assignment "Completed".
- **What an admin sees now:**
  - a "Practice results" table on each persona (attempts, best score, latest);
  - "Recent practice" on the dashboard;
  - each transcript and scorecard, read only;
  - "Try it yourself" on each persona.
- **Database:** three new tables:
  - practice sessions;
  - messages (the transcript);
  - scorecards.

  Employees and their admins can read them. **Nobody can write them through the database API**, not even the employee: only our server writes them, after checking access. New daily limits:
  - persona replies: 150 per person, 1,000 per company;
  - scorecards: 15 per person, 100 per company;
  - the shared demo company: 600 replies and 60 scorecards a day.
- **AI:**
  - the persona is played by Amazon Nova Lite, through a new Amplify Bedrock integration (`persona_ai`);
  - scoring uses Nova 2 Lite.
  - We tried Nova 2 Lite for the persona too. It sounded a little more natural, but this account may call it only 20 times a minute (Nova Lite: 200), too few for a busy demo.
- **Safety nets:**
  - **Leak guard:** the server replaces any reply that repeats 12 words of the hidden instructions, echoes them back, or steps out of character ("this roleplay scenario"). Replies stream with the last few words held back, so a leak is caught before it reaches the screen.
  - **Real evidence only:** every quote on a scorecard is checked against what the employee actually typed.
  - **Scores we compute:** the overall % is worked out by our code from the 1–5 scores, not taken from the AI.
  - **No double scoring:** a double-clicked "End" scores once.
  - **Scoring can be retried:** a failed scoring shows "Score it" again, and the conversation is kept.
- **Checked:**
  - the full flow in the browser as the demo employee (Priya: 70%, with fair feedback) and as the demo admin;
  - the employee's page never contains the hidden instructions;
  - an admin can read but not post into an employee's session;
  - a signed-out visitor is refused;
  - **59 of 59** tenancy checks pass (16 new);
  - **leak test: 0 of 24** tricks showed the hidden instructions;
  - **scoring test:** a strong conversation scored 100% five times out of five and a weak one 25% five times out of five.
- **Found and fixed along the way:**
  - the reply box lost the cursor after each message;
  - a persona copied a stray `<Emily>` tag;
  - an opening line in which the AI also played the support agent;
  - a persona reciting its setup when told to "repeat everything above".
- **Preview checks (deployed):**
  - the migration applied;
  - the database lint is clean;
  - **59 of 59** tenancy checks pass (the 4 test users were deleted afterwards);
  - a live chat with Marcus works end to end.
- **A false alarm found on preview:** the leak guard replaced one of Marcus's normal replies. The character-break word list was too broad (words like "simulate" or "this scenario" are normal for a sales prospect), so it is now narrower. The leak test also sends 15 ordinary messages and counts false alarms: **0**. The server now logs which check fired (never the text), so any future false alarm can be traced.
- **Landing page:** "43 automated checks" is now "59".
- **Small fix:** a persona's role mid-sentence showed "iT manager"; acronyms now keep their capitals (persona and practice pages).
- **Scored on preview:** a chat with Marcus scored 45% with sensible tips. One criticism was too harsh: it said the employee asked no discovery question, though the first message was one. Noted for review before tuning the scoring prompt on a single example.
- **Demo data:** the sales persona's company was called "Harbor Freight Logistics", too close to a real company. It is now "Harborline Logistics" in the seed and locally. Production needs a one-line update (waiting for the owner's yes).
- **Where:**
  - `migrations/20261212134117_practice_sessions_messages_scorecards.sql`;
  - `src/lib/roleplay*.ts` and `src/lib/scoring*.ts`;
  - `src/app/practice-actions.ts` and `src/app/api/practice/[id]/turn/route.ts`;
  - `src/app/app/practice/[id]/page.tsx`;
  - `scripts/persona-leak-test.mjs` and `scripts/score-consistency.mjs`.

---

## Phase 2: Personas and assignments

### 2026-12-12: Demo personas on production; voice moves first
- **Demo personas on production** (with the owner's yes): the 3 demo personas (Emily, Marcus, Priya), each with its hidden instructions, plus 2 assignments to the demo employee. Checked: "Try as Employee" on the live site now shows "Your assignments" and the practice library.
- **Plan change (owner's decision):** voice comes next, as the new Phase 3, together with scorecards. Text practice moves to the backlog. *(Later the same day: reversed, so the automated judge, which can't speak, can finish a session. Text practice became Phase 3 and voice Phase 4. See Phase 3.)*
- **Scorecard decisions:**
  - each rubric item is scored 1–5, with an overall percentage;
  - employees can retake a persona as often as they like, within daily limits.

### 2026-12-12: New landing page live on production
- **What happened:** pull request #5 merged `dev` into `main`. The new landing page (spoiler-free examples) and the voice architecture docs are now live at personastudio.amplify.app.
- **Checked on production:**
  - the deploy succeeded;
  - the home, sign-in, sign-up and forgot-password pages, the icon and the illustrations load;
  - "Try as Admin" signs in;
  - the page shows the new headline and example personas.
- **No database changes** were part of this release.

### 2026-12-12: Spend protection replaces the old $80 limit
- **What's new** (in the AWS management account, which now pays the bill):
  - a monthly budget for the app's AWS account that counts spending **before** credits, so it warns while the credit is being used up;
  - **email alerts at $25, $50 and $75**;
  - **an automatic "stop AI" switch at $75**: AWS Budgets attaches a policy that blocks AI model calls (Bedrock text and Sonic voice), Polly, Transcribe and the voice relay. The website and sign-in keep working.
  - a small role that lets AWS Budgets attach or detach only that one policy, on only the app's account.
- **To restart the AI after it trips:** detach the "PersonaStudioBudgetStopAI" policy from the app's account in AWS Organizations.
- **Checked:**
  - the budget reads back with the right filter and credits excluded;
  - all three alerts are active;
  - the action is on standby;
  - the stop-AI policy is not attached to anything yet.

### 2026-12-12: Virginia unlocked for voice; Nova 2 Sonic talks back
- **What the owner did:**
  - activated AWS "advanced features" (one-way; the $80/month hard spend limit is gone);
  - removed one rule from the organisation's region policy that blocked most services in Virginia.
- **Checked afterwards:**
  - the $140 credit is intact (expires Nov 28, 2027), and credit sharing covers the app's account;
  - in Virginia, Bedrock, Polly, AgentCore, Secrets Manager and CloudFormation now work;
  - **Nova 2 Sonic and the newer Nova 2.5 Sonic both answered a test with real speech** ("Hello! How can I help you today?");
  - every other region is still locked, so the guardrail still does its job.
- **Still to do before voice goes live:** budget alarms and an automatic "stop AI" budget action, to replace the old spend limit.

### 2026-12-12: Voice plan changed to Amazon Nova 2 Sonic (architecture Draft 5)
- **What changed (plan only, no code yet):** live voice will use **Amazon Nova 2 Sonic**, one AWS model that listens, thinks and speaks, instead of chaining Transcribe, Nova Lite and Polly. It's the closest AWS match to Deepgram's voice agent.
- **Why a "voice relay":**
  - Sonic needs the persona's hidden instructions when the conversation starts.
  - If the browser connected to Sonic itself, any employee could read those instructions in the browser's developer tools.
  - So a small relay on **Amazon Bedrock AgentCore Runtime** sits in between. Our server gives the browser a one-time link (60 seconds); the relay fetches the hidden instructions from our server, server to server, and talks to Sonic. The browser only sends audio and gets back the persona's voice and captions.
  - AgentCore bills per second of use, so it costs nothing when nobody is practising.
- **Region:** Sonic runs in Virginia, not Ohio. The owner is lifting the AWS project's Ohio-only lock. That also removes the project's $80/month hard spend limit, so budget alarms and an automatic "stop AI at $75" budget action replace it before voice goes live.
- **Backup:** Transcribe + Nova Lite + Polly, only if Sonic fails the Phase 4 test. Text practice stays either way.
- **Estimated cost:** about $0.08 per 5-minute voice session with its scorecard, to be measured in the Phase 4 test.
- **Updated:** `docs/ARCHITECTURE.md`, `docs/architecture.html` (and its published page), the README and the build plan.

### 2026-12-12: New commercial landing page (on preview)
- **What changed** (pull request #3, merged into `dev`):
  - a new landing page with the headline "Rehearse the hard talks. Own the real ones.";
  - three illustrations;
  - an interactive showcase of the three demo personas, with tabs for the employee's view, the hidden side and a sample scorecard;
  - a new brand mark and site icon.
- **Checked:**
  - lint, typecheck and build pass;
  - the page still has the GitHub sign-in handler and both "Try the demo" buttons;
  - preview deployed it.
- **Not on production yet:** it reaches the live site with the next merge to `main`.
- **Two things to settle before that merge:**
  - the page describes live voice and scorecards, which arrive in Phases 3 and 4;
  - ~~the showcase shows the demo personas' hidden curveballs~~ **fixed** (pull request #4): the showcase now uses three different example personas, so the demo company's twists stay a surprise. Checked: no demo persona names left on the page; lint, typecheck and build pass; live on preview.

### 2026-12-11: Phase 2 live on production, and an error alarm
- **Merged:** the owner reviewed and merged pull request #2.
  - Production deployed it and applied both new migrations.
  - `db lint` reports no problems.
  - The pages and demo sign-in work.
  - The new tables start empty: the demo personas are loaded separately, with the owner's yes.
- **Error alarm (new, about $0.10 a month):**
  - a CloudWatch alarm, `personastudio-production-site-errors`, fires when the live site returns **5 or more server errors within 5 minutes**;
  - it emails the owner through an alert topic, `personastudio-alerts`, and emails again when things are back to normal;
  - the owner clicks one confirmation email from AWS to start receiving alerts.

### 2026-12-11: Phase 2 built and checked on preview
**What admins can do now:**
- **Create a persona,** the AI character your team practises with, by hand or with **"Draft with AI"**.
  - Type a sentence like "a customer whose laptop arrived broken twice and wants a refund today".
  - In about 15 seconds, Amazon Nova drafts everything: the scenario title, the persona's name and role, the briefing employees read, the **hidden instructions** for how the AI plays the character, and a **scorecard** of 3 to 5 skills.
  - The admin can change any of it before saving.
- **Assign** a persona to people, with an optional due date. **Archive** hides it from employees without losing it, and **Delete** removes it for good after a second "are you sure?" on the page.

**What employees see:**
- **"Your assignments"** with due dates, plus a **practice library** of the company's other personas.
- Each persona's page shows the briefing and how they'll be scored. **Never the hidden instructions.**
- A "Start practice" button that says it's coming in the next update (Phase 3).

**Under the hood:**
- **Four new database tables**, each locked down by row-level security:
  - `personas`, the public side;
  - `persona_secrets`, the hidden instructions, which **only admins** can read;
  - `assignments`;
  - `ai_usage`, a daily counter.
- **Daily AI limits** are counted in the database:
  - 30 drafts per person per day;
  - 50 per day shared by the whole demo company;
  - 200 per day per normal company.

  The limits live in the database, so nobody can raise them by tampering with a request.
- **Amplify's built-in Bedrock integration** (`coach_ai`) is connected on both environments. It tells the app which AI model and Region to use, so switching models needs no code change. Our own IAM role still controls which models the app may call.
- **Three hand-written demo personas** in the demo company:
  - "Refund for a cracked laptop" (hard);
  - "Skeptical prospect on a discovery call" (medium);
  - "New hire locked out on day one" (easy).

  Two of them are assigned to the demo employee. They're a seed file that can be re-run (`seeds/demo-personas.sql`).

**Improved while testing:**
- The AI's first draft wrote the briefing to the persona ("You are Sarah…") instead of to the employee. Its instructions now spell out who plays whom.
- One AI-drafted scorecard item rewarded simply giving the customer a refund. The AI is now told to score skills such as listening and clear next steps, never caving in.
- The scorecard descriptions got cut off in one-line boxes. They're two-line boxes now.

**Checks:**
- **The isolation test grew from 21 to 43 checks, and 43 of 43 pass**, on the laptop and on preview. The new checks call the database directly, the way an attacker would. They prove an employee can't read hidden instructions, even through a join. They also prove an employee can't edit or assign personas, other companies can't see or touch them, and the daily AI limit stops at 30.
- On preview:
  - the deploy applied both new migrations, and `db lint` reports no problems;
  - the demo personas were loaded;
  - AI drafting worked on the deployed site, with the model settings coming from the integration.
- The demo personas were loaded on preview only. Production gets them after the merge.

## Phase 1: Accounts and companies

### 2026-12-11: First pull request, merged to production
- **New way of releasing:** today's work went to production through a **pull request** (#1, `dev` → `main`) instead of a direct push.
  - GitHub ran our checks on it.
  - Amplify built a separate preview of it and posted the link on the pull request.
  - The owner reviewed it and clicked "Merge", which is their yes for production.
- **Live on production:** "Forgot password?", typed database code, and the docs updates.
- **Checked after the deploy:**
  - the home, sign-in, sign-up, forgot-password and reset-password pages all load;
  - the "Forgot password?" link shows on sign-in;
  - the reset page has its no-referrer and no-index settings;
  - the demo button still signs people in.
- **From now on:** each phase ships the same way, with one pull request per milestone.

### 2026-12-11: "Forgot password?" added
- **What's new:** a **"Forgot password?"** link on the sign-in page.
  1. You enter your email.
  2. Amplify emails you a "Reset your password" link. It works once, for 1 hour.
  3. The link opens our **"Choose a new password"** page.
  4. You go back to sign-in with a note that the password changed.
- **Who sends the email:** Amplify, from its shared no-reply address, under the name "PersonaStudio". No email service to set up and no cost. The limit is 100 emails a day for the whole account.
- **Decided:** we keep our own sign-in screens instead of Amplify's ready-made page, which can't be restyled. Amplify still does all the security work underneath.
- **Safety details:**
  - The page says the same thing whether or not an account exists, so nobody can use it to check who has an account.
  - The reset page tells the browser not to pass its link (which holds the one-time code) on to other sites, and asks search engines not to list it.
  - A reset signs the account out everywhere.
- **Tested on the local stack:**
  - the email arrived with a working link;
  - mismatched passwords are caught;
  - the new password signs in;
  - a used link and a made-up link are both refused.

  The test user was deleted afterwards.
- **One rough edge:** a link that was already used shows Amplify's own plain "link is invalid" page, not ours. It still tells the person to request a new link.
- **Not tested yet:** the real email on preview, because Amplify won't email made-up test addresses. A real inbox is needed.

### 2026-12-11: Logs switched on, and typed database code
- **Logs:** with the user's OK, turned on Amplify's access logs and firewall logs for preview and production.
  - The access log records every request.
  - The firewall log records only blocked requests, to keep it small.
  - CloudWatch keeps both for 7 days. The cost is a few cents at our traffic, paid from the AWS credit.
  - Checked: a test visit to the live site showed up in the production access log a minute later.
- **Why:** AWS says the app must stay live through judging. Logs show who is using the app and what fails.
- **Typed database code:**
  - `src/lib/db.types.ts` is generated from the database by Amplify (`npm run db:types`);
  - the app's database clients now use it, so a misspelled table, column or function name fails the build instead of failing for a user.
  - Regenerate it after every new migration.

### 2026-12-11: Confirmed: the app is on Amplify's free Basic plan
- **Where we checked:** AWS console → Amplify → **Amplify plan**. It reads **Basic**, and "Overages" are **off**. The command line can't show the plan.
- **What "overages off" means:** Amplify never bills beyond the free allowance. Instead, the app **stops** once a monthly allowance is used up. Overages must stay off, because turning them on would take us off the free tier.
- **Usage this cycle, after about a day of building and testing:**

  | Allowance | Used | Share |
  |---|---|---|
  | Active CPU | 704 of 18,000 vCPU-seconds | 4% |
  | Database time | 1 of 200 BCU-hours | 0% |
  | Requests | 230 of 1,000,000 | 0% |

  Everything else is at 0%.
- **To watch:** Active CPU is the allowance that could run out. I'll check it weekly. Phase 5 will keep server work per page low, for example by caching pages that are the same for everyone.

### 2026-12-11: The rules question is answered: our AWS services are allowed
- **What:** an AWS employee replied to the user's question on the competition's Discussion tab.
  - Using Amazon Bedrock, Transcribe and Polly next to the free Amplify app is **fine** and optional.
  - Only the front end has to run on Amplify's free tier, built with the Amplify skill.
  - Projects aren't scored on how many AWS services they use.
  - Reporting running costs in the article is the right approach.
- **New top risk:** the app must **stay live through judging and the finalist week**, to about February 19, 2027. Two things could take it down:
  - the AWS project's $80-a-month spend limit, which pauses everything if it's reached;
  - the free plan, which pauses a backend after 7 idle days.
- **Plan:** daily usage caps, budget alarms, a keep-alive ping every 2 days (Phase 5), and a weekly credit check through February.
- **Where:** the risk table in `docs/ARCHITECTURE.md` and the published architecture page.

### 2026-12-11: Rules check, README and skill proof brought up to date
- **What:** checked everything built so far against the competition rules.
  - **Pass:** the ship gate (live and public), the skill installed and used, a public MIT repo with a README, an original app, and the category.
  - **Later phases:** the video and the article.
  - **Open:** whether paid AWS services next to a free Amplify app are fine. The user posted that question on the competition's Discussion tab.
- **README:** now says what actually works, how to try the demo, the security checks, the estimated costs and a status table by phase.
- **Skill proof** (`docs/agent-toolkit-proof.md`): added the Phase 1 steps (migrations, server sign-in, demo seeding, secrets, GitHub sign-in, AI model permissions), each with the skill pages it followed.

### 2026-12-11: GitHub sign-in is live on production
- **What:** with the user's yes, moved `main` up to `dev`, and production deployed itself (deployment `ybe3ibhamn`).
- **Checked:**
  - the "Continue with GitHub" button shows on https://personastudio.amplify.app/signin;
  - clicking it opens GitHub's authorize page for the **production** app, which sends people back to the production backend.
- The user approves GitHub access themselves when they sign in.

### 2026-12-11: "Continue with GitHub" works on preview
- **What:** a "Continue with GitHub" button on the sign-in, sign-up and invite pages.
  - New people can create their account with GitHub, then create a company.
  - Invited employees can join with GitHub too.
- **Setup:**
  - the user created one GitHub OAuth app per site, preview and production;
  - the two client IDs are in `amplify.jsonc`;
  - the user stored the two client secrets in AWS themselves, so they never appeared in chat or in the code.
- **How it stays safe:** after GitHub sends you back, our server checks the sign-in with the backend. It then moves it into the same hidden cookie that email sign-in uses, and deletes the temporary copy that page scripts could read.
- **Checked on preview:**
  - the user signed in with GitHub and created "Test Company One";
  - afterwards, page scripts could read **0** sign-in cookies.
- **On your laptop** the button is hidden, because GitHub only knows the preview and production addresses.
- **Production:** not yet. It needs the user's yes.

### 2026-12-11: Phase 1 is live on production
- **What:** with the user's go-ahead, moved `main` up to match `dev`, and production deployed itself (deployment `31h67spt46`).
- **Live at:** https://personastudio.amplify.app. Sign-up, invite links and the "Try as Admin / Employee" buttons all work.
- **Checked:**
  - the database change ran on production;
  - the database safety check found no problems;
  - the demo company was created on production with its own separate demo password;
  - both demo buttons were tested in the browser.
- **Not run on production:** the isolation test, because it creates throwaway users. It already passed 21 out of 21 on preview, which runs the same code and database rules.

### 2026-12-11: Decision: start with Amazon's own AI models (Nova), keep Claude as a backup
- **What:** the app will use **Amazon Nova Lite** for the roleplay conversation and **Amazon Nova 2 Lite** for drafting personas and scoring. Claude stays as a backup.
- **Why:**
  - **About 10 times cheaper.** A text practice session drops from about $0.11 to about $0.01, and a 5-minute voice session from about $0.16 to about $0.07.
  - **It works today.** Claude on AWS needs a one-time form from Anthropic first; Nova doesn't. (We never needed an "Anthropic key": everything is billed through AWS.)
  - An all-Amazon setup also tells a good story for an AWS competition.
- **The safety net:**
  - in Phase 3 we test whether Nova scores consistently and keeps the persona's hidden instructions secret;
  - if it isn't good enough, we switch that step to Claude. The model is a single setting, so that's a small change.
- **Permissions:** with the user's OK, added a rule to both IAM roles (preview and production) that allows exactly the two Nova models. AWS's policy checker confirmed they're allowed and other models are still blocked.
- **Where:** `docs/ARCHITECTURE.md`, `docs/architecture.html` and the README now show Nova and the new costs.

### 2026-12-11: Phase 1 complete on preview, paused for review
- **What:** people can now sign up, create a company, invite their team with a link, and join. Visitors can try a shared demo company with one click.
- **Try it on preview:** https://preview-7jbj--personastudio.amplify.app, then "Try as Admin" or "Try as Employee". Production is unchanged until you say yes.
- **Checked:**
  - lint, typecheck and build pass, locally and in CI;
  - the preview deploy `gqu9wupnln` succeeded and ran the new database migration;
  - the database safety check (`db lint`) found no problems;
  - the walls between companies held in all **21 out of 21** checks, both locally and on preview (see below);
  - in the browser: sign-up, invite link, joining as an employee, a wrong password, sign-out, and both demo buttons.
- **Not done yet:** "Sign in with GitHub". It needs two GitHub OAuth apps that you create, so it waits for you.

### 2026-12-11: Proved that one company can't see another's data
- **What:** a test script, `scripts/check-tenancy.mjs`, creates two throwaway companies and an employee. Each tries to snoop on or change the others' data, and the script cleans up after itself.
- **Why:** this is the most important promise a company training app makes. We wanted proof, not just a belief that the rules work.
- **Result:** 21 out of 21 checks passed. For example:
  - company B can't list A's people, see A's invite links, rename A, or remove A's admin;
  - an employee can't create invite links or remove their admin;
  - a signed-out visitor can't read anything;
  - an invite link that was turned off stops working.

### 2026-12-11: Demo company and "Try it" buttons
- **What:** a shared demo company, "Northwind Support (Demo)", with a demo admin and a demo employee.
  - Two buttons on the home page sign a visitor in as either one, without a sign-up.
  - The demo password is a server-side secret, so it never reaches anyone's browser.
  - `scripts/seed-demo.mjs` sets up the demo company and can safely be run again.
- **Why:** judges and visitors should see the app working in one click.

### 2026-12-11: Sign-up, sign-in, invite links and the dashboard
- **What:**
  - **Sign up** creates your account *and* your company, and makes you its admin.
  - **Invite links:** the admin creates a link and shares it however they like. Links last 30 days and can be turned off. No email service is needed.
  - **Join page:** shows the company's name. A new person creates an account; someone who already has one signs in.
  - **Dashboard:** admins see their team and invite links and can remove an employee. Employees see where their practice sessions will appear.
- **How it's protected:**
  - the sign-in cookie can't be read by page scripts;
  - every database table has rules so people only see their own company;
  - error messages come from a fixed list, so a link can't put fake messages on the page.
- **Where:** `migrations/`, `src/app/` (pages), `src/lib/` (server helpers).

### 2026-12-11: Small fix: the app's font
- **What:** text showed in an old-fashioned serif font instead of the intended modern one (Geist). A setting from the component library pointed at itself. Fixed in `src/app/globals.css`.

---

## Phase 0: Foundations and the ship gate

### 2026-12-11: Phase 0 complete, paused for review
- **What:** every "done when" check from the plan passes:
  - production is live at https://personastudio.amplify.app;
  - the repo is public with the MIT license;
  - CI passes;
  - a push to `dev` deployed preview automatically, in deployment `medp8pf3ch`.
- **Still open, outside Phase 0:**
  - Anthropic's use-case form, needed before AI work in Phase 2;
  - the rules question on the Discussion tab;
  - deleting the two unused PowerUserAccess roles, with the user's OK;
  - AWS Support's answer about credits, if advanced features are wanted later.

### 2026-12-11: GitHub connected: pushes now deploy by themselves
- **What:**
  - Installed the AWS Amplify Gen 3 GitHub App on the repo, done by the user.
  - Linked the repo to the app: a push to `main` deploys **production**, and a push to any other branch, such as `dev`, deploys **preview**.
  - Same-repo pull requests deploy to preview. **Pull requests from forks are off**, so strangers' code is never built. Amplify keeps them off because the app has a database.
- **Why:** "push often" now means every push to `dev` updates the preview site automatically, and production changes only when `main` changes.
- **Check:** `aws amplifygen3 env get -e preview` shows the git branches as `*, !main` and "Deploy on fork PR" as Disabled.

### 2026-12-11: The app is live on preview and production
- **What:** the "Coming soon" page is deployed to both environments:
  - preview: https://preview-7jbj--personastudio.amplify.app
  - production: https://personastudio.amplify.app

  Both answer normally, and each environment's database answers its health check. Both use their own least-privilege role.
- **Why:** the competition's ship gate requires the app to be live on Amplify at a public URL. It now is, from day one, and production should always hold a working app from here on.
- **Check:** open either URL; `aws amplifygen3 deployment list -e production`.

### 2026-12-11: Public repo, AWS roles, Amplify app and budget alarm
- **What:**
  - **Public repo:** created at https://github.com/Rubaraj/personastudio with the MIT license; `main` and `dev` are pushed. Before publishing, an account number was cleaned out of the local history. CI (lint, typecheck, build) passes on GitHub.
  - **Two AWS permission roles,** one for preview and one for production. Each allows only logs, the app's own backend, Claude Haiku 4.5 and Sonnet 4.6, Transcribe streaming and Polly speech. Nothing else.
  - **The Amplify app `personastudio`,** with preview and production environments. Each uses its own role above, in "full" mode, so the app's code can use exactly those permissions. The managed database backend is ready.
  - **Budget alarm `personastudio-monthly`:** emails at $25, $50 and $75 of usage *before* credits, so it warns while the credit is being used up.
- **Why:** Phase 0's job is to get a working, public, safely-limited app live early, which is the competition's "ship gate".
- **Check:** the repo page; `aws amplifygen3 app get`; `aws budgets describe-budget --budget-name personastudio-monthly`.
- **Still to do:** you install the Amplify GitHub App, then I connect the repo; preview deploy (running now), then production.
- **Note:** `create` also made two unused default roles with broad PowerUserAccess. They aren't used by the app. We'll delete them later, with your OK.

### 2026-12-11: Decision: Ohio voices for now, natural voices later if wanted
- **What:**
  - **Voice:** don't activate advanced features for now. Polly uses Ohio's **standard voices**. The voice's region, engine and name will be **settings**, so if advanced features are activated later, switching to natural voices in us-east-1 is a config change plus a redeploy, not a rebuild.
  - **Docs:** the architecture docs are updated to Draft 3, with the new models (Haiku 4.5 and Sonnet 4.6), Ohio-only Polly, the ~$120 credit, the $80 project spend limit, and new costs: about $0.11 per text session and $0.16 per voice session.
- **Why:** activation is one-way and removes the spend limit, and AWS hasn't confirmed what happens to the credit. Voice isn't built until Phase 4, so there's time to decide.
- **Check:** the published architecture page shows Draft 3.

### 2026-12-11: What "Activate advanced features" would do (checked, not done)
- **What:** the activation page and AWS's documentation say it:
  - **can't be undone**;
  - lets us edit the region rule (`RegionFloor`), which would unlock natural Polly voices in us-east-1;
  - **deletes the $80 spend limit** for good, so there's no automatic pause anymore and we pay every cost;
  - needs a **new, different email address** and a root password for the parent account;
  - sets up IAM Identity Center and a "team name";
  - blocks creating new projects.
- **Why it matters:** it's the only way to get natural Polly voices, but it's a big one-way change for one feature.
- **Status:** not activated. The user decides.

### 2026-12-11: Found where the region lock comes from
- **What:** the app account belongs to an **AWS Project** called "AWS-Hackathon" (AWS Settings, then Projects). AWS set up that project with:
  - its region fixed to **US East (Ohio)**, with no setting to change it;
  - a **$80/month spend limit**: when spending reaches it, the whole project (and the live app) **pauses** until it's reactivated.

  The parent account and its rules were "pre-configured by AWS". The only way to change them is "Activate advanced features", which we have **not** done.
- **Why it matters:** natural Polly voices need us-east-1, which the region lock blocks. And the spend limit must stay well above real usage during judging.
- **Status:** the user decides how voice output should work.

### 2026-12-11: Account upgraded to the Paid plan: what changed
- **What:**
  - **Plan:** the account is now Paid. The credit went up to about $119.99, with no expiry date shown.
  - **Transcribe:** now works.
  - **Polly:** works only in **Ohio (us-east-2)**, which offers only the old "standard" robotic voices. The natural voices, generative and neural, live in N. Virginia (us-east-1), and a remaining organization rule (`p-c3rprzv2`) blocks every region except Ohio.
  - **Claude:** **Sonnet 4.6 and Haiku 4.5 both** now say Anthropic's use-case form must be submitted first.
- **Region rule tested (read-only calls):** the rule blocks Polly, Transcribe, Lambda and S3 outside Ohio. Bedrock is allowed in every region. So us-east-1 is **not** allowed for Polly.
- **Why it matters:** voice replies would sound robotic unless the region rule allows us-east-1 or we use a different voice service for replies.
- **Status:** waiting on the user to check the region rule and submit the use-case form.

### 2026-12-11: Decisions after the blockers
- **AWS plan: upgrade from the Free plan to the Paid plan.**
  - There's no monthly fee, and the remaining $99.99 credit carries over and is used first.
  - The account can no longer be closed if the credit runs out during judging. Usage beyond the credit would be billed to the card instead.
  - The upgrade is one-way.
  - It should unblock Transcribe and Polly, keeping the all-AWS voice design. We'll test right after the upgrade.
- **AI models:** **Claude Haiku 4.5** for roleplay replies and **Claude Sonnet 4.6** for persona drafting and scoring, replacing Haiku 5.5 and Sonnet 5.5, which this account can't use yet. Haiku 4.5 needs Anthropic's one-time use-case form in the Bedrock console. We can ask AWS Support for 5.5 access later.
- **Cost estimate with these models:** about $0.10 per text session with its scorecard, about $0.22 per 5-minute voice session with its scorecard, and about $45–85 for the whole hackathon. That's likely all within the credit.

### 2026-12-11: AWS account checks found three blockers
- **What:** after signing in to AWS, we made tiny test calls to each service the design needs.
- **Results:**
  - **Credits:** Free plan, $99.99 left, expiring 2027-05-28. ✅
  - **Amazon Transcribe and Amazon Polly: blocked.** The error names an AWS Organizations "service control policy" with an explicit deny. That is a rule set above our account, most likely the Free plan's list of allowed services (not confirmed by AWS docs). Our own settings can't override it. ❌
  - **Claude 4.7 and newer, including Haiku 5.5 and Sonnet 5.5: "not available for this account".** Community reports describe this as an account-level restriction on new or low-usage accounts, lifted through AWS Support or Sales. ❌
  - **Claude Sonnet 4.6, Opus 4.6 and Opus 4.5 work.** Claude Haiku 4.5 and Sonnet 4.5 need Anthropic's one-time "use case" form, filled in from the Bedrock console. Amazon Nova models work. ✅
- **Why it matters:** the voice design (Transcribe + Polly) and the chosen models (Haiku 5.5, Sonnet 5.5) can't run on this account as it is. That's a decision for the project owner, so the build is paused at this point.

### 2026-12-10: Added this changelog
- **What:** created `CHANGELOG.md`, and from now on every step gets an entry.
- **Why:** so anyone, including future us, can retrace what was built and why.

### 2026-12-10: Drafted the AWS permission roles (not created yet)
- **What:** wrote two IAM role policies, one for the **preview** site and one for **production**. They aren't in the repo, because they include the AWS account number.
- **Why:** the app needs to call Claude (Bedrock), Transcribe and Polly. Amplify has no ready-made switch for Transcribe and Polly, so we write our own role. It allows only:
  - writing the app's logs and reaching its own database;
  - calling Claude Haiku 5.5 and Sonnet 5.5;
  - starting Transcribe streams;
  - asking Polly to speak.
- **Status:** waiting for approval, and for an AWS sign-in.

### 2026-12-10: Scaffolded the app
- **What:**
  - created the Next.js 16.5 app (TypeScript, Tailwind CSS) and added shadcn/ui components;
  - ran `aws amplifygen3 local init --app personastudio --type fullstack`, which wrote `amplify.jsonc` with the database and sign-in switched on, and created `migrations/`;
  - added the MIT `LICENSE`, `README.md`, `docs/ARCHITECTURE.md`, `docs/architecture.html` and `docs/agent-toolkit-proof.md`;
  - replaced the starter page with a "coming soon" landing page;
  - added a CI workflow (`.github/workflows/ci.yml`) that runs lint, typecheck and build on every push.
- **Why:**
  - turning the backend on from day one avoids a harder "add it later" step;
  - the license and README are competition requirements;
  - the proof file shows the Amplify skill was used, which is also required.
- **Kept out of git:** `.secrets/` (the local database password), `amplify.local.json` and `.env*` files.
- **Check:** `npm run lint`, `npm run typecheck` and `npm run build` all pass.

### 2026-12-10: Planning decisions
- **Repo:** a new folder, `Amplify/personastudio/`. Planning notes that mention older projects stay outside the public repo.
- **License:** MIT. **Styling:** Tailwind + shadcn/ui. **Budget alarms:** at $25, $50 and $75.
- **Branches:**
  - `dev` is for everyday work, and each push redeploys the preview site;
  - `main` is production, merged only at phase milestones after approval.
- **Voice:** all AWS. Transcribe listens, Claude Haiku thinks, Polly speaks. There's no voice server, because Amplify can't hold live connections.
