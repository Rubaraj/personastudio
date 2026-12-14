-- The demo personas now live in the database itself (migrations/*_protected_demo.sql), and
-- scripts/seed-demo.mjs puts them in place. This file only runs the same repair by hand:
--   local:    aws amplifygen3 local backend seed --file seeds/demo-personas.sql
--   deployed: aws amplifygen3 backend seed --file seeds/demo-personas.sql --env preview
-- Safe to re-run: it restores the three demo personas exactly as seeded and changes nothing else.
select public.repair_demo();
