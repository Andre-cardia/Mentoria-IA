-- ============================================================
-- Migration: base das Formações (cursos), acesso e isolamento
-- Story: 15.1 — Base de dados, acesso e isolamento das Formações
-- ============================================================
-- Um módulo é de formação quando modules.course_id não é nulo e da
-- mentoria quando é nulo. Esta migração:
--   1. cria public.courses e modules.course_id;
--   2. impede módulo de formação marcado como certificação da mentoria;
--   3. centraliza o acesso em can_access_formacoes() / can_read_module();
--   4. troca as policies de leitura de courses, modules, lessons,
--      quiz_questions e materials (as de escrita de admin continuam);
--   5. cria o bucket público course-covers (escrita só de admin);
--   6. fecha quiz_options.is_correct: o grant por coluna vale também
--      para admin, que lê o gabarito só por admin_get_quiz;
--   7. recria get_star_race contando só módulos da mentoria.
-- Ficam como estão, de propósito: lesson_progress e os pontos
-- (gamification_scores, submit_quiz_attempt) — aulas e quizzes de
-- formação continuam rendendo pontos (CAP-12).
-- Papel sempre lido de app_metadata.role (Story 14.2). Idempotente.

-- ── 1. Cursos ────────────────────────────────────────────────
create table if not exists public.courses (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  title       text not null,
  description text,
  cover_url   text,
  status      text not null default 'draft' check (status in ('draft', 'published')),
  "order"     integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.courses drop constraint if exists courses_slug_format;
alter table public.courses
  add constraint courses_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

alter table public.courses drop constraint if exists courses_title_not_blank;
alter table public.courses
  add constraint courses_title_not_blank check (length(trim(title)) > 0);

create index if not exists courses_status_order_idx on public.courses(status, "order");

create or replace function public.courses_set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

drop trigger if exists courses_set_updated_at on public.courses;
create trigger courses_set_updated_at
  before update on public.courses
  for each row execute function public.courses_set_updated_at();

alter table public.modules
  add column if not exists course_id uuid references public.courses(id) on delete cascade;

create index if not exists modules_course_id_idx on public.modules(course_id, "order");

-- ── 2. Formação não é certificação da mentoria ───────────────
alter table public.modules drop constraint if exists modules_course_not_certification;
alter table public.modules
  add constraint modules_course_not_certification
  check (course_id is null or not is_certification);

-- ── 3. Ponto único de acesso ─────────────────────────────────
-- Hoje todo usuário autenticado acessa as formações. O futuro perfil
-- "só Formações" muda apenas esta função.
create or replace function public.can_access_formacoes()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null;
$$;

revoke all on function public.can_access_formacoes() from public, anon;
grant execute on function public.can_access_formacoes() to authenticated;

-- Mentoria: qualquer autenticado. Formação: curso publicado e com
-- acesso às formações, ou admin.
create or replace function public.can_read_module(p_module_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.modules m
      left join public.courses c on c.id = m.course_id
     where m.id = p_module_id
       and auth.uid() is not null
       and (
         m.course_id is null
         or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
         or (c.status = 'published' and public.can_access_formacoes())
       )
  );
$$;

revoke all on function public.can_read_module(uuid) from public, anon;
grant execute on function public.can_read_module(uuid) to authenticated;

-- ── 4. Policies de leitura ───────────────────────────────────
alter table public.courses enable row level security;

drop policy if exists "courses: leitura" on public.courses;
create policy "courses: leitura"
  on public.courses for select
  to authenticated
  using (
    coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
    or (status = 'published' and public.can_access_formacoes())
  );

drop policy if exists "courses: somente admin escreve" on public.courses;
create policy "courses: somente admin escreve"
  on public.courses for all
  to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin')
  with check (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin');

-- As policies de escrita de admin em modules e lessons continuam as atuais.
drop policy if exists "modules: alunos autenticados leem" on public.modules;
drop policy if exists "modules: leitura" on public.modules;
create policy "modules: leitura"
  on public.modules for select
  to authenticated
  using (course_id is null or public.can_read_module(id));

drop policy if exists "lessons: alunos autenticados leem" on public.lessons;
drop policy if exists "lessons: leitura" on public.lessons;
create policy "lessons: leitura"
  on public.lessons for select
  to authenticated
  using (public.can_read_module(module_id));

drop policy if exists "quiz_questions: autenticados leem" on public.quiz_questions;
drop policy if exists "quiz_questions: leitura" on public.quiz_questions;
create policy "quiz_questions: leitura"
  on public.quiz_questions for select
  to authenticated
  using (
    exists (
      select 1 from public.lessons l
       where l.id = quiz_questions.lesson_id
         and public.can_read_module(l.module_id)
    )
  );

drop policy if exists "materials: autenticados leem" on public.materials;
drop policy if exists "materials: leitura" on public.materials;
create policy "materials: leitura"
  on public.materials for select
  to authenticated
  using (module_id is null or public.can_read_module(module_id));

-- ── 5. Bucket das capas ──────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'course-covers',
  'course-covers',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/gif', 'image/webp']
)
on conflict (id) do update set
  public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Bucket público: a URL pública da capa funciona sem policy de select.
-- Listar objetos (e ver capas de rascunho) fica só para admin.
drop policy if exists "Course covers public read" on storage.objects;
drop policy if exists "Admin read course covers" on storage.objects;
create policy "Admin read course covers"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'course-covers'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

drop policy if exists "Admin upload course covers" on storage.objects;
create policy "Admin upload course covers"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'course-covers'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

drop policy if exists "Admin update course covers" on storage.objects;
create policy "Admin update course covers"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'course-covers'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  )
  with check (
    bucket_id = 'course-covers'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

drop policy if exists "Admin delete course covers" on storage.objects;
create policy "Admin delete course covers"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'course-covers'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

-- ── 6. is_correct fechado ────────────────────────────────────
-- Select por coluna: qualquer embed com * ou is_correct falha para o
-- aluno. A correção segue em submit_quiz_attempt (security definer) e o
-- admin lê o gabarito por admin_get_quiz. Insert/delete do admin seguem
-- pela policy "quiz_options: admin escreve".
revoke select on public.quiz_options from anon, authenticated;
grant select (id, question_id, label, "order") on public.quiz_options to authenticated;

create or replace function public.admin_get_quiz(p_lesson_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin' then
    raise exception 'Apenas administradores podem ver o gabarito' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(
             jsonb_build_object(
               'id', q.id,
               'question', q.question,
               'order', q."order",
               'quiz_options', coalesce((
                 select jsonb_agg(
                          jsonb_build_object(
                            'id', o.id,
                            'label', o.label,
                            'is_correct', o.is_correct,
                            'order', o."order"
                          ) order by o."order"
                        )
                   from public.quiz_options o
                  where o.question_id = q.id
               ), '[]'::jsonb)
             ) order by q."order"
           )
      from public.quiz_questions q
     where q.lesson_id = p_lesson_id
  ), '[]'::jsonb);
end
$$;

revoke all on function public.admin_get_quiz(uuid) from public, anon;
grant execute on function public.admin_get_quiz(uuid) to authenticated;

-- ── 7. Corrida Estelar só com módulos da mentoria ────────────
-- Igual à migração 37, exceto que mods (e cert, por defesa) ignoram
-- módulos de formação.
create or replace function public.get_star_race(p_limit int default 30)
returns table(
  user_name         text,
  is_current_user   boolean,
  points            bigint,
  certified         boolean,
  modules_completed bigint,
  granted_rank      text
)
language sql
stable
security definer
set search_path = public
as $$
  with cert as (
    select lp.user_id
      from public.modules m
      join public.lessons l on l.module_id = m.id
      join public.lesson_progress lp on lp.lesson_id = l.id
     where m.is_certification
       and m.course_id is null
     group by m.id, lp.user_id
    having count(*) = (select count(*) from public.lessons x where x.module_id = m.id)
  ),
  scores as (
    select s.user_id, s.points from public.gamification_scores(null) s
  ),
  mods as (
    select d.user_id, count(*)::bigint as n
      from (
        select lp.user_id, l.module_id
          from public.lesson_progress lp
          join public.lessons l on l.id = lp.lesson_id
          join public.modules m on m.id = l.module_id
         where m.course_id is null
         group by lp.user_id, l.module_id
        having count(*) = (select count(*) from public.lessons x where x.module_id = l.module_id)
      ) d
     group by d.user_id
  ),
  people as (
    select s.user_id from scores s where s.points > 0
    union
    select c.user_id from cert c
    union
    select rp.user_id from public.rank_promotions rp
    union
    select auth.uid() where auth.uid() is not null
  ),
  rows as (
    select pe.user_id,
           coalesce(nullif(trim(p.full_name), ''), split_part(u.email, '@', 1)) as user_name,
           (pe.user_id = auth.uid())                                  as is_current_user,
           coalesce(s.points, 0)                                      as points,
           exists (select 1 from cert c where c.user_id = pe.user_id) as certified,
           coalesce(md.n, 0)                                          as modules_completed,
           rp.rank                                                    as granted_rank,
           coalesce(u.raw_app_meta_data->>'role', '') in ('admin', 'comercial') as is_staff
      from people pe
      join auth.users u on u.id = pe.user_id
      left join public.profiles p on p.user_id = pe.user_id
      left join scores s on s.user_id = pe.user_id
      left join mods md on md.user_id = pe.user_id
      left join public.rank_promotions rp on rp.user_id = pe.user_id
  ),
  ordered as (
    select r.*,
           row_number() over (
             order by (r.granted_rank is not distinct from 'master') desc, r.points desc, r.user_name
           ) as pos
      from rows r
     where not r.is_staff or r.is_current_user
  )
  select o.user_name, o.is_current_user, o.points, o.certified, o.modules_completed, o.granted_rank
    from ordered o
   where o.is_current_user
      or o.pos <= least(greatest(coalesce(p_limit, 30), 1), 100)
   order by o.pos;
$$;

revoke all on function public.get_star_race(int) from public, anon;
grant execute on function public.get_star_race(int) to authenticated;
