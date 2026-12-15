-- The doodles became poses of the cookie character.
alter table public.fortunes drop constraint if exists fortunes_doodle_check;
update public.fortunes set doodle = case doodle
  when 'winner' then 'sing'
  when 'star' then 'wow'
  when 'cat' then 'peek'
  when 'trophy' then 'love'
  when 'ghost' then 'sleepy'
  when 'clover' then 'zen'
  else doodle end;
alter table public.fortunes add constraint fortunes_doodle_check
  check (doodle in ('wow','love','sing','zen','peek','sleepy'));
