-- Issue #49: a persona's scoring criteria each need their own name, and its compliance rules
-- their own text. Scores and Pass/Fail verdicts are matched by name, so two criteria called
-- "Empathy" shared one score. The app refuses repeats with a friendly message; this refuses
-- them for any other writer too. Names count as the same when only case or spacing differs,
-- as in sameNameKey() (src/lib/personas.ts).
--
-- Only checked when the rubric or the rules are written (insert, or an update that sets them),
-- so a persona saved earlier with a repeat can still be archived, assigned or deleted; its
-- next save asks for the fix.

create function private.name_key(name text) returns text
  language sql immutable set search_path = ''
  as $$ select lower(btrim(regexp_replace(coalesce(name, ''), '\s+', ' ', 'g'))) $$;

create function private.refuse_repeated_names() returns trigger
  language plpgsql set search_path = ''
  as $$
  begin
    if jsonb_typeof(new.rubric) = 'array' and exists (
      select 1 from jsonb_array_elements(new.rubric) c
        where private.name_key(c ->> 'name') <> ''
        group by private.name_key(c ->> 'name') having count(*) > 1
    ) then
      raise exception 'Two scoring criteria have the same name. Give each one its own name.'
        using errcode = '23514';
    end if;
    if jsonb_typeof(new.compliance) = 'array' and exists (
      select 1 from jsonb_array_elements(new.compliance) r
        where private.name_key(r ->> 'text') <> ''
        group by private.name_key(r ->> 'text') having count(*) > 1
    ) then
      raise exception 'A compliance rule is listed twice. Remove one.'
        using errcode = '23514';
    end if;
    return new;
  end
  $$;

create trigger personas_unique_names before insert or update of rubric, compliance on public.personas
  for each row execute function private.refuse_repeated_names();
