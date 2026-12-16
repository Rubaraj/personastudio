-- Voice calls of any length: the admin sets each persona's longest call, and daily voice use
-- is limited by minutes instead of by number of calls.
--
-- Before this, every call stopped at 7 minutes, because Nova Sonic closes its stream after
-- about 8. The relay now renews that stream during the call, so the length is a choice.

-- ---------------------------------------------------------------------------
-- The persona's longest call
-- ---------------------------------------------------------------------------

-- Any whole number of minutes. 600 (10 hours) only catches typos; the daily budget below is
-- what limits cost. Demo personas keep the default: users can't edit protected personas.
alter table public.personas
  add column call_minutes integer not null default 10 check (call_minutes between 1 and 600);

-- This call's limit in seconds, fixed when the call connects: the persona's limit, or the
-- voice minutes left today, whichever is smaller.
alter table public.practice_sessions
  add column call_cap_seconds integer check (call_cap_seconds between 0 and 36000);

alter table public.practice_sessions drop constraint practice_sessions_voice_seconds_check;
alter table public.practice_sessions
  add constraint practice_sessions_voice_seconds_check check (voice_seconds between 0 and 36000);

-- ---------------------------------------------------------------------------
-- Saving a persona, now with its call length
-- ---------------------------------------------------------------------------

drop function public.save_persona(uuid, text, text, text, text, text, jsonb, text, text);

create function public.save_persona(
  p_id            uuid,
  p_title         text,
  p_persona_name  text,
  p_persona_role  text,
  p_briefing      text,
  p_difficulty    text,
  p_rubric        jsonb,
  p_instructions  text,
  p_voice         text,
  p_call_minutes  integer
) returns uuid
  language plpgsql security invoker set search_path = ''
  as $$
  declare
    company uuid := (select private.my_company_id());
    saved uuid;
  begin
    if company is null or not (select private.is_admin_of(company)) then
      raise exception 'admins only' using errcode = '42501';
    end if;

    if p_id is null then
      insert into public.personas (company_id, title, persona_name, persona_role, briefing, difficulty,
                                   rubric, voice, call_minutes)
        values (company, btrim(p_title), btrim(p_persona_name), btrim(p_persona_role),
                btrim(p_briefing), p_difficulty, p_rubric, p_voice, p_call_minutes)
        returning id into saved;
    else
      update public.personas
        set title = btrim(p_title), persona_name = btrim(p_persona_name),
            persona_role = btrim(p_persona_role), briefing = btrim(p_briefing),
            difficulty = p_difficulty, rubric = p_rubric, voice = p_voice,
            call_minutes = p_call_minutes, updated_at = now()
        where id = p_id and company_id = company
        returning id into saved;
      if saved is null then
        raise exception 'persona not found' using errcode = 'P0002';
      end if;
    end if;

    insert into public.persona_secrets (persona_id, company_id, instructions)
      values (saved, company, btrim(p_instructions))
      on conflict (persona_id)
      do update set instructions = excluded.instructions, updated_at = now();

    return saved;
  end
  $$;

revoke execute on function public.save_persona(uuid, text, text, text, text, text, jsonb, text, text, integer) from public, anon;
grant execute on function public.save_persona(uuid, text, text, text, text, text, jsonb, text, text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- The daily voice budget
-- ---------------------------------------------------------------------------

-- Seconds of voice practice left today (UTC) for an employee: the smaller of what's left of
-- their own daily minutes and of their company's. A call counts on the day it connected:
-- an ended call by how long it lasted, a call still going by its whole limit (so two calls
-- at once can't overspend). Calls that never connected use nothing.
-- For the server only (service_role, which reads every company): it starts calls and sets
-- each call's limit.
create function public.voice_seconds_left(p_user text) returns integer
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
               coalesce(ps.voice_seconds,
                        case when ps.status = 'active' then coalesce(ps.call_cap_seconds, 420) else 0 end) as used
          from public.practice_sessions ps
          where ps.company_id = company and ps.mode = 'voice'
            and ps.relay_started_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
      ) s;

    return greatest(0, least(user_budget - user_used, company_budget - company_used));
  end
  $$;

revoke execute on function public.voice_seconds_left(text) from public, anon, authenticated;
grant execute on function public.voice_seconds_left(text) to service_role;
