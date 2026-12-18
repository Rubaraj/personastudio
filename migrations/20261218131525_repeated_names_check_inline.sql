-- Issue #49, follow-up to ..._unique_criteria_and_rules: the check ran its name helper as the
-- signed-in admin, who may not call functions in the private schema, so every save failed.
-- The same comparison (case and spacing don't matter), written inside the check itself.

create or replace function private.refuse_repeated_names() returns trigger
  language plpgsql set search_path = ''
  as $$
  begin
    if jsonb_typeof(new.rubric) = 'array' and exists (
      select 1 from jsonb_array_elements(new.rubric) c,
        lateral (select lower(btrim(regexp_replace(coalesce(c ->> 'name', ''), '\s+', ' ', 'g'))) as k) n
        where n.k <> ''
        group by n.k having count(*) > 1
    ) then
      raise exception 'Two scoring criteria have the same name. Give each one its own name.'
        using errcode = '23514';
    end if;
    if jsonb_typeof(new.compliance) = 'array' and exists (
      select 1 from jsonb_array_elements(new.compliance) r,
        lateral (select lower(btrim(regexp_replace(coalesce(r ->> 'text', ''), '\s+', ' ', 'g'))) as k) n
        where n.k <> ''
        group by n.k having count(*) > 1
    ) then
      raise exception 'A compliance rule is listed twice. Remove one.'
        using errcode = '23514';
    end if;
    return new;
  end
  $$;

drop function private.name_key(text);
