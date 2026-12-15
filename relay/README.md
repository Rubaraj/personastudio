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
4. **Leak guard:** the same checks as text chat (`leak_guard.py`, a port of `leakChecker()` in `src/lib/roleplay-core.ts`) run on each persona sentence *before* its audio plays. If a sentence fails, the relay drops its audio and shows and saves a stand-in line instead. Both guards are tested against `src/lib/leak-cases.json`.
5. At 6:30 the persona is asked to wrap up naturally, and at 7:00 the call ends.
6. **The server scores every call.** However a call ends (hang-up, time, or a dropped connection), the relay first tells the browser, then reports to `/api/relay/end`, which records the length and scores the call there and then (or clears it if the employee never spoke). The relay waits up to 45 seconds for that answer, so a call is scored even when the browser is gone.
7. **One session is one call.** A session can't be reconnected: `/api/relay/claim` only works while `relay_started_at` is empty, and the link endpoint refuses a call that has started. A new call is a new session.

## Run it on a laptop

```bash
python -m venv relay/.venv
relay/.venv/Scripts/python -m pip install -r relay/requirements.txt pytest
# relay/.env.local (git-ignored): RELAY_SECRET=<same as the app's .env.local>, APP_URL=http://localhost:3000, RELAY_LOCAL=1
# AWS access: your normal AWS sign-in (`aws login`) is enough; the relay reads it through boto3.
relay/.venv/Scripts/python relay/app.py      # serves ws://localhost:8080/ws and /ping
relay/.venv/Scripts/python -m pytest relay/  # leak guard against the shared cases
```

The app's `.env.local` needs `RELAY_LOCAL_URL=ws://localhost:8080/ws` and the same `RELAY_SECRET`.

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
