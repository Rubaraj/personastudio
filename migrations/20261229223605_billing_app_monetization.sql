-- Paid plans through AWS App Monetization (Dec 29). Sandbox only for now: test cards, nobody is charged.
--   * The company is the billing customer (its id is the App Monetization user id). Every person in the
--     company counts as one user each billing period, admins included, as Starter's people limit counts.
--   * Our own limits stay in charge: billing only decides which plan a company is on. Nothing here changes
--     plan_limits, the people/persona triggers, voice minutes or request_upgrade.
--   * Billing wins for paying companies. The owner can still give a company a plan for free (a pilot)
--     with scripts/plans.mjs; such a company is marked manual, and billing leaves its plan alone.
--   * Both tables are the server's alone (service_role): people never read or write them, so RLS is on
--     with no policies and no grants for anon or authenticated.

-- ---------------------------------------------------------------------------
-- 1. A company's billing state, as last read from App Monetization
-- ---------------------------------------------------------------------------
create table public.billing_accounts (
  company_id      uuid primary key references public.companies (id) on delete cascade,
  am_plan         text,                        -- App Monetization plan name last seen (Starter, Team, Business); null = no subscription
  period_ends_at  timestamptz,                 -- when the current billing period ends, if App Monetization says
  manual          boolean not null default false,  -- the owner set this company's plan by hand; billing doesn't change it
  synced_at       timestamptz,                 -- last time the server read this company's subscription
  created_at      timestamptz not null default now()
);

alter table public.billing_accounts enable row level security;
revoke all on public.billing_accounts from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Who has been counted, per billing period
-- ---------------------------------------------------------------------------
-- One row per person per company per billing period, written right after the "users" event is sent, so
-- each person is reported once a period. The event itself also carries a stable token
-- (company:user:period), so a retry after a lost row still counts once on App Monetization's side.
-- user_id has no foreign key on purpose: someone who leaves mid-period was still counted for it.
create table public.billing_seat_reports (
  company_id   uuid not null references public.companies (id) on delete cascade,
  user_id      text not null,
  period_key   text not null check (period_key ~ '^[0-9A-Za-z:._-]{1,64}$'),
  reported_at  timestamptz not null default now(),
  primary key (company_id, user_id, period_key)
);

alter table public.billing_seat_reports enable row level security;
revoke all on public.billing_seat_reports from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Set a company's plan from its subscription (the server only)
-- ---------------------------------------------------------------------------
-- Returns 'changed', 'unchanged', 'manual' (the owner set this plan by hand; nothing changed) or
-- 'no_company'. Refuses the shared demo and unknown plans. A change also answers any open upgrade
-- request, as scripts/plans.mjs does.
create function public.set_company_plan_from_billing(p_company uuid, p_plan text) returns text
  language plpgsql security definer set search_path = ''
  as $$
  declare
    demo boolean;
    current_plan text;
  begin
    select c.is_demo, c.plan_id into demo, current_plan
      from public.companies c where c.id = p_company for update;
    if not found then
      return 'no_company';
    end if;
    if demo then
      raise exception 'this is part of the shared demo' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.pricing_plans p where p.id = p_plan) then
      raise exception 'unknown plan' using errcode = '22023';
    end if;
    if exists (select 1 from public.billing_accounts b where b.company_id = p_company and b.manual) then
      return 'manual';
    end if;
    if current_plan = p_plan then
      return 'unchanged';
    end if;
    update public.companies set plan_id = p_plan where id = p_company;
    update public.upgrade_requests set handled_at = now()
      where company_id = p_company and handled_at is null;
    return 'changed';
  end;
  $$;

revoke execute on function public.set_company_plan_from_billing(uuid, text) from public, anon, authenticated;
grant execute on function public.set_company_plan_from_billing(uuid, text) to service_role;
