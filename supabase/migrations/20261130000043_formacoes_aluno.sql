-- ============================================================
-- Migration: simulados das Formações do lado do aluno
-- Story: 15.3 — Experiência do aluno nas Formações
-- ============================================================
-- 1. submit_quiz_attempt continua igual à migração 35 para a mentoria.
--    Para o simulado de módulo de formação (aula quiz em módulo com
--    course_id) passa a exigir curso legível e a limitar a duas
--    tentativas por aluno (NHF04).
-- 2. course_quiz_attempts guarda o sorteio e a tentativa do simulado
--    do curso; o aluno só lê as próprias e só escreve pelas funções.
-- 3. start_course_quiz sorteia até 20 perguntas dos simulados do curso
--    (só as que têm opção correta) e devolve perguntas e opções sem
--    gabarito; uma tentativa aberta é reaproveitada (recarregar a página
--    não sorteia de novo), a menos que alguma pergunta dela tenha sido
--    removida — aí a tentativa aberta é descartada e há novo sorteio.
-- 4. submit_course_quiz confere de novo o acesso ao curso, corrige só as
--    perguntas do sorteio (resposta a pergunta fora dele ou chave que não
--    é uuid é recusada, 22023) e conta duas tentativas. Usa o mesmo
--    advisory lock do sorteio, tomado antes do lock da linha.
--
-- SQLSTATE próprio:
--   NHF04 — simulado de formação sem tentativas restantes
-- Pontos (gamification_scores) não mudam aqui. Idempotente.

-- ── 1. Simulado do módulo: duas tentativas ───────────────────
-- p_answers: { "<id da questão>": "<id da opção escolhida>", ... }
create or replace function public.submit_quiz_attempt(p_lesson_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user      uuid := auth.uid();
  v_total     int;
  v_correct   int;
  v_score     int;
  v_map       jsonb;
  v_attempt   public.quiz_attempts%rowtype;
  v_had_pass  boolean;
  v_module_id uuid;
  v_course_id uuid;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado' using errcode = '42501';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Respostas inválidas' using errcode = '22023';
  end if;

  -- Simulado de módulo de formação: curso legível e no máximo duas
  -- tentativas. Aulas da mentoria seguem sem limite.
  select l.module_id, m.course_id
    into v_module_id, v_course_id
    from public.lessons l
    join public.modules m on m.id = l.module_id
   where l.id = p_lesson_id
     and l.lesson_type = 'quiz';

  if v_course_id is not null then
    if not public.can_read_module(v_module_id) then
      raise exception 'Simulado não encontrado' using errcode = '42501';
    end if;

    -- Envios simultâneos do mesmo aluno contam em série.
    perform pg_advisory_xact_lock(hashtext('quiz:' || v_user::text || ':' || p_lesson_id::text));

    if (
      select count(*)
        from public.quiz_attempts a
       where a.user_id = v_user and a.lesson_id = p_lesson_id
    ) >= 2 then
      raise exception 'Tentativas esgotadas para este simulado.'
        using errcode = 'NHF04',
              hint = 'O simulado do módulo aceita duas tentativas.';
    end if;
  end if;

  select count(*) into v_total
    from public.quiz_questions q
   where q.lesson_id = p_lesson_id;

  if v_total = 0 then
    raise exception 'Este quiz ainda não tem questões' using errcode = '22023';
  end if;

  -- Uma opção correta por questão (a primeira, se houver mais de uma marcada).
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
   where q.lesson_id = p_lesson_id;

  v_score := round(v_correct * 100.0 / v_total);

  select exists (
    select 1 from public.quiz_attempts a
     where a.user_id = v_user and a.lesson_id = p_lesson_id and a.score >= 70
  ) into v_had_pass;

  insert into public.quiz_attempts (lesson_id, user_id, score, answers)
  values (p_lesson_id, v_user, v_score, p_answers)
  returning * into v_attempt;

  return jsonb_build_object(
    'id',           v_attempt.id,
    'score',        v_score,
    'correct',      v_correct,
    'total',        v_total,
    'correct_map',  v_map,
    'completed_at', v_attempt.completed_at,
    -- Pontos só na primeira aprovação de cada quiz.
    'points_earned', case when v_score >= 70 and not v_had_pass then 20 else 0 end
  );
end
$$;

revoke all on function public.submit_quiz_attempt(uuid, jsonb) from public, anon;
grant execute on function public.submit_quiz_attempt(uuid, jsonb) to authenticated;

-- ── 2. Tentativas do simulado do curso ───────────────────────
create table if not exists public.course_quiz_attempts (
  id           uuid primary key default gen_random_uuid(),
  course_id    uuid not null references public.courses(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  question_ids uuid[] not null,
  answers      jsonb,
  score        int check (score between 0 and 100),
  created_at   timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.course_quiz_attempts drop constraint if exists course_quiz_attempts_completed_has_score;
alter table public.course_quiz_attempts
  add constraint course_quiz_attempts_completed_has_score
  check ((completed_at is null) = (score is null));

create index if not exists course_quiz_attempts_user_course_idx
  on public.course_quiz_attempts(user_id, course_id);

-- Uma tentativa aberta por aluno e curso.
create unique index if not exists course_quiz_attempts_one_open_idx
  on public.course_quiz_attempts(user_id, course_id)
  where completed_at is null;

alter table public.course_quiz_attempts enable row level security;

-- Leitura das próprias (e de tudo para admin); escrita só pelas funções.
drop policy if exists "course_quiz_attempts: leitura" on public.course_quiz_attempts;
create policy "course_quiz_attempts: leitura"
  on public.course_quiz_attempts for select
  to authenticated
  using (
    user_id = auth.uid()
    or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

revoke all on public.course_quiz_attempts from anon, authenticated;
grant select on public.course_quiz_attempts to authenticated;

-- ── 3. Sorteio ───────────────────────────────────────────────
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

  if not exists (
    select 1
      from public.courses c
     where c.id = p_course_id
       and (
         coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
         or (c.status = 'published' and public.can_access_formacoes())
       )
  ) then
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

  -- Tentativa aberta com pergunta removida depois do sorteio: descarta
  -- e sorteia de novo (a aberta não conta como tentativa).
  if v_attempt.id is not null and exists (
    select 1
      from unnest(v_attempt.question_ids) s(qid)
     where not exists (select 1 from public.quiz_questions q where q.id = s.qid)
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

    -- Banco: perguntas dos simulados (aulas quiz) dos módulos do curso
    -- que têm ao menos uma opção correta (e portanto ao menos uma opção).
    select array_agg(d.id)
      into v_ids
      from (
        select q.id
          from public.quiz_questions q
          join public.lessons l on l.id = q.lesson_id
          join public.modules m on m.id = l.module_id
         where m.course_id = p_course_id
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

  -- Perguntas e opções na ordem do sorteio, sem gabarito. Pergunta
  -- removida depois do sorteio simplesmente não aparece.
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

-- ── 4. Correção ──────────────────────────────────────────────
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
  if not exists (
    select 1
      from public.courses c
     where c.id = v_attempt.course_id
       and (
         coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
         or (c.status = 'published' and public.can_access_formacoes())
       )
  ) then
    raise exception 'Formação não encontrada' using errcode = '42501';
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
