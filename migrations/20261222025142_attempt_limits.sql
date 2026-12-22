-- Attempt limits: admins decide how many times an employee may practise a persona.
--
-- Rules, in plain words:
--   * Each persona has a default: empty means unlimited (as before), or 1 to 50 attempts.
--   * An assignment can set its own number for that one person (e.g. an extra try). Empty means
--     "use the persona's default".
--   * Every started session counts, except one where nothing was said ("empty").
--   * Admins practising a persona that isn't assigned to them have no limit.
--   * The database refuses the session that would go over the limit, for text and voice alike,
--     and two clicks at the same moment can't both get the last attempt.
--   * Lowering a limit never deletes attempts already made; it only stops new ones.

alter table public.personas
  add column max_attempts integer
  constraint personas_max_attempts_check check (max_attempts between 1 and 50);
alter table public.assignments
  add column max_attempts integer
  constraint assignments_max_attempts_check check (max_attempts between 1 and 50);

-- Public, like the pass mark: employees see "2 of 3 attempts used". Admins set them.
grant insert (max_attempts) on public.personas to authenticated;
grant update (max_attempts) on public.personas to authenticated;
grant insert (max_attempts) on public.assignments to authenticated;
grant update (max_attempts) on public.assignments to authenticated;

-- ---------------------------------------------------------------------------
-- The limit, checked when a session starts
-- ---------------------------------------------------------------------------

create function private.check_attempt_limit() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
  declare
    assignment_id uuid;
    max_allowed integer;
    used integer;
  begin
    select a.id, coalesce(a.max_attempts, p.max_attempts)
      into assignment_id, max_allowed
      from public.assignments a
      join public.personas p on p.id = a.persona_id
      where a.persona_id = new.persona_id and a.employee_id = new.employee_id;
    if assignment_id is null or max_allowed is null then
      return new;   -- not assigned (an admin trying it), or unlimited
    end if;

    -- Two starts at the same moment wait for each other here, then count again.
    perform 1 from public.assignments a where a.id = assignment_id for update;
    select count(*) into used
      from public.practice_sessions s
      where s.persona_id = new.persona_id
        and s.employee_id = new.employee_id
        and s.status <> 'empty';
    if used >= max_allowed then
      raise exception 'no attempts left' using errcode = 'P0001';
    end if;
    return new;
  end
  $$;

create trigger practice_sessions_attempt_limit
  before insert on public.practice_sessions
  for each row execute function private.check_attempt_limit();

-- ---------------------------------------------------------------------------
-- save_persona with the default limit
-- ---------------------------------------------------------------------------

-- A new 13-argument save_persona. p_max_attempts: 0 = unlimited, 1-50 = that many, null = keep
-- what's stored (so the 12-argument one, still used by the app version running during a deploy,
-- keeps working and leaves the limit as it is).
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
  p_pass_mark     integer,
  p_max_attempts  integer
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
    if p_max_attempts is not null and p_max_attempts not between 0 and 50 then
      raise exception 'attempts must be 0 (unlimited) to 50' using errcode = '23514';
    end if;

    if p_id is null then
      insert into public.personas (company_id, title, persona_name, persona_role, briefing, difficulty,
                                   rubric, voice, call_minutes, compliance, pass_mark, max_attempts)
        values (company, btrim(p_title), btrim(p_persona_name), btrim(p_persona_role),
                btrim(p_briefing), p_difficulty, p_rubric, p_voice, p_call_minutes,
                coalesce(p_compliance, '[]'), coalesce(p_pass_mark, 70), nullif(p_max_attempts, 0))
        returning id into saved;
    else
      update public.personas
        set title = btrim(p_title), persona_name = btrim(p_persona_name),
            persona_role = btrim(p_persona_role), briefing = btrim(p_briefing),
            difficulty = p_difficulty, rubric = p_rubric, voice = p_voice,
            call_minutes = p_call_minutes, compliance = coalesce(p_compliance, '[]'),
            pass_mark = coalesce(p_pass_mark, pass_mark),
            max_attempts = case when p_max_attempts is null then max_attempts
                                else nullif(p_max_attempts, 0) end,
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

revoke execute on function public.save_persona(uuid, text, text, text, text, text, jsonb, text, text, integer, jsonb, integer, integer) from public, anon;
grant execute on function public.save_persona(uuid, text, text, text, text, text, jsonb, text, text, integer, jsonb, integer, integer) to authenticated;
