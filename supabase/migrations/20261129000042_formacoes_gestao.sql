-- ============================================================
-- Migration: regras da gestão das Formações
-- Story: 15.2 — Gestão das formações
-- ============================================================
-- Conteúdo de formação com progresso de aluno não pode ser removido
-- (curso, módulo ou aula): a gestão orienta a despublicar. Cada módulo
-- de formação tem no máximo um simulado (aula quiz), com até 10
-- perguntas. Módulos da mentoria (course_id nulo) seguem livres.
--
-- SQLSTATEs próprios, reconhecidos pela tela:
--   NHF01 — conteúdo de formação com progresso de aluno
--   NHF02 — segundo simulado no mesmo módulo de formação
--   NHF03 — simulado do módulo acima de 10 perguntas
-- Idempotente.

-- ── 1. Remoção de curso com progresso ────────────────────────
create or replace function public.courses_block_delete_with_progress()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
      from public.modules m
      join public.lessons l on l.module_id = m.id
      join public.lesson_progress lp on lp.lesson_id = l.id
     where m.course_id = old.id
  ) then
    raise exception 'Curso com progresso de alunos não pode ser removido.'
      using errcode = 'NHF01',
            hint = 'Despublique o curso para tirá-lo do catálogo.';
  end if;
  return old;
end
$$;

revoke all on function public.courses_block_delete_with_progress() from public, anon, authenticated;

drop trigger if exists courses_block_delete_with_progress on public.courses;
create trigger courses_block_delete_with_progress
  before delete on public.courses
  for each row execute function public.courses_block_delete_with_progress();

-- ── 2. Remoção de módulo de formação com progresso ───────────
create or replace function public.modules_block_delete_with_progress()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.course_id is not null and exists (
    select 1
      from public.lessons l
      join public.lesson_progress lp on lp.lesson_id = l.id
     where l.module_id = old.id
  ) then
    raise exception 'Módulo com progresso de alunos não pode ser removido.'
      using errcode = 'NHF01',
            hint = 'Há alunos com aulas concluídas neste módulo.';
  end if;
  return old;
end
$$;

revoke all on function public.modules_block_delete_with_progress() from public, anon, authenticated;

drop trigger if exists modules_block_delete_with_progress on public.modules;
create trigger modules_block_delete_with_progress
  before delete on public.modules
  for each row execute function public.modules_block_delete_with_progress();

-- ── 3. Remoção de aula de formação com progresso ─────────────
create or replace function public.lessons_block_delete_with_progress()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
      from public.modules m
      join public.lesson_progress lp on lp.lesson_id = old.id
     where m.id = old.module_id
       and m.course_id is not null
  ) then
    raise exception 'Aula com progresso de alunos não pode ser removida.'
      using errcode = 'NHF01',
            hint = 'Há alunos que já concluíram esta aula.';
  end if;
  return old;
end
$$;

revoke all on function public.lessons_block_delete_with_progress() from public, anon, authenticated;

drop trigger if exists lessons_block_delete_with_progress on public.lessons;
create trigger lessons_block_delete_with_progress
  before delete on public.lessons
  for each row execute function public.lessons_block_delete_with_progress();

-- ── 4. Um simulado por módulo de formação ────────────────────
create or replace function public.lessons_single_course_quiz()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_id uuid;
begin
  if new.lesson_type is distinct from 'quiz' then
    return new;
  end if;

  -- Trava o módulo: duas inserções simultâneas não passam juntas.
  select m.course_id into v_course_id
    from public.modules m
   where m.id = new.module_id
   for update;

  if v_course_id is null then
    return new;
  end if;

  if exists (
    select 1
      from public.lessons l
     where l.module_id = new.module_id
       and l.lesson_type = 'quiz'
       and l.id <> new.id
  ) then
    raise exception 'Este módulo já tem um simulado.'
      using errcode = 'NHF02',
            hint = 'Cada módulo de formação tem um único simulado.';
  end if;

  return new;
end
$$;

revoke all on function public.lessons_single_course_quiz() from public, anon, authenticated;

drop trigger if exists lessons_single_course_quiz on public.lessons;
create trigger lessons_single_course_quiz
  before insert or update of lesson_type, module_id on public.lessons
  for each row execute function public.lessons_single_course_quiz();

-- ── 5. Até 10 perguntas no simulado do módulo ────────────────
create or replace function public.quiz_questions_course_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_id uuid;
begin
  -- Trava a aula: inserções simultâneas contam em série.
  select m.course_id into v_course_id
    from public.lessons l
    join public.modules m on m.id = l.module_id
   where l.id = new.lesson_id
   for update of l;

  if v_course_id is null then
    return new;
  end if;

  if (
    select count(*)
      from public.quiz_questions q
     where q.lesson_id = new.lesson_id
       and q.id <> new.id
  ) >= 10 then
    raise exception 'O simulado do módulo aceita no máximo 10 perguntas.'
      using errcode = 'NHF03',
            hint = 'Remova perguntas antes de adicionar outras.';
  end if;

  return new;
end
$$;

revoke all on function public.quiz_questions_course_limit() from public, anon, authenticated;

drop trigger if exists quiz_questions_course_limit on public.quiz_questions;
create trigger quiz_questions_course_limit
  before insert or update of lesson_id on public.quiz_questions
  for each row execute function public.quiz_questions_course_limit();
