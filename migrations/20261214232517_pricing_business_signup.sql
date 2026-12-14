-- The Business plan's button signs up like the others (there is no sales inbox yet).
update public.pricing_plans
  set cta_label = 'Start with Business', cta_href = '/signup', updated_at = now()
  where id = 'business' and cta_href like 'mailto:%';
