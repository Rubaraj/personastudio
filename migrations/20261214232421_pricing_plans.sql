-- Phase 5: the pricing page's plans live here, not in the code, so prices, allowances and
-- wording can change without a deploy (scripts/pricing.mjs edits them, then refreshes the
-- page's cache). Everyone can read the active plans; only the server can change them.

create table public.pricing_plans (
  id           text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name         text not null check (char_length(btrim(name)) between 1 and 40),
  tagline      text not null default '' check (char_length(tagline) <= 160),
  -- Whole cents. Null means "Contact us" (no published price).
  price_cents  integer check (price_cents between 0 and 10000000),
  currency     text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  price_unit   text not null default 'per employee / month' check (char_length(price_unit) <= 40),
  -- What the plan includes, one short line each, shown in order.
  features     jsonb not null default '[]'
               check (jsonb_typeof(features) = 'array' and jsonb_array_length(features) <= 12),
  -- The same allowances in numbers, for the app to enforce later (null = unlimited).
  limits       jsonb not null default '{}' check (jsonb_typeof(limits) = 'object'),
  cta_label    text not null check (char_length(btrim(cta_label)) between 1 and 40),
  cta_href     text not null check (cta_href ~ '^(/|https://|mailto:)'),
  highlighted  boolean not null default false,
  sort_order   integer not null default 0,
  active       boolean not null default true,
  updated_at   timestamptz not null default now()
);

alter table public.pricing_plans enable row level security;

create policy "pricing_plans_read_active" on public.pricing_plans for select
  to anon, authenticated using (active);

grant select on public.pricing_plans to anon, authenticated;
-- No insert, update or delete grants: only the server (service_role) changes plans.

insert into public.pricing_plans
  (id, name, tagline, price_cents, price_unit, features, limits, cta_label, cta_href, highlighted, sort_order)
values
  ('starter', 'Starter', 'Try PersonaStudio with a small team.', 0, 'free forever',
   '["Up to 5 employees", "3 personas", "AI persona drafting", "Text practice with evidence-based scorecards", "Team results for admins"]',
   '{"employees": 5, "personas": 3, "voice_minutes_per_employee": 0}',
   'Start free', '/signup', false, 10),
  ('team', 'Team', 'Text and live voice practice for growing teams.', 900, 'per employee / month',
   '["Unlimited personas", "Unlimited text practice", "60 voice minutes per employee each month", "Six natural voices", "Assignments with due dates", "Team results for admins"]',
   '{"employees": null, "personas": null, "voice_minutes_per_employee": 60}',
   'Start with Team', '/signup', true, 20),
  ('business', 'Business', 'For teams that rehearse out loud every week.', 1900, 'per employee / month',
   '["Everything in Team", "200 voice minutes per employee each month", "Team reports across personas", "Priority support"]',
   '{"employees": null, "personas": null, "voice_minutes_per_employee": 200}',
   'Talk to us', 'mailto:hello@personastudio.app', false, 30);
