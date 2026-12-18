-- Issue #81: changing a persona's pass mark rechecks who has passed it.
--
-- The team report works out "passed" from each scenario's current mark, but the dashboard and
-- persona page read assignments.completed_at, set when an attempt first reached the mark. So
-- after an admin changed a mark (70% to 85%, or 85% to 60%), the pages disagreed again for
-- existing assignments. Now a change of mark sets completed_at again for that persona's
-- assignments, by the same rule as the backfill in ..._pass_mark_per_persona: done from the
-- first scored attempt at or above the mark, otherwise open.
--
-- A trigger, so it holds for every writer (save_persona, or a direct update). Security definer
-- because admins may change a persona's mark but not set completed_at themselves (only the
-- server does, when it scores): it only recomputes this persona's assignments from their own
-- scorecards, with nothing taken from the caller but which persona changed.

create function private.recheck_passes() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
  begin
    update public.assignments a
      set completed_at = done.first_pass
      from (
        select a2.id,
               (select min(sc.created_at)
                  from public.scorecards sc
                  join public.practice_sessions ps on ps.id = sc.session_id
                  where sc.persona_id = a2.persona_id and sc.employee_id = a2.employee_id
                    and ps.status = 'scored' and sc.overall_pct >= new.pass_mark) as first_pass
          from public.assignments a2
          where a2.persona_id = new.id
      ) done
      where a.id = done.id and a.completed_at is distinct from done.first_pass;
    return null;
  end
  $$;

revoke execute on function private.recheck_passes() from public, anon, authenticated;

create trigger personas_recheck_passes after update of pass_mark on public.personas
  for each row when (old.pass_mark is distinct from new.pass_mark)
  execute function private.recheck_passes();
