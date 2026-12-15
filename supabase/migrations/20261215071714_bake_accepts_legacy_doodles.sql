-- Old clients still send the earlier doodle names; map them to poses.
create or replace function public.bake_fortune(p_author uuid, p_body text, p_doodle text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  v_doodle text := case p_doodle
    when 'winner' then 'sing' when 'star' then 'wow' when 'cat' then 'peek'
    when 'trophy' then 'love' when 'ghost' then 'sleepy' when 'clover' then 'zen'
    else p_doodle end;
  v_id bigint;
begin
  if p_author is null then raise exception 'missing author'; end if;
  if char_length(v_body) < 1 or char_length(v_body) > 100 then raise exception 'bad length'; end if;
  if v_body ~* '(https?://|www\.|\.com\b)' then raise exception 'no links'; end if;
  if v_body ~* '\m(fuck\w*|shit\w*|cunt\w*|nigg\w*|fag\w*|retard\w*|whore\w*|slut\w*|rape\w*)\M' then
    raise exception 'not nice';
  end if;
  if (select count(*) from public.fortunes
       where author_id = p_author and created_at > now() - interval '10 minutes') >= 6 then
    raise exception 'slow down';
  end if;

  insert into public.fortunes (body, doodle, author_id)
  values (v_body, v_doodle, p_author) returning id into v_id;

  return jsonb_build_object('id', v_id,
    'total', (select count(*) from public.fortunes where not hidden));
end;
$$;
