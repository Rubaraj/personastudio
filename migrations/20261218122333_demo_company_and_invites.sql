-- The shared demo's company name and invite links are protected too (issue #47).
--
-- Personas, members, assignments and hidden instructions in the demo were already protected
-- (20261214171920_protected_demo.sql), but a visitor signed in as the demo admin could still
-- rename the demo company through the Data API, turn off its invite link, or make new invite
-- links that let anyone join the shared demo with their own account. Now:
-- - users can't change or delete the demo company (the server still can);
-- - users can't create, change or turn off invite links in the demo company;
-- - repair_demo() puts the company name back and keeps one active invite link;
-- - repair_demo() and refresh_demo_team() take an advisory lock, so overlapping runs (a retry
--   while a slow run is still going) can't duplicate the sample team's history.
-- Applied migrations are never edited, so both functions are replaced here.

create function private.refuse_demo_company_change() returns trigger
  language plpgsql set search_path = ''
  as $$
  begin
    if old.is_demo and current_user in ('authenticated', 'anon') then
      raise exception 'This is part of the shared demo and can''t be changed. Create your own company to try this.'
        using errcode = '42501';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end
  $$;

create trigger companies_demo_protected before update or delete on public.companies
  for each row execute function private.refuse_demo_company_change();

create function private.refuse_demo_invite_change() returns trigger
  language plpgsql set search_path = ''
  as $$
  declare
    target uuid := case when tg_op = 'DELETE' then old.company_id else new.company_id end;
  begin
    if current_user in ('authenticated', 'anon')
       and exists (select 1 from public.companies c where c.id = target and c.is_demo) then
      raise exception 'Invite links in the shared demo are managed for you. Create your own company to invite your team.'
        using errcode = '42501';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end
  $$;

create trigger invites_demo_protected before insert or update or delete on public.invites
  for each row execute function private.refuse_demo_invite_change();

create or replace function public.repair_demo() returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
  declare
    company uuid;
    v_admin text;
    v_employee text;
    person record;
    s record;
    pid uuid;
    fixed integer;
    members_restored integer := 0;
    personas_restored integer := 0;
    assignments_restored integer := 0;
    sessions_cleared integer := 0;
    skipped text[] := '{}';
    company_renamed integer := 0;
    invite_created integer := 0;
  begin
    -- One repair at a time (EventBridge retries can overlap a slow run).
    perform pg_advisory_xact_lock(hashtext('personastudio.repair_demo'));
    select c.id into company from public.companies c where c.is_demo order by c.created_at limit 1;
    if company is null then
      return jsonb_build_object('ok', false, 'reason', 'no demo company');
    end if;

    -- Avery and Jordan, back in the demo company with their roles.
    for person in select * from private.demo_people loop
      if exists (select 1 from public.members m where m.user_id = person.user_id and m.company_id <> company) then
        skipped := skipped || ('demo ' || person.role || ' belongs to another company');
        continue;
      end if;
      insert into public.members (company_id, user_id, role, display_name, email, protected)
        values (company, person.user_id, person.role, person.display_name, person.email, true)
        on conflict (company_id, user_id) do nothing;
      get diagnostics fixed = row_count;
      members_restored := members_restored + fixed;
      update public.members m set role = person.role, protected = true
        where m.company_id = company and m.user_id = person.user_id
          and (m.role is distinct from person.role or not m.protected);
      get diagnostics fixed = row_count;
      members_restored := members_restored + fixed;
    end loop;

    select user_id into v_admin from private.demo_people where role = 'admin';
    select user_id into v_employee from private.demo_people where role = 'employee';
    if v_admin is null then
      return jsonb_build_object('ok', false, 'reason', 'demo people not registered (run scripts/seed-demo.mjs)');
    end if;

    -- The three demo personas, exactly as seeded, with their hidden instructions.
    for s in select * from private.demo_seed order by demo_key loop
      select p.id into pid from public.personas p where p.company_id = company and p.demo_key = s.demo_key;
      if pid is null then
        insert into public.personas (company_id, title, persona_name, persona_role, briefing, difficulty,
                                     rubric, compliance, voice, created_by, demo_key, protected)
          values (company, s.title, s.persona_name, s.persona_role, s.briefing, s.difficulty,
                  s.rubric, s.compliance, s.voice, v_admin, s.demo_key, true)
          returning id into pid;
        personas_restored := personas_restored + 1;
      else
        update public.personas p
          set title = s.title, persona_name = s.persona_name, persona_role = s.persona_role,
              briefing = s.briefing, difficulty = s.difficulty, rubric = s.rubric, compliance = s.compliance,
              voice = s.voice, archived_at = null, protected = true, updated_at = now()
          where p.id = pid
            and (p.title, p.persona_name, p.persona_role, p.briefing, p.difficulty, p.rubric, p.compliance,
                 p.voice, p.archived_at, p.protected)
                is distinct from
                (s.title, s.persona_name, s.persona_role, s.briefing, s.difficulty, s.rubric, s.compliance,
                 s.voice, null::timestamptz, true);
        get diagnostics fixed = row_count;
        personas_restored := personas_restored + fixed;
      end if;

      insert into public.persona_secrets (persona_id, company_id, instructions)
        values (pid, company, s.instructions)
        on conflict (persona_id) do update set instructions = excluded.instructions, updated_at = now()
        where public.persona_secrets.instructions is distinct from excluded.instructions;
      get diagnostics fixed = row_count;
      personas_restored := personas_restored + fixed;

      if s.assign_to_employee and v_employee is not null
         and exists (select 1 from public.members m where m.company_id = company and m.user_id = v_employee) then
        insert into public.assignments (company_id, persona_id, employee_id, assigned_by, protected)
          values (company, pid, v_employee, v_admin, true)
          on conflict (persona_id, employee_id) do update set protected = true
          where not public.assignments.protected;
        get diagnostics fixed = row_count;
        assignments_restored := assignments_restored + fixed;
      end if;
    end loop;

    -- The demo company's name, as seeded.
    update public.companies c set name = 'Northwind Support (Demo)'
      where c.id = company and c.name is distinct from 'Northwind Support (Demo)';
    get diagnostics company_renamed = row_count;

    -- An active invite link, so the admin page always shows one (links expire after 30 days).
    if not exists (select 1 from public.invites i
                   where i.company_id = company and i.revoked_at is null and i.expires_at > now() + interval '1 day') then
      insert into public.invites (company_id, created_by) values (company, v_admin);
      invite_created := 1;
    end if;

    -- Voice sessions that never connected hold nothing anyone said: clear them after a day.
    delete from public.practice_sessions ps
      where ps.company_id = company and ps.mode = 'voice' and ps.status = 'active'
        and ps.relay_started_at is null and ps.started_at < now() - interval '24 hours'
        and not exists (select 1 from public.messages msg where msg.session_id = ps.id);
    get diagnostics sessions_cleared = row_count;

    return jsonb_build_object(
      'ok', true,
      'members_restored', members_restored,
      'personas_restored', personas_restored,
      'assignments_restored', assignments_restored,
      'sessions_cleared', sessions_cleared,
      'company_renamed', company_renamed,
      'invite_created', invite_created,
      'skipped', to_jsonb(skipped)
    );
  end
  $$;

create or replace function public.refresh_demo_team() returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
  declare
    company uuid;
    v_admin text;
    s record;
    t record;
    pid uuid;
    sid uuid;
    started timestamptz;
    crit jsonb;
    avg_score numeric;
    members_added integer := 0;
    sessions_made integer := 0;
    fixed integer;
  begin
    -- One rebuild at a time: two overlapping runs would each insert the whole history.
    perform pg_advisory_xact_lock(hashtext('personastudio.refresh_demo_team'));
    select c.id into company from public.companies c where c.is_demo order by c.created_at limit 1;
    select user_id into v_admin from private.demo_people where role = 'admin';
    if company is null or v_admin is null then
      return jsonb_build_object('ok', false, 'reason', 'no demo company or demo admin yet');
    end if;

    -- The six sample employees, in the demo company and protected.
    insert into public.members (company_id, user_id, role, display_name, email, protected)
      select company, d.user_id, 'employee', d.display_name, d.email, true
      from private.demo_team d
      where not exists (select 1 from public.members m where m.user_id = d.user_id)
      order by d.sort;
    get diagnostics members_added = row_count;
    update public.members m set role = 'employee', display_name = d.display_name, email = d.email, protected = true
      from private.demo_team d
      where m.user_id = d.user_id and m.company_id = company
        and (m.role, m.display_name, m.email, m.protected) is distinct from ('employee', d.display_name, d.email, true);

    -- Their history and their seeded assignments, rebuilt so the dates stay recent. An
    -- assignment a visitor gave a sample person stays (the seeded one takes its place if both
    -- are for the same persona).
    delete from public.practice_sessions ps
      where ps.company_id = company and ps.employee_id in (select user_id from private.demo_team);
    delete from public.assignments a
      where a.company_id = company and a.protected
        and a.employee_id in (select user_id from private.demo_team);

    insert into public.assignments (company_id, persona_id, employee_id, due_on, assigned_by, completed_at, protected)
      select company, p.id, da.user_id,
             case when da.due_in_days is null then null else current_date + da.due_in_days end,
             v_admin, null, true
      from private.demo_team_assignments da
      join public.personas p on p.company_id = company and p.demo_key = da.demo_key
      join public.members m on m.company_id = company and m.user_id = da.user_id
      on conflict (persona_id, employee_id) do update set due_on = excluded.due_on, protected = true;

    for s in select * from private.demo_team_sessions order by id loop
      select p.id into pid from public.personas p where p.company_id = company and p.demo_key = s.demo_key;
      continue when pid is null
        or not exists (select 1 from public.members m where m.company_id = company and m.user_id = s.user_id);
      select * into t from private.demo_team_templates where demo_key = s.demo_key and level = s.level;
      started := date_trunc('minute', now() - make_interval(secs => s.days_ago * 86400));

      insert into public.practice_sessions (company_id, persona_id, employee_id, mode, status, replies,
                                            started_at, ended_at, relay_started_at, voice_seconds, call_cap_seconds)
        values (company, pid, s.user_id,
                case when s.voice_seconds is null then 'text' else 'voice' end, 'scored',
                (select count(*) from jsonb_array_elements(t.lines) l where l->>'speaker' = 'persona'),
                started,
                started + make_interval(secs => coalesce(s.voice_seconds, 300 + jsonb_array_length(t.lines) * 25)),
                case when s.voice_seconds is null then null else started end,
                s.voice_seconds,
                case when s.voice_seconds is null then null else 600 end)
        returning id into sid;

      insert into public.messages (session_id, company_id, employee_id, seq, speaker, text, created_at)
        select sid, company, s.user_id, (l.n - 1)::integer, l.v->>'speaker', l.v->>'text',
               started + make_interval(secs => (l.n - 1) * 20)
        from jsonb_array_elements(t.lines) with ordinality as l(v, n);

      -- The score shift nudges the 1st and 3rd skills, so attempts on one template differ.
      select jsonb_agg(
               case when (c.n % 2) = 1
                    then jsonb_set(c.v, '{score}', to_jsonb(greatest(1, least(5, (c.v->>'score')::integer + s.score_shift))))
                    else c.v end
               order by c.n)
        into crit
        from jsonb_array_elements(t.criteria) with ordinality as c(v, n);
      select avg((c->>'score')::numeric) into avg_score from jsonb_array_elements(crit) c;

      insert into public.scorecards (session_id, company_id, employee_id, persona_id, overall_pct, criteria,
                                     summary, tips, compliance, model, created_at)
        values (sid, company, s.user_id, pid, round(avg_score / 5 * 100)::integer, crit,
                t.summary, t.tips, t.compliance, 'demo-sample',
                started + make_interval(secs => coalesce(s.voice_seconds, 300 + jsonb_array_length(t.lines) * 25) + 15));
      sessions_made := sessions_made + 1;
    end loop;

    -- As in the app: the first scored session completes the assignment.
    update public.assignments a
      set completed_at = (select min(ps.ended_at) from public.practice_sessions ps
                          where ps.persona_id = a.persona_id and ps.employee_id = a.employee_id and ps.status = 'scored')
      where a.company_id = company and a.employee_id in (select user_id from private.demo_team);

    return jsonb_build_object('ok', true, 'members_added', members_added, 'sessions', sessions_made);
  end
  $$;

select public.repair_demo();
