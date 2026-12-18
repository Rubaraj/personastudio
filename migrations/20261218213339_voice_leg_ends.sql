-- Issue #80: the end of one connection ("leg") of a long voice call, recorded in one step.
--
-- A long call moves to a new leg before AWS's connection limits. Before this, /api/relay/end
-- wrote the call's length (voice_seconds) even for an older leg whose end it then ignored. But
-- voice_seconds set means "the call has ended" everywhere in the app, so mid-call the session
-- looked over: its badge, the minutes left today and the "is a call still live?" check all
-- changed while the newer leg carried on. And the end of an older leg and a new leg the browser
-- never moved to ("unused") could be read at the same moment, each thinking the other would
-- score the call, so nobody did.
--
-- Now:
-- * relay_ended_leg / relay_ended_seconds note an older leg's end without ending the call;
-- * an unused leg gives its place back, and its relay_leg_at, so the relay's retry 60 seconds
--   later isn't refused as "too soon" (relay_prev_leg_at keeps the time it replaced);
-- * end_voice_leg() reads and writes the row under a lock, so the two reports take turns.

alter table public.practice_sessions
  add column relay_prev_leg_at timestamptz,
  add column relay_ended_leg integer check (relay_ended_leg between 1 and 100),
  add column relay_ended_seconds integer check (relay_ended_seconds between 0 and 36000);

-- For the server only (the relay's end report). p_leg null: an older relay that doesn't number
-- its legs, treated as the current leg. p_seconds: the whole call's length so far, already
-- capped by the caller. Returns what happened:
--   'gone'       not a voice call (or no such session)
--   'older_leg'  a newer leg carries the call; this end is noted, the call goes on
--   'leg_unused' the browser stayed on the leg before, which is still running
--   'ended'      the call is over: voice_seconds is set, and the caller scores it
create function public.end_voice_leg(p_session uuid, p_leg integer, p_seconds integer, p_unused boolean)
  returns text
  language plpgsql set search_path = ''
  as $$
  declare
    s record;
    leg integer;
    secs integer := least(greatest(coalesce(p_seconds, 0), 0), 36000);
  begin
    select ps.relay_legs, ps.relay_leg_at, ps.relay_prev_leg_at, ps.relay_ended_leg,
           ps.relay_ended_seconds, ps.voice_seconds
      into s
      from public.practice_sessions ps
      where ps.id = p_session and ps.mode = 'voice'
      for update;
    if not found then
      return 'gone';
    end if;
    leg := case when p_leg >= 1 then p_leg else s.relay_legs end;

    if coalesce(p_unused, false) then
      if leg > 1 and leg = s.relay_legs then
        update public.practice_sessions
          set relay_legs = leg - 1,
              relay_leg_at = coalesce(s.relay_prev_leg_at, s.relay_leg_at),
              relay_prev_leg_at = null
          where id = p_session;
        -- The leg before already ended while this one was starting: the call is over.
        if s.voice_seconds is null and s.relay_ended_leg = leg - 1 then
          update public.practice_sessions
            set voice_seconds = s.relay_ended_seconds
            where id = p_session;
          return 'ended';
        end if;
      end if;
      if s.voice_seconds is not null then
        return 'ended';
      end if;
      return 'leg_unused';
    end if;

    if leg < s.relay_legs then
      update public.practice_sessions
        set relay_ended_leg = greatest(coalesce(relay_ended_leg, 0), leg),
            relay_ended_seconds = greatest(coalesce(relay_ended_seconds, 0), secs),
            -- Only ever raised: a late report from an older leg can't shrink an ended call.
            voice_seconds = case when voice_seconds is null then null else greatest(voice_seconds, secs) end
        where id = p_session;
      return 'older_leg';
    end if;

    update public.practice_sessions
      set voice_seconds = greatest(coalesce(voice_seconds, 0), coalesce(relay_ended_seconds, 0), secs)
      where id = p_session;
    return 'ended';
  end
  $$;

revoke execute on function public.end_voice_leg(uuid, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.end_voice_leg(uuid, integer, integer, boolean) to service_role;
