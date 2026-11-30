---
title: 'Experiência do aluno nas Formações'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: '14cbbfe8f8bc81b2fb1ecb80fc12652506fc4832'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/specs/spec-formacoes/SPEC.md'
  - '{project-root}/_bmad-output/specs/spec-formacoes/screens.md'
  - '{project-root}/_bmad-output/specs/spec-formacoes/brownfield.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A gestão já monta e publica cursos, mas `/plataforma/formacoes` ainda é o aviso "Em breve": o aluno não vê catálogo, curso, aulas nem simulados.

**Approach:** Catálogo de cards, página do curso com progresso e conteúdo em acordeão, aula no player atual sob a rota das Formações, simulado do módulo com nota 7 e duas tentativas, e simulado do curso com 20 perguntas sorteadas no servidor.

## Boundaries & Constraints

**Always:** Layout de `screens.md` com tokens atuais, tema claro e escuro, responsivo; só cursos publicados (RLS da 15-1); correção e contagem de tentativas no servidor; `is_correct` nunca vai ao aluno; simulado do módulo sempre por último e fora da contagem de aulas; progresso = aulas comuns concluídas / aulas comuns do curso; mentoria inalterada.

**Ask First:** Mudar regra de pontos (`gamification_scores`); qualquer liberação de tentativa extra (é da 15-6).

**Never:** Certificado (15-5); relatório (15-6); matrícula ou bloqueio por plano.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Catálogo | cursos publicados | Grade de cards: capa, "NEURAL HUB ACADEMY", título, N aulas, N módulos; clique abre o curso | Nenhum publicado → estado vazio |
| Rascunho por URL | `/formacoes/<slug-rascunho>` | "Formação não encontrada" | N/A |
| Começar/Continuar | 0 ou ≥ 1 aula concluída | Rótulo correto e abre a 1ª aula comum não concluída; 100% → 1ª aula | Curso sem aulas → botão desabilitado |
| Acordeão | módulo aberto | Aulas com ícone de estado, título, "Tipo · duração"; última linha "Simulado do Módulo · N perguntas" com "Fazer" | Simulado sem perguntas não aparece |
| Simulado do módulo | 1ª ou 2ª tentativa | Nota do servidor; aprova com ≥ 70; mostra tentativas restantes e melhor nota | 3ª tentativa → servidor recusa (`NHF04`) e a tela mostra "tentativas esgotadas" |
| Simulado do curso | clique em "Simulado do Curso" | Servidor sorteia até 20 perguntas dos simulados do curso; aluno responde; nota do servidor | Sem perguntas → botão oculto; 3ª tentativa → `NHF04` |
| Envio adulterado | respostas a perguntas fora do sorteio | Servidor ignora/recusa | `22023` |

</frozen-after-approval>

## Code Map

- `src/plataforma/pages/FormacoesPage.jsx` -- placeholder a substituir pelo catálogo
- `src/plataforma/components/Layout.jsx:14` -- remover `badge: 'Em breve'`
- `src/plataforma-main.jsx:69-71` -- rotas; incluir `/formacoes/:slug`, `/formacoes/:slug/aulas/:lessonId`, `/formacoes/:slug/simulado`
- `src/plataforma/pages/CursosPage.jsx:10-72` -- `ProgressBar`, padrão de card e hover (copiar o visual)
- `src/plataforma/pages/CursoPage.jsx:86-207` -- lógica de retomar, botão, `formatDuration`, DOMPurify na descrição
- `src/plataforma/pages/LessonPage.jsx:106-188` -- player; links fixos em `/cursos/...` (`:47`, `:68`, `:145`, `:164-174`) -- parametrizar base e migalhas
- `src/plataforma/components/LessonQuiz.jsx` -- quiz do aluno; somar `maxAttempts` (tentativas restantes, bloqueio, melhor nota)
- `src/plataforma/hooks/useLessonProgress.js` -- `isComplete`, `getTotalProgress`
- `src/plataforma/lib/courses.js` -- `splitModuleLessons`, códigos `NHF0x`
- `supabase/migrations/20261116000035_quiz_points.sql:16-85` -- `submit_quiz_attempt` (sem limite de tentativas)

## Tasks & Acceptance

**Execution:**
- [x] `supabase/migrations/20261130000043_formacoes_aluno.sql` -- recriar `submit_quiz_attempt` idêntico + limite de 2 tentativas para aula quiz de módulo com `course_id` (`NHF04`); tabela `course_quiz_attempts` (sorteio e tentativa: `course_id, user_id, question_ids, answers, score, completed_at`) com RLS do próprio aluno; RPC `start_course_quiz(p_course_id)` que sorteia até 20 perguntas e devolve perguntas e opções sem gabarito; RPC `submit_course_quiz(p_attempt_id, p_answers)` que corrige só as do sorteio e conta 2 tentativas
- [x] `src/plataforma/pages/FormacoesPage.jsx` -- catálogo
- [x] `src/plataforma/pages/FormacaoPage.jsx` -- página do curso e acordeão
- [x] `src/plataforma/pages/FormacaoSimuladoPage.jsx` -- simulado do curso
- [x] `src/plataforma/pages/LessonPage.jsx` -- aceitar rota das Formações (base de links e migalhas pelo curso); aula quiz de formação usa `LessonQuiz maxAttempts={2}`
- [x] `src/plataforma/components/LessonQuiz.jsx` -- `maxAttempts`
- [x] `src/plataforma/components/Layout.jsx`, `src/plataforma-main.jsx` -- menu e rotas
- [x] `src/plataforma/__tests__/` -- catálogo, página do curso (rótulo do botão, acordeão, simulado por último e oculto se vazio), `LessonQuiz` com limite, simulado do curso, `LessonPage` na rota das Formações

**Acceptance Criteria:**
- Given "Fundamentos da IA" publicado com aulas e simulados, when o aluno navega catálogo → curso → aula → simulado, then tudo funciona sem passar por `/cursos`.
- Given a mentoria, when o aluno usa `/cursos` e as aulas da mentoria, then nada muda.

## Design Notes

Simulado do curso: o sorteio fica gravado em `course_quiz_attempts` antes de mostrar as perguntas, para o aluno não escolher perguntas; uma tentativa aberta é reaproveitada se ele recarregar.

## Verification

**Commands:**
- `npm test` e `eslint --max-warnings 0` nos arquivos alterados (Node 24) -- expected: verde
- Ensaio da migração 43 em produção em `begin … rollback`, duas vezes, com checagens de NHF04 e do sorteio -- expected: sem erro

**Manual checks:**
- No preview, como aluno: catálogo, curso, aula, simulado do módulo (2 tentativas) e do curso.

## Resultado da implementação (2026-11-30)

- Arquivos: migração `20261130000043_formacoes_aluno.sql`; `FormacoesPage.jsx`, `FormacaoPage.jsx`, `FormacaoSimuladoPage.jsx`, `components/CourseCover.jsx`; `LessonPage.jsx` (rota `/formacoes/:slug/aulas/:lessonId`), `LessonQuiz.jsx` (`maxAttempts`, `QuizQuestionList` reaproveitado no simulado do curso), `lib/courses.js` (`buildCourseOutline`, `courseSequence`, `resumeLesson`, `formatCourseDuration`, `NHF04`), `Layout.jsx`, `plataforma-main.jsx`; `src/test/supabaseQuery.js` ganhou `not()`.
- Testes: `FormacoesPage`, `FormacaoPage`, `FormacaoSimuladoPage`, `LessonPageFormacao`, `LessonQuiz` (limite) e `courses` — suíte completa verde (46 arquivos, 377 testes); `eslint --max-warnings 0` verde; `tsc` sem erros novos (os de `StarRace.jsx`/`three` já existiam no worktree).
- Ensaio da migração 43 na produção: três execuções, cada uma aplicando a migração duas vezes em transação, com asserções de NHF04 (módulo e curso), mentoria sem limite, rascunho recusado (42501), curso sem perguntas (22023), sorteio de 20 de 30 sem `is_correct`, tentativa aberta reaproveitada, envio adulterado recusado (22023), reenvio recusado e nova tentativa com novo sorteio; terminou em exceção sentinela `ENSAIO OK`. Nada persistiu (tabela e funções ausentes, `submit_quiz_attempt` original). Ainda não aplicada de fato.
- Decisões: no simulado de formação a aula quiz não tem "Marcar como concluída" (fica fora da contagem e não gera ponto de aula); `submit_quiz_attempt` de formação passou a exigir curso legível (`can_read_module`), além do limite.

## Revisão (2026-11-30)

- Três revisores (Blind Hunter, Edge Case Hunter, Verification Gap). Corrigido: cast de UUID protegido, ordem de travas, acesso conferido de novo no envio, sorteio só com perguntas que têm resposta certa, tentativa aberta com pergunta apagada descartada; simulado do curso filtra pelo aluno e trata sorteio vazio, envio em outra aba e desmontagem; `LessonQuiz` reinicia ao trocar de aula e recarrega após NHF04; erros de carga não viram "0 de 2"; barra lateral conta só o módulo; cards são links; capa lazy; testes instáveis do `FormacaoPage` estabilizados.
- Adiado em `docs/stories/deferred-work.md`: testes automáticos do SQL, teste da tabela de rotas, liberar tentativas (15-6), estado sem acesso, excesso de carga no catálogo, perguntas sem resposta certa em `submit_quiz_attempt`.
- Suíte: 46 arquivos, 392 testes verdes; eslint verde.

## Aplicação em produção (2026-11-30)

- Ensaio refeito após a revisão (sentinela `ENSAIO OK`, nada persistido); migração 43 aplicada em transação com `supabase db query --linked -f` e registrada com `supabase migration repair --status applied 20261130000043`.
- Conferido: `course_quiz_attempts` presente, `start_course_quiz`/`submit_course_quiz` presentes, NHF04 em `submit_quiz_attempt`, 29 módulos da mentoria inalterados.

## Suggested Review Order

**Regras no banco**

- Limite de 2 tentativas no simulado do módulo de formação; mentoria sem limite.
  [`20261130000043_formacoes_aluno.sql:27`](../../../../supabase/migrations/20261130000043_formacoes_aluno.sql#L27)

- Sorteio de até 20 perguntas gravado antes de mostrar; tentativa aberta reaproveitada.
  [`20261130000043_formacoes_aluno.sql:169`](../../../../supabase/migrations/20261130000043_formacoes_aluno.sql#L169)

- Correção só das perguntas sorteadas, com acesso e limite conferidos.
  [`20261130000043_formacoes_aluno.sql:290`](../../../../supabase/migrations/20261130000043_formacoes_aluno.sql#L290)

**Telas do aluno**

- Página do curso: retomar, acordeão e simulado por último.
  [`FormacaoPage.jsx:177`](../../../../src/plataforma/pages/FormacaoPage.jsx#L177)

- Simulado do curso: sorteio, envio e tentativas.
  [`FormacaoSimuladoPage.jsx:34`](../../../../src/plataforma/pages/FormacaoSimuladoPage.jsx#L34)

- Quiz com limite de tentativas.
  [`LessonQuiz.jsx:77`](../../../../src/plataforma/components/LessonQuiz.jsx#L77)

- Aula sob a rota das Formações.
  [`LessonPage.jsx:114`](../../../../src/plataforma/pages/LessonPage.jsx#L114)

- Catálogo.
  [`FormacoesPage.jsx:50`](../../../../src/plataforma/pages/FormacoesPage.jsx#L50)
