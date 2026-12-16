-- Long voice calls: the browser moves a call to a new relay connection before AWS's limits
-- (AgentCore ends a WebSocket after 60 minutes, and a relay session at its maxLifetime).
-- Each connection is a "leg". The first leg connects with a normal ticket; later legs use a
-- continuation ticket, issued only to the call's own employee while the call is in progress.

-- A continuation ticket joins a call already in progress (a normal ticket starts one).
alter table public.voice_tickets
  add column continuation boolean not null default false;

-- How many legs the call has had, and when the latest one connected. The server limits both,
-- so a call can't be split into many connections at once.
alter table public.practice_sessions
  add column relay_legs integer not null default 0 check (relay_legs between 0 and 100),
  add column relay_leg_at timestamptz;

-- No new grants: signed-in users may only read practice_sessions (and not voice_tickets at
-- all); only the server writes these columns.
