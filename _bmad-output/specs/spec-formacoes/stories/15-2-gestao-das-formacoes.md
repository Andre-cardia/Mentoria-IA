---
title: 'Gestão das Formações (cursos, módulos, aulas e simulado do módulo)'
type: 'feature'
created: '2026-11-29'
status: 'done'
baseline_commit: '8fd35d62bcab5fdeab9b6035f1c8955a5a9b0063'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/specs/spec-formacoes/SPEC.md'
  - '{project-root}/_bmad-output/specs/spec-formacoes/screens.md'
  - '{project-root}/_bmad-output/specs/spec-formacoes/brownfield.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A 15-1 criou a base das Formações, mas o admin não tem tela para criar cursos nem montar módulos, aulas e simulados.

**Approach:** Menu "Formações" na gestão com lista de cursos e um editor por curso: dados e capa, publicação, árvore de módulos e aulas editável a qualquer momento e um simulado fixo no fim de cada módulo. Regras críticas (remoção e simulado único) também garantidas no banco.

## Boundaries & Constraints

**Always:** Tokens e componentes atuais, tema claro e escuro, responsivo; reaproveitar `LessonRichEditor`, `QuizBuilder`, `ConfirmModal` e o padrão de arrastar e soltar de `AdminModulosPage`; curso nasce em rascunho; "Neural Hub Academy" não é campo; papel via `app_metadata.role`; migração idempotente.

**Ask First:** Mudar `AdminModulosPage` além de extrair peças compartilhadas; mudar o modelo de dados da 15-1.

**Never:** Telas do aluno (15-3); relatório (15-6); certificado (15-5); simulado do curso (15-3).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Criar curso | título, descrição, capa | Curso em rascunho com slug gerado do título | Slug repetido → sufixo `-2`, `-3` |
| Publicar / despublicar | botão no editor ou na lista | `status` alterna | Toast de erro |
| Remover sem progresso | nenhum `lesson_progress` nas aulas do curso | Curso e conteúdo removidos após `ConfirmModal` | N/A |
| Remover com progresso | ≥ 1 aluno com aula concluída | Banco recusa; tela orienta a despublicar | Mensagem clara |
| Simulado do módulo | botão "Simulado do módulo" | Cria (se faltar) a aula quiz do módulo e abre o editor; exibida sempre por último | Segundo quiz no mesmo módulo de formação → banco recusa |
| Perguntas do simulado | 1 a 10 | Salva | Acima de 10 → botão de adicionar desabilitado e aviso |
| Capa | imagem até 5 MB (jpeg, png, webp) | Envia ao bucket `course-covers`, salva `cover_url` | Tipo ou tamanho inválido → toast |
| Curso publicado recebe módulo/aula | edição a qualquer momento | Mudança imediata, progresso preservado | N/A |

</frozen-after-approval>

## Code Map

- `src/plataforma/components/AdminLayout.jsx:8-14` -- menu da gestão; incluir "Formações" (`/admin/formacoes`)
- `src/gestao-main.jsx:59-69` -- rotas `AdminRoute`; incluir lista e editor
- `src/plataforma/pages/admin/AdminModulosPage.jsx:86-166` -- `DragHandle`, `SortableModuleItem`, `SortableLessonItem`, `persistModuleOrder`/`persistLessonOrder` (`:65-80`), estilos `btn*`/`inputSx` (`:20-52`), `LESSON_TYPES` (`:57`) -- extrair para módulo compartilhado e reutilizar
- `src/plataforma/pages/admin/AdminModulosPage.jsx:329-352` -- fluxo de criar aula e abrir edição de quiz (padrão a seguir)
- `src/plataforma/components/QuizBuilder.jsx` -- aceitar `maxQuestions` (bloqueia adicionar acima do limite)
- `src/plataforma/components/ConfirmModal.jsx` -- confirmações de remoção
- `src/plataforma/pages/MinhaContaPage.jsx:~140` -- padrão `supabase.storage.from(...)` para a capa
- `supabase/migrations/20261129000041_formacoes_base.sql` -- `courses`, `modules.course_id`, bucket `course-covers` (só ler)

## Tasks & Acceptance

**Execution:**
- [x] `supabase/migrations/20261129000042_formacoes_gestao.sql` -- trigger `before delete` em `courses` que recusa quando há `lesson_progress` em aulas do curso; trigger em `lessons` que recusa um segundo `lesson_type = 'quiz'` em módulo com `course_id` -- regras no banco
- [x] `src/plataforma/pages/admin/adminShared.jsx` -- peças extraídas de `AdminModulosPage` (DnD, estilos, tipos) -- reuso sem duplicar
- [x] `src/plataforma/pages/admin/AdminModulosPage.jsx` -- importar as peças extraídas, sem mudança de comportamento
- [x] `src/plataforma/pages/admin/AdminFormacoesPage.jsx` -- lista ordenável de cursos com status, nº de módulos/aulas, criar, publicar/despublicar, remover
- [x] `src/plataforma/pages/admin/AdminFormacaoEditorPage.jsx` -- `/admin/formacoes/:courseId`: dados, capa, publicação; módulos e aulas (criar, editar, reordenar, remover) e linha fixa "Simulado do módulo" com `QuizBuilder maxQuestions={10}`
- [x] `src/plataforma/components/QuizBuilder.jsx` -- prop `maxQuestions`
- [x] `src/plataforma/components/AdminLayout.jsx`, `src/gestao-main.jsx` -- menu e rotas
- [x] `src/plataforma/__tests__/` -- testes da lista, do editor (simulado fixo no fim, limite 10, remoção recusada) e do `maxQuestions`

**Acceptance Criteria:**
- Given um admin, when cria "Fundamentos da IA" com 3 módulos e 9 aulas e publica, then o curso aparece como publicado na lista e nada dele aparece em "Cursos & Aulas" da mentoria.
- Given um módulo com aulas, when o admin reordena aulas, then o simulado continua por último.
- Given "Cursos & Aulas" da mentoria, when usado após a extração, then se comporta como antes.

## Design Notes

Simulado fixo no fim: a aula quiz do módulo de formação fica fora da lista ordenável e é renderizada numa linha própria abaixo dela; a 15-3 aplica a mesma regra na tela do aluno. Slug: `title` → minúsculas sem acento, não alfanumérico → `-`, compatível com o check `^[a-z0-9]+(-[a-z0-9]+)*$`.

## Verification

**Commands:**
- `npm test` e `eslint --max-warnings 0` nos arquivos alterados (Node 24) -- expected: verde
- Ensaio da migração 42 em produção com `begin … rollback`, duas vezes -- expected: sem erro

**Manual checks:**
- No preview, como admin: criar curso com capa, módulos, aulas e simulado; publicar; tentar remover um curso com progresso.

## Implementation Notes

- Peças extraídas em dois arquivos: `adminShared.jsx` (componentes: `DragHandle`, `SortableModuleItem`, `SortableLessonItem`, `StatusBadge`) e `adminSharedStyles.js` (estilos, `LESSON_TYPES`, `formatDuration`, `persist*Order`, `removeStorageObject`, `affectedNothing`), porque a regra `react-refresh/only-export-components` recusa constantes num `.jsx` de componentes.
- Regras do domínio em `src/plataforma/lib/courses.js` (slug, conflito de slug, capa, duração, separação aulas/simulado, códigos de erro).
- Migração 42, com SQLSTATEs próprios: `NHF01` conteúdo de formação com progresso (remoção de curso, módulo ou aula — decisão de Andre na revisão); `NHF02` segundo simulado no módulo; `NHF03` simulado acima de 10 perguntas. Mentoria segue livre.
- O formulário de aula das formações não oferece "Quiz": o simulado só nasce pelo botão do módulo. Quizzes a mais de dados antigos aparecem como "Simulado extra". A ordem é regravada com os simulados por último.
- `QuizBuilder` ganhou `maxQuestions` (bloqueia adicionar e salvar acima do limite) e `onSaved`.
- Update/delete usam `.select('id')`; nenhuma linha afetada conta como falha. Erro de carga do editor é distinto de "não encontrada" e tem "Tentar de novo".
- Capa: extensão pelo MIME, arquivo enviado apagado se gravar `cover_url` falhar, capa antiga apagada ao trocar e ao remover o curso.
- Descrição do curso e do módulo em texto simples (textarea). O slug é gerado na criação e não muda ao renomear.
- Ensaio da migração 42 na produção (2026-11-30): duas execuções, cada uma aplicando a migração duas vezes em transação, com asserções de NHF01/NHF02/NHF03, mentoria livre e cascata sem progresso, terminando em exceção sentinela (rollback). Nada persistiu (cursos, módulos, aulas, triggers e funções = 0). Ainda não aplicada de fato.

## Suggested Review Order

**Editor do curso**

- Simulado separado das aulas e sempre renderizado por último.
  [`AdminFormacaoEditorPage.jsx:690`](../../../../src/plataforma/pages/admin/AdminFormacaoEditorPage.jsx#L690)

- Cria a aula quiz do módulo sob demanda e abre o editor com limite 10.
  [`AdminFormacaoEditorPage.jsx:490`](../../../../src/plataforma/pages/admin/AdminFormacaoEditorPage.jsx#L490)

- Toda gravação de ordem coloca o simulado no fim.
  [`AdminFormacaoEditorPage.jsx:369`](../../../../src/plataforma/pages/admin/AdminFormacaoEditorPage.jsx#L369)

- Capa: extensão pelo MIME, remove órfãos e a capa antiga.
  [`AdminFormacaoEditorPage.jsx:240`](../../../../src/plataforma/pages/admin/AdminFormacaoEditorPage.jsx#L240)

**Regras no banco**

- Recusa remover curso, módulo ou aula com progresso (NHF01).
  [`20261129000042_formacoes_gestao.sql:17`](../../../../supabase/migrations/20261129000042_formacoes_gestao.sql#L17)

- Um simulado por módulo de formação (NHF02).
  [`20261129000042_formacoes_gestao.sql:106`](../../../../supabase/migrations/20261129000042_formacoes_gestao.sql#L106)

- Até 10 perguntas no simulado de formação (NHF03).
  [`20261129000042_formacoes_gestao.sql:153`](../../../../supabase/migrations/20261129000042_formacoes_gestao.sql#L153)

**Lista de cursos**

- Cria em rascunho com slug único e ordem max+1; repete só em conflito de slug.
  [`AdminFormacoesPage.jsx:90`](../../../../src/plataforma/pages/admin/AdminFormacoesPage.jsx#L90)

- Remoção mostra a orientação de despublicar quando há progresso.
  [`AdminFormacoesPage.jsx:153`](../../../../src/plataforma/pages/admin/AdminFormacoesPage.jsx#L153)

**Apoio**

- Códigos de erro, slug, duração e divisão de aulas/simulado.
  [`courses.js:10`](../../../../src/plataforma/lib/courses.js#L10)

- Limite de perguntas no editor de quiz.
  [`QuizBuilder.jsx:105`](../../../../src/plataforma/components/QuizBuilder.jsx#L105)

- Menu e rotas da gestão.
  [`gestao-main.jsx:65`](../../../../src/gestao-main.jsx#L65)

## Aplicação em produção (2026-11-30)

- Migração 42 aplicada com `supabase db query --linked -f` em transação e registrada com `supabase migration repair --status applied 20261129000042`; os 5 triggers presentes.
- Roteiro de checagens rodado na produção em transação desfeita (sentinela): NHF01 em curso, módulo e aula com progresso; NHF02 no segundo simulado; NHF03 na 11ª pergunta; mentoria sem restrições; curso sem progresso removido em cascata. Resultado: `ENSAIO OK`, nada persistido (0 cursos, 29 módulos).
