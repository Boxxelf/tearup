-- Readers can leave a heart on a fortune; writers see how many they got.

alter table public.fortunes add column heart_count integer not null default 0;

create table public.hearts (
  fortune_id bigint not null references public.fortunes(id) on delete cascade,
  reader_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (fortune_id, reader_id)
);
alter table public.hearts enable row level security;
revoke all on public.hearts from anon, authenticated;

-- Give or take back a heart. Returns the fortune's heart count.
create or replace function public.heart_fortune(p_fortune bigint, p_reader uuid, p_on boolean)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if p_on then
    insert into public.hearts (fortune_id, reader_id) values (p_fortune, p_reader)
    on conflict do nothing;
    if found then
      update public.fortunes set heart_count = heart_count + 1 where id = p_fortune;
    end if;
  else
    delete from public.hearts where fortune_id = p_fortune and reader_id = p_reader;
    if found then
      update public.fortunes set heart_count = greatest(heart_count - 1, 0) where id = p_fortune;
    end if;
  end if;
  select heart_count into v_count from public.fortunes where id = p_fortune;
  return coalesce(v_count, 0);
end;
$$;

-- draw_fortune also returns the heart count and whether this reader gave one.
create or replace function public.draw_fortune(p_reader uuid, p_fortune bigint default null)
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
    'id', f.id, 'body', f.body, 'doodle', f.doodle, 'name', f.nickname, 'hearts', f.heart_count,
    'hearted', exists (select 1 from public.hearts h where h.fortune_id = f.id and h.reader_id = p_reader),
    'created_at', f.created_at, 'reads', f.read_count, 'tier', v_tier
  );
end;
$$;

-- jar_stats also returns the hearts on your fortunes.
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
    'mine_reads', (select coalesce(sum(read_count), 0) from public.fortunes where author_id = p_client),
    'mine_hearts', (select coalesce(sum(heart_count), 0) from public.fortunes where author_id = p_client)
  );
$$;

revoke execute on function public.heart_fortune(bigint, uuid, boolean) from public;
grant execute on function public.heart_fortune(bigint, uuid, boolean) to anon, authenticated;
