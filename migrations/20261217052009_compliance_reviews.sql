-- An admin's correction of one compliance verdict on a scorecard. The AI's own verdict stays
-- on the scorecard; this records who changed it, when and why, and the app shows this one.
-- Employees can read corrections on their own sessions but never make them.

create table public.compliance_reviews (
  session_id   uuid not null,
  company_id   uuid not null,
  rule_index   smallint not null check (rule_index between 0 and 5),
  verdict      text not null check (verdict in ('followed', 'not_followed')),
  reason       text not null check (char_length(btrim(reason)) between 1 and 300),
  reviewed_by  text not null default auth.uid(),
  reviewed_at  timestamptz not null default now(),
  primary key (session_id, rule_index),
  foreign key (session_id, company_id)
    references public.practice_sessions (id, company_id) on delete cascade
);

create index compliance_reviews_company_idx on public.compliance_reviews (company_id);

alter table public.compliance_reviews enable row level security;

-- The employee whose session it is, and the company's admins.
create policy "compliance_reviews_select_self_or_admin" on public.compliance_reviews for select
  to authenticated using (
    (select private.is_admin_of(company_id))
    or exists (
      select 1 from public.practice_sessions s
      where s.id = compliance_reviews.session_id and s.employee_id = (select auth.uid())
    )
  );

-- Only the company's admins, signing as themselves, on a session that has a scorecard.
create policy "compliance_reviews_insert_admin" on public.compliance_reviews for insert
  to authenticated with check (
    (select private.is_admin_of(company_id))
    and reviewed_by = (select auth.uid())
    and exists (select 1 from public.scorecards c where c.session_id = compliance_reviews.session_id
                                              and c.company_id = compliance_reviews.company_id)
  );

create policy "compliance_reviews_update_admin" on public.compliance_reviews for update
  to authenticated
  using ((select private.is_admin_of(company_id)))
  with check ((select private.is_admin_of(company_id)) and reviewed_by = (select auth.uid()));

grant select on public.compliance_reviews to authenticated;
grant insert (session_id, company_id, rule_index, verdict, reason, reviewed_by)
  on public.compliance_reviews to authenticated;
grant update (verdict, reason, reviewed_by, reviewed_at) on public.compliance_reviews to authenticated;
