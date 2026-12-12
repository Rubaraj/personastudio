-- Phase 2: personas, their hidden instructions, assignments, and AI usage limits.
--
-- Rules, in plain words:
--   * A persona belongs to one company. Everyone in that company sees its public side:
--     title, who they'll talk to, the briefing, difficulty and the scoring rubric.
--   * The persona's hidden instructions (how the AI plays the character) live in a separate
--     table that only the company's admins can read or change. Employees never see them.
--   * Only admins create, edit, archive and delete personas, and assign them.
--   * An employee sees only their own assignments; admins see all of their company's.
--   * AI calls are counted per user and per day, and a database function refuses a call
--     past the daily limit. The limits live here, not in the request, so nobody can raise them.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.personas (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id) on delete cascade,
  title         text not null check (char_length(btrim(title)) between 2 and 80),
  persona_name  text not null check (char_length(btrim(persona_name)) between 1 and 60),
  persona_role  text not null check (char_length(btrim(persona_role)) between 1 and 80),
  -- What the employee reads before practising: the situation and their goal.
  briefing      text not null check (char_length(btrim(briefing)) between 1 and 1500),
  difficulty    text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  -- The scorecard's criteria: [{"name": "...", "description": "..."}], 1 to 6 of them.
  rubric        jsonb not null
                check (jsonb_typeof(rubric) = 'array' and jsonb_array_length(rubric) between 1 and 6),
  created_by    text not null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  archived_at   timestamptz,
  unique (id, company_id)   -- lets other tables require "this persona, in this company"
);

create index personas_company_id_idx on public.personas (company_id);

create table public.persona_secrets (
  persona_id    uuid primary key,
  company_id    uuid not null,
  -- How the AI plays the character: backstory, mood, what they know, what resolves it.
  instructions  text not null check (char_length(btrim(instructions)) between 1 and 4000),
  updated_at    timestamptz not null default now(),
  foreign key (persona_id, company_id)
    references public.personas (id, company_id) on delete cascade
);

create table public.assignments (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id) on delete cascade,
  persona_id    uuid not null,
  employee_id   text not null,
  due_on        date,
  assigned_by   text not null default auth.uid(),
  created_at    timestamptz not null default now(),
  completed_at  timestamptz,                       -- set in Phase 3, when a scored session finishes
  unique (persona_id, employee_id),
  -- The persona and the employee must both belong to the assignment's company.
  foreign key (persona_id, company_id)
    references public.personas (id, company_id) on delete cascade,
  foreign key (company_id, employee_id)
    references public.members (company_id, user_id) on delete cascade
);

create index assignments_company_employee_idx on public.assignments (company_id, employee_id);
create index assignments_employee_id_idx on public.assignments (employee_id);

create table public.ai_usage (
  user_id     text not null,
  company_id  uuid not null references public.companies (id) on delete cascade,
  day         date not null default current_date,
  kind        text not null check (kind in ('draft', 'turn', 'score', 'voice')),
  count       integer not null default 0,
  primary key (user_id, day, kind)
);

create index ai_usage_company_day_idx on public.ai_usage (company_id, day, kind);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.personas        enable row level security;
alter table public.persona_secrets enable row level security;
alter table public.assignments     enable row level security;
alter table public.ai_usage        enable row level security;

-- personas: the company sees active ones; admins also see archived ones and manage all.
create policy "personas_select_company" on public.personas for select
  to authenticated using (
    company_id = (select private.my_company_id())
    and (archived_at is null or (select private.is_admin_of(company_id)))
  );
create policy "personas_insert_admin" on public.personas for insert
  to authenticated with check ((select private.is_admin_of(company_id)));
create policy "personas_update_admin" on public.personas for update
  to authenticated using ((select private.is_admin_of(company_id)))
  with check ((select private.is_admin_of(company_id)));
create policy "personas_delete_admin" on public.personas for delete
  to authenticated using ((select private.is_admin_of(company_id)));

grant select, delete on public.personas to authenticated;
grant insert (company_id, title, persona_name, persona_role, briefing, difficulty, rubric)
  on public.personas to authenticated;
grant update (title, persona_name, persona_role, briefing, difficulty, rubric, updated_at, archived_at)
  on public.personas to authenticated;

-- persona_secrets: admins of the company only, for every action.
create policy "persona_secrets_select_admin" on public.persona_secrets for select
  to authenticated using ((select private.is_admin_of(company_id)));
create policy "persona_secrets_insert_admin" on public.persona_secrets for insert
  to authenticated with check ((select private.is_admin_of(company_id)));
create policy "persona_secrets_update_admin" on public.persona_secrets for update
  to authenticated using ((select private.is_admin_of(company_id)))
  with check ((select private.is_admin_of(company_id)));
create policy "persona_secrets_delete_admin" on public.persona_secrets for delete
  to authenticated using ((select private.is_admin_of(company_id)));

grant select, delete on public.persona_secrets to authenticated;
grant insert (persona_id, company_id, instructions) on public.persona_secrets to authenticated;
grant update (instructions, updated_at) on public.persona_secrets to authenticated;

-- assignments: admins manage their company's; an employee reads only their own.
create policy "assignments_select_admin_or_self" on public.assignments for select
  to authenticated using (
    (select private.is_admin_of(company_id)) or employee_id = (select auth.uid())
  );
create policy "assignments_insert_admin" on public.assignments for insert
  to authenticated with check ((select private.is_admin_of(company_id)));
create policy "assignments_update_admin" on public.assignments for update
  to authenticated using ((select private.is_admin_of(company_id)))
  with check ((select private.is_admin_of(company_id)));
create policy "assignments_delete_admin" on public.assignments for delete
  to authenticated using ((select private.is_admin_of(company_id)));

grant select, delete on public.assignments to authenticated;
grant insert (company_id, persona_id, employee_id, due_on) on public.assignments to authenticated;
grant update (due_on) on public.assignments to authenticated;

-- ai_usage: a user reads their own counts. Nobody writes directly: use_ai_quota() does.
create policy "ai_usage_select_self" on public.ai_usage for select
  to authenticated using (user_id = (select auth.uid()));

grant select on public.ai_usage to authenticated;

-- ---------------------------------------------------------------------------
-- Functions the app calls
-- ---------------------------------------------------------------------------

-- Create or update a persona and its hidden instructions in one step. Runs as the caller
-- (security invoker), so the admin-only policies above still decide what is allowed.
create function public.save_persona(
  p_id            uuid,
  p_title         text,
  p_persona_name  text,
  p_persona_role  text,
  p_briefing      text,
  p_difficulty    text,
  p_rubric        jsonb,
  p_instructions  text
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
      insert into public.personas (company_id, title, persona_name, persona_role, briefing, difficulty, rubric)
        values (company, btrim(p_title), btrim(p_persona_name), btrim(p_persona_role),
                btrim(p_briefing), p_difficulty, p_rubric)
        returning id into saved;
    else
      update public.personas
        set title = btrim(p_title), persona_name = btrim(p_persona_name),
            persona_role = btrim(p_persona_role), briefing = btrim(p_briefing),
            difficulty = p_difficulty, rubric = p_rubric, updated_at = now()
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

revoke execute on function public.save_persona(uuid, text, text, text, text, text, jsonb, text) from public, anon;
grant execute on function public.save_persona(uuid, text, text, text, text, text, jsonb, text) to authenticated;

-- Count one AI call of a kind for the caller today. Returns false, and counts nothing,
-- when the caller or their company has reached today's limit. The demo company is shared
-- by every visitor, so it gets one shared limit.
create function public.use_ai_quota(p_kind text) returns boolean
  language plpgsql security definer set search_path = ''
  as $$
  declare
    uid text := (select auth.uid());
    company uuid;
    demo boolean;
    user_limit integer;
    company_limit integer;
    used integer;
    counted integer;
  begin
    if uid is null then
      raise exception 'not signed in' using errcode = '42501';
    end if;
    select m.company_id, c.is_demo into company, demo
      from public.members m join public.companies c on c.id = m.company_id
      where m.user_id = uid;
    if company is null then
      raise exception 'not a member of a company' using errcode = '42501';
    end if;

    -- Daily limits. Phase 3 adds 'turn', 'score' and 'voice' by replacing this function.
    case p_kind
      when 'draft' then
        user_limit    := case when demo then 50 else 30 end;
        company_limit := case when demo then 50 else 200 end;
      else
        raise exception 'unknown kind' using errcode = '22023';
    end case;

    select coalesce(sum(u.count), 0) into used
      from public.ai_usage u
      where u.company_id = company and u.day = current_date and u.kind = p_kind;
    if used >= company_limit then
      return false;
    end if;

    insert into public.ai_usage as u (user_id, company_id, day, kind, count)
      values (uid, company, current_date, p_kind, 1)
      on conflict (user_id, day, kind)
      do update set count = u.count + 1 where u.count < user_limit
      returning u.count into counted;
    return counted is not null;
  end
  $$;

revoke execute on function public.use_ai_quota(text) from public, anon;
grant execute on function public.use_ai_quota(text) to authenticated;
