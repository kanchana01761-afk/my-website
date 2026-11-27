-- ให้ครูที่อนุมัติแล้วทุกคน ลงเวลา/ยกเลิกแทนครูคนอื่นได้ และพิมพ์ชื่อครูที่ไม่มีบัญชีได้ (รันครั้งเดียวใน Supabase SQL Editor)
-- ใช้ฟังก์ชันใหม่ is_sched_editor เฉพาะตารางสอน จึงไม่กระทบสิทธิ์ของบอร์ดงานและคลังแบบฝึกหัด

create or replace function public.is_sched_editor()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles p where p.id = auth.uid() and p.status = 'approved')
$$;
revoke all on function public.is_sched_editor() from public;
grant execute on function public.is_sched_editor() to authenticated;

create or replace function public.schedule_board()
returns json language plpgsql security definer stable set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  return json_build_object(
    'manager', public.is_sched_editor(),
    'days', (select json_agg(json_build_object(
        'day', d.day, 'subject', d.subject, 'rest', d.rest,
        'start', to_char(d.start_time, 'HH24:MI'), 'end', to_char(d.end_time, 'HH24:MI'),
        'bookings', coalesce((select json_agg(json_build_object(
            'id', b.id, 'teacher', b.teacher, 'guest', b.teacher is null, 'role', b.role,
            'name', coalesce(b.guest_name, nullif(p.name, ''), p.email),
            'emoji', coalesce(p.sch_emoji, b.guest_emoji, '👤'),
            'start', to_char(b.start_time, 'HH24:MI'), 'end', to_char(b.end_time, 'HH24:MI')) order by b.start_time)
          from schedule_bookings b left join profiles p on p.id = b.teacher and p.status = 'approved'
          where b.day = d.day and (b.teacher is null or p.id is not null)), '[]'::json)) order by d.day)
      from schedule_days d),
    'teachers', (select coalesce(json_agg(json_build_object(
        'id', p.id, 'name', coalesce(nullif(p.name, ''), p.email),
        'emoji', p.sch_emoji) order by p.created_at), '[]'::json)
      from profiles p where p.status = 'approved' and p.sch_emoji is not null),
    'guests', (select coalesce(json_agg(g order by g.name), '[]'::json) from (
        select distinct on (lower(guest_name)) guest_name as name, guest_emoji as emoji
        from schedule_bookings where teacher is null order by lower(guest_name), created_at) g));
end $$;

create or replace function public.schedule_book(p_day int, p_start time, p_end time,
    p_teacher uuid default null, p_guest text default null, p_guest_emoji text default null, p_role text default '')
returns void language plpgsql security definer set search_path = public as $$
declare d schedule_days%rowtype; v_t uuid := coalesce(p_teacher, auth.uid());
        v_g text := left(btrim(coalesce(p_guest, '')), 30); v_e text;
        v_r text := case when p_role = 'ผู้ช่วย' then 'ผู้ช่วย' else '' end;
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  if v_g <> '' then                                  -- ครูที่ไม่มีบัญชี (ผอ./รอง เท่านั้น)
    if not public.is_sched_editor() then raise exception 'FORBIDDEN'; end if;
    v_t := null;
    select guest_emoji into v_e from schedule_bookings where lower(guest_name) = lower(v_g) and guest_emoji is not null limit 1;
    if v_e is null and coalesce(p_guest_emoji, '') <> '' then
      if p_guest_emoji not in ('🐰', '🧋', '🐔', '🌙', '🧧', '✨', '🐈‍⬛') then raise exception 'INVALID'; end if;
      if exists (select 1 from profiles where sch_emoji = p_guest_emoji)
         or exists (select 1 from schedule_bookings where guest_emoji = p_guest_emoji) then raise exception 'EMOJI_TAKEN'; end if;
      v_e := p_guest_emoji;
    end if;
  else
    if v_t <> auth.uid() and not public.is_sched_editor() then raise exception 'FORBIDDEN'; end if;
    if not exists (select 1 from profiles where id = v_t and status = 'approved' and sch_emoji is not null) then
      raise exception '%', case when v_t = auth.uid() then 'NO_EMOJI' else 'TARGET_NO_EMOJI' end;
    end if;
  end if;
  select * into d from schedule_days where day = p_day;
  if not found or d.rest then raise exception 'INVALID'; end if;
  if p_end <= p_start or p_start < d.start_time or p_end > d.end_time then raise exception 'OUT_OF_RANGE'; end if;
  perform pg_advisory_xact_lock(7000 + p_day);      -- กันสองคนกดจองพร้อมกัน
  if v_r = '' and exists (select 1 from schedule_bookings where day = p_day and role = '' and p_start < end_time and start_time < p_end) then
    raise exception 'OVERLAP';
  end if;
  if (select count(*) from schedule_bookings where day = p_day) >= 7 then raise exception 'DAY_MAX'; end if;   -- ลงครูได้สูงสุด 7 คนต่อวัน
  insert into schedule_bookings(day, teacher, guest_name, guest_emoji, start_time, end_time, role)
    values (p_day, v_t, nullif(v_g, ''), case when v_g <> '' then v_e end, p_start, p_end, v_r);
end $$;

create or replace function public.schedule_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  delete from schedule_bookings where id = p_id and (teacher = auth.uid() or public.is_sched_editor());
end $$;

notify pgrst, 'reload schema';
