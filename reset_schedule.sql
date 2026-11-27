-- ล้างตารางสอนให้เปล่า (รันครั้งเดียวใน SQL Editor ถ้าต้องการเริ่มใหม่)
-- ล้างวิชา, ล้างรายชื่อที่ลงเวลาไว้ทั้งหมด, เสาร์/อาทิตย์เป็นวันหยุด, และล้างอิโมจิที่ครูเลือกไว้ (ให้เลือกใหม่)
update public.schedule_days set subject = '', rest = false, start_time = '20:00', end_time = '22:00' where day between 1 and 5;
update public.schedule_days set subject = '', rest = true,  start_time = '20:00', end_time = '22:00' where day in (6, 7);
delete from public.schedule_bookings;
update public.profiles set sch_emoji = null;
