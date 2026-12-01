---
title: 'Módulo "em breve" e aviso do curso nas Formações'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: '584dcdf5238974c15c453f3c7265abc4782db674'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/specs/spec-formacoes/SPEC.md'
  - '{project-root}/_bmad-output/specs/spec-formacoes/screens.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Um curso publicado mostra todos os módulos com tudo o que já foi montado, então não dá para lançar "Fundamentos da IA" só com o Módulo 1 enquanto os módulos 2 e 3 estão em produção, nem avisar o aluno disso.

**Approach:** Módulo de formação ganha a marca "em breve" (aparece ao aluno só com título e etiqueta; aulas e simulado ficam ocultos no banco e fora de contagens, progresso e sorteio) e o curso ganha um aviso opcional em texto exibido como faixa na página do curso.

## Boundaries & Constraints

**Always:** Ocultação garantida no banco (RLS e RPCs), não só na tela; admin continua vendo e editando tudo; mentoria inalterada (`em breve` só vale para módulo com `course_id`); progresso, botão Começar/Continuar, contagens do card e do curso e banco do simulado do curso consideram só módulos disponíveis; migração idempotente; tokens e temas atuais.

**Ask First:** Mudar regras de pontos, tentativas ou do certificado (15-5); esconder o módulo "em breve" por completo em vez de mostrar com etiqueta.

**Never:** Agendamento automático de liberação; aviso por módulo; e-mail ou notificação ao aluno; certificado (15-5).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Módulo em breve, aluno | módulo com aulas e simulado marcado em breve | Painel "MÓDULO N", título e etiqueta "Em breve", sem abrir; aulas e perguntas não voltam do banco | N/A |
| Aula em breve por URL | `/formacoes/:slug/aulas/<aula do módulo em breve>` | "Aula não encontrada" | N/A |
| Simulado do módulo em breve | `submit_quiz_attempt` numa aula dele | Recusa | `42501` |
| Simulado do curso | módulos 2 e 3 em breve | Sorteio só de perguntas do módulo 1; tentativa aberta com pergunta de módulo que virou em breve é descartada e refeita | Sem perguntas disponíveis → botão oculto |
| Progresso | 3 aulas do módulo 1 concluídas, demais em breve | 100%, contagem "1 módulo · 3 aulas" | N/A |
| Aviso do curso | texto preenchido no editor | Faixa no topo da página do curso; vazio → nada | Acima de 300 caracteres → banco recusa, tela limita |
| Liberar módulo | admin desmarca em breve | Aulas e simulado aparecem; progresso volta a contar o módulo | N/A |
| Mentoria | tentar marcar em breve em módulo sem `course_id` | Banco recusa (check) | N/A |

</frozen-after-approval>

## Code Map

- `supabase/migrations/20261129000041_formacoes_base.sql:89-160` -- `can_read_module` (gate de lessons, quiz_questions, materials e de `submit_quiz_attempt`) e policies; `modules: leitura` usa `can_read_module(id)` -- separar leitura do módulo de leitura do conteúdo
- `supabase/migrations/20261130000043_formacoes_aluno.sql:53-62` -- `submit_quiz_attempt` já chama `can_read_module`; `:169-290` `start_course_quiz` (descarte de tentativa aberta `:215`, sorteio `:228-245`, security definer, não passa por RLS)
- `src/plataforma/lib/courses.js:160` -- `buildCourseOutline`: base de contagens, progresso, sequência e banco; precisa ignorar módulo `coming_soon` (admin vê as aulas, então não basta o RLS)
- `src/plataforma/pages/FormacaoPage.jsx:20` `COURSE_SELECT`, `:76` `ModulePanel` (acordeão), `:177` página
- `src/plataforma/pages/FormacoesPage.jsx:62` -- select do catálogo (contagens do card)
- `src/plataforma/pages/LessonPage.jsx:16` -- `FORMACAO_COURSE_SELECT`; aula em breve não pode entrar na navegação
- `src/plataforma/pages/admin/AdminFormacaoEditorPage.jsx:125-243` form e salvar do curso (título/descrição); `:290-305` form do módulo; `:707-805` linha do módulo -- incluir aviso e marca em breve
- `src/plataforma/pages/admin/adminShared.jsx` -- `StatusBadge` reaproveitável para a etiqueta

## Tasks & Acceptance

**Execution:**
- [x] `supabase/migrations/20261201000044_formacoes_em_breve.sql` -- `modules.coming_soon boolean not null default false` + check (`not coming_soon or course_id is not null`); `courses.notice text` com check de 300 caracteres; `can_course_be_read(course_id)` para a leitura do módulo e policy `modules: leitura` usando-a; `can_read_module` passa a exigir `not coming_soon` para não admin; `start_course_quiz` recriado com o filtro no sorteio e no descarte da tentativa aberta -- ocultação no banco
- [x] `src/plataforma/lib/courses.js` -- `buildCourseOutline` marca e exclui módulos em breve das contagens, aulas, sequência e banco -- regra única para as telas
- [x] `src/plataforma/pages/FormacaoPage.jsx` -- selecionar `notice` e `coming_soon`; faixa do aviso; painel em breve com etiqueta e sem abrir
- [x] `src/plataforma/pages/FormacoesPage.jsx`, `src/plataforma/pages/LessonPage.jsx` -- incluir `coming_soon` nos selects
- [x] `src/plataforma/pages/admin/AdminFormacaoEditorPage.jsx` -- campo "Aviso aos alunos (opcional)" salvo com título/descrição; alternar "Em breve" na linha do módulo com etiqueta visível
- [x] `src/plataforma/__tests__/` -- outline sem módulos em breve, painel em breve, faixa do aviso, editor (aviso e alternância), catálogo com contagens

**Acceptance Criteria:**
- Given "Fundamentos da IA" com módulos 2 e 3 em breve e aviso preenchido, when publicado e aberto por um aluno, then ele vê o aviso, faz o módulo 1 inteiro e o simulado do curso só com perguntas do módulo 1.
- Given o admin desmarca "em breve" do módulo 2, when o aluno recarrega, then as aulas e o simulado do módulo 2 aparecem e o progresso passa a contá-las.

## Design Notes

Uma só regra no banco: `can_read_module` já protege lessons, quiz_questions, materials e o envio do simulado; somar `coming_soon` a ela oculta tudo de uma vez. Como a policy de `modules` também usa `can_read_module`, ela passa a usar a leitura do curso, para o título do módulo em breve continuar visível. Numeração "MÓDULO N" segue a ordem de todos os módulos (o aluno vê "Módulo 2 · Em breve").

## Verification

**Commands:**
- `npm test` e `eslint --max-warnings 0` nos arquivos alterados (Node 24) -- expected: verde
- Ensaio da migração 44 em produção com `begin … rollback` (sentinela), duas vezes, como aluno simulado: aula/pergunta de módulo em breve invisível, título do módulo visível, `submit_quiz_attempt` → 42501, sorteio sem perguntas do módulo em breve, check da mentoria -- expected: `ENSAIO OK`, nada persistido

**Manual checks:**
- No preview: marcar módulos 2 e 3 em breve, escrever o aviso, publicar e conferir como aluno.

## Revisão (2026-12-01)

- Três revisores. Corrigido: `submit_course_quiz` recriado na 44, com `can_course_be_read` e recusa (22023, o cliente refaz o sorteio) de tentativa com pergunta apagada ou de módulo em breve; curso com todos os módulos em breve mostra "Os módulos serão liberados em breve." e o card "Em breve"; painel em breve com nome acessível; aviso limitado por caractere real (emoji inteiro) e sincronizado com o salvo; ações de módulo travadas durante a gravação.
- Adiado em `docs/stories/deferred-work.md`: testes de banco das regras em breve e do simulado do curso; registro de progresso em aula em breve por aba antiga; se módulos em breve contam para conclusão e certificado (15-5).
- Suíte: 46 arquivos, 409 testes verdes; eslint verde.

## Aplicação em produção (2026-12-01)

- Ensaio (`begin`, migração duas vezes, checagens como aluno e admin, sentinela) com `ENSAIO OK` e nada persistido; migração 44 aplicada em transação e registrada com `supabase migration repair --status applied 20261201000044`.
- Conferido: `modules.coming_soon`, `courses.notice`, `can_course_be_read`, filtro em `can_read_module` e `submit_course_quiz`; 29 módulos da mentoria inalterados.

## Suggested Review Order

**Regras no banco**

- Conteúdo de módulo em breve fechado para o aluno numa só função.
  [`20261201000044_formacoes_em_breve.sql:74`](../../../../supabase/migrations/20261201000044_formacoes_em_breve.sql#L74)

- Título do módulo continua visível pela leitura do curso.
  [`20261201000044_formacoes_em_breve.sql:43`](../../../../supabase/migrations/20261201000044_formacoes_em_breve.sql#L43)

- Sorteio e envio do simulado do curso ignoram e recusam o que está em breve.
  [`20261201000044_formacoes_em_breve.sql:101`](../../../../supabase/migrations/20261201000044_formacoes_em_breve.sql#L101)

**Telas**

- Contagens, progresso e sequência só com módulos disponíveis.
  [`courses.js:163`](../../../../src/plataforma/lib/courses.js#L163)

- Painel em breve e faixa do aviso na página do curso.
  [`FormacaoPage.jsx:92`](../../../../src/plataforma/pages/FormacaoPage.jsx#L92)

- Aviso e botão "Marcar em breve" no editor.
  [`AdminFormacaoEditorPage.jsx:360`](../../../../src/plataforma/pages/admin/AdminFormacaoEditorPage.jsx#L360)
