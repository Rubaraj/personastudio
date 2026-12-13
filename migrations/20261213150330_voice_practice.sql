-- Phase 4: live voice practice.
--
-- Rules, in plain words:
--   * Each persona has a voice. Admins pick it; everyone who can see the persona sees it.
--   * A voice call starts with a one-time "ticket": the server makes it, the voice relay
--     trades it for the call's details once, within 60 seconds. Only the ticket's hash is
--     stored, and no signed-in user can read or write the tickets table at all.
--   * Voice calls have their own daily limit: 5 per employee and 50 per company a day;
--     the demo company shares 20 a day.

-- ---------------------------------------------------------------------------
-- Persona voices
-- ---------------------------------------------------------------------------

-- The English Nova Sonic voices, checked on Dec 13, 2026.
alter table public.personas
  add column voice text not null default 'tiffany'
  check (voice in ('tiffany', 'matthew', 'amy', 'olivia', 'kiara', 'arjun'));

grant insert (voice) on public.personas to authenticated;
grant update (voice) on public.personas to authenticated;

-- The demo personas get voices that fit them.
update public.personas p
  set voice = case
    when p.persona_name ilike 'Marcus%' then 'matthew'
    when p.persona_name ilike 'Priya%' then 'kiara'
    else p.voice
  end
  where p.company_id in (select c.id from public.companies c where c.is_demo);

-- Same as save_persona, plus the voice. The old 8-argument version stays, so the app
-- version still running during a deploy keeps working; it leaves the voice unchanged.
create function public.save_persona(
  p_id            uuid,
  p_title         text,
  p_persona_name  text,
  p_persona_role  text,
  p_briefing      text,
  p_difficulty    text,
  p_rubric        jsonb,
  p_instructions  text,
  p_voice         text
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
      insert into public.personas (company_id, title, persona_name, persona_role, briefing, difficulty, rubric, voice)
        values (company, btrim(p_title), btrim(p_persona_name), btrim(p_persona_role),
                btrim(p_briefing), p_difficulty, p_rubric, p_voice)
        returning id into saved;
    else
      update public.personas
        set title = btrim(p_title), persona_name = btrim(p_persona_name),
            persona_role = btrim(p_persona_role), briefing = btrim(p_briefing),
            difficulty = p_difficulty, rubric = p_rubric, voice = p_voice, updated_at = now()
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

revoke execute on function public.save_persona(uuid, text, text, text, text, text, jsonb, text, text) from public, anon;
grant execute on function public.save_persona(uuid, text, text, text, text, text, jsonb, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Voice sessions
-- ---------------------------------------------------------------------------

alter table public.practice_sessions
  add column relay_started_at timestamptz,                        -- when the relay took the call
  add column voice_seconds integer check (voice_seconds between 0 and 600);

-- Finds live voice calls quickly (to stay under the voice model's limit on calls at once).
create index practice_sessions_live_voice_idx on public.practice_sessions (relay_started_at)
  where mode = 'voice' and status = 'active';

-- One ticket per voice session; a new link replaces the old ticket.
create table public.voice_tickets (
  session_id   uuid primary key references public.practice_sessions (id) on delete cascade,
  ticket_hash  text not null,                 -- SHA-256 of the ticket; the ticket itself is never stored
  expires_at   timestamptz not null,
  used_at      timestamptz
);

-- Row level security on, no policies and no grants: only the server (service_role) uses it.
alter table public.voice_tickets enable row level security;
revoke all on public.voice_tickets from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Daily AI limits, now with voice calls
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
      when 'voice' then     -- one voice call, up to 7 minutes
        user_limit    := case when demo then 20 else 5 end;
        company_limit := case when demo then 20 else 50 end;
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
