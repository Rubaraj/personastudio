-- Usage you can see, and a way to ask for a bigger plan (Dec 23).
--   * my_usage(): anyone in a company sees their own voice minutes (this month and today) and
--     today's AI use against the daily limits.
--   * company_usage(): a company's admins see each person's voice minutes this month and the
--     company's use today, plus any open upgrade request.
--   * request_upgrade(): an admin asks for Team or Business. The owner switches the plan with
--     scripts/plans.mjs, which also marks the request handled.

-- ---------------------------------------------------------------------------
-- 1. The daily limits in one place (used by take_ai_quota and the usage views)
-- ---------------------------------------------------------------------------

create function private.daily_cap(p_kind text, p_demo boolean, p_company boolean) returns integer
  language sql immutable set search_path = ''
  as $$
    select case p_kind
      when 'draft' then case when p_demo then 50 when p_company then 200 else 30 end
      when 'turn'  then case when p_demo then 600 when p_company then 1000 else 150 end
      when 'score' then case when p_demo then 60 when p_company then 100 else 15 end
      when 'voice' then case when p_demo then 20 when p_company then 50 else 5 end
    end
  $$;

revoke execute on function private.daily_cap(text, boolean, boolean) from public, anon, authenticated;

-- As before (database_hardening), with the numbers from daily_cap.
create or replace function private.take_ai_quota(p_user text, p_kind text) returns boolean
  language plpgsql security definer set search_path = ''
  as $$
  declare
    company uuid;
    demo boolean;
    user_limit integer;
    company_limit integer;
    used integer;
    counted integer;
  begin
    if p_user is null then
      raise exception 'not signed in' using errcode = '42501';
    end if;
    select m.company_id, c.is_demo into company, demo
      from public.members m join public.companies c on c.id = m.company_id
      where m.user_id = p_user;
    if company is null then
      raise exception 'not a member of a company' using errcode = '42501';
    end if;

    user_limit := private.daily_cap(p_kind, demo, false);
    company_limit := private.daily_cap(p_kind, demo, true);
    if user_limit is null then
      raise exception 'unknown kind' using errcode = '22023';
    end if;

    -- Held until the request's transaction ends.
    perform pg_advisory_xact_lock(hashtextextended('ai_quota:' || company::text || ':' || p_kind, 0));

    select coalesce(sum(u.count), 0) into used
      from public.ai_usage u
      where u.company_id = company and u.day = current_date and u.kind = p_kind;
    if used >= company_limit then
      return false;
    end if;

    insert into public.ai_usage as u (user_id, company_id, day, kind, count)
      values (p_user, company, current_date, p_kind, 1)
      on conflict (user_id, day, kind)
      do update set count = u.count + 1 where u.count < user_limit
      returning u.count into counted;
    return counted is not null;
  end
  $$;

revoke execute on function private.take_ai_quota(text, text) from public, anon, authenticated;

-- Voice seconds per person in a company since a moment, counted like the limit.
create function private.voice_seconds_since(p_company uuid, p_since timestamptz)
  returns table (employee_id text, used integer)
  language sql stable security definer set search_path = ''
  as $$
    select ps.employee_id,
           sum(private.call_seconds_used(ps.id, ps.status, ps.voice_seconds, ps.call_cap_seconds,
                                         ps.relay_started_at, ps.relay_leg_at))::integer
      from public.practice_sessions ps
      where ps.company_id = p_company and ps.mode = 'voice' and ps.relay_started_at >= p_since
      group by ps.employee_id
  $$;

revoke execute on function private.voice_seconds_since(uuid, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Upgrade requests
-- ---------------------------------------------------------------------------

create table public.upgrade_requests (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id) on delete cascade,
  plan_id       text not null references public.pricing_plans (id),
  requested_by  text not null,
  created_at    timestamptz not null default now(),
  handled_at    timestamptz
);

-- One open request per company; a new choice replaces the open one's plan.
create unique index upgrade_requests_one_open on public.upgrade_requests (company_id) where handled_at is null;
create index upgrade_requests_plan_idx on public.upgrade_requests (plan_id);

alter table public.upgrade_requests enable row level security;

-- Admins read their own company's requests. Nobody writes the table directly: admins go
-- through request_upgrade(), and the owner's script uses the server's access.
create policy "upgrade_requests_select_admin" on public.upgrade_requests for select
  to authenticated using ((select private.is_admin_of(company_id)));

grant select on public.upgrade_requests to authenticated;

-- An admin asks for another plan. Returns 'requested' or 'updated' (an open request now names
-- the new plan). Refuses the demo, employees, unknown or hidden plans, and the current plan.
create function public.request_upgrade(p_plan text) returns text
  language plpgsql security definer set search_path = ''
  as $$
  declare
    me text := (select auth.uid());
    company uuid;
    demo boolean;
    current_plan text;
  begin
    select m.company_id, c.is_demo, c.plan_id into company, demo, current_plan
      from public.members m join public.companies c on c.id = m.company_id
      where m.user_id = me and m.role = 'admin';
    if company is null then
      raise exception 'admins only' using errcode = '42501';
    end if;
    if demo then
      raise exception 'this is part of the shared demo' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.pricing_plans p where p.id = p_plan and p.active) then
      raise exception 'unknown plan' using errcode = '22023';
    end if;
    if p_plan = current_plan then
      raise exception 'already on this plan' using errcode = 'P0001';
    end if;

    update public.upgrade_requests
      set plan_id = p_plan, requested_by = me, created_at = now()
      where company_id = company and handled_at is null;
    if found then
      return 'updated';
    end if;
    insert into public.upgrade_requests (company_id, plan_id, requested_by)
      values (company, p_plan, me);
    return 'requested';
  end
  $$;

revoke execute on function public.request_upgrade(text) from public, anon;
grant execute on function public.request_upgrade(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. What people can see
-- ---------------------------------------------------------------------------

-- The caller's own use: voice seconds this month and today, what's left, and today's AI use.
create function public.my_usage() returns jsonb
  language plpgsql stable security definer set search_path = ''
  as $$
  declare
    me text := (select auth.uid());
    company uuid;
    demo boolean;
    monthly integer;
    month_used integer;
    today_used integer;
    budget record;
    counts jsonb;
    day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
    month_start timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  begin
    select m.company_id, c.is_demo into company, demo
      from public.members m join public.companies c on c.id = m.company_id
      where m.user_id = me;
    if company is null then
      return null;
    end if;
    select l.voice_minutes into monthly from private.plan_limits(company) l;
    select coalesce(sum(v.used), 0) into month_used from private.voice_seconds_since(company, month_start) v where v.employee_id = me;
    select coalesce(sum(v.used), 0) into today_used from private.voice_seconds_since(company, day_start) v where v.employee_id = me;
    select * into budget from private.voice_budget(me);
    select coalesce(jsonb_object_agg(u.kind, u.count), '{}') into counts
      from public.ai_usage u where u.user_id = me and u.day = current_date;

    return jsonb_build_object(
      'voice_month_seconds', month_used,
      'voice_today_seconds', today_used,
      'voice_minutes_per_month', monthly,
      'voice_day_cap_seconds', case when demo then 120 else 60 end * 60,
      'voice_day_left', budget.day_left,
      'voice_month_left', budget.month_left,
      'turns_today', coalesce((counts ->> 'turn')::integer, 0),
      'turns_cap', private.daily_cap('turn', demo, false),
      'scores_today', coalesce((counts ->> 'score')::integer, 0),
      'scores_cap', private.daily_cap('score', demo, false),
      'demo', demo
    );
  end
  $$;

revoke execute on function public.my_usage() from public, anon;
grant execute on function public.my_usage() to authenticated;

-- The company's use, for its admins: each person's voice minutes and scorecards this month,
-- the company's use today against its daily limits, and the open upgrade request.
create function public.company_usage() returns jsonb
  language plpgsql stable security definer set search_path = ''
  as $$
  declare
    company uuid;
    demo boolean;
    day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
    month_start timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
    people jsonb;
    today jsonb;
    request jsonb;
  begin
    select m.company_id, c.is_demo into company, demo
      from public.members m join public.companies c on c.id = m.company_id
      where m.user_id = (select auth.uid()) and m.role = 'admin';
    if company is null then
      raise exception 'admins only' using errcode = '42501';
    end if;

    select coalesce(jsonb_agg(jsonb_build_object(
             'user_id', m.user_id,
             'name', m.display_name,
             'email', m.email,
             'role', m.role,
             'voice_month_seconds', coalesce(v.used, 0),
             'scores_month', coalesce((select sum(u.count) from public.ai_usage u
                                        where u.user_id = m.user_id and u.company_id = company
                                          and u.kind = 'score' and u.day >= month_start::date), 0)
           ) order by coalesce(v.used, 0) desc, m.joined_at), '[]')
      into people
      from public.members m
      left join private.voice_seconds_since(company, month_start) v on v.employee_id = m.user_id
      where m.company_id = company;

    select jsonb_build_object(
             'voice_seconds', coalesce((select sum(v.used) from private.voice_seconds_since(company, day_start) v), 0),
             'voice_cap_seconds', case when demo then 120 else 600 end * 60,
             'turns', coalesce(sum(u.count) filter (where u.kind = 'turn'), 0),
             'turns_cap', private.daily_cap('turn', demo, true),
             'scores', coalesce(sum(u.count) filter (where u.kind = 'score'), 0),
             'scores_cap', private.daily_cap('score', demo, true),
             'drafts', coalesce(sum(u.count) filter (where u.kind = 'draft'), 0),
             'drafts_cap', private.daily_cap('draft', demo, true))
      into today
      from public.ai_usage u
      where u.company_id = company and u.day = current_date;

    select jsonb_build_object('plan_id', r.plan_id, 'plan_name', coalesce(p.name, r.plan_id), 'created_at', r.created_at)
      into request
      from public.upgrade_requests r left join public.pricing_plans p on p.id = r.plan_id
      where r.company_id = company and r.handled_at is null;

    return jsonb_build_object('people', people, 'today', today, 'request', request);
  end
  $$;

revoke execute on function public.company_usage() from public, anon;
grant execute on function public.company_usage() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. The owner's overview also shows open upgrade requests
-- ---------------------------------------------------------------------------

drop function public.plan_overview();

create function public.plan_overview()
  returns table (
    company_id uuid, company_name text, is_demo boolean, plan_id text,
    people integer, max_people integer,
    personas integer, max_personas integer,
    voice_minutes_per_person integer,
    voice_seconds_this_month integer,
    people_out_of_minutes integer,
    requested_plan text,
    requested_at timestamptz,
    created_at timestamptz
  )
  language sql stable security definer set search_path = ''
  as $$
    with month_use as (
      select ps.company_id, ps.employee_id,
             sum(private.call_seconds_used(ps.id, ps.status, ps.voice_seconds, ps.call_cap_seconds,
                                           ps.relay_started_at, ps.relay_leg_at))::integer as used
        from public.practice_sessions ps
        where ps.mode = 'voice'
          and ps.relay_started_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'
        group by ps.company_id, ps.employee_id
    )
    select c.id, c.name, c.is_demo, c.plan_id,
           (select count(*)::integer from public.members m where m.company_id = c.id),
           l.people,
           (select count(*)::integer from public.personas p where p.company_id = c.id),
           l.personas,
           l.voice_minutes,
           coalesce((select sum(u.used)::integer from month_use u where u.company_id = c.id), 0),
           (select count(*)::integer from month_use u
              where u.company_id = c.id and l.voice_minutes is not null and u.used >= l.voice_minutes * 60),
           r.plan_id,
           r.created_at,
           c.created_at
      from public.companies c
      cross join lateral private.plan_limits(c.id) l
      left join public.upgrade_requests r on r.company_id = c.id and r.handled_at is null
      order by c.created_at
  $$;

revoke execute on function public.plan_overview() from public, anon, authenticated;
grant execute on function public.plan_overview() to service_role;
