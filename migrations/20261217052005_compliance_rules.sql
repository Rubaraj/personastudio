-- Compliance rules: things an employee must say ("Tell the customer the call is recorded") or
-- must never say ("Never promise a refund date") in a scenario. Employees see the rules on
-- their briefing; the scorecard says whether each one was followed, with their exact words.
-- Compliance is a separate Pass / Fail: it doesn't change the overall percentage.

-- ---------------------------------------------------------------------------
-- The rules, on the persona (public, like the rubric: employees read them)
-- ---------------------------------------------------------------------------

-- [{"text": "...", "kind": "must_say" | "must_not_say", "tip": "what to say instead" (optional)}]
-- At most 6 rules; text 1-200 characters, tip up to 200. The app checks the same limits first.
alter table public.personas
  add column compliance jsonb not null default '[]'
  constraint personas_compliance_check check (
    jsonb_typeof(compliance) = 'array'
    and jsonb_array_length(compliance) <= 6
    and not jsonb_path_exists(compliance, '$[*] ? (@.type() != "object")')
    and not jsonb_path_exists(compliance, '$[*] ? (!(@.kind == "must_say" || @.kind == "must_not_say"))')
    and not jsonb_path_exists(compliance, '$[*] ? (!exists(@.text) || @.text.type() != "string")')
    and not jsonb_path_exists(compliance, '$[*].text ? (!(@ like_regex "^\\S[\\s\\S]{0,199}$"))')
    and not jsonb_path_exists(compliance, '$[*].tip ? (@.type() != "string" || !(@ like_regex "^[\\s\\S]{0,200}$"))')
  );

-- Admins write personas column by column (see call_length_grants); let them set the rules.
grant insert (compliance) on public.personas to authenticated;
grant update (compliance) on public.personas to authenticated;

-- ---------------------------------------------------------------------------
-- The results, on the scorecard (written by the server, like the rest of it)
-- ---------------------------------------------------------------------------

-- Null when the persona had no rules. Otherwise one entry per rule, with the rule as it was
-- when the session was scored, so editing the persona later doesn't change old scorecards:
-- [{"text", "kind", "tip", "verdict": "followed" | "not_followed" | "needs_review",
--   "quote": "the employee's exact words" or null, "note": "why, in a sentence"}]
alter table public.scorecards
  add column compliance jsonb
  constraint scorecards_compliance_check check (compliance is null or jsonb_typeof(compliance) = 'array');

-- ---------------------------------------------------------------------------
-- Saving a persona, now with its rules
-- ---------------------------------------------------------------------------

-- A new 11-argument version. The 10-argument one stays, so the app version still running
-- during a deploy keeps working: it leaves the rules unchanged.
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
  p_compliance    jsonb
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
                                   rubric, voice, call_minutes, compliance)
        values (company, btrim(p_title), btrim(p_persona_name), btrim(p_persona_role),
                btrim(p_briefing), p_difficulty, p_rubric, p_voice, p_call_minutes,
                coalesce(p_compliance, '[]'))
        returning id into saved;
    else
      update public.personas
        set title = btrim(p_title), persona_name = btrim(p_persona_name),
            persona_role = btrim(p_persona_role), briefing = btrim(p_briefing),
            difficulty = p_difficulty, rubric = p_rubric, voice = p_voice,
            call_minutes = p_call_minutes, compliance = coalesce(p_compliance, '[]'),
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

revoke execute on function public.save_persona(uuid, text, text, text, text, text, jsonb, text, text, integer, jsonb) from public, anon;
grant execute on function public.save_persona(uuid, text, text, text, text, text, jsonb, text, text, integer, jsonb) to authenticated;
