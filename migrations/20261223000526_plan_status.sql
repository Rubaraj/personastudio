-- The caller's company plan and how much of it is used, for its admins: the Team card ("4 of 5
-- people · Starter plan"), the "New persona" button and the check before an AI draft. Admins
-- only, because an employee shouldn't learn how many personas exist beyond what's assigned to
-- them. Limits are null when unlimited (and always for the shared demo).
create function public.my_plan()
  returns table (
    plan_id text, plan_name text,
    people integer, max_people integer,
    personas integer, max_personas integer,
    voice_minutes integer
  )
  language plpgsql stable security definer set search_path = ''
  as $$
  declare
    company uuid;
  begin
    select m.company_id into company
      from public.members m
      where m.user_id = (select auth.uid()) and m.role = 'admin';
    if company is null then
      raise exception 'admins only' using errcode = '42501';
    end if;
    return query
      select l.plan_id,
             coalesce(p.name, initcap(l.plan_id)),
             (select count(*)::integer from public.members m where m.company_id = company),
             l.people,
             (select count(*)::integer from public.personas x where x.company_id = company),
             l.personas,
             l.voice_minutes
        from private.plan_limits(company) l
        left join public.pricing_plans p on p.id = l.plan_id;
  end
  $$;

revoke execute on function public.my_plan() from public, anon;
grant execute on function public.my_plan() to authenticated;
