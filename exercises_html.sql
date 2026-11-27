-- รันครั้งเดียวใน Supabase SQL Editor (หลังรัน exercises.sql แล้ว)
-- ===== อัปเกรดคลังแบบฝึกหัด: แนบหน้า HTML เป็นแบบฝึกหัดได้ (ครูทุกคนเปิดใช้ได้) =====
alter table public.exercises add column if not exists html text not null default '' check (char_length(html) <= 1500000);

drop function if exists public.exercise_save(uuid, text, text, text, text, text);

create or replace function public.exercise_list()
returns json language plpgsql security definer stable set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  return json_build_object('items', coalesce((select json_agg(json_build_object(
      'id', e.id, 'title', e.title, 'subject', e.subject, 'level', e.level, 'body', e.body, 'answers', e.answers,
      'has_html', e.html <> '', 'updated', e.updated_at, 'author', coalesce(nullif(p.name, ''), p.email, 'ไม่ทราบชื่อ'),
      'can_edit', e.author = auth.uid() or public.is_sched_manager()) order by e.updated_at desc)
    from exercises e left join profiles p on p.id = e.author), '[]'::json));
end $$;

create or replace function public.exercise_html(p_id uuid)
returns text language plpgsql security definer stable set search_path = public as $$
declare v text;
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  select html into v from exercises where id = p_id;
  return v;
end $$;

-- p_html: null = ไม่แตะไฟล์เดิม, '' = ลบไฟล์, อื่นๆ = แทนที่ด้วยไฟล์ใหม่
create or replace function public.exercise_save(p_id uuid, p_title text, p_subject text, p_level text, p_body text, p_answers text, p_html text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_approved() then raise exception 'FORBIDDEN'; end if;
  if btrim(coalesce(p_title, '')) = '' then raise exception 'INVALID'; end if;
  if p_id is null then
    insert into exercises(title, subject, level, body, answers, html)
      values (left(btrim(p_title), 100), left(btrim(coalesce(p_subject, '')), 40), left(btrim(coalesce(p_level, '')), 30),
              left(coalesce(p_body, ''), 8000), left(coalesce(p_answers, ''), 8000), coalesce(p_html, '')) returning id into v_id;
  else
    update exercises set title = left(btrim(p_title), 100), subject = left(btrim(coalesce(p_subject, '')), 40),
           level = left(btrim(coalesce(p_level, '')), 30), body = left(coalesce(p_body, ''), 8000),
           answers = left(coalesce(p_answers, ''), 8000), html = coalesce(p_html, html), updated_at = now()
     where id = p_id and (author = auth.uid() or public.is_sched_manager()) returning id into v_id;
    if v_id is null then raise exception 'FORBIDDEN'; end if;
  end if;
  return v_id;
end $$;

revoke all on function public.exercise_list(), public.exercise_html(uuid), public.exercise_save(uuid, text, text, text, text, text, text) from public;
grant execute on function public.exercise_list(), public.exercise_html(uuid), public.exercise_save(uuid, text, text, text, text, text, text) to authenticated;
