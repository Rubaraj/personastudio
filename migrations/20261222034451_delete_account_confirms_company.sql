-- Deleting your account, with one more safeguard: the company only goes if the person agreed
-- to that. They confirm by typing the company's name; the app passes p_company_too = true.
--
-- Why: someone sees "you'll leave the company" (another admin stays) and types DELETE. If that
-- other admin leaves at the same moment, they'd now be the last admin, and the company would go
-- without them ever agreeing to it. Now the database refuses instead, and the page explains.
--
-- Replaces the version without the argument (from ..._delete_my_account), which no released
-- app uses.

drop function public.delete_my_account_data();

create function public.delete_my_account_data(p_company_too boolean) returns text
  language plpgsql security definer set search_path = ''
  as $$
  declare
    me text := (select auth.uid())::text;
    company uuid;
    my_role text;
    locked boolean;
    demo boolean;
  begin
    if me is null then
      raise exception 'not signed in' using errcode = '42501';
    end if;

    select m.company_id into company from public.members m where m.user_id = me;
    if company is null then
      delete from public.ai_usage where user_id = me;
      return 'no_company';
    end if;

    -- Wait for any other change to this company's admins, then read the member row again.
    select c.is_demo into demo from public.companies c where c.id = company for update;
    select m.role, m.protected into my_role, locked
      from public.members m where m.user_id = me and m.company_id = company;
    if not found then
      -- Removed (or the company deleted) while we waited.
      delete from public.ai_usage where user_id = me;
      return 'no_company';
    end if;
    if demo or locked then
      raise exception 'this is part of the shared demo' using errcode = '42501';
    end if;

    if my_role = 'admin' and not exists (
      select 1 from public.members m
      where m.company_id = company and m.role = 'admin' and m.user_id <> me
    ) then
      if not coalesce(p_company_too, false) then
        raise exception 'you are the only admin: deleting your account deletes the company' using errcode = 'P0001';
      end if;
      delete from public.companies where id = company;
      delete from public.ai_usage where user_id = me;
      return 'company_deleted';
    end if;

    delete from public.members where user_id = me and company_id = company;
    delete from public.ai_usage where user_id = me;
    return 'left_company';
  end
  $$;

revoke execute on function public.delete_my_account_data(boolean) from public, anon;
grant execute on function public.delete_my_account_data(boolean) to authenticated;
