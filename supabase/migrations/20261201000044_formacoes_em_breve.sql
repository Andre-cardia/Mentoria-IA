-- ============================================================
-- Migration: módulo "em breve" e aviso do curso nas Formações
-- Story: 15.3a — Módulo "em breve" e aviso do curso
-- ============================================================
-- 1. modules.coming_soon: o módulo aparece ao aluno só com título e
--    etiqueta; aulas, perguntas, materiais e envio do simulado ficam
--    fechados. Só vale para módulo de formação (check).
-- 2. courses.notice: aviso opcional do curso, até 300 caracteres.
-- 3. can_course_be_read(course_id): leitura do curso (admin, ou curso
--    publicado com acesso às formações). A policy de leitura de modules
--    passa a usá-la, para o título do módulo em breve continuar visível.
-- 4. can_read_module passa a exigir "not coming_soon" para quem não é
--    admin. Como ela protege lessons, quiz_questions, materials e o
--    envio de submit_quiz_attempt, isso fecha todo o conteúdo do módulo.
-- 5. start_course_quiz (security definer, não passa por RLS) sorteia só
--    perguntas de módulos disponíveis e descarta a tentativa aberta que
--    tenha pergunta removida ou de módulo que virou "em breve".
-- 6. submit_course_quiz lê o curso por can_course_be_read e recusa
--    (22023, o cliente sorteia de novo) tentativa com pergunta removida
--    ou de módulo "em breve".
-- Mentoria inalterada: coming_soon é sempre false com course_id nulo.
-- Papel sempre lido de app_metadata.role (Story 14.2). Idempotente.

-- ── 1. Módulo em breve ───────────────────────────────────────
alter table public.modules
  add column if not exists coming_soon boolean not null default false;

alter table public.modules drop constraint if exists modules_coming_soon_only_course;
alter table public.modules
  add constraint modules_coming_soon_only_course
  check (not coming_soon or course_id is not null);

-- ── 2. Aviso do curso ────────────────────────────────────────
alter table public.courses
  add column if not exists notice text;

alter table public.courses drop constraint if exists courses_notice_length;
alter table public.courses
  add constraint courses_notice_length
  check (notice is null or char_length(notice) <= 300);

-- ── 3. Leitura do curso ──────────────────────────────────────
create or replace function public.can_course_be_read(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.courses c
     where c.id = p_course_id
       and auth.uid() is not null
       and (
         coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
         or (c.status = 'published' and public.can_access_formacoes())
       )
  );
$$;

revoke all on function public.can_course_be_read(uuid) from public, anon;
grant execute on function public.can_course_be_read(uuid) to authenticated;

drop policy if exists "modules: leitura" on public.modules;
create policy "modules: leitura"
  on public.modules for select
  to authenticated
  using (course_id is null or public.can_course_be_read(course_id));

-- ── 4. Conteúdo do módulo ────────────────────────────────────
-- Mentoria: qualquer autenticado. Formação: admin, ou curso publicado,
-- com acesso às formações e módulo disponível (não "em breve").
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
         or (c.status = 'published' and not m.coming_soon and public.can_access_formacoes())
       )
  );
$$;

revoke all on function public.can_read_module(uuid) from public, anon;
grant execute on function public.can_read_module(uuid) to authenticated;

-- ── 5. Sorteio só com módulos disponíveis ────────────────────
-- Igual à migração 43, exceto o descarte da tentativa aberta e o banco
-- do sorteio, que ignoram módulos "em breve".
create or replace function public.start_course_quiz(p_course_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user    uuid := auth.uid();
  v_attempt public.course_quiz_attempts%rowtype;
  v_used    int;
  v_best    int;
  v_ids     uuid[];
begin
  if v_user is null then
    raise exception 'Usuário não autenticado' using errcode = '42501';
  end if;

  if not public.can_course_be_read(p_course_id) then
    raise exception 'Formação não encontrada' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('course-quiz:' || v_user::text || ':' || p_course_id::text));

  select count(*), max(a.score)
    into v_used, v_best
    from public.course_quiz_attempts a
   where a.user_id = v_user and a.course_id = p_course_id and a.completed_at is not null;

  select * into v_attempt
    from public.course_quiz_attempts a
   where a.user_id = v_user and a.course_id = p_course_id and a.completed_at is null
   limit 1;

  -- Tentativa aberta com pergunta removida ou de módulo que virou
  -- "em breve" depois do sorteio: descarta e sorteia de novo (a aberta
  -- não conta como tentativa).
  if v_attempt.id is not null and exists (
    select 1
      from unnest(v_attempt.question_ids) s(qid)
     where not exists (
       select 1
         from public.quiz_questions q
         join public.lessons l on l.id = q.lesson_id
         join public.modules m on m.id = l.module_id
        where q.id = s.qid
          and not m.coming_soon
     )
  ) then
    delete from public.course_quiz_attempts where id = v_attempt.id;
    v_attempt := null;
  end if;

  if v_attempt.id is null then
    if v_used >= 2 then
      raise exception 'Tentativas esgotadas para o simulado do curso.'
        using errcode = 'NHF04',
              hint = 'O simulado do curso aceita duas tentativas.';
    end if;

    -- Banco: perguntas dos simulados (aulas quiz) dos módulos disponíveis
    -- do curso que têm ao menos uma opção correta.
    select array_agg(d.id)
      into v_ids
      from (
        select q.id
          from public.quiz_questions q
          join public.lessons l on l.id = q.lesson_id
          join public.modules m on m.id = l.module_id
         where m.course_id = p_course_id
           and not m.coming_soon
           and l.lesson_type = 'quiz'
           and exists (
             select 1 from public.quiz_options o
              where o.question_id = q.id and o.is_correct
           )
         order by random()
         limit 20
      ) d;

    if v_ids is null then
      raise exception 'Este curso ainda não tem perguntas de simulado' using errcode = '22023';
    end if;

    insert into public.course_quiz_attempts (course_id, user_id, question_ids)
    values (p_course_id, v_user, v_ids)
    returning * into v_attempt;
  end if;

  -- Perguntas e opções na ordem do sorteio, sem gabarito.
  return jsonb_build_object(
    'attempt_id',    v_attempt.id,
    'attempts_used', v_used,
    'max_attempts',  2,
    'best_score',    v_best,
    'questions', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id', q.id,
                 'question', q.question,
                 'quiz_options', coalesce((
                   select jsonb_agg(
                            jsonb_build_object('id', o.id, 'label', o.label, 'order', o."order")
                            order by o."order", o.id
                          )
                     from public.quiz_options o
                    where o.question_id = q.id
                 ), '[]'::jsonb)
               ) order by s.pos
             )
        from unnest(v_attempt.question_ids) with ordinality as s(qid, pos)
        join public.quiz_questions q on q.id = s.qid
    ), '[]'::jsonb)
  );
end
$$;

revoke all on function public.start_course_quiz(uuid) from public, anon;
grant execute on function public.start_course_quiz(uuid) to authenticated;

-- ── 6. Correção sem perguntas indisponíveis ──────────────────
-- Igual à migração 43, exceto a leitura do curso por can_course_be_read
-- e a recusa (22023) de sorteio com pergunta indisponível. Tentativa não
-- encontrada (descartada pelo sorteio em outra aba) segue como 22023.
-- p_answers: { "<id da questão do sorteio>": "<id da opção>", ... }
create or replace function public.submit_course_quiz(p_attempt_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user    uuid := auth.uid();
  v_attempt public.course_quiz_attempts%rowtype;
  v_course  uuid;
  v_used    int;
  v_best    int;
  v_total   int;
  v_correct int;
  v_score   int;
  v_map     jsonb;
  v_done    timestamptz := now();
begin
  if v_user is null then
    raise exception 'Usuário não autenticado' using errcode = '42501';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Respostas inválidas' using errcode = '22023';
  end if;

  -- Mesma ordem de locks do sorteio: advisory lock do curso antes do
  -- lock da linha da tentativa.
  select a.course_id into v_course
    from public.course_quiz_attempts a
   where a.id = p_attempt_id and a.user_id = v_user;

  if v_course is null then
    raise exception 'Tentativa não encontrada' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('course-quiz:' || v_user::text || ':' || v_course::text));

  select * into v_attempt
    from public.course_quiz_attempts a
   where a.id = p_attempt_id and a.user_id = v_user
   for update;

  if v_attempt.id is null then
    raise exception 'Tentativa não encontrada' using errcode = '22023';
  end if;
  if v_attempt.completed_at is not null then
    raise exception 'Esta tentativa já foi enviada' using errcode = '22023';
  end if;

  -- O curso precisa continuar legível (mesma regra do sorteio).
  if not public.can_course_be_read(v_attempt.course_id) then
    raise exception 'Formação não encontrada' using errcode = '42501';
  end if;

  -- Sorteio com pergunta removida ou de módulo que virou "em breve":
  -- a tentativa não vale mais. 22023 faz o cliente pedir novo sorteio,
  -- e start_course_quiz descarta esta tentativa aberta.
  if exists (
    select 1
      from unnest(v_attempt.question_ids) s(qid)
     where not exists (
       select 1
         from public.quiz_questions q
         join public.lessons l on l.id = q.lesson_id
         join public.modules m on m.id = l.module_id
        where q.id = s.qid
          and not m.coming_soon
     )
  ) then
    raise exception 'O simulado mudou desde o sorteio' using errcode = '22023';
  end if;

  select count(*) into v_used
    from public.course_quiz_attempts a
   where a.user_id = v_user and a.course_id = v_attempt.course_id and a.completed_at is not null;

  if v_used >= 2 then
    raise exception 'Tentativas esgotadas para o simulado do curso.'
      using errcode = 'NHF04',
            hint = 'O simulado do curso aceita duas tentativas.';
  end if;

  -- Só valem respostas às perguntas sorteadas. O CASE garante que a
  -- conversão para uuid só roda em chave que já passou pela regex (o OR
  -- não garante ordem de avaliação): chave malformada é 22023, nunca 22P02.
  if exists (
    select 1
      from jsonb_object_keys(p_answers) k
     where case
             when k ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
               then not (k::uuid = any (v_attempt.question_ids))
             else true
           end
  ) then
    raise exception 'Resposta a pergunta fora do sorteio' using errcode = '22023';
  end if;

  -- Perguntas do sorteio que ainda existem; sem resposta conta como erro.
  select count(*) into v_total
    from public.quiz_questions q
   where q.id = any (v_attempt.question_ids);

  if v_total = 0 then
    raise exception 'As perguntas deste sorteio não existem mais' using errcode = '22023';
  end if;

  select coalesce(jsonb_object_agg(q.id::text, c.id::text), '{}'::jsonb),
         count(*) filter (where p_answers->>(q.id::text) = c.id::text)
    into v_map, v_correct
    from public.quiz_questions q
    join lateral (
      select o.id
        from public.quiz_options o
       where o.question_id = q.id and o.is_correct
       order by o."order", o.id
       limit 1
    ) c on true
   where q.id = any (v_attempt.question_ids);

  v_score := round(v_correct * 100.0 / v_total);

  update public.course_quiz_attempts
     set answers = p_answers, score = v_score, completed_at = v_done
   where id = v_attempt.id;

  select max(a.score) into v_best
    from public.course_quiz_attempts a
   where a.user_id = v_user and a.course_id = v_attempt.course_id and a.completed_at is not null;

  return jsonb_build_object(
    'id',            v_attempt.id,
    'score',         v_score,
    'correct',       v_correct,
    'total',         v_total,
    'correct_map',   v_map,
    'completed_at',  v_done,
    'passed',        v_score >= 70,
    'attempts_used', v_used + 1,
    'max_attempts',  2,
    'best_score',    v_best
  );
end
$$;

revoke all on function public.submit_course_quiz(uuid, jsonb) from public, anon;
grant execute on function public.submit_course_quiz(uuid, jsonb) to authenticated;
