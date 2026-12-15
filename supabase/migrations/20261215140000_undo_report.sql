-- A reader can take back their own report.
create or replace function public.unreport_fortune(p_fortune bigint, p_reader uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.reports where fortune_id = p_fortune and reader_id = p_reader;
  if found then
    update public.fortunes
       set report_count = greatest(report_count - 1, 0),
           hidden = hidden and (report_count - 1 >= 3)
     where id = p_fortune;
  end if;
end;
$$;

revoke execute on function public.unreport_fortune(bigint, uuid) from public;
grant execute on function public.unreport_fortune(bigint, uuid) to anon, authenticated;
