-- Paid plans are billed per person, admins included (AWS App Monetization counts everyone in the
-- company, the way Starter's "up to 5 people, admins included" already does). "Per employee" read as if
-- admins were free, so the pricing page now says "per person". Only that wording changes: a targeted
-- replace, so any other edit made with scripts/pricing.mjs stays as it is.
update public.pricing_plans
   set price_unit = 'per person / month', updated_at = now()
 where price_unit = 'per employee / month';

update public.pricing_plans
   set features = replace(features::text, 'voice minutes per employee each month', 'voice minutes per person each month')::jsonb,
       updated_at = now()
 where features::text like '%voice minutes per employee each month%';

alter table public.pricing_plans alter column price_unit set default 'per person / month';
