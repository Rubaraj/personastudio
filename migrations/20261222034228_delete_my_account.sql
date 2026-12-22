-- Deleting your account: what the database removes, in one step.
--
-- In plain words:
--   * An employee, or an admin while another admin stays: their membership goes, and with it
--     their assignments, practice sessions, messages, scorecards and compliance reviews (all of
--     those are linked to the membership and are deleted along with it). Their AI usage rows go too.
--   * The company's only admin: the whole company goes, with everything in it (members,
--     personas and their hidden instructions, assignments, sessions, messages, scorecards,
--     invites, AI usage). The other people keep their sign-in, and see "not part of a company".
--   * The shared demo, and anyone in it, is refused.
--   * Someone with no company: only their AI usage rows (if any) are removed.
--
-- The app then deletes the sign-in account itself through the server-side admin API. Our
-- tables keep user ids as plain text, so nothing here blocks that.
--
-- Two admins deleting their accounts at the same moment wait for each other on the company
-- row (as set_member_role and the keep_an_admin guard do), so the second one sees that they
-- are now the last admin and the company goes with them, never a company with no admin.

create function public.delete_my_account_data() returns text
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
      delete from public.companies where id = company;
      delete from public.ai_usage where user_id = me;
      return 'company_deleted';
    end if;

    delete from public.members where user_id = me and company_id = company;
    delete from public.ai_usage where user_id = me;
    return 'left_company';
  end
  $$;

revoke execute on function public.delete_my_account_data() from public, anon;
grant execute on function public.delete_my_account_data() to authenticated;
