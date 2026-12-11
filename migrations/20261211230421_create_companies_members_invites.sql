-- Phase 1: companies, members and invites.
--
-- Rules, in plain words:
--   * Each user belongs to at most one company, as an admin or an employee.
--   * Members see their own company and its members, and nothing of any other company.
--   * Only admins see and manage their company's invite links.
--   * Nobody inserts memberships directly: a company is created through create_company(),
--     and an employee joins only through accept_invite() with a valid invite token.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.companies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 2 and 80),
  is_demo     boolean not null default false,
  created_by  text not null default auth.uid(),
  created_at  timestamptz not null default now()
);

create table public.members (
  company_id    uuid not null references public.companies (id) on delete cascade,
  user_id       text not null unique,            -- one company per user
  role          text not null check (role in ('admin', 'employee')),
  display_name  text not null default '',
  email         text not null default '',
  joined_at     timestamptz not null default now(),
  primary key (company_id, user_id)
);

create index members_company_id_idx on public.members (company_id);

create table public.invites (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  -- 64 hex characters from two random UUIDs: unguessable, safe in a URL.
  token       text not null unique
              default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_by  text not null default auth.uid(),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '30 days',
  revoked_at  timestamptz
);

create index invites_company_id_idx on public.invites (company_id);

-- ---------------------------------------------------------------------------
-- Helpers in a private schema (not served by the Data API).
-- SECURITY DEFINER so policies on members can read members without recursion.
-- ---------------------------------------------------------------------------

create schema private;

create function private.my_company_id() returns uuid
  language sql stable security definer set search_path = ''
  as $$ select m.company_id from public.members m where m.user_id = (select auth.uid()) $$;

create function private.is_admin_of(target_company uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select exists (
      select 1 from public.members m
      where m.user_id = (select auth.uid())
        and m.company_id = target_company
        and m.role = 'admin'
    )
  $$;

grant usage on schema private to authenticated;
grant execute on function private.my_company_id() to authenticated;
grant execute on function private.is_admin_of(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.companies enable row level security;
alter table public.members   enable row level security;
alter table public.invites   enable row level security;

-- companies: members read their own company; admins rename it.
create policy "companies_select_own" on public.companies for select
  to authenticated using (id = (select private.my_company_id()));
create policy "companies_update_admin" on public.companies for update
  to authenticated using ((select private.is_admin_of(id)))
  with check ((select private.is_admin_of(id)));

grant select on public.companies to authenticated;
grant update (name) on public.companies to authenticated;

-- members: everyone in a company sees its members; admins remove employees (not themselves).
create policy "members_select_same_company" on public.members for select
  to authenticated using (company_id = (select private.my_company_id()));
create policy "members_delete_admin" on public.members for delete
  to authenticated using (
    (select private.is_admin_of(company_id))
    and user_id <> (select auth.uid())
  );

grant select, delete on public.members to authenticated;

-- invites: only admins of the company see, create and revoke them.
create policy "invites_select_admin" on public.invites for select
  to authenticated using ((select private.is_admin_of(company_id)));
create policy "invites_insert_admin" on public.invites for insert
  to authenticated with check ((select private.is_admin_of(company_id)));
create policy "invites_update_admin" on public.invites for update
  to authenticated using ((select private.is_admin_of(company_id)))
  with check ((select private.is_admin_of(company_id)));

grant select on public.invites to authenticated;
grant insert (company_id) on public.invites to authenticated;   -- token, dates and creator come from defaults
grant update (revoked_at) on public.invites to authenticated;

-- ---------------------------------------------------------------------------
-- Functions the app calls (served at /rest/rpc). Each checks auth.uid() itself.
-- ---------------------------------------------------------------------------

-- Create a company and make the caller its admin. Fails if they already belong to one.
create function public.create_company(company_name text) returns uuid
  language plpgsql security definer set search_path = ''
  as $$
  declare
    uid text := (select auth.uid());
    new_id uuid;
  begin
    if uid is null then
      raise exception 'not signed in' using errcode = '42501';
    end if;
    if exists (select 1 from public.members m where m.user_id = uid) then
      raise exception 'already a member of a company' using errcode = 'P0001';
    end if;

    insert into public.companies (name, created_by)
      values (btrim(company_name), uid)
      returning id into new_id;

    insert into public.members (company_id, user_id, role, display_name, email)
      values (new_id, uid, 'admin',
              coalesce((select auth.jwt()) ->> 'name', ''),
              coalesce((select auth.email()), ''));

    return new_id;
  end
  $$;

revoke execute on function public.create_company(text) from public, anon;
grant execute on function public.create_company(text) to authenticated;

-- Join the company behind a valid invite token, as an employee.
create function public.accept_invite(invite_token text) returns uuid
  language plpgsql security definer set search_path = ''
  as $$
  declare
    uid text := (select auth.uid());
    target uuid;
  begin
    if uid is null then
      raise exception 'not signed in' using errcode = '42501';
    end if;

    select i.company_id into target
      from public.invites i
      where i.token = invite_token
        and i.revoked_at is null
        and i.expires_at > now();
    if target is null then
      raise exception 'invite not valid' using errcode = 'P0002';
    end if;

    if exists (select 1 from public.members m where m.user_id = uid) then
      if exists (select 1 from public.members m where m.user_id = uid and m.company_id = target) then
        return target;   -- already joined: opening the link again is harmless
      end if;
      raise exception 'already a member of a company' using errcode = 'P0001';
    end if;

    insert into public.members (company_id, user_id, role, display_name, email)
      values (target, uid, 'employee',
              coalesce((select auth.jwt()) ->> 'name', ''),
              coalesce((select auth.email()), ''));

    return target;
  end
  $$;

revoke execute on function public.accept_invite(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated;

-- What a visitor with an invite link may see before signing in: the company name only.
create function public.invite_info(invite_token text)
  returns table (company_name text, is_valid boolean)
  language sql stable security definer set search_path = ''
  as $$
    select c.name, (i.revoked_at is null and i.expires_at > now())
    from public.invites i
    join public.companies c on c.id = i.company_id
    where i.token = invite_token
  $$;

revoke execute on function public.invite_info(text) from public;
grant execute on function public.invite_info(text) to anon, authenticated;
