-- Database hardening (issue #52).
-- 1. Compliance rules must have plain text values: a "kind", "text" or "tip" that is an object
--    or a list got past the old check, because its JSON paths look inside lists.
-- 2. Compliance corrections: the time is always the server's, and a correction must point at a
--    rule the scorecard really has.
-- 3. Daily limits: two requests at the same moment can't both take the last of a company's AI
--    uses or voice minutes.

-- ---------------------------------------------------------------------------
-- 1. Compliance rules: text values only
-- ---------------------------------------------------------------------------

-- The old checks stay (they catch a missing "kind" or "text"). The new "strict" ones see a list
-- or an object for what it is; with errors silenced, a rule without a "tip" still passes.
alter table public.personas drop constraint personas_compliance_check;
alter table public.personas add constraint personas_compliance_check check (
  jsonb_typeof(compliance) = 'array'
  and jsonb_array_length(compliance) <= 6
  and not jsonb_path_exists(compliance, '$[*] ? (@.type() != "object")')
  and not jsonb_path_exists(compliance, '$[*] ? (!(@.kind == "must_say" || @.kind == "must_not_say"))')
  and not jsonb_path_exists(compliance, '$[*] ? (!exists(@.text) || @.text.type() != "string")')
  and not jsonb_path_exists(compliance, '$[*].text ? (!(@ like_regex "^\\S[\\s\\S]{0,199}$"))')
  and not jsonb_path_exists(compliance, '$[*].tip ? (@.type() != "string" || !(@ like_regex "^[\\s\\S]{0,200}$"))')
  and not jsonb_path_exists(compliance, 'strict $[*] ? (@.kind.type() != "string")', '{}', true)
  and not jsonb_path_exists(compliance, 'strict $[*] ? (@.text.type() != "string")', '{}', true)
  and not jsonb_path_exists(compliance, 'strict $[*] ? (@.tip.type() != "string")', '{}', true)
);

-- ---------------------------------------------------------------------------
-- 2. Compliance corrections
-- ---------------------------------------------------------------------------

-- When a correction was made is the server's clock, never what the request says.
create function private.stamp_compliance_review() returns trigger
  language plpgsql set search_path = ''
  as $$
  begin
    new.reviewed_at := now();
    return new;
  end
  $$;

create trigger compliance_reviews_stamp
  before insert or update on public.compliance_reviews
  for each row execute function private.stamp_compliance_review();

revoke update (reviewed_at) on public.compliance_reviews from authenticated;

-- Only on a rule the scorecard has: one of its compliance results, by position.
drop policy "compliance_reviews_insert_admin" on public.compliance_reviews;
create policy "compliance_reviews_insert_admin" on public.compliance_reviews for insert
  to authenticated with check (
    (select private.is_admin_of(company_id))
    and reviewed_by = (select auth.uid())
    and exists (select 1 from public.scorecards c where c.session_id = compliance_reviews.session_id
                                              and c.company_id = compliance_reviews.company_id
                                              and jsonb_typeof(c.compliance) = 'array'
                                              and compliance_reviews.rule_index < jsonb_array_length(c.compliance))
  );

-- For the foreign key to the session (deleting a session finds its corrections quickly).
create index compliance_reviews_session_company_idx on public.compliance_reviews (session_id, company_id);

-- ---------------------------------------------------------------------------
-- 3. Daily limits, one request at a time per company
-- ---------------------------------------------------------------------------

-- As before, plus a lock per company and kind: the company's total is read and added to by one
-- request at a time, so two at once can't both take the last use. (A person's own count was
-- already safe: it's one row, raised only while under the limit.)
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

-- Starts a voice call's clock and fixes its length, for the server only. The length is the
-- smaller of p_limit (the persona's limit, within what the relay can run) and the voice minutes
-- left today, read while holding the company's lock: a call that starts at the same moment
-- waits, then sees this one holding its minutes. Returns the call's length in seconds; less
-- than p_min_seconds starts nothing (no minutes left); null if the call is no longer waiting
-- to start (already connected, ended, or not a voice call).
create function public.start_voice_call(p_session uuid, p_limit integer, p_min_seconds integer)
  returns integer
  language plpgsql set search_path = ''
  as $$
  declare
    employee text;
    company uuid;
    cap integer;
  begin
    select s.employee_id, s.company_id into employee, company
      from public.practice_sessions s
      where s.id = p_session and s.mode = 'voice' and s.status = 'active' and s.relay_started_at is null;
    if employee is null then
      return null;
    end if;

    perform pg_advisory_xact_lock(hashtextextended('voice_minutes:' || company::text, 0));

    cap := least(greatest(coalesce(p_limit, 0), 0), public.voice_seconds_left(employee));
    if cap < p_min_seconds then
      return cap;
    end if;

    update public.practice_sessions
      set relay_started_at = now(), call_cap_seconds = cap, relay_legs = 1, relay_leg_at = now()
      where id = p_session and status = 'active' and relay_started_at is null;
    if not found then
      return null;
    end if;
    return cap;
  end
  $$;

revoke execute on function public.start_voice_call(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.start_voice_call(uuid, integer, integer) to service_role;
