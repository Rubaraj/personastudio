-- Admins write personas column by column; let them set the new call length too (as with the
-- voice). Row level security still limits this to admins of the persona's company.
grant insert (call_minutes) on public.personas to authenticated;
grant update (call_minutes) on public.personas to authenticated;
