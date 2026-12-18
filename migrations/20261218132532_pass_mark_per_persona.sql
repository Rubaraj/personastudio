-- Issue #50: each persona has its own pass mark, and the whole app uses it.
--
-- Before, the first scored attempt completed an assignment whatever its score, so the
-- dashboard and the persona page said "Completed" while the team report (pass mark 70%) said
-- "Overdue". Now an assignment is complete at its first attempt at or above the persona's
-- pass mark, and the report uses each scenario's own mark unless the admin overrides it.

-- The mark, 50-100%, default 70 (the report's old fixed default). Public, like the rubric:
-- employees see it under "How you'll be scored". Admins set it through save_persona.
alter table public.personas
  add column pass_mark integer not null default 70
  constraint personas_pass_mark_check check (pass_mark between 50 and 100);
grant insert (pass_mark) on public.personas to authenticated;
grant update (pass_mark) on public.personas to authenticated;

-- A new 12-argument save_persona. The 11-argument one stays, so the app version still running
-- during a deploy keeps working: it leaves the mark unchanged (70 for a new persona).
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
  p_call_minutes  integer,
  p_compliance    jsonb,
  p_pass_mark     integer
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
                                   rubric, voice, call_minutes, compliance, pass_mark)
        values (company, btrim(p_title), btrim(p_persona_name), btrim(p_persona_role),
                btrim(p_briefing), p_difficulty, p_rubric, p_voice, p_call_minutes,
                coalesce(p_compliance, '[]'), coalesce(p_pass_mark, 70))
        returning id into saved;
    else
      update public.personas
        set title = btrim(p_title), persona_name = btrim(p_persona_name),
            persona_role = btrim(p_persona_role), briefing = btrim(p_briefing),
            difficulty = p_difficulty, rubric = p_rubric, voice = p_voice,
            call_minutes = p_call_minutes, compliance = coalesce(p_compliance, '[]'),
            pass_mark = coalesce(p_pass_mark, pass_mark),
            updated_at = now()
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

revoke execute on function public.save_persona(uuid, text, text, text, text, text, jsonb, text, text, integer, jsonb, integer) from public, anon;
grant execute on function public.save_persona(uuid, text, text, text, text, text, jsonb, text, text, integer, jsonb, integer) to authenticated;

-- The demo team's history: same as before, except for which attempt completes an assignment.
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

    -- As in the app: the first scored session at or above the persona's pass mark completes
    -- the assignment (issue #50).
    update public.assignments a
      set completed_at = (select min(ps.ended_at) from public.practice_sessions ps
                          join public.scorecards sc on sc.session_id = ps.id
                          join public.personas p on p.id = ps.persona_id
                          where ps.persona_id = a.persona_id and ps.employee_id = a.employee_id
                            and ps.status = 'scored' and sc.overall_pct >= p.pass_mark)
      where a.company_id = company and a.employee_id in (select user_id from private.demo_team);

    return jsonb_build_object('ok', true, 'members_added', members_added, 'sessions', sessions_made);
  end
  $$;


-- Every existing assignment: complete at its first scored attempt at or above the mark (when
-- it was scored), otherwise open again.
update public.assignments a
  set completed_at = (select min(sc.created_at) from public.scorecards sc
                      join public.practice_sessions ps on ps.id = sc.session_id
                      join public.personas p on p.id = sc.persona_id
                      where sc.persona_id = a.persona_id and sc.employee_id = a.employee_id
                        and ps.status = 'scored' and sc.overall_pct >= p.pass_mark)
  where a.completed_at is distinct from
        (select min(sc.created_at) from public.scorecards sc
         join public.practice_sessions ps on ps.id = sc.session_id
         join public.personas p on p.id = sc.persona_id
         where sc.persona_id = a.persona_id and sc.employee_id = a.employee_id
           and ps.status = 'scored' and sc.overall_pct >= p.pass_mark);
