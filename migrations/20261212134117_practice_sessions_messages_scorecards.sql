-- Phase 3: practice sessions, their transcripts, and scorecards.
--
-- Rules, in plain words:
--   * A practice session is one employee practising one persona, by text (now) or voice (next).
--   * The employee who practised, and their company's admins, can read the session, every
--     line of its transcript and its scorecard. Nobody else can.
--   * Nobody writes these tables through the Data API, not even the employee. Only our server
--     writes them (as service_role), after checking access. So nobody can fake a transcript
--     or give themselves a better score.
--   * Daily AI limits now also cover practice replies ('turn') and scoring ('score').

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.practice_sessions (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  persona_id   uuid not null,
  employee_id  text not null,
  mode         text not null default 'text' check (mode in ('text', 'voice')),
  status       text not null default 'active'
               check (status in ('active', 'scoring', 'scored', 'score_failed')),
  replies      integer not null default 0 check (replies >= 0),   -- persona replies so far
  started_at   timestamptz not null default now(),
  ended_at     timestamptz,
  unique (id, company_id),
  foreign key (persona_id, company_id)
    references public.personas (id, company_id) on delete cascade,
  foreign key (company_id, employee_id)
    references public.members (company_id, user_id) on delete cascade
);

create index practice_sessions_persona_company_idx on public.practice_sessions (persona_id, company_id);
create index practice_sessions_company_employee_idx on public.practice_sessions (company_id, employee_id);
create index practice_sessions_employee_started_idx on public.practice_sessions (employee_id, started_at desc);
create index practice_sessions_company_started_idx on public.practice_sessions (company_id, started_at desc);

create table public.messages (
  id           bigint generated always as identity primary key,
  session_id   uuid not null,
  company_id   uuid not null,
  employee_id  text not null,   -- copied from the session, so the read rule is one simple check
  seq          integer not null check (seq >= 0),
  speaker      text not null check (speaker in ('persona', 'employee')),
  text         text not null check (char_length(text) between 1 and 1000),
  created_at   timestamptz not null default now(),
  unique (session_id, seq),
  foreign key (session_id, company_id)
    references public.practice_sessions (id, company_id) on delete cascade
);

create index messages_session_company_idx on public.messages (session_id, company_id);

create table public.scorecards (
  session_id   uuid primary key,
  company_id   uuid not null,
  employee_id  text not null,
  persona_id   uuid not null,
  overall_pct  integer not null check (overall_pct between 0 and 100),
  -- [{"name", "score" (1-5), "evidence": ["exact words the employee said"], "feedback"}]
  criteria     jsonb not null check (jsonb_typeof(criteria) = 'array'),
  summary      text not null,
  tips         jsonb not null default '[]' check (jsonb_typeof(tips) = 'array'),
  model        text not null,
  created_at   timestamptz not null default now(),
  foreign key (session_id, company_id)
    references public.practice_sessions (id, company_id) on delete cascade
);

create index scorecards_session_company_idx on public.scorecards (session_id, company_id);
create index scorecards_company_persona_idx on public.scorecards (company_id, persona_id);

-- ---------------------------------------------------------------------------
-- Row level security: read-only for the employee and their company's admins
-- ---------------------------------------------------------------------------

alter table public.practice_sessions enable row level security;
alter table public.messages          enable row level security;
alter table public.scorecards        enable row level security;

create policy "practice_sessions_select_self_or_admin" on public.practice_sessions for select
  to authenticated using (
    employee_id = (select auth.uid()) or (select private.is_admin_of(company_id))
  );
create policy "messages_select_self_or_admin" on public.messages for select
  to authenticated using (
    employee_id = (select auth.uid()) or (select private.is_admin_of(company_id))
  );
create policy "scorecards_select_self_or_admin" on public.scorecards for select
  to authenticated using (
    employee_id = (select auth.uid()) or (select private.is_admin_of(company_id))
  );

-- Read only. No insert, update or delete for signed-in users: the server writes these.
grant select on public.practice_sessions to authenticated;
grant select on public.messages to authenticated;
grant select on public.scorecards to authenticated;

-- ---------------------------------------------------------------------------
-- Daily AI limits, now with practice replies and scoring
-- ---------------------------------------------------------------------------

create or replace function public.use_ai_quota(p_kind text) returns boolean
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

    -- Daily limits. The demo company is shared by every visitor, so it gets one shared cap.
    case p_kind
      when 'draft' then
        user_limit    := case when demo then 50 else 30 end;
        company_limit := case when demo then 50 else 200 end;
      when 'turn' then      -- one persona reply, including the opening line
        user_limit    := case when demo then 600 else 150 end;
        company_limit := case when demo then 600 else 1000 end;
      when 'score' then     -- one scorecard
        user_limit    := case when demo then 60 else 15 end;
        company_limit := case when demo then 60 else 100 end;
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
