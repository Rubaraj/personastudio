-- Issue #43: a call whose end was never reported (the relay stopped) used to count its whole
-- limit all day, up to 60 minutes, which could lock an employee out of voice practice until
-- midnight UTC. Now:
--   * a reported call counts its reported length, as before;
--   * a call that may still be live (within its limit plus 2 minutes) holds its whole limit,
--     so parallel calls can't overrun the budget, as before;
--   * once that time is up with no report, it counts its real use: from when it connected to
--     its last sign of life (the last saved line, or the last connection), within its limit.
-- Same signature, so the grants (service_role only) are kept.

create or replace function public.voice_seconds_left(p_user text) returns integer
  language plpgsql stable security invoker set search_path = ''
  as $$
  declare
    company uuid;
    demo boolean;
    user_budget integer;
    company_budget integer;
    user_used integer;
    company_used integer;
  begin
    select m.company_id, c.is_demo into company, demo
      from public.members m join public.companies c on c.id = m.company_id
      where m.user_id = p_user;
    if company is null then
      return 0;
    end if;

    -- Daily minutes. The demo company is shared by every visitor, so it has one shared budget.
    user_budget    := case when demo then 120 else 60 end * 60;
    company_budget := case when demo then 120 else 600 end * 60;

    select
      coalesce(sum(used) filter (where s.employee_id = p_user), 0),
      coalesce(sum(used), 0)
      into user_used, company_used
      from (
        select ps.employee_id,
               case
                 when ps.voice_seconds is not null then ps.voice_seconds
                 when ps.status = 'active'
                      and ps.relay_started_at
                          + make_interval(secs => coalesce(ps.call_cap_seconds, 420) + 120) > now()
                   then coalesce(ps.call_cap_seconds, 420)
                 else least(
                   coalesce(ps.call_cap_seconds, 420),
                   greatest(0, extract(epoch from (
                     greatest(
                       (select max(m.created_at) from public.messages m where m.session_id = ps.id),
                       ps.relay_leg_at,
                       ps.relay_started_at
                     ) - ps.relay_started_at))::integer))
               end as used
          from public.practice_sessions ps
          where ps.company_id = company and ps.mode = 'voice'
            and ps.relay_started_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
      ) s;

    return greatest(0, least(user_budget - user_used, company_budget - company_used));
  end
  $$;
