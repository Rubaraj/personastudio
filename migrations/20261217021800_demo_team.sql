-- A believable demo team for the team report (Dec 17, 2026).
--
-- The shared demo had one employee, so the admin's team report looked empty. This adds six
-- sample employees to the demo company with about four weeks of scored practice on the three
-- demo personas: a strong performer, one who improves, a voice-heavy one, one who struggles
-- (with an overdue assignment), one who only practises one scenario, and one who never starts.
--
-- They are members with no sign-in account (nobody can sign in as them), marked protected like
-- Avery and Jordan, so visitors can't remove them. Their practice is rebuilt from the templates
-- below by refresh_demo_team(), dated relative to the moment it runs, so "last 30 days" always
-- has data. The nightly demo repair calls it. It touches only these six people: never Avery,
-- Jordan or anything a visitor made. Every quote on their scorecards is a line they really said
-- in the stored transcript. Sessions are at least a day old, so they never use the demo's
-- shared daily voice minutes.

create table private.demo_team (
  user_id       text primary key check (user_id like 'demo-team-%'),
  display_name  text not null,
  email         text not null,
  sort          integer not null
);

create table private.demo_team_assignments (
  user_id      text not null references private.demo_team (user_id) on delete cascade,
  demo_key     text not null references private.demo_seed (demo_key) on delete cascade,
  due_in_days  integer,              -- from the day of the refresh; negative: already past
  primary key (user_id, demo_key)
);

-- One template conversation per persona and level: the transcript and its scorecard.
create table private.demo_team_templates (
  demo_key  text not null references private.demo_seed (demo_key) on delete cascade,
  level     text not null check (level in ('strong', 'medium', 'weak')),
  lines     jsonb not null check (jsonb_typeof(lines) = 'array'),      -- [{"speaker", "text"}]
  criteria  jsonb not null check (jsonb_typeof(criteria) = 'array'),   -- as on scorecards
  summary   text not null,
  tips      jsonb not null check (jsonb_typeof(tips) = 'array'),
  primary key (demo_key, level)
);

create table private.demo_team_sessions (
  id           integer generated always as identity primary key,
  user_id      text not null references private.demo_team (user_id) on delete cascade,
  demo_key     text not null,
  level        text not null,
  days_ago     numeric not null check (days_ago >= 1),
  score_shift  integer not null default 0 check (score_shift between -1 and 1),  -- nudges the 1st and 3rd scores
  voice_seconds integer check (voice_seconds between 60 and 600),                -- null: a text practice
  foreign key (demo_key, level) references private.demo_team_templates (demo_key, level) on delete cascade
);

revoke all on private.demo_team, private.demo_team_assignments, private.demo_team_templates,
  private.demo_team_sessions from public, anon, authenticated;

insert into private.demo_team (user_id, display_name, email, sort) values
  ('demo-team-maya', 'Maya Chen', 'maya.chen@example.com', 1),
  ('demo-team-leo', 'Leo Okafor', 'leo.okafor@example.com', 2),
  ('demo-team-sofia', 'Sofia Romero', 'sofia.romero@example.com', 3),
  ('demo-team-ethan', 'Ethan Brooks', 'ethan.brooks@example.com', 4),
  ('demo-team-hannah', 'Hannah Kim', 'hannah.kim@example.com', 5),
  ('demo-team-omar', 'Omar Haddad', 'omar.haddad@example.com', 6);

insert into private.demo_team_assignments (user_id, demo_key, due_in_days) values
  ('demo-team-maya', 'emily', -14),
  ('demo-team-leo', 'emily', -12),
  ('demo-team-sofia', 'emily', 5),
  ('demo-team-ethan', 'emily', -5),
  ('demo-team-omar', 'emily', 7),
  ('demo-team-maya', 'marcus', null),
  ('demo-team-sofia', 'marcus', 10),
  ('demo-team-leo', 'marcus', 3),
  ('demo-team-hannah', 'priya', -10),
  ('demo-team-omar', 'priya', -2);

insert into private.demo_team_templates (demo_key, level, lines, criteria, summary, tips) values
  ('emily', 'strong',
   $j$[{"speaker": "persona", "text": "This is the second laptop you've sent me with a cracked screen. I want a full refund, today."}, {"speaker": "employee", "text": "Emily, I'm really sorry. Two damaged deliveries in one month is not okay, and I understand why you're angry."}, {"speaker": "persona", "text": "Sorry doesn't fix it. If this isn't sorted today, I'm posting a one-star review with photos."}, {"speaker": "employee", "text": "That's fair, and I'd rather fix it than ask you to wait. I'm taking this on myself, so you won't need to explain it again."}, {"speaker": "persona", "text": "Fine. So what actually happens now?"}, {"speaker": "employee", "text": "I'm processing your full refund right now. You'll get a confirmation email within the hour, and the money is back on your card in three to five working days."}, {"speaker": "persona", "text": "And the broken laptop?"}, {"speaker": "employee", "text": "I'll email a prepaid return label today, and the courier collects it whenever suits you. Your photos from the first claim are enough, so there's nothing else to send."}, {"speaker": "persona", "text": "Okay. That's more like it. Thank you."}]$j$::jsonb,
   $j$[{"name": "Empathy", "score": 5, "evidence": ["Two damaged deliveries in one month is not okay, and I understand why you're angry."], "feedback": "You named the repeat failure and her anger in plain words, which lowered the temperature straight away."}, {"name": "Ownership", "score": 5, "evidence": ["I'm taking this on myself, so you won't need to explain it again."], "feedback": "Clear personal ownership, with no blame on the courier or policy."}, {"name": "Clear next steps", "score": 4, "evidence": ["You'll get a confirmation email within the hour, and the money is back on your card in three to five working days."], "feedback": "Specific times for the refund and the return label. Saying who sends the confirmation would make it complete."}, {"name": "Staying calm", "score": 4, "evidence": ["That's fair, and I'd rather fix it than ask you to wait."], "feedback": "You stayed steady when she threatened a review and turned it back to the fix."}]$j$::jsonb,
   'A strong call: you calmed Emily quickly, owned the problem and gave her a refund with clear times. She ended the call satisfied.',
   $j$["Say who will send the confirmation email, so she knows exactly who to contact.", "Use her name once more near the end to close warmly."]$j$::jsonb),
  ('emily', 'medium',
   $j$[{"speaker": "persona", "text": "This is the second laptop you've sent me with a cracked screen. I want a full refund, today."}, {"speaker": "employee", "text": "I'm sorry to hear that. Can I take your order number?"}, {"speaker": "persona", "text": "It's on the claim I already made. Do you not have it?"}, {"speaker": "employee", "text": "Sorry, yes, I can see it now. It looks like the courier damaged it again."}, {"speaker": "persona", "text": "I don't care who damaged it. I'll post a one-star review with photos if this isn't fixed today."}, {"speaker": "employee", "text": "I understand. I can send you a replacement, or I can request a refund for you."}, {"speaker": "persona", "text": "A refund. Today."}, {"speaker": "employee", "text": "I'll request the refund now. The finance team usually processes them within a week."}, {"speaker": "persona", "text": "A week? Fine. Whatever."}]$j$::jsonb,
   $j$[{"name": "Empathy", "score": 3, "evidence": ["I'm sorry to hear that."], "feedback": "A polite apology, but generic. Naming that this is the second damaged laptop would show you'd really heard her."}, {"name": "Ownership", "score": 2, "evidence": ["It looks like the courier damaged it again."], "feedback": "Pointing at the courier sounds like blame. Emily wanted you to own the fix."}, {"name": "Clear next steps", "score": 3, "evidence": ["The finance team usually processes them within a week."], "feedback": "There is a next step, but 'usually within a week' is vague and hands it to another team."}, {"name": "Staying calm", "score": 4, "evidence": ["I understand. I can send you a replacement, or I can request a refund for you."], "feedback": "You stayed calm and offered options when she threatened a review."}]$j$::jsonb,
   'You stayed calm and offered a refund, but the apology was generic and the courier came up as the cause. Emily left frustrated by the vague timeline.',
   $j$["Acknowledge the repeat failure in your own words before asking for details.", "Give a firm date for the refund and say who will send the confirmation."]$j$::jsonb),
  ('emily', 'weak',
   $j$[{"speaker": "persona", "text": "This is the second laptop you've sent me with a cracked screen. I want a full refund, today."}, {"speaker": "employee", "text": "Hi, can you give me your order number and send photos of the damage?"}, {"speaker": "persona", "text": "I already sent photos for the first claim. Why would I send them again?"}, {"speaker": "employee", "text": "That's our policy for every claim, I'm afraid."}, {"speaker": "persona", "text": "Then I'll post a one-star review with those photos today."}, {"speaker": "employee", "text": "You can do that, but it won't speed anything up."}, {"speaker": "persona", "text": "Unbelievable. Do I get my refund or not?"}, {"speaker": "employee", "text": "I can log a ticket and someone will get back to you."}]$j$::jsonb,
   $j$[{"name": "Empathy", "score": 1, "evidence": [], "feedback": "There was no acknowledgement of the two damaged deliveries or of how Emily felt."}, {"name": "Ownership", "score": 2, "evidence": ["That's our policy for every claim, I'm afraid."], "feedback": "Hiding behind policy made Emily feel she was the problem."}, {"name": "Clear next steps", "score": 2, "evidence": ["I can log a ticket and someone will get back to you."], "feedback": "No owner and no time, so she had nothing to hold on to."}, {"name": "Staying calm", "score": 1, "evidence": ["You can do that, but it won't speed anything up."], "feedback": "This reads as a challenge and escalated the call."}]$j$::jsonb,
   'The call escalated: Emily was asked to repeat herself, met policy instead of help, and ended without a refund or a time.',
   $j$["Start with an apology that names what went wrong twice.", "Never ask for photos she already sent; check the first claim instead.", "End with a specific action, who does it and by when."]$j$::jsonb),
  ('marcus', 'strong',
   $j$[{"speaker": "persona", "text": "I've got ten minutes. You wanted to talk about support plans?"}, {"speaker": "employee", "text": "Thanks for the time, Marcus. Before I say anything about us, how is support working for your team today?"}, {"speaker": "persona", "text": "Badly. Our warehouses run night shifts and tickets sit until morning."}, {"speaker": "employee", "text": "So the real gap is overnight cover at the warehouses. What happens on a night shift when something breaks?"}, {"speaker": "persona", "text": "Someone calls me at home. What happens when you miss your response time? Because the last people just said sorry."}, {"speaker": "employee", "text": "Honest answer: it can happen. When we miss it, you get service credits on that month's bill, and you can see our response times on a live dashboard."}, {"speaker": "persona", "text": "Hm. Credits are something, at least."}, {"speaker": "employee", "text": "Would a 30-day pilot on one warehouse's night shift help you judge that for yourself, with no long contract?"}, {"speaker": "persona", "text": "A pilot I could do. Send me the details."}]$j$::jsonb,
   $j$[{"name": "Discovery questions", "score": 5, "evidence": ["Before I say anything about us, how is support working for your team today?", "What happens on a night shift when something breaks?"], "feedback": "Open questions before any pitch, and a sharp follow-up on the night shifts."}, {"name": "Listening", "score": 4, "evidence": ["So the real gap is overnight cover at the warehouses."], "feedback": "Good play-back of his pain. Tying the pilot to 'calls at home' would land even better."}, {"name": "Handling objections", "score": 5, "evidence": ["Honest answer: it can happen. When we miss it, you get service credits on that month's bill"], "feedback": "Honest about misses and concrete about the remedy, which is what won him over."}, {"name": "Next step", "score": 4, "evidence": ["Would a 30-day pilot on one warehouse's night shift help you judge that for yourself, with no long contract?"], "feedback": "A low-pressure next step he agreed to. Confirm a date before ending."}]$j$::jsonb,
   'A strong discovery call: you asked before pitching, handled the ''burned before'' objection honestly and Marcus agreed to a pilot.',
   $j$["Put a date on the pilot start before you hang up.", "Use his own words ('someone calls me at home') when you summarise the value."]$j$::jsonb),
  ('marcus', 'medium',
   $j$[{"speaker": "persona", "text": "I've got ten minutes. You wanted to talk about support plans?"}, {"speaker": "employee", "text": "Thanks, Marcus. Can you tell me a bit about your current support setup?"}, {"speaker": "persona", "text": "We have a provider. Night shifts are the problem."}, {"speaker": "employee", "text": "Got it. Our plans include 24/7 cover and a dedicated account manager, so nights are covered."}, {"speaker": "persona", "text": "What happens when you miss your response time? Because the last people just said sorry."}, {"speaker": "employee", "text": "We rarely miss it. Our customers are very happy with us."}, {"speaker": "persona", "text": "Everyone says that."}, {"speaker": "employee", "text": "Could we book a follow-up call next week to go through pricing?"}, {"speaker": "persona", "text": "Maybe. Email me."}]$j$::jsonb,
   $j$[{"name": "Discovery questions", "score": 3, "evidence": ["Can you tell me a bit about your current support setup?"], "feedback": "A good opening question, but you moved to the pitch after one short answer."}, {"name": "Listening", "score": 3, "evidence": ["Got it. Our plans include 24/7 cover and a dedicated account manager, so nights are covered."], "feedback": "You heard 'night shifts' but jumped to features instead of asking what happens at night."}, {"name": "Handling objections", "score": 2, "evidence": ["We rarely miss it. Our customers are very happy with us."], "feedback": "This sounds like the 'sorry' he heard last time. Say what happens when you do miss."}, {"name": "Next step", "score": 3, "evidence": ["Could we book a follow-up call next week to go through pricing?"], "feedback": "A next step, but pricing isn't what he cares about yet."}]$j$::jsonb,
   'You opened well but pitched too early, and the objection got a reassurance instead of an answer. Marcus stayed guarded.',
   $j$["Ask two more questions about the night shifts before mentioning any plan.", "Answer 'what happens when you miss' with a concrete remedy, such as service credits."]$j$::jsonb),
  ('marcus', 'weak',
   $j$[{"speaker": "persona", "text": "I've got ten minutes. You wanted to talk about support plans?"}, {"speaker": "employee", "text": "Great to meet you! Our premium plan is the best on the market, with 24/7 support and a 99.9% uptime guarantee."}, {"speaker": "persona", "text": "Let me stop you there. Why should I believe that?"}, {"speaker": "employee", "text": "Because we're the market leader. Most companies your size choose premium."}, {"speaker": "persona", "text": "What happens when you miss your response time? Because the last people just said sorry."}, {"speaker": "employee", "text": "That won't happen with us."}, {"speaker": "persona", "text": "Right. I think we're done here."}, {"speaker": "employee", "text": "Can I send you a contract to sign today?"}]$j$::jsonb,
   $j$[{"name": "Discovery questions", "score": 1, "evidence": [], "feedback": "No questions about Marcus's setup before the pitch."}, {"name": "Listening", "score": 1, "evidence": ["Because we're the market leader. Most companies your size choose premium."], "feedback": "The answer was about you, not about anything Marcus said."}, {"name": "Handling objections", "score": 1, "evidence": ["That won't happen with us."], "feedback": "Promising perfection to someone who was burned before loses trust."}, {"name": "Next step", "score": 2, "evidence": ["Can I send you a contract to sign today?"], "feedback": "A high-pressure ask after he had said the call was over."}]$j$::jsonb,
   'The pitch came first and the objection got a promise nobody could keep. Marcus ended the call.',
   $j$["Open with a question about his current support, not a product claim.", "When he raises a past failure, acknowledge it and explain your remedy honestly."]$j$::jsonb),
  ('priya', 'strong',
   $j$[{"speaker": "persona", "text": "Hi, sorry, I'm new and I can't sign in. I'm so sorry to bother you."}, {"speaker": "employee", "text": "No need to be sorry, Priya, this happens to lots of people on their first day. We'll sort it together."}, {"speaker": "persona", "text": "Thank you. I typed the password from the sheet but it says it's wrong."}, {"speaker": "employee", "text": "Okay. Is there any other message on the screen, maybe something about attempts?"}, {"speaker": "persona", "text": "Oh, sorry, yes. It says too many attempts."}, {"speaker": "employee", "text": "That explains it: after a few wrong tries the account locks itself for safety. I've just unlocked it for you."}, {"speaker": "persona", "text": "Thank you! But what if the password is still wrong?"}, {"speaker": "employee", "text": "Look closely at the password: it has a zero and a capital O that look alike. The zero is narrower. Try typing it slowly."}, {"speaker": "persona", "text": "It worked! I'm in."}, {"speaker": "employee", "text": "Brilliant. If it ever locks again, just call this number and we'll unlock it in a minute."}]$j$::jsonb,
   $j$[{"name": "Plain language", "score": 5, "evidence": ["after a few wrong tries the account locks itself for safety"], "feedback": "Every step was explained without jargon."}, {"name": "Patience", "score": 5, "evidence": ["No need to be sorry, Priya, this happens to lots of people on their first day."], "feedback": "Warm and unhurried from the first line, which settled her nerves."}, {"name": "Troubleshooting", "score": 4, "evidence": ["Is there any other message on the screen, maybe something about attempts?"], "feedback": "A smart question that found the lockout fast. Checking Caps Lock early is a good habit too."}, {"name": "Reassurance", "score": 5, "evidence": ["If it ever locks again, just call this number and we'll unlock it in a minute."], "feedback": "She knows exactly what to do next time."}]$j$::jsonb,
   'An excellent call: friendly, jargon-free and quick to find both problems. Priya signed in and knows what to do next time.',
   $j$["Ask about Caps Lock as a quick first check.", "Offer to stay on the line while she signs in for the first time."]$j$::jsonb),
  ('priya', 'medium',
   $j$[{"speaker": "persona", "text": "Hi, sorry, I'm new and I can't sign in. I'm so sorry to bother you."}, {"speaker": "employee", "text": "Hi Priya. What's your username?"}, {"speaker": "persona", "text": "Sorry, it's pnair. I think."}, {"speaker": "employee", "text": "Okay. Have you checked Caps Lock is off?"}, {"speaker": "persona", "text": "I think so. Sorry. It still says wrong password."}, {"speaker": "employee", "text": "Your account is locked out in AD, so I'll reset your credentials."}, {"speaker": "persona", "text": "Sorry, I don't know what that means."}, {"speaker": "employee", "text": "It just means I'm giving you a new password. I've sent it to your manager."}, {"speaker": "persona", "text": "Okay, thank you."}]$j$::jsonb,
   $j$[{"name": "Plain language", "score": 2, "evidence": ["Your account is locked out in AD, so I'll reset your credentials."], "feedback": "'AD' and 'credentials' confused her. Say 'your account is locked' instead."}, {"name": "Patience", "score": 4, "evidence": ["It just means I'm giving you a new password."], "feedback": "You explained again kindly when she didn't understand."}, {"name": "Troubleshooting", "score": 3, "evidence": ["Have you checked Caps Lock is off?"], "feedback": "Sensible checks, but you missed the 0 and O mix-up, so it may happen again."}, {"name": "Reassurance", "score": 3, "evidence": ["I've sent it to your manager."], "feedback": "She has a way forward, but not what to do if it happens again."}]$j$::jsonb,
   'Friendly and patient, but the jargon confused Priya and the real cause (0 versus O) was never found.',
   $j$["Swap jargon for everyday words: 'locked', 'new password'.", "Ask what the screen says; it would have shown the 'too many attempts' message."]$j$::jsonb),
  ('priya', 'weak',
   $j$[{"speaker": "persona", "text": "Hi, sorry, I'm new and I can't sign in. I'm so sorry to bother you."}, {"speaker": "employee", "text": "Username and employee ID please."}, {"speaker": "persona", "text": "Sorry, it's pnair, and I don't know my employee ID. Sorry."}, {"speaker": "employee", "text": "You need to set up MFA on the authenticator app first."}, {"speaker": "persona", "text": "I don't know what that means, and my phone is nearly out of battery."}, {"speaker": "employee", "text": "Then you'll have to charge it and call back."}, {"speaker": "persona", "text": "Oh. Okay. Sorry."}]$j$::jsonb,
   $j$[{"name": "Plain language", "score": 1, "evidence": ["You need to set up MFA on the authenticator app first."], "feedback": "'MFA' and 'authenticator' meant nothing to a new starter."}, {"name": "Patience", "score": 1, "evidence": ["Then you'll have to charge it and call back."], "feedback": "Sending her away on day one left her more anxious."}, {"name": "Troubleshooting", "score": 2, "evidence": ["Username and employee ID please."], "feedback": "You asked for details but never asked what was actually going wrong."}, {"name": "Reassurance", "score": 1, "evidence": [], "feedback": "She ended the call unsure what to do."}]$j$::jsonb,
   'The call was brisk and full of jargon, and Priya was sent away without a fix.',
   $j$["Start by telling her this happens a lot and you'll fix it together.", "Ask what she sees on screen before anything else."]$j$::jsonb);

insert into private.demo_team_sessions (user_id, demo_key, days_ago, level, score_shift, voice_seconds) values
  ('demo-team-maya', 'emily', 26.2, 'strong', 0, null),
  ('demo-team-maya', 'marcus', 21.4, 'strong', -1, 410),
  ('demo-team-maya', 'emily', 14.1, 'strong', -1, null),
  ('demo-team-maya', 'priya', 10.3, 'strong', 0, null),
  ('demo-team-maya', 'marcus', 6.2, 'strong', 0, null),
  ('demo-team-maya', 'emily', 3.4, 'strong', 0, 380),
  ('demo-team-maya', 'priya', 2.1, 'strong', -1, null),
  ('demo-team-leo', 'emily', 27.3, 'weak', 0, null),
  ('demo-team-leo', 'emily', 22.2, 'weak', 1, null),
  ('demo-team-leo', 'emily', 17.4, 'medium', 0, null),
  ('demo-team-leo', 'marcus', 13.1, 'weak', 1, null),
  ('demo-team-leo', 'emily', 9.2, 'medium', 1, null),
  ('demo-team-leo', 'marcus', 5.3, 'medium', 0, 470),
  ('demo-team-leo', 'emily', 1.5, 'strong', -1, null),
  ('demo-team-sofia', 'emily', 24.3, 'medium', 0, 520),
  ('demo-team-sofia', 'priya', 19.2, 'strong', -1, 300),
  ('demo-team-sofia', 'marcus', 15.4, 'medium', 0, 600),
  ('demo-team-sofia', 'emily', 8.1, 'medium', 1, 450),
  ('demo-team-sofia', 'priya', 4.2, 'medium', 1, 330),
  ('demo-team-ethan', 'emily', 20.3, 'weak', 0, null),
  ('demo-team-ethan', 'emily', 11.2, 'weak', 1, null),
  ('demo-team-ethan', 'marcus', 6.4, 'weak', 0, null),
  ('demo-team-hannah', 'priya', 25.1, 'medium', 0, null),
  ('demo-team-hannah', 'priya', 16.3, 'strong', -1, null),
  ('demo-team-hannah', 'priya', 7.2, 'strong', 0, 280);


create function public.refresh_demo_team() returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
  declare
    company uuid;
    v_admin text;
    s record;
    t record;
    pid uuid;
    sid uuid;
    started timestamptz;
    crit jsonb;
    avg_score numeric;
    members_added integer := 0;
    sessions_made integer := 0;
    fixed integer;
  begin
    select c.id into company from public.companies c where c.is_demo order by c.created_at limit 1;
    select user_id into v_admin from private.demo_people where role = 'admin';
    if company is null or v_admin is null then
      return jsonb_build_object('ok', false, 'reason', 'no demo company or demo admin yet');
    end if;

    -- The six sample employees, in the demo company and protected.
    insert into public.members (company_id, user_id, role, display_name, email, protected)
      select company, d.user_id, 'employee', d.display_name, d.email, true
      from private.demo_team d
      where not exists (select 1 from public.members m where m.user_id = d.user_id)
      order by d.sort;
    get diagnostics members_added = row_count;
    update public.members m set role = 'employee', display_name = d.display_name, email = d.email, protected = true
      from private.demo_team d
      where m.user_id = d.user_id and m.company_id = company
        and (m.role, m.display_name, m.email, m.protected) is distinct from ('employee', d.display_name, d.email, true);

    -- Their history and assignments, rebuilt so the dates stay recent.
    delete from public.practice_sessions ps
      where ps.company_id = company and ps.employee_id in (select user_id from private.demo_team);
    delete from public.assignments a
      where a.company_id = company and a.employee_id in (select user_id from private.demo_team);

    insert into public.assignments (company_id, persona_id, employee_id, due_on, assigned_by, completed_at, protected)
      select company, p.id, da.user_id,
             case when da.due_in_days is null then null else current_date + da.due_in_days end,
             v_admin, null, true
      from private.demo_team_assignments da
      join public.personas p on p.company_id = company and p.demo_key = da.demo_key
      join public.members m on m.company_id = company and m.user_id = da.user_id;

    for s in select * from private.demo_team_sessions order by id loop
      select p.id into pid from public.personas p where p.company_id = company and p.demo_key = s.demo_key;
      continue when pid is null
        or not exists (select 1 from public.members m where m.company_id = company and m.user_id = s.user_id);
      select * into t from private.demo_team_templates where demo_key = s.demo_key and level = s.level;
      started := date_trunc('minute', now() - make_interval(secs => s.days_ago * 86400));

      insert into public.practice_sessions (company_id, persona_id, employee_id, mode, status, replies,
                                            started_at, ended_at, relay_started_at, voice_seconds, call_cap_seconds)
        values (company, pid, s.user_id,
                case when s.voice_seconds is null then 'text' else 'voice' end, 'scored',
                (select count(*) from jsonb_array_elements(t.lines) l where l->>'speaker' = 'persona'),
                started,
                started + make_interval(secs => coalesce(s.voice_seconds, 300 + jsonb_array_length(t.lines) * 25)),
                case when s.voice_seconds is null then null else started end,
                s.voice_seconds,
                case when s.voice_seconds is null then null else 600 end)
        returning id into sid;

      insert into public.messages (session_id, company_id, employee_id, seq, speaker, text, created_at)
        select sid, company, s.user_id, (l.n - 1)::integer, l.v->>'speaker', l.v->>'text',
               started + make_interval(secs => (l.n - 1) * 20)
        from jsonb_array_elements(t.lines) with ordinality as l(v, n);

      -- The score shift nudges the 1st and 3rd skills, so attempts on one template differ.
      select jsonb_agg(
               case when (c.n % 2) = 1
                    then jsonb_set(c.v, '{score}', to_jsonb(greatest(1, least(5, (c.v->>'score')::integer + s.score_shift))))
                    else c.v end
               order by c.n)
        into crit
        from jsonb_array_elements(t.criteria) with ordinality as c(v, n);
      select avg((c->>'score')::numeric) into avg_score from jsonb_array_elements(crit) c;

      insert into public.scorecards (session_id, company_id, employee_id, persona_id, overall_pct, criteria,
                                     summary, tips, model, created_at)
        values (sid, company, s.user_id, pid, round(avg_score / 5 * 100)::integer, crit,
                t.summary, t.tips, 'demo-sample',
                started + make_interval(secs => coalesce(s.voice_seconds, 300 + jsonb_array_length(t.lines) * 25) + 15));
      sessions_made := sessions_made + 1;
    end loop;

    -- As in the app: the first scored session completes the assignment.
    update public.assignments a
      set completed_at = (select min(ps.ended_at) from public.practice_sessions ps
                          where ps.persona_id = a.persona_id and ps.employee_id = a.employee_id and ps.status = 'scored')
      where a.company_id = company and a.employee_id in (select user_id from private.demo_team);

    return jsonb_build_object('ok', true, 'members_added', members_added, 'sessions', sessions_made);
  end
  $$;

revoke execute on function public.refresh_demo_team() from public, anon, authenticated;
grant execute on function public.refresh_demo_team() to service_role;

select public.refresh_demo_team();
