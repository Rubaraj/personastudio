-- Issue #46: the scoring lock gets its own time.
--
-- Moving a session to 'scoring' is the lock that makes it scored only once. A lock older than
-- 2 minutes (a crash mid-way) may be taken over. That age was read from ended_at, which keeps
-- the conversation's real end, so a retry after a failed scoring looked stale at once and a
-- second click could take the lock while the first was still scoring (charging twice). Now
-- every move into 'scoring' stamps scoring_started_at, the takeover reads that, and ended_at
-- is never moved. Only the server writes it (signed-in users may only read practice_sessions).
alter table public.practice_sessions add column scoring_started_at timestamptz;

-- Sessions being scored right now keep a lock age, as before.
update public.practice_sessions
  set scoring_started_at = coalesce(ended_at, started_at)
  where status = 'scoring';
