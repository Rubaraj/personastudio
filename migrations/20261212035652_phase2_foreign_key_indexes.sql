-- Indexes that cover the Phase 2 composite foreign keys, so deleting a persona or a
-- member doesn't scan whole tables (flagged by `db lint`: unindexed_foreign_keys).
create index assignments_persona_company_idx on public.assignments (persona_id, company_id);
create index persona_secrets_persona_company_idx on public.persona_secrets (persona_id, company_id);
