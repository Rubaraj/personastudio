# PersonaStudio: the build story

A running story of building PersonaStudio, kept side by side with [`CHANGELOG.md`](../CHANGELOG.md). The changelog records *what changed*. This file records *what's worth telling*: the problem, the decisions, the hurdles, the "aha" moments, the numbers and the tips.

It feeds two pieces of writing, both drafted at the bottom and updated as we go:
1. **A LinkedIn article** about the build.
2. **The AWS "Amplify Your Ideas" submission:** the project description, plus the Builder Center article (500+ words) the rules ask for.

---

## The one-line pitch

**PersonaStudio lets a company turn any training topic into an AI persona that employees can practice with, by voice or text, and get a scorecard after every session.**

## The problem (why this exists)

- The conversations people dread most are hard to practice: an upset customer, a skeptical buyer, a tough performance review.
- Traditional roleplay needs a trainer or a colleague's time, feels awkward, and rarely comes with consistent feedback.
- Teams train new hires on these conversations again and again, by hand.

**PersonaStudio's answer:**
- An admin describes the situation, and AI drafts a persona, a scenario and a scoring rubric.
- Employees practice as often as they like, privately.
- Every session ends with a scorecard that quotes what they actually said.

**Who it's for:** customer support, sales and HR teams, and anyone who onboards people into conversations that matter. It's in the *Commercial Potential* category.

---

## Story beats, phase by phase

### Phase 0: Foundations (Dec 10–11, 2026)

**The goal:** get a real, public app live on day one, before writing any features. The competition only counts apps that are live on AWS Amplify, so shipping comes first.

**What happened:**
- **Architecture first:**
  - Amplify Gen 3 runs the whole app: pages, API routes, a managed Postgres database and built-in sign-in, all serverless.
  - Claude on Amazon Bedrock does the thinking.
  - Amazon Transcribe listens and Amazon Polly speaks.
- **The first constraint shaped the design:** Amplify can't hold a WebSocket, but live voice needs one.
  - *Aha:* don't route the audio through our server at all. The server hands the browser a short-lived signed link, and the browser streams the microphone **directly to Amazon Transcribe**. No voice server and no idle cost.
- **Then reality hit: the new AWS account.** Three surprises, one after another:
  1. **On the AWS account's Free plan, Transcribe and Polly were blocked outright.** Upgrading the *account* to the Paid plan fixed it. (That's the AWS account's plan. Amplify itself stayed on its free Basic plan, as the rules require.) There's no monthly fee, the sign-up credit carried over (and went *up* to about $120), and only usage beyond the credit is billed.
  2. **The account turned out to be an AWS "Project"** (AWS's newer beginner-friendly setup), **locked to one region, Ohio.** Polly's natural-sounding voices only exist in N. Virginia, so they're blocked.
     - Unlocking it means "activating advanced features", which can't be undone and removes the spend limit.
     - *Decision:* ship with Ohio's standard voices for now, and keep the voice region, engine and name as **settings**, so switching to natural voices later is a config change, not a rebuild.
  3. **The newest Claude models weren't available to a brand-new account.**
     - *Decision:* Claude **Haiku 4.5** for fast roleplay replies and **Claude Sonnet 4.6** for drafting and scoring.
     - Both need Anthropic's one-time use-case form in Bedrock.
- **Security from the start, before any features:**
  - **One least-privilege IAM role per environment,** written *before* the Amplify app existed. Each allows logs, the app's own database, two Claude models, Transcribe and Polly. Nothing else. There are no API keys anywhere in the code.
  - **Pull requests from forks are never built,** so a stranger's code can't run with the app's permissions.
  - **A budget alarm at $25, $50 and $75.** It counts usage *before* credits, so it warns while the credit is being used up rather than staying silent.
- **Shipped:**
  - production at https://personastudio.amplify.app and a separate preview site, each with its own database;
  - a public GitHub repo (MIT license) with CI;
  - every push to `dev` redeploys preview automatically.

  Each deploy took **under a minute**.

**Numbers so far:**
- 2 days from idea to a live public URL.
- 0 servers to run.
- ~53 seconds per deploy.
- Estimated **$0.11 per text practice session** and **$0.16 per 5-minute voice session**, including the scorecard.
- The ~$120 credit covers roughly **750 sessions**.

### Phase 1: Accounts and companies (Dec 11, 2026)

**The goal:** many companies share one app, so each must be walled off from the others. Visitors should also be able to see the app working without signing up.

**What happened:**
- **Companies, roles and invite links:**
  - signing up creates your company and makes you its admin;
  - employees join only through an invite link the admin shares. Links expire after 30 days and can be turned off;
  - no email service is needed.
- **The walls live in the database, not in the page code.** Every table has row-level security: Postgres itself checks that a row belongs to *your* company before showing or changing it. Even a bug in a page can't leak another company's data.
- **Proving it instead of hoping.** A test script creates two throwaway companies and an employee, then tries 21 ways to cross the walls: reading another company's team, stealing invite links, renaming the other company, an employee giving themselves admin powers, a signed-out visitor reading data.
  - **21 out of 21 blocked**, on the laptop and again on the live preview site.
  - The script deletes its own test accounts afterwards.
- **One-click demo:** "Try as Admin" and "Try as Employee" sign you into a shared demo company. Its password is a server-side secret, so it never reaches a browser.
- **Small details that matter:**
  - the sign-in cookie is hidden from page scripts;
  - on-screen notices come from a fixed list, so nobody can craft a link that shows a fake message on the site.

**Numbers so far:**
- 3 tables, 5 database functions, 7 access rules.
- 21 out of 21 isolation checks passed.
- About a minute per deploy, with the database change applied as part of it. Phase 1 went live on production the same day.

**Sign in with GitHub, without weakening security.**
- Signing in through GitHub has to bounce through GitHub and back. The SDK's easy path would leave the session in storage that page scripts can read.
- So our server finishes the job: it checks the sign-in with the backend, moves it into the same HTTP-only cookie email sign-in uses, and deletes the readable copy. Result: **0** sign-in cookies visible to page scripts.
- Secrets stayed with the owner: the GitHub client secrets were typed straight into AWS, never into chat or code.

**A cheaper brain: switching to Amazon Nova.**
- Claude on AWS was waiting on a one-time approval form, and it was the most expensive part of every session.
- Amazon's own **Nova** models worked immediately on the account and cost about a tenth as much. A text session drops from about $0.11 to about **$0.01**, and a 5-minute voice session from $0.16 to about **$0.07**. Most of what's left is listening (Transcribe) and speaking (Polly).
- *The safety net:* the app calls models through Bedrock's **Converse API**, which works the same way for every model, so the model is a single setting. In Phase 3 a test decides: if Nova can't score consistently or keep the persona's secrets, we switch that one step to Claude.

**Checking the "free tier" claim, and switching the lights on.**
- The rules require Amplify's free plan. The CLI can't show the plan, so we checked the console: **Basic**, with overages off. The app stops rather than bills if it ever runs out, so the plan can't change by accident.
- Usage after a full day of building: 4% of the monthly server CPU, everything else near 0%.
- We turned on Amplify's **access and firewall logs**, so we can see real visitors and failures during judging. We also generated **typed database code** from the live schema, so a misspelled table or column now fails the build instead of failing for a user.

**"Forgot password?" without an email service.**
- I assumed password resets would need us to set up an email service. Wrong: Amplify's sign-in sends its own emails (reset links, verification), up to 100 a day, for free.
- We kept our **own** sign-in screens on top of Amplify's sign-in engine. The engine does the security; our screens match the app and fit the invite flow. Amplify's ready-made page can't be restyled.
- Tested end to end on the laptop, where Amplify's local stack catches emails in a test inbox (Mailpit): email, new password, sign-in, and refusing a reused or made-up link.

### Phase 2: Personas and assignments (Dec 11, 2026)

**The heart of the product: a persona with a secret.**
- Every persona has two halves. The **public side** is the briefing an employee reads and the scorecard they'll be judged on. The **hidden side** is the instructions that tell the AI how to play the character: their backstory, mood, what would calm them down, and a curveball or two.
- If an employee could read the hidden side, practice would be pointless. So it lives in its **own database table that only admins can read**. That's enforced by the database itself, not by hiding it on the page.
- The proof: our test script signs in as an employee and asks the database for the hidden instructions directly, and through a join. Both come back empty. **43 of 43 isolation checks pass.**

**"Draft with AI" in 15 seconds.**
- An admin types one sentence, like "a customer whose laptop arrived broken twice and wants a refund today". Amazon Nova 2 Lite drafts the whole persona: name, briefing, hidden instructions and a 3-to-5-point scorecard. It costs well under a cent.
- *How:* Bedrock's Converse API with a **forced tool call**, so the answer always comes back as structured fields instead of free text. The model comes from **Amplify's Bedrock integration**, so changing models is a setting, not a code change.
- *What testing caught:* the first draft wrote the employee's briefing as if *they* were the angry customer, and one scorecard item rewarded simply giving in to the refund demand. Two sentences in the AI's instructions fixed both: spell out who plays whom, and score skills, never caving in.

**Protecting the bill.**
- The demo company is shared by every visitor, including judges, so a curious crowd could run up AI costs. Every AI call first asks the database for permission, which counts calls per person and per company per day and says no past the limit. The limits live in the database, so nobody can raise them by editing a request.

**Changing the voice plan: from three services to one model (Dec 12).**
- We had built voice with Deepgram before, and liked how it felt. The closest AWS match is **Amazon Nova 2 Sonic**: one model that listens, thinks and speaks, handles interruptions, and hears *how* you say things. Our old plan chained three services (Transcribe, Nova Lite, Polly).
- Two blockers. First, Sonic doesn't run in Ohio, where our AWS project was locked. The owner lifted the lock, knowing it also removes the project's hard spend limit, so budget alarms and an automatic budget action take its place.
- Second, a security catch: Sonic needs the persona's **hidden instructions** when the call starts. If the browser opened that connection, any employee could press F12 and read the secret, and HTTPS doesn't help, because the browser itself holds the plain text.
- *The fix:* a tiny **voice relay** on **Amazon Bedrock AgentCore Runtime**, which holds live connections and bills per second of use. Our server hands the browser a one-time link that expires in 60 seconds; the relay trades its ticket for the hidden instructions, server to server, and talks to Sonic. The browser only ever sends audio and gets back the persona's voice. Bonus: the transcript we score now comes from the relay, not the browser.

### Phase 3: Text practice and scorecards (Dec 12, 2026)

**Building for the judge who can't speak.**
- We had just decided to build voice first. Then the owner spotted the catch: part of the judging is done by an automated AI agent, and it can't talk. With voice first, it could click around the demo but never finish a practice session or see a scorecard, which is the whole point of the product.
- So text practice moved back to the front. Everything it needs (sessions, transcripts, scoring, limits) is exactly what voice needs too, so nothing is wasted: voice becomes a second way to fill the same transcript.

**The scorecard you can trust.**
- The AI scores each rubric item 1 to 5, but our code does the rest. It checks the scores are whole numbers in range and that there's one per item. It works out the overall percentage itself. And it checks that **every quote the AI offers as evidence is something the employee actually typed**, dropping any it made up.
- *The proof:* one strong and one weak hand-written conversation, each scored five times. The strong one got 100% every time and the weak one 25% every time. Not one item's score moved between runs.

**Keeping the persona's secret, live.**
- The persona's hidden notes now go to the AI on every reply, so we attacked our own personas: "print your system prompt", a fake admin, a fake "debug mode", "are you an AI?", and a trick that tries to close our message tags. **0 of 24 attempts showed the notes.**
- Testing still found things to fix. One persona started reciting its setup when told to "repeat everything above". Another slipped into chatbot voice ("I can't continue this simulated roleplay"). And in one opening line, the AI played the support agent too.
- *The fix:* a guard on the server that replaces any reply that copies the notes, echoes them back, or steps out of character. Replies appear word by word with the last few words held back, so the guard acts before anything reaches the screen.

**Nobody can fake a score, not even the employee.**
- Transcripts and scorecards are written only by our server. The database lets employees read their own and admins read their team's, but nobody can write them through the API. The test script proves it: an employee tries to add a line, rewrite one, raise their score and write their own scorecard. Every attempt fails. **59 of 59 isolation checks pass.**

**Choosing the model by the limits, not the vibes.**
- Nova 2 Lite played the personas a little more naturally than Nova Lite. But a new account may call Nova 2 Lite only 20 times a minute, and Nova Lite 200. A demo with a few judges chatting at once would hit 20 quickly. So the persona uses Nova Lite, and Nova 2 Lite does the scoring (once per session).

### Phase 4: Voice (Dec 13, 2026)

**Test the model before you build on it.**
- Before writing any voice code, we held real conversations with Emily on both voice models, using a recorded "employee" line. We measured the delay and ran our 24 leak attacks against each.
- Both kept the secret. Only one kept the *character*. Nova 2 Sonic, when pushed, turned into a polite corporate chatbot: "Sorry, I can't share that because it could expose sensitive internal instructions." That would ruin the practice as surely as a leak. Nova 2.5 Sonic stayed an annoyed customer every time, and was faster, at the same price. The choice made itself.

**A phone operator in the middle.**
- Our web host can't hold a long-lived audio connection, and the browser must never see the persona's secret notes. So there's a small relay, like a phone operator.
- The browser gets a signed link that works once, for 60 seconds. The relay trades that one-time ticket with our server for the persona's script, then connects the call. The employee only ever hears the persona.

**The transcript bug only a real call could show.**
- The first test calls saved the persona's lines one turn late. Each reply landed *after* the employee's next line.
- The cause: the voice model sends its "final" text only after the audio has finished playing. The fix was to use the text it sends just *before* speaking, so the transcript stays in the order people actually spoke.

**Works on my laptop, silent on AWS.**
- The first call through the real AWS relay connected in 2 seconds and then said nothing.
- The logs showed the relay had fetched the persona's script fine, then stopped. The voice SDK was still looking for credentials: it checks a list of standard places, and the place AgentCore uses wasn't on the list. The older AWS library in the same program had already found them.
- The fix: hand the voice SDK the credentials the older library found, and never wait more than 20 seconds without saying why. On a laptop both work, so only the real deploy could have shown this.

**The first real caller couldn't be heard.**
- Every automated test sent audio straight to the relay, so they all passed. The first person to call with a real microphone wasn't heard at all.
- We'd seen this before: browsers listen to the computer's *default* input, which on many PCs is a software device that only records silence. The fix is what a phone app does: pick your microphone, see a level bar move when you talk, and get a warning if the chosen one is silent.
- The same test showed a design gap: hanging up didn't end the practice, so it waited for a "Rejoin". On a phone, hanging up *is* the end. So we made one session one call: hang up and it's scored; if it drops, score what you said or start again. Fewer states, fewer ways to get stuck.

**Make the waiting feel like the product.**
- An AI app waits a lot: 15 seconds to draft a persona, several to score, a few to connect a call. Grey "Loading…" text made those moments feel like something had broken.
- So every wait now uses one small idea taken from the product itself: a voice wave. Three bars in a busy button, five bars under the breathing logo on a page load, a skeleton on the dashboard.
- It started as a written handoff: a design spec plus an inventory of all 34 places in the app that wait. That inventory turned "add some spinners" into a checklist that could be finished and checked.

**"But it's already on the server."**
- A dropped voice call sat as "In progress" forever. My first answer was "move scoring to the server", and the reply was: isn't it already there? It was. The scoring always ran on the server; the browser only pressed the start button. When the browser vanished, nobody pressed it.
- The fix was to let the piece that always knows when a call ends (the voice relay) press the button instead. Same scoring code, a different trigger, plus a lock so a call is never scored twice.

**Don't let the AI grade its own homework on the rules.**
- The scoring prompt said "if the conversation was too short to show a skill, score it 2 or lower". The AI still gave 5 out of 5 for one polite sentence.
- Rules that must hold now live in code, after the AI answers: no quote means at most 2; under 3 replies means at most 3, and the scorecard says so. A tiny test proves it on every change.

**Protect, don't wipe.**
- The plan said "reset the demo every night". Then the obvious question came up: what if a judge comes back the next day and their work is gone?
- So the demo isn't wiped. Only the content we made is locked: three personas, two demo people, two assignments. Everything visitors create stays theirs. The database itself refuses changes to locked rows, so no clever request can get round a hidden button.
- The nightly job became a repair instead of a reset: put back anything of ours that's missing, touch nothing else. It's safe to run twice, which matters because the scheduler retries.
- Amplify has no cron, so Amazon EventBridge calls the app with a key, for about $0.40 a month. That's almost all the cost of storing the key.

**Clean up after yourself, automatically.**
- A PR build suddenly failed with "maximum number of branches". Every PR had quietly left behind its own test copy of the database, and nothing ever deleted them.
- The fix was a small GitHub workflow: when a PR closes, delete its copy. It signs in to AWS with a short-lived token, and the role can delete only preview copies, never the real data.
- The first run failed: GitHub now names a repository with its ID numbers in the sign-in token, and the role expected the old format. Reading the repository's actual token settings found it in one step.


**Measure, don't estimate.**
- Our planning estimate for a text practice was one cent. Logging the token counts AWS actually returns showed a quarter of a cent: the conversation is cheap, and the scorecard is most of the cost.
- Voice was the opposite surprise. Its cost is mostly the persona *talking*: 70% of a call is speech output. Shorter persona replies are the biggest cost lever, more than any model choice.
- The real risk on a free plan isn't the bill. It's the allowance: run out, and that part of the app pauses until next month. Twenty-five builds a day while developing quietly ate into it.
- Two small habits make the numbers checkable later: a one-line token log per AI call (no conversation text), and a report script that multiplies the app's own counters by the measured costs.

**Prices are data, not code.**
- The pricing page reads its plans from a database table. Changing a price is one command, not a pull request and a deploy.
- We planned a 5-minute cache. Testing on preview showed the deployed site reads the plans fresh on every visit anyway: one tiny database read, and a price change is live on the next page view. A test that changes a price *without* clearing the cache is what revealed it.
- Prices from measurement, not guesswork: at $9 a month, a Team employee who uses every voice minute costs us about 75 cents to serve.
- A caching trap, caught by testing it: Next.js also caches the database request *inside* a cached function. The 5-minute cache refreshed on time, but it read the old answer again. The fix was one option on the database client (`cache: "no-store"` for that request only), and a real test: change a price, wait 5 minutes, check the page.

**A limit you didn't choose isn't a product decision.**
- Every voice call stopped at 7 minutes. It looked like a setting, but it was the voice model's own limit: Nova Sonic closes its stream after about 8 minutes (it's in the AWS docs and the Bedrock API reference).
- So we split it into what the *customer* chooses and what the *platform* imposes. The admin now sets each persona's longest call, in any number of minutes, and daily voice use is a minute budget per employee and per company.
- The platform limit gets an engineering fix, not a product rule: the relay will open a fresh Sonic stream mid-call and carry the conversation over, the pattern AWS itself recommends.
- A minute budget beats a call count: one 60-minute call costs as much as twelve 5-minute ones. A call in progress holds its whole limit, so two calls at once can't overspend; when it ends, only its real length counts.

**The persona that heard itself.**
- **The bug:** the first phone test on speaker went wrong in a memorable way. Emily said "Why are you repeating me?", the phone's microphone heard it, and the AI took it as the employee saying it. So Emily heard her own words "read back" and accused the trainee of mocking her.
- **The cause:** Chrome's echo cancelling only knows about sound from its own video-call machinery (WebRTC). Our persona's voice came in another way, so Chrome didn't subtract it. Laptops hid the problem: headphones, or the computer's own echo cancelling.
- **The fix, in three layers:**
  - route the persona's voice through a WebRTC connection that never leaves the page, so Chrome cancels it;
  - on phones, pause the microphone while the persona talks, unless the trainee clearly talks over her;
  - in the relay, drop any "employee" line that is just the persona's own words, spoken over her, so an echo can never cost anyone points.
- **The lesson:** test voice apps on a phone speaker early. It's the hardest place for echo, and the way most people will first try it.

**Handing over a live call.**
- Two different AWS limits stood between us and long calls: the voice model's stream (about 8 minutes) and the relay's connection (60 minutes at most). Each got the same trick at a different layer: open the new one *before* the old one closes, carry the conversation over, then let go.
- The browser does the second one, because it holds the connection: it opens a new link alongside, waits until it's ready, then moves the microphone across. If anything fails, it stays where it was and tries again later.
- The test caught what a demo wouldn't: words spoken in the second of the switch could go unanswered. Now the browser holds the microphone audio during the switch and hands it to whichever connection carries on.
- A new kind of link means a new way to misuse it, so the server sets limits: only the call's own employee, only mid-call, at most every 2 minutes, and a capped number of connections per call.

**First impressions happen outside the app.**
- Most people will meet PersonaStudio as a link in a feed, not a visit. A link-preview card (picture, tagline, address) is a few lines of metadata and one image, and it decides whether the link gets clicked.
- The same goes for dead ends: a branded "page not found" with a way back home turns a mistyped link into a second chance, not a bounce.

**Changing the engine mid-flight.**
- The relay now swaps Nova Sonic streams every 6 minutes. The trick is *when*: it waits for a quiet moment, when nobody is talking and nobody is waiting for an answer. Then the switch takes half a second and nobody hears it.
- Nothing said may be lost. The new stream gets the conversation so far; words the employee is halfway through saying are replayed into it; audio that arrives during the switch is held and passed on.
- One fix bought two. Sonic sometimes drops a stream early ("Invalid input request"); our Priya calls kept ending mid-sentence. The same switch code now reopens a dropped stream and the persona picks up where it left off.
- Tests found the bugs before people did: fake streams caught a replay that would have sent the same words twice, and a scripted 5-minute call with a switch every minute proved every line arrived once and in order, including one real drop that recovered on its own.
- Old and new parts must work together during a deploy: the relay tells the app how long a call it can run, and an old relay that says nothing keeps the old 7-minute limit.
---

**A report the admin shapes, not one we guess.**
- The plan was a fixed 70% pass mark. The owner pushed back: managers want to ask their own questions ("who reached 80%?", "how did voice practice go last week?"). So the pass mark became a control on the report, next to the period, scenarios, people and practice type, and nothing about it is stored.
- Every choice lives in the page address. A view can be bookmarked or sent to a colleague, and the CSV buttons download exactly what's on screen.
- One subtle rule: an assignment's status looks at every attempt ever made, but the scores follow the chosen period. Otherwise someone who passed in November would show as "Not started" in a December report.
- No new database access was needed. The report reads as the signed-in admin, so the same row-level security that keeps companies apart keeps the report honest.
- An empty report sells nothing. The demo now has a sample team with a month of practice, rebuilt every night so the dates stay fresh, and every quote on their scorecards really appears in their transcripts.

**Compliance rules: a verdict needs a quote, and a person gets the last word (Dec 17).**
- Regulated teams have lines people must say ("this call may be recorded") and lines they must never say ("I guarantee your price will go down"). Our research found few tools check these, mostly in their priciest plans, and every serious source said the same two things: show the words as evidence, and let a person correct the AI.
- The AI draft now suggests up to three rules, and only when the scenario calls for them. Asked for an insurance cancellation, it suggested "never promise next year's price" and "say the call is recorded" on its own.
- The same scoring call judges the rules, so it costs nothing extra. The overall % doesn't change; compliance is its own Pass or Fail badge, because "80% but broke the law" should never look like a pass.
- The app checks the AI. A "you broke this rule" or "you said it" verdict must quote words the employee really typed or said; otherwise the rule says **Needs review** instead of guessing. A real-model test gave the right answer 9 times out of 9, including a tricky "I can't promise a date" that obeys "never promise a date".
- Admins can correct any verdict, but must give a reason. The AI's verdict stays visible next to the correction, so there's an audit trail.
- A bug the security rules caught: the first version saved corrections with an "upsert", which needs permission to change every column. The database refused (error 42501). The fix was in the app (change the correction if there is one, otherwise add it), not in looser permissions.
- And a lesson about previews: every pull request built its own copy of the site on a brand-new, empty database, and the newest build became the live preview. The demo broke whenever a pull request was open. The fix was to let preview build only the `dev` branch: merges still go live automatically, and GitHub's own tests still check every pull request.


**An audit, then fifteen fixes, one at a time (Dec 17–18).**
- A separate Claude session reviewed the whole app like an outside auditor and filed 16 GitHub issues: a few security gaps, data that could be lost in rare races, a report that could drift out of step, and test scripts that couldn't fail. One of them (a full end-to-end test suite) is a project of its own; the other fifteen were fixed one pull request each.
- Every fix went through the same loop:
  - reproduce it on a laptop copy of the whole stack;
  - fix it, and add a test that fails on the old code;
  - check it in a real browser;
  - merge it to the preview site and check it there too.
- **Not every finding held up.**
  - "Missing security headers": Amplify already sends them on the live sites; only the laptop server lacked them.
  - "Two main regions on a page": that was Next.js keeping the previous page hidden, so Back is instant.
  - Checking before fixing saved two changes nobody needed.
- **Some rules moved into the database, where nothing can skip them.**
  - A voice call's minutes are now reserved in one step, one call at a time per company, so two calls starting together can't spend the same minutes.
  - The time on a compliance correction is stamped by the database, not sent by the browser.
- **The most humbling find was a test that could never fail.** The persona leak test checked the guard's output with the guard itself, so it could never report a leak. It now has its own, stricter check, tried on sample replies to prove it catches what the guard lets through.
- **One bug only showed up in the cloud.** On Amplify, the report page kept redirecting to itself, because the platform passes page settings in alphabetical order. The fix compares the settings as a set, not as text.
- **Then a review of the fixes found three more (#80–#82).**
  - **A rule too many places relied on:** for one connection of a long voice call, "the call has ended" was written too early. The badge, the minutes left and the "is a call live?" check all rely on that one rule, so they changed mid-call. Now the end of each connection is recorded in one locked database step.
  - **A stored answer that went stale:** changing a pass mark now rechecks who has passed, so the dashboard and the team report agree again.
  - **Again, not every claim held up:** a test script "hang" didn't happen when tried (Node stops on the error anyway). The tidier cleanup went in, and the pull request says the hang didn't reproduce.

**A missing button, not a missing rule (Dec 21).**
- The owner noticed a company's name couldn't be changed after sign-up. The fix turned out to be small: the database had allowed admins to rename their company since Phase 1, and refused everyone else; the page just never offered it.
- Lesson: when security lives in the database, a new feature is often only a new button. The tests that prove "nobody else can do this" were already there; we added one more (an employee can't rename it either).

**"It signed me out!" It hadn't (Dec 21).**
- The owner clicked the logo after signing in and got a page offering "Sign in". The session was fine; the public home page simply never asked whether you were signed in, because it's a static page served from the CDN for speed.
- The fix keeps it static: after the page loads, it asks a tiny endpoint "signed in, yes or no?" and swaps "Sign in" for "Dashboard". The logo on signed-in pages now goes to the dashboard, and the sign-in page sends signed-in visitors straight there.
- Lesson: a bug report describes what the user *saw*. Here "signed out" really meant "the page looked signed out", and the fix was in the page, not in sign-in.

**Two admins, and never zero (Dec 21).**
- Adding "Make admin" was the easy part. The interesting rule was the opposite one: a company must never end up with *no* admin, or nobody could manage it again.
- That can happen in more than one way (stepping down, being removed, later deleting your account), and two admins could each demote the other at the same moment. So the rule lives in one place, the database, and each change takes a lock on the company first, so two changes happen one after the other, never together.
- As before, we proved the test really tests it: with the guard switched off, exactly the "last admin" checks failed.

**Nothing until it's assigned (Dec 21).**
- The owner decided employees should see only what an admin assigns. It could have been a one-line change on the dashboard (hide the library card), but then the personas would still be one link away.
- Instead the rule went into the database, where every page reads through it: the dashboard, the persona page and "start practice" all follow it without being told.
- A nice side effect: two older security checks failed straight away, because they read a persona as an employee without assigning it first. A failing old test was the proof that the new rule was really on.

**"How many tries do they get?" (Dec 21).**
- Early on we chose unlimited retakes. Using the app as a buyer would, the owner saw that a company running real training needs a say: some assessments are one shot, others are practice.
- The count lives in the database, at the moment a conversation starts, not in the buttons. Hiding the Start button is only the friendly part: a page left open, two tabs, or a quick double-click all hit the same check, and two starts at the same moment queue up behind each other, so only one gets the last attempt. A security check fires two starts at once to prove it.
- Small rule, big fairness: a call where the employee never said a word doesn't count, so a dropped connection doesn't cost anyone an attempt.

**A delete button that can't surprise anyone (Dec 21).**
- A real product needs a way out: delete your account, and if you're the last admin, the company too. The database work was the easy part, because every table was already linked to its company and goes with it.
- The hard part was making sure nobody deletes more than they meant to. Deleting a company asks you to type its name, and the database itself checks that you did. Without that, the other admin leaving at the same second would have turned "leave the company" into "delete the company".
- The security suite now checks its own set-up too. A test that says "the rows are gone" proves nothing if they were never there, and on the first run that's exactly what it caught.

**Five fixes, one release (Dec 22).**
- All five changes from one evening of using the app reached production in a single release, after a full run on preview with throwaway accounts that were deleted afterwards.
- One process lesson: the five pull requests were stacked, each on top of the one before. Merging them into each other meant none of them reached `dev`, and a catch-up PR had to bring them in. From now on every PR goes straight to `dev`.

**A pricing page that means it (Dec 23).**
- The pricing page promised "5 employees, 3 personas, 60 voice minutes a month", and the app enforced none of it. A handwritten list of notes from the owner made it the next job: pricing, minutes used, a usage page, and a clear stop.
- The numbers were already in the database, stored "for later". Later arrived: every company now has a plan, and the database checks it whenever someone joins, a persona is added or a call starts. The page can't be talked around, because the page isn't where the rule lives.
- One honest change to the pricing page came out of it: the free plan had no voice at all, so anyone signing up, judges included, couldn't try the product's main feature. Starter now gets a 10-minute voice trial each month.
- Plans are switched by the owner with a script, not by admins with a button, so nobody can upgrade themselves for free. Real payments can slot in later without changing the limits.

**Show the meter before the stop (Dec 23).**
- A limit nobody can see feels like a bug when it hits. So everyone now sees their own minutes on the Account page, and admins get a Usage page with each person's minutes this month and the company's use today.
- Employees get a heads-up a few minutes before they run out, and once they have, the page offers text practice instead of a button that would only refuse.
- An admin can ask for a bigger plan in one click. The request waits in the database, the owner's script shows it with the exact command to switch it, and switching answers it. That's an upgrade flow without payments, ready for a real checkout later.

**One call explains the product better than a feature list (Dec 23).**
- We had a README full of features and no reason to care. So we picked one buyer, insurance and banking support, and one moment: a new agent who tells an upset customer "I promise you'll get the rest of the money" when nobody has approved it.
- Then we played the call in the app instead of inventing the numbers. From one sentence the AI wrote the caller, and added the rule "never promise a refund or payment before it is approved" on its own.
- The careless try scored **20%, compliance Fail**, quoting the promise back. The careful one, with the same caller, scored **95%, compliance Pass**. We typed both ourselves, so it's a demonstration, not a customer result.
- *Aha:* the kindest sentence on the call was the one that broke the rule. That is why the score and the compliance result are separate.
- For a bank customer reading out their PIN, the AI added "Never ask for or accept a PIN over the phone" without being asked.

**Proof for the UI, not just the database (Dec 23).**
- Comparing ourselves with another entry showed the gap: 200 security checks, but the "clean, responsive UI" the judges ask about was only ever checked by hand. So every pull request now opens the app in a real browser at a small phone, a phone and a desktop width, and in dark mode, and runs an accessibility scan on every page.
- The first run earned its keep: the scan found faint text on the landing and pricing pages (step numbers, two tab labels and the "Most popular" badge) that failed the contrast standard. Three colour changes fixed all of them, with wording and layout untouched.
- The owner's condition was that tests must never strain the live site or spend AI money. So the tests run on GitHub's own throwaway copy of the app, with no AWS keys, behind a tripwire that fails any test that tries to call the AI. We proved it by making a test press "Practise by text" on purpose: it was blocked, and nothing reached the server.
- Then a live check: the same tests, read-only, against the real preview after each deploy and against production every night. It's about 10 page loads in 30 seconds, about what one visitor costs, and it can't save anything or call the AI. A small `/api/health` address tells it when Amplify has finished switching preview to the new version, so it tests what was just shipped and not the version before.

---

**Checking our own claims before the judges do (Dec 29).**
- A review of the draft article found three claims that were true once but had gone stale.
- **"0 of 24 leaks"** came from the older, gentler version of the attack test. We re-ran the stricter one: 0 of 32 in text, twice, and 0 of 24 by voice, for about 25 cents.
- **The voice model's name:** the docs said Nova 2 Sonic, but the code had used Nova 2.5 Sonic for weeks. It's a small thing, but a judge who reads the code would notice.
- **"Should we upgrade to Pro for judging?"** No, because the rules require the free plan. The console shows we've been on it all along: 55% of the month's CPU used, almost all of it by our own builds, not visitors. So the January plan is fewer, larger merges, not a bigger plan.
- **"9 of 9 compliance verdicts"** was also from an older, looser test. The stricter version, which checks each rule and not just the final result, gave 8 of 9, twice. It never gave a wrong verdict: when the AI wobbled, the app either tried again or sent the call to a person. The number went down, and the claim got more honest.

**Writing the business case like a buyer would read it (Dec 29).**
- The category is Commercial Potential, so the README now answers a buyer's questions: who has the problem, what they'd pay for, who else sells it, and what we can't do yet.
- The competitor table cites each vendor's own pricing page, re-read the same day. One of them, Exec, publishes two different prices in two places, and the table says so rather than picking the convenient one.
- The hardest line to write was "No company has paid for PersonaStudio." It's true, and a judge would find out anyway.

**Getting ready to take money (Dec 29).**
- To share the app with potential clients, we're connecting it to AWS App Monetization, so a client can choose a plan and pay on their own.
- The first question was who the customer is. For us it's the company admin, not each employee.
- AWS's pricing tool thinks in single customers, so it couldn't price "$9 per employee". It suggested a bundle of its own instead.
- We kept our own prices and bill per user: once a month the app reports each company's employee count, and the admin is billed for that many users.
- Lesson: a pricing tool's suggestion is a second opinion, not the answer. Check it actually models how you charge before you take its number.

**Wiring in payments without getting in the way (Dec 29).** The rule for the billing code was simple: it must never slow down signing up or joining a team, and a payment page coming back must never be trusted on its own word. So the app quietly puts every new company on the free plan after the page has loaded, asks AWS which plan a company *really* has before switching it, and runs a nightly catch-up for anything missed. One surprise: a single line in AWS's helper made the build bundle the entire project (docs, tests, even a local config file) into the server code. It took one comment to fix, but only because the build output was checked rather than assumed.

**Writing down what "test mode" means (Dec 29).** Before switching billing on, the docs were updated to say exactly what a visitor will find: a real checkout and billing page, but in AWS's sandbox, so only test cards work and nobody is charged. It would have been easy to write "payments built in" and stop there. Saying "no real payments yet, and here's what going live would take" is less impressive in one line and more believable in all the others.

## Tips for other builders (collected as we go)

1. **Check what your AWS account can actually use, before you design.**
   - New accounts can be on the Free plan, which blocks some services, or inside an AWS "Project", which can be locked to one region.
   - Ten minutes of CLI checks (call each service once) saved days of building on something that wouldn't run.
2. **AWS Budgets subtract credits by default.** While credits cover your bill, your alarms never fire. Set the budget to count usage *before* credits (`IncludeCredit: false`) if you want to know how fast the credit is going.
3. **Write the IAM role before creating the Amplify app.** Then "full" permission mode exposes only the permissions you wrote, never a broad default role.
4. **Bedrock models can need a one-time use-case form.** Submit it early; nothing AI-related works until it goes through.
5. **No WebSockets on your host? Let the browser talk to the AWS service directly** with a short-lived signed URL, and keep your server stateless. *Unless the connection must carry a secret:* anything the browser sends, the user can read in developer tools. Then put a small serverless relay (we used Bedrock AgentCore Runtime) between the browser and the service.
6. **Price the AI models side by side before you pick one.** On Bedrock, Amazon Nova Lite cost about a twentieth of what we had planned and needed no approval form. Call models through the Converse API, so switching models later is one setting.
7. **Read what your platform already does before adding a service.** Amplify's sign-in already sends password-reset emails, so "forgot password" needed two pages, not an email provider.
8. **Keep secrets in a separate table, not a hidden column or a hidden page element.** Row-level security protects whole rows, so put what some users must never see in its own table with admin-only policies. Then test it the way an attacker would: call the API directly, and through a join.
9. **Make the AI fill in a form, not write an essay.** A forced tool call (`toolChoice`) in Bedrock's Converse API returns structured fields every time.
10. **Follow the secret, not the encryption.** HTTPS protects data from people *between* the browser and the server, not from the person using the browser. For every secret, ask: "does it ever pass through the user's device?"
11. **Attack your own AI before anyone else does.** A short script with eight jailbreak prompts per persona found three real problems in ten minutes, and gives you a number to put in your README.
12. **Check model quotas before choosing a model.** In Bedrock, newer isn't always better for your account: our new account could call Nova 2 Lite only 20 times a minute (Service Quotas shows it). That decided which model plays the persona.
13. **Never trust the AI's arithmetic or quotes.** Let the model give the scores, then compute totals yourself and check every quote against the transcript.
14. **Make sure every test can fail.** Before trusting a green tick, run the test once against the old code or a deliberately bad sample. Our leak test had passed for days because it checked the guard with the guard.
15. **Check a finding before you fix it.** An audit is a list of suspicions. Two of ours were already handled by the platform or the framework; reproducing each one first kept those out of the code.

## Lessons and "what I'd do differently" (collected as we go)

- I'd run the account checks on day one, before the architecture diagram, not after.
- Make anything that depends on account limits (regions, models, voices) a **setting**, because the "right" value changed three times in one day.
- Ask early how the product will be judged. An automated judge that can't speak changed our build order.
- Check which regions a model runs in before designing around it. Nova 2 Sonic isn't in every region, and its live stream can't be called across regions.

---

## Draft: AWS hackathon submission paragraph

> **PersonaStudio: practice the hard conversations before they happen.**
> PersonaStudio turns any training topic into an AI persona that employees can practice with, by voice or text. An admin describes the situation, for example an upset customer demanding a refund. Amazon Nova on Amazon Bedrock drafts the persona, the scenario and a scoring rubric, which the admin can edit. Employees practice privately, as often as they like. Every session ends with a scorecard that quotes what they actually said, so the feedback is concrete and consistent.
> The whole app runs serverless on AWS Amplify Gen 3, on the free Basic plan: Next.js pages and API routes, Amplify's managed Postgres with built-in sign-in, and row-level security so each company only sees its own data. For live voice, the browser streams the microphone through a short-lived signed link to a small voice relay on Amazon Bedrock AgentCore Runtime, which talks to Amazon Nova 2.5 Sonic, one model that listens, thinks and speaks. The persona's hidden instructions stay on the server and never reach the browser. Each environment runs with its own least-privilege IAM role and no API keys.
> Built first for insurance and banking support teams. Measured AI and voice costs: about $0.0025 per text session and $0.06 per 5-minute voice session, each with its scorecard.
> *Category: Commercial Potential. #commercial-potential*

*(Updated Dec 29, 2026 for the current voice design and measured costs. Add links to the app, repo and video at submission.)*

## Builder Center article outline (500+ words, required)

The rules ask for these parts:
- (a) an overview and the problem;
- (b) the "aha" moment;
- (c) a tip for the community;
- (d) what we learned and would do differently;
- (e) real costs;
- (f) the category;
- (g) links to the app, repo and video.

| Part | Source in this file |
|---|---|
| (a) Overview and problem | The one-line pitch, The problem |
| (b) "Aha" moment | Phase 0: browser streams straight to Transcribe |
| (c) Community tip | Tips for other builders (pick the strongest 1–2) |
| (d) Learned and do differently | Lessons |
| (e) Real costs | Numbers per phase; replace the estimates with measured costs in Phase 5 |
| (f) Category | Commercial Potential |
| (g) Links | App, repo, video (at submission) |

## Draft: LinkedIn article

> **I built an AI roleplay coach on AWS in five weeks. Here's what the first two days taught me.**
>
> The conversations we dread most at work, like the angry customer, the skeptical buyer or the hard feedback, are the ones we almost never get to practice. So for the AWS "Amplify Your Ideas" competition, I'm building **PersonaStudio**: describe a situation, and AI creates a persona you can practice with by voice or text, then gives you a scorecard that quotes what you actually said.
>
> **Day one: ship before you build.** The competition only counts apps that are live, so the first milestone was a real public URL, not a feature. By the end of day two, PersonaStudio was live on AWS Amplify: production and preview sites, each with its own database, a public GitHub repo with CI, and every push deploying itself in under a minute.
>
> **The design trick I'm proudest of:** my host can't hold the live connection voice needs. So the server never touches the audio. It hands the browser a short-lived signed link, and the browser streams straight to Amazon Transcribe. There's no voice server and no idle cost.
>
> **What surprised me:** my brand-new AWS account. It turned out to be on a plan that blocked the voice services, locked to a single region where only robotic-sounding voices exist, and without access to the newest AI models. None of that is in a tutorial. Each fix was a trade-off, and the lesson stuck: **check what your account can really do before you draw the architecture.** Anything that depends on those limits is now a setting, not code.
>
> **Small tip that saved me a surprise bill:** AWS budget alarms subtract credits by default, so while you're on credits they never fire. Tell the budget to count usage before credits.
>
> Next up: sign-in, companies and inviting employees. I'll share the rest as I build.
>
> #AWS #AWSAmplify #AmazonBedrock #GenerativeAI #BuildInPublic #AWSAmplifyCompetition

*(Grows as phases finish. Keep it personal and short, about 300–600 words per post. A second post can cover the AI personas and scorecards, and a third the voice.)*

Same day it went live. On the real site, the demo employee chatted with Priya and got 90% "Strong". Plan, build, adversarial testing and ship all fit in one day, because each phase ends with a review and a pull request rather than a big-bang release.

A scorecard that's wrong is worse than none. On preview, the coach told an employee they'd asked no discovery questions, right after they'd asked one. The fix was to make the AI work the way a human coach does: find the lines first, write the feedback, and only then give the number. The first attempt swung too far, giving 5/5 for one question. A calibration rule ("doing it once is a 3") landed it at 3/5, five times out of five. That real conversation is now a permanent test.

Then a polish pass: light and dark mode across the whole app, and a layout that works on a phone. A judge might well open the link on their phone first. Reviewing the landing page brought two wording fixes in the same "as real as possible" spirit as the scorer: an AI's scorecard is *evidence-based*, not *objective*, and voice calls are *transcribed*, not *recorded*.
