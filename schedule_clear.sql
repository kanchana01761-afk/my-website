-- รันครั้งเดียวใน Supabase SQL Editor: ปุ่ม "ล้างตารางทั้งหมด"
-- ล้างให้ว่างทั้งตาราง: ลบการลงเวลาของครูทุกคน + ล้างวิชา/กิจกรรม ยกเลิกวันหยุด และตั้งเวลากลับเป็น 20:00-22:00 ทุกวัน
-- ครูที่อนุมัติแล้วทุกคนกดได้
create or replace function public.schedule_clear(p_all boolean default false)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  if p_all then
    delete from schedule_bookings where true;
    get diagnostics n = row_count;
    update schedule_days set subject = '', rest = false, start_time = '20:00', end_time = '22:00' where true;
  else
    delete from schedule_bookings where teacher = auth.uid();
    get diagnostics n = row_count;
  end if;
  return n;
end $$;
revoke all on function public.schedule_clear(boolean) from public;
grant execute on function public.schedule_clear(boolean) to authenticated;
notify pgrst, 'reload schema';
