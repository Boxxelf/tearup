-- Writers can sign with a nickname, and a shared link can open one specific fortune.

alter table public.fortunes
  add column nickname text check (nickname is null or char_length(nickname) between 1 and 20);

-- draw_fortune gains an optional fortune id (from a shared link).
drop function if exists public.draw_fortune(uuid);
create function public.draw_fortune(p_reader uuid, p_fortune bigint default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  roll double precision := random();
  v_tier text := 'common';
  f public.fortunes%rowtype;
begin
  if p_fortune is not null then
    select * into f from public.fortunes where id = p_fortune and not hidden;
  end if;

  if f.id is null and roll < 0.04 then
    select * into f from public.fortunes
     where not hidden and not is_seed
       and author_id is distinct from p_reader
       and created_at > now() - interval '10 minutes'
     order by random() limit 1;
    if found then v_tier := 'fresh'; end if;
  end if;

  if f.id is null and roll < 0.16 then
    select * into f from (
      select * from public.fortunes
       where not hidden and author_id is distinct from p_reader
       order by read_count desc, id limit 12
    ) top order by random() limit 1;
    if found then v_tier := 'golden'; end if;
  end if;

  if f.id is null then
    select * into f from public.fortunes
     where not hidden and author_id is distinct from p_reader
     order by random() * (1 + ln(1 + read_count)) limit 1;
  end if;

  if f.id is null then
    return null;
  end if;

  update public.fortunes set read_count = read_count + 1
   where id = f.id returning read_count into f.read_count;
  insert into public.opens (fortune_id, reader_id, tier) values (f.id, p_reader, v_tier);

  return jsonb_build_object(
    'id', f.id, 'body', f.body, 'doodle', f.doodle, 'name', f.nickname,
    'created_at', f.created_at, 'reads', f.read_count, 'tier', v_tier
  );
end;
$$;

-- bake_fortune gains an optional nickname.
drop function if exists public.bake_fortune(uuid, text, text);
create function public.bake_fortune(p_author uuid, p_body text, p_doodle text, p_name text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  v_name text := nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), '');
  v_doodle text := case p_doodle
    when 'winner' then 'sing' when 'star' then 'wow' when 'cat' then 'peek'
    when 'trophy' then 'love' when 'ghost' then 'sleepy' when 'clover' then 'zen'
    else p_doodle end;
  v_bad text := '\m(fuck\w*|shit\w*|cunt\w*|nigg\w*|fag\w*|retard\w*|whore\w*|slut\w*|rape\w*)\M';
  v_link text := '(https?://|www\.|\.com\b)';
  v_id bigint;
begin
  if p_author is null then raise exception 'missing author'; end if;
  if char_length(v_body) < 1 or char_length(v_body) > 100 then raise exception 'bad length'; end if;
  if v_name is not null and char_length(v_name) > 20 then raise exception 'name too long'; end if;
  if v_body ~* v_link or coalesce(v_name, '') ~* v_link then raise exception 'no links'; end if;
  if v_body ~* v_bad or coalesce(v_name, '') ~* v_bad then raise exception 'not nice'; end if;
  if (select count(*) from public.fortunes
       where author_id = p_author and created_at > now() - interval '10 minutes') >= 6 then
    raise exception 'slow down';
  end if;

  insert into public.fortunes (body, doodle, author_id, nickname)
  values (v_body, v_doodle, p_author, v_name) returning id into v_id;

  return jsonb_build_object('id', v_id,
    'total', (select count(*) from public.fortunes where not hidden));
end;
$$;

revoke execute on function public.draw_fortune(uuid, bigint) from public;
revoke execute on function public.bake_fortune(uuid, text, text, text) from public;
grant execute on function public.draw_fortune(uuid, bigint) to anon, authenticated;
grant execute on function public.bake_fortune(uuid, text, text, text) to anon, authenticated;
