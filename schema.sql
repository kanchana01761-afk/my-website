-- My Space School : ตารางและฟังก์ชันสำหรับ Supabase (Postgres)
-- วางทั้งไฟล์ใน Supabase > SQL Editor แล้วกด Run

create extension if not exists pgcrypto;

-- ===== ตาราง =====
create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.rooms (
  pin text primary key check (pin ~ '^[0-9]{6}$'),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  quiz_id uuid references public.quizzes(id) on delete set null,
  title text not null,
  questions jsonb not null,          -- สำเนาคำถามพร้อมเฉลย นักเรียนอ่านตรงๆ ไม่ได้
  created_at timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  pin text not null references public.rooms(pin) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 16),
  score int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists players_pin_idx on public.players(pin);

create table if not exists public.answers (
  player_id uuid not null references public.players(id) on delete cascade,
  q_index int not null,
  served_at timestamptz not null default now(),
  choice int,
  points int not null default 0,
  primary key (player_id, q_index)
);

-- ===== สิทธิ์ระดับแถว (RLS) =====
alter table public.quizzes enable row level security;
alter table public.rooms   enable row level security;
alter table public.players enable row level security;
alter table public.answers enable row level security;

-- ครู (ล็อกอินแล้ว) จัดการได้เฉพาะของตัวเอง
drop policy if exists quizzes_owner on public.quizzes;
create policy quizzes_owner on public.quizzes for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

drop policy if exists rooms_owner on public.rooms;
create policy rooms_owner on public.rooms for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

-- ครูดูรายชื่อ/คะแนนผู้เล่นในห้องของตัวเองได้
drop policy if exists players_room_owner on public.players;
create policy players_room_owner on public.players for select to authenticated
  using (exists (select 1 from public.rooms r where r.pin = players.pin and r.owner = auth.uid()));

-- answers ไม่มี policy: นักเรียนเข้าถึงผ่านฟังก์ชันด้านล่างเท่านั้น

-- ===== ฟังก์ชันสำหรับนักเรียน (ไม่ต้องล็อกอิน) =====
-- ต้องมีคอลัมน์ closed_at ก่อนสร้างฟังก์ชันด้านล่าง
alter table public.rooms add column if not exists closed_at timestamptz;
-- นับจำนวนข้อที่ตอบถูกของผู้เล่นแต่ละคน
alter table public.players add column if not exists correct int not null default 0;

create or replace function public.room_info(p_pin text)
returns json language sql security definer set search_path = public stable as $$
  select json_build_object('title', title, 'total', jsonb_array_length(questions))
  from rooms where pin = p_pin and closed_at is null
$$;

create or replace function public.join_room(p_pin text, p_name text)
returns json language plpgsql security definer set search_path = public as $$
declare v_total int; v_id uuid; v_name text := left(btrim(coalesce(p_name, '')), 16);
begin
  select jsonb_array_length(questions) into v_total from rooms where pin = p_pin and closed_at is null;
  if v_total is null then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_name = '' then raise exception 'NAME_REQUIRED'; end if;
  insert into players(pin, nickname) values (p_pin, v_name) returning id into v_id;
  return json_build_object('player_id', v_id, 'total', v_total);
end $$;

-- ส่งโจทย์ (ไม่ส่งเฉลย) และเริ่มจับเวลาฝั่งเซิร์ฟเวอร์
create or replace function public.get_question(p_player uuid, p_idx int)
returns json language plpgsql security definer set search_path = public as $$
declare v_pin text; v_q jsonb; v_served timestamptz; v_choice int; v_t int; v_left numeric;
begin
  select pin into v_pin from players where id = p_player;
  if v_pin is null then raise exception 'PLAYER_NOT_FOUND'; end if;
  select questions -> p_idx into v_q from rooms where pin = v_pin;
  if v_q is null then raise exception 'QUESTION_NOT_FOUND'; end if;
  insert into answers(player_id, q_index) values (p_player, p_idx) on conflict do nothing;
  select served_at, choice into v_served, v_choice from answers where player_id = p_player and q_index = p_idx;
  v_t := coalesce((v_q ->> 't')::int, 20);
  v_left := greatest(0, v_t - extract(epoch from (now() - v_served)));
  return json_build_object(
    'q', v_q ->> 'q', 'a', v_q -> 'a', 't', v_t, 'ty', v_q ->> 'ty',
    'img', v_q ->> 'img', 'left', v_left, 'answered', v_choice is not null);
end $$;

-- ตรวจคำตอบและคิดคะแนนที่เซิร์ฟเวอร์ (ตอบได้ข้อละครั้ง)
create or replace function public.submit_answer(p_player uuid, p_idx int, p_choice int)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_pin text; v_q jsonb; v_served timestamptz; v_prev int;
  v_c int; v_t int; v_p int; v_el numeric; v_pts int := 0; v_score int; v_ok boolean;
begin
  select pin into v_pin from players where id = p_player;
  if v_pin is null then raise exception 'PLAYER_NOT_FOUND'; end if;
  select questions -> p_idx into v_q from rooms where pin = v_pin;
  if v_q is null then raise exception 'QUESTION_NOT_FOUND'; end if;
  select served_at, choice into v_served, v_prev
    from answers where player_id = p_player and q_index = p_idx for update;
  if v_served is null then raise exception 'NOT_SERVED'; end if;
  v_c := (v_q ->> 'c')::int;
  v_t := coalesce((v_q ->> 't')::int, 20);
  v_p := case when coalesce((v_q ->> 'p')::int, 100) = 0 then 0
              when coalesce((v_q ->> 'p')::int, 100) >= 200 then 200 else 100 end;  -- 0 / 100 / 200 (ข้อมูลเก่า 1000/2000 ถูกแปลงให้)
  if v_prev is not null then
    select score into v_score from players where id = p_player;
    return json_build_object('correct', v_prev = v_c, 'points', 0, 'correct_index', v_c, 'score', v_score);
  end if;
  v_el := extract(epoch from (now() - v_served));
  v_ok := (p_choice = v_c) and v_el <= v_t + 1;     -- เผื่อเน็ตช้า 1 วินาที
  if v_ok then v_pts := round(v_p * (0.5 + 0.5 * greatest(0, v_t - v_el) / v_t)); end if;
  update answers set choice = p_choice, points = v_pts where player_id = p_player and q_index = p_idx;
  update players set score = score + v_pts, correct = correct + (case when v_ok then 1 else 0 end)
    where id = p_player returning score into v_score;
  return json_build_object('correct', v_ok, 'points', v_pts, 'correct_index', v_c, 'score', v_score);
end $$;

revoke all on function public.room_info(text), public.join_room(text, text),
  public.get_question(uuid, int), public.submit_answer(uuid, int, int) from public;
grant execute on function public.room_info(text), public.join_room(text, text),
  public.get_question(uuid, int), public.submit_answer(uuid, int, int) to anon, authenticated;

-- ===== ไฟล์สอน (อัปโหลดสไลด์/เอกสารไว้ใช้สอน) =====
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  path text not null,
  size bigint not null default 0,
  created_at timestamptz not null default now()
);
alter table public.materials enable row level security;
drop policy if exists materials_owner on public.materials;
create policy materials_owner on public.materials for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

-- ที่เก็บไฟล์ (private) ครูเข้าถึงได้เฉพาะโฟลเดอร์ของตัวเอง
insert into storage.buckets (id, name, public, file_size_limit)
  values ('materials', 'materials', false, 52428800) on conflict (id) do nothing;
-- ถ้าสร้าง bucket ไว้แล้ว ให้ปรับเพดานเป็น 50 MB ด้วย
update storage.buckets set file_size_limit = 52428800 where id = 'materials';
drop policy if exists materials_files_owner on storage.objects;
create policy materials_files_owner on storage.objects for all to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'materials' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== คอร์สสอน (รวมไฟล์สอน + ควิซ) =====
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[0-9]{6}$'),
  title text not null,
  items jsonb not null default '[]'::jsonb,   -- [{t:'file'|'quiz', id, n}] เรียงตามลำดับ
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.courses enable row level security;
drop policy if exists courses_owner on public.courses;
create policy courses_owner on public.courses for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

-- ห้องควิซที่สร้างอัตโนมัติจากคอร์ส
alter table public.rooms add column if not exists course_id uuid references public.courses(id) on delete cascade;
create index if not exists rooms_course_idx on public.rooms(course_id);

-- นักเรียนดูรายการในคอร์สด้วยรหัส (ไม่เปิดเผยเฉลย)
create or replace function public.course_info(p_code text)
returns json language sql security definer set search_path = public stable as $$
  select case when not c.published then json_build_object('closed', true, 'title', c.title)   -- คอร์สที่ปิดอยู่: บอกแค่ว่าปิด ไม่เปิดเผยรายการ
    else json_build_object('title', c.title, 'items', coalesce((
    select json_agg(json_build_object(
        'i', x.ord - 1, 't', x.it ->> 't',
        'n', coalesce(m.name, qz.title, x.it ->> 'n'),
        'path', m.path, 'size', m.size,
        'q', case when qz.id is not null then jsonb_array_length(qz.questions) end)
      order by x.ord)
    from jsonb_array_elements(c.items) with ordinality as x(it, ord)
    left join materials m on x.it ->> 't' = 'file' and m.id::text = x.it ->> 'id' and m.owner = c.owner
    left join quizzes qz on x.it ->> 't' = 'quiz' and qz.id::text = x.it ->> 'id' and qz.owner = c.owner
  ), '[]'::json)) end
  from courses c where c.code = p_code
$$;

-- เริ่มเล่นควิซในคอร์ส: หาห้องของควิซนั้น (สร้างให้ถ้ายังไม่มี หรือครูแก้ควิซใหม่) แล้วเพิ่มผู้เล่น
create or replace function public.course_join_quiz(p_code text, p_idx int, p_name text)
returns json language plpgsql security definer set search_path = public as $$
declare
  c courses%rowtype; it jsonb; qz quizzes%rowtype; r rooms%rowtype;
  v_pin text; v_id uuid; v_name text := left(btrim(coalesce(p_name, '')), 16);
begin
  select * into c from courses where code = p_code and published;
  if not found then raise exception 'COURSE_NOT_FOUND'; end if;
  if v_name = '' then raise exception 'NAME_REQUIRED'; end if;
  it := c.items -> p_idx;
  if it is null or it ->> 't' <> 'quiz' then raise exception 'ITEM_NOT_FOUND'; end if;
  select * into qz from quizzes where id::text = it ->> 'id' and owner = c.owner;
  if not found then raise exception 'QUIZ_NOT_FOUND'; end if;
  select * into r from rooms
    where course_id = c.id and quiz_id = qz.id and created_at >= qz.updated_at
    order by created_at desc limit 1;
  if not found then
    loop
      v_pin := lpad((floor(random() * 900000) + 100000)::int::text, 6, '0');
      exit when not exists (select 1 from rooms where pin = v_pin);
    end loop;
    insert into rooms(pin, owner, quiz_id, course_id, title, questions)
      values (v_pin, c.owner, qz.id, c.id, qz.title, qz.questions) returning * into r;
  end if;
  insert into players(pin, nickname) values (r.pin, v_name) returning id into v_id;
  return json_build_object('player_id', v_id, 'total', jsonb_array_length(r.questions));
end $$;

-- ไฟล์ที่อยู่ในคอร์สที่เปิดอยู่ นักเรียน (ไม่ล็อกอิน) เปิดอ่านได้ ไฟล์อื่นยังเป็นส่วนตัว
create or replace function public.is_course_file(p_name text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from courses c
    cross join lateral jsonb_array_elements(c.items) it
    join materials m on m.id::text = it ->> 'id' and m.owner = c.owner
    where c.published and it ->> 't' = 'file' and m.path = p_name)
$$;

drop policy if exists materials_files_course on storage.objects;
create policy materials_files_course on storage.objects for select to anon, authenticated
  using (bucket_id = 'materials' and public.is_course_file(name));

revoke all on function public.course_info(text), public.course_join_quiz(text, int, text),
  public.is_course_file(text) from public;
grant execute on function public.course_info(text), public.course_join_quiz(text, int, text),
  public.is_course_file(text) to anon, authenticated;

-- ===== รูปโปรไฟล์ครู =====
-- bucket สาธารณะ (อ่านรูปได้ผ่านลิงก์) ครูเขียน/ลบได้เฉพาะโฟลเดอร์ของตัวเอง
insert into storage.buckets (id, name, public, file_size_limit)
  values ('avatars', 'avatars', true, 2097152) on conflict (id) do nothing;
drop policy if exists avatars_owner on storage.objects;
create policy avatars_owner on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== ยศ/สิทธิ์ผู้ใช้ (ครู / ผู้อำนวยการ) =====
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text not null default '',
  role text not null default 'teacher' check (role in ('teacher', 'director')),
  position text not null default '',                 -- ตำแหน่งหน้าที่ (ผอ.เป็นผู้กำหนด)
  status text not null default 'pending' check (status in ('pending', 'approved', 'suspended')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.is_approved()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and status = 'approved')
$$;
create or replace function public.is_director()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'director' and status = 'approved')
$$;
revoke all on function public.is_approved(), public.is_director() from public;
grant execute on function public.is_approved(), public.is_director() to authenticated;

-- ผู้ใช้ดูข้อมูลตัวเองได้ ผอ.ดูได้ทุกคน (การแก้ไขทำผ่านฟังก์ชันด้านล่างเท่านั้น)
drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists profiles_director on public.profiles;
create policy profiles_director on public.profiles for select to authenticated using (public.is_director());

-- สมัครใหม่: คนแรกของระบบเป็น ผอ. (อนุมัติแล้ว) คนถัดไปเป็นครู รออนุมัติ
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_first boolean;
begin
  select not exists (select 1 from profiles) into v_first;
  insert into profiles(id, email, name, role, status)
  values (new.id, new.email, coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), new.email),
          case when v_first then 'director' else 'teacher' end,
          case when v_first then 'approved' else 'pending' end)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- บัญชีที่มีอยู่ก่อนหน้า: คนที่สมัครเก่าสุดเป็น ผอ. ที่เหลือเป็นครูที่อนุมัติแล้ว (ไม่ต้องรออนุมัติ)
insert into public.profiles(id, email, name, role, status)
select u.id, u.email, coalesce(nullif(u.raw_user_meta_data ->> 'name', ''), u.email),
       case when row_number() over (order by u.created_at) = 1
                 and not exists (select 1 from public.profiles) then 'director' else 'teacher' end,
       'approved'
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

-- ผอ.: ดูรายชื่อ / อนุมัติ-ระงับ / กำหนดบทบาทและตำแหน่งหน้าที่
create or replace function public.admin_list_users()
returns setof public.profiles language plpgsql security definer set search_path = public as $$
begin
  if not public.is_director() then raise exception 'FORBIDDEN'; end if;
  return query select * from profiles order by (status = 'pending') desc, created_at;
end $$;

create or replace function public.admin_update_user(p_id uuid, p_status text, p_role text, p_position text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_director() then raise exception 'FORBIDDEN'; end if;
  if p_id = auth.uid() then   -- แก้ไขตัวเองได้เฉพาะตำแหน่งหน้าที่ (กันล็อกตัวเองออก)
    update profiles set position = left(btrim(coalesce(p_position, '')), 60) where id = p_id;
    return;
  end if;
  if p_status not in ('pending', 'approved', 'suspended') or p_role not in ('teacher', 'director') then
    raise exception 'INVALID';
  end if;
  update profiles set status = p_status, role = p_role,
         position = left(btrim(coalesce(p_position, '')), 60) where id = p_id;
end $$;

create or replace function public.set_my_name(p_name text)
returns void language sql security definer set search_path = public as $$
  update profiles set name = left(btrim(coalesce(p_name, '')), 40) where id = auth.uid() and btrim(coalesce(p_name, '')) <> ''
$$;
revoke all on function public.admin_list_users(), public.admin_update_user(uuid, text, text, text),
  public.set_my_name(text) from public;
grant execute on function public.admin_list_users(), public.admin_update_user(uuid, text, text, text),
  public.set_my_name(text) to authenticated;

-- บังคับสิทธิ์ที่ฐานข้อมูล: ต้องเป็นครูที่ได้รับอนุมัติ (ไม่ถูกระงับ) จึงสร้าง/แก้ข้อมูลได้
drop policy if exists quizzes_owner on public.quizzes;
create policy quizzes_owner on public.quizzes for all to authenticated
  using (owner = auth.uid() and public.is_approved()) with check (owner = auth.uid() and public.is_approved());
drop policy if exists rooms_owner on public.rooms;
create policy rooms_owner on public.rooms for all to authenticated
  using (owner = auth.uid() and public.is_approved()) with check (owner = auth.uid() and public.is_approved());
drop policy if exists courses_owner on public.courses;
create policy courses_owner on public.courses for all to authenticated
  using (owner = auth.uid() and public.is_approved()) with check (owner = auth.uid() and public.is_approved());
drop policy if exists materials_owner on public.materials;
create policy materials_owner on public.materials for all to authenticated
  using (owner = auth.uid() and public.is_approved()) with check (owner = auth.uid() and public.is_approved());
drop policy if exists materials_files_owner on storage.objects;
create policy materials_files_owner on storage.objects for all to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = auth.uid()::text and public.is_approved())
  with check (bucket_id = 'materials' and (storage.foldername(name))[1] = auth.uid()::text and public.is_approved());

-- ===== ตารางสอน (ตารางกลาง ครูทุกคนเห็น จองช่วงเวลาสอน ห้ามเวลาซ้อนกัน) =====
-- ของเวอร์ชันก่อนที่ไม่ได้ใช้แล้ว (ลบทิ้งได้ถ้าต้องการ):
--   drop table if exists public.schedules;  drop table if exists public.schedule_members;
drop function if exists public.schedule_toggle(int);

-- 1 แถวต่อวัน: วิชา/กิจกรรม ช่วงเวลาที่เปิดให้จอง และเป็นวันหยุดหรือไม่
create table if not exists public.schedule_days (
  day int primary key check (day between 1 and 7),            -- 1 = จันทร์ ... 7 = อาทิตย์
  subject text not null default '' check (char_length(subject) <= 60),
  rest boolean not null default false,
  start_time time not null default '20:00',
  end_time time not null default '22:00',
  check (end_time > start_time)
);
-- การจองช่วงเวลาสอนของครู (ในวันเดียวกัน ช่วงเวลาห้ามซ้อนกัน บังคับในฟังก์ชัน schedule_book)
create table if not exists public.schedule_bookings (
  id uuid primary key default gen_random_uuid(),
  day int not null references public.schedule_days(day) on delete cascade,
  teacher uuid not null default auth.uid() references auth.users(id) on delete cascade,
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index if not exists schedule_bookings_day_idx on public.schedule_bookings(day, start_time);
-- ครูที่ไม่มีบัญชี: ผอ./รอง พิมพ์ชื่อเองได้ (teacher เป็นว่าง และใช้ guest_name แทน)
alter table public.schedule_bookings alter column teacher drop not null;
alter table public.schedule_bookings alter column teacher drop default;
alter table public.schedule_bookings add column if not exists guest_name text check (char_length(guest_name) between 1 and 30);
alter table public.schedule_bookings add column if not exists guest_emoji text;
-- ตำแหน่งในการลงเวลา: '' = ครูผู้สอน, 'ผู้ช่วย' = ครูผู้ช่วย (ลงซ้อนเวลากับครูผู้สอนได้)
alter table public.schedule_bookings add column if not exists role text not null default '';
alter table public.schedule_bookings drop constraint if exists schedule_bookings_role_chk;
alter table public.schedule_bookings add constraint schedule_bookings_role_chk check (role in ('', 'ผู้ช่วย'));
alter table public.schedule_bookings drop constraint if exists schedule_bookings_who_chk;
alter table public.schedule_bookings add constraint schedule_bookings_who_chk check ((teacher is null) = (guest_name is not null));
alter table public.schedule_days enable row level security;
alter table public.schedule_bookings enable row level security;
-- ไม่มี policy: เข้าถึงผ่านฟังก์ชันด้านล่างเท่านั้น

-- ตารางเริ่มต้นเปล่า (ไม่มีวิชา) เสาร์/อาทิตย์เป็นวันหยุด ผอ.ตั้งวิชาเองด้วยปุ่ม ✏️ ในหน้าตารางสอน
insert into public.schedule_days(day, subject, rest) values
  (1, '', false), (2, '', false), (3, '', false), (4, '', false), (5, '', false), (6, '', true), (7, '', true)
on conflict (day) do nothing;

-- อิโมจิแทนครูในตาราง: เลือกได้ 7 ตัวเท่านั้น และ 1 ตัวต่อครู 1 คน (ซ้ำกันไม่ได้)
alter table public.profiles add column if not exists sch_emoji text;
create unique index if not exists profiles_sch_emoji_uq on public.profiles(sch_emoji) where sch_emoji is not null;
create or replace function public.schedule_set_emoji(p_emoji text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  if p_emoji is null or p_emoji not in ('🐰', '🧋', '🐔', '🌙', '🧧', '✨', '🐈‍⬛') then raise exception 'INVALID'; end if;
  if exists (select 1 from schedule_bookings where guest_emoji = p_emoji) then raise exception 'EMOJI_TAKEN'; end if;
  begin
    update profiles set sch_emoji = p_emoji where id = auth.uid();
  exception when unique_violation then raise exception 'EMOJI_TAKEN';
  end;
end $$;
revoke all on function public.schedule_set_emoji(text) from public;
grant execute on function public.schedule_set_emoji(text) to authenticated;

-- ผู้จัดการตาราง = ผอ. หรือครูที่ตำแหน่งหน้าที่ขึ้นต้นว่า "รอง" (เช่น รองผู้อำนวยการ) ที่อนุมัติแล้ว
create or replace function public.is_sched_manager()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles p where p.id = auth.uid() and p.status = 'approved'
                 and (p.role = 'director' or p.position like 'รอง%'))
$$;
revoke all on function public.is_sched_manager() from public;
grant execute on function public.is_sched_manager() to authenticated;

-- ครูที่อนุมัติแล้วดูตารางทั้งหมดได้
create or replace function public.schedule_board()
returns json language plpgsql security definer stable set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  return json_build_object(
    'manager', public.is_sched_manager(),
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

-- จองช่วงเวลาสอน: ต้องอยู่ในเวลาของวันนั้น และห้ามซ้อนกับการจองของครูท่านอื่น (หรือของตัวเอง)
-- ผอ./รอง ลงแทนครูที่มีบัญชีได้ด้วย p_teacher (ครูคนนั้นต้องเลือกอิโมจิไว้) หรือพิมพ์ชื่อครูที่ไม่มีบัญชีเองด้วย p_guest
drop function if exists public.schedule_book(int, time, time);
drop function if exists public.schedule_book(int, time, time, uuid);
drop function if exists public.schedule_book(int, time, time, uuid, text, text);
create or replace function public.schedule_book(p_day int, p_start time, p_end time,
    p_teacher uuid default null, p_guest text default null, p_guest_emoji text default null, p_role text default '')
returns void language plpgsql security definer set search_path = public as $$
declare d schedule_days%rowtype; v_t uuid := coalesce(p_teacher, auth.uid());
        v_g text := left(btrim(coalesce(p_guest, '')), 30); v_e text;
        v_r text := case when p_role = 'ผู้ช่วย' then 'ผู้ช่วย' else '' end;
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  if v_g <> '' then                                  -- ครูที่ไม่มีบัญชี (ผอ./รอง เท่านั้น)
    if not public.is_sched_manager() then raise exception 'FORBIDDEN'; end if;
    v_t := null;
    select guest_emoji into v_e from schedule_bookings where lower(guest_name) = lower(v_g) and guest_emoji is not null limit 1;
    if v_e is null and coalesce(p_guest_emoji, '') <> '' then
      if p_guest_emoji not in ('🐰', '🧋', '🐔', '🌙', '🧧', '✨', '🐈‍⬛') then raise exception 'INVALID'; end if;
      if exists (select 1 from profiles where sch_emoji = p_guest_emoji)
         or exists (select 1 from schedule_bookings where guest_emoji = p_guest_emoji) then raise exception 'EMOJI_TAKEN'; end if;
      v_e := p_guest_emoji;
    end if;
  else
    if v_t <> auth.uid() and not public.is_sched_manager() then raise exception 'FORBIDDEN'; end if;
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

-- ยกเลิกการจอง: เจ้าของการจอง หรือ ผอ./รอง
create or replace function public.schedule_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  delete from schedule_bookings where id = p_id and (teacher = auth.uid() or public.is_sched_manager());
end $$;

-- ผอ.: แก้วิชา ช่วงเวลา และวันหยุด (การจองที่อยู่นอกช่วงเวลาใหม่ หรือวันที่ตั้งเป็นวันหยุด จะถูกลบ)
create or replace function public.schedule_set_day(p_day int, p_subject text, p_rest boolean, p_start time, p_end time)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  if p_day not between 1 and 7 or p_end <= p_start then raise exception 'INVALID'; end if;
  update schedule_days set subject = left(btrim(coalesce(p_subject, '')), 60), rest = coalesce(p_rest, false),
         start_time = p_start, end_time = p_end where day = p_day;
  delete from schedule_bookings where day = p_day and (coalesce(p_rest, false) or start_time < p_start or end_time > p_end);
end $$;

revoke all on function public.schedule_board(), public.schedule_book(int, time, time, uuid, text, text, text), public.schedule_cancel(uuid),
  public.schedule_set_day(int, text, boolean, time, time) from public;
grant execute on function public.schedule_board(), public.schedule_book(int, time, time, uuid, text, text, text), public.schedule_cancel(uuid),
  public.schedule_set_day(int, text, boolean, time, time) to authenticated;


-- ===== บอร์ดงาน (แจ้ง / To-Do / Doing / Done) =====
-- ครูที่อนุมัติแล้วทุกคนเห็นบอร์ดเดียวกัน แจ้งงาน/ปัญหาใหม่ และย้ายการ์ดข้ามคอลัมน์ได้ ลบได้เฉพาะเจ้าของการ์ดหรือ ผอ./รอง
create table if not exists public.board_cards (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  detail text not null default '' check (char_length(detail) <= 500),
  status text not null default 'report' check (status in ('report', 'todo', 'doing', 'done')),
  author uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
update public.board_cards set status = 'report' where status = 'backlog';   -- เลิกใช้คอลัมน์ Backlog: ย้ายการ์ดเดิมกลับไป "แจ้ง"
alter table public.board_cards drop constraint if exists board_cards_status_check;
alter table public.board_cards add constraint board_cards_status_check check (status in ('report', 'todo', 'doing', 'done'));
alter table public.board_cards enable row level security;   -- ไม่มี policy: เข้าถึงผ่านฟังก์ชันด้านล่างเท่านั้น

create or replace function public.board_list()
returns json language plpgsql security definer stable set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  return json_build_object('cards', coalesce((select json_agg(json_build_object(
      'id', c.id, 'title', c.title, 'detail', c.detail, 'status', c.status, 'created', c.created_at,
      'author', coalesce(nullif(p.name, ''), p.email, 'ไม่ทราบชื่อ'),
      'can_del', c.author = auth.uid() or public.is_sched_manager()) order by c.created_at)
    from board_cards c left join profiles p on p.id = c.author), '[]'::json));
end $$;

create or replace function public.board_add(p_title text, p_detail text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  if char_length(btrim(coalesce(p_title, ''))) = 0 then raise exception 'INVALID'; end if;
  insert into board_cards(title, detail) values (left(btrim(p_title), 80), left(btrim(coalesce(p_detail, '')), 500));
end $$;

create or replace function public.board_move(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  if p_status not in ('report', 'todo', 'doing', 'done') then raise exception 'INVALID'; end if;
  update board_cards set status = p_status, updated_at = now() where id = p_id;
end $$;

create or replace function public.board_update(p_id uuid, p_title text, p_detail text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  if char_length(btrim(coalesce(p_title, ''))) = 0 then raise exception 'INVALID'; end if;
  update board_cards set title = left(btrim(p_title), 80), detail = left(btrim(coalesce(p_detail, '')), 500), updated_at = now()
    where id = p_id and (author = auth.uid() or public.is_sched_manager());
end $$;

create or replace function public.board_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  delete from board_cards where id = p_id and (author = auth.uid() or public.is_sched_manager());
end $$;

revoke all on function public.board_list(), public.board_add(text, text), public.board_update(uuid, text, text), public.board_move(uuid, text), public.board_delete(uuid) from public;
grant execute on function public.board_list(), public.board_add(text, text), public.board_update(uuid, text, text), public.board_move(uuid, text), public.board_delete(uuid) to authenticated;

-- ===== ดูคะแนนย้อนหลัง =====
-- ปิดห้อง = ไม่รับคนเข้าเพิ่ม แต่เก็บผลคะแนนไว้ (ไม่ลบห้องแล้ว)
alter table public.rooms add column if not exists closed_at timestamptz;
-- ครูอ่านคำตอบของผู้เล่นในห้องของตัวเอง (ใช้ทำสถิติรายข้อ)
drop policy if exists answers_room_owner on public.answers;
create policy answers_room_owner on public.answers for select to authenticated
  using (exists (select 1 from public.players p join public.rooms r on r.pin = p.pin
                 where p.id = answers.player_id and r.owner = auth.uid()));

-- ===== บทบาท "แอดมิน" =====
-- แอดมิน = เข้า "จัดการระบบ" เพื่ออนุมัติ/ระงับ และกำหนดตำแหน่งหน้าที่ของครูทั่วไปได้
-- แต่แก้ไข ผอ./แอดมินคนอื่นไม่ได้ และเปลี่ยนบทบาทใครไม่ได้ (ผอ.เป็นผู้แต่งตั้งแอดมินเท่านั้น)
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('teacher', 'admin', 'director'));

create or replace function public.is_sys_admin()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'director') and status = 'approved')
$$;
revoke all on function public.is_sys_admin() from public;
grant execute on function public.is_sys_admin() to authenticated;

drop policy if exists profiles_director on public.profiles;
create policy profiles_director on public.profiles for select to authenticated using (public.is_sys_admin());

create or replace function public.admin_list_users()
returns setof public.profiles language plpgsql security definer set search_path = public as $$
begin
  if not public.is_sys_admin() then raise exception 'FORBIDDEN'; end if;
  return query select * from profiles order by (status = 'pending') desc, created_at;
end $$;

create or replace function public.admin_update_user(p_id uuid, p_status text, p_role text, p_position text)
returns void language plpgsql security definer set search_path = public as $$
declare v_me text; v_t text;
begin
  select role into v_me from profiles where id = auth.uid() and status = 'approved';
  if v_me is null or v_me not in ('director', 'admin') then raise exception 'FORBIDDEN'; end if;
  if p_id = auth.uid() then   -- แก้ไขตัวเองได้เฉพาะตำแหน่งหน้าที่ (กันล็อกตัวเองออก)
    update profiles set position = left(btrim(coalesce(p_position, '')), 60) where id = p_id;
    return;
  end if;
  if p_status not in ('pending', 'approved', 'suspended') or p_role not in ('teacher', 'admin', 'director') then
    raise exception 'INVALID';
  end if;
  select role into v_t from profiles where id = p_id;
  if v_t is null then raise exception 'INVALID'; end if;
  if v_me = 'admin' and (v_t <> 'teacher' or p_role <> 'teacher') then raise exception 'FORBIDDEN'; end if;
  update profiles set status = p_status, role = p_role,
         position = left(btrim(coalesce(p_position, '')), 60) where id = p_id;
end $$;

-- ===== ประกาศ (แอดมิน/ผอ.จัดการ ครูและนักเรียนอ่านได้) =====
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 1000),
  audience text not null default 'all' check (audience in ('all', 'teachers', 'students')),
  active boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
drop policy if exists announcements_read on public.announcements;
create policy announcements_read on public.announcements for select to anon, authenticated using (active);
drop policy if exists announcements_admin on public.announcements;
create policy announcements_admin on public.announcements for all to authenticated
  using (public.is_sys_admin()) with check (public.is_sys_admin());

-- ===== รายงานภาพรวมสำหรับแอดมิน/ผอ. =====
create or replace function public.admin_report()
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.is_sys_admin() then raise exception 'FORBIDDEN'; end if;
  return json_build_object(
    'users', (select json_build_object('total', count(*),
                'pending', count(*) filter (where status = 'pending'),
                'approved', count(*) filter (where status = 'approved'),
                'suspended', count(*) filter (where status = 'suspended')) from profiles),
    'quizzes', (select count(*) from quizzes),
    'courses', (select count(*) from courses),
    'materials', (select count(*) from materials),
    'rooms', (select count(*) from rooms),
    'players', (select count(*) from players),
    'avg_score', (select coalesce(round(avg(score)), 0) from players),
    'teachers', (select coalesce(json_agg(t order by t.players desc, t.name), '[]'::json) from (
        select p.name, p.email, p.position,
          (select count(*) from quizzes q where q.owner = p.id) as quizzes,
          (select count(*) from rooms r where r.owner = p.id) as rooms,
          (select count(*) from players pl join rooms r on r.pin = pl.pin where r.owner = p.id) as players,
          (select coalesce(round(avg(pl.score)), 0) from players pl join rooms r on r.pin = pl.pin where r.owner = p.id) as avg_score
        from profiles p where p.status = 'approved') t),
    'daily', (select coalesce(json_agg(d order by d.day), '[]'::json) from (
        select (created_at at time zone 'Asia/Bangkok')::date as day, count(*) as players
        from players where created_at > now() - interval '30 days' group by 1) d)
  );
end $$;
revoke all on function public.admin_report() from public;
grant execute on function public.admin_report() to authenticated;

-- ===== แอดมินมีสิทธิ์เท่า ผอ. ในการจัดการผู้ใช้ (รวมเปลี่ยนบทบาทและแต่งตั้งแอดมิน) =====
-- ข้อยกเว้นเดียว: แก้บทบาท/สถานะของตัวเองไม่ได้ (กันล็อกตัวเองออกจากระบบ) แก้ได้เฉพาะตำแหน่งหน้าที่
create or replace function public.admin_update_user(p_id uuid, p_status text, p_role text, p_position text)
returns void language plpgsql security definer set search_path = public as $$
declare v_me text;
begin
  select role into v_me from profiles where id = auth.uid() and status = 'approved';
  if v_me is null or v_me not in ('director', 'admin') then raise exception 'FORBIDDEN'; end if;
  if p_id = auth.uid() then
    update profiles set position = left(btrim(coalesce(p_position, '')), 60) where id = p_id;
    return;
  end if;
  if p_status not in ('pending', 'approved', 'suspended') or p_role not in ('teacher', 'admin', 'director') then
    raise exception 'INVALID';
  end if;
  if not exists (select 1 from profiles where id = p_id) then raise exception 'INVALID'; end if;
  update profiles set status = p_status, role = p_role,
         position = left(btrim(coalesce(p_position, '')), 60) where id = p_id;
end $$;

-- ===== ซ่อมข้อมูลเก่า: นับจำนวนข้อที่ตอบถูกใหม่จากคำตอบที่บันทึกไว้ =====
-- (ผู้เล่นที่เล่นก่อนมีคอลัมน์ correct จะขึ้น "ถูก 0 ข้อ" ในแผงห้องเกม) รันซ้ำได้ ผลเท่าเดิม
update public.players p set correct = coalesce((
  select count(*)::int from public.answers a
  join public.rooms r on r.pin = p.pin
  where a.player_id = p.id and a.choice is not null
    and a.choice = (r.questions -> a.q_index ->> 'c')::int), 0);


-- ===== คลังแบบฝึกหัดของโรงเรียน (ครูที่อนุมัติแล้วดู/เพิ่มได้ทุกคน แก้-ลบได้เฉพาะของตัวเอง หรือ ผอ./รอง) =====
create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 100),
  subject text not null default '' check (char_length(subject) <= 40),
  level text not null default '' check (char_length(level) <= 30),
  body text not null default '' check (char_length(body) <= 8000),
  answers text not null default '' check (char_length(answers) <= 8000),
  author uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.exercises enable row level security;   -- ไม่มี policy: เข้าถึงผ่านฟังก์ชันด้านล่างเท่านั้น

create or replace function public.exercise_list()
returns json language plpgsql security definer stable set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  return json_build_object('items', coalesce((select json_agg(json_build_object(
      'id', e.id, 'title', e.title, 'subject', e.subject, 'level', e.level, 'body', e.body, 'answers', e.answers,
      'updated', e.updated_at, 'author', coalesce(nullif(p.name, ''), p.email, 'ไม่ทราบชื่อ'),
      'can_edit', e.author = auth.uid() or public.is_sched_manager()) order by e.updated_at desc)
    from exercises e left join profiles p on p.id = e.author), '[]'::json));
end $$;

create or replace function public.exercise_save(p_id uuid, p_title text, p_subject text, p_level text, p_body text, p_answers text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  if btrim(coalesce(p_title, '')) = '' then raise exception 'INVALID'; end if;
  if p_id is null then
    insert into exercises(title, subject, level, body, answers)
      values (left(btrim(p_title), 100), left(btrim(coalesce(p_subject, '')), 40), left(btrim(coalesce(p_level, '')), 30),
              left(coalesce(p_body, ''), 8000), left(coalesce(p_answers, ''), 8000)) returning id into v_id;
  else
    update exercises set title = left(btrim(p_title), 100), subject = left(btrim(coalesce(p_subject, '')), 40),
           level = left(btrim(coalesce(p_level, '')), 30), body = left(coalesce(p_body, ''), 8000),
           answers = left(coalesce(p_answers, ''), 8000), updated_at = now()
     where id = p_id and (author = auth.uid() or public.is_sched_manager()) returning id into v_id;
    if v_id is null then raise exception 'FORBIDDEN'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.exercise_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  delete from exercises where id = p_id and (author = auth.uid() or public.is_sched_manager());
end $$;

revoke all on function public.exercise_list(), public.exercise_save(uuid, text, text, text, text, text), public.exercise_delete(uuid) from public;
grant execute on function public.exercise_list(), public.exercise_save(uuid, text, text, text, text, text), public.exercise_delete(uuid) to authenticated;
