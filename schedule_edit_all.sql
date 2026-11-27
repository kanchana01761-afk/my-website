-- ให้ครูที่อนุมัติแล้วทุกคนแก้ตารางสอนได้ (วิชา/เวลา/วันหยุด) รันครั้งเดียวใน Supabase SQL Editor
create or replace function public.schedule_set_day(p_day int, p_subject text, p_rest boolean, p_start time, p_end time)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  if p_day not between 1 and 7 or p_end <= p_start then raise exception 'INVALID'; end if;
  update schedule_days set subject = left(btrim(coalesce(p_subject, '')), 60), rest = coalesce(p_rest, false),
         start_time = p_start, end_time = p_end where day = p_day;
  delete from schedule_bookings where day = p_day and (coalesce(p_rest, false) or start_time < p_start or end_time > p_end);
end $$;
revoke all on function public.schedule_set_day(int, text, boolean, time, time) from public;
grant execute on function public.schedule_set_day(int, text, boolean, time, time) to authenticated;
notify pgrst, 'reload schema';
