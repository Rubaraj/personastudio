# Changelog

A plain-language diary of the build. Each step says **what** we did, **why**, and **where** to look. The newest entries are at the top.

Phases follow the build plan: 0 Foundations, 1 Accounts, 2 Personas, 3 Text practice and scorecards, 4 Voice, 5 Polish, 6 Submission.

---

## Phase 0: Foundations and the ship gate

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
