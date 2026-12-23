-- Every company's plan and usage, for the owner's scripts/plans.mjs only (service_role, signed
-- with the owner's AWS sign-in). Voice minutes this month are counted the same way as the limit
-- (private.call_seconds_used).
create function public.plan_overview()
  returns table (
    company_id uuid, company_name text, is_demo boolean, plan_id text,
    people integer, max_people integer,
    personas integer, max_personas integer,
    voice_minutes_per_person integer,
    voice_seconds_this_month integer,
    people_out_of_minutes integer,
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
           c.created_at
      from public.companies c
      cross join lateral private.plan_limits(c.id) l
      order by c.created_at
  $$;

revoke execute on function public.plan_overview() from public, anon, authenticated;
grant execute on function public.plan_overview() to service_role;
