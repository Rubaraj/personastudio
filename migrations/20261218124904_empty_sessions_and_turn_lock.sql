-- Issue #45: two fixes for practice sessions.

-- 1. A session where the employee never spoke is marked 'empty' instead of being deleted, so
--    the voice minutes its call used (voice_seconds) still count in voice_seconds_left().
--    The app leaves empty sessions out of every list; the report only reads scored ones.
alter table public.practice_sessions drop constraint practice_sessions_status_check;
alter table public.practice_sessions add constraint practice_sessions_status_check
  check (status in ('active', 'scoring', 'scored', 'score_failed', 'empty'));

-- 2. One text turn at a time. The server sets turn_started_at (only on an active session, and
--    only if no other reply is on its way) before saving the employee's message, and clears it
--    once the persona's reply is saved or has failed. A second message meanwhile, from another
--    tab or a double send, is refused. A lock older than 45 seconds is stale: a reply gives up
--    after 30. Only the server writes it (signed-in users may only read practice_sessions).
alter table public.practice_sessions add column turn_started_at timestamptz;
