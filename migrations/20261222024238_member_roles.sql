-- More than one admin per company.
--
-- Rules, in plain words:
--   * An admin can make an employee an admin, or an admin an employee (themselves included).
--   * A company always keeps at least one admin. This holds for every way a member stops being
--     an admin: a role change, removing them, or (later) deleting their account. Two admins acting
--     at the same moment can't both get through: each change locks the company row first.
--   * Deleting a whole company is the one exception: its members go with it.
--   * The shared demo company's people can't be changed.

-- ---------------------------------------------------------------------------
-- A company always keeps an admin
-- ---------------------------------------------------------------------------

create function private.keep_an_admin() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
  begin
    -- Only an admin who stops being one matters.
    if old.role <> 'admin' or (tg_op = 'UPDATE' and new.role = 'admin') then
      return case when tg_op = 'DELETE' then old else new end;
    end if;

    -- Changes to one company's admins wait for each other here.
    perform 1 from public.companies c where c.id = old.company_id for update;
    if not found then
      -- The company itself is being deleted: its members go with it.
      return case when tg_op = 'DELETE' then old else new end;
    end if;

    if not exists (
      select 1 from public.members m
      where m.company_id = old.company_id
        and m.role = 'admin'
        and m.user_id <> old.user_id
    ) then
      raise exception 'a company needs at least one admin' using errcode = 'P0001';
    end if;

    return case when tg_op = 'DELETE' then old else new end;
  end
  $$;

create trigger members_keep_an_admin
  before update of role or delete on public.members
  for each row execute function private.keep_an_admin();

-- ---------------------------------------------------------------------------
-- Changing someone's role
-- ---------------------------------------------------------------------------

-- Admins of the person's company only. Nobody can make themselves an admin.
create function public.set_member_role(p_user text, p_role text) returns void
  language plpgsql security definer set search_path = ''
  as $$
  declare
    uid text := (select auth.uid());
    target_company uuid;
    target_protected boolean;
    demo boolean;
  begin
    if uid is null then
      raise exception 'not signed in' using errcode = '42501';
    end if;
    if p_role is null or p_role not in ('admin', 'employee') then
      raise exception 'not a role' using errcode = '22023';
    end if;

    select m.company_id, m.protected into target_company, target_protected
      from public.members m
      where m.user_id = p_user;
    if not found or not private.is_admin_of(target_company) then
      raise exception 'not allowed' using errcode = '42501';
    end if;

    select c.is_demo into demo from public.companies c where c.id = target_company;
    if demo or target_protected then
      raise exception 'this is part of the shared demo' using errcode = 'P0001';
    end if;

    update public.members
      set role = p_role
      where user_id = p_user and company_id = target_company and role <> p_role;
  end
  $$;

revoke execute on function public.set_member_role(text, text) from public, anon;
grant execute on function public.set_member_role(text, text) to authenticated;
