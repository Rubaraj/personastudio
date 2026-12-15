-- Server-side scoring of voice calls.
--
-- A voice call is now scored by the server as soon as the relay reports that it ended, even
-- when the employee's browser is gone. That scoring has no signed-in user, so it can't call
-- use_ai_quota(), which reads auth.uid(). The daily limits move into one private function;
-- use_ai_quota() keeps working exactly as before for signed-in users, and the new
-- use_ai_quota_for() lets ONLY the server (service_role) charge a named user.

create function private.take_ai_quota(p_user text, p_kind text) returns boolean
  language plpgsql security definer set search_path = ''
  as $$
  declare
    company uuid;
    demo boolean;
    user_limit integer;
    company_limit integer;
    used integer;
    counted integer;
  begin
    if p_user is null then
      raise exception 'not signed in' using errcode = '42501';
    end if;
    select m.company_id, c.is_demo into company, demo
      from public.members m join public.companies c on c.id = m.company_id
      where m.user_id = p_user;
    if company is null then
      raise exception 'not a member of a company' using errcode = '42501';
    end if;

    -- Daily limits. The demo company is shared by every visitor, so it gets one shared cap.
    case p_kind
      when 'draft' then
        user_limit    := case when demo then 50 else 30 end;
        company_limit := case when demo then 50 else 200 end;
      when 'turn' then      -- one persona reply, including the opening line
        user_limit    := case when demo then 600 else 150 end;
        company_limit := case when demo then 600 else 1000 end;
      when 'score' then     -- one scorecard
        user_limit    := case when demo then 60 else 15 end;
        company_limit := case when demo then 60 else 100 end;
      when 'voice' then     -- one voice call, up to 7 minutes
        user_limit    := case when demo then 20 else 5 end;
        company_limit := case when demo then 20 else 50 end;
      else
        raise exception 'unknown kind' using errcode = '22023';
    end case;

    select coalesce(sum(u.count), 0) into used
      from public.ai_usage u
      where u.company_id = company and u.day = current_date and u.kind = p_kind;
    if used >= company_limit then
      return false;
    end if;

    insert into public.ai_usage as u (user_id, company_id, day, kind, count)
      values (p_user, company, current_date, p_kind, 1)
      on conflict (user_id, day, kind)
      do update set count = u.count + 1 where u.count < user_limit
      returning u.count into counted;
    return counted is not null;
  end
  $$;

revoke execute on function private.take_ai_quota(text, text) from public, anon, authenticated;

-- Signed-in users: unchanged behaviour, always charged to themselves.
create or replace function public.use_ai_quota(p_kind text) returns boolean
  language plpgsql security definer set search_path = ''
  as $$
  begin
    return private.take_ai_quota((select auth.uid()), p_kind);
  end
  $$;

revoke execute on function public.use_ai_quota(text) from public, anon;
grant execute on function public.use_ai_quota(text) to authenticated;

-- The server only (service_role): charge a named user, for work with no browser behind it.
create function public.use_ai_quota_for(p_user text, p_kind text) returns boolean
  language plpgsql security definer set search_path = ''
  as $$
  begin
    return private.take_ai_quota(p_user, p_kind);
  end
  $$;

revoke execute on function public.use_ai_quota_for(text, text) from public, anon, authenticated;
grant execute on function public.use_ai_quota_for(text, text) to service_role;
