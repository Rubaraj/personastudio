-- Employees see only the personas assigned to them.
--
-- Before: every member saw every active persona in their company ("Practice library").
-- Now:    admins still see all of their company's personas (archived too);
--         an employee sees a persona only while it's active and assigned to them.
-- Everything that reads personas as the user (the dashboard, the persona page, starting a
-- practice) follows this rule, so an unassigned persona can't be opened or practised.
-- Past practice stays: sessions and scorecards have their own rules, and the practice page reads
-- the persona on the server.

drop policy "personas_select_company" on public.personas;

create policy "personas_select_company" on public.personas for select
  to authenticated using (
    company_id = (select private.my_company_id())
    and (
      (select private.is_admin_of(company_id))
      or (
        archived_at is null
        and exists (
          select 1 from public.assignments a
          where a.persona_id = personas.id
            and a.employee_id = (select auth.uid())
        )
      )
    )
  );

-- The shared demo: Jordan (the demo employee) gets every seeded demo persona assigned, so
-- visitors trying the employee view still see all of them. The nightly repair keeps it so.
update private.demo_seed set assign_to_employee = true where not assign_to_employee;

insert into public.assignments (company_id, persona_id, employee_id, assigned_by, protected)
  select p.company_id, p.id, jordan.user_id, avery.user_id, true
  from public.personas p
  join public.companies c on c.id = p.company_id and c.is_demo
  join public.members jordan on jordan.company_id = c.id and jordan.role = 'employee' and jordan.protected
    and jordan.user_id in (select pp.user_id from private.demo_people pp where pp.role = 'employee')
  join public.members avery on avery.company_id = c.id and avery.role = 'admin' and avery.protected
  where p.protected and p.archived_at is null
  on conflict (persona_id, employee_id) do nothing;
