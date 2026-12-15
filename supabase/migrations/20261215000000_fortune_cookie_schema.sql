-- tear up: fortune cookies passed between strangers.
-- Tables are locked (RLS on, no policies, no grants). The browser only calls the functions below.

create table public.fortunes (
  id bigint generated always as identity primary key,
  body text not null check (char_length(body) between 1 and 100),
  doodle text not null check (doodle in ('winner','star','cat','trophy','ghost','clover')),
  author_id uuid,
  is_seed boolean not null default false,
  read_count integer not null default 0,
  report_count integer not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index fortunes_author_idx on public.fortunes (author_id);
create index fortunes_created_idx on public.fortunes (created_at desc);

create table public.opens (
  id bigint generated always as identity primary key,
  fortune_id bigint not null references public.fortunes(id) on delete cascade,
  reader_id uuid not null,
  tier text not null check (tier in ('common','golden','fresh')),
  created_at timestamptz not null default now()
);
create index opens_fortune_idx on public.opens (fortune_id);

create table public.reports (
  fortune_id bigint not null references public.fortunes(id) on delete cascade,
  reader_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (fortune_id, reader_id)
);

alter table public.fortunes enable row level security;
alter table public.opens enable row level security;
alter table public.reports enable row level security;
revoke all on public.fortunes, public.opens, public.reports from anon, authenticated;

-- Draw one fortune at random. The tier is rolled on the server:
--   fresh  (4%):  written by someone else in the last 10 minutes
--   golden (12%): one of the most read fortunes
--   common:       weighted toward fortunes that have been read less
create or replace function public.draw_fortune(p_reader uuid)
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
  if roll < 0.04 then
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
    'id', f.id, 'body', f.body, 'doodle', f.doodle,
    'created_at', f.created_at, 'reads', f.read_count, 'tier', v_tier
  );
end;
$$;

-- Leave a fortune for the next stranger.
create or replace function public.bake_fortune(p_author uuid, p_body text, p_doodle text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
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
  values (v_body, p_doodle, p_author) returning id into v_id;

  return jsonb_build_object('id', v_id,
    'total', (select count(*) from public.fortunes where not hidden));
end;
$$;

-- Three distinct reports hide a fortune.
create or replace function public.report_fortune(p_fortune bigint, p_reader uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.reports (fortune_id, reader_id) values (p_fortune, p_reader)
  on conflict do nothing;
  if found then
    update public.fortunes
       set report_count = report_count + 1,
           hidden = hidden or (report_count + 1 >= 3 and not is_seed)
     where id = p_fortune;
  end if;
end;
$$;

create or replace function public.jar_stats(p_client uuid)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'total', (select count(*) from public.fortunes where not hidden),
    'reads', (select coalesce(sum(read_count), 0) from public.fortunes),
    'mine', (select count(*) from public.fortunes where author_id = p_client),
    'mine_reads', (select coalesce(sum(read_count), 0) from public.fortunes where author_id = p_client)
  );
$$;

revoke execute on function public.draw_fortune(uuid) from public;
revoke execute on function public.bake_fortune(uuid, text, text) from public;
revoke execute on function public.report_fortune(bigint, uuid) from public;
revoke execute on function public.jar_stats(uuid) from public;
grant execute on function public.draw_fortune(uuid) to anon, authenticated;
grant execute on function public.bake_fortune(uuid, text, text) to anon, authenticated;
grant execute on function public.report_fortune(bigint, uuid) to anon, authenticated;
grant execute on function public.jar_stats(uuid) to anon, authenticated;
