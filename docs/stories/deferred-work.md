- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-1-base-de-dados-acesso-e-isolamento.md`
  summary: Criar testes de banco (pgTAP ou script com JWT de aluno e admin) para as regras de leitura das Formações, o fechamento de is_correct, a checagem de certificação e o filtro de get_star_race.
  evidence: Todos os testes atuais simulam o cliente Supabase; as regras de segurança da 15-1 só são verificadas manualmente.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-1-base-de-dados-acesso-e-isolamento.md`
  summary: Definir o que acontece ao remover um curso com progresso de alunos (cascade apaga aulas, progresso e quizzes); tratar na story 15-2 com bloqueio, confirmação ou arquivamento.
  evidence: modules.course_id usa on delete cascade e lesson_progress/quiz_attempts cascateiam a partir de lessons, afetando pontos.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-1-base-de-dados-acesso-e-isolamento.md`
  summary: Avaliar o custo das regras de leitura com can_read_module por linha em consultas com embed (painel, ranking) e trocar por exists inline se pesar.
  evidence: modules e lessons passam a chamar uma função security definer por linha.
- source_spec: `_bmad-output/specs/spec-formacoes/stories/15-1-base-de-dados-acesso-e-isolamento.md`
  summary: LessonPage abre aula de formação publicada pela rota da mentoria (/cursos/:moduleId/aulas/:lessonId); alinhar ao criar a rota de aula das Formações na 15-3.
  evidence: LessonPage lê o módulo por id sem filtro de course_id; CursoPage já devolve não encontrado.
