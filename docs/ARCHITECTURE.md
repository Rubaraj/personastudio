# PersonaStudio architecture

PersonaStudio is a serverless app on AWS Amplify. It uses Next.js for pages and API routes, Amplify's managed Postgres with built-in sign-in, Amazon Nova on Amazon Bedrock (Claude as a fallback), and Amazon Transcribe and Polly for live voice. Nothing runs while nobody is using it, there is no server to maintain, and Amplify itself stays on its free Basic plan.

Draft 4 · December 11, 2026 · AI models changed to Amazon Nova (Claude kept as a fallback); Polly uses Ohio standard voices for now · Built for the AWS "Amplify Your Ideas" competition, Commercial Potential category.

## System map

```mermaid
flowchart LR
  subgraph People
    B["Browser<br/>Admin · Employee · Judge demo"]
  end
  subgraph Amplify["AWS Amplify (free Basic plan, us-east-2)"]
    N["Next.js app<br/>server-rendered pages<br/>persona drafting · scoring<br/>text and voice turns<br/>signed Transcribe link · Polly speech<br/>demo sign-in · scheduled-job routes"]
    BE["Amplify backend<br/>sign-in: email + password, GitHub<br/>Postgres 17 + row-level security<br/>Data API (server-side only)"]
  end
  subgraph AWS["Other AWS services"]
    TR["Amazon Transcribe (us-east-2)<br/>listens: speech to live text<br/>the browser connects directly"]
    BR["Amazon Bedrock<br/>Amazon Nova Lite: roleplay<br/>Amazon Nova 2 Lite: drafting, scoring"]
    PL["Amazon Polly (Ohio)<br/>speaks: standard voices for now"]
  end
  subgraph Outside["Outside AWS"]
    GH["GitHub<br/>OAuth sign-in · Actions cron"]
  end
  B -- HTTPS --> N
  B -- sign in --> BE
  N -- queries as the signed-in user --> BE
  N -- prompts --> BR
  N -- signed 5-minute link --> B
  B <== microphone audio out, live text back ==> TR
  N == reply text, audio back ==> PL
  GH -- cron with secret --> N
  GH -- OAuth --> BE
```

The thick arrows show the live-voice path. The browser streams the microphone straight to Amazon Transcribe with a signed link from our server, so Amplify never has to hold a live connection. Our server writes each reply with Nova and has Polly speak it, so the persona's hidden instructions and all credentials stay on the server.

## Decisions

| Area | Choice | Why |
|---|---|---|
| Hosting | AWS Amplify Gen 3, free Basic plan | The rules require it. One CLI deploys the site and its backend. |
| Framework | Next.js | Server-rendered pages give judges and the AI scorer real content, and API routes live in the same app. |
| Region | us-east-2 (Ohio) for everything | Amplify, Postgres, Nova, Transcribe streaming and Polly all run in Ohio. The project is locked to Ohio, so Polly uses Ohio's standard voices for now. The voice region, engine and name are settings, so natural voices in us-east-1 are a config change if the region lock is lifted later. |
| AWS plan | Paid plan inside an AWS Project (AWS-Hackathon) | No monthly fee; the credit is used first. The project has an $80/month spend limit that pauses everything when reached, and is locked to the Ohio region. |
| Database | Amplify managed Postgres 17 | Relational data, built-in sign-in, and row-level security to keep companies separate. |
| Data access | Server-first | The browser only signs in. Server code queries as the user, and row-level security is a second layer. |
| Sign-in | Email + password, and GitHub | Built in and free, with no passwords in our tables. |
| Accounts | Admins sign up, and admins invite employees | Any company can start on its own. Employees join only by invitation. |
| Judge access | One-click "Try as Admin" and "Try as Employee" | No credentials needed. The sample company resets nightly. |
| Voice | All AWS: Amazon Transcribe listens, Amazon Nova thinks, Amazon Polly speaks | Nothing to run or maintain, and a stronger "uses AWS services" story. The browser connects to Transcribe directly, because Amplify can't hold a WebSocket. |
| Voice turns | When the employee stops talking, the browser sends their words to the same turn route text practice uses | The hidden persona stays on the server, and the server writes and saves every persona reply. |
| Interrupting | If Transcribe hears the employee while the persona speaks, the browser stops the audio | Feels like a real conversation. The unfinished reply is cut off. |
| Voice Plan B | An always-on voice server with Nova 2 Sonic, only if replies feel too slow | Text practice and scoring stay on Amplify either way, so nothing is thrown away. |
| Roleplay model | Amazon Nova Lite (fallback: Claude Haiku 4.5) | Fast replies, which voice needs most, at about a twentieth of Haiku's price, and no use-case form needed. Called through the Converse API, so the model is one setting. |
| Draft and score model | Amazon Nova 2 Lite (fallback: Claude Sonnet 4.6) | Stronger reasoning for personas, rubrics and scorecards at a fraction of Sonnet's price. The Phase 3 consistency test decides whether it stays. |
| AI and voice access | Our own AWS role for each Amplify environment (`custom` integration, `full` role mode) | No API keys. Amplify has no ready-made Transcribe or Polly integration, so a role we write allows only Bedrock, Transcribe streaming and Polly. |
| Scheduled jobs | GitHub Actions cron | Free. Resets the demo nightly and keeps the backend from pausing after 7 idle days. |
| Recordings | None for now | No audio is stored, only text transcripts. |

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
  B->>N: employee message
  N->>BE: check assignment + daily limit
  N->>BE: save message, load persona
  N->>BR: Nova Lite: hidden persona + history
  BR-->>N: reply streams in
  N-->>B: reply streams to the page (HTTP)
  N->>BE: save reply
```

### 4. Voice practice (live)

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js server
  participant BE as Amplify backend
  participant TR as Amazon Transcribe
  participant BR as Amazon Bedrock
  participant PL as Amazon Polly
  B->>N: start voice session
  N->>BE: check limits, create session
  N-->>B: signed Transcribe link (use within 5 minutes)
  B->>TR: open WebSocket, stream microphone audio
  TR-->>B: live text as the employee speaks
  loop each turn, until the 5-minute cap
    B->>N: employee stopped talking: their words
    N->>BE: load hidden persona, save turn
    N->>BR: Nova Lite: next reply
    BR-->>N: reply streams in, sentence by sentence
    N->>PL: speak this sentence
    PL-->>N: audio
    N-->>B: audio + captions, played in order
    N->>BE: save reply
  end
```

Our server gives the browser a signed link to Amazon Transcribe. The browser streams the microphone straight to Transcribe, so Amplify never holds a live connection. When the employee stops talking, the browser sends their words to our server like a text turn. The server adds the hidden persona, saves the turn, streams Nova Lite's reply and has Polly speak it one sentence at a time. If the employee talks over the persona, the browser stops the audio.

### 5. Scoring and the scorecard

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js server
  participant BE as Amplify backend
  participant BR as Amazon Bedrock
  B->>N: end session
  N->>BE: lock session; load transcript + rubric
  N->>BR: Nova 2 Lite: review against the rubric
  BR-->>N: scores, quotes as evidence, tips
  N->>BE: save scorecard (server only)
  N-->>B: scorecard page
```

The server scores the transcript it saved itself, never one sent by the browser.

### 6. Scheduled jobs

```mermaid
sequenceDiagram
  participant GA as GitHub Actions
  participant N as Next.js server
  participant BE as Amplify backend
  GA->>N: nightly: reset demo (with secret)
  N->>BE: wipe and reseed the demo company
  GA->>N: every 2 days: keep-alive
  N->>BE: one small query
```

## Data model

All tables live in Postgres's `public` schema. Accounts and password hashes live in the platform's separate `auth` schema, which our code can't read. Each migration that creates a table also adds its grants and row-level security rules.

| Table | Holds | Who can read | Who writes |
|---|---|---|---|
| companies | Name, created by, created at | Members of that company | Admin, at sign-up |
| members | User id, company, role (admin or employee), display name | Admins: whole company. Employees: themselves. | Server, on sign-up or accepted invite |
| invites | Email, company, status, expiry | Admins of that company | Admins, through the server |
| personas | Name, role, scenario, public brief, voice, difficulty | Admins, and employees for assigned personas only | Admins |
| persona_secrets | Hidden instructions and goals the employee must not see | Admins only. The server reads them for roleplay. | Admins |
| rubrics | Criteria with weights and descriptions, per persona | Admins, and employees for assigned rubrics | Admins |
| assignments | Persona, employee, due date, status | Admins and the assigned employee | Admins |
| practice_sessions | Mode (text or voice), start, end, minutes, status | The employee and company admins | Server only |
| messages | Session, speaker, text, time | The employee and company admins | Server only |
| scorecards | Overall score, score per criterion, evidence quotes, tips | The employee and company admins | Server only |
| usage | User, day, sessions started, voice minutes used | Nobody through the API | Server only |

## Security

- **The browser holds only a session cookie.** No database password, API key or AWS credential is sent to the browser. Amplify's publishable key is public by design and grants nothing on its own.
- **Row-level security on every table.** Even server queries run as the signed-in user, so a bug in our code still can't show one company's data to another. `db lint` flags any table left unprotected.
- **Server-only writes for anything that matters.** Only trusted server code writes scorecards, transcripts and usage counts.
- **Hidden persona instructions stay hidden.** They sit in an admin-only table, and the server adds them to prompts for both text and voice.
- **Transcribe gets a signed link, not keys.** Our server signs a link that starts one Transcribe stream and must be used within 5 minutes. No AWS secret is in it, and we plan to sign it with credentials that can only start transcription.
- **Limits cap abuse and spending:** daily session limits per user, a 5-minute cap on voice, tighter limits for demo users, and AWS budget alarms.

## Costs (estimates)

Model prices are from the AWS price list for Ohio (us-east-2), per million tokens in / out: Nova Lite $0.06 / $0.24, Nova 2 Lite $0.33 / $2.75. For comparison, the Claude fallback is Haiku 4.5 $1 / $5 and Sonnet 4.6 $3 / $15.

| Item | Basis | Estimate | Paid from |
|---|---|---:|---|
| Amplify hosting + backend | Free Basic plan | $0 | Free plan (limits unverified) |
| Text roleplay, Nova Lite | ~20 turns (~30k tokens in, ~4k out) | ~$0.003 | AWS credits |
| Scorecard, Nova 2 Lite | ~10k tokens in, ~2k out | ~$0.009 | AWS credits |
| Persona draft, Nova 2 Lite | Once per persona | ~$0.006 | AWS credits |
| Voice listening, Transcribe | 5-minute stream; $0.01/min is AWS's Virginia example, Ohio rate to confirm | ~$0.05 | AWS credits |
| Voice speaking, Polly standard | ~2,000 characters spoken; $4 per 1M characters (standard voice) | ~$0.01 | AWS credits |
| Voice thinking, Nova Lite | ~15 replies per session | ~$0.003 | AWS credits |
| GitHub Actions | Public repository | $0 | Free |

A text session with its scorecard comes to about **$0.01**. A voice session with its scorecard comes to about **$0.07**, most of it for listening and speaking. Every AI and voice cost comes out of the same ~$120 AWS credit: about 1,600 voice sessions, or many thousands of text sessions. With the Claude fallback it would be about $0.11 and $0.16 per session.

## Risks and open items

| Level | Risk | Plan |
|---|---|---|
| Resolved | Paid AWS usage next to the free Amplify app | Answered on the competition's Discussion tab by AWS (Dec 11, 2026): other AWS services such as Bedrock, Transcribe and Polly are fine and optional; only the front end must be on the Amplify free tier, built with the Amplify skill. Using more services earns no extra points. Report running costs in the article. |
| High | The app must stay live through judging and the finalist revision week (to about Feb 19, 2027) | AWS's answer stressed this. The project's $80/month spend limit pauses the whole app if hit, and the Free plan pauses an idle backend after 7 days. Strict daily caps per user and for the demo, budget alarms at $25/$50/$75, a keep-alive ping every 2 days, and a weekly credit check through February. |
| High | AWS credits run out | All AI and voice costs come from the one ~$120 credit. On the Paid plan the account is not closed when it runs out, but the project's $80/month spend limit pauses the app if reached. Strict daily caps, budget alarms and a weekly check of credits. |
| High | Browser-to-Transcribe streaming is untested | Build a small test first: the signed link, the microphone converted to 16-bit PCM audio, and AWS's binary message format, in Chrome, Edge and Safari. |
| Medium | Voice replies may feel slow | Estimated at about 2 seconds from the end of speech to the first audio. Stream the model's reply to Polly one sentence at a time. If it is still too slow, switch to Plan B: an always-on voice server. |
| Medium | Polly's standard voices sound dated | Natural voices need us-east-1, blocked by the project's region lock. Lifting it needs "Activate advanced features" (one-way, removes the spend limit). Voice settings are config, so switching later is easy. |
| Medium | Free plan pauses the backend | It pauses after 7 idle days, or when the monthly compute allowance runs out. The keep-alive covers the first case, and usage caps protect against the second. |
| Medium | Bedrock limits on a new account | Call each model once in the console and check quotas before the demo. |
| Medium | 60-second request limit | Scoring must finish in one request. Keep prompts tight, show progress, and allow a retry. |
| Low | GitHub allows one callback URL per OAuth app | Register one GitHub OAuth app for preview and one for production. |
| Low | Judges share the demo users | They may see each other's sessions until the nightly reset. |
| Medium | Amazon Nova may not be good enough at roleplay or scoring | Nova was chosen for cost and because it works without extra paperwork. The Phase 3 consistency test (same transcript scored 10 times, strong vs weak answers) and the prompt-injection test decide. If Nova falls short, switch that step to Claude Haiku 4.5 / Sonnet 4.6: the model is a setting, and the roles already allow both. Claude needs Anthropic's one-time use-case form in Bedrock first. |
| Low | Voice mode takes the employee's words from the browser | The same as typing in text mode. The persona's replies and the score are written and saved by the server alone. |
| Low | Transcribe's maximum stream length | The pages we read don't state it. Confirm it is well over the 5-minute cap. |
