-- Every company is on a plan, and the plan's limits are enforced (Dec 22).
--   * companies.plan_id: Starter by default. Admins can't change it (they may only rename the
--     company); only the server (service_role) does, through the owner's scripts/plans.mjs.
--   * People and personas: a company at its plan's limit can't add more. A company already over
--     it keeps everything; it just can't add more until it's under the limit or on a bigger plan.
--   * Voice minutes: each person gets the plan's minutes per calendar month (UTC), on top of the
--     daily safety caps that were already there.
--   * The shared demo company is exempt from plan limits and keeps its own daily budget.

-- ---------------------------------------------------------------------------
-- 1. The plan, and Starter's voice trial
-- ---------------------------------------------------------------------------

alter table public.companies
  add column plan_id text not null default 'starter' references public.pricing_plans (id);
-- No grant: authenticated keeps "update (name)" only.

create index companies_plan_idx on public.companies (plan_id);

-- Starter gets a 10-minute voice trial per person each month. "employees" counts everyone in
-- the company, admins included, so the line says "people".
update public.pricing_plans
  set limits = limits || '{"voice_minutes_per_employee": 10}'::jsonb,
      features = '["Up to 5 people, admins included", "3 personas", "AI persona drafting", "Text practice with evidence-based scorecards", "10 voice minutes per person each month to try live calls", "Team results for admins"]'::jsonb,
      updated_at = now()
  where id = 'starter';

-- ---------------------------------------------------------------------------
-- 2. A company's limits (null = unlimited)
-- ---------------------------------------------------------------------------

-- Reads the plan even if it was later hidden from the pricing page. A plan missing a number
-- counts as unlimited for that number; the demo company is unlimited.
create function private.plan_limits(p_company uuid)
  returns table (plan_id text, people integer, personas integer, voice_minutes integer)
  language sql stable security definer set search_path = ''
  as $$
    select c.plan_id,
           case when c.is_demo then null else (p.limits ->> 'employees')::integer end,
           case when c.is_demo then null else (p.limits ->> 'personas')::integer end,
           case when c.is_demo then null else (p.limits ->> 'voice_minutes_per_employee')::integer end
      from public.companies c
      left join public.pricing_plans p on p.id = c.plan_id
      where c.id = p_company
  $$;

revoke execute on function private.plan_limits(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. People and persona limits
-- ---------------------------------------------------------------------------

-- Locks the company row first, so two joins at the same moment wait for each other and can't
-- both take the last place.
create function private.check_people_limit() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
  declare
    max_people integer;
    current_people integer;
  begin
    perform 1 from public.companies c where c.id = new.company_id for update;
    select l.people into max_people from private.plan_limits(new.company_id) l;
    if max_people is null then
      return new;
    end if;
    select count(*) into current_people from public.members m where m.company_id = new.company_id;
    if current_people >= max_people then
      raise exception 'plan limit: people' using errcode = 'P0001';
    end if;
    return new;
  end
  $$;

revoke execute on function private.check_people_limit() from public, anon, authenticated;

create trigger members_people_limit
  before insert on public.members
  for each row execute function private.check_people_limit();

-- New personas only: editing one never hits the limit.
create function private.check_persona_limit() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
  declare
    max_personas integer;
    current_personas integer;
  begin
    perform 1 from public.companies c where c.id = new.company_id for update;
    select l.personas into max_personas from private.plan_limits(new.company_id) l;
    if max_personas is null then
      return new;
    end if;
    select count(*) into current_personas from public.personas p where p.company_id = new.company_id;
    if current_personas >= max_personas then
      raise exception 'plan limit: personas' using errcode = 'P0001';
    end if;
    return new;
  end
  $$;

revoke execute on function private.check_persona_limit() from public, anon, authenticated;

create trigger personas_persona_limit
  before insert on public.personas
  for each row execute function private.check_persona_limit();

-- ---------------------------------------------------------------------------
-- 4. Voice minutes: daily caps plus the plan's monthly minutes
-- ---------------------------------------------------------------------------

-- How many seconds one voice call counts for (moved here unchanged from voice_seconds_left, so
-- the limits and the usage pages count the same way):
--   * a reported call counts its reported length;
--   * a call that may still be live (within its limit plus 2 minutes) holds its whole limit;
--   * after that with no report, it counts from when it connected to its last sign of life.
create function private.call_seconds_used(
  p_session uuid, p_status text, p_voice_seconds integer, p_cap integer,
  p_started timestamptz, p_leg_at timestamptz
) returns integer
  language sql stable security definer set search_path = ''
  as $$
    select case
      when p_voice_seconds is not null then p_voice_seconds
      when p_status = 'active'
           and p_started + make_interval(secs => coalesce(p_cap, 420) + 120) > now()
        then coalesce(p_cap, 420)
      else least(
        coalesce(p_cap, 420),
        greatest(0, extract(epoch from (
          greatest(
            (select max(m.created_at) from public.messages m where m.session_id = p_session),
            p_leg_at,
            p_started
          ) - p_started))::integer))
    end
  $$;

revoke execute on function private.call_seconds_used(uuid, text, integer, integer, timestamptz, timestamptz)
  from public, anon, authenticated;

-- What's left today (the person's and the company's daily caps) and this month (the plan's
-- minutes, null = unlimited), in seconds.
create function private.voice_budget(p_user text)
  returns table (day_left integer, month_left integer)
  language plpgsql stable security definer set search_path = ''
  as $$
  declare
    company uuid;
    demo boolean;
    monthly integer;
    user_budget integer;
    company_budget integer;
    user_today integer;
    company_today integer;
    user_month integer;
    day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
    month_start timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  begin
    select m.company_id, c.is_demo into company, demo
      from public.members m join public.companies c on c.id = m.company_id
      where m.user_id = p_user;
    if company is null then
      day_left := 0;
      month_left := 0;
      return next;
      return;
    end if;

    -- Daily minutes, as before. The demo company is shared by every visitor: one shared budget.
    user_budget    := case when demo then 120 else 60 end * 60;
    company_budget := case when demo then 120 else 600 end * 60;
    select l.voice_minutes into monthly from private.plan_limits(company) l;

    select
      coalesce(sum(used) filter (where s.employee_id = p_user and s.relay_started_at >= day_start), 0),
      coalesce(sum(used) filter (where s.relay_started_at >= day_start), 0),
      coalesce(sum(used) filter (where s.employee_id = p_user), 0)
      into user_today, company_today, user_month
      from (
        select ps.employee_id, ps.relay_started_at,
               private.call_seconds_used(ps.id, ps.status, ps.voice_seconds, ps.call_cap_seconds,
                                         ps.relay_started_at, ps.relay_leg_at) as used
          from public.practice_sessions ps
          where ps.company_id = company and ps.mode = 'voice'
            and ps.relay_started_at >= least(day_start, month_start)
      ) s;

    day_left := greatest(0, least(user_budget - user_today, company_budget - company_today));
    month_left := case when monthly is null then null else greatest(0, monthly * 60 - user_month) end;
    return next;
  end
  $$;

revoke execute on function private.voice_budget(text) from public, anon, authenticated;

-- Same signature as before, so start_voice_call, the relay's claim and the pages follow it.
create or replace function public.voice_seconds_left(p_user text) returns integer
  language sql stable security definer set search_path = ''
  as $$
    select least(b.day_left, coalesce(b.month_left, b.day_left)) from private.voice_budget(p_user) b
  $$;

-- Which limit is the tighter one: 'month' (the plan's minutes) or 'day' (the daily caps). Used
-- to word the message once minutes run out.
create function public.voice_limit_reason(p_user text) returns text
  language sql stable security definer set search_path = ''
  as $$
    select case when b.month_left is not null and b.month_left <= b.day_left then 'month' else 'day' end
      from private.voice_budget(p_user) b
  $$;

revoke execute on function public.voice_limit_reason(text) from public, anon, authenticated;
grant execute on function public.voice_limit_reason(text) to service_role;

-- voice_seconds_left keeps its grants (service_role only); restated so they're visible here.
revoke execute on function public.voice_seconds_left(text) from public, anon, authenticated;
grant execute on function public.voice_seconds_left(text) to service_role;
