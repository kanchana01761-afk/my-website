-- รันครั้งเดียวใน Supabase SQL Editor: รองรับคำถามประเภท "พิมพ์คำตอบเอง" (txt) และ "เรียงลำดับ" (ord)
-- (เลือกตอบ 2-6 ตัวเลือกใช้ระบบเดิมได้เลย ไม่ต้องแก้ฐานข้อมูล)
-- ข้อมูลเฉลยไม่ถูกส่งไปที่เครื่องนักเรียน: พิมพ์คำตอบ -> ไม่ส่งคำตอบที่ยอมรับ / เรียงลำดับ -> ส่งรายการที่สลับแล้ว
alter table public.answers add column if not exists resp text;

create or replace function public.get_question(p_player uuid, p_idx int)
returns json language plpgsql security definer set search_path = public as $$
declare v_pin text; v_q jsonb; v_served timestamptz; v_choice int; v_t int; v_left numeric; v_ty text; v_a jsonb;
begin
  select pin into v_pin from players where id = p_player;
  if v_pin is null then raise exception 'PLAYER_NOT_FOUND'; end if;
  select questions -> p_idx into v_q from rooms where pin = v_pin;
  if v_q is null then raise exception 'QUESTION_NOT_FOUND'; end if;
  insert into answers(player_id, q_index) values (p_player, p_idx) on conflict do nothing;
  select served_at, choice into v_served, v_choice from answers where player_id = p_player and q_index = p_idx;
  v_t := coalesce((v_q ->> 't')::int, 20);
  v_left := greatest(0, v_t - extract(epoch from (now() - v_served)));
  v_ty := coalesce(v_q ->> 'ty', 'mc');
  v_a := case
    when v_ty = 'txt' then '[]'::jsonb
    when v_ty = 'ord' then (select coalesce(jsonb_agg(v_q -> 'a' -> i order by md5(p_player::text || '-' || p_idx::text || '-' || i::text)), '[]'::jsonb)
                            from generate_series(0, jsonb_array_length(v_q -> 'a') - 1) i)
    else v_q -> 'a' end;
  return json_build_object(
    'q', v_q ->> 'q', 'a', v_a, 't', v_t, 'ty', v_ty,
    'img', v_q ->> 'img', 'left', v_left, 'answered', v_choice is not null);
end $$;

drop function if exists public.submit_answer(uuid, int, int);
create or replace function public.submit_answer(p_player uuid, p_idx int, p_choice int, p_resp text default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_pin text; v_q jsonb; v_served timestamptz; v_prev int; v_ty text; v_ca text;
  v_c int; v_t int; v_p int; v_el numeric; v_pts int := 0; v_score int; v_ok boolean := false;
  v_n int; v_perm int[]; v_seq int[];
begin
  select pin into v_pin from players where id = p_player;
  if v_pin is null then raise exception 'PLAYER_NOT_FOUND'; end if;
  select questions -> p_idx into v_q from rooms where pin = v_pin;
  if v_q is null then raise exception 'QUESTION_NOT_FOUND'; end if;
  select served_at, choice into v_served, v_prev
    from answers where player_id = p_player and q_index = p_idx for update;
  if v_served is null then raise exception 'NOT_SERVED'; end if;
  v_ty := coalesce(v_q ->> 'ty', 'mc');
  v_c := case when v_ty in ('txt', 'ord') then 1 else (v_q ->> 'c')::int end;   -- txt/ord: choice 1 = ถูก, 0/-1 = ผิด/หมดเวลา
  v_t := coalesce((v_q ->> 't')::int, 20);
  v_p := case when coalesce((v_q ->> 'p')::int, 100) = 0 then 0
              when coalesce((v_q ->> 'p')::int, 100) >= 200 then 200 else 100 end;
  if v_ty = 'txt' then
    v_ca := (select string_agg(e, ' / ') from jsonb_array_elements_text(v_q -> 'a') e where btrim(e) <> '');
  elsif v_ty = 'ord' then
    v_ca := (select string_agg(e, ' → ' order by o) from jsonb_array_elements_text(v_q -> 'a') with ordinality t(e, o) where btrim(e) <> '');
  end if;
  if v_prev is not null then
    select score into v_score from players where id = p_player;
    return json_build_object('correct', v_prev = v_c, 'points', 0, 'correct_index', v_c, 'score', v_score, 'ca', v_ca);
  end if;
  v_el := extract(epoch from (now() - v_served));
  if v_ty = 'txt' then
    v_ok := coalesce(btrim(p_resp), '') <> '' and exists (
      select 1 from jsonb_array_elements_text(v_q -> 'a') e
      where btrim(e) <> '' and lower(regexp_replace(btrim(e), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(left(p_resp, 100)), '\s+', ' ', 'g')));
  elsif v_ty = 'ord' then
    begin
      v_n := jsonb_array_length(v_q -> 'a');
      v_seq := string_to_array(coalesce(p_resp, ''), ',')::int[];
      select array_agg(i order by md5(p_player::text || '-' || p_idx::text || '-' || i::text)) into v_perm from generate_series(0, v_n - 1) i;
      v_ok := coalesce(array_length(v_seq, 1), 0) = v_n
              and not exists (select 1 from generate_series(1, v_n) j where v_perm[v_seq[j] + 1] is distinct from j - 1);
    exception when others then v_ok := false;
    end;
  else
    v_ok := (p_choice = v_c);
  end if;
  v_ok := v_ok and v_el <= v_t + 1;     -- เผื่อเน็ตช้า 1 วินาที
  if v_ok then v_pts := round(v_p * (0.5 + 0.5 * greatest(0, v_t - v_el) / v_t)); end if;
  update answers set choice = case when v_ty in ('txt', 'ord') then (case when v_ok then 1 when p_choice < 0 then -1 else 0 end) else p_choice end,
                     points = v_pts, resp = left(p_resp, 200)
   where player_id = p_player and q_index = p_idx;
  update players set score = score + v_pts, correct = correct + (case when v_ok then 1 else 0 end)
    where id = p_player returning score into v_score;
  return json_build_object('correct', v_ok, 'points', v_pts, 'correct_index', v_c, 'score', v_score, 'ca', v_ca);
end $$;

revoke all on function public.get_question(uuid, int), public.submit_answer(uuid, int, int, text) from public;
grant execute on function public.get_question(uuid, int), public.submit_answer(uuid, int, int, text) to anon, authenticated;
notify pgrst, 'reload schema';
