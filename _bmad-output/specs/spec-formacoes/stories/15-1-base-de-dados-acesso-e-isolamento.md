---
title: 'Base de dados, acesso e isolamento das Formações'
type: 'feature'
created: '2026-11-29'
status: 'done'
baseline_commit: '745d2be63ff173a25f677be03f59b09f49526189'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/specs/spec-formacoes/SPEC.md'
  - '{project-root}/_bmad-output/specs/spec-formacoes/brownfield.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Não há onde guardar cursos de formação, e toda leitura de `modules` (front e funções SQL) assume que todo módulo é da mentoria, então um módulo de formação vazaria para `/cursos`, o painel, os materiais, a gestão de módulos e a contagem de módulos das naves. Além disso, `quiz_options.is_correct` ainda é legível por qualquer aluno.

**Approach:** Uma migração cria `courses`, `modules.course_id`, a função de acesso, as regras de leitura e o bucket de capas, e fecha `is_correct`; o front e `get_star_race` passam a considerar só módulos com `course_id is null` nas telas da mentoria.

## Boundaries & Constraints

**Always:** Migração idempotente e numerada; papel lido de `app_metadata.role`; a mentoria exibe exatamente o mesmo conteúdo de antes; pontos (`gamification_scores`) continuam contando toda aula e quiz, inclusive de formação (CAP-12).

**Ask First:** Qualquer mudança em `gamification_scores`, `submit_quiz_attempt` ou nas regras de patente além do filtro de `get_star_race`.

**Never:** Telas de formação (stories 15-2 e 15-3); perfil "só Formações"; remover a policy de escrita de admin; dados de exemplo em produção.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Aluno lê curso publicado | `courses.status='published'` | `select` em `courses`, seus `modules` e `lessons` retorna as linhas | N/A |
| Aluno lê curso rascunho | `status='draft'` | Curso, módulos e aulas não retornam | Lista vazia, sem erro |
| Admin lê rascunho | `app_metadata.role='admin'` | Tudo retorna | N/A |
| Aluno pede `is_correct` | `select quiz_options(is_correct)` | Erro de permissão | Player atual não pede o campo |
| Admin edita quiz | `QuizBuilder` carrega questões | Recebe `is_correct` via RPC de admin | Não admin recebe erro 42501 |
| Módulo de formação marcado como certificação | `course_id` + `is_certification=true` | Rejeitado pelo banco | Check constraint |
| Aluno conclui módulo de formação | `lesson_progress` de todas as aulas | `modules_completed` da Corrida não muda; pontos sobem | N/A |

</frozen-after-approval>

## Code Map

- `supabase/migrations/20260406000001_platform_tables.sql` -- `modules`, `lessons` (base)
- `supabase/migrations/20260406000002_platform_rls.sql:12-32` -- policies atuais de leitura geral de `modules`/`lessons`, a substituir
- `supabase/migrations/20260412000009_quiz.sql` -- `quiz_options` com leitura geral (comentário assume que o front omite `is_correct`)
- `supabase/migrations/20261116000037_rank_approval.sql:58-115` -- `get_star_race`, CTE `mods` conta qualquer módulo concluído → filtrar `course_id is null`
- `supabase/migrations/20261116000033_gamification.sql`, `…000035_quiz_points.sql` -- pontos; não mexer
- `supabase/migrations/20260413000021_blog_storage.sql` -- padrão de bucket público com escrita de admin
- Leitura via `tracks.modules(...)` (`useMyRank.js:13`, `RankingPage.jsx:449`, `DashboardPage.jsx:214`) já ignora módulos sem trilha: não mexer
- Filtrar `.is('course_id', null)`: `Layout.jsx:79`, `CursosPage.jsx:149`, `CursoPage.jsx:29`, `ModulosPage.jsx:18`, `DashboardPage.jsx:200` e `:201` (via `modules!inner`), `MateriaisPage.jsx:15`, `admin/AdminMateriaisPage.jsx:23`, `admin/AdminAulasPage.jsx:23`, `admin/AdminProgressoPage.jsx:30`, `admin/AdminModulosPage.jsx:206`
- `src/plataforma/components/QuizBuilder.jsx:108` -- lê `is_correct` direto; passa para a RPC de admin
- `src/plataforma/components/LessonQuiz.jsx:27` -- já não pede `is_correct`

## Tasks & Acceptance

**Execution:**
- [x] `supabase/migrations/20261129000041_formacoes_base.sql` -- criar `courses` (`id, slug unique, title, description, cover_url, status draft|published, "order", created_at, updated_at`), `modules.course_id` (FK cascade + índice), check que impede `course_id` com `is_certification`, função `can_access_formacoes()` (true para autenticado), `can_read_module(uuid)`; trocar policies de leitura de `courses`/`modules`/`lessons` (mentoria: autenticado; formação: publicado e com acesso, ou admin); bucket `course-covers` público com escrita de admin; revogar `select` de `quiz_options` e conceder só `id, question_id, label, "order"`; RPC `admin_get_quiz(p_lesson_id)`; recriar `get_star_race` com `mods` filtrado -- base de dados e isolamento
- [x] Arquivos de front do Code Map -- aplicar o filtro de módulo da mentoria -- CAP-10
- [x] `src/plataforma/components/QuizBuilder.jsx` -- carregar via `admin_get_quiz` -- `is_correct` fechado
- [x] `src/plataforma/__tests__/` -- testes do filtro em `CursosPage` e `DashboardPage`, e do `QuizBuilder` via RPC -- regressão

**Acceptance Criteria:**
- Given a migração aplicada num banco de teste, when ela roda duas vezes, then não há erro.
- Given um curso rascunho com módulo e aula, when um aluno abre `/cursos`, o painel ou os materiais, then nada do curso aparece e o restante segue igual.
- Given um aluno autenticado, when consulta `quiz_options` pedindo `is_correct`, then recebe erro de permissão, e o quiz da mentoria continua funcionando.

## Design Notes

`select` por coluna: `revoke select on quiz_options from authenticated; grant select (id, question_id, label, "order") on quiz_options to authenticated;` — qualquer embed com `*` ou `is_correct` falha, e o admin lê pela RPC `security definer` que confere `app_metadata.role`.

## Verification

**Commands:**
- `npm run lint && npm run typecheck && npm test` (Node 24) -- expected: tudo verde
- `supabase db push` no projeto de teste e reaplicar -- expected: idempotente

**Manual checks:**
- Logado como aluno: `/cursos`, painel, ranking e Corrida Estelar iguais ao antes; como admin: gestão de módulos, aulas e quiz funcionando.

## Suggested Review Order

**Acesso e leitura das Formações**

- Regra central: módulo de mentoria livre; de formação só publicado ou para admin.
  [`20261129000041_formacoes_base.sql:89`](../../../../supabase/migrations/20261129000041_formacoes_base.sql#L89)

- Ponto único de acesso, preparando o aluno "só Formações".
  [`20261129000041_formacoes_base.sql:74`](../../../../supabase/migrations/20261129000041_formacoes_base.sql#L74)

- Policies de leitura de courses, modules, lessons, quiz_questions e materials trocadas.
  [`20261129000041_formacoes_base.sql:116`](../../../../supabase/migrations/20261129000041_formacoes_base.sql#L116)

**Modelo de dados**

- Tabela courses com status, slug validado e título obrigatório.
  [`20261129000041_formacoes_base.sql:22`](../../../../supabase/migrations/20261129000041_formacoes_base.sql#L22)

- modules.course_id e bloqueio de certificação em módulo de formação.
  [`20261129000041_formacoes_base.sql:61`](../../../../supabase/migrations/20261129000041_formacoes_base.sql#L61)

**Gabarito fechado**

- is_correct revogado para todos os papéis; leitura por coluna.
  [`20261129000041_formacoes_base.sql:225`](../../../../supabase/migrations/20261129000041_formacoes_base.sql#L225)

- RPC de admin que devolve o gabarito, com erro 42501 para os demais.
  [`20261129000041_formacoes_base.sql:228`](../../../../supabase/migrations/20261129000041_formacoes_base.sql#L228)

- Editor carrega pela RPC e bloqueia salvar se a carga falhou.
  [`QuizBuilder.jsx:119`](../../../../src/plataforma/components/QuizBuilder.jsx#L119)

**Isolamento da mentoria**

- Corrida Estelar conta só módulos e certificação da mentoria.
  [`20261129000041_formacoes_base.sql:272`](../../../../supabase/migrations/20261129000041_formacoes_base.sql#L272)

- Painel filtra módulos e últimos lançamentos pela mentoria.
  [`DashboardPage.jsx:200`](../../../../src/plataforma/pages/DashboardPage.jsx#L200)

- Materiais escondem os de formação sem quebrar com módulo ilegível.
  [`MateriaisPage.jsx:27`](../../../../src/plataforma/pages/MateriaisPage.jsx#L27)

- Relatório de progresso exclui aulas de formação.
  [`AdminProgressoPage.jsx:30`](../../../../src/plataforma/pages/admin/AdminProgressoPage.jsx#L30)

- Demais telas: mesmo filtro .is('course_id', null).
  [`CursosPage.jsx:149`](../../../../src/plataforma/pages/CursosPage.jsx#L149)

**Testes**

- Editor de quiz: RPC, erro, carga rejeitada, quiz vazio e erro ao salvar.
  [`QuizBuilder.test.jsx:1`](../../../../src/plataforma/__tests__/QuizBuilder.test.jsx#L1)

- Materiais e página de curso da mentoria.
  [`MateriaisPage.test.jsx:1`](../../../../src/plataforma/__tests__/MateriaisPage.test.jsx#L1)

## Aplicação em produção (2026-11-29)

- Ensaio na produção: migração rodada duas vezes dentro de `begin … rollback`, sem erro; nada persistiu.
- Aplicada com `supabase db query --linked -f` em transação e registrada com `supabase migration repair --status applied 20261129000041`.
- Como aluno simulado (`role authenticated`, `app_metadata.role = aluno`): `select is_correct from quiz_options` → 42501; `select id, question_id, label, "order"` → permitido; `admin_get_quiz` → 42501; 29 módulos da mentoria visíveis, 0 cursos.
- `get_star_race` da produção era idêntico ao da migração 37 antes da troca.
- Produção ainda não tem questões de quiz (0 linhas em `quiz_questions`/`quiz_options`).
