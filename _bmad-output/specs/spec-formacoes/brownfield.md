# Formações — brownfield e modelo de dados

## O que existe

| Peça | Onde | Uso nas formações |
|---|---|---|
| Placeholder "Em breve" | `src/plataforma/pages/FormacoesPage.jsx`, rota em `src/plataforma-main.jsx:69`, menu em `Layout.jsx:14` (badge "Em breve") | Substituir pelo catálogo; tirar o badge |
| Módulos e aulas | `modules`, `lessons` (`20260406000001_platform_tables.sql`); `lessons.lesson_type` ∈ video/text/activity/quiz e `content` (`…000008_lesson_types.sql`); `lessons.duration` em segundos | Conteúdo dos cursos |
| Trilhas | `tracks` + `modules.track_id` (`20261116000031_tracks.sql`) | Não usar em formação |
| Certificação da mentoria | `modules.is_certification` (`…000034_star_race.sql`, `…000036_ranks_ship_upgrades.sql`) | Não confundir com o certificado de curso |
| Progresso | `lesson_progress (user_id, lesson_id)`, `src/plataforma/hooks/useLessonProgress.js` | Progresso do curso = aulas concluídas / aulas do curso |
| Quiz | `quiz_questions`, `quiz_options`, `quiz_attempts` por `lesson_id`; correção em `submit_quiz_attempt` (`…000035_quiz_points.sql`), aprovado ≥ 70 | Simulado do módulo; base do simulado do curso |
| Player e editor | `LessonPlayer.jsx`, `LessonQuiz.jsx`, `QuizBuilder.jsx`, `LessonRichEditor.jsx` | Reaproveitar |
| Gestão de conteúdo | `src/plataforma/pages/admin/AdminModulosPage.jsx` (reordenação, CRUD) em `gestao.html` | Padrão do editor de curso |
| Pontos | `src/plataforma/lib/gamification.js` + funções SQL de pontos (`…000033_gamification.sql`, `…000035_quiz_points.sql`) | Pontos de aula e simulado de formação (CAP-12), sem entrar nas galáxias |
| Relatório | `src/plataforma/pages/admin/AdminProgressoPage.jsx` | Padrão do progresso por curso (CAP-11) |
| Papéis | `app_metadata.role` (`20261116000032_roles_app_metadata.sql`) | Policies novas |

## Modelo proposto

- `courses`: `id`, `slug` (único), `title`, `description`, `cover_url`, `status` (`draft`/`published`), `"order"`, `created_at`, `updated_at`.
- `modules.course_id uuid null references courses(id) on delete cascade`; índice `(course_id, "order")`.
- Um módulo é de formação quando `course_id is not null`; de mentoria quando é null.
- RLS de `courses`: aluno autenticado lê só `published`; admin (`app_metadata.role = 'admin'`) lê e escreve tudo. Módulos e aulas de curso em rascunho não são legíveis por aluno.
- Simulado do curso: função `security definer` que sorteia até 20 perguntas do curso e outra que corrige e grava a tentativa (`quiz_attempts` hoje exige `lesson_id`; a story define onde guardar a tentativa do curso).

- Tentativas: no máximo 2 por aluno e simulado, contadas no servidor; liberação extra registrada pelo admin.
- Certificado: PDF gerado a partir do nome do perfil do aluno; condição = todas as aulas concluídas e todas as atividades/simulados do curso com tentativa enviada.
- Acesso: uma função única (ex.: `can_access_formacoes`) usada nas policies e nas rotas, hoje verdadeira para todo aluno logado; o futuro perfil "só Formações" muda só essa função e esconde a mentoria.

## Armadilhas

- 14 consultas a `modules` no front (`CursosPage`, `CursoPage`, `DashboardPage`, `AdminModulosPage` e outras) e as funções SQL da Corrida Estelar e das patentes leem todos os módulos; sem filtro `course_id is null`, formações vazam para a mentoria (CAP-10).
- `quiz_options` ainda tem policy de leitura geral; o player só omite `is_correct` no select. Fechar antes de criar simulados novos.
- Policies antigas de quiz usam `user_metadata`; a migração 32 já as converte, mas policies novas devem nascer com `app_metadata`.
- `CursoPage` usa a rota `/cursos/:moduleId`; formações usam `/formacoes/:slug` para não colidir.
