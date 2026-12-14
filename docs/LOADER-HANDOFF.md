# Handoff: Professional Loader System for PersonaStudio

Complete design specification, application-wide inventory, and drop-in implementation guide for PersonaStudio's loading system.

---

## 1. Design Philosophy & Technical Constraints

PersonaStudio is a live voice-to-voice and text AI roleplay studio. Instead of generic gray spinners, every loading state shares one cohesive visual language derived from PersonaStudio's **frameless `BrandMark` + live acoustic voice waves**.

### Core Principles
- **Brand-aligned visuals:** Pairs the breathing `BrandMark` with GPU-accelerated CSS voice-wave bars using PersonaStudio's semantic tokens (`foreground`, `--brand` terracotta, `--teal` emerald).
- **Zero new dependencies:** Pure CSS `@keyframes` (`ps-wave`, `ps-breathe`) + semantic Tailwind v4 tokens. Works identically in **Light Mode** and **Dark Mode**.
- **Server + Client Component safe:** `VoiceWave`, `BrandLoader`, and `DashboardSkeleton` require **no `"use client"` directive**, so they can be used directly inside Next.js `loading.tsx` files and Server Component `<Suspense fallback={...}>` boundaries without adding client JS.
- **Next.js 16.5 `cacheComponents: true` (PPR) safe:** Adding `loading.tsx` and `<Suspense>` loaders keeps `/` and `/app` as `◐ (Partial Prerender)` with zero added Amplify Basic CPU cost.
- **Accessible by default:** Every loader includes `role="status"` + `aria-live="polite"` (for sections/overlays) or `aria-busy={pending}` + `aria-hidden="true"` on decorative bars (for buttons), and automatically pauses animations under `@media (prefers-reduced-motion: reduce)`.

---

## 2. The Loader Primitives

| Primitive | File | Visual | When to Use |
| :--- | :--- | :--- | :--- |
| **`VoiceWave`** | `src/components/ui/loader.tsx` | 3-bar oscillating acoustic equalizer (`xs` / `sm` / `md`, `current` or `brand` tone) | Inside buttons during submit/AI actions, chat "typing…" bubble, voice call connecting/scoring indicator, inline status pills. |
| **`BrandLoader`** | `src/components/ui/loader.tsx` | Breathing `BrandMark` with subtle terracotta radial halo + 5-bar dual-tone acoustic wave + status label + optional hint (`section` or `fullscreen` variant) | Route transitions (`app/loading.tsx`), workspace `Suspense` fallbacks (`AppShell`, `/join`), OAuth completion overlay, and full-card AI scoring state. |
| **`DashboardSkeleton`** | `src/components/ui/loader.tsx` | Structural 2-column + list skeleton cards paired with a live `VoiceWave` status pill (`Loading your workspace…`) | Dashboard route loading (`app/app/loading.tsx`) and `/app` `<Suspense>` fallback to prevent layout shift when streaming server data. |
| **`DemoSubmitButton`** | `src/components/landing/demo-button.tsx` | Thin client wrapper around `POST /api/demo/[role]` that swaps the arrow for `<VoiceWave size="xs" />` on submit | Landing page one-click **Try as Admin** and **Try as Employee** buttons (which trigger a server redirect via native HTML POST). |

---

## 3. Complete Inventory: Every Place in the Application Requiring a Loader

### A. Route Transitions & `Suspense` Boundaries

| # | Screen / Route | File | Trigger / Async Boundary | Loader to Use | Copy / Hint |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | Global route navigation | `src/app/loading.tsx` | Navigating between top-level routes | `BrandLoader` (`variant="fullscreen"`) | `"Loading PersonaStudio…"` |
| 2 | Dashboard route transition | `src/app/app/loading.tsx` | Navigating into `/app` | `SiteHeader` + `DashboardSkeleton` | `"Loading your workspace…"` |
| 3 | Dashboard data stream | `src/app/app/page.tsx` | `<Suspense>` around `<Dashboard />` (DB queries for members, invites, personas, assignments, sessions) | `DashboardSkeleton` | `"Loading your workspace…"` |
| 4 | Workspace sub-pages | `src/components/app-shell.tsx` | `<Suspense>` wrapping `/app/personas/new`, `/app/personas/[id]`, `/app/personas/[id]/edit`, `/app/practice/[id]` | `BrandLoader` (`variant="section"`) | `"Loading workspace…"` |
| 5 | Invite lookup page | `src/app/join/[token]/page.tsx` | `<Suspense>` around `invite_info` RPC | `BrandLoader` (`variant="section"`) | `"Checking your invite…"` |

> **Note on `fallback={null}` boundaries:** `src/app/page.tsx` (`<DemoNotice />`), `src/app/signin/page.tsx`, and `src/app/reset-password/page.tsx` only read URL query params (`?demo=`, `?notice=`, `?token=`) to show an optional banner. Keep those as `fallback={null}` so they never flash a spinner on normal visits.

---

### B. Authentication, Onboarding & Demo Entry

| # | Flow / Action | File | Async Mechanism | Loader to Use | Copy |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 6 | Try as Admin / Employee | `src/app/page.tsx` + `src/components/landing/demo-button.tsx` | `POST /api/demo/[role]` form submit | `DemoSubmitButton` (`VoiceWave size="xs"`) | `"Opening Admin demo…"` / `"Opening Employee demo…"` |
| 7 | GitHub OAuth callback overlay | `src/components/oauth-landing.tsx` | Finishing OAuth handle exchange on `/` | Fullscreen blurred overlay + `BrandLoader` | `"Finishing GitHub sign-in…"` / `"Verifying your session securely."` |
| 8 | Continue with GitHub button | `src/components/github-button.tsx` | `client.auth.signIn.social(...)` redirect | `VoiceWave size="xs"` replacing GitHub mark | `"Opening GitHub…"` |
| 9 | Sign up (new company or invite) | `src/components/auth-forms.tsx` (`SignUpForm`) | `useActionState(signUp)` | `VoiceWave size="xs"` in button | `"Creating your account…"` |
| 10 | Sign in (email + password) | `src/components/auth-forms.tsx` (`SignInForm`) | `useActionState(signIn)` | `VoiceWave size="xs"` in button | `"Signing in…"` |
| 11 | Forgot password | `src/components/auth-forms.tsx` (`ForgotPasswordForm`) | `useActionState(requestPasswordReset)` | `VoiceWave size="xs"` in button | `"Sending…"` |
| 12 | Reset password | `src/components/auth-forms.tsx` (`ResetPasswordForm`) | `useActionState(resetPassword)` | `VoiceWave size="xs"` in button | `"Saving…"` |
| 13 | Create company (after GitHub) | `src/components/auth-forms.tsx` (`CreateCompanyForm`) | `useActionState(createCompany)` | `VoiceWave size="xs"` in button | `"Creating…"` |
| 14 | Accept invite (signed-in user) | `src/components/auth-forms.tsx` (`JoinForm`) | `useActionState(joinWithInvite)` | `VoiceWave size="xs"` in button | `"Joining…"` |
| 15 | Create invite link | `src/components/auth-forms.tsx` (`NewInviteButton`) | `useActionState(createInvite)` | `VoiceWave size="xs"` in button | `"Creating…"` |

---

### C. AI Persona Creation & Management

| # | Flow / Action | File | Async Mechanism | Loader to Use | Copy |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 16 | **Draft with AI (~15 sec wait)** | `src/components/persona-editor.tsx` (`AiDraftPanel`) | `useTransition` calling `draftPersona()` on Bedrock | `VoiceWave size="xs"` in button | `"Drafting… (about 15 seconds)"` |
| 17 | Save / update persona | `src/components/persona-editor.tsx` (`PersonaEditor`) | `useActionState(savePersona)` | `VoiceWave size="xs"` in button | `"Saving…"` |
| 18 | Assign persona to team | `src/components/persona-manage.tsx` (`AssignForm`) | `useActionState(assignPersona)` | `VoiceWave size="xs"` in button | `"Assigning…"` |

---

### D. Text Practice & Scorecard Flows

| # | Flow / Action | File | Async Mechanism | Loader to Use | Copy |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 19 | Start / continue text practice | `src/components/practice-buttons.tsx` (`StartPracticeButton`) | `useFormStatus()` on `startPractice` | `VoiceWave size="xs"` in button | `"Starting…"` |
| 20 | Send reply in text chat | `src/components/practice-chat.tsx` | Streaming `fetch('/api/practice/[id]/turn')` | `VoiceWave size="xs"` in Send button | `"Waiting…"` |
| 21 | Persona typing / waiting for first token | `src/components/transcript.tsx` (`MessageBubble` when `pending`) | `streaming === ""` before first delta arrives | `VoiceWave size="xs" tone="brand"` inside persona bubble | `"{personaName} is typing…"` |
| 22 | End practice & generate scorecard (5–10s AI call) | `src/components/practice-buttons.tsx` (`EndPracticeButton`) | `useFormStatus()` on `endPractice` | `VoiceWave size="xs"` in button | `"Scoring your conversation…"` |
| 23 | Scorecard in-progress screen (`status === "scoring"`) | `src/app/app/practice/[id]/page.tsx` | Session locked while Bedrock scores transcript | `BrandLoader` inside card | `"Scoring your conversation…"` + rubric hint |

---

### E. Live Voice Practice Calls (`VoiceCall`)

| # | Flow / Action | File | Async Mechanism | Loader to Use | Copy |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 24 | Start voice practice session | `src/components/practice-buttons.tsx` (`StartVoicePracticeButton`) | `useFormStatus()` on `startVoicePractice` | `VoiceWave size="xs"` in button | `"Starting…"` |
| 25 | Voice call connecting (relay + WebSocket handshake) | `src/components/voice-call.tsx` (`phase === "connecting"`) | `POST /api/practice/[id]/voice-link` + WebSocket `ready` | `VoiceWave size="md" tone="brand"` replacing status dot | `"Getting ready… (this can take a few seconds)"` |
| 26 | Voice call ended & auto-scoring | `src/components/voice-call.tsx` (`phase === "ended" && (finishing \|\| spoke)`) | `startFinishing` calling `endPractice` | `VoiceWave size="md" tone="brand"` replacing status dot | `"Call ended. Scoring your call…"` |
| 27 | Retry scoring / Start new call after drop | `src/components/voice-call.tsx` (`over` bar) | Uses `EndPracticeButton` & `StartVoicePracticeButton` | Inherits `VoiceWave size="xs"` automatically | `"Scoring your conversation…"` / `"Starting…"` |

---

### F. Secondary Micro-Actions (Optional Polish)

These fast single-row Server Action forms currently use raw `<form action={...}><Button type="submit">` without `useFormStatus()`. They typically complete in `< 300ms`, and can optionally be upgraded with a reusable `<PendingSubmitButton idle="..." busy="..." />` wrapper using `useFormStatus()` + `<VoiceWave size="xs" />`:

| # | Action | File | Server Action | Suggested Busy Label |
| :-: | :--- | :--- | :--- | :--- |
| 28 | Sign out (header) | `src/app/app/page.tsx`, `src/components/app-shell.tsx` | `signOut` | `"Signing out…"` |
| 29 | Remove team member | `src/app/app/page.tsx` | `removeMember` | `"Removing…"` |
| 30 | Turn off invite link | `src/app/app/page.tsx` | `revokeInvite` | `"Turning off…"` |
| 31 | Archive / Restore persona | `src/app/app/personas/[id]/page.tsx` | `setPersonaArchived` | `"Archiving…"` / `"Restoring…"` |
| 32 | Unassign employee from persona | `src/app/app/personas/[id]/page.tsx` | `unassign` | `"Removing…"` |
| 33 | Confirm delete persona | `src/components/persona-manage.tsx` (`DeletePersonaButton`) | `deletePersona` | `"Deleting…"` |
| 34 | Opening microphone during mic test | `src/components/voice-call.tsx` (`testMicrophone`) | `navigator.mediaDevices.getUserMedia` | `"Opening mic…"` |

---

## 4. Drop-In Implementation Reference

### Step 1: CSS Keyframes (`src/app/globals.css`)

Append to the bottom of `src/app/globals.css`:

```css
@keyframes ps-wave {
  0%,
  100% {
    transform: scaleY(0.35);
    opacity: 0.55;
  }
  50% {
    transform: scaleY(1);
    opacity: 1;
  }
}

@keyframes ps-breathe {
  0%,
  100% {
    transform: scale(1);
    opacity: 0.92;
  }
  50% {
    transform: scale(1.045);
    opacity: 1;
  }
}

.ps-wave-bar {
  transform-origin: center;
  animation: ps-wave 1.05s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}

.ps-brand-breathe {
  animation: ps-breathe 2.2s ease-in-out infinite;
}

@media (prefers-reduced-motion: reduce) {
  .ps-wave-bar,
  .ps-brand-breathe {
    animation: none;
    transform: none;
    opacity: 1;
  }
}
```

### Step 2: Core Loader Components (`src/components/ui/loader.tsx`)

```tsx
import { BrandMark } from "@/components/brand-mark";
import { cn } from "cn";

const INLINE_BARS = [
  { delay: "0ms", height: "h-3" },
  { delay: "140ms", height: "h-4" },
  { delay: "280ms", height: "h-3" },
];

const BRAND_BARS = [
  { delay: "0ms", height: "h-3.5", tone: "bg-foreground/70" },
  { delay: "110ms", height: "h-5", tone: "bg-brand" },
  { delay: "220ms", height: "h-6", tone: "bg-foreground" },
  { delay: "330ms", height: "h-5", tone: "bg-teal" },
  { delay: "440ms", height: "h-3.5", tone: "bg-brand/80" },
];

export function VoiceWave({
  size = "sm",
  tone = "current",
  className,
}: {
  size?: "xs" | "sm" | "md";
  tone?: "current" | "brand";
  className?: string;
}) {
  const heightClass = size === "xs" ? "h-3" : size === "md" ? "h-5" : "h-3.5";
  const barWidth = size === "xs" ? "w-[2px]" : size === "md" ? "w-[3px]" : "w-[2.5px]";
  const colorClass = tone === "brand" ? "bg-brand" : "bg-current";

  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex shrink-0 items-center gap-[2.5px]", heightClass, className)}
    >
      {INLINE_BARS.map((bar, i) => (
        <span
          key={i}
          style={{ animationDelay: bar.delay }}
          className={cn("ps-wave-bar rounded-full", barWidth, colorClass, size === "md" ? bar.height : "h-full")}
        />
      ))}
    </span>
  );
}

export function BrandLoader({
  label = "Loading…",
  hint,
  variant = "section",
  className,
}: {
  label?: string;
  hint?: string;
  variant?: "section" | "fullscreen";
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center text-center",
        variant === "fullscreen"
          ? "min-h-[60dvh] px-4 py-16"
          : "rounded-2xl border border-border/80 bg-card/60 px-6 py-14",
        className,
      )}
    >
      <div className="relative flex items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute -inset-3 rounded-2xl bg-[radial-gradient(circle,rgba(217,93,57,0.16),transparent_68%)] dark:bg-[radial-gradient(circle,rgba(226,106,70,0.22),transparent_68%)]"
        />
        <BrandMark className="ps-brand-breathe relative size-10" />
      </div>

      <div aria-hidden="true" className="mt-5 flex h-6 items-center gap-1.5">
        {BRAND_BARS.map((bar, i) => (
          <span
            key={i}
            style={{ animationDelay: bar.delay }}
            className={cn("ps-wave-bar w-1 rounded-full", bar.height, bar.tone)}
          />
        ))}
      </div>

      <p className="mt-4 text-sm font-medium text-foreground">{label}</p>
      {hint ? <p className="mt-1 max-w-xs text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div role="status" aria-live="polite" className="grid gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-2">
          <div className="h-7 w-52 animate-pulse rounded-lg bg-muted" />
          <div className="h-4 w-40 animate-pulse rounded-md bg-muted/80" />
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground">
          <VoiceWave size="xs" tone="brand" />
          Loading your workspace…
        </span>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {[0, 1].map((card) => (
          <div key={card} className="grid gap-4 rounded-xl border border-border bg-card p-5">
            <div className="grid gap-2">
              <div className="h-5 w-32 animate-pulse rounded-md bg-muted" />
              <div className="h-4 w-56 max-w-full animate-pulse rounded-md bg-muted/70" />
            </div>
            <div className="grid gap-3 pt-1">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center justify-between gap-3">
                  <div className="h-4 w-2/3 animate-pulse rounded-md bg-muted/80" />
                  <div className="h-5 w-14 animate-pulse rounded-full bg-muted/70" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 rounded-xl border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="grid gap-2">
            <div className="h-5 w-36 animate-pulse rounded-md bg-muted" />
            <div className="h-4 w-64 max-w-full animate-pulse rounded-md bg-muted/70" />
          </div>
          <div className="h-8 w-28 animate-pulse rounded-lg bg-muted" />
        </div>
        <div className="grid gap-3 pt-1">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-center justify-between gap-3 border-t border-border/60 pt-3">
              <div className="grid flex-1 gap-1.5">
                <div className="h-4 w-48 max-w-full animate-pulse rounded-md bg-muted/85" />
                <div className="h-3.5 w-64 max-w-full animate-pulse rounded-md bg-muted/60" />
              </div>
              <div className="h-5 w-16 animate-pulse rounded-full bg-muted/75" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

### Step 3: Demo Submit Button (`src/components/landing/demo-button.tsx`)

```tsx
"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VoiceWave } from "@/components/ui/loader";
import { cn } from "cn";

export function DemoSubmitButton({
  action,
  label,
  busyLabel = "Opening demo…",
  variant = "default",
  className,
}: {
  action: "/api/demo/admin" | "/api/demo/employee";
  label: string;
  busyLabel?: string;
  variant?: "default" | "outline";
  className?: string;
}) {
  const [submitting, setSubmitting] = useState(false);

  return (
    <form action={action} method="post" onSubmit={() => setSubmitting(true)} className="mt-3.5">
      <Button
        type="submit"
        variant={variant}
        disabled={submitting}
        aria-busy={submitting}
        className={cn("h-10 w-full rounded-lg sm:h-9", className)}
      >
        {submitting ? (
          <>
            <VoiceWave size="xs" />
            {busyLabel}
          </>
        ) : (
          <>
            {label}
            <ArrowRight className="ml-1 size-3.5" />
          </>
        )}
      </Button>
    </form>
  );
}
```

### Step 4: Route Loaders

**`src/app/loading.tsx`:**
```tsx
import { BrandLoader } from "@/components/ui/loader";

export default function Loading() {
  return (
    <main className="flex flex-1 items-center justify-center bg-canvas px-4">
      <BrandLoader variant="fullscreen" label="Loading PersonaStudio…" />
    </main>
  );
}
```

**`src/app/app/loading.tsx`:**
```tsx
import { SiteHeader } from "@/components/site-header";
import { DashboardSkeleton } from "@/components/ui/loader";

export default function AppLoading() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
        <DashboardSkeleton />
      </main>
    </>
  );
}
```

### Step 5: Integration Patterns by Component Type

1. **Buttons with `useActionState` / `useTransition` / `useFormStatus`:**
   ```tsx
   <Button type="submit" disabled={pending} aria-busy={pending}>
     {pending ? (
       <>
         <VoiceWave size="xs" />
         Drafting… (about 15 seconds)
       </>
     ) : (
       "Draft with AI"
     )}
   </Button>
   ```
   *(Because `VoiceWave` defaults to `tone="current"`, it automatically inherits the button's exact foreground color in both `default` and `outline` variants across Light & Dark mode.)*

2. **Pending status rows (Voice call connecting / scoring, Chat typing bubble):**
   Use `<VoiceWave size="xs" tone="brand" />` (inline bubble/pill) or `<VoiceWave size="md" tone="brand" />` (voice call status header).

---

## 5. Verification Checklist

### Automated Checks
```bash
npm run lint
npm run typecheck
npm run build
```
Confirm in `next build` output:
- `/` stays `◐ (Partial Prerender)`
- `/app` stays `◐ (Partial Prerender)`
- Zero ESLint or TypeScript errors

### Manual & Accessibility Checks
- [ ] **Light & Dark Mode:** Verify `BrandMark` flips cleanly inside `BrandLoader`, terracotta/teal bars meet contrast in both themes, and `VoiceWave` inside both primary and outline buttons is crisp.
- [ ] **Reduced Motion:** Enable `prefers-reduced-motion: reduce` in DevTools and verify bars stop oscillating while remaining visible.
- [ ] **Mobile (`375×812`):** Verify `BrandLoader`, `DashboardSkeleton`, and button pending labels (`Drafting…`, `Scoring your conversation…`) cause zero horizontal overflow.
- [ ] **Slow AI & Voice Flows:** Test **Draft with AI** (~15s), **Start voice practice** (connecting → live → hang up → scoring), **Text practice** (typing bubble → scoring), and **Try as Admin / Employee** demo buttons.
