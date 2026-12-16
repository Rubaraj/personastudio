# Voice relay

A small Python program that connects an employee's browser to Amazon Nova 2.5 Sonic for live voice practice. It runs on **Amazon Bedrock AgentCore Runtime** in us-east-1, with one relay per environment (preview and production).

```
Browser (mic + speaker)  ⇄  voice relay (AgentCore)  ⇄  Nova 2.5 Sonic
        │                          │
        └── signed 60-second link  └── /api/relay/claim | turn | end  (shared secret)
            from the app server
```

## How a call works

1. The employee presses **Start the call**. The app server makes a **one-time ticket** and stores only its hash. It then signs a 60-second WebSocket link to the relay (SigV4, with the app's own role) and gives the link to the browser. The ticket and session id are inside the signature, so the browser can't change them.
2. The relay reads the ticket and calls `/api/relay/claim`, which returns the persona's prompt (hidden instructions included), voice, opening cue and time left. The ticket then can't be used again. The hidden instructions never pass through the browser.
3. The relay opens a Nova Sonic stream. The persona speaks first, and from then on the relay passes audio both ways: 16 kHz from the microphone, 24 kHz from the persona. It sends captions to the browser and saves each finished line through `/api/relay/turn`.
   - **Fresh streams mid-call.** Sonic closes a stream after about 8 minutes, so every 6 minutes (`SONIC_SWAP_AFTER`, seconds) the relay waits for a quiet moment (no persona audio playing, a quiet microphone, no question waiting for an answer) and moves the call to a new stream, at 7 minutes regardless. The new stream gets the conversation so far as history (it starts with an employee line, as AWS requires). Microphone audio that arrives during the switch, and words Sonic hadn't transcribed yet, are replayed into it once, in order. Log line: `sonic swap (renew): after 361s, took 0.5s, history 22 messages`.
   - **Dropped streams.** If Sonic ends the current stream early (it sometimes says "Invalid input request"), the relay opens a new one the same way and asks the persona to pick up where it left off (`resumeCue`). After 3 drops in a call, the call ends and is scored.
   - **Echo filter.** On a phone speaker the microphone can pick up the persona's voice, and Sonic transcribes it as the employee. An employee line spoken while the persona's audio was playing, with at least 70% of its words (3 or more) appearing in order in her lines from the last 20 seconds, isn't saved; the relay sends `{"type":"drop-caption"}` so the browser takes the caption back. Log line: `echo dropped: N words`. The browser prevents most echoes in the first place: on Chrome it plays the persona through a local WebRTC loopback, so Chrome's echo cancelling removes it, and on phones it sends silence while the persona talks unless the employee clearly talks over her.
4. **Leak guard:** the same checks as text chat (`leak_guard.py`, a port of `leakChecker()` in `src/lib/roleplay-core.ts`) run on each persona sentence *before* its audio plays. If a sentence fails, the relay drops its audio and shows and saves a stand-in line instead. Both guards are tested against `src/lib/leak-cases.json`.
5. 30 seconds before the call's limit, the persona is asked to wrap up naturally, and at the limit the call ends. The limit is the persona's own (set by the admin), within today's voice minutes. When it claims a call, the relay says how long one connection can run (`maxCallSeconds`) and that it can hand a longer call over (`handover`); the app answers whether its browser can (`handover`). A relay that says neither is kept to 7 minutes.
   - **Handover to a new connection ("leg").** AgentCore ends a session at the runtime's maxLifetime and a WebSocket after 60 minutes, so one connection lasts at most `SESSION_MAX_SECONDS` (set it to the runtime's maxLifetime; never more than 3600). Before that (`HANDOVER_AFTER`, default 5 minutes before the end), at a quiet moment, the relay saves every line and sends `{"type":"handover"}`. The browser asks for a continuation link (`/api/practice/<id>/voice-link` with `{"continue": true}`), opens it alongside, and once the new leg says "ready", moves the microphone there and sends `handover-done` on the old one. The old leg then closes without ending the call. The new leg claims with a continuation ticket: same limit and clock, the transcript so far as history, no opening line. If the handover fails, the call stays on the old leg and the relay asks again a minute later; a leg that reaches its end without handing over ends the call, which is scored.
   - Each leg is its own AgentCore session (`<session id>-leg2`, …), so no session outlives maxLifetime. The server limits legs: at least 2 minutes apart, and at most one per 10 minutes of the call's limit, plus two.
6. **The server scores every call.** However a call ends (hang-up, time, or a dropped connection), the relay first tells the browser, then reports to `/api/relay/end`, which records the length and scores the call there and then (or clears it if the employee never spoke). The relay waits up to 45 seconds for that answer, so a call is scored even when the browser is gone.
7. **One session is one call.** A dropped call can't be rejoined: a normal ticket only works while `relay_started_at` is empty, and the link endpoint refuses one for a call that has started. Only a handover the relay asked for joins a call in progress (a continuation ticket, issued only to the call's own employee). A new call is a new session.

## Run it on a laptop

```bash
python -m venv relay/.venv
relay/.venv/Scripts/python -m pip install -r relay/requirements.txt pytest
# relay/.env.local (git-ignored): RELAY_SECRET=<same as the app's .env.local>, APP_URL=http://localhost:3000, RELAY_LOCAL=1
# AWS access: your normal AWS sign-in (`aws login`) is enough; the relay reads it through boto3.
relay/.venv/Scripts/python relay/app.py      # serves ws://localhost:8080/ws and /ping
relay/.venv/Scripts/python -m pytest relay/  # leak guard, turn-taking, stream renewal (fake streams, no AWS)
```

The app's `.env.local` needs `RELAY_LOCAL_URL=ws://localhost:8080/ws` and the same `RELAY_SECRET`.

To test stream renewal and handovers without waiting, start the relay with `SONIC_SWAP_AFTER=60 SESSION_MAX_SECONDS=300 HANDOVER_AFTER=150` and run `scripts/voice-long-call.mjs`: a scripted 7-minute call (new stream every minute, new connection every 2.5 minutes) that checks every line arrives once and in order; about 9 cents.

## On AWS (per environment)

| Piece | Name | What it may do |
|---|---|---|
| AgentCore runtime | `personastudio_relay_<env>` | Code zip, Python 3.13, ARM64, entry point `app.py`; passes through the `...-Custom-Ticket` header |
| Execution role | `personastudio-relay-<env>` | Stream to Nova Sonic in us-east-1, read its one secret, write its logs |
| Secret | `personastudio/relay-<env>` (Secrets Manager, us-east-1) | Shared with the app as the Amplify secret `RELAY_SECRET` |
| App role permission | `personastudio-voice-relay` on the environment's app role | `InvokeAgentRuntimeWithWebSocketStream` on that environment's runtime only |
| App variable | `RELAY_RUNTIME_ARN` | Which runtime the app signs links for |

The runtime's environment variables are `APP_URL`, `RELAY_SECRET_ARN`, `SONIC_MODEL_ID` (`amazon.nova-2-5-sonic`) and `SONIC_REGION`. The code zip is built with `pip install --platform manylinux2014_aarch64 --only-binary=:all: -r relay/requirements.txt`. It holds those packages plus `app.py` and `leak_guard.py`.

Cost: nothing while idle. Nova 2.5 Sonic costs about $0.012 a minute (measured; see `docs/COSTS.md`). The $75 budget switch blocks both Sonic and the relay.
